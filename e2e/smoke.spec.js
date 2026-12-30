const { test, expect } = require('@playwright/test')
const { getE2EConfig } = require('./support/env')

const config = getE2EConfig()
const EMAIL = config.email
const PASSWORD = config.password
const BASE_URL = config.baseURL
const SUPABASE_URL = config.browserSupabaseUrl
const ANON_KEY = config.anonKey

async function waitForAppReady (page) {
  await page.waitForFunction(() => {
    const root = document.querySelector('.wrapper')
    const vm = root && root.__vue__
    if (!vm || !vm.$store || !vm.$store.getters.user) return false
    if (vm.$store.getters.loading) return false
    const findFabric = (instance) => {
      if (!instance) return null
      if (instance.$options.name === 'FabricCanvas') return instance
      for (const child of instance.$children) {
        const found = findFabric(child)
        if (found) return found
      }
      return null
    }
    const fabric = findFabric(vm)
    return !!(fabric && fabric.canvas)
  }, null, { timeout: 30000 })
}

async function getCanvasState (page) {
  return page.evaluate(() => {
    const root = document.querySelector('.wrapper')
    const vm = root && root.__vue__
    const findFabric = (instance) => {
      if (!instance) return null
      if (instance.$options.name === 'FabricCanvas') return instance
      for (const child of instance.$children) {
        const found = findFabric(child)
        if (found) return found
      }
      return null
    }
    const fabric = findFabric(vm)
    const objects = fabric && fabric.canvas ? fabric.canvas.getObjects() : []
    return {
      loading: vm && vm.$store ? vm.$store.getters.loading : null,
      objects: objects.map(o => ({ type: o.type, id: o.id, text: o.text || null })),
      texts: objects.filter(o => o.type === 'text').map(o => o.text)
    }
  })
}

// Known broken onboarding tour (fixed in S4): dismiss it here so it does not
// block the smoke flow. If the tour is already marked completed in DB, no-op.
async function dismissCanvasTourIfVisible (page) {
  const step = page.locator('.v-step')
  try {
    await step.first().waitFor({ state: 'visible', timeout: 8000 })
  } catch (e) {
    return
  }
  const skipButton = page.locator('.v-step__button', { hasText: /Skip tour|Finish/ }).first()
  await skipButton.click()
  await expect(step).toHaveCount(0)
}

