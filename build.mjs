// Builds the web app into dist/.
import { build } from 'esbuild'
import { copyFileSync } from 'node:fs'

// The browser tests can replace rs.js, see acceptance/rs-stub.
const stub = Boolean(process.env.RS_STUB)
const outdir = stub ? 'dist-stub' : 'dist'

await build({
  entryPoints: { app: 'app.js' }, outdir,
  alias: stub ? { remotestoragejs: './acceptance/rs-stub/index.mjs' } : {},
  bundle: true, minify: true, format: 'iife', target: 'es2022', logLevel: 'info', charset: 'utf8',
  // The all-backends build has Node's crypto as an optional fallback.
  external: ['crypto']
})
for (const file of ['index.html', 'style.css', 'favicon.svg', 'manifest.json']) copyFileSync(file, outdir + '/' + file)
