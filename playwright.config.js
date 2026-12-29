const { defineConfig } = require('@playwright/test')
const path = require('path')
const { ROOT, getE2EConfig, isLocalUrl } = require('./e2e/support/env')

const config = getE2EConfig()
const baseURL = config.baseURL

const stringEnv = Object.fromEntries(
  Object.entries(config.env).filter(([, value]) => typeof value === 'string')
)

function webServerEnv (overrides) {
  return { ...stringEnv, ...overrides }
}

let webServer
if (config.target === 'local') {
  webServer = [
    {
      name: 'vite-local',
      command: 'npm run dev:local',
      url: baseURL,
      cwd: ROOT,
      reuseExistingServer: false,
      timeout: 120000,
      env: webServerEnv({
        VITE_SUPABASE_URL: config.supabaseUrl,
        VITE_SUPABASE_ANON_KEY: config.anonKey,
        E2E_TARGET: 'local'
      })
    }
  ]
} else if (isLocalUrl(baseURL)) {
  // S3 prod flow: browser -> localhost proxy (fresh upstream connections) ->
  // remote dev Supabase. Explicit E2E_TARGET=prod + RUN_PROD_E2E=1 only.
  const proxyUrl = `http://127.0.0.1:${config.proxyPort}`
  webServer = [
    {
      name: 'supabase-proxy',
      command: 'node e2e/support/supabase-proxy.mjs',
      url: `${proxyUrl}/health`,
      cwd: ROOT,
      reuseExistingServer: false,
      timeout: 30000,
      env: webServerEnv({
        E2E_SUPABASE_URL: config.supabaseUrl,
        E2E_PROXY_PORT: String(config.proxyPort)
      })
    },
    {
      name: 'vite',
      command: 'npm run dev',
      url: baseURL,
      cwd: ROOT,
      reuseExistingServer: false,
      timeout: 120000,
      env: webServerEnv({
        VITE_SUPABASE_URL: proxyUrl,
        VITE_SUPABASE_ANON_KEY: config.anonKey,
        E2E_TARGET: 'prod',
        RUN_PROD_E2E: '1'
      })
    }
  ]
}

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
  webServer,
  projects: [
    {
      name: 'chromium',
      use: { browserName: 'chromium' }
    }
  ]
})