async function deleteNodeViaRest (page, nodeId) {
  try {
    await page.evaluate(async ({ supabaseUrl, anonKey, nodeId }) => {
      const keyName = Object.keys(window.localStorage).find(k => /^sb-.*-auth-token$/.test(k))
      if (!keyName) throw new Error('Supabase auth token not found in localStorage')
      const stored = JSON.parse(window.localStorage.getItem(keyName))
      const session = Array.isArray(stored) ? stored[0] : stored
      const token = session && session.access_token
      if (!token) throw new Error('Supabase access_token not found')
      const res = await fetch(`${supabaseUrl}/rest/v1/nodes?id=eq.${encodeURIComponent(nodeId)}`, {
        method: 'DELETE',
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${token}`
        }
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
    }, { supabaseUrl: SUPABASE_URL, anonKey: ANON_KEY, nodeId })
  } catch (error) {
    console.warn(`[e2e] cleanup of node ${nodeId} failed: ${error.message}`)
  }
}

async function deleteNodeViaRestStrict (page, nodeId) {
  await page.evaluate(async ({ supabaseUrl, anonKey, nodeId }) => {
    const keyName = Object.keys(window.localStorage).find(k => /^sb-.*-auth-token$/.test(k))
    if (!keyName) throw new Error('Supabase auth token not found in localStorage')
    const stored = JSON.parse(window.localStorage.getItem(keyName))
    const session = Array.isArray(stored) ? stored[0] : stored
    const token = session && session.access_token
    if (!token) throw new Error('Supabase access_token not found')
    const res = await fetch(`${supabaseUrl}/rest/v1/nodes?id=eq.${encodeURIComponent(nodeId)}`, {
      method: 'DELETE',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${token}`
      }
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
  }, { supabaseUrl: SUPABASE_URL, anonKey: ANON_KEY, nodeId })
}

async function nodeExistsViaRest (page, nodeId) {
  return page.evaluate(async ({ supabaseUrl, anonKey, nodeId }) => {
    const keyName = Object.keys(window.localStorage).find(k => /^sb-.*-auth-token$/.test(k))
    if (!keyName) throw new Error('Supabase auth token not found in localStorage')
    const stored = JSON.parse(window.localStorage.getItem(keyName))
    const session = Array.isArray(stored) ? stored[0] : stored
    const token = session && session.access_token
    if (!token) throw new Error('Supabase access_token not found')
    const res = await fetch(`${supabaseUrl}/rest/v1/nodes?id=eq.${encodeURIComponent(nodeId)}&select=id`, {
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${token}`
      }
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const rows = await res.json()
    return Array.isArray(rows) && rows.length > 0
  }, { supabaseUrl: SUPABASE_URL, anonKey: ANON_KEY, nodeId })
}

// Prod cleanup must be verified: DELETE -> GET (node must be gone), one retry
// DELETE+GET, and if the node still exists fail with its UUID for manual cleanup.
async function cleanupProdNodeOrFail (page, nodeId) {
  let lastError = null
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      await deleteNodeViaRestStrict(page, nodeId)
      const stillExists = await nodeExistsViaRest(page, nodeId)
      if (!stillExists) return
      lastError = new Error(`node ${nodeId} still exists after DELETE attempt ${attempt}`)
    } catch (error) {
      lastError = error
    }
  }
  throw new Error(
    `[e2e] PROD CLEANUP FAILED: node ${nodeId} still exists after 2 DELETE+GET attempts ` +
    `(${lastError ? lastError.message : 'unknown error'}). Remove it manually by UUID: ${nodeId}`
  )
}

async function runSmoke (page, context, label) {
  const title = `E2E smoke ${label} ${Date.now()}`
  const description = 'Smoke test node created by Playwright e2e'
  let createdNodeId = null

  try {
    // The sign-in tour is a known S4 issue; skip it via its cookie to keep
    // this smoke focused on the login -> create node critical path.
    await context.addCookies([{
      name: 'vtour_signin_finished',
      value: 'true',
      url: BASE_URL
    }])

    await page.goto('/signin', { waitUntil: 'domcontentloaded' })
    const emailInput = page.locator('#supabase-auth-container input[type=email]')
    const passwordInput = page.locator('#supabase-auth-container input[type=password]')
    await expect(emailInput).toBeVisible()
    await emailInput.fill(EMAIL)
    await passwordInput.fill(PASSWORD)
    await page.locator('#supabase-auth-container button.btn-primary').click()

    await page.waitForURL(url => url.pathname === '/', { timeout: 30000 })
    await waitForAppReady(page)
    await dismissCanvasTourIfVisible(page)

    const fab = page.locator('.fab')
    await expect(fab).toBeVisible()
    await fab.click()
    await expect(page.locator('.sidebar')).toHaveClass(/active/)

    await page.locator('#titleInput').fill(title)
    await page.locator('#typeSelect').selectOption('1')
    await page.locator('#descriptionTextarea').fill(description)

    const applyButton = page.locator('.sidebar button.button-success')
    await expect(applyButton).toBeEnabled()

    const nodeResponsePromise = page.waitForResponse(resp =>
      resp.url().includes('/rest/v1/nodes') && resp.request().method() === 'POST'
    )
    await applyButton.click()
    const nodeResponse = await nodeResponsePromise
    expect(nodeResponse.status(), 'POST /rest/v1/nodes status').toBe(201)
    const createdNode = await nodeResponse.json()
    createdNodeId = createdNode.id
    expect(createdNode.title).toBe(title)

    await expect(page.locator('.sidebar')).not.toHaveClass(/active/)
    await expect.poll(
      async () => (await getCanvasState(page)).texts.includes(title),
      { timeout: 20000, message: 'new node title should appear on Fabric canvas' }
    ).toBe(true)

    const state = await getCanvasState(page)
    expect(state.loading).toBe(false)
    const titleObject = state.objects.find(o => o.type === 'text' && o.text === title)
    expect(titleObject, 'Fabric text object for created node').toBeTruthy()
    expect(titleObject.id).toBe(`${createdNodeId}_title`)
    expect(state.objects.some(o => o.type === 'circle' && o.id === createdNodeId)).toBe(true)

    // Persisted in the backend: reload and expect the node back on canvas.
    await page.reload({ waitUntil: 'domcontentloaded' })
    await waitForAppReady(page)
    await dismissCanvasTourIfVisible(page)
    await expect.poll(
      async () => (await getCanvasState(page)).texts.includes(title),
      { timeout: 20000, message: 'created node should survive a page reload' }
    ).toBe(true)
  } finally {
    if (createdNodeId) {
      if (label === 'prod') {
        await cleanupProdNodeOrFail(page, createdNodeId)
      } else {
        await deleteNodeViaRest(page, createdNodeId)
        let stillExists = false
        try {
          stillExists = await nodeExistsViaRest(page, createdNodeId)
        } catch (error) {
          throw new Error(
            `[e2e] LOCAL CLEANUP VERIFICATION FAILED: could not check node ${createdNodeId} ` +
            `(${error.message}). Orphan node UUID: ${createdNodeId}`
          )
        }
        if (stillExists) {
          throw new Error(
            `[e2e] LOCAL CLEANUP FAILED: node ${createdNodeId} still exists after DELETE. ` +
            `Orphan node UUID: ${createdNodeId} (run \`supabase db reset\` to clean the local stack)`
          )
        }
      }
    }
  }
}

test('smoke (local L1): sign in -> create tree -> add node -> node is visible on canvas', async ({ page, context }) => {
  test.skip(config.target !== 'local', 'L1 local smoke runs only with E2E_TARGET=local')
  test.skip(!EMAIL || !PASSWORD,
    'Local seed credentials are not configured (add tests/.env.localtest)')
  await runSmoke(page, context, 'local')
})

test('@prod-only smoke (remote dev): sign in -> create tree -> add node -> node is visible on canvas', async ({ page, context }) => {
  test.skip(config.target !== 'prod', 'L2 prod-only smoke runs only with E2E_TARGET=prod + RUN_PROD_E2E=1')
  test.skip(!EMAIL || !PASSWORD,
    'Prod e2e credentials are not configured (add tests/.env.test or env vars)')
  await runSmoke(page, context, 'prod')
})
