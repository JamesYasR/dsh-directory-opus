import test from 'node:test'
import assert from 'node:assert/strict'
import { win32 } from 'node:path'
import {
  buildOpusArgs,
  candidateDopusRtPaths,
  findDopusRt,
  openInOpus,
  parseDopusInstallDir,
  shouldRouteToOpus,
} from '../lib/opus.js'

test('buildOpusArgs keeps a path with spaces, commas, and CJK as one argv element', () => {
  const target = 'D:\\作品 文件夹\\a,b=c & test.txt'
  assert.deepEqual(buildOpusArgs(target), ['/cmd:active', 'Go', target, 'NEWTAB=findexisting'])
})

test('shouldRouteToOpus covers reveal and directory opens but preserves app launches', () => {
  const base = { enabled: true, platform: 'win32', request: { path: 'C:\\work\\a.txt' }, isDirectory: false }
  assert.equal(shouldRouteToOpus(base), false, 'default application open of a file stays native')
  assert.equal(shouldRouteToOpus({ ...base, request: { ...base.request, action: 'reveal' } }), true)
  assert.equal(shouldRouteToOpus({ ...base, isDirectory: true }), true)
  assert.equal(shouldRouteToOpus({ ...base, request: { ...base.request, action: 'reveal', application: 'code.exe' } }), true)
  assert.equal(shouldRouteToOpus({ ...base, request: { ...base.request, application: 'code.exe' } }), false)
  assert.equal(shouldRouteToOpus({ ...base, request: { ...base.request, action: 'reveal' }, enabled: false }), false)
  assert.equal(shouldRouteToOpus({ ...base, request: { ...base.request, action: 'reveal' }, platform: 'darwin' }), false)
  assert.equal(shouldRouteToOpus({ ...base, request: { path: '' }, isDirectory: true }), false)
})

test('candidateDopusRtPaths returns standard Windows locations without duplicates', () => {
  const env = {
    ProgramFiles: 'C:\\Program Files',
    ProgramW6432: 'C:\\Program Files',
    'ProgramFiles(x86)': 'C:\\Program Files (x86)',
    LOCALAPPDATA: 'C:\\Users\\A\\AppData\\Local',
  }
  assert.deepEqual(candidateDopusRtPaths(env), [
    win32.join('C:\\Program Files', 'GPSoftware', 'Directory Opus', 'dopusrt.exe'),
    win32.join('C:\\Program Files (x86)', 'GPSoftware', 'Directory Opus', 'dopusrt.exe'),
    win32.join('C:\\Users\\A\\AppData\\Local', 'Programs', 'GPSoftware', 'Directory Opus', 'dopusrt.exe'),
  ])
})

test('parseDopusInstallDir reads localized REG_SZ App Paths output', () => {
  const output = [
    'HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\dopus.exe',
    '    (默认)    REG_SZ    C:\\Program Files\\GPSoftware\\Directory Opus\\dopus.exe',
    '',
  ].join('\r\n')
  assert.equal(parseDopusInstallDir(output), 'C:\\Program Files\\GPSoftware\\Directory Opus')
  assert.equal(parseDopusInstallDir('    (Default)    REG_EXPAND_SZ    "D:\\Apps\\Opus\\dopus.exe"'), 'D:\\Apps\\Opus')
  assert.equal(parseDopusInstallDir('    (Default)    REG_SZ    C:\\Other\\other.exe'), undefined)
  assert.equal(parseDopusInstallDir(''), undefined)
})

test('findDopusRt prefers a standard location, then the registered install directory', async () => {
  const env = { ProgramFiles: 'C:\\Program Files' }
  const standard = win32.join(env.ProgramFiles, 'GPSoftware', 'Directory Opus', 'dopusrt.exe')
  let queried = false
  const first = await findDopusRt({
    env,
    exists: candidate => candidate === standard,
    query: () => { queried = true },
  })
  assert.equal(first, standard)
  assert.equal(queried, false)

  const custom = 'D:\\Portable\\Opus'
  let queryCalls = 0
  const second = await findDopusRt({
    env,
    exists: candidate => candidate === win32.join(custom, 'dopusrt.exe'),
    query: async () => { queryCalls += 1; return custom },
  })
  assert.equal(second, win32.join(custom, 'dopusrt.exe'))
  assert.equal(queryCalls, 1)
  assert.equal(await findDopusRt({ env, exists: () => false, query: async () => undefined }), null)
})

test('openInOpus sends the checked argv directly without a shell', async () => {
  const executable = 'C:\\Program Files\\GPSoftware\\Directory Opus\\dopusrt.exe'
  const target = 'D:\\资料\\带空格 文件.txt'
  const calls = []
  const exec = (exe, args, options, callback) => {
    calls.push({ exe, args, options })
    callback(null, '', '')
  }
  await openInOpus(target, undefined, { resolveExecutable: async () => executable, exec })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].exe, executable)
  assert.deepEqual(calls[0].args, ['/cmd:active', 'Go', target, 'NEWTAB=findexisting'])
  assert.equal(calls[0].options.windowsHide, true)
  assert.equal(calls[0].options.timeout, 15000)
  assert.equal('shell' in calls[0].options, false)
})

test('openInOpus reports missing installs, helper failures, and pre-aborted calls', async () => {
  await assert.rejects(
    openInOpus('D:\\x.txt', undefined, { resolveExecutable: async () => null }),
    /Directory Opus was not found/,
  )

  const failed = Object.assign(new Error('exit 5'), { code: 5 })
  await assert.rejects(
    openInOpus('D:\\x.txt', undefined, {
      resolveExecutable: async () => 'dopusrt.exe',
      exec: (_exe, _args, _options, callback) => callback(failed, '', 'access denied'),
    }),
    /Directory Opus could not open the path: access denied/,
  )

  let called = false
  const abort = new AbortController()
  abort.abort(new Error('stop now'))
  await assert.rejects(
    openInOpus('D:\\x.txt', abort.signal, {
      resolveExecutable: async () => 'dopusrt.exe',
      exec: () => { called = true },
    }),
    /stop now/,
  )
  assert.equal(called, false)
})
