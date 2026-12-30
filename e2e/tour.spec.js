const { test, expect } = require('@playwright/test')
const { getE2EConfig } = require('./support/env')
const { SEED_USER_ID } = require('./support/seed')

const config = getE2EConfig()
const EMAIL = config.email
const PASSWORD = config.password
const SUPABASE_URL = config.supabaseUrl
const ANON_KEY = config.anonKey

function apiHeaders (token) {
  const headers = { apikey: ANON_KEY, 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  return headers
}

async function signInViaApi (request) {
  const res = await request.post(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    headers: apiHeaders(),
    data: { email: EMAIL, password: PASSWORD }
  })
  expect(res.status(), 'POST /auth/v1/token status').toBe(200)
  const body = await res.json()
  expect(body.access_token, 'access_token').toBeTruthy()
  return body.access_token
}

async function setTourCompletedViaApi (request, token, tourName, completed) {
  const res = await request.patch(
    `${SUPABASE_URL}/rest/v1/user_tours?user_id=eq.${SEED_USER_ID}&tour_name=eq.${encodeURIComponent(tourName)}`,
    {
      headers: { ...apiHeaders(token), Prefer: 'return=representation' },
      data: { completed }
    }
  )
  expect(res.status(), `PATCH user_tours (${tourName}) status`).toBe(200)
  return res.json()
}

async function getTourRowsViaApi (request, token, tourName) {
  const res = await request.get(
    `${SUPABASE_URL}/rest/v1/user_tours?user_id=eq.${SEED_USER_ID}&tour_name=eq.${encodeURIComponent(tourName)}&select=tour_name,completed,completed_at`,
    { headers: apiHeaders(token) }
  )
  expect(res.status(), `GET user_tours (${tourName}) status`).toBe(200)
  return res.json()
}

async function isOnScreen (locator, viewport) {
  const box = await locator.boundingBox()
  if (!box) return false
  return box.x >= 0 && box.y >= 0 &&
    box.x + box.width <= viewport.width &&
    box.y + box.height <= viewport.height
}

test.describe('Onboarding tours (local L1)', () => {
  test.beforeEach(() => {
    test.skip(config.target !== 'local', 'Tour e2e runs against the local Supabase stack only')
    test.skip(!EMAIL || !PASSWORD, 'Local seed credentials are not configured')
  })

  test('signin page does not start the signin tour for an unauthenticated user', async ({ page }) => {
    await page.goto('/signin', { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(2500)

    await expect(page.locator('.v-step'), 'signin tour must not start without an authenticated user').toHaveCount(0)
    await expect(page.locator('#supabase-auth-container input[type=email]')).toBeVisible()
    await expect(page.locator('#supabase-auth-container input[type=password]')).toBeVisible()
    await expect(page.locator('#supabase-auth-container button.btn-primary')).toBeEnabled()
  })

  test('canvas tour goes through all steps, finishes, persists completion and does not restart', async ({ page, request }) => {
    const token = await signInViaApi(request)
    await setTourCompletedViaApi(request, token, 'fabric_canvas', false)

    try {
      await page.goto('/signin', { waitUntil: 'domcontentloaded' })
      await page.locator('#supabase-auth-container input[type=email]').fill(EMAIL)
      await page.locator('#supabase-auth-container input[type=password]').fill(PASSWORD)
      await page.locator('#supabase-auth-container button.btn-primary').click()
      await page.waitForURL(url => url.pathname === '/', { timeout: 30000 })
      await expect(page.locator('.fab')).toBeVisible({ timeout: 30000 })

      // During the fade transition both the leaving and entering steps exist;
      // ignore the leaving one so the locator stays strict-mode safe.
      const step = page.locator('.v-step:not(.fade-leave-active)')
      await expect(step).toBeVisible({ timeout: 30000 })
      await expect(step).toContainText('Start planning a new aim')
      await expect.poll(() => isOnScreen(step, page.viewportSize()), { timeout: 5000 }).toBe(true)

      // Step 1 -> Step 2: sidebar must open and title input must be on-screen.
      await step.locator('.v-step__button', { hasText: 'Next' }).click()
      await expect(step).toContainText('Enter goal name')
      await expect(page.locator('.sidebar')).toHaveClass(/active/)
      await expect(page.locator('#titleInput')).toBeVisible()
      await expect.poll(async () => {
        const box = await page.locator('#titleInput').boundingBox()
        return !!box && box.x >= 0 && box.x + box.width <= page.viewportSize().width
      }, { timeout: 5000, message: 'title input should be on-screen after sidebar opens' }).toBe(true)
      await expect.poll(() => isOnScreen(step, page.viewportSize()), {
        timeout: 5000,
        message: 'step 2 tooltip should be on-screen'
      }).toBe(true)

      // Step 2 -> Step 3: step 3 targets the Public checkbox, no stale Ads copy.
      await step.locator('.v-step__button', { hasText: 'Next' }).click()
      await expect(step).toContainText('Public')
      await expect(step).not.toContainText(/Ads/i)
      await expect(step).not.toContainText('реклам')
      await expect(page.locator('.ui-checkbox-wrapper')).toBeVisible()
      await expect.poll(() => isOnScreen(step, page.viewportSize()), {
        timeout: 5000,
        message: 'step 3 tooltip should be on-screen'
      }).toBe(true)

      // Finish: tour closes and completion is persisted in user_tours.
      await step.locator('.v-step__button', { hasText: 'Finish' }).click()
      await expect(page.locator('.v-step')).toHaveCount(0)
      await expect.poll(async () => {
        const rows = await getTourRowsViaApi(request, token, 'fabric_canvas')
        return rows.length === 1 && rows[0].completed === true
      }, { timeout: 15000, message: 'fabric_canvas tour completion should be saved in user_tours' }).toBe(true)

      // Reload must not restart the completed tour.
      await page.reload({ waitUntil: 'domcontentloaded' })
      await expect(page.locator('.fab')).toBeVisible({ timeout: 30000 })
      await page.waitForTimeout(2500)
      await expect(page.locator('.v-step'), 'completed tour must not restart after reload').toHaveCount(0)
    } finally {
      await setTourCompletedViaApi(request, token, 'fabric_canvas', false).catch(() => {})
    }
  })
})
