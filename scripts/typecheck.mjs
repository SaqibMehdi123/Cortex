// Typecheck with a known baseline: the two vendored/script directories below
// have pre-existing errors from third-party snapshots (pg-embed is an
// untouched snapshot of embedded-postgres; skills/image-edit is vendored SDK
// sample code). Everything else must be clean, and the script exits non-zero
// on any new error, so CI and local runs use the exact same gate.
//
//   node scripts/typecheck.mjs
import { spawnSync } from 'node:child_process'

const BASELINE_FILES = ['scripts/pg-embed', 'skills/image-edit']

const res = spawnSync('node_modules/.bin/tsc', ['--noEmit', '--pretty', 'false'], {
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'pipe'],
})

const out = `${res.stdout || ''}${res.stderr || ''}`
const lines = out.split('\n').filter(Boolean)

const real = lines.filter((line) => /^\S+\(/.test(line) && !BASELINE_FILES.some((f) => line.startsWith(f)))
const otherNoise = lines.filter((line) => !/^\S+\(/.test(line))

for (const line of otherNoise) console.error(line)
if (real.length > 0) {
  console.error(`\nTypeScript found ${real.length} error(s) outside the known baseline:`)
  for (const line of real) console.error(`  ${line}`)
  process.exit(1)
}

console.log('[typecheck] clean (baseline files excluded: ' + BASELINE_FILES.join(', ') + ')')
