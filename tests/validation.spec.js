import { describe, it, expect, beforeEach, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import Templates from '@/components/Templates.vue'
import { loadFixtureJson, readFixtureRaw } from './helpers/fixtures'
import { makeT } from './helpers/i18nHelpers'
import { waitFor } from './helpers/waitFor'
import { resetSupabaseMock } from './helpers/supabaseMock'

vi.mock('@/helpers/supabaseConfig', async () => {
  const { supabaseMock } = await import('./helpers/supabaseMock')
  return { supabase: supabaseMock.supabase }
})

const en = JSON.parse(readFileSync(resolve(process.cwd(), 'src/lang/en.json'), 'utf8'))
const t = makeT(en)

function createContext () {
  const ctx = {
    fileError: null,
    parsedTemplateData: null,
    selectedFile: null,
    $t: t
  }
  // handleFileSelect calls this.validateTemplateData(data); keep it on the context.
  ctx.validateTemplateData = Templates.methods.validateTemplateData
  return ctx
}

function makeJsonFile (content, name) {
  return new File([content], name, { type: 'application/json' })
}

beforeEach(() => {
  resetSupabaseMock()
})

describe('Templates.vue: validateTemplateData (characterization)', () => {
  it('accepts all valid fixtures', () => {
    const ctx = createContext()
    for (const name of ['valid-minimal.json', 'valid-50-nodes.json', 'valid-with-dependencies.json']) {
      const data = loadFixtureJson(name)
      expect(() => Templates.methods.validateTemplateData.call(ctx, data), name).not.toThrow()
    }
  })

  it('rejects invalid-missing-title.json with the specific missing_title message', () => {
    const ctx = createContext()
    const data = loadFixtureJson('invalid-missing-title.json')
    const missingTitle = t('templates.dialogs.importFile.errors.missing_title')
    expect(missingTitle).toBe('Missing "title" field')
    expect(() => Templates.methods.validateTemplateData.call(ctx, data)).toThrow(missingTitle)
  })

  it('reports specific error messages for other schema violations', () => {
    const ctx = createContext()
    const errors = en.templates.dialogs.importFile.errors
    const validate = data => Templates.methods.validateTemplateData.call(ctx, data)

    expect(() => validate({ nodes: [{ id: 'a', title: 'A' }] })).toThrow(errors.missing_title)
    expect(() => validate({ title: 'T', nodes: [{ id: 'a', title: 'A' }] })).toThrow(errors.missing_description)
    expect(() => validate({ title: 'T', description: 'D', nodes: [] })).toThrow(errors.missing_nodes)
    expect(() => validate({ title: 'T', description: 'D', nodes: [{ title: 'A' }] })).toThrow(errors.invalid_node_id)
    expect(() => validate({ title: 'T', description: 'D', nodes: [{ id: 'a' }] }))
      .toThrow(`${errors.missing_node_title}: "a"`)
    expect(() => validate({
      title: 'T',
      description: 'D',
      nodes: [{ id: 'a', title: 'A' }, { id: 'a', title: 'B' }]
    })).toThrow(`${errors.duplicate_node_id}: "a"`)
    expect(() => validate({
      title: 'T',
      description: 'D',
      nodes: [{ id: 'a', title: 'A' }],
      dependencies: {}
    })).toThrow(errors.invalid_dependencies)
    expect(() => validate({
      title: 'T',
      description: 'D',
      nodes: [{ id: 'a', title: 'A' }],
      dependencies: [{ from: 'a' }]
    })).toThrow(errors.invalid_dependency)
    expect(() => validate({
      title: 'T',
      description: 'D',
      nodes: [{ id: 'a', title: 'A' }],
      dependencies: [{ from: 'missing', to: 'a' }]
    })).toThrow(`${errors.unknown_from_node}: "missing"`)
    expect(() => validate({
      title: 'T',
      description: 'D',
      nodes: [{ id: 'a', title: 'A' }],
      dependencies: [{ from: 'a', to: 'missing' }]
    })).toThrow(`${errors.unknown_to_node}: "missing"`)
  })
})

describe('Templates.vue: handleFileSelect (characterization)', () => {
  it('parses valid-minimal.json via FileReader and stores parsedTemplateData', async () => {
    const ctx = createContext()
    const raw = readFixtureRaw('valid-minimal.json')
    const file = makeJsonFile(raw, 'valid-minimal.json')

    Templates.methods.handleFileSelect.call(ctx, { target: { files: [file] } })
    expect(ctx.selectedFile).toBe(file)

    await waitFor(() => ctx.parsedTemplateData !== null)

    expect(ctx.fileError).toBeNull()
    expect(ctx.parsedTemplateData).toEqual(JSON.parse(raw))
  })

  it('shows the generic JSON parsing error for invalid-broken.json without throwing', async () => {
    const ctx = createContext()
    const file = makeJsonFile(readFixtureRaw('invalid-broken.json'), 'invalid-broken.json')

    expect(() => Templates.methods.handleFileSelect.call(ctx, { target: { files: [file] } })).not.toThrow()

    await waitFor(() => ctx.fileError !== null)

    expect(ctx.fileError).toBe(t('templates.dialogs.importFile.errors.parse_error'))
    expect(ctx.fileError).toBe('JSON parsing error. Please check the file format.')
    expect(ctx.parsedTemplateData).toBeNull()
  })

  // Fixed in S5: validation errors are no longer masked as parse_error.
  // A valid JSON without `title` shows the specific missing_title message.
  it('shows the specific missing_title validation error for invalid-missing-title.json', async () => {
    const ctx = createContext()
    const file = makeJsonFile(readFixtureRaw('invalid-missing-title.json'), 'invalid-missing-title.json')

    Templates.methods.handleFileSelect.call(ctx, { target: { files: [file] } })

    await waitFor(() => ctx.fileError !== null)

    const parseError = t('templates.dialogs.importFile.errors.parse_error')
    const missingTitle = t('templates.dialogs.importFile.errors.missing_title')
    expect(missingTitle).toBe('Missing "title" field')
    expect(ctx.fileError).toBe(missingTitle)
    expect(ctx.fileError).not.toBe(parseError)
    expect(ctx.parsedTemplateData).toBeNull()
  })

  it('shows other specific validation errors for valid JSON with schema violations', async () => {
    const ctx = createContext()
    const raw = JSON.stringify({ title: 'T', nodes: [{ id: 'a', title: 'A' }] })
    const file = makeJsonFile(raw, 'missing-description.json')

    Templates.methods.handleFileSelect.call(ctx, { target: { files: [file] } })

    await waitFor(() => ctx.fileError !== null)

    expect(ctx.fileError).toBe(t('templates.dialogs.importFile.errors.missing_description'))
    expect(ctx.fileError).not.toBe(t('templates.dialogs.importFile.errors.parse_error'))
    expect(ctx.parsedTemplateData).toBeNull()
  })

  it('rejects a non-.json file before reading it', () => {
    const ctx = createContext()
    const file = makeJsonFile('{}', 'template.txt')

    Templates.methods.handleFileSelect.call(ctx, { target: { files: [file] } })

    expect(ctx.fileError).toBe(t('templates.dialogs.importFile.errors.invalid_extension'))
    expect(ctx.selectedFile).toBeNull()
    expect(ctx.parsedTemplateData).toBeNull()
  })
})
