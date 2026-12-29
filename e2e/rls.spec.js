const { test, expect } = require('@playwright/test')
const { getE2EConfig } = require('./support/env')
const {
  SEED_FOREIGN_PUBLIC_TEMPLATE_ID,
  SEED_FOREIGN_PUBLIC_TEMPLATE_NODE_ID,
  SEED_FOREIGN_PUBLIC_TEMPLATE_TITLE
} = require('./support/seed')

const config = getE2EConfig()
const SUPABASE_URL = config.supabaseUrl
const ANON_KEY = config.anonKey
const EMAIL = config.email
const PASSWORD = config.password

function apiHeaders (token) {
  const headers = { apikey: ANON_KEY, 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  return headers
}

async function signInTestUser (request) {
  const res = await request.post(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    headers: apiHeaders(),
    data: { email: EMAIL, password: PASSWORD }
  })
  expect(res.status(), 'POST /auth/v1/token status').toBe(200)
  const body = await res.json()
  expect(body.access_token, 'access_token').toBeTruthy()
  return body.access_token
}

test.describe('RLS contract (local L1)', () => {
  test.beforeEach(() => {
    test.skip(config.target !== 'local', 'RLS contract uses deterministic local seed only')
    test.skip(!EMAIL || !PASSWORD, 'Local seed credentials are not configured')
  })

  test('RLS: foreign public template is visible to anonymous and another user', async ({ request }) => {
    const anonRes = await request.get(
      `${SUPABASE_URL}/rest/v1/templates?id=eq.${SEED_FOREIGN_PUBLIC_TEMPLATE_ID}&select=id,title,access,user_id`,
      { headers: apiHeaders() }
    )
    expect(anonRes.status()).toBe(200)
    const anonRows = await anonRes.json()
    expect(anonRows).toHaveLength(1)
    expect(anonRows[0].id).toBe(SEED_FOREIGN_PUBLIC_TEMPLATE_ID)
    expect(anonRows[0].title).toBe(SEED_FOREIGN_PUBLIC_TEMPLATE_TITLE)
    expect(anonRows[0].access).toBe(true)

    const token = await signInTestUser(request)
    const userRes = await request.get(
      `${SUPABASE_URL}/rest/v1/templates?id=eq.${SEED_FOREIGN_PUBLIC_TEMPLATE_ID}&select=id,title`,
      { headers: apiHeaders(token) }
    )
    expect(userRes.status()).toBe(200)
    const userRows = await userRes.json()
    expect(userRows).toHaveLength(1)
    expect(userRows[0].title).toBe(SEED_FOREIGN_PUBLIC_TEMPLATE_TITLE)

    const nodeRes = await request.get(
      `${SUPABASE_URL}/rest/v1/template_nodes?template_id=eq.${SEED_FOREIGN_PUBLIC_TEMPLATE_ID}&select=id,template_id,title`,
      { headers: apiHeaders(token) }
    )
    expect(nodeRes.status()).toBe(200)
    const nodeRows = await nodeRes.json()
    expect(nodeRows.some(row => row.id === SEED_FOREIGN_PUBLIC_TEMPLATE_NODE_ID)).toBe(true)
  })

  test('RLS: foreign public template cannot be updated or deleted by another user', async ({ request }) => {
    const token = await signInTestUser(request)

    const patchRes = await request.patch(
      `${SUPABASE_URL}/rest/v1/templates?id=eq.${SEED_FOREIGN_PUBLIC_TEMPLATE_ID}`,
      {
        headers: { ...apiHeaders(token), Prefer: 'return=representation' },
        data: { title: 'hacked by local e2e' }
      }
    )
    expect(patchRes.status(), 'PATCH foreign template status (RLS filtered)').toBe(200)
    const patched = await patchRes.json()
    expect(patched, 'no foreign template rows should be updated').toHaveLength(0)

    const patchNodeRes = await request.patch(
      `${SUPABASE_URL}/rest/v1/template_nodes?id=eq.${SEED_FOREIGN_PUBLIC_TEMPLATE_NODE_ID}`,
      {
        headers: { ...apiHeaders(token), Prefer: 'return=representation' },
        data: { title: 'hacked node by local e2e' }
      }
    )
    expect(patchNodeRes.status(), 'PATCH foreign template node status (RLS filtered)').toBe(200)
    expect(await patchNodeRes.json(), 'no foreign template node rows should be updated').toHaveLength(0)

    const deleteRes = await request.delete(
      `${SUPABASE_URL}/rest/v1/templates?id=eq.${SEED_FOREIGN_PUBLIC_TEMPLATE_ID}`,
      {
        headers: { ...apiHeaders(token), Prefer: 'return=representation' }
      }
    )
    expect(deleteRes.status(), 'DELETE foreign template status (RLS filtered)').toBe(200)
    expect(await deleteRes.json(), 'no foreign template rows should be deleted').toHaveLength(0)

    const verifyRes = await request.get(
      `${SUPABASE_URL}/rest/v1/templates?id=eq.${SEED_FOREIGN_PUBLIC_TEMPLATE_ID}&select=id,title`,
      { headers: apiHeaders() }
    )
    expect(verifyRes.status()).toBe(200)
    const rows = await verifyRes.json()
    expect(rows).toHaveLength(1)
    expect(rows[0].title).toBe(SEED_FOREIGN_PUBLIC_TEMPLATE_TITLE)
  })
})
