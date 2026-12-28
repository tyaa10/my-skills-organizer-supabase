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

function resetStore () {
  store.state.user.user = null
  store.state.templates.currentTemplateId = null
  store.state.deps.deps = []
  store.state.deps.templateDeps = []
  store.state.common.error = null
  store.state.common.loading = false
  store.state.common._loadingStack = 0
}

beforeEach(() => {
  resetSupabaseMock()
  resetStore()
  store.state.user.user = { id: USER_ID }
})

describe('dependencies store: from/to direction semantics', () => {
  it('newDep maps from = dependent node to from_node_id and to = prerequisite to to_node_id (no swap)', async () => {
    supabaseMock.enqueue('dependencies', { data: { id: 'dep-uuid-1' }, error: null })

    await store.dispatch('newDep', {
      fromNodeId: 'dependent-node-uuid',
      toNodeId: 'prerequisite-node-uuid'
    })

    const insertCalls = supabaseMock.callsFor('dependencies', 'insert')
    expect(insertCalls).toHaveLength(1)
    expect(insertCalls[0].payload).toEqual({
      user_id: USER_ID,
      from_node_id: 'dependent-node-uuid',
      to_node_id: 'prerequisite-node-uuid'
    })
    expect(insertCalls[0].selected).toBe(true)
    expect(insertCalls[0].single).toBe(true)

    expect(store.state.deps.deps).toEqual([
      {
        id: 'dep-uuid-1',
        fromNodeId: 'dependent-node-uuid',
        toNodeId: 'prerequisite-node-uuid'
      }
    ])
    expect(store.state.common.error).toBeNull()
    expect(store.state.common.loading).toBe(false)
  })

  it('loadDeps maps DB from_node_id/to_node_id back to fromNodeId/toNodeId without swapping', async () => {
    supabaseMock.enqueue('dependencies', {
      data: [
        {
          id: 'dep-1',
          user_id: USER_ID,
          from_node_id: 'dependent-node-uuid',
          to_node_id: 'prerequisite-node-uuid'
        }
      ],
      error: null
    })

    await store.dispatch('loadDeps')

    expect(store.state.deps.deps).toEqual([
      {
        id: 'dep-1',
        fromNodeId: 'dependent-node-uuid',
        toNodeId: 'prerequisite-node-uuid'
      }
    ])

    const selectCalls = supabaseMock.callsFor('dependencies', 'select')
    expect(selectCalls).toHaveLength(1)
    expect(selectCalls[0].selectArgs).toEqual(['*'])
    expect(selectCalls[0].filters).toEqual([{ op: 'eq', col: 'user_id', val: USER_ID }])
  })

  it('loadDeps clears deps state when the user has no dependencies', async () => {
    store.state.deps.deps = [{ id: 'stale', fromNodeId: 'a', toNodeId: 'b' }]
    supabaseMock.enqueue('dependencies', { data: [], error: null })

    await store.dispatch('loadDeps')

    expect(store.state.deps.deps).toEqual([])
  })

  it('newTemplateDep writes from_node_id/to_node_id and template_id into templateDeps state', async () => {
    store.state.templates.currentTemplateId = TEMPLATE_ID
    supabaseMock.enqueue('template_dependencies', { data: { id: 'tdep-1' }, error: null })

    await store.dispatch('newTemplateDep', {
      fromNodeId: 'dependent-node-uuid',
      toNodeId: 'prerequisite-node-uuid'
    })

    const insertCalls = supabaseMock.callsFor('template_dependencies', 'insert')
    expect(insertCalls).toHaveLength(1)
    expect(insertCalls[0].payload).toEqual({
      template_id: TEMPLATE_ID,
      from_node_id: 'dependent-node-uuid',
      to_node_id: 'prerequisite-node-uuid'
    })

    expect(store.state.deps.templateDeps).toEqual([
      {
        id: 'tdep-1',
        fromNodeId: 'dependent-node-uuid',
        toNodeId: 'prerequisite-node-uuid',
        templateId: TEMPLATE_ID
      }
    ])
  })

  it('fixture contract: from is the dependent node, to is its prerequisite', () => {
    const fixture = loadFixtureJson('valid-with-dependencies.json')
    const nodeIds = fixture.nodes.map(node => node.id)

    expect(fixture.dependencies).toEqual([
      { from: 'middle', to: 'root' },
      { from: 'top', to: 'root' },
      { from: 'top', to: 'middle' }
    ])

    fixture.dependencies.forEach(({ from, to }) => {
      expect(nodeIds).toContain(from)
      expect(nodeIds).toContain(to)
      expect(from).not.toBe(to)
    })

    // root is a prerequisite only; top is the most dependent node.
    expect(fixture.dependencies.some(dep => dep.from === 'root')).toBe(false)
    expect(fixture.dependencies.filter(dep => dep.from === 'top')).toHaveLength(2)
  })
})
