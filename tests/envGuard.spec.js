import { describe, it, expect } from 'vitest'
import envSupport from '../e2e/support/env'

const {
  isLocalHostname,
  isLocalUrl,
  resolveE2EConfig,
  loadE2EEnv
} = envSupport

const LOCAL_ENV = {
  E2E_TARGET: 'local',
  VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
  VITE_SUPABASE_ANON_KEY: 'local-anon-key',
  E2E_EMAIL: 'local-test@example.com',
  E2E_PASSWORD: 'local-password'
}

const PROD_ENV = {
  E2E_TARGET: 'prod',
  RUN_PROD_E2E: '1',
  VITE_SUPABASE_URL: 'https://example.supabase.co',
  VITE_SUPABASE_ANON_KEY: 'remote-anon-key',
  E2E_EMAIL: 'prod-test@example.com',
  E2E_PASSWORD: 'prod-password'
}

describe('e2e env guard', () => {
  it('recognizes localhost/127.0.0.1/::1 as local URLs', () => {
    expect(isLocalHostname('localhost')).toBe(true)
    expect(isLocalHostname('127.0.0.1')).toBe(true)
    expect(isLocalHostname('::1')).toBe(true)
    expect(isLocalHostname('example.supabase.co')).toBe(false)
    expect(isLocalUrl('http://127.0.0.1:54321')).toBe(true)
    expect(isLocalUrl('http://localhost:3000')).toBe(true)
    expect(isLocalUrl('https://example.supabase.co')).toBe(false)
    expect(isLocalUrl('not-a-url')).toBe(false)
  })

  it('defaults to local target when E2E_TARGET is not set', () => {
    const { E2E_TARGET, ...env } = LOCAL_ENV
    const config = resolveE2EConfig(env)
    expect(config.target).toBe('local')
    expect(config.supabaseUrl).toBe('http://127.0.0.1:54321')
  })

  it('local target fails fast on a remote VITE_SUPABASE_URL', () => {
    expect(() => resolveE2EConfig({
      ...LOCAL_ENV,
      VITE_SUPABASE_URL: 'https://remote.supabase.co'
    })).toThrow(/E2E guard: E2E_TARGET=local refuses non-localhost URLs/)
  })

  it('local target fails fast on any remote backend URL key (e.g. E2E_SUPABASE_URL)', () => {
    expect(() => resolveE2EConfig({
      ...LOCAL_ENV,
      E2E_SUPABASE_URL: 'https://remote.supabase.co'
    })).toThrow(/E2E_SUPABASE_URL/)
  })

  it('local target fails fast on a remote E2E_BASE_URL', () => {
    expect(() => resolveE2EConfig({
      ...LOCAL_ENV,
      E2E_BASE_URL: 'https://my-skills-organizer-supabase.vercel.app'
    })).toThrow(/E2E_BASE_URL/)
  })

  it('local target requires a local Supabase URL and anon key', () => {
    expect(() => resolveE2EConfig({
      ...LOCAL_ENV,
      VITE_SUPABASE_URL: ''
    })).toThrow(/requires a localhost\/127\.0\.0\.1 VITE_SUPABASE_URL/)
    expect(() => resolveE2EConfig({
      ...LOCAL_ENV,
      VITE_SUPABASE_ANON_KEY: ''
    })).toThrow(/requires VITE_SUPABASE_ANON_KEY/)
  })

  it('local mode refuses an unknown target', () => {
    expect(() => resolveE2EConfig({
      ...LOCAL_ENV,
      E2E_TARGET: 'staging'
    })).toThrow(/unknown E2E_TARGET/)
  })

  it('prod target without RUN_PROD_E2E=1 is rejected (no accidental writes to prod)', () => {
    const { RUN_PROD_E2E, ...env } = PROD_ENV
    expect(() => resolveE2EConfig(env)).toThrow(/RUN_PROD_E2E=1/)
    expect(() => resolveE2EConfig({ ...PROD_ENV, RUN_PROD_E2E: '0' })).toThrow(/RUN_PROD_E2E=1/)
  })

  it('prod target works only with explicit E2E_TARGET=prod and RUN_PROD_E2E=1', () => {
    const config = resolveE2EConfig(PROD_ENV)
    expect(config.target).toBe('prod')
    expect(config.supabaseUrl).toBe('https://example.supabase.co')
    expect(config.useProxy).toBe(true)
    expect(config.browserSupabaseUrl).toBe('http://127.0.0.1:54321')
  })

  it('local env file loading never merges remote .env values', () => {
    const env = loadE2EEnv('local', {
      root: process.cwd(),
      processEnv: { E2E_TARGET: 'local' }
    })
    // .env (remote) must never leak into local mode.
    if (env.VITE_SUPABASE_URL) {
      expect(isLocalUrl(env.VITE_SUPABASE_URL)).toBe(true)
    }
    if (env.E2E_SUPABASE_URL) {
      expect(isLocalUrl(env.E2E_SUPABASE_URL)).toBe(true)
    }
    const config = resolveE2EConfig({
      ...env,
      VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
      VITE_SUPABASE_ANON_KEY: env.VITE_SUPABASE_ANON_KEY || 'local-anon-key'
    })
    expect(config.target).toBe('local')
    expect(config.supabaseUrl).toBe('http://127.0.0.1:54321')
  })
})
