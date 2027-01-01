import { describe, it, expect, beforeEach, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import store from '@/store/index'
import Templates from '@/components/Templates.vue'
import { loadFixtureJson } from './helpers/fixtures'
import { makeT } from './helpers/i18nHelpers'
import { supabaseMock, resetSupabaseMock } from './helpers/supabaseMock'

vi.mock('@/helpers/supabaseConfig', async () => {
  const { supabaseMock } = await import('./helpers/supabaseMock')
  return { supabase: supabaseMock.supabase }
})

const en = JSON.parse(readFileSync(resolve(process.cwd(), 'src/lang/en.json'), 'utf8'))
const t = makeT(en)
const USER_ID = '20000000-0000-4000-8000-000000000001'
const TEMPLATE_ID = '10000000-0000-4000-8000-000000000001'
const TEMPLATE_ID_2 = '10000000-0000-4000-8000-000000000002'

function fakeNodeUuid (index, prefix = '40000000-0000-4000-8000') {
  return `${prefix}-${String(index + 1).padStart(12, '0')}`
}

function resetStore () {
  store.state.user.user = null
  store.state.templates.temps = []
  store.state.templates.currentTemplateId = null
  store.state.elems.elems = []
  store.state.elems.templateElems = []
  store.state.deps.deps = []
  store.state.deps.templateDeps = []
  store.state.common.error = null
  store.state.common.loading = false
  store.state.common._loadingStack = 0
}

function queueTemplateInsert (fixture, templateId = TEMPLATE_ID) {
  supabaseMock.enqueue('templates', {
    data: {
      id: templateId,
      title: fixture.title,
      description: fixture.description,
      access: true
    },
    error: null
  })
}

function insertRespondingWithNodeIds (prefix = '40000000-0000-4000-8000') {
  return record => ({
    data: record.payload.map((row, index) => ({ ...row, id: fakeNodeUuid(index, prefix) })),
    error: null
  })
}

function makeValidateContext () {
  return { $t: t }
}

async function importAndLoadTemplate (fixture, options = {}) {
  const { templateId = TEMPLATE_ID, nodePrefix = '40000000-0000-4000-8000' } = options
  queueTemplateInsert(fixture, templateId)
  supabaseMock.enqueue('template_nodes', insertRespondingWithNodeIds(nodePrefix))
  if (fixture.dependencies && fixture.dependencies.length > 0) {
    supabaseMock.enqueue('template_dependencies', { data: null, error: null })
  }

  await store.dispatch('importTemplateFromFile', fixture)

  // Mirrors Templates.vue after import: load template nodes and dependencies.
  const insertedNodes = supabaseMock.callsFor('template_nodes', 'insert').slice(-1)[0].payload
  const dbNodes = insertedNodes.map((row, index) => ({
    ...row,
    template_id: templateId,
    id: fakeNodeUuid(index, nodePrefix)
  }))
  supabaseMock.enqueue('template_nodes', { data: dbNodes, error: null })

  const depIds = ['30000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000003']
  let dbDeps = []
  if (fixture.dependencies && fixture.dependencies.length > 0) {
    const nodeByLocalId = {}
    fixture.nodes.forEach((node, index) => { nodeByLocalId[node.id] = fakeNodeUuid(index, nodePrefix) })
    dbDeps = fixture.dependencies.map((dep, index) => ({
      id: depIds[index],
      template_id: templateId,
      from_node_id: nodeByLocalId[dep.from],
      to_node_id: nodeByLocalId[dep.to]
    }))
  }
  supabaseMock.enqueue('template_dependencies', { data: dbDeps, error: null })

  await store.dispatch('loadTemplateNodes')
  await store.dispatch('loadTemplateDeps')
}

beforeEach(() => {
  resetSupabaseMock()
  resetStore()
  store.state.user.user = { id: USER_ID }
})

describe('templates store: exportTemplateToJson (round-trip with import)', () => {
  it('rejects export when no template is selected', async () => {
    await expect(store.dispatch('exportTemplateToJson'))
      .rejects.toThrow('No template selected for export')
  })

  it('exports valid-minimal.json as import-contract JSON that passes validateTemplateData', async () => {
    const fixture = loadFixtureJson('valid-minimal.json')
    await importAndLoadTemplate(fixture)

    const exported = await store.dispatch('exportTemplateToJson')

    expect(exported).toEqual({
      title: 'Minimal Template',
      description: 'Minimal valid template fixture with two nodes',
      nodes: [
        {
          id: fakeNodeUuid(0),
          title: 'First node',
          type: '1',
          description: '',
          access: true,
          status: '1',
          dependenciesSatisfied: true,
          radius: 50,
          top: 0,
          left: 0
        },
        {
          id: fakeNodeUuid(1),
          title: 'Second node',
          type: '2',
          description: 'Explicit fields',
          access: false,
          status: '2',
          dependenciesSatisfied: false,
          radius: 70,
          top: 120,
          left: 40
        }
      ],
      dependencies: []
    })

    expect(() => Templates.methods.validateTemplateData.call(makeValidateContext(), exported)).not.toThrow()
  })

  it('round-trips valid-with-dependencies.json: export -> validate -> re-import preserves nodes and deps', async () => {
    const fixture = loadFixtureJson('valid-with-dependencies.json')
    await importAndLoadTemplate(fixture)

    const exported = await store.dispatch('exportTemplateToJson')

    expect(exported.title).toBe(fixture.title)
    expect(exported.description).toBe(fixture.description)
    expect(exported.nodes).toHaveLength(3)
    expect(exported.dependencies).toEqual([
      { from: fakeNodeUuid(1), to: fakeNodeUuid(0) },
      { from: fakeNodeUuid(2), to: fakeNodeUuid(0) },
      { from: fakeNodeUuid(2), to: fakeNodeUuid(1) }
    ])
    expect(Object.keys(exported)).toEqual(['title', 'description', 'nodes', 'dependencies'])
    exported.nodes.forEach(node => {
      expect(Object.keys(node)).toEqual([
        'id', 'title', 'type', 'description', 'access', 'status',
        'dependenciesSatisfied', 'radius', 'top', 'left'
      ])
    })
    expect(() => Templates.methods.validateTemplateData.call(makeValidateContext(), exported)).not.toThrow()

    // Re-import the exported JSON: local ids are now the exported UUIDs.
    const originalNodeRows = supabaseMock.callsFor('template_nodes', 'insert')[0].payload
    const originalDepRows = supabaseMock.callsFor('template_dependencies', 'insert')[0].payload
    queueTemplateInsert(exported, TEMPLATE_ID_2)
    supabaseMock.enqueue('template_nodes', insertRespondingWithNodeIds('50000000-0000-4000-8000'))
    supabaseMock.enqueue('template_dependencies', { data: null, error: null })

    const result = await store.dispatch('importTemplateFromFile', exported)
    expect(result).toEqual({ success: true, templateId: TEMPLATE_ID_2 })

    const secondNodeRows = supabaseMock.callsFor('template_nodes', 'insert')[1].payload
    expect(secondNodeRows).toEqual(originalNodeRows.map(row => ({ ...row, template_id: TEMPLATE_ID_2 })))

    const secondDepRows = supabaseMock.callsFor('template_dependencies', 'insert')[1].payload
    expect(secondDepRows.map(dep => ({
      template_id: dep.template_id,
      from_node_id: dep.from_node_id,
      to_node_id: dep.to_node_id
    }))).toEqual([
      { template_id: TEMPLATE_ID_2, from_node_id: fakeNodeUuid(1, '50000000-0000-4000-8000'), to_node_id: fakeNodeUuid(0, '50000000-0000-4000-8000') },
      { template_id: TEMPLATE_ID_2, from_node_id: fakeNodeUuid(2, '50000000-0000-4000-8000'), to_node_id: fakeNodeUuid(0, '50000000-0000-4000-8000') },
      { template_id: TEMPLATE_ID_2, from_node_id: fakeNodeUuid(2, '50000000-0000-4000-8000'), to_node_id: fakeNodeUuid(1, '50000000-0000-4000-8000') }
    ])
    expect(originalDepRows).toHaveLength(3)
  })

  it('exports valid-50-nodes.json with all 50 nodes in import-contract shape', async () => {
    const fixture = loadFixtureJson('valid-50-nodes.json')
    await importAndLoadTemplate(fixture)

    const exported = await store.dispatch('exportTemplateToJson')

    expect(exported.nodes).toHaveLength(50)
    expect(exported.dependencies).toEqual([])
    expect(exported.nodes[0]).toEqual({
      id: fakeNodeUuid(0),
      title: 'Node 01',
      type: '1',
      description: 'Description for node 01',
      access: true,
      status: '1',
      dependenciesSatisfied: true,
      radius: 50,
      top: 0,
      left: 0
    })
    expect(exported.nodes[49]).toEqual({
      id: fakeNodeUuid(49),
      title: 'Node 50',
      type: '1',
      description: 'Description for node 50',
      access: true,
      status: '1',
      dependenciesSatisfied: true,
      radius: 50,
      top: 480,
      left: 1080
    })
    expect(() => Templates.methods.validateTemplateData.call(makeValidateContext(), exported)).not.toThrow()
  })
})
