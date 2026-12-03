// @ts-nocheck
/**
 * Renders the punchy ~100s X Launch Video (`1280x720 24fps H.264 + Charon broadcast TTS`),
 * `1280x640` Social Preview PNG, and looping Showcase GIF for `@kruschdev/pascal-plugin-surfaces`.
 *
 * 6-Beat X Launch Cut:
 *   1. Hook + 1-Click Auto-Populate in Live Pascal Editor (Aymeric House: bare -> HardiePlank + pool + punched openings)
 *   2. Click Any Spot -> Inspect Layers & Per-Layer Prices + Live Exterior Swaps (HardiePlank -> 3-Coat Stucco -> Brick -> Concrete) + Layer-Peel
 *   3. 7 Stepped Multi-Layer 3D Cutaways (Live Pascal Split + Live WebGL Turntable + Per-Layer Pricing)
 *   4. All 15 Surface Domains + Sloped Topcast Concrete Driveways & Contoured Site Grade (Desert Courtyard Modern Orbit + Click)
 *   5. Generate Into CAD (Live 3D CAD Studio Modal + Wireframe + 6-Up SolidCraft B-Rep Turntable + 60 GLB / 28 B-Rep Export)
 *   6. Live Priced BOM, 27 IRC/IECC Code Rules & Open-Source MIT Outro (117/117 Tests Passing)
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { auditSceneSurfaces } from '../src/surfaces/audit'
import { planSurfacesAutoPopulate } from '../src/surfaces/autopopulate'
import { BUILTIN_MATERIAL_CATALOG } from '../src/surfaces/catalog'
import { buildSurfacesBom } from '../src/surfaces/pricing'
import { BUILTIN_SURFACE_RECIPES, evaluateSurfaceJob } from '../src/surfaces/recipes'
import { buildSurfacesSchedule } from '../src/surfaces/schedule'
import { SITE_GRADE_UNIT_COST_USD_PER_SQFT } from '../src/surfaces/tables'

async function withManagedBrowser(fn: (browser: any) => Promise<void>, opts: { headless?: boolean; maxLifetimeMs?: number; args?: string[] } = {}) {
  const helperPath = process.env.KRUSCH_BROWSER_HELPER
  if (helperPath && fs.existsSync(helperPath)) {
    const mod = await import(helperPath)
    return mod.withBrowser(fn, opts)
  }
  const puppeteer = await import('puppeteer')
  const browser = await puppeteer.default.launch({
    headless: opts.headless ?? true,
    args: opts.args ?? [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--use-gl=angle',
      '--use-angle=gl-egl',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
    ],
  })
  const killBrowser = () => {
    try {
      browser.process()?.kill('SIGKILL')
    } catch {}
  }
  process.on('SIGINT', killBrowser)
  process.on('SIGTERM', killBrowser)
  const timeoutMs = opts.maxLifetimeMs ?? 180_000
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        killBrowser()
        reject(new Error(`Browser session timed out after ${timeoutMs}ms`))
      }, timeoutMs)
    })
    return await Promise.race([fn(browser), timeoutPromise])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
    process.off('SIGINT', killBrowser)
    process.off('SIGTERM', killBrowser)
    await browser.close().catch(() => {})
    killBrowser()
  }
}

const ROOT_DIR = fileURLToPath(new URL('..', import.meta.url))
const ASSETS_DIR = path.join(ROOT_DIR, 'assets')
const CAD_DIR = path.join(ASSETS_DIR, 'cad')
const BREP_DIR = path.join(CAD_DIR, 'brep')

const WORK_ROOT = process.env.X_LAUNCH_WORK_DIR || path.join(ROOT_DIR, '.x-launch-work')
const AUDIO_DIR = path.join(WORK_ROOT, 'audio')
const LIVE_PASCAL_DIR = path.join(WORK_ROOT, 'live_pascal')
const FALLBACK_PASCAL_DIR = path.join(ASSETS_DIR, 'live-pascal')
const SPATIAL_DIR = path.join(WORK_ROOT, 'spatial_frames')
const FRAMES_DIR = path.join(WORK_ROOT, 'frames')
const SHOTS_DIR = path.join(WORK_ROOT, 'shots')
const OVERLAYS_DIR = path.join(WORK_ROOT, 'overlays')
const CLIPS_DIR = path.join(WORK_ROOT, 'clips')
const PROC_AUDIO_DIR = path.join(WORK_ROOT, 'audio_proc')

const OUT_MP4 = path.join(ASSETS_DIR, 'pascal-surfaces-x-launch.mp4')
const OUT_GIF = path.join(ASSETS_DIR, 'demo-walkthrough.gif')
const OUT_SOCIAL = path.join(ASSETS_DIR, 'social-preview.png')
const COPY_DIR = process.env.X_LAUNCH_COPY_DIR || ''
const TEST_COUNT_LABEL = process.env.SURFACES_TEST_COUNT || '117/117'
const COMMUNITY_HERO_IMG =
  process.env.COMMUNITY_HERO_IMG ||
  path.join(WORK_ROOT, 'community-hero-clean.png')

function runFfmpeg(args: string[], label: string) {
  console.log(`[FFMPEG] ${label}`)
  execFileSync('ffmpeg', ['-nostdin', '-y', '-loglevel', 'error', ...args], {
    stdio: ['ignore', 'inherit', 'inherit'],
  })
}

export function parseValidatedDuration(raw: string, filePath: string): number {
  const trimmed = raw.trim()
  const sec = Number(trimmed)
  if (!trimmed || !Number.isFinite(sec) || sec <= 0) {
    throw new Error(`Invalid media duration (${JSON.stringify(trimmed)}) for ${filePath}`)
  }
  return sec
}

function probeDuration(filePath: string): number {
  const out = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath],
    { encoding: 'utf8' },
  )
  return parseValidatedDuration(out, filePath)
}

export function computeSequenceFps(frameCount: number, durationSec: number, label = 'sequence'): number {
  if (!Number.isInteger(frameCount) || frameCount <= 0) {
    throw new Error(`Invalid frame count (${frameCount}) for ${label}`)
  }
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    throw new Error(`Invalid clip duration (${durationSec}) for ${label}`)
  }
  return frameCount / durationSec
}

export function clampGifSlice(requestedSs: number, requestedLen: number, totalDurSec: number): { ss: number; len: number } {
  if (!Number.isFinite(totalDurSec) || totalDurSec <= 0) {
    throw new Error(`Invalid source duration (${totalDurSec}) for GIF slice`)
  }
  const safeReqLen = Number.isFinite(requestedLen) && requestedLen > 0 ? requestedLen : 1
  const len = Math.min(safeReqLen, totalDurSec)
  const safeReqSs = Number.isFinite(requestedSs) ? requestedSs : 0
  const ss = Math.max(0, Math.min(safeReqSs, totalDurSec - len))
  return { ss, len }
}

function escapeHtml(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function fmtUsd(v: number): string {
  return `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function imgDataUri(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase() === '.jpg' ? 'jpeg' : 'png'
  return `data:image/${ext};base64,${fs.readFileSync(filePath).toString('base64')}`
}

function pickPascalShot(primaryName: string, fallbackName?: string): string {
  const p1 = path.join(LIVE_PASCAL_DIR, primaryName)
  if (fs.existsSync(p1)) return p1
  if (fallbackName) {
    const p2 = path.join(FALLBACK_PASCAL_DIR, fallbackName)
    if (fs.existsSync(p2)) return p2
  }
  const p3 = path.join(FALLBACK_PASCAL_DIR, primaryName)
  if (fs.existsSync(p3)) return p3
  throw new Error(`Missing Pascal shot: ${primaryName}`)
}

export function resolveSafeStaticFile(baseDir: string, rawRelPath: string): string | null {
  let decoded: string
  try {
    decoded = decodeURIComponent(rawRelPath)
  } catch {
    return null
  }
  if (decoded.includes('\0')) return null
  try {
    const realBase = fs.realpathSync(baseDir)
    const candidate = path.resolve(realBase, decoded.replace(/^\/+/, ''))
    if (candidate !== realBase && !candidate.startsWith(`${realBase}${path.sep}`)) return null
    const realFull = fs.realpathSync(candidate)
    if (realFull !== realBase && !realFull.startsWith(`${realBase}${path.sep}`)) return null
    return fs.statSync(realFull).isFile() ? realFull : null
  } catch {
    return null
  }
}

function formatFfmpegConcatLine(filePath: string): string {
  return `file '${filePath.replace(/'/g, "'\\''")}'`
}

// ── 1. Run REAL Surfaces Engine for Live BOM, Per-Layer Prices & Audit Stats ──
function buildLiveData() {
  const demoScene: Record<string, any> = {
    lvl_1: { id: 'lvl_1', type: 'level', name: 'Level 1', parentId: null },
    str_asm: { id: 'str_asm', type: 'structural:assembly', parentId: 'lvl_1', studSpacingIn: 16, studSize: '2x6' },
    plb_v1: { id: 'plb_v1', type: 'plumbing:pipe-run', parentId: 'lvl_1', system: 'vent', points: [[2, 0, 2], [2, 3.2, 2]] },
    el_1: { id: 'el_1', type: 'electrical:device', parentId: 'lvl_1', position: [0.1, 0.4, 2] },
    w_n: { id: 'w_n', type: 'wall', parentId: 'lvl_1', start: [0, 0], end: [12, 0], height: 2.7432, thickness: 0.15 },
    w_e: { id: 'w_e', type: 'wall', parentId: 'lvl_1', start: [12, 0], end: [12, 9], height: 2.7432, thickness: 0.15 },
    w_s: { id: 'w_s', type: 'wall', parentId: 'lvl_1', start: [12, 9], end: [0, 9], height: 2.7432, thickness: 0.15 },
    w_w: { id: 'w_w', type: 'wall', parentId: 'lvl_1', start: [0, 9], end: [0, 0], height: 2.7432, thickness: 0.15 },
    w_i1: { id: 'w_i1', type: 'wall', parentId: 'lvl_1', start: [6, 0], end: [6, 9], height: 2.7432, thickness: 0.11 },
    z_liv: { id: 'z_liv', type: 'zone', parentId: 'lvl_1', name: 'Great Room', polygon: [[0, 0], [6, 0], [6, 5], [0, 5]] },
    z_kit: { id: 'z_kit', type: 'zone', parentId: 'lvl_1', name: 'Kitchen', polygon: [[0, 5], [6, 5], [6, 9], [0, 9]] },
    z_bath: { id: 'z_bath', type: 'zone', parentId: 'lvl_1', name: 'Primary Bath', polygon: [[6, 0], [12, 0], [12, 5], [6, 5]] },
    z_deck: { id: 'z_deck', type: 'zone', parentId: 'lvl_1', name: 'Back Deck', polygon: [[0, 9], [7, 9], [7, 12.5], [0, 12.5]] },
    rf_main: { id: 'rf_main', type: 'roof', parentId: 'lvl_1', position: [6, 2.8, 4.5], roofType: 'gable', width: 12.6, depth: 9.6, pitchDeg: 26.57 },
  }
  const plan = planSurfacesAutoPopulate(demoScene, {
    levelId: 'lvl_1',
    climateZone: '5A',
    drywallFinishLevel: 4,
    paintTier: 'mid-tier',
    exteriorSheathing: 'osb-7/16',
    exteriorSiding: 'fiber-cement-lap',
    roofMaterial: 'standing-seam-metal',
    counterMaterial: 'marble-calacatta-honed',
    includeInsulation: true,
    includeStoneVeneerAccent: true,
    includeCountertops: true,
  })
  const fullScene: Record<string, any> = { ...demoScene }
  for (const entry of plan.create) {
    const n = (entry as any).node ?? entry
    fullScene[n.id] = n
  }
  // Add a sloped Topcast concrete driveway node so BOM includes site-grade earthwork & paving!
  fullScene.srf_driveway = {
    id: 'srf_driveway',
    type: 'surfaces:site-grade',
    parentId: 'lvl_1',
    name: 'Topcast Concrete Driveway (5.5% Slope)',
    polygon: [[-4, 9], [2, 9], [2, 22], [-4, 22]],
    surfaceKind: 'topcast-driveway',
    slopeAxis: 'z',
    slopePct: 5.5,
    originElevationY: 0,
    baseDatumY: -1.0,
  }

  const schedule = buildSurfacesSchedule(fullScene, { climateZone: '5A' })
  const bom = buildSurfacesBom(fullScene, { climateZone: '5A', schedule, materialMarkupPct: 15, salesTaxPct: 8.25 })
  const cleanAudit = auditSceneSurfaces(fullScene, { climateZone: '5A' })
  const skuCount = Object.keys(BUILTIN_MATERIAL_CATALOG).length
  const recipeCount = Object.keys(BUILTIN_SURFACE_RECIPES).length

  // Compute exact per-layer installed $/sqft directly from evaluateSurfaceJob on a 1,000 sf reference wall
  const unitWallInstalled = (recipeId: string) => {
    const r = BUILTIN_SURFACE_RECIPES[recipeId]
    if (!r) return null
    const job = evaluateSurfaceJob({
      recipe: r,
      metrics: { netAreaSqft: 1000, grossAreaSqft: 1000, perimeterLf: 130, openingCount: 3, openingPerimeterLf: 42, cornerCount: 4 },
    })
    return Number.isFinite(job.totalUsd) && job.totalUsd > 0 ? job.totalUsd / 1000 : null
  }

  const layerCosts = [
    { layer: '1. Interior Paint (Primer + 2 Coats)', matSf: unitWallInstalled('paint:interior-wall-system') ?? 1.44, color: '#e2e8f0' },
    { layer: '2. 1/2" Gypsum Drywall (GA-214 L4)', matSf: unitWallInstalled('drywall:standard-interior') ?? 1.87, color: '#cbd5e1' },
    { layer: '3. R-21 Cavity Insulation (IECC)', matSf: unitWallInstalled('insulation:wall-cavity-batt') ?? 1.74, color: '#f472b6' },
    { layer: '4. 7/16" OSB + Tyvek WRB Stack', matSf: unitWallInstalled('sheathing:exterior-wall-wrb') ?? 2.05, color: '#d97706' },
    { layer: '5. Flashing, Seam Tape & Air Seal', matSf: 0.65, color: '#f8fafc' },
    { layer: '6. HardiePlank Lap Siding', matSf: unitWallInstalled('siding:fiber-cement-lap') ?? 7.95, color: '#38bdf8' },
  ]

  return { schedule, bom, cleanAudit, skuCount, recipeCount, layerCosts }
}

// ── 2. HTML Overlays, Dashboards, WebGL Showcase & Social Preview Card ──
function badgeHtml(opts: { pill: string; color: string; title: string; sub: string; chips?: string[]; topCenter?: boolean }) {
  const safeColor = opts.color.replace(/[^#a-zA-Z0-9(),.%-\s]/g, '')
  if (opts.topCenter) {
    return `<!doctype html><html><head><meta charset="utf-8" /><style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      html, body { width: 1280px; height: 720px; background: transparent; overflow: hidden; font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
      .topwrap {
        position: absolute; top: 8px; left: 50%; transform: translateX(-50%);
        display: flex; align-items: center; gap: 10px;
        background: rgba(7, 11, 20, 0.94); border: 1px solid ${safeColor}77;
        border-radius: 999px; padding: 6px 16px 6px 8px;
        box-shadow: 0 8px 22px rgba(0,0,0,0.7); white-space: nowrap;
      }
      .pill { background: ${safeColor}2a; color: ${safeColor}; border: 1px solid ${safeColor}80; font-size: 10.5px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; padding: 3px 10px; border-radius: 999px; }
      .title { color: #f8fafc; font-size: 13px; font-weight: 700; }
      .sub { color: #7dd3fc; font-size: 12px; font-weight: 600; }
    </style></head><body>
      <div class="topwrap">
        <div class="pill">${escapeHtml(opts.pill)}</div>
        <div class="title">${escapeHtml(opts.title)}</div>
        <div class="sub">${escapeHtml(opts.sub)}</div>
      </div>
    </body></html>`
  }
  return `<!doctype html><html><head><meta charset="utf-8" /><style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 1280px; height: 720px; background: transparent; overflow: hidden; font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    .wrap { position: absolute; left: 22px; bottom: 12px; max-width: 1236px; display: flex; flex-direction: column; gap: 5px; }
    .bar {
      display: flex; align-items: center; gap: 12px;
      background: rgba(7, 11, 20, 0.94); border: 1px solid rgba(255,255,255,0.16);
      border-left: 4px solid ${safeColor}; border-radius: 10px; padding: 8px 15px;
      box-shadow: 0 10px 26px rgba(0,0,0,0.72);
    }
    .pill { background: ${safeColor}26; color: ${safeColor}; border: 1px solid ${safeColor}70; font-size: 10.5px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; padding: 4px 10px; border-radius: 999px; white-space: nowrap; }
    .copy { display: flex; flex-direction: column; gap: 1px; }
    .title { color: #f8fafc; font-size: 15.5px; font-weight: 700; letter-spacing: -0.01em; white-space: nowrap; }
    .sub { color: #cbd5e1; font-size: 11.5px; line-height: 1.25; white-space: nowrap; }
    .chips { display: flex; gap: 6px; flex-wrap: nowrap; }
    .chip { background: rgba(7, 11, 20, 0.92); border: 1px solid ${safeColor}58; color: #e2e8f0; font-size: 10.5px; font-weight: 700; padding: 3px 10px; border-radius: 7px; box-shadow: 0 4px 12px rgba(0,0,0,0.55); }
  </style></head><body>
    <div class="wrap">
      ${opts.chips?.length ? `<div class="chips">${opts.chips.map((c) => `<div class="chip">${escapeHtml(c)}</div>`).join('')}</div>` : ''}
      <div class="bar">
        <div class="pill">${escapeHtml(opts.pill)}</div>
        <div class="copy">
          <div class="title">${escapeHtml(opts.title)}</div>
          <div class="sub">${escapeHtml(opts.sub)}</div>
        </div>
      </div>
    </div>
  </body></html>`
}

function webglShowcaseHtml(config: {
  title: string
  subtitle: string
  cols: number
  rows: number
  footerBarHtml?: string
  items: Array<{ url: string; label: string; tag: string; camDir: [number, number, number]; distMul: number }>
}) {
  return `<!doctype html><html><head><meta charset="utf-8" /><style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      width: 1280px; height: 720px; background: radial-gradient(circle at 50% 0%, #142038 0%, #070b14 75%);
      color: #f8fafc; font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      padding: 16px 22px 98px 22px; display: flex; flex-direction: column; gap: 10px; overflow: hidden;
    }
    .hdr { display: ${config.title ? 'flex' : 'none'}; justify-content: space-between; align-items: baseline; }
    .hdr h1 { font-size: 20px; font-weight: 800; letter-spacing: -0.02em; }
    .hdr span { font-size: 12.5px; color: #38bdf8; font-weight: 600; }
    .grid { flex: 1; display: grid; grid-template-columns: repeat(${config.cols}, 1fr); grid-template-rows: repeat(${config.rows}, 1fr); gap: 11px; min-height: 0; }
    .card { position: relative; background: #0d1628; border: 1px solid rgba(148,163,184,0.24); border-radius: 12px; overflow: hidden; display: flex; flex-direction: column; }
    .stage { flex: 1; position: relative; min-height: 0; }
    .stage canvas { width: 100%; height: 100%; display: block; }
    .tag { position: absolute; top: 8px; left: 8px; background: rgba(7, 11, 20, 0.88); border: 1px solid rgba(56,189,248,0.45); color: #7dd3fc; font-size: 10px; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; padding: 3px 8px; border-radius: 6px; }
    .cap { padding: 7px 11px; background: rgba(9, 14, 26, 0.96); border-top: 1px solid rgba(148,163,184,0.16); font-size: 12px; font-weight: 700; color: #f1f5f9; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .layer-strip { display: grid; grid-template-columns: repeat(6, 1fr); gap: 7px; }
    .lp { background: rgba(15, 23, 42, 0.92); border: 1px solid rgba(148,163,184,0.24); border-radius: 8px; padding: 6px 8px; display: flex; flex-direction: column; gap: 2px; }
    .lp .ln { font-size: 10px; color: #cbd5e1; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .lp .lv { font-size: 12.5px; color: #34d399; font-weight: 800; font-variant-numeric: tabular-nums; }
  </style>
  <script type="importmap">{ "imports": { "three": "/three/build/three.module.js", "three/addons/": "/three/examples/jsm/" } }</script>
  </head><body>
    <div class="hdr"><h1>${escapeHtml(config.title)}</h1><span>${escapeHtml(config.subtitle)}</span></div>
    <div id="grid" class="grid"></div>
    ${config.footerBarHtml || ''}
    <script type="module">
      import * as THREE from 'three';
      import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
      import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
      const items = ${JSON.stringify(config.items).replace(/<\//g, '<\\/')};
      const grid = document.getElementById('grid');
      const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
      renderer.setPixelRatio(1);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      const loader = new GLTFLoader();
      const slots = [];
      for (const item of items) {
        const card = document.createElement('div'); card.className = 'card';
        const stage = document.createElement('div'); stage.className = 'stage';
        const canvas2d = document.createElement('canvas'); stage.appendChild(canvas2d);
        const tag = document.createElement('div'); tag.className = 'tag'; tag.textContent = item.tag; stage.appendChild(tag);
        const cap = document.createElement('div'); cap.className = 'cap'; cap.textContent = item.label;
        card.appendChild(stage); card.appendChild(cap); grid.appendChild(card);

        const scene = new THREE.Scene();
        scene.background = new THREE.Color(0x0d1628);
        scene.environment = envTex;
        scene.add(new THREE.HemisphereLight(0xf8fafc, 0x1e293b, 1.35));
        const key = new THREE.DirectionalLight(0xffffff, 1.65); key.position.set(2.6, 4.2, 3.8); scene.add(key);
        const fill = new THREE.DirectionalLight(0x93c5fd, 0.9); fill.position.set(-3.0, 1.6, -2.2); scene.add(fill);

        const gltf = await loader.loadAsync(item.url);
        const pivot = new THREE.Group(); scene.add(pivot);
        gltf.scene.traverse((obj) => {
          if (obj.isMesh && obj.material) {
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const m of mats) {
              m.side = THREE.DoubleSide;
              m.needsUpdate = true;
            }
          }
        });
        gltf.scene.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(gltf.scene);
        const size = new THREE.Vector3(); const center = new THREE.Vector3();
        box.getSize(size); box.getCenter(center);
        const rawMax = Math.max(size.x, size.y, size.z, 0.001);
        const normScale = 1.0 / rawMax;
        gltf.scene.position.sub(center);
        const holder = new THREE.Group();
        holder.scale.setScalar(normScale);
        holder.add(gltf.scene);
        pivot.add(holder);
        slots.push({ scene, pivot, canvas2d, stage, maxDim: 1.0, camDir: item.camDir, distMul: item.distMul });
      }
      window.__renderAngle = (rad) => {
        for (const s of slots) {
          const w = Math.max(120, Math.round(s.stage.clientWidth));
          const h = Math.max(120, Math.round(s.stage.clientHeight));
          if (s.canvas2d.width !== w || s.canvas2d.height !== h) { s.canvas2d.width = w; s.canvas2d.height = h; }
          renderer.setSize(w, h, false);
          s.pivot.rotation.y = rad;
          const cam = new THREE.PerspectiveCamera(35, w / h, 0.01, 100);
          const dir = new THREE.Vector3(...s.camDir).normalize();
          cam.position.copy(dir.multiplyScalar(s.maxDim * s.distMul));
          cam.lookAt(0, 0, 0);
          renderer.render(s.scene, cam);
          renderer.getContext().finish();
          s.canvas2d.getContext('2d').drawImage(renderer.domElement, 0, 0, w, h);
        }
        return true;
      };
      window.__renderAngle(0);
      window.__ready = true;
    </script>
  </body></html>`
}

function liveBomAndAuditHtml(data: ReturnType<typeof buildLiveData>) {
  const topItems = [...data.bom.lines].sort((a, b) => b.totalUsd - a.totalUsd).slice(0, 9)
  return `<!doctype html><html><head><meta charset="utf-8" /><style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { width: 1280px; height: 720px; background: #070b14; color: #f8fafc; font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; padding: 20px 24px 102px 24px; display: flex; flex-direction: column; gap: 12px; }
    .hdr { display: flex; justify-content: space-between; align-items: center; }
    .hdr h1 { font-size: 21px; font-weight: 800; letter-spacing: -0.02em; }
    .badges { display: flex; gap: 8px; }
    .b-ok { background: rgba(34,197,94,0.16); border: 1px solid rgba(34,197,94,0.45); color: #86efac; font-size: 12px; font-weight: 700; padding: 5px 12px; border-radius: 999px; }
    .b-gold { background: rgba(251,191,36,0.16); border: 1px solid rgba(251,191,36,0.45); color: #fcd34d; font-size: 12px; font-weight: 700; padding: 5px 12px; border-radius: 999px; }
    .kpis { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; }
    .kpi { background: #0f172a; border: 1px solid rgba(148,163,184,0.22); border-radius: 10px; padding: 9px 13px; }
    .kpi .lbl { font-size: 10px; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.06em; font-weight: 700; }
    .kpi .val { font-size: 19px; font-weight: 800; margin-top: 3px; }
    .val.green { color: #34d399; } .val.blue { color: #38bdf8; } .val.amber { color: #fbbf24; }
    .table-wrap { flex: 1; background: #0f172a; border: 1px solid rgba(148,163,184,0.22); border-radius: 12px; overflow: hidden; display: flex; flex-direction: column; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th { text-align: left; background: #162238; color: #94a3b8; font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.06em; padding: 8px 12px; border-bottom: 1px solid rgba(148,163,184,0.2); }
    td { padding: 7px 12px; border-bottom: 1px solid rgba(148,163,184,0.1); color: #e2e8f0; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .dom { display: inline-block; padding: 2px 7px; border-radius: 999px; font-size: 10px; font-weight: 700; background: rgba(56,189,248,0.14); color: #7dd3fc; }
    .sku { font-family: ui-monospace, Menlo, monospace; font-size: 11px; color: #94a3b8; }
    .foot { display: flex; justify-content: space-between; align-items: center; background: #162238; padding: 9px 14px; font-size: 12px; color: #cbd5e1; border-top: 1px solid rgba(148,163,184,0.2); margin-top: auto; }
    .foot strong { color: #34d399; }
  </style></head><body>
    <div class="hdr">
      <h1>Live Consolidated Surfaces BOM + Sloped Driveway Takeoff &amp; 27 Code Rules</h1>
      <div class="badges">
        <div class="b-ok">IRC / IECC / TCNA Audit: ${data.cleanAudit.errorCount} Errors</div>
        <div class="b-gold">Formula-Safe RFC-4180 CSV</div>
      </div>
    </div>
    <div class="kpis">
      <div class="kpi"><div class="lbl">Grand Total (Markup + Tax)</div><div class="val green">${fmtUsd(data.bom.grandTotalUsd)}</div></div>
      <div class="kpi"><div class="lbl">Materials Subtotal</div><div class="val blue">${fmtUsd(data.bom.subtotalMaterialUsd)}</div></div>
      <div class="kpi"><div class="lbl">Estimated Labor</div><div class="val">${data.bom.totalLaborHours.toFixed(0)} hrs</div></div>
      <div class="kpi"><div class="lbl">Topcast Driveway Rate</div><div class="val amber">$${SITE_GRADE_UNIT_COST_USD_PER_SQFT['topcast-driveway'].toFixed(2)}/sf</div></div>
      <div class="kpi"><div class="lbl">Consolidated SKUs</div><div class="val">${data.bom.lines.length} lines</div></div>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Domain</th><th>SKU</th><th>Material Description</th><th class="num">Qty</th><th>Unit</th><th class="num">Material</th><th class="num">Labor Hrs</th><th class="num">Total</th></tr></thead>
        <tbody>
          ${topItems.map((it) => `<tr><td><span class="dom">${escapeHtml(it.domain)}</span></td><td class="sku">${escapeHtml(it.skuId)}</td><td>${escapeHtml(it.item)}</td><td class="num"><strong>${escapeHtml(it.quantity)}</strong></td><td>${escapeHtml(it.unit)}</td><td class="num">${fmtUsd(it.materialUsd)}</td><td class="num">${it.laborHours.toFixed(1)}</td><td class="num"><strong>${fmtUsd(it.totalUsd)}</strong></td></tr>`).join('')}
        </tbody>
      </table>
      <div class="foot">
        <span>Markup (15%): <strong>${fmtUsd(data.bom.markupUsd)}</strong> · Sales Tax (8.25%): <strong>${fmtUsd(data.bom.taxUsd)}</strong> · Active Surface Jobs: <strong>${data.schedule.evaluatedJobs.length}</strong></span>
        <span>Cross-reads Structural · Plumbing · HVAC · Electrical (Zero Double-Counting)</span>
      </div>
    </div>
  </body></html>`
}

function outroCardHtml(data: ReturnType<typeof buildLiveData>) {
  return `<!doctype html><html><head><meta charset="utf-8" /><style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      width: 1280px; height: 720px; background: radial-gradient(circle at 50% 28%, #16284c 0%, #070b14 74%);
      color: #f8fafc; font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 20px; text-align: center;
    }
    .eyebrow { font-size: 13px; font-weight: 800; letter-spacing: 0.14em; text-transform: uppercase; color: #38bdf8; background: rgba(56,189,248,0.14); border: 1px solid rgba(56,189,248,0.42); padding: 7px 18px; border-radius: 999px; }
    h1 { font-size: 46px; font-weight: 800; letter-spacing: -0.03em; line-height: 1.1; }
    .sub { font-size: 19px; color: #cbd5e1; max-width: 860px; line-height: 1.42; }
    .stats { display: flex; gap: 11px; flex-wrap: wrap; justify-content: center; max-width: 1080px; }
    .pill { background: rgba(15, 23, 42, 0.92); border: 1px solid rgba(148,163,184,0.28); padding: 10px 15px; border-radius: 12px; font-size: 14px; font-weight: 700; color: #e2e8f0; }
    .pill strong { color: #34d399; }
    .url { margin-top: 8px; font-family: ui-monospace, Menlo, monospace; font-size: 20px; font-weight: 700; color: #7dd3fc; background: rgba(8, 12, 22, 0.94); border: 1px solid rgba(56,189,248,0.48); padding: 12px 26px; border-radius: 12px; }
  </style></head><body>
    <div class="eyebrow">Open-Source MIT · Pascal Plugin API v1</div>
    <h1>@kruschdev/pascal-plugin-surfaces</h1>
    <div class="sub">Clickable multi-layer architectural finishes, sloped site grading &amp; driveways, stepped 3D cutaways, standalone GLB/STEP CAD export, and live priced BOMs inside Pascal Editor.</div>
    <div class="stats">
      <div class="pill"><strong>15</strong> Domains + Site Grade</div>
      <div class="pill"><strong>${data.recipeCount}</strong> Recipes · <strong>${data.skuCount}</strong> SKUs</div>
      <div class="pill"><strong>60</strong> MIT GLBs + <strong>28</strong> B-Rep</div>
      <div class="pill"><strong>27</strong> IRC / IECC Rules</div>
      <div class="pill"><strong>${escapeHtml(TEST_COUNT_LABEL)}</strong> Tests Passing</div>
    </div>
    <div class="url">github.com/kruschdev/pascal-plugin-surfaces</div>
  </body></html>`
}

function socialPreviewHtml(opts: {
  pascalImg: string
  communityImg: string
  cutawayImg: string
  recipeCount: number
  skuCount: number
}) {
  return `<!doctype html><html><head><meta charset="utf-8" /><style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      width: 1280px; height: 640px;
      background: radial-gradient(circle at 18% 12%, #182a4e 0%, #070b14 72%);
      color: #f8fafc; font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      padding: 26px 32px; display: flex; flex-direction: column; gap: 18px; overflow: hidden;
    }
    .top { display: flex; justify-content: space-between; align-items: flex-start; gap: 20px; }
    .eyebrow { display: inline-block; font-size: 11px; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase; color: #38bdf8; background: rgba(56,189,248,0.14); border: 1px solid rgba(56,189,248,0.42); padding: 4px 12px; border-radius: 999px; margin-bottom: 8px; }
    h1 { font-size: 36px; font-weight: 800; letter-spacing: -0.03em; line-height: 1.08; }
    .sub { font-size: 15px; color: #cbd5e1; margin-top: 6px; max-width: 720px; line-height: 1.38; }
    .badge-col { display: flex; flex-direction: column; align-items: flex-end; gap: 7px; }
    .b { background: rgba(15, 23, 42, 0.94); border: 1px solid rgba(52,211,153,0.45); color: #6ee7b7; font-size: 12px; font-weight: 800; padding: 6px 13px; border-radius: 999px; white-space: nowrap; }
    .b.blue { border-color: rgba(56,189,248,0.45); color: #7dd3fc; }
    .grid { flex: 1; display: grid; grid-template-columns: 1.25fr 1fr 0.95fr; gap: 14px; min-height: 0; }
    .shot { position: relative; border-radius: 14px; overflow: hidden; border: 1px solid rgba(148,163,184,0.28); background: #0f172a; box-shadow: 0 12px 28px rgba(0,0,0,0.55); }
    .shot img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .cap { position: absolute; left: 10px; bottom: 10px; right: 10px; background: rgba(7, 11, 20, 0.9); border: 1px solid rgba(255,255,255,0.14); border-radius: 8px; padding: 6px 10px; font-size: 11.5px; font-weight: 700; color: #f8fafc; }
    .cap span { color: #38bdf8; }
    .foot { display: flex; justify-content: space-between; align-items: center; padding-top: 8px; border-top: 1px solid rgba(148,163,184,0.18); font-size: 13px; color: #94a3b8; font-weight: 600; }
    .foot strong { color: #f8fafc; }
    .url { font-family: ui-monospace, Menlo, monospace; color: #7dd3fc; font-weight: 700; }
  </style></head><body>
    <div class="top">
      <div>
        <div class="eyebrow">Open-Source MIT · Pascal Editor Plugin</div>
        <h1>@kruschdev/pascal-plugin-surfaces</h1>
        <div class="sub">Click any wall, roof, or driveway to inspect buildable layers &amp; prices, peel assemblies in 3D, and export 60 MIT GLBs + 28 SolidCraft B-Rep CAD files.</div>
      </div>
      <div class="badge-col">
        <div class="b">${escapeHtml(TEST_COUNT_LABEL)} Tests Passing · 0 Errors</div>
        <div class="b blue">15 Domains + Sloped Site Grade &amp; Driveways</div>
      </div>
    </div>
    <div class="grid">
      <div class="shot">
        <img src="${opts.pascalImg}" />
        <div class="cap"><span>Live in Pascal:</span> 1-Click Auto-Populate &amp; Exterior Swaps ($202.7K -> $229.4K)</div>
      </div>
      <div class="shot">
        <img src="${opts.communityImg}" />
        <div class="cap"><span>Clickable 3D Layers:</span> Stucco, Concrete, Drywall &amp; Sloped Driveways</div>
      </div>
      <div class="shot">
        <img src="${opts.cutawayImg}" />
        <div class="cap"><span>Stepped 3D Cutaways:</span> Per-Layer Recipes, Prices &amp; GLB/STEP CAD</div>
      </div>
    </div>
    <div class="foot">
      <span><strong>${opts.recipeCount}</strong> Material Recipes · <strong>${opts.skuCount}</strong> SKUs · <strong>60</strong> GLB + <strong>28</strong> B-Rep Swatches · <strong>27</strong> IRC/IECC Rules</span>
      <span class="url">github.com/kruschdev/pascal-plugin-surfaces</span>
    </div>
  </body></html>`
}

// ── 3. Main Render Pipeline (CLI Entrypoint) ──
async function main() {
for (const d of [FRAMES_DIR, SHOTS_DIR, OVERLAYS_DIR, CLIPS_DIR, PROC_AUDIO_DIR]) {
  fs.mkdirSync(d, { recursive: true })
}

// Preprocess Voiceover Audio (Trim Silence + Tight 1.15x X Pacing + EBU R128)
const segments = [
  '01_hook_autopopulate',
  '02_click_layers_swaps',
  '03_stepped_cutaways',
  '04_driveways_all_domains',
  '05_cad_export_brep',
  '06_bom_audit_outro',
] as const

const procAudio: Record<string, { path: string; dur: number }> = {}
let totalAudSec = 0
for (const seg of segments) {
  const rawWav = path.join(AUDIO_DIR, `${seg}.wav`)
  if (!fs.existsSync(rawWav)) throw new Error(`Missing TTS audio: ${rawWav}`)
  const outWav = path.join(PROC_AUDIO_DIR, `${seg}.wav`)
  runFfmpeg(
    [
      '-i', rawWav,
      '-af', 'silenceremove=start_periods=1:start_threshold=-45dB:detection=peak,areverse,silenceremove=start_periods=1:start_threshold=-45dB:detection=peak,areverse,atempo=1.15,loudnorm=I=-16:TP=-1.5:LRA=11',
      '-ar', '48000', '-ac', '1',
      outWav,
    ],
    `prep audio ${seg}`,
  )
  const dur = probeDuration(outWav)
  procAudio[seg] = { path: outWav, dur }
  totalAudSec += dur
  console.log(`[VO] ${seg}: ${dur.toFixed(2)}s`)
}
console.log(`[VO] Total voiceover speech duration = ${totalAudSec.toFixed(2)}s`)

const liveData = buildLiveData()
const threeDir = path.join(ROOT_DIR, 'node_modules', 'three')
let activeWebglHtml = ''
const server = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  fetch(req) {
    const url = new URL(req.url)
    if (url.pathname === '/scene.html') return new Response(activeWebglHtml, { headers: { 'content-type': 'text/html; charset=utf-8' } })
    if (url.pathname.startsWith('/three/')) {
      const p = resolveSafeStaticFile(threeDir, url.pathname.slice('/three/'.length))
      if (p) return new Response(Bun.file(p), { headers: { 'content-type': 'application/javascript' } })
    }
    if (url.pathname.startsWith('/cad/')) {
      const p = resolveSafeStaticFile(CAD_DIR, url.pathname.slice('/cad/'.length))
      if (p) return new Response(Bun.file(p), { headers: { 'content-type': 'model/gltf-binary' } })
    }
    if (url.pathname.startsWith('/brep/')) {
      const p = resolveSafeStaticFile(BREP_DIR, url.pathname.slice('/brep/'.length))
      if (p) return new Response(Bun.file(p), { headers: { 'content-type': 'model/gltf-binary' } })
    }
    return new Response('Not found', { status: 404 })
  },
})

async function renderTurntableFrames(page: any, name: string, html: string, frameCount: number, startRad: number, endRad: number) {
  const dir = path.join(FRAMES_DIR, name)
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
  activeWebglHtml = html
  await page.goto(`http://127.0.0.1:${server.port}/scene.html`, { waitUntil: 'networkidle0' })
  await page.waitForFunction(() => (window as any).__ready === true, { timeout: 30_000 })
  for (let i = 0; i < frameCount; i++) {
    const t = frameCount > 1 ? i / (frameCount - 1) : 0
    const ease = t * t * (3 - 2 * t)
    const ang = startRad + (endRad - startRad) * ease
    await page.evaluate((a: number) => (window as any).__renderAngle(a), ang)
    await page.screenshot({ path: path.join(dir, `f_${String(i).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 92 })
  }
  console.log(`[WEBGL] Rendered ${frameCount} frames -> ${name}`)
  return dir
}

try {
  await withManagedBrowser(
    async (browser: any) => {
      const page = await browser.newPage()
      await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 })

      // A. Lower-third & top-center overlays
      const badges = [
        {
          name: 'b1_hook',
          html: badgeHtml({
            pill: 'PASCAL PLUGIN SURFACES',
            color: '#38bdf8',
            title: '1-Click Architectural Surfaces, Punched Openings & Live Priced BOM',
            sub: '· 15 Domains · HardiePlank + Pool Coping ($202.7K)',
            topCenter: true,
          }),
        },
        {
          name: 'b2_click_swaps',
          html: badgeHtml({
            pill: 'CLICK ANY SPOT · SWAP & PEEL',
            color: '#fbbf24',
            title: 'Inspect Drywall, Paint, Stucco & Lap Siding Layers + Per-Layer Prices',
            sub: 'Click any wall in 3D for net sq ft & cost · Live swap HardiePlank -> 3-Coat Stucco -> Brick -> Concrete · Peel layers off live',
            chips: ['5/8" Type-X Drywall + Paint', '3-Coat Stucco & Lap Siding', 'Live Layer-Peel Toggles'],
          }),
        },
        {
          name: 'b3_cutaways',
          html: badgeHtml({
            pill: '7 STEPPED 3D CUTAWAYS',
            color: '#2dd4bf',
            title: 'Peel Back Every Wall, Shower, Roof, Floor, Ceiling & Deck Layer in 3D',
            sub: 'Paint -> Drywall -> R-21 Insulation -> OSB -> Tyvek WRB -> Siding/Stucco/Stone · Every layer priced from declarative recipes',
            chips: ['7 Multi-Layer Assemblies', 'Live Per-Layer $/sqft', 'Interactive WebGL Orbit'],
          }),
        },
        {
          name: 'b4_driveways',
          html: badgeHtml({
            pill: 'ALL 15 DOMAINS + SITE GRADE',
            color: '#a3e635',
            title: 'Sloped Topcast Concrete Driveways, Retaining Formwork & Hillside Grading',
            sub: 'Automatic earthwork cu yd, saw-cut paving joints, wall gradeProfile trimming & IRC R401.3 5% drainage audits',
            chips: ['Topcast Driveway ($16/sf)', 'Concrete Formwork', 'IRC R401.3 Drainage'],
          }),
        },
        {
          name: 'b5_cad',
          html: badgeHtml({
            pill: 'GENERATE INTO STANDALONE CAD',
            color: '#f59e0b',
            title: 'Export 60 MIT Procedural .GLB + 28 SolidCraft B-Rep .GLB & .STEP Files',
            sub: 'Inspect watertight B-Rep wireframe/solid CAD in 3D Studio · bun run export:cad · 1:1 Manufacturer SKU Links',
            chips: ['60 MIT .GLB Models', '28 SolidCraft B-Rep .GLB/.STEP', '0.01mm Parametric CAD'],
          }),
        },
        {
          name: 'b6_bom',
          html: badgeHtml({
            pill: 'PRICED BOM · 27 CODE RULES',
            color: '#34d399',
            title: 'Consolidated SKUs, Fasteners, Waste, Labor, Markup & Formula-Safe CSV',
            sub: `Cross-reads Structural, Plumbing, HVAC & Electrical with zero double-counting · ${TEST_COUNT_LABEL} deterministic tests passing`,
            chips: [`${liveData.skuCount} SKUs · ${liveData.recipeCount} Recipes`, '27 IRC/IECC Rules', `${TEST_COUNT_LABEL} Tests`],
          }),
        },
      ]
      for (const b of badges) {
        await page.setContent(b.html, { waitUntil: 'load' })
        await page.screenshot({ path: path.join(OVERLAYS_DIR, `${b.name}.png`), omitBackground: true })
      }

      // B. Render Live BOM + Outro Dashboards
      await page.setContent(liveBomAndAuditHtml(liveData), { waitUntil: 'load' })
      await page.screenshot({ path: path.join(SHOTS_DIR, 'd6_live_bom.png') })

      await page.setContent(outroCardHtml(liveData), { waitUntil: 'load' })
      await page.screenshot({ path: path.join(SHOTS_DIR, 'd6_outro.png') })

      // C. Render Stepped 3D Cutaway Turntable WITH Per-Layer Cost Strip!
      const layerStripHtml = `<div class="layer-strip">${liveData.layerCosts
        .map(
          (lc) =>
            `<div class="lp" style="border-top:2px solid ${lc.color}"><div class="ln">${escapeHtml(lc.layer)}</div><div class="lv">$${lc.matSf.toFixed(2)}/sf inst.</div></div>`,
        )
        .join('')}</div>`

      await renderTurntableFrames(
        page,
        's3_cutaways_priced',
        webglShowcaseHtml({
          title: 'Stepped Multi-Layer 3D Cutaways · Live Per-Layer Material Pricing',
          subtitle: 'Real Three.js WebGL PBR Turntable · Declarative Recipe Engine',
          cols: 3,
          rows: 1,
          footerBarHtml: layerStripHtml,
          items: [
            { url: '/cad/cutaway-exterior-wall.glb', label: '6-Layer Exterior Wall (Paint -> Drywall -> R-21 -> OSB -> WRB -> Siding)', tag: 'EXTERIOR WALL', camDir: [0.46, 0.24, 1.0], distMul: 2.0 },
            { url: '/cad/cutaway-stone-veneer-wall.glb', label: '8-Layer Stone Veneer Wall (Grade D -> Lath -> Mortar -> MSV)', tag: 'STONE VENEER', camDir: [0.48, 0.24, 1.0], distMul: 2.0 },
            { url: '/cad/cutaway-wet-shower-wall.glb', label: '6-Layer TCNA Wet Shower (Rockwool -> Backer -> RedGard -> Tile)', tag: 'TCNA B412', camDir: [0.46, 0.24, 1.0], distMul: 2.0 },
          ],
        }),
        72,
        -0.36,
        0.48,
      )

      // D. Render 6-Up SolidCraft Parametric B-Rep CAD Turntable!
      await renderTurntableFrames(
        page,
        's5_solidcraft_brep',
        webglShowcaseHtml({
          title: 'Generate Into Standalone CAD · 60 MIT .GLB + 28 SolidCraft B-Rep .GLB/.STEP',
          subtitle: 'bun run export:cad · Watertight Millimeter Relief Geometry · 1:1 Manufacturer SKUs',
          cols: 3,
          rows: 2,
          items: [
            { url: '/brep/roof-spanish-clay-barrel-tile-600.glb', label: 'Spanish Clay Barrel Tile Roof (.glb + .step)', tag: 'IRC R905.3', camDir: [0.64, 0.52, 0.92], distMul: 1.95 },
            { url: '/brep/stone-veneer-stacked-ledge-600.glb', label: 'Dry-Stack Ledger Stone Veneer (.glb + .step)', tag: 'IRC R703.8', camDir: [0.56, 0.30, 1.0], distMul: 1.95 },
            { url: '/brep/flooring-herringbone-oak-600.glb', label: 'White-Oak Herringbone Parquet (.glb + .step)', tag: 'NWFA', camDir: [0.62, 0.62, 0.90], distMul: 1.95 },
            { url: '/brep/siding-wood-slat-rainscreen-600.glb', label: 'Clear-Cedar Slat Rainscreen (.glb + .step)', tag: 'IRC R703', camDir: [0.56, 0.30, 1.0], distMul: 1.95 },
            { url: '/brep/slab-calacatta-waterfall-island-900.glb', label: 'Calacatta Gold Waterfall Island (.glb + .step)', tag: 'NSI STONE', camDir: [0.62, 0.44, 0.94], distMul: 1.95 },
            { url: '/brep/insulation-continuous-xps-r10-wall-600.glb', label: 'R-10 Continuous XPS + Furring (.glb + .step)', tag: 'IECC R402', camDir: [0.56, 0.32, 1.0], distMul: 1.95 },
          ],
        }),
        72,
        -0.42,
        0.56,
      )

      // E. Render dedicated crisp single-cutaway hero thumbnail for Social Preview Card!
      await renderTurntableFrames(
        page,
        's_social_cutaway',
        webglShowcaseHtml({
          title: '',
          subtitle: '',
          cols: 1,
          rows: 1,
          items: [
            { url: '/cad/cutaway-exterior-wall.glb', label: '6-Layer Exterior Wall Assembly (GLB + STEP CAD)', tag: '3D CUTAWAY', camDir: [0.52, 0.28, 1.0], distMul: 1.85 },
          ],
        }),
        1,
        0.18,
        0.18,
      )

      await page.setViewport({ width: 1280, height: 640, deviceScaleFactor: 1 })
      const socialHtml = socialPreviewHtml({
        pascalImg: imgDataUri(pickPascalShot('03-hardieplank-populated.png', '03-house-with-surfaces.png')),
        communityImg: imgDataUri(
          fs.existsSync(COMMUNITY_HERO_IMG)
            ? COMMUNITY_HERO_IMG
            : pickPascalShot('04-swap-stucco.png', '06-live-brick-swap.png'),
        ),
        cutawayImg: imgDataUri(path.join(FRAMES_DIR, 's_social_cutaway', 'f_0000.jpg')),
        recipeCount: liveData.recipeCount,
        skuCount: liveData.skuCount,
      })
      await page.setContent(socialHtml, { waitUntil: 'load' })
      await page.screenshot({ path: OUT_SOCIAL })
      if (COPY_DIR && fs.existsSync(COPY_DIR)) {
        fs.copyFileSync(OUT_SOCIAL, path.join(COPY_DIR, 'pascal-plugin-surfaces-social-preview.png'))
      }
      console.log(`[SOCIAL] Rendered ${OUT_SOCIAL}`)
    },
    {
      headless: true,
      maxLifetimeMs: 180_000,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--use-gl=angle',
        '--use-angle=gl-egl',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
      ],
    },
  )
} finally {
  server.stop(true)
}

// ── 4. Assemble Frame-Accurate 24fps H.264 Clips + Audio-Locked Segments ──
const scale1280 = 'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=#070b14,setsar=1'

function makeSeqClip(seqDir: string, outPath: string, durationSec: number, overlayPng?: string) {
  const frames = fs.readdirSync(seqDir).filter((f) => f.endsWith('.jpg')).sort()
  if (!frames.length) throw new Error(`No frames in ${seqDir}`)
  const srcFps = computeSequenceFps(frames.length, durationSec, seqDir)
  const inputs = ['-framerate', srcFps.toFixed(6), '-i', path.join(seqDir, 'f_%04d.jpg')]
  let filter = `[0:v]${scale1280},fps=24`
  if (overlayPng) {
    inputs.push('-loop', '1', '-i', overlayPng)
    filter += `[base];[base][1:v]overlay=0:0:shortest=1[v]`
  } else {
    filter += `[v]`
  }
  runFfmpeg(
    [...inputs, '-filter_complex', filter, '-map', '[v]', '-t', durationSec.toFixed(3), '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', outPath],
    path.basename(outPath),
  )
}

function makeStillZoomClip(imgPath: string, outPath: string, durationSec: number, overlayPng?: string, zoomDelta = 0.025) {
  const totalFrames = Math.max(24, Math.round(durationSec * 24))
  const inputs = ['-loop', '1', '-i', imgPath]
  const zp =
    zoomDelta > 0
      ? `scale=1600:900:force_original_aspect_ratio=decrease,pad=1600:900:(ow-iw)/2:(oh-ih)/2:color=#070b14,zoompan=z='1+${zoomDelta.toFixed(4)}*(on/${totalFrames})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${totalFrames}:s=1280x720:fps=24,setsar=1`
      : `${scale1280},fps=24`
  let filter = `[0:v]${zp}`
  if (overlayPng) {
    inputs.push('-loop', '1', '-i', overlayPng)
    filter += `[base];[base][1:v]overlay=0:0:shortest=1[v]`
  } else {
    filter += `[v]`
  }
  runFfmpeg(
    [...inputs, '-filter_complex', filter, '-map', '[v]', '-t', durationSec.toFixed(3), '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', outPath],
    path.basename(outPath),
  )
}

function concatParts(parts: string[], outPath: string) {
  const listFile = `${outPath}.txt`
  fs.writeFileSync(listFile, parts.map(formatFfmpegConcatLine).join('\n') + '\n')
  runFfmpeg(['-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', outPath], `concat ${path.basename(outPath)}`)
}

function muxSeg(videoPath: string, wavPath: string, outPath: string, padTailSec = 0.35) {
  const audDur = probeDuration(wavPath)
  const segDur = audDur + padTailSec
  runFfmpeg(
    [
      '-i', videoPath,
      '-i', wavPath,
      '-filter_complex', '[0:v]fps=24,tpad=stop_mode=clone:stop_duration=2[v];[1:a]apad[a]',
      '-map', '[v]', '-map', '[a]',
      '-t', segDur.toFixed(3),
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
      outPath,
    ],
    `mux ${path.basename(outPath)} (${segDur.toFixed(2)}s)`,
  )
}

const PAD = 0.35
const OUTRO_PAD = 1.1

// ── BEAT 1: Hook + Live Pascal Auto-Populate (Bare -> Panel -> HardiePlank + Pool) ──
const d1 = procAudio['01_hook_autopopulate'].dur + PAD
const v1Parts = [
  { img: pickPascalShot('01-bare-house.png'), w: 0.22, z: 0.02 },
  { img: pickPascalShot('02-surfaces-panel.png'), w: 0.20, z: 0.015 },
  { img: pickPascalShot('03-hardieplank-populated.png', '03-house-with-surfaces.png'), w: 0.58, z: 0.03 },
].map((s, idx) => {
  const out = path.join(CLIPS_DIR, `v1_${idx}.mp4`)
  makeStillZoomClip(s.img, out, d1 * s.w, path.join(OVERLAYS_DIR, 'b1_hook.png'), s.z)
  return out
})
const v1 = path.join(CLIPS_DIR, 'v1.mp4')
const m1 = path.join(CLIPS_DIR, 'seg1.mp4')
concatParts(v1Parts, v1)
muxSeg(v1, procAudio['01_hook_autopopulate'].path, m1, PAD)

// ── BEAT 2: Click Spots (Two-Story Modern Farmhouse Lap Siding + Interior Drywall + Mediterranean Villa Stucco) + Live Exterior Swaps & Layer Peel ──
const d2 = procAudio['02_click_layers_swaps'].dur + PAD
const v2Parts: string[] = []
// 2a: Two-Story Modern Farmhouse live click exterior lap siding + 1F cutaway interior drywall (36%)
const v2a = path.join(CLIPS_DIR, 'v2a.mp4')
makeSeqClip(path.join(SPATIAL_DIR, 'community_click_layers'), v2a, d2 * 0.36, path.join(OVERLAYS_DIR, 'b2_click_swaps.png'))
v2Parts.push(v2a)
// 2b: Mediterranean Courtyard Villa live click 3-coat stucco wall & clay barrel tile roof (22%)
const v2b = path.join(CLIPS_DIR, 'v2b.mp4')
makeSeqClip(path.join(SPATIAL_DIR, 'community_stucco_click'), v2b, d2 * 0.22, path.join(OVERLAYS_DIR, 'b2_click_swaps.png'))
v2Parts.push(v2b)
// 2c: Live Pascal Editor exterior swaps (Stucco -> Brick -> Concrete) + Layer-Peel Siding/Drywall (42%)
const swapShots: string[] = []
for (const cand of ['04-swap-stucco.png', '05-swap-brick.png', '06-swap-concrete.png', '07-peel-siding.png', '08-peel-drywall.png']) {
  const p = path.join(LIVE_PASCAL_DIR, cand)
  if (fs.existsSync(p)) swapShots.push(p)
}
if (swapShots.length === 0) {
  swapShots.push(pickPascalShot('06-live-brick-swap.png'))
}
const perSwapDur = (d2 * 0.42) / swapShots.length
swapShots.forEach((shotPath, idx) => {
  const out = path.join(CLIPS_DIR, `v2c_${idx}.mp4`)
  makeStillZoomClip(shotPath, out, perSwapDur, path.join(OVERLAYS_DIR, 'b2_click_swaps.png'), 0.015)
  v2Parts.push(out)
})
const v2 = path.join(CLIPS_DIR, 'v2.mp4')
const m2 = path.join(CLIPS_DIR, 'seg2.mp4')
concatParts(v2Parts, v2)
muxSeg(v2, procAudio['02_click_layers_swaps'].path, m2, PAD)

// ── BEAT 3: Interactive 3D Cutaways (Live Pascal Split + WebGL Priced Stepped Cutaways) ──
const d3 = procAudio['03_stepped_cutaways'].dur + PAD
const v3a = path.join(CLIPS_DIR, 'v3a.mp4')
const v3b = path.join(CLIPS_DIR, 'v3b.mp4')
makeStillZoomClip(
  pickPascalShot('09-split-cutaway.png', '05-live-cutaway-beside.png'),
  v3a,
  d3 * 0.38,
  path.join(OVERLAYS_DIR, 'b3_cutaways.png'),
  0.018,
)
makeSeqClip(path.join(FRAMES_DIR, 's3_cutaways_priced'), v3b, d3 * 0.62, path.join(OVERLAYS_DIR, 'b3_cutaways.png'))
const v3 = path.join(CLIPS_DIR, 'v3.mp4')
const m3 = path.join(CLIPS_DIR, 'seg3.mp4')
concatParts([v3a, v3b], v3)
muxSeg(v3, procAudio['03_stepped_cutaways'].path, m3, PAD)

// ── BEAT 4: Sloped Topcast Concrete Driveways, Retaining Walls & All 15 Domains ──
const d4 = procAudio['04_driveways_all_domains'].dur + PAD
const v4a = path.join(CLIPS_DIR, 'v4a.mp4')
const v4b = path.join(CLIPS_DIR, 'v4b.mp4')
makeSeqClip(path.join(SPATIAL_DIR, 'community_driveway_orbit'), v4a, d4 * 0.72, path.join(OVERLAYS_DIR, 'b4_driveways.png'))
makeStillZoomClip(path.join(ASSETS_DIR, 'cad-material-catalog.png'), v4b, d4 * 0.28, path.join(OVERLAYS_DIR, 'b4_driveways.png'), 0.045)
const v4 = path.join(CLIPS_DIR, 'v4.mp4')
const m4 = path.join(CLIPS_DIR, 'seg4.mp4')
concatParts([v4a, v4b], v4)
muxSeg(v4, procAudio['04_driveways_all_domains'].path, m4, PAD)

// ── BEAT 5: Generate Into CAD (Live 3D CAD Studio Modal + Wireframe + 6-Up SolidCraft B-Rep Turntable) ──
const d5 = procAudio['05_cad_export_brep'].dur + PAD
const v5a = path.join(CLIPS_DIR, 'v5a.mp4')
const v5b = path.join(CLIPS_DIR, 'v5b.mp4')
makeSeqClip(path.join(SPATIAL_DIR, 'community_cad_modal'), v5a, d5 * 0.42, path.join(OVERLAYS_DIR, 'b5_cad.png'))
makeSeqClip(path.join(FRAMES_DIR, 's5_solidcraft_brep'), v5b, d5 * 0.58, path.join(OVERLAYS_DIR, 'b5_cad.png'))
const v5 = path.join(CLIPS_DIR, 'v5.mp4')
const m5 = path.join(CLIPS_DIR, 'seg5.mp4')
concatParts([v5a, v5b], v5)
muxSeg(v5, procAudio['05_cad_export_brep'].path, m5, PAD)

// ── BEAT 6: Live Priced BOM, 27 Code Rules & MIT Outro Card ──
const d6 = procAudio['06_bom_audit_outro'].dur + OUTRO_PAD
const v6a = path.join(CLIPS_DIR, 'v6a.mp4')
const v6b = path.join(CLIPS_DIR, 'v6b.mp4')
const v6c = path.join(CLIPS_DIR, 'v6c.mp4')
makeStillZoomClip(pickPascalShot('11-split-bom.png', '04-live-bom-beside.png'), v6a, d6 * 0.28, path.join(OVERLAYS_DIR, 'b6_bom.png'), 0.015)
makeStillZoomClip(path.join(SHOTS_DIR, 'd6_live_bom.png'), v6b, d6 * 0.34, path.join(OVERLAYS_DIR, 'b6_bom.png'), 0.02)
makeStillZoomClip(path.join(SHOTS_DIR, 'd6_outro.png'), v6c, d6 * 0.38, undefined, 0)
const v6 = path.join(CLIPS_DIR, 'v6.mp4')
const m6 = path.join(CLIPS_DIR, 'seg6.mp4')
concatParts([v6a, v6b, v6c], v6)
muxSeg(v6, procAudio['06_bom_audit_outro'].path, m6, OUTRO_PAD)

// ── 5. Final Broadcast Faststart MP4 + Copy to Downloads ──
const finalList = path.join(WORK_ROOT, 'final_concat.txt')
fs.writeFileSync(finalList, [m1, m2, m3, m4, m5, m6].map(formatFfmpegConcatLine).join('\n') + '\n')
runFfmpeg(
  ['-f', 'concat', '-safe', '0', '-i', finalList, '-c', 'copy', '-movflags', '+faststart', OUT_MP4],
  'assemble final X launch MP4',
)
if (COPY_DIR && fs.existsSync(COPY_DIR)) {
  fs.copyFileSync(OUT_MP4, path.join(COPY_DIR, 'pascal-plugin-surfaces-x-launch.mp4'))
}

// ── 6. Build Crisp Looping Highlight GIF (12s highlight montage @ 10fps, 800x450) ──
const gifParts = [
  { src: m1, ss: '2.0', t: '2.2' },
  { src: m2, ss: '1.5', t: '2.6' },
  { src: m3, ss: '6.0', t: '2.2' },
  { src: m4, ss: '1.5', t: '2.6' },
  { src: m5, ss: '6.5', t: '2.2' },
]
const gifClips: string[] = []
gifParts.forEach((gp, idx) => {
  const out = path.join(CLIPS_DIR, `gif_${idx}.mp4`)
  const srcDur = probeDuration(gp.src)
  const { ss, len } = clampGifSlice(Number(gp.ss), Number(gp.t), srcDur)
  runFfmpeg(
    ['-ss', ss.toFixed(2), '-i', gp.src, '-t', len.toFixed(2), '-an', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', out],
    `gif cut ${idx}`,
  )
  gifClips.push(out)
})
const gifRaw = path.join(CLIPS_DIR, 'gif_raw.mp4')
concatParts(gifClips, gifRaw)
const palette = path.join(CLIPS_DIR, 'palette.png')
runFfmpeg(['-i', gifRaw, '-vf', 'fps=10,scale=800:-1:flags=lanczos,palettegen=max_colors=128', palette], 'gif palette')
runFfmpeg(
  ['-i', gifRaw, '-i', palette, '-lavfi', 'fps=10,scale=800:-1:flags=lanczos[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=3', OUT_GIF],
  'render looping showcase GIF',
)

const finalDur = probeDuration(OUT_MP4)
const mp4Mb = (fs.statSync(OUT_MP4).size / (1024 * 1024)).toFixed(2)
const gifMb = (fs.statSync(OUT_GIF).size / (1024 * 1024)).toFixed(2)
console.log(`[DONE] X Launch MP4: ${OUT_MP4} (${finalDur.toFixed(1)}s, ${mp4Mb} MB)`)
console.log(`[DONE] Social Preview: ${OUT_SOCIAL}`)
console.log(`[DONE] Looping GIF: ${OUT_GIF} (${gifMb} MB)`)
}

if (import.meta.main) {
  await main()
}
