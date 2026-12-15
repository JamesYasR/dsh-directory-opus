/** Directory Opus discovery and direct, shell-free launching. */
import { execFile as execFileCallback } from 'node:child_process'
import { existsSync } from 'node:fs'
import { win32 } from 'node:path'

const APP_PATHS = [
  'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\dopus.exe',
  'HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\dopus.exe',
  'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\App Paths\\dopus.exe',
]

/**
 * Build the argv that makes Directory Opus show a file selected or open a
 * directory. `Go <file>` navigates to its parent and selects it; NEWTAB reuses
 * an existing matching tab or adds one to the active Lister.
 * @param targetPath - verified canonical Windows path.
 * @returns argv for dopusrt.exe, never a shell command line.
 */
export function buildOpusArgs(targetPath) {
  return ['/cmd:active', 'Go', targetPath, 'NEWTAB=findexisting']
}

/**
 * Decide whether one DSH desktop-file request belongs to the file manager.
 * Explicit application launches and default-application opens of files remain
 * DSH's responsibility; reveal requests and directory opens use Opus.
 * @param input - live switch, Host platform, request, and target kind.
 * @returns whether Directory Opus should handle the request.
 */
export function shouldRouteToOpus({ enabled, platform, request, isDirectory }) {
  if (enabled !== true || platform !== 'win32') return false
  if (request === null || typeof request !== 'object') return false
  if (typeof request.path !== 'string' || request.path.length === 0) return false
  if (request.action === 'reveal') return true
  if (request.application !== undefined) return false
  return isDirectory === true
}

/**
 * Standard installer locations, before consulting the registry.
 * @param env - environment carrying the Windows folder variables.
 * @returns absolute dopusrt.exe candidates in preference order.
 */
export function candidateDopusRtPaths(env = process.env) {
  const directories = []
  for (const root of [env.ProgramFiles, env.ProgramW6432, env['ProgramFiles(x86)']]) {
    if (typeof root === 'string' && root.length > 0) {
      directories.push(win32.join(root, 'GPSoftware', 'Directory Opus'))
    }
  }
  if (typeof env.LOCALAPPDATA === 'string' && env.LOCALAPPDATA.length > 0) {
    directories.push(win32.join(env.LOCALAPPDATA, 'Programs', 'GPSoftware', 'Directory Opus'))
  }
  const seen = new Set()
  const candidates = []
  for (const directory of directories) {
    const candidate = win32.join(directory, 'dopusrt.exe')
    const key = candidate.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    candidates.push(candidate)
  }
  return candidates
}

/**
 * Read the install directory from `reg query ... /ve` output. Both REG_SZ and
 * REG_EXPAND_SZ are accepted; localized `(Default)` labels do not matter.
 * @param output - UTF-8 reg.exe stdout.
 * @returns the executable directory, when the value names dopus.exe.
 */
export function parseDopusInstallDir(output) {
  const line = String(output).split(/\r?\n/).find(candidate => /\bREG_(?:EXPAND_)?SZ\b/i.test(candidate))
  if (line === undefined) return undefined
  const match = /\bREG_(?:EXPAND_)?SZ\s+(.+?)\s*$/i.exec(line)
  if (match === null) return undefined
  const executable = match[1].trim().replace(/^"|"$/g, '')
  if (!executable.toLowerCase().endsWith('dopus.exe')) return undefined
  return win32.dirname(executable)
}

function registryQuery(regExe, key, exec, timeoutMs) {
  return new Promise((resolve) => {
    try {
      exec(
        regExe,
        ['query', key, '/ve'],
        { encoding: 'utf8', windowsHide: true, timeout: timeoutMs, maxBuffer: 64 * 1024 },
        (error, stdout) => {
          if (error) {
            resolve(undefined)
            return
          }
          resolve(parseDopusInstallDir(stdout))
        },
      )
    } catch {
      resolve(undefined)
    }
  })
}

/**
 * Query the App Paths records written by the Directory Opus installer.
 * @param env - environment supplying SystemRoot.
 * @param exec - injectable child_process.execFile for tests.
 * @returns the executable directory, or undefined when no record resolves it.
 */
export async function queryDopusInstallDir(env = process.env, exec = execFileCallback) {
  const systemRoot = env.SystemRoot ?? env.windir
  const regExe = typeof systemRoot === 'string' && systemRoot.length > 0
    ? win32.join(systemRoot, 'System32', 'reg.exe')
    : 'reg.exe'
  for (const key of APP_PATHS) {
    const directory = await registryQuery(regExe, key, exec, 3000)
    if (directory !== undefined) return directory
  }
  return undefined
}

/**
 * Find dopusrt.exe in the standard install locations and then App Paths.
 * @param options - environment and injectable filesystem/registry seams.
 * @returns absolute dopusrt.exe path, or null when Directory Opus is absent.
 */
export async function findDopusRt({
  env = process.env,
  exists = existsSync,
  query = () => queryDopusInstallDir(env),
} = {}) {
  for (const candidate of candidateDopusRtPaths(env)) {
    if (exists(candidate)) return candidate
  }
  try {
    const installDirectory = await query()
    if (typeof installDirectory === 'string' && installDirectory.length > 0) {
      const candidate = win32.join(installDirectory, 'dopusrt.exe')
      if (exists(candidate)) return candidate
    }
  } catch {
    // Detection failures are reported as not found by openInOpus; they are not
    // allowed to escape as an unrelated startup failure.
  }
  return null
}

/** Resolve dopusrt.exe using the real environment. */
export function resolveDopusRt() {
  return findDopusRt()
}

/**
 * Send one verified local path to Directory Opus without a shell.
 * @param targetPath - path already verified by DSH's desktopFiles service.
 * @param signal - caller lifetime; aborts the helper process while handing off.
 * @param options - resolver, process runner, and timeout seams.
 * @returns after dopusrt.exe accepts the command.
 */
export async function openInOpus(
  targetPath,
  signal,
  {
    resolveExecutable = resolveDopusRt,
    exec = execFileCallback,
    timeoutMs = 15000,
  } = {},
) {
  const executable = await resolveExecutable()
  if (typeof executable !== 'string' || executable.length === 0) {
    throw new Error(
      'Directory Opus was not found. Install Directory Opus, or turn off the Directory Opus file links switch to restore the default file manager.',
    )
  }
  signal?.throwIfAborted?.()
  await new Promise((resolve, reject) => {
    try {
      exec(
        executable,
        buildOpusArgs(targetPath),
        {
          encoding: 'utf8',
          windowsHide: true,
          timeout: timeoutMs,
          maxBuffer: 64 * 1024,
          signal,
        },
        (error, _stdout, stderr) => {
          if (error === null) {
            resolve()
            return
          }
          if (signal?.aborted) {
            reject(signal.reason ?? error)
            return
          }
          const detail = typeof stderr === 'string' ? stderr.trim() : ''
          const wrapped = new Error(
            `Directory Opus could not open the path: ${detail.length > 0 ? detail : error.message}`,
            { cause: error },
          )
          if (error.code !== undefined) wrapped.code = error.code
          reject(wrapped)
        },
      )
    } catch (error) {
      reject(error)
    }
  })
}
