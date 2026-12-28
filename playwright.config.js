const { defineConfig } = require('@playwright/test')
const path = require('path')
const { ROOT, loadEnv } = require('./e2e/support/env')

const env = loadEnv()
const proxyPort = Number(env.E2E_PROXY_PORT || 54321)
const proxyUrl = `http://127.0.0.1:${proxyPort}`
const baseURL = env.E2E_BASE_URL || 'http://localhost:3000'
const upstreamUrl = env.E2E_SUPABASE_URL || env.VITE_SUPABASE_URL || ''
const anonKey = env.VITE_SUPABASE_ANON_KEY || ''
const useLocalStack = /^https?:\/\/(localhost|127\.0\.0\.1):3000\/?$/.test(baseURL)

if (useLocalStack && (!upstreamUrl || !anonKey)) {
  throw new Error(
    'Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY. ' +
    'Put them into .env (local) or provide as environment variables (CI).'
  )
}

const stringEnv = Object.fromEntries(
  Object.entries(env).filter(([, value]) => typeof value === 'string')
)

const localWebServer = [
  {
    name: 'supabase-proxy',
    command: 'node e2e/support/supabase-proxy.mjs',
    url: `${proxyUrl}/health`,
    cwd: ROOT,
    reuseExistingServer: false,
    timeout: 30000,
    env: {
      ...stringEnv,
      E2E_SUPABASE_URL: upstreamUrl,
      E2E_PROXY_PORT: String(proxyPort)
    }
  },
  {
    name: 'vite',
    command: 'npm run dev',
    url: baseURL,
    cwd: ROOT,
    reuseExistingServer: false,
    timeout: 120000,
    env: {
      ...stringEnv,
      // Browser talks to the localhost proxy; the proxy opens fresh upstream
      // connections to the real remote dev Supabase project.
      VITE_SUPABASE_URL: proxyUrl,
      VITE_SUPABASE_ANON_KEY: anonKey
    }
  }
]

module.exports = defineConfig({
  testDir: path.join(ROOT, 'e2e'),
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90000,
  expect: { timeout: 15000 },
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never' }]]
    : [['list']],
  outputDir: path.join(ROOT, 'test-results'),
  use: {
    baseURL,
    headless: true,
    viewport: { width: 1280, height: 900 },
    actionTimeout: 15000,
    navigationTimeout: 30000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure'
  },
  webServer: useLocalStack ? localWebServer : undefined,
  projects: [
    {
      name: 'chromium',
      use: { browserName: 'chromium' }
    }
  ]
})
