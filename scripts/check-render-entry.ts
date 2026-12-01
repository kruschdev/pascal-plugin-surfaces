/**
 * Entry boundary gate matching pascalorg/plugin-trees & DECISIONS.md E-001/E-016:
 * 1. `./render` must bundle with ZERO imports from `@pascal-app/editor` or `next`.
 * 2. `./cad` must bundle with ZERO imports from `react`, `react-dom`, `@pascal-app/editor`, or `next`.
 * 3. `./agent-tools` must bundle with ZERO imports from `three`, `react`, `@pascal-app/viewer`, or `@pascal-app/editor`.
 * 4. `./agent-operations` must bundle with ZERO imports from `three`, `react`, `@pascal-app/viewer`, or `@pascal-app/editor`.
 * 5. `./surfaces` must bundle with ZERO imports from `three`, `react`, `@pascal-app/*`, or `next`.
 * 6. Negative probe: `.` (root entry) MUST reach `@pascal-app/editor` so the gate cannot silently pass blind.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { BunPlugin } from 'bun'

const root = fileURLToPath(new URL('..', import.meta.url))

type Hit = { specifier: string; importer: string }

function isAllowedAgentToolsExternal(spec: string): boolean {
  return (
    spec === 'zod' ||
    spec.startsWith('zod/') ||
    spec === '@pascal-app/core' ||
    spec.startsWith('@pascal-app/core/')
  )
}

function resolveLocalTsFile(fromFile: string, relSpec: string): string | null {
  const base = path.resolve(path.dirname(fromFile), relSpec)
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
  ]
  for (const cand of candidates) {
    try {
      if (fs.statSync(cand).isFile()) return cand
    } catch {}
  }
  return null
}

function extractModuleSpecifiers(sourceText: string): string[] {
  const stripped = sourceText.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')
  const specs: string[] = []
  const patterns = [
    /(?:^|[;\n])\s*import\s*['"]([^'"]+)['"]/g,
    /(?:^|[;\n])\s*(?:import|export)\s+(?:type\s+)?[\w*{}\s,$]+?\s+from\s*['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ]
  for (const re of patterns) {
    let m: RegExpExecArray | null
    while ((m = re.exec(stripped)) !== null) {
      if (m[1]) specs.push(m[1])
    }
  }
  return specs
}

async function checkForbidden(entry: string, pattern: RegExp): Promise<Hit[]> {
  const hits: Hit[] = []
  const seenHits = new Set<string>()
  const visitedFiles = new Set<string>()

  const recordHit = (specifier: string, importerPath: string) => {
    const importer = importerPath.replace(root, '')
    const key = `${importer}::${specifier}`
    if (seenHits.has(key)) return
    seenHits.add(key)
    hits.push({ specifier, importer })
  }

  const scanSourceFile = (filePath: string) => {
    const normalized = path.resolve(filePath)
    if (visitedFiles.has(normalized)) return
    if (!normalized.startsWith(root) || normalized.includes(`${path.sep}node_modules${path.sep}`)) return
    visitedFiles.add(normalized)

    const slashPath = normalized.replace(/\\/g, '/')
    if (entry !== 'src/index.ts' && /\/src\/ui(\/|$)/.test(slashPath)) {
      recordHit(slashPath.replace(root.replace(/\\/g, '/'), ''), normalized)
    }

    let text: string
    try {
      text = fs.readFileSync(normalized, 'utf8')
    } catch {
      return
    }

    for (const spec of extractModuleSpecifiers(text)) {
      if (pattern.test(spec)) {
        recordHit(spec, normalized)
      }
      if (spec.startsWith('.')) {
        const resolvedRel = path.resolve(path.dirname(normalized), spec).replace(/\\/g, '/')
        if (entry !== 'src/index.ts' && /\/src\/ui(\/|$)/.test(resolvedRel)) {
          recordHit(spec, normalized)
          continue
        }
        const targetFile = resolveLocalTsFile(normalized, spec)
        if (targetFile) scanSourceFile(targetFile)
      } else if (
        entry === 'src/agent-tools.ts' &&
        !spec.startsWith('/') &&
        !isAllowedAgentToolsExternal(spec)
      ) {
        recordHit(spec, normalized)
      }
    }
  }

  const gate: BunPlugin = {
    name: 'entry-boundary-gate',
    setup(build) {
      build.onResolve({ filter: pattern }, (args) => {
        recordHit(args.path, args.importer)
        return { path: args.path, external: true }
      })
      if (entry !== 'src/index.ts') {
        build.onResolve({ filter: /^\./ }, (args) => {
          if (!args.importer) return undefined
          const resolved = path.resolve(path.dirname(args.importer), args.path).replace(/\\/g, '/')
          if (/\/src\/ui(\/|$)/.test(resolved)) {
            recordHit(args.path, args.importer)
            return { path: args.path, external: true }
          }
          return undefined
        })
      }
      if (entry === 'src/agent-tools.ts') {
        build.onResolve({ filter: /^[^./]/ }, (args) => {
          if (
            args.importer &&
            args.importer.startsWith(root) &&
            !args.importer.includes(`${path.sep}node_modules${path.sep}`) &&
            !isAllowedAgentToolsExternal(args.path)
          ) {
            recordHit(args.path, args.importer)
            return { path: args.path, external: true }
          }
          return undefined
        })
      }
      build.onLoad({ filter: /\.[cm]?tsx?$/ }, (args) => {
        scanSourceFile(args.path)
        return undefined
      })
    },
  }

  const entryAbs = `${root}${entry.replace(/^\.\//, '')}`
  scanSourceFile(entryAbs)

  const result = await Bun.build({
    entrypoints: [entryAbs],
    target: 'browser',
    format: 'esm',
    splitting: true,
    external: ['react', 'react-dom', 'three', 'zod', 'zustand', 'next', 'next/*', '@pascal-app/*', '@kruschdev/pascal-mep-kernel', '@kruschdev/pascal-mep-kernel/*'],
    plugins: [gate],
    throw: false,
  })

  if (!result.success) {
    for (const log of result.logs) console.error(log)
    throw new Error(`Bundling ${entry} failed`)
  }
  return hits
}

const renderEntry = 'src/render.ts'
const cadEntry = 'src/cad/index.ts'
const agentToolsEntry = 'src/agent-tools.ts'
const agentOperationsEntry = 'src/agent-operations.ts'
const surfacesEntry = 'src/surfaces/index.ts'
const rootEntry = 'src/index.ts'

const renderHits = await checkForbidden(
  renderEntry,
  /^(?:(?:@pascal-app\/editor|next|fs|path|os|crypto|child_process|http|https|net|tls|url|util|stream|events|buffer|zlib|worker_threads|module|readline|inspector|perf_hooks|async_hooks|v8|vm|dns|dgram)(?:\/|$)|node:|bun:)/,
)
if (renderHits.length > 0) {
  console.error(`./render (${renderEntry}) reaches editor-only modules:`)
  for (const hit of renderHits) console.error(`  ${hit.importer} -> ${hit.specifier}`)
  process.exit(1)
}

const cadHits = await checkForbidden(
  cadEntry,
  /^(?:(?:react|react-dom|zustand|@pascal-app\/editor|@pascal-app\/viewer|next|fs|path|os|crypto|child_process|http|https|net|tls|url|util|stream|events|buffer|zlib|worker_threads|module|readline|inspector|perf_hooks|async_hooks|v8|vm|dns|dgram)(?:\/|$)|node:|bun:)/,
)
if (cadHits.length > 0) {
  console.error(`./cad (${cadEntry}) must remain editor-free & React-free:`)
  for (const hit of cadHits) console.error(`  ${hit.importer} -> ${hit.specifier}`)
  process.exit(1)
}

const agentToolsHits = await checkForbidden(
  agentToolsEntry,
  /^(?:(?:three|react|react-dom|zustand|@pascal-app\/viewer|@pascal-app\/editor|next|fs|path|os|crypto|child_process|http|https|net|tls|url|util|stream|events|buffer|zlib|worker_threads|module|readline|inspector|perf_hooks|async_hooks|v8|vm|dns|dgram)(?:\/|$)|node:|bun:)/,
)
if (agentToolsHits.length > 0) {
  console.error(`./agent-tools (${agentToolsEntry}) violates Zod-only contract purity:`)
  for (const hit of agentToolsHits) console.error(`  ${hit.importer} -> ${hit.specifier}`)
  process.exit(1)
}

const agentOperationsHits = await checkForbidden(
  agentOperationsEntry,
  /^(?:(?:three|react|react-dom|zustand|@pascal-app\/viewer|@pascal-app\/editor|next|fs|path|os|crypto|child_process|http|https|net|tls|url|util|stream|events|buffer|zlib|worker_threads|module|readline|inspector|perf_hooks|async_hooks|v8|vm|dns|dgram)(?:\/|$)|node:|bun:)/,
)
if (agentOperationsHits.length > 0) {
  console.error(`./agent-operations (${agentOperationsEntry}) violates headless MCP/runtime purity:`)
  for (const hit of agentOperationsHits) console.error(`  ${hit.importer} -> ${hit.specifier}`)
  process.exit(1)
}

const surfacesHits = await checkForbidden(
  surfacesEntry,
  /^(?:(?:three|react|react-dom|zustand|next|fs|path|os|crypto|child_process|http|https|net|tls|url|util|stream|events|buffer|zlib|worker_threads|module|readline|inspector|perf_hooks|async_hooks|v8|vm|dns|dgram)(?:\/|$)|@pascal-app\/|node:|bun:)/,
)
if (surfacesHits.length > 0) {
  console.error(`./surfaces (${surfacesEntry}) must remain pure framework-free TypeScript:`)
  for (const hit of surfacesHits) console.error(`  ${hit.importer} -> ${hit.specifier}`)
  process.exit(1)
}

const probeHits = await checkForbidden(rootEntry, /^(@pascal-app\/editor|next)(\/|$)/)
if (!probeHits.some((hit) => hit.specifier.startsWith('@pascal-app/editor'))) {
  console.error(`Negative probe failed: root entry (${rootEntry}) should reach @pascal-app/editor`)
  process.exit(1)
}

console.log(
  `Entry boundary gates PASSED (5/5): ./render editor-free, ./cad editor-free, ./agent-tools Zod-pure, ./agent-operations headless-pure, ./surfaces framework-free (negative probe caught ${probeHits.length} editor import(s) from root).`,
)
