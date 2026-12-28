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

// KNOWN DEFECT (фикс в S5): lang.js passes import namespace instead of .default.
// setLocale does `import(`../lang/${payload}.json`).then(msgs => i18n.setLocaleMessage(payload, msgs))`.
// The resolved dynamic-import namespace has the full locale under `.default`, while
// `video-tutorial-button` (not a valid JS identifier) is not a named export, so after
// switching locale the key disappears and $t returns the raw key string.
describe('store/lang.js: setLocale mutation (characterization)', () => {
  it('KNOWN DEFECT (фикс в S5): lang.js passes import namespace instead of .default', async () => {
    const { i18n } = await import('@/plugins/i18n')
    const { default: lang } = await import('@/store/lang')

    // Initial English messages come from the static import and are correct.
    expect(i18n.locale).toBe('en')
    expect(i18n.messages.en['video-tutorial-button']).toEqual(en['video-tutorial-button'])
    expect(i18n.t('video-tutorial-button.url')).toBe('https://youtu.be/UiH3Yk4u-f0')

    const state = { locale: 'en' }
    lang.mutations.setLocale(state, 'ru')
    await waitFor(() => i18n.locale === 'ru')

    // Defective shape: namespace object with `default`, not flattened locale keys.
    expect(i18n.messages.ru).toHaveProperty('default')
    expect(i18n.messages.ru).not.toHaveProperty('video-tutorial-button')
    expect(i18n.messages.ru.default['video-tutorial-button']).toEqual(ru['video-tutorial-button'])
    expect(i18n.t('video-tutorial-button.url')).toBe('video-tutorial-button.url')
    expect(state.locale).toBe('ru')

    // Switching back to English also installs the namespace, so en loses the key too.
    lang.mutations.setLocale(state, 'en')
    await waitFor(() => i18n.locale === 'en')

    expect(i18n.messages.en).toHaveProperty('default')
    expect(i18n.messages.en).not.toHaveProperty('video-tutorial-button')
    expect(i18n.messages.en.default['video-tutorial-button']).toEqual(en['video-tutorial-button'])
    expect(i18n.t('video-tutorial-button.url')).toBe('video-tutorial-button.url')
  })
})
