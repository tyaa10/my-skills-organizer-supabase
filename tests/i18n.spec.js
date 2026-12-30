import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { flattenEntries, flattenKeys } from './helpers/i18nHelpers'
import { waitFor } from './helpers/waitFor'

vi.mock('@/helpers/supabaseConfig', async () => {
  const { supabaseMock } = await import('./helpers/supabaseMock')
  return { supabase: supabaseMock.supabase }
})

function readLang (name) {
  return JSON.parse(readFileSync(resolve(process.cwd(), 'src/lang', `${name}.json`), 'utf8'))
}

const en = readLang('en')
const ru = readLang('ru')

describe('i18n locale files (pure JSON, no Vue)', () => {
  it('en.json and ru.json have identical key sets (141 keys each)', () => {
    const enKeys = flattenKeys(en).sort()
    const ruKeys = flattenKeys(ru).sort()

    expect(enKeys).toHaveLength(141)
    expect(ruKeys).toHaveLength(141)
    expect(ruKeys).toEqual(enKeys)
    expect(enKeys).toContain('video-tutorial-button.url')
    expect(enKeys).toContain('video-tutorial-button.inner-text')
    expect(enKeys).toContain('templates.dialogs.importFile.errors.parse_error')
  })

  it('every leaf value in both locale files is a non-empty string', () => {
    for (const [locale, data] of [['en', en], ['ru', ru]]) {
      const entries = flattenEntries(data)
      expect(entries, locale).toHaveLength(141)
      for (const [key, value] of entries) {
        expect(typeof value, `${locale}:${key}`).toBe('string')
        expect(value.trim().length, `${locale}:${key}`).toBeGreaterThan(0)
      }
    }
  })
})

// Fixed in S5: setLocale passes the resolved locale object (`.default`) to
// i18n.setLocaleMessage, so keys such as `video-tutorial-button` resolve after
// switching locale instead of returning the raw key string.
describe('store/lang.js: setLocale mutation', () => {
  it('passes the locale messages object so video-tutorial-button keys resolve after switching locale', async () => {
    const { i18n } = await import('@/plugins/i18n')
    const { default: lang } = await import('@/store/lang')

    // Initial English messages come from the static import and are correct.
    expect(i18n.locale).toBe('en')
    expect(i18n.messages.en['video-tutorial-button']).toEqual(en['video-tutorial-button'])
    expect(i18n.t('video-tutorial-button.url')).toBe('https://youtu.be/UiH3Yk4u-f0')

    const state = { locale: 'en' }
    lang.mutations.setLocale(state, 'ru')
    await waitFor(() => i18n.locale === 'ru')

    // Fixed shape: flattened locale keys, no namespace wrapper under `default`.
    expect(i18n.messages.ru).not.toHaveProperty('default')
    expect(i18n.messages.ru['video-tutorial-button']).toEqual(ru['video-tutorial-button'])
    expect(i18n.t('video-tutorial-button.url')).toBe(ru['video-tutorial-button'].url)
    expect(i18n.t('video-tutorial-button.inner-text')).toBe(ru['video-tutorial-button']['inner-text'])
    expect(state.locale).toBe('ru')

    // Switching back to English keeps the keys resolvable as well.
    lang.mutations.setLocale(state, 'en')
    await waitFor(() => i18n.locale === 'en')

    expect(i18n.messages.en).not.toHaveProperty('default')
    expect(i18n.messages.en['video-tutorial-button']).toEqual(en['video-tutorial-button'])
    expect(i18n.t('video-tutorial-button.url')).toBe(en['video-tutorial-button'].url)
    expect(i18n.t('video-tutorial-button.inner-text')).toBe(en['video-tutorial-button']['inner-text'])
  })
})
