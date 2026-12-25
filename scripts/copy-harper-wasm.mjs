import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const files = ['harper_wasm_bg.wasm', 'harper_wasm_slim_bg.wasm']

for (const file of files) {
  const src = resolve(root, 'node_modules/harper.js/dist', file)
  const dest = resolve(root, 'public/wasm', file)
  if (existsSync(src)) {
    mkdirSync(dirname(dest), { recursive: true })
    copyFileSync(src, dest)
  }
}
