import { build } from 'esbuild'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { pathToFileURL } from 'node:url'

const dir = mkdtempSync(join(tmpdir(), 'lco-test-'))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))

const stubs = {
  name: 'stubs',
  setup(b) {
    b.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'stub' }))
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
      contents: `export const app = { getPath: () => ${JSON.stringify(dir)}, getVersion: () => '1.0.3', isPackaged: true }; export const net = {}`
    }))
    b.onResolve({ filter: /\?raw$/ }, (a) => ({ path: resolve(dirname(a.importer), a.path.slice(0, -4)), namespace: 'raw' }))
    b.onLoad({ filter: /.*/, namespace: 'raw' }, (a) => ({ contents: readFileSync(a.path, 'utf8'), loader: 'text' }))
  }
}

/** Bundel beberapa modul main process menjadi satu (berbagi state yang sama), dengan Electron diganti tiruan */
export async function load(...files) {
  const outfile = join(dir, `${Math.random().toString(36).slice(2)}.mjs`)
  await build({
    stdin: { contents: files.map((f) => `export * from './src/${f}'`).join('\n'), resolveDir: process.cwd() },
    bundle: true, platform: 'node', format: 'esm', outfile, plugins: [stubs], external: ['tiktok-live-connector'], logLevel: 'error',
    // ws memakai require() untuk modul bawaan Node
    banner: { js: `import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);` }
  })
  return import(pathToFileURL(outfile).href)
}
