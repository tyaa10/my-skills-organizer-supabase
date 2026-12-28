// In-memory chainable mock for the Supabase client.
// No network calls, no keys: tests enqueue per-table (or rpc:name) responses.
export function createSupabaseMock () {
  const calls = []
  const queues = new Map()

  function enqueue (key, ...responses) {
    if (!queues.has(key)) queues.set(key, [])
    queues.get(key).push(...responses)
  }

  function execute (record, key) {
    calls.push(record)
    const queue = queues.get(key)
    let response
    if (queue && queue.length > 0) {
      const next = queue.shift()
      response = typeof next === 'function' ? next(record) : next
    } else {
      response = { data: null, error: null }
    }
    return Promise.resolve(response)
  }

  function makeBuilder (table) {
    const record = {
      table,
      method: null,
      payload: undefined,
      selectArgs: undefined,
      selected: false,
      filters: [],
      orders: [],
      single: false,
      upsertOptions: undefined
    }
    let execution = null

    function run () {
      if (!execution) execution = execute(record, table)
      return execution
    }

    const builder = {
      select (...args) {
        if (!record.method) record.method = 'select'
        record.selected = true
        record.selectArgs = args
        return builder
      },
      insert (payload) {
        record.method = 'insert'
        record.payload = payload
        return builder
      },
      update (payload) {
        record.method = 'update'
        record.payload = payload
        return builder
      },
      upsert (payload, options) {
        record.method = 'upsert'
        record.payload = payload
        record.upsertOptions = options
        return builder
      },
      delete () {
        record.method = 'delete'
        return builder
      },
      eq (col, val) {
        record.filters.push({ op: 'eq', col, val })
        return builder
      },
      order (col, opts) {
        record.orders.push({ col, opts })
        return builder
      },
      single () {
        record.single = true
        return builder
      },
      then (onFulfilled, onRejected) {
        return run().then(onFulfilled, onRejected)
      },
      catch (onRejected) {
        return run().catch(onRejected)
      },
      finally (onFinally) {
        return run().finally(onFinally)
      }
    }
    return builder
  }

  function makeRpcBuilder (name, args) {
    const record = { rpc: name, payload: args }
    let execution = null

    function run () {
      if (!execution) execution = execute(record, `rpc:${name}`)
      return execution
    }

    return {
      then (onFulfilled, onRejected) {
        return run().then(onFulfilled, onRejected)
      },
      catch (onRejected) {
        return run().catch(onRejected)
      },
      finally (onFinally) {
        return run().finally(onFinally)
      }
    }
  }

  const supabase = {
    from (table) {
      return makeBuilder(table)
    },
    rpc (name, args) {
      return makeRpcBuilder(name, args)
    },
    auth: {
      signInWithPassword: async () => ({
        data: { user: null },
        error: { message: 'Supabase auth is mocked in unit tests' }
      }),
      signOut: async () => ({ error: null })
    }
  }

  return {
    supabase,
    calls,
    enqueue,
    reset () {
      calls.length = 0
      queues.clear()
    },
    callsFor (table, method) {
      return calls.filter(call => call.table === table && (!method || call.method === method))
    }
  }
}

export const supabaseMock = createSupabaseMock()

export function resetSupabaseMock () {
  supabaseMock.reset()
}
