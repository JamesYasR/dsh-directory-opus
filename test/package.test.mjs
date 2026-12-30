import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = dirname(dirname(fileURLToPath(import.meta.url)))

test('manifest declares the bundle, web client, exports, files, and supported DSH range', () => {
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  assert.equal(manifest.name, 'dsh-directory-opus')
  assert.equal(manifest.type, 'module')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(manifest.dsh.client.platform, 'web')
  assert.equal(manifest.dsh.client.immediately, true)
  assert.equal(manifest.exports['./client'], './client.js')
  assert.equal(manifest.exports['./icon'], './icon.svg')
  assert.equal(manifest.exports['./locale/*.json'], './locale/*.json')
  assert.equal(manifest.engines.dsh, '>=0.3.0-rc.2 <0.4.0-0 || >=0.4.0-rc.1 <0.5.0-0')
  assert.ok(manifest.files.includes('lib'))
  assert.ok(manifest.files.includes('client.js'))
  assert.ok(!manifest.dependencies)
})

test('locale metadata and patch row are valid and describe the delivered feature', () => {
  const patch = readFileSync(join(root, 'cordis.patch.yml'), 'utf8')
  assert.match(patch, /id: directory-opus-links/)
  assert.match(patch, /name: dsh-directory-opus/)
  assert.match(patch, /enabled: true/)
  const en = JSON.parse(readFileSync(join(root, 'locale/en.json'), 'utf8'))
  const zh = JSON.parse(readFileSync(join(root, 'locale/zh.json'), 'utf8'))
  assert.match(en.meta.title, /Directory Opus/)
  assert.match(zh.meta.title, /Directory Opus/)
  assert.match(en.meta.description, /Settings → Directory Opus/)
  assert.match(zh.meta.description, /设置 → Directory Opus/)
  assert.equal(en.meta.detail, undefined)
  assert.equal(zh.meta.detail, undefined)
})

test('the icon is a small self-contained SVG without scripting or external resources', () => {
  const icon = readFileSync(join(root, 'icon.svg'), 'utf8')
  assert.match(icon, /viewBox="0 0 36 36"/)
  assert.match(icon, /<linearGradient/)
  assert.doesNotMatch(icon, /<script|<image|<foreignObject|onload=|href=/i)
  assert.ok(Buffer.byteLength(icon) < 256 * 1024)
})
