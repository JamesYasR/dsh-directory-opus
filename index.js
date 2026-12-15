/**
 * Host half of Directory Opus file links.
 *
 * DSH sends file-manager operations through two independent native paths:
 * `desktopFiles.open` (revealing files, opening folders) and the `explorer`
 * entry of open-in-app (workspace directory menus). Both bridges below route
 * only those operations through Directory Opus while the switch is on.
 */
import Schema from '@deepseek-ai/schemastery'
import { installDesktopFilesBridge } from './lib/desktop-bridge.js'
import { resolveDopusRt, openInOpus } from './lib/opus.js'
import { installOpenInAppBridge } from './lib/web-bridge.js'

export const name = 'directory-opus-links'

/** `desktopFiles` is DSH's verified native file-action service. */
export const inject = ['desktopFiles']

export const Config = Schema.object({
  /** Whether DSH file-manager operations use Directory Opus. Volatile for live UI editing. */
  enabled: Schema.boolean().default(true).volatile(),
})

const ORIGINAL = Symbol.for('cordis.original')

/**
 * Install the bridges for one plugin activation. The bridges stay installed
 * for the activation's lifetime and consult the live `enabled` value per call;
 * disposing the effects restores DSH's original opener.
 * @param ctx - Host context with the desktopFiles service.
 * @param config - validated reactive plugin configuration.
 */
export function apply(ctx, config) {
  let executablePath
  const resolveExecutable = async () => {
    if (executablePath !== undefined) return executablePath
    executablePath = await resolveDopusRt()
    return executablePath
  }
  const open = (targetPath, signal) => openInOpus(targetPath, signal, { resolveExecutable })

  const desktopProxy = ctx.desktopFiles
  const desktopService = desktopProxy?.[ORIGINAL] ?? desktopProxy
  if (desktopService !== undefined && typeof desktopService.open === 'function') {
    ctx.effect(
      () => installDesktopFilesBridge({ service: desktopService, config, open }),
      'directory-opus-links: desktop files bridge',
    )
  }

  ctx.effect(
    () => installOpenInAppBridge(ctx, config, { open }),
    'directory-opus-links: open-in-app bridge',
  )
}
