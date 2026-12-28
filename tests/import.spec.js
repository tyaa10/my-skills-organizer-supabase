import { describe, it, expect, beforeEach, vi } from 'vitest'
import store from '@/store/index'
import { loadFixtureJson } from './helpers/fixtures'
import { supabaseMock, resetSupabaseMock } from './helpers/supabaseMock'

vi.mock('@/helpers/supabaseConfig', async () => {
  const { supabaseMock } = await import('./helpers/supabaseMock')
  return { supabase: supabaseMock.supabase }
})

const USER_ID = '20000000-0000-4000-8000-000000000001'
const TEMPLATE_ID = '10000000-0000-4000-8000-000000000001'

function fakeNodeUuid (index) {
  return `40000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`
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

function queueTemplateInsert (fixture) {
  supabaseMock.enqueue('templates', {
    data: {
      id: TEMPLATE_ID,
      title: fixture.title,
      description: fixture.description,
      access: true
    },
    error: null
  })
}

// Mirrors Postgres returning inserted rows with generated UUIDs, in input order.
function insertRespondingWithNodeIds () {
  return record => ({
    data: record.payload.map((row, index) => ({ ...row, id: fakeNodeUuid(index) })),
    error: null
  })
}

beforeEach(() => {
  resetSupabaseMock()
  resetStore()
  store.state.user.user = { id: USER_ID }
})

describe('templates store: importTemplateFromFile', () => {
  it('imports valid-minimal.json: template in state, node defaults and explicit fields sent to DB', async () => {
    const fixture = loadFixtureJson('valid-minimal.json')
    queueTemplateInsert(fixture)
    supabaseMock.enqueue('template_nodes', insertRespondingWithNodeIds())

    const result = await store.dispatch('importTemplateFromFile', fixture)

    expect(result).toEqual({ success: true, templateId: TEMPLATE_ID })

    const templateCalls = supabaseMock.callsFor('templates', 'insert')
    expect(templateCalls).toHaveLength(1)
    expect(templateCalls[0].payload).toEqual({
      user_id: USER_ID,
      title: 'Minimal Template',
      description: 'Minimal valid template fixture with two nodes',
      access: true
    })
    expect(templateCalls[0].selected).toBe(true)
    expect(templateCalls[0].single).toBe(true)

    const nodeCalls = supabaseMock.callsFor('template_nodes', 'insert')
    expect(nodeCalls).toHaveLength(1)
    const insertedNodes = nodeCalls[0].payload
    expect(insertedNodes).toHaveLength(2)

    // node_1 in fixture supplies only id + title: all optional fields get defaults.
    expect(insertedNodes[0]).toEqual({
      template_id: TEMPLATE_ID,
      title: 'First node',
      type: '1',
      description: '',
      access: true,
      status: '1',
      dependencies_satisfied: true,
      radius: 50,
      top: 0,
      left_pos: 0
    })

    // node_2 supplies explicit optional fields: left -> left_pos, dependenciesSatisfied -> dependencies_satisfied.
    expect(insertedNodes[1]).toEqual({
      template_id: TEMPLATE_ID,
      title: 'Second node',
      type: '2',
      description: 'Explicit fields',
      access: false,
      status: '2',
      dependencies_satisfied: false,
      radius: 70,
      top: 120,
      left_pos: 40
    })

    expect(insertedNodes[0]).not.toHaveProperty('id')
    expect(insertedNodes[1]).not.toHaveProperty('id')

    // Empty dependencies array: no template_dependencies insert is attempted.
    expect(supabaseMock.callsFor('template_dependencies')).toHaveLength(0)

    expect(store.state.templates.currentTemplateId).toBe(TEMPLATE_ID)
    expect(store.state.templates.temps).toEqual([
      {
        id: TEMPLATE_ID,
        title: fixture.title,
        description: fixture.description,
        access: true
      }
    ])
    expect(store.state.common.error).toBeNull()
    expect(store.state.common.loading).toBe(false)
  })

  it('imports valid-50-nodes.json and loadTemplateNodes puts 50 mapped nodes into templateElems', async () => {
    const fixture = loadFixtureJson('valid-50-nodes.json')
    expect(fixture.nodes).toHaveLength(50)
    queueTemplateInsert(fixture)
    supabaseMock.enqueue('template_nodes', insertRespondingWithNodeIds())

    const result = await store.dispatch('importTemplateFromFile', fixture)
    expect(result).toEqual({ success: true, templateId: TEMPLATE_ID })

    const inserted = supabaseMock.callsFor('template_nodes', 'insert')[0].payload
    expect(inserted).toHaveLength(50)
    expect(inserted[0]).toMatchObject({
      template_id: TEMPLATE_ID,
      title: 'Node 01',
      type: '1',
      description: 'Description for node 01',
      status: '1',
      radius: 50,
      top: 0,
      left_pos: 0
    })
    expect(inserted[49]).toMatchObject({
      title: 'Node 50',
      description: 'Description for node 50',
      top: 480,
      left_pos: 1080
    })
    inserted.forEach(row => expect(row).not.toHaveProperty('id'))

    // Simulate Templates.vue tempImportFileDialogItOk: load nodes/deps after import.
    const dbRows = inserted.map((row, index) => ({ ...row, id: fakeNodeUuid(index) }))
    supabaseMock.enqueue('template_nodes', { data: dbRows, error: null })
    supabaseMock.enqueue('template_dependencies', { data: [], error: null })

    await store.dispatch('loadTemplateNodes')
    await store.dispatch('loadTemplateDeps')

    const templateElems = store.state.elems.templateElems
    expect(templateElems).toHaveLength(50)
    expect(templateElems[0]).toEqual({
      title: 'Node 01',
      type: '1',
      description: 'Description for node 01',
      access: true,
      status: '1',
      dependenciesSatisfied: true,
      radius: 50,
      left: 0,
      top: 0,
      id: fakeNodeUuid(0)
    })
    expect(templateElems[49].id).toBe(fakeNodeUuid(49))
    expect(new Set(templateElems.map(node => node.id)).size).toBe(50)
    expect(store.state.deps.templateDeps).toEqual([])

    const loadNodesCall = supabaseMock.callsFor('template_nodes', 'select')[0]
    expect(loadNodesCall.filters).toEqual([{ op: 'eq', col: 'template_id', val: TEMPLATE_ID }])
    expect(loadNodesCall.orders).toEqual([{ col: 'created_at', opts: { ascending: false } }])
  })

  it('imports valid-with-dependencies.json: local ids map to DB UUIDs and templateDeps state is populated', async () => {
    const fixture = loadFixtureJson('valid-with-dependencies.json')
    queueTemplateInsert(fixture)
    supabaseMock.enqueue('template_nodes', insertRespondingWithNodeIds())
    supabaseMock.enqueue('template_dependencies', { data: null, error: null })

    const result = await store.dispatch('importTemplateFromFile', fixture)
    expect(result).toEqual({ success: true, templateId: TEMPLATE_ID })

    const depsInsertCalls = supabaseMock.callsFor('template_dependencies', 'insert')
    expect(depsInsertCalls).toHaveLength(1)

    // fixture nodes: root -> index 0, middle -> index 1, top -> index 2
    // fixture deps: middle->root, top->root, top->middle (from = dependent, to = prerequisite)
    expect(depsInsertCalls[0].payload).toEqual([
      { template_id: TEMPLATE_ID, from_node_id: fakeNodeUuid(1), to_node_id: fakeNodeUuid(0) },
      { template_id: TEMPLATE_ID, from_node_id: fakeNodeUuid(2), to_node_id: fakeNodeUuid(0) },
      { template_id: TEMPLATE_ID, from_node_id: fakeNodeUuid(2), to_node_id: fakeNodeUuid(1) }
    ])

    const depIds = [
      '30000000-0000-4000-8000-000000000001',
      '30000000-0000-4000-8000-000000000002',
      '30000000-0000-4000-8000-000000000003'
    ]
    const dbDeps = depsInsertCalls[0].payload.map((row, index) => ({ ...row, id: depIds[index] }))
    supabaseMock.enqueue('template_dependencies', { data: dbDeps, error: null })

    await store.dispatch('loadTemplateDeps')

    expect(store.state.deps.templateDeps).toEqual([
      { id: depIds[0], fromNodeId: fakeNodeUuid(1), toNodeId: fakeNodeUuid(0) },
      { id: depIds[1], fromNodeId: fakeNodeUuid(2), toNodeId: fakeNodeUuid(0) },
      { id: depIds[2], fromNodeId: fakeNodeUuid(2), toNodeId: fakeNodeUuid(1) }
    ])

    const loadDepsCall = supabaseMock.callsFor('template_dependencies', 'select')[0]
    expect(loadDepsCall.filters).toEqual([{ op: 'eq', col: 'template_id', val: TEMPLATE_ID }])
  })

  it('rejects import without authenticated user and performs no Supabase calls', async () => {
    store.state.user.user = null
    const fixture = loadFixtureJson('valid-minimal.json')

    await expect(store.dispatch('importTemplateFromFile', fixture))
      .rejects.toThrow('User not authenticated')

    expect(supabaseMock.calls).toHaveLength(0)
    expect(store.state.common.error).toBe('User not authenticated')
    expect(store.state.common.loading).toBe(false)
    expect(store.state.templates.temps).toEqual([])
    expect(store.state.templates.currentTemplateId).toBeNull()
  })

  it('wraps a templates insert error as "Failed to create template: ..." and stops before nodes', async () => {
    const fixture = loadFixtureJson('valid-minimal.json')
    supabaseMock.enqueue('templates', {
      data: null,
      error: { message: 'duplicate key value violates unique constraint' }
    })

    await expect(store.dispatch('importTemplateFromFile', fixture))
      .rejects.toThrow('Failed to create template: duplicate key value violates unique constraint')

    expect(supabaseMock.callsFor('templates')).toHaveLength(1)
    expect(supabaseMock.callsFor('template_nodes')).toHaveLength(0)
    expect(supabaseMock.callsFor('template_dependencies')).toHaveLength(0)
    expect(store.state.templates.temps).toEqual([])
    expect(store.state.templates.currentTemplateId).toBeNull()
    expect(store.state.common.error).toBe('Failed to create template: duplicate key value violates unique constraint')
    expect(store.state.common.loading).toBe(false)
  })
})
