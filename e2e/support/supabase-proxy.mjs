// Local test-only gateway between the browser (Playwright) and the remote
// Supabase dev project. Every upstream request opens a fresh connection.
//
// Why: on this workstation long-lived TCP connections to the internet stall
// after a few request/response exchanges (reproduced with curl and Chromium
// against different hosts). Short-lived connections are stable, so e2e tests
// route Supabase traffic through this localhost proxy instead of changing
// application code. Works for both REST (/rest/v1/*) and Auth (/auth/v1/*).
import http from 'node:http'
import https from 'node:https'

const upstreamUrl = process.env.E2E_SUPABASE_URL
const port = Number(process.env.E2E_PROXY_PORT || 54321)

if (!upstreamUrl) {
  console.error('[supabase-proxy] E2E_SUPABASE_URL is required')
  process.exit(1)
}

const upstream = new URL(upstreamUrl)

function corsHeaders (req) {
  return {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS,HEAD',
    'access-control-allow-headers': req.headers['access-control-request-headers'] ||
      'authorization,apikey,content-type,accept-profile,x-client-info,x-application-name,prefer',
    'access-control-max-age': '600'
  }
}

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: true }))
    return
  }

  // Answer CORS preflight locally; no need to bother Supabase with it.
  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders(req))
    res.end()
    return
  }

  const headers = { ...req.headers }
  delete headers.host
  delete headers.origin
  delete headers.referer
  delete headers.connection
  delete headers['accept-encoding']

  const transport = upstream.protocol === 'https:' ? https : http
  const upstreamReq = transport.request({
    hostname: upstream.hostname,
    port: upstream.port || undefined,
    path: req.url,
    method: req.method,
    headers,
    agent: false, // fresh connection per request, no keep-alive reuse
    timeout: 20000
  }, upstreamRes => {
    const responseHeaders = {
      ...upstreamRes.headers,
      ...corsHeaders(req)
    }
    res.writeHead(upstreamRes.statusCode || 502, responseHeaders)
    upstreamRes.pipe(res)
  })

  upstreamReq.on('timeout', () => {
    upstreamReq.destroy(new Error('upstream timeout'))
  })
  upstreamReq.on('error', err => {
    console.error('[supabase-proxy] upstream error:', err.message)
    if (!res.headersSent) {
      res.writeHead(502, { 'content-type': 'application/json', ...corsHeaders(req) })
      res.end(JSON.stringify({ error: 'upstream_error', message: err.message }))
    } else {
      res.destroy()
    }
  })
  req.on('aborted', () => upstreamReq.destroy())
  req.pipe(upstreamReq)
})

server.listen(port, '127.0.0.1', () => {
  console.log(`[supabase-proxy] listening on http://127.0.0.1:${port} -> ${upstream.origin}`)
})

function shutdown () {
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(0), 2000).unref()
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
