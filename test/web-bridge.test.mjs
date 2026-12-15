import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import { installOpenInAppBridge } from '../lib/web-bridge.js'

class FakeResponse extends EventEmitter {
  constructor() {
    super()
    this.statusCode = 200
    this.headers = {}
    this.body = ''
    this.writableEnded = false
    this.headersSent = false
  }

  setHeader(name, value) {
    this.headers[name.toLowerCase()] = value
  }

  end(body = '') {
    this.body = String(body)
    this.writableEnded = true
    this.headersSent = true
    this.emit('finish')
  }
}

function makeRequest(payload, overrides = {}) {
  const body = Buffer.from(typeof payload === 'string' ? payload : JSON.stringify(payload))
  const req = Readable.from([body])
  req.method = 'POST'
  req.url = '/open-in-app/open'
  req.headers = { 'content-type': 'application/json', 'content-length': String(body.length) }
  req.socket = {}
  Object.assign(req, overrides)
  return req
}

function fixture({ enabled = true, owner = true, directory = 'C:\\project' } = {}) {
  const opened = []
  const original = []
  let middleware
  const route = {
    path: '/open-in-app/open',
    auth: 'required',
    async handler(req, res, _peer) {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      original.push(Buffer.concat(chunks).toString('utf8'))
      res.end('original')
    },
  }
  const server = {
    exact: new Map([['/open-in-app/open', route]]),
    authorize(_request, auth) {
      assert.equal(auth, 'required')
      if (!owner) return { kind: 'deny', status: 403 }
      return { kind: 'allow', peer: { principal: { kind: 'owner' } } }
    },
  }
  const config = { enabled: { get: () => enabled } }
  const ctx = {
    get(name) {
      return name === 'webServer' ? server : undefined
    },
    on(event, handler) {
      assert.equal(event, 'webserver/request')
      middleware = handler
      return () => { middleware = undefined }
    },
  }
  const dispose = installOpenInAppBridge(ctx, config, {
    platform: 'win32',
    open: async path => { opened.push(path) },
    statPath: async path => ({ isDirectory: () => path === directory }),
  })
  return { config, opened, original, middleware, dispose }
}

test('the open-in-app Explorer route launches Opus for a directory and keeps the JSON contract', async () => {
  const f = fixture()
  const res = new FakeResponse()
  let nextCalls = 0
  await f.middleware(makeRequest({ app: 'explorer', path: 'C:\\project' }), res, async () => { nextCalls += 1 })
  assert.deepEqual(f.opened, ['C:\\project'])
  assert.equal(res.statusCode, 200)
  assert.equal(res.body, '{"ok":true}')
  assert.deepEqual(f.original, [])
  assert.equal(nextCalls, 0)
})

test('a chunked browser request without Content-Length is still intercepted', async () => {
  const f = fixture()
  const req = makeRequest({ app: 'explorer', path: 'C:\\project' })
  delete req.headers['content-length']
  const res = new FakeResponse()
  await f.middleware(req, res, async () => {})
  assert.deepEqual(f.opened, ['C:\\project'])
  assert.equal(res.statusCode, 200)
  assert.equal(res.body, '{"ok":true}')
  assert.deepEqual(f.original, [])
})

test('other apps and non-directory Explorer requests replay their body to the original handler', async () => {
  const f = fixture()
  const appRes = new FakeResponse()
  await f.middleware(makeRequest({ app: 'vscode', path: 'C:\\project' }), appRes, async () => {})
  assert.equal(appRes.body, 'original')
  assert.deepEqual(f.opened, [])
  assert.deepEqual(JSON.parse(f.original[0]), { app: 'vscode', path: 'C:\\project' })

  const fileRes = new FakeResponse()
  await f.middleware(makeRequest({ app: 'explorer', path: 'C:\\project\\a.txt' }), fileRes, async () => {})
  assert.equal(fileRes.body, 'original')
  assert.deepEqual(f.opened, [])
  assert.equal(f.original.length, 2)
})

test('the live switch disables interception and non-owner callers never reach the Opus action', async () => {
  const off = fixture({ enabled: false })
  let offNext = 0
  await off.middleware(makeRequest({ app: 'explorer', path: 'C:\\project' }), new FakeResponse(), async () => { offNext += 1 })
  assert.equal(offNext, 1)
  assert.deepEqual(off.opened, [])

  const denied = fixture({ owner: false })
  let deniedNext = 0
  await denied.middleware(makeRequest({ app: 'explorer', path: 'C:\\project' }), new FakeResponse(), async () => { deniedNext += 1 })
  assert.equal(deniedNext, 1)
  assert.deepEqual(denied.opened, [])
})

test('invalid JSON and non-JSON content types are handled by the original route', async () => {
  const f = fixture()
  const invalidRes = new FakeResponse()
  await f.middleware(makeRequest('{'), invalidRes, async () => {})
  assert.equal(invalidRes.body, 'original')
  assert.deepEqual(f.opened, [])

  const textRes = new FakeResponse()
  let nextCalls = 0
  await f.middleware(
    makeRequest({ app: 'explorer', path: 'C:\\project' }, { headers: { 'content-type': 'text/plain', 'content-length': '10' } }),
    textRes,
    async () => { nextCalls += 1 },
  )
  assert.equal(nextCalls, 1)
  assert.deepEqual(f.opened, [])
})

test('an Opus launch failure keeps the open-in-app failure shape and does not claim success', async () => {
  const f = fixture()
  const res = new FakeResponse()
  f.dispose()
  // Reinstall with a rejecting opener over the same fake context.
  let middleware
  const ctx = {
    get: () => ({
      exact: new Map([['/open-in-app/open', { auth: 'required', handler: async (_q, r) => { r.end('original') } }]]),
      authorize: () => ({ kind: 'allow', peer: { principal: { kind: 'owner' } } }),
    }),
    on: (_event, handler) => { middleware = handler; return () => {} },
  }
  installOpenInAppBridge(ctx, { enabled: { get: () => true } }, {
    platform: 'win32',
    statPath: async () => ({ isDirectory: () => true }),
    open: async () => { throw new Error('not found') },
  })
  await middleware(makeRequest({ app: 'explorer', path: 'C:\\project' }), res, async () => {})
  assert.equal(res.statusCode, 502)
  assert.match(res.body, /launch-failed/)
  assert.doesNotMatch(res.body, /"ok":true/)
})
