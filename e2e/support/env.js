const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..', '..')

function parseEnvFile (content) {
  const result = {}
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const idx = line.indexOf('=')
    if (idx === -1) continue
    const key = line.slice(0, idx).trim()
    let value = line.slice(idx + 1).trim()
    if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    result[key] = value
  }
  return result
}

function readEnvFile (root, rel) {
  const full = path.join(root, rel)
  if (!fs.existsSync(full)) return {}
  return parseEnvFile(fs.readFileSync(full, 'utf8'))
}

function isLocalHostname (hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '')
  return host === 'localhost' || host === '127.0.0.1' || host === '::1'
}

function isLocalUrl (value) {
  if (typeof value !== 'string' || !value.trim()) return false
  try {
    const url = new URL(value.trim())
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false
    return isLocalHostname(url.hostname)
  } catch (e) {
    return false
  }
}

function guardLocalEnv (env) {
  const remoteKeys = []
  for (const [key, value] of Object.entries(env || {})) {
    if (typeof value !== 'string' || !value.trim()) continue
    const isBackendKey = /^VITE_SUPABASE_URL$/i.test(key) ||
      /^E2E_SUPABASE_URL$/i.test(key) ||
      /^VITE_.*SUPABASE.*URL$/i.test(key)
    if (isBackendKey && !isLocalUrl(value)) remoteKeys.push(key)
    if (key === 'E2E_BASE_URL' && !isLocalUrl(value)) remoteKeys.push(key)
  }
  if (remoteKeys.length > 0) {
    throw new Error(
      'E2E guard: E2E_TARGET=local refuses non-localhost URLs in ' +
      remoteKeys.join(', ') + '. Use E2E_TARGET=prod + RUN_PROD_E2E=1 explicitly.'
    )
  }
}

function resolveE2EConfig (env) {
  const source = { ...(env || {}) }
  const target = source.E2E_TARGET || 'local'
  if (target !== 'local' && target !== 'prod') {
    throw new Error(`E2E guard: unknown E2E_TARGET="${target}" (expected local or prod)`)
  }

  if (target === 'prod') {
    if (source.RUN_PROD_E2E !== '1') {
      throw new Error(
        'E2E guard: prod e2e requires explicit E2E_TARGET=prod AND RUN_PROD_E2E=1'
      )
    }
    const baseURL = source.E2E_BASE_URL || 'http://localhost:3000'
    const useProxy = isLocalUrl(baseURL)
    const proxyPort = Number(source.E2E_PROXY_PORT || 54321)
    const upstreamUrl = source.E2E_SUPABASE_URL || source.VITE_SUPABASE_URL || ''
    const anonKey = source.VITE_SUPABASE_ANON_KEY || ''
    const browserSupabaseUrl = useProxy ? `http://127.0.0.1:${proxyPort}` : upstreamUrl
    if (!upstreamUrl || !anonKey) {
      throw new Error(
        'E2E guard: prod e2e requires VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY ' +
        '(.env or tests/.env.test)'
      )
    }
    return {
      target,
      baseURL,
      supabaseUrl: upstreamUrl,
      browserSupabaseUrl,
      anonKey,
      email: source.E2E_EMAIL || '',
      password: source.E2E_PASSWORD || '',
      useProxy,
      proxyPort,
      env: source
    }
  }

  guardLocalEnv(source)
  const supabaseUrl = source.VITE_SUPABASE_URL || source.E2E_SUPABASE_URL || ''
  const anonKey = source.VITE_SUPABASE_ANON_KEY || ''
  const baseURL = source.E2E_BASE_URL || 'http://localhost:3000'
  if (!supabaseUrl || !isLocalUrl(supabaseUrl)) {
    throw new Error(
      'E2E guard: E2E_TARGET=local requires a localhost/127.0.0.1 VITE_SUPABASE_URL ' +
      '(check .env.localtest)'
    )
  }
  if (!isLocalUrl(baseURL)) {
    throw new Error('E2E guard: E2E_TARGET=local requires a localhost baseURL')
  }
  if (!anonKey) {
    throw new Error('E2E guard: E2E_TARGET=local requires VITE_SUPABASE_ANON_KEY')
  }
  return {
    target,
    baseURL,
    supabaseUrl,
    browserSupabaseUrl: supabaseUrl,
    anonKey,
    email: source.E2E_EMAIL || '',
    password: source.E2E_PASSWORD || '',
    useProxy: false,
    proxyPort: null,
    env: source
  }
}

// Local mode never reads .env / tests/.env.test (those point at the remote dev
// project). Prod mode reads the S3 files, but only after the explicit guard.
function loadE2EEnv (target, options = {}) {
  const root = options.root || ROOT
  const processEnv = options.processEnv || process.env
  const files = target === 'prod'
    ? ['.env', path.join('tests', '.env.test')]
    : ['.env.localtest', path.join('tests', '.env.localtest')]
  const env = {}
  for (const rel of files) Object.assign(env, readEnvFile(root, rel))
  for (const [key, value] of Object.entries(processEnv)) {
    if (value !== undefined) env[key] = value
  }
  return env
}

function getE2EConfig (options = {}) {
  const processEnv = options.processEnv || process.env
  const target = processEnv.E2E_TARGET || 'local'
  if (target === 'prod' && processEnv.RUN_PROD_E2E !== '1') {
    throw new Error(
      'E2E guard: prod e2e requires explicit E2E_TARGET=prod AND RUN_PROD_E2E=1'
    )
  }
  return resolveE2EConfig(loadE2EEnv(target, options))
}

module.exports = {
  ROOT,
  parseEnvFile,
  loadEnv: () => loadE2EEnv(process.env.E2E_TARGET || 'local'),
  loadE2EEnv,
  isLocalHostname,
  isLocalUrl,
  guardLocalEnv,
  resolveE2EConfig,
  getE2EConfig
}
