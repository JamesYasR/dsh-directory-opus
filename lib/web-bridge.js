/** Route DSH's open-in-app Explorer launch through Directory Opus. */
import { stat } from 'node:fs/promises'
import { win32 } from 'node:path'
import { openInOpus } from './opus.js'

const ORIGINAL = Symbol.for('cordis.original')
const OPEN_ROUTE = '/open-in-app/open'
const MAX_BODY_BYTES = 64 * 1024

function sendJson(res, status, payload) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(payload))
}

async function readBody(req, limit) {
  const chunks = []
  let total = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += buffer.length
    if (total > limit) return null
    chunks.push(buffer)
  }
  return Buffer.concat(chunks, total)
}

/** Supply the original handler with the consumed body as a fresh async stream. */
function replayRequest(req, body) {
  return {
    headers: req.headers,
    method: req.method,
    url: req.url,
    async *[Symbol.asyncIterator]() {
      yield body
    },
  }
}

/**
 * Install the Web request middleware for the built-in open-in-app route.
 * Admission is checked with WebServer's own authorize pass before reading the
 * body; only authenticated owners can reach the intercepted action.
 * @param ctx - Host context, read optionally for webServer so non-Web hosts work.
 * @param config - live plugin configuration.
 * @param options - injection seams for the opener and tests.
 * @returns the Cordis listener disposer.
 */
export function installOpenInAppBridge(
  ctx,
  config,
  {
    open = (targetPath, signal) => openInOpus(targetPath, signal),
    platform = process.platform,
    statPath = stat,
  } = {},
) {
  if (platform !== 'win32') return () => {}

  const handler = async (req, res, next) => {
    let enabled = false
    try {
      enabled = config.enabled.get() === true
    } catch {
      enabled = false
    }
    if (!enabled) return await next()

    let target
    try {
      target = new URL(req.url ?? '/', 'http://x')
    } catch {
      return await next()
    }
    if (target.pathname !== OPEN_ROUTE || req.method !== 'POST') return await next()
    const contentType = String(req.headers['content-type'] ?? '')
    if (contentType.split(';', 1)[0].trim().toLowerCase() !== 'application/json') return await next()
    // Chromium's fetch sends this small JSON body without Content-Length, so
    // an absent header must continue to the bounded reader below. A declared
    // oversized body is left to WebServer's original route to refuse.
    const rawLength = req.headers['content-length']
    if (typeof rawLength === 'string') {
      const contentLength = Number(rawLength)
      if (!Number.isSafeInteger(contentLength) || contentLength < 0 || contentLength > MAX_BODY_BYTES) {
        return await next()
      }
    }

    let server
    try {
      server = ctx.get('webServer')
    } catch {
      return await next()
    }
    server = server?.[ORIGINAL] ?? server
    if (server === undefined || !(server.exact instanceof Map)) return await next()
    // The map is WebServer's live exact-route table. Accessing it after the
    // route is registered keeps this plugin independent of Host load order.
    const route = server.exact.get(OPEN_ROUTE)
    if (route === undefined || typeof route.handler !== 'function' || typeof server.authorize !== 'function') {
      return await next()
    }

    const abort = new AbortController()
    const onClose = () => {
      if (!abort.signal.aborted) abort.abort()
    }
    res.once('close', onClose)
    try {
      // This is the same admission pass WebServer runs before dispatch. Calling
      // it here prevents the pre-route middleware from bypassing authentication.
      const admission = server.authorize({
        headers: req.headers,
        method: req.method,
        url: target,
        transport: 'http',
        signal: abort.signal,
        socket: req.socket,
      }, route.auth)
      if (admission.kind !== 'allow' || admission.peer?.principal?.kind !== 'owner') {
        return await next()
      }

      let body
      try {
        body = await readBody(req, MAX_BODY_BYTES)
      } catch {
        if (!res.writableEnded) {
          sendJson(res, 400, { code: 'bad-request', message: 'request body unreadable' })
        }
        return
      }
      if (body === null) {
        sendJson(res, 413, { code: 'payload-too-large', message: 'request body is too large' })
        return
      }

      let payload
      try {
        payload = JSON.parse(body.toString('utf8'))
      } catch {
        return await Reflect.apply(route.handler, route, [replayRequest(req, body), res, admission.peer])
      }
      const record = payload !== null && typeof payload === 'object' && !Array.isArray(payload)
      const app = record ? payload.app : undefined
      const path = record ? payload.path : undefined
      let useOpus = false
      if (app === 'explorer' && typeof path === 'string' && path.length > 0 && win32.isAbsolute(path)) {
        try {
          useOpus = (await statPath(path)).isDirectory()
        } catch {
          useOpus = false
        }
      }
      if (!useOpus) {
        return await Reflect.apply(route.handler, route, [replayRequest(req, body), res, admission.peer])
      }

      try {
        await open(path, abort.signal)
      } catch {
        if (abort.signal.aborted) return
        if (!res.writableEnded) {
          sendJson(res, 502, {
            code: 'launch-failed',
            message: 'failed to launch explorer through Directory Opus',
          })
        }
        return
      }
      if (!res.writableEnded && !res.headersSent) sendJson(res, 200, { ok: true })
    } finally {
      res.off('close', onClose)
    }
  }

  return ctx.on('webserver/request', handler)
}
