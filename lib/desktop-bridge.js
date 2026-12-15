/** Intercept verified desktopFiles.open calls for Directory Opus. */
import { stat as fsStat } from 'node:fs/promises'
import { openInOpus, shouldRouteToOpus } from './opus.js'

const BRIDGE = Symbol.for('dsh-directory-opus-links.desktop-files-bridge')

/**
 * Wrap the live desktopFiles service once and attach one activation controller.
 * Existing verification, failures, fallback calls, and disposer restoration
 * remain owned by DSH's service; only a positive Opus decision changes routing.
 * @param options - service, live config, implementation seams, and platform.
 * @returns an idempotent disposer; the last controller restores the service.
 */
export function installDesktopFilesBridge({
  service,
  config,
  open = (targetPath, signal) => openInOpus(targetPath, signal),
  platform = process.platform,
  statPath = fsStat,
}) {
  if (service === null || typeof service !== 'object' || typeof service.open !== 'function') {
    return () => {}
  }

  let bridge = service[BRIDGE]
  if (bridge === undefined) {
    const previousOwn = Object.getOwnPropertyDescriptor(service, 'open')
    const original = service.open
    const controllers = new Set()
    const wrapper = async function (request, signal) {
      for (const controller of [...controllers]) {
        const hostPath = await controller.prepare(request, signal)
        if (hostPath !== undefined) return controller.open(hostPath, signal)
      }
      return Reflect.apply(original, this, [request, signal])
    }
    bridge = { service, controllers, wrapper, previousOwn }
    Object.defineProperty(service, BRIDGE, { value: bridge, configurable: true })
    Object.defineProperty(service, 'open', {
      value: wrapper,
      configurable: true,
      enumerable: false,
      writable: true,
    })
  }

  const controller = {
    async prepare(request, signal) {
      if (platform !== 'win32') return undefined
      let enabled = false
      try {
        enabled = config.enabled.get() === true
      } catch {
        return undefined
      }
      if (!enabled) return undefined
      if (request === null || typeof request !== 'object') return undefined
      if (typeof request.path !== 'string' || request.path.length === 0) return undefined
      // An explicit application choice never becomes a file-manager request.
      if (request.action !== 'reveal' && request.application !== undefined) return undefined
      const verify = service.verifyDesktopPath
      if (typeof verify !== 'function') return undefined

      const hostPath = await Reflect.apply(verify, service, [request.path, signal])
      let isDirectory = false
      try {
        isDirectory = (await statPath(hostPath)).isDirectory()
      } catch {
        // Let DSH's original path opener own the resulting diagnostic.
        return undefined
      }
      if (!shouldRouteToOpus({ enabled: true, platform, request, isDirectory })) return undefined
      return hostPath
    },
    open(hostPath, signal) {
      return open(hostPath, signal)
    },
  }
  bridge.controllers.add(controller)

  let active = true
  return () => {
    if (!active) return
    active = false
    bridge.controllers.delete(controller)
    if (bridge.controllers.size > 0 || service[BRIDGE] !== bridge) return
    if (service.open !== bridge.wrapper) return
    if (bridge.previousOwn === undefined) delete service.open
    else Object.defineProperty(service, 'open', bridge.previousOwn)
    delete service[BRIDGE]
  }
}
