import test from 'node:test'
import assert from 'node:assert/strict'
import { installDesktopFilesBridge } from '../lib/desktop-bridge.js'

function fixture({ enabled = true, directory = false } = {}) {
  const originalCalls = []
  const verified = []
  const opusCalls = []
  // DSH's real service method lives on the prototype; the bridge adds and
  // removes its own instance property over it.
  const service = Object.create({
    async open(request) {
      originalCalls.push(request)
      return 'original'
    },
    async verifyDesktopPath(path) {
      verified.push(path)
      return path
    },
  })
  const config = { enabled: { get: () => enabled } }
  const dispose = installDesktopFilesBridge({
    service,
    config,
    platform: 'win32',
    statPath: async () => ({ isDirectory: () => directory }),
    open: async path => { opusCalls.push(path); return 'opus' },
  })
  return { service, config, dispose, originalCalls, verified, opusCalls }
}

test('revealing a file routes the verified Host path through Opus', async () => {
  const f = fixture()
  const request = { path: 'C:\\work\\报告.txt', action: 'reveal' }
  assert.equal(await f.service.open(request), 'opus')
  assert.deepEqual(f.opusCalls, ['C:\\work\\报告.txt'])
  assert.deepEqual(f.originalCalls, [])
  assert.deepEqual(f.verified, ['C:\\work\\报告.txt'])
})

test('directory opens use Opus while default file opens and explicit apps stay native', async () => {
  const dirs = fixture({ directory: true })
  assert.equal(await dirs.service.open({ path: 'C:\\work' }), 'opus')
  assert.deepEqual(dirs.opusCalls, ['C:\\work'])
  assert.deepEqual(dirs.originalCalls, [])

  const files = fixture()
  assert.equal(await files.service.open({ path: 'C:\\work\\notes.md' }), 'original')
  assert.deepEqual(files.opusCalls, [])
  assert.equal(files.originalCalls.length, 1)

  const explicit = fixture({ directory: true })
  assert.equal(await explicit.service.open({ path: 'C:\\work', application: 'code.exe' }), 'original')
  assert.deepEqual(explicit.opusCalls, [])
  assert.deepEqual(explicit.verified, [])
  assert.equal(explicit.originalCalls.length, 1)
})

test('the live switch and platform are re-read on every call, and disposal restores DSH', async () => {
  const f = fixture({ directory: true })
  f.config.enabled.get = () => false
  assert.equal(await f.service.open({ path: 'C:\\work' }), 'original')
  assert.deepEqual(f.opusCalls, [])

  f.config.enabled.get = () => true
  assert.equal(await f.service.open({ path: 'C:\\work' }), 'opus')
  f.dispose()
  f.dispose()
  assert.equal(Object.hasOwn(f.service, 'open'), false)
  f.config.enabled.get = () => true
  assert.equal(await f.service.open({ path: 'C:\\work', action: 'reveal' }), 'original')
  assert.equal(f.originalCalls.length, 2)
})

test('a target kind lookup failure falls back to the original service', async () => {
  const originalCalls = []
  const service = Object.create({
    async open(request) {
      originalCalls.push(request)
      return 'original'
    },
    async verifyDesktopPath(path) {
      return path
    },
  })
  const dispose = installDesktopFilesBridge({
    service,
    config: { enabled: { get: () => true } },
    platform: 'win32',
    statPath: async () => { throw Object.assign(new Error('missing'), { code: 'ENOENT' }) },
    open: async () => 'opus',
  })
  assert.equal(await service.open({ path: 'C:\\work\\gone.txt', action: 'reveal' }), 'original')
  assert.equal(originalCalls.length, 1)
  dispose()
  assert.equal(Object.hasOwn(service, 'open'), false)
})
