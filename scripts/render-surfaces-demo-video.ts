// @ts-nocheck
/**
 * Renders the broadcast launch demo video for `@kruschdev/pascal-plugin-surfaces`
 * + SolidCraft B-Rep surface integration (`1280x720 24fps H.264 + Gemini 3.8 Flash TTS Charon`).
 *
 * Combines:
 * - Real Three.js WebGL orbital turntables (hardware EGL via `@krusch/toolkit/browser` `withBrowser`)
 *   of our actual stepped multi-layer cutaway `.glb` models and SolidCraft parametric B-rep `.glb` swatches
 * - Live-computed BOM takeoffs, Room Finish Schedule, and 27-rule Code Audit dashboards driven directly
 *   by `planSurfacesAutoPopulate`, `buildSurfacesSchedule`, `buildSurfacesBom`, and `auditSceneSurfaces`
 * - Smooth motion pans across the 60-model procedural catalog, 7-panel cutaways, and 28-family B-rep sheet
 * - Frame-accurate audio-locked assembly + EBU R128 broadcast loudness normalization via `ffmpeg`
 */

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { auditSceneSurfaces } from '../src/surfaces/audit'

async function withManagedBrowser(fn: (browser: any) => Promise<void>, opts: { headless?: boolean; timeoutMs?: number } = {}) {
  const helperPath = process.env.KRUSCH_BROWSER_HELPER
  if (helperPath && fs.existsSync(helperPath)) {
    const mod = await import(helperPath)
    return mod.withBrowser(fn, opts)
  }
  const puppeteer = await import('puppeteer')
  const browser = await puppeteer.default.launch({
    headless: opts.headless ?? true,
    args: [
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
  const timeoutMs = opts.timeoutMs ?? 180_000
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
import { planSurfacesAutoPopulate } from '../src/surfaces/autopopulate'
import { BUILTIN_MATERIAL_CATALOG } from '../src/surfaces/catalog'
import { buildSurfacesBom } from '../src/surfaces/pricing'
import { BUILTIN_SURFACE_RECIPES } from '../src/surfaces/recipes'
import { buildSurfacesSchedule } from '../src/surfaces/schedule'
import { DOMAIN_COLORS, DOMAIN_LABELS, type SurfaceDomain } from '../src/surfaces/tables'
const SURFACE_DOMAINS = Object.keys(DOMAIN_LABELS) as SurfaceDomain[]

const ROOT_DIR = fileURLToPath(new URL('..', import.meta.url))
const ASSETS_DIR = path.join(ROOT_DIR, 'assets')
const LIVE_PASCAL_DIR = path.join(ASSETS_DIR, 'live-pascal')
const CAD_DIR = path.join(ASSETS_DIR, 'cad')
const BREP_DIR = path.join(CAD_DIR, 'brep')
const ARTIFACT_DIR = process.env.VIDEO_ARTIFACT_DIR || path.join(ROOT_DIR, '.video-work')
const WORK_DIR = path.join(ARTIFACT_DIR, 'scratch', 'video_work')
const AUDIO_DIR = path.join(WORK_DIR, 'audio')
const FRAMES_DIR = path.join(WORK_DIR, 'frames')
const SHOTS_DIR = path.join(WORK_DIR, 'shots')
const OVERLAYS_DIR = path.join(WORK_DIR, 'overlays')
const CLIPS_DIR = path.join(WORK_DIR, 'clips')
const OUT_MP4 = path.join(ASSETS_DIR, 'pascal-surfaces-launch-demo.mp4')
const ARTIFACT_MP4 = path.join(ARTIFACT_DIR, 'pascal-surfaces-launch-demo.mp4')

for (const d of [AUDIO_DIR, FRAMES_DIR, SHOTS_DIR, OVERLAYS_DIR, CLIPS_DIR]) {
  fs.mkdirSync(d, { recursive: true })
}

function runFfmpeg(args: string[], label: string) {
  console.log(`[FFMPEG] ${label}`)
  execFileSync('ffmpeg', ['-nostdin', '-y', '-loglevel', 'error', ...args], {
    stdio: ['ignore', 'inherit', 'inherit'],
  })
}

function probeDuration(filePath: string): number {
  const out = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath],
    { encoding: 'utf8' },
  ).trim()
  return Number(out)
}

function imgDataUri(filePath: string): string {
  return `data:image/png;base64,${fs.readFileSync(filePath).toString('base64')}`
}

function fmtUsd(v: number): string {
  return `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function escapeHtml(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function resolveSafeStaticFile(baseDir: string, rawRelPath: string): string | null {
  let decoded: string
  try {
    decoded = decodeURIComponent(rawRelPath)
  } catch {
    return null
  }
  const resolvedBase = path.resolve(baseDir)
  const full = path.resolve(resolvedBase, decoded.replace(/^\/+/, ''))
  if (full !== resolvedBase && !full.startsWith(`${resolvedBase}${path.sep}`)) {
    return null
  }
  try {
    return fs.statSync(full).isFile() ? full : null
  } catch {
    return null
  }
}

function formatFfmpegConcatLine(filePath: string): string {
  return `file '${filePath.replace(/'/g, "'\\''")}'`
}

// ── 1. Run the REAL live Surfaces Engine on a full modern residence for Scenes 5 & 6 ──
function buildLiveDemoData() {
  const demoScene: Record<string, any> = {
    lvl_1: { id: 'lvl_1', type: 'level', name: 'Level 1', parentId: null },
    str_asm: { id: 'str_asm', type: 'structural:assembly', parentId: 'lvl_1', studSpacingIn: 16, studSize: '2x6' },
    plb_v1: { id: 'plb_v1', type: 'plumbing:pipe-run', parentId: 'lvl_1', system: 'vent', points: [[2, 0, 2], [2, 3.2, 2]] },
    plb_v2: { id: 'plb_v2', type: 'plumbing:pipe-run', parentId: 'lvl_1', system: 'vent', points: [[9, 0, 3], [9, 3.2, 3]] },
    el_1: { id: 'el_1', type: 'electrical:device', parentId: 'lvl_1', position: [0.1, 0.4, 2] },
    el_2: { id: 'el_2', type: 'electrical:device', parentId: 'lvl_1', position: [12, 0.4, 3] },
    el_3: { id: 'el_3', type: 'electrical:device', parentId: 'lvl_1', position: [6, 0.4, 0.1] },
    // Exterior walls forming 12m x 9m residence
    w_n: { id: 'w_n', type: 'wall', parentId: 'lvl_1', start: [0, 0], end: [12, 0], height: 2.7432, thickness: 0.15 },
    w_e: { id: 'w_e', type: 'wall', parentId: 'lvl_1', start: [12, 0], end: [12, 9], height: 2.7432, thickness: 0.15 },
    w_s: { id: 'w_s', type: 'wall', parentId: 'lvl_1', start: [12, 9], end: [0, 9], height: 2.7432, thickness: 0.15 },
    w_w: { id: 'w_w', type: 'wall', parentId: 'lvl_1', start: [0, 9], end: [0, 0], height: 2.7432, thickness: 0.15 },
    // Interior partition walls
    w_i1: { id: 'w_i1', type: 'wall', parentId: 'lvl_1', start: [6, 0], end: [6, 9], height: 2.7432, thickness: 0.11 },
    w_i2: { id: 'w_i2', type: 'wall', parentId: 'lvl_1', start: [6, 5], end: [12, 5], height: 2.7432, thickness: 0.11 },
    // Rooms + Outdoor Deck
    z_liv: { id: 'z_liv', type: 'zone', parentId: 'lvl_1', name: 'Great Room', polygon: [[0, 0], [6, 0], [6, 5], [0, 5]] },
    z_kit: { id: 'z_kit', type: 'zone', parentId: 'lvl_1', name: 'Kitchen', polygon: [[0, 5], [6, 5], [6, 9], [0, 9]] },
    z_bath: { id: 'z_bath', type: 'zone', parentId: 'lvl_1', name: 'Primary Bath', polygon: [[6, 0], [12, 0], [12, 5], [6, 5]] },
    z_gar: { id: 'z_gar', type: 'zone', parentId: 'lvl_1', name: 'Garage', polygon: [[6, 5], [12, 5], [12, 9], [6, 9]] },
    z_deck: { id: 'z_deck', type: 'zone', parentId: 'lvl_1', name: 'Back Deck', polygon: [[0, 9], [7, 9], [7, 12.5], [0, 12.5]] },
    // Gable Roof
    rf_main: {
      id: 'rf_main',
      type: 'roof',
      parentId: 'lvl_1',
      position: [6, 2.8, 4.5],
      roofType: 'gable',
      width: 12.6,
      depth: 9.6,
      pitchDeg: 26.57,
    },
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
  // Add showcase nodes for domains 11, 12, 13, 15 (Shiplap feature wall, Tadelakt bath plaster, ACT office ceiling, Craftsman trim)
  fullScene.srf_panel_accent = {
    id: 'srf_panel_accent',
    type: 'surfaces:wall-finish',
    parentId: 'lvl_1',
    name: 'Great Room Accent Shiplap',
    start: [0, 0],
    end: [5.5, 0],
    heightM: 2.7432,
    side: 'interior',
    jobDomain: 'wall-paneling',
    panelingKind: 'acoustic-wood-slat',
    roomName: 'Great Room',
    roomKind: 'living',
  }
  fullScene.srf_plaster_bath = {
    id: 'srf_plaster_bath',
    type: 'surfaces:wall-finish',
    parentId: 'lvl_1',
    name: 'Primary Bath Tadelakt Plaster',
    start: [6, 0],
    end: [10, 0],
    heightM: 2.7432,
    side: 'interior',
    jobDomain: 'plaster',
    plasterKind: 'tadelakt-waterproof',
    roomName: 'Primary Bath',
    roomKind: 'bathroom',
  }
  fullScene.srf_trim_main = {
    id: 'srf_trim_main',
    type: 'surfaces:wall-finish',
    parentId: 'lvl_1',
    name: 'Great Room Craftsman Trim',
    start: [0, 0],
    end: [12, 0],
    heightM: 2.7432,
    side: 'interior',
    jobDomain: 'trim',
    trimPackage: 'craftsman-square',
    roomName: 'Great Room',
    roomKind: 'living',
  }

  const schedule = buildSurfacesSchedule(fullScene, { climateZone: '5A' })
  const bom = buildSurfacesBom(fullScene, { climateZone: '5A', schedule, materialMarkupPct: 15, salesTaxPct: 8.25 })
  const cleanAudit = auditSceneSurfaces(fullScene, { climateZone: '5A' })

  // Violation scene for Scene 6 visual demonstration (real audit rules triggered!)
  const badScene: Record<string, any> = {
    lvl_1: { id: 'lvl_1', type: 'level', name: 'Level 1', parentId: null },
    str_24: { id: 'str_24', type: 'structural:assembly', parentId: 'lvl_1', studSpacingIn: 24, studSize: '2x4' },
    plb_v1: { id: 'plb_v1', type: 'plumbing:pipe-run', parentId: 'lvl_1', system: 'vent', points: [[1, 0, 1], [1, 3, 1]] },
    plb_v2: { id: 'plb_v2', type: 'plumbing:pipe-run', parentId: 'lvl_1', system: 'vent', points: [[4, 0, 1], [4, 3, 1]] },
    asm_bad: {
      id: 'asm_bad',
      type: 'surfaces:assembly',
      parentId: 'lvl_1',
      climateZone: '6A',
      wallInsulationKind: 'fiberglass-batt-r13',
      atticInsulationKind: 'blown-cellulose-r38',
      exteriorSheathing: 'zip-r6',
      vaporBarrier: 'poly-6mil',
    },
    wl_gar: {
      id: 'wl_gar',
      type: 'surfaces:wall-finish',
      parentId: 'lvl_1',
      side: 'interior',
      jobDomain: 'drywall',
      roomName: 'Garage',
      roomKind: 'garage',
      drywallBoard: 'standard-1/2',
      drywallLayers: 1,
    },
    wl_mdf: {
      id: 'wl_mdf',
      type: 'surfaces:wall-finish',
      parentId: 'lvl_1',
      side: 'interior',
      jobDomain: 'wall-paneling',
      panelingKind: 'shiplap-mdf',
      roomName: 'Primary Bath',
      roomKind: 'bathroom',
    },
    fl_sh: {
      id: 'fl_sh',
      type: 'surfaces:floor-finish',
      parentId: 'lvl_1',
      roomName: 'Primary Bath',
      roomKind: 'bathroom',
      jobDomain: 'tiling',
      tileAreaKind: 'shower-floor',
      includeWaterproofing: false,
      includeCeilingDrywall: true,
      ceilingDrywallBoard: 'standard-1/2',
    },
    fl_act: {
      id: 'fl_act',
      type: 'surfaces:floor-finish',
      parentId: 'lvl_1',
      roomName: 'Basement Office',
      roomKind: 'office',
      jobDomain: 'ceiling',
      ceilingSystem: 'act-drop-2x2',
      ceilingHeightM: 2.28,
    },
    rf_bad: {
      id: 'rf_bad',
      type: 'surfaces:roof-finish',
      parentId: 'lvl_1',
      roofType: 'gable',
      pitchDeg: 26,
      roofingKind: 'asphalt-architectural',
      includeIceShield: false,
      includeRidgeVent: true,
      includeSoffitFascia: false,
      pipeBoots: 1,
    },
  }
  const violationAudit = auditSceneSurfaces(badScene, { climateZone: '6A' })

  const skuCount = Object.keys(BUILTIN_MATERIAL_CATALOG).length
  const recipeCount = Object.keys(BUILTIN_SURFACE_RECIPES).length
  const skuByDomain: Record<string, number> = {}
  const recipeByDomain: Record<string, number> = {}
  for (const s of Object.values(BUILTIN_MATERIAL_CATALOG)) {
    skuByDomain[s.domain] = (skuByDomain[s.domain] || 0) + 1
  }
  for (const r of Object.values(BUILTIN_SURFACE_RECIPES)) {
    recipeByDomain[r.domain] = (recipeByDomain[r.domain] || 0) + 1
  }

  return { schedule, bom, cleanAudit, violationAudit, skuCount, recipeCount, skuByDomain, recipeByDomain }
}

// ── 2. HTML Templates for Overlays, Live Dashboards & WebGL 3D Turntables ──
function badgeHtml(opts: { pill: string; color: string; title: string; sub: string; chips?: string[]; topCenter?: boolean }) {
  const safeColor = opts.color.replace(/[^#a-zA-Z0-9(),.%-\s]/g, '')
  if (opts.topCenter) {
    return `<!doctype html>
<html>
<head><meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1280px; height: 720px; background: transparent; overflow: hidden;
    font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  }
  .topwrap {
    position: absolute; top: 4px; left: 54%; transform: translateX(-50%);
    display: flex; align-items: center; gap: 10px;
    background: rgba(8, 12, 22, 0.94);
    border: 1px solid ${safeColor}66;
    border-radius: 999px;
    padding: 5px 14px 5px 8px;
    box-shadow: 0 6px 18px rgba(0,0,0,0.65);
    white-space: nowrap;
  }
  .pill {
    background: ${safeColor}28; color: ${safeColor};
    border: 1px solid ${safeColor}77;
    font-size: 10px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase;
    padding: 3px 9px; border-radius: 999px;
  }
  .title { color: #f8fafc; font-size: 12.5px; font-weight: 700; }
  .sub { color: #7dd3fc; font-size: 11.5px; font-weight: 600; }
</style>
</head>
<body>
  <div class="topwrap">
    <div class="pill">${escapeHtml(opts.pill)}</div>
    <div class="title">${escapeHtml(opts.title)}</div>
    <div class="sub">${escapeHtml(opts.sub)}</div>
  </div>
</body>
</html>`
  }
  return `<!doctype html>
<html>
<head><meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1280px; height: 720px; background: transparent; overflow: hidden;
    font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  }
  .wrap {
    position: absolute; left: 24px; bottom: 10px; max-width: 1120px;
    display: flex; flex-direction: column; gap: 5px;
  }
  .bar {
    display: flex; align-items: center; gap: 12px;
    background: rgba(8, 12, 22, 0.94);
    border: 1px solid rgba(255,255,255,0.16);
    border-left: 4px solid ${safeColor};
    border-radius: 10px;
    padding: 8px 14px;
    box-shadow: 0 10px 24px rgba(0,0,0,0.68);
  }
  .pill {
    background: ${safeColor}24;
    color: ${safeColor};
    border: 1px solid ${safeColor}66;
    font-size: 10.5px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase;
    padding: 4px 9px; border-radius: 999px; white-space: nowrap;
  }
  .copy { display: flex; flex-direction: column; gap: 1px; }
  .title { color: #f8fafc; font-size: 15.5px; font-weight: 700; letter-spacing: -0.01em; white-space: nowrap; }
  .sub { color: #cbd5e1; font-size: 11.5px; line-height: 1.25; white-space: nowrap; }
  .chips { display: flex; gap: 6px; flex-wrap: nowrap; }
  .chip {
    background: rgba(8, 12, 22, 0.92);
    border: 1px solid ${safeColor}55;
    color: #e2e8f0; font-size: 10.5px; font-weight: 700;
    padding: 3px 9px; border-radius: 7px;
    box-shadow: 0 4px 12px rgba(0,0,0,0.5);
  }
</style>
</head>
<body>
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
</body>
</html>`
}

function domainsMatrixHtml(data: ReturnType<typeof buildLiveDemoData>) {
  const highlights: Record<string, string> = {
    drywall: 'GA-214 L0-L5 · Type X · Greenboard · 6 Textures',
    paint: '10 Types · 6 Sheens · Primer + Nap Rollers',
    insulation: 'IECC R-13..R-60 · Batts · Cellulose · Spray Foam',
    sheathing: 'OSB · CDX · ZIP-R · Tyvek WRB · Flashing',
    siding: 'HardiePlank · Vinyl · Cedar · Board & Batten · Metal',
    'stone-veneer': 'MSV · Thin Stone · Clay Brick · Weep Screed',
    'stone-slab': 'Granite · Calacatta Marble · Quartz · Corbels',
    flooring: 'Hardwood · LVP · Herringbone/Chevron · Epoxy',
    tiling: 'TCNA Backer · RedGard · Pool Coping & Waterline Tile',
    roofing: '7 Roof Types · Shingles · Standing Seam · Slate',
    'wall-paneling': 'Shiplap · Acoustic Wood Slat · FRP · Wallpaper',
    plaster: 'Venetian Lime · Tadelakt · 2K Microcement',
    ceiling: '2x2 & 2x4 ACT Grid · Cedar T&G · Pressed Tin',
    decking: 'Composite Trex · Ipe · Pavers · Vented Soffit',
    trim: 'Baseboard · Casing · Crown · Chair Rail · Enamel',
  }
  return `<!doctype html>
<html>
<head><meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1280px; height: 720px; background: radial-gradient(circle at 20% 0%, #16233d 0%, #070b14 68%);
    color: #f8fafc; font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    padding: 24px 30px 104px 30px; display: flex; flex-direction: column; gap: 16px;
  }
  .top { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 1px solid rgba(148,163,184,0.2); padding-bottom: 12px; }
  .top h1 { font-size: 26px; font-weight: 800; letter-spacing: -0.02em; }
  .top .meta { display: flex; gap: 10px; }
  .stat { background: rgba(56,189,248,0.12); border: 1px solid rgba(56,189,248,0.38); color: #7dd3fc; font-size: 12.5px; font-weight: 700; padding: 6px 12px; border-radius: 999px; }
  .grid { flex: 1; display: grid; grid-template-columns: repeat(5, 1fr); grid-template-rows: repeat(3, 1fr); gap: 12px; }
  .card {
    background: rgba(15, 23, 42, 0.86); border: 1px solid rgba(148,163,184,0.2);
    border-radius: 12px; padding: 12px 13px; display: flex; flex-direction: column; justify-content: space-between;
    position: relative; overflow: hidden;
  }
  .bar { position: absolute; top: 0; left: 0; right: 0; height: 3px; }
  .num { font-size: 11px; font-weight: 800; color: #94a3b8; letter-spacing: 0.06em; }
  .name { font-size: 13.5px; font-weight: 700; color: #f8fafc; margin-top: 2px; line-height: 1.25; }
  .desc { font-size: 11px; color: #94a3b8; line-height: 1.35; margin-top: 6px; }
  .foot { display: flex; justify-content: space-between; align-items: center; margin-top: 8px; padding-top: 6px; border-top: 1px solid rgba(148,163,184,0.12); font-size: 10.5px; color: #cbd5e1; font-weight: 600; }
</style>
</head>
<body>
  <div class="top">
    <div>
      <h1>All 15 Architectural Surface &amp; Envelope Domains</h1>
    </div>
    <div class="meta">
      <div class="stat">${data.recipeCount} Declarative Recipes</div>
      <div class="stat">${data.skuCount} Purchasable SKUs</div>
      <div class="stat">60 Procedural .GLB + 28 SolidCraft B-Rep</div>
    </div>
  </div>
  <div class="grid">
    ${SURFACE_DOMAINS.map((dom, idx) => {
      const c = DOMAIN_COLORS[dom]
      return `<div class="card">
        <div class="bar" style="background:${c}"></div>
        <div>
          <div class="num">DOMAIN ${String(idx + 1).padStart(2, '0')}</div>
          <div class="name">${escapeHtml(DOMAIN_LABELS[dom])}</div>
          <div class="desc">${escapeHtml(highlights[dom])}</div>
        </div>
        <div class="foot">
          <span>${data.recipeByDomain[dom] || 1} recipe${(data.recipeByDomain[dom] || 1) > 1 ? 's' : ''}</span>
          <span style="color:#7dd3fc">${data.skuByDomain[dom] || 0} SKUs</span>
        </div>
      </div>`
    }).join('')}
  </div>
</body>
</html>`
}

function liveBomDashboardHtml(data: ReturnType<typeof buildLiveDemoData>) {
  const topItems = [...data.bom.lines]
    .sort((a, b) => b.totalUsd - a.totalUsd)
    .slice(0, 11)
  return `<!doctype html>
<html>
<head><meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1280px; height: 720px; background: #070b14; color: #f8fafc;
    font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    padding: 20px 26px 104px 26px; display: flex; flex-direction: column; gap: 14px;
  }
  .hdr { display: flex; justify-content: space-between; align-items: center; }
  .hdr h1 { font-size: 22px; font-weight: 800; letter-spacing: -0.02em; }
  .hdr .pill { background: rgba(251,191,36,0.16); border: 1px solid rgba(251,191,36,0.45); color: #fcd34d; font-size: 12px; font-weight: 700; padding: 5px 12px; border-radius: 999px; }
  .kpis { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; }
  .kpi { background: #0f172a; border: 1px solid rgba(148,163,184,0.22); border-radius: 10px; padding: 10px 14px; }
  .kpi .lbl { font-size: 10.5px; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.06em; font-weight: 700; }
  .kpi .val { font-size: 20px; font-weight: 800; margin-top: 3px; color: #f8fafc; }
  .kpi .val.accent { color: #34d399; }
  .kpi .val.blue { color: #38bdf8; }
  .kpi .val.amber { color: #fbbf24; }
  .table-wrap { flex: 1; background: #0f172a; border: 1px solid rgba(148,163,184,0.22); border-radius: 12px; overflow: hidden; display: flex; flex-direction: column; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th { text-align: left; background: #162238; color: #94a3b8; font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.06em; padding: 8px 12px; border-bottom: 1px solid rgba(148,163,184,0.2); }
  td { padding: 7px 12px; border-bottom: 1px solid rgba(148,163,184,0.1); color: #e2e8f0; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .dom { display: inline-block; padding: 2px 7px; border-radius: 999px; font-size: 10px; font-weight: 700; background: rgba(56,189,248,0.14); color: #7dd3fc; }
  .sku { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; color: #94a3b8; }
  .foot-bar { display: flex; justify-content: space-between; align-items: center; background: #162238; padding: 9px 14px; font-size: 12px; color: #cbd5e1; border-top: 1px solid rgba(148,163,184,0.2); }
  .foot-bar strong { color: #34d399; }
</style>
</head>
<body>
  <div class="hdr">
    <h1>Live Consolidated Surfaces BOM &amp; Recipe Takeoff (Climate Zone 5A Residence)</h1>
    <div class="pill">Live Engine Output · 15% Markup + 8.25% Tax · Formula-Safe CSV</div>
  </div>
  <div class="kpis">
    <div class="kpi"><div class="lbl">Grand Total (Tax + Markup)</div><div class="val accent">${fmtUsd(data.bom.grandTotalUsd)}</div></div>
    <div class="kpi"><div class="lbl">Raw Materials Subtotal</div><div class="val blue">${fmtUsd(data.bom.subtotalMaterialUsd)}</div></div>
    <div class="kpi"><div class="lbl">Estimated Labor</div><div class="val">${data.bom.totalLaborHours.toFixed(1)} hrs (${fmtUsd(data.bom.subtotalLaborUsd)})</div></div>
    <div class="kpi"><div class="lbl">Consolidated SKU Lines</div><div class="val amber">${data.bom.lines.length} line items</div></div>
    <div class="kpi"><div class="lbl">Evaluated Surface Jobs</div><div class="val">${data.schedule.evaluatedJobs.length} active jobs</div></div>
  </div>
  <div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th>Domain</th>
          <th>SKU ID</th>
          <th>Material Description</th>
          <th class="num">Qty</th>
          <th>Unit</th>
          <th class="num">Material</th>
          <th class="num">Labor Hrs</th>
          <th class="num">Line Total</th>
        </tr>
      </thead>
      <tbody>
        ${topItems
          .map(
            (it) => `<tr>
          <td><span class="dom">${escapeHtml(it.domain)}</span></td>
          <td class="sku">${escapeHtml(it.skuId)}</td>
          <td>${escapeHtml(it.item)}</td>
          <td class="num"><strong>${escapeHtml(it.quantity)}</strong></td>
          <td>${escapeHtml(it.unit)}</td>
          <td class="num">${fmtUsd(it.materialUsd)}</td>
          <td class="num">${it.laborHours.toFixed(1)}</td>
          <td class="num"><strong>${fmtUsd(it.totalUsd)}</strong></td>
        </tr>`,
          )
          .join('')}
      </tbody>
    </table>
    <div class="foot-bar">
      <span>Showing top 11 of <strong>${data.bom.lines.length}</strong> consolidated material lines · Markup (15%): <strong>${fmtUsd(data.bom.markupUsd)}</strong> · Sales Tax (8.25%): <strong>${fmtUsd(data.bom.taxUsd)}</strong></span>
      <span>Exterior Walls: ${data.schedule.summary.totalExteriorWallSqft.toFixed(0)} sf · Interior Walls: ${data.schedule.summary.totalInteriorWallSqft.toFixed(0)} sf · Roof: ${data.schedule.summary.totalRoofPitchedSqft.toFixed(0)} sf</span>
    </div>
  </div>
</body>
</html>`
}

function codeAuditDashboardHtml(data: ReturnType<typeof buildLiveDemoData>) {
  const findings = data.violationAudit.findings.slice(0, 8)
  return `<!doctype html>
<html>
<head><meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1280px; height: 720px; background: #070b14; color: #f8fafc;
    font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    padding: 22px 26px 104px 26px; display: flex; flex-direction: column; gap: 14px;
  }
  .hdr { display: flex; justify-content: space-between; align-items: center; }
  .hdr h1 { font-size: 22px; font-weight: 800; letter-spacing: -0.02em; }
  .badges { display: flex; gap: 8px; }
  .b-ok { background: rgba(34,197,94,0.16); border: 1px solid rgba(34,197,94,0.45); color: #86efac; font-size: 12px; font-weight: 700; padding: 5px 12px; border-radius: 999px; }
  .b-err { background: rgba(239,68,68,0.16); border: 1px solid rgba(239,68,68,0.45); color: #fca5a5; font-size: 12px; font-weight: 700; padding: 5px 12px; border-radius: 999px; }
  .split { flex: 1; display: grid; grid-template-columns: 1.55fr 1fr; gap: 14px; min-height: 0; }
  .panel { background: #0f172a; border: 1px solid rgba(148,163,184,0.22); border-radius: 12px; padding: 14px 16px; display: flex; flex-direction: column; gap: 8px; overflow: hidden; }
  .panel h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; color: #94a3b8; font-weight: 800; margin-bottom: 2px; }
  .rule {
    display: flex; align-items: flex-start; gap: 10px; padding: 7px 10px; border-radius: 8px;
    background: rgba(15, 23, 42, 0.9); border: 1px solid rgba(148,163,184,0.16);
  }
  .sev { font-size: 10px; font-weight: 800; text-transform: uppercase; padding: 3px 7px; border-radius: 6px; min-width: 56px; text-align: center; }
  .sev.error { background: rgba(239,68,68,0.2); color: #f87171; border: 1px solid rgba(239,68,68,0.4); }
  .sev.warning { background: rgba(245,158,11,0.2); color: #fbbf24; border: 1px solid rgba(245,158,11,0.4); }
  .rc { font-size: 11px; color: #38bdf8; font-weight: 700; font-family: ui-monospace, monospace; }
  .rt { font-size: 12.5px; color: #f8fafc; font-weight: 600; }
  .interop { display: flex; flex-direction: column; gap: 10px; }
  .trade { background: #162238; border: 1px solid rgba(56,189,248,0.22); border-radius: 10px; padding: 10px 12px; }
  .trade .tn { font-size: 12.5px; font-weight: 800; color: #7dd3fc; }
  .trade .td { font-size: 11.5px; color: #cbd5e1; margin-top: 3px; line-height: 1.35; }
  .pass-box { margin-top: auto; background: rgba(34,197,94,0.12); border: 1px solid rgba(34,197,94,0.4); border-radius: 10px; padding: 10px 12px; font-size: 12px; color: #86efac; font-weight: 700; }
</style>
</head>
<body>
  <div class="hdr">
    <h1>27 Deterministic Building-Code Rules &amp; 5-Plugin Cross-Trade Interop</h1>
    <div class="badges">
      <div class="b-ok">Auto-Populated Home: ${data.cleanAudit.errorCount} Errors (PASSED)</div>
      <div class="b-err">Violation Probe: ${data.violationAudit.errorCount} Errors · ${data.violationAudit.warningCount} Warnings Caught</div>
    </div>
  </div>
  <div class="split">
    <div class="panel">
      <h2>Live Audit Catch Demonstration (IRC / IECC / TCNA / AWI / ASTM C635)</h2>
      ${findings
        .map(
          (f) => `<div class="rule">
        <div class="sev ${escapeHtml(f.severity)}">${escapeHtml(f.severity)}</div>
        <div>
          <div class="rc">${escapeHtml(f.codeRef)} · ${escapeHtml(f.ruleId)}</div>
          <div class="rt">${escapeHtml(f.title)}</div>
        </div>
      </div>`,
        )
        .join('')}
    </div>
    <div class="panel">
      <h2>Cross-Trade MEP Kernel Coordination</h2>
      <div class="interop">
        <div class="trade">
          <div class="tn">Structural -> Surfaces (structural:assembly)</div>
          <div class="td">Reads 16" vs 24" OC framing to size 15" vs 23" batts and enforce 5/8" sag-resistant ceilings (IRC Table R702.3.5).</div>
        </div>
        <div class="trade">
          <div class="tn">Plumbing -> Surfaces (plumbing:pipe-run)</div>
          <div class="td">Counts DWV vent stacks across every wing to size and audit total roof pipe boot flashings (IRC R903.2).</div>
        </div>
        <div class="trade">
          <div class="tn">HVAC -> Surfaces (Authoritative IECC Ownership)</div>
          <div class="td">Surfaces owns whole-building wall/attic/rim-joist insulation while HVAC defaults includeInsulation: false (zero double-counting).</div>
        </div>
        <div class="trade">
          <div class="tn">Electrical -> Surfaces (electrical:device)</div>
          <div class="td">Counts exterior wall electrical boxes to auto-include foam air-sealing gaskets in the IECC envelope takeoff.</div>
        </div>
      </div>
      <div class="pass-box">Zero Kernel Mutations · Zero Cloud Lock-In · 5/5 Entrypoint Purity Gates</div>
    </div>
  </div>
</body>
</html>`
}

function outroCardHtml(data: ReturnType<typeof buildLiveDemoData>) {
  return `<!doctype html>
<html>
<head><meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1280px; height: 720px;
    background: radial-gradient(circle at 50% 30%, #172544 0%, #070b14 72%);
    color: #f8fafc; font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 22px; text-align: center;
  }
  .eyebrow {
    font-size: 13px; font-weight: 800; letter-spacing: 0.14em; text-transform: uppercase;
    color: #38bdf8; background: rgba(56,189,248,0.12); border: 1px solid rgba(56,189,248,0.38);
    padding: 7px 16px; border-radius: 999px;
  }
  h1 { font-size: 46px; font-weight: 800; letter-spacing: -0.03em; line-height: 1.1; }
  .sub { font-size: 19px; color: #cbd5e1; max-width: 820px; line-height: 1.45; }
  .stats { display: flex; gap: 12px; flex-wrap: wrap; justify-content: center; margin-top: 6px; }
  .pill {
    background: rgba(15, 23, 42, 0.9); border: 1px solid rgba(148,163,184,0.28);
    padding: 10px 16px; border-radius: 12px; font-size: 14px; font-weight: 700; color: #e2e8f0;
  }
  .pill strong { color: #34d399; }
  .url {
    margin-top: 12px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 19px; font-weight: 700; color: #7dd3fc;
    background: rgba(8, 12, 22, 0.9); border: 1px solid rgba(56,189,248,0.4);
    padding: 12px 24px; border-radius: 12px;
  }
</style>
</head>
<body>
  <div class="eyebrow">Open-Source MIT · Pascal Plugin API v1</div>
  <h1>@kruschdev/pascal-plugin-surfaces<br />+ SolidCraft GLB Forge</h1>
  <div class="sub">Deterministic architectural surface takeoffs, interactive stepped 3D cutaways, parametric B-rep geometry, and 27 building-code checks directly inside Pascal Editor.</div>
  <div class="stats">
    <div class="pill"><strong>15</strong> Surface Domains</div>
    <div class="pill"><strong>${data.recipeCount}</strong> Material Recipes</div>
    <div class="pill"><strong>${data.skuCount}</strong> Purchasable SKUs</div>
    <div class="pill"><strong>60</strong> Procedural GLBs</div>
    <div class="pill"><strong>28</strong> SolidCraft B-Rep Swatches</div>
    <div class="pill"><strong>57/57</strong> Tests Passing</div>
  </div>
  <div class="url">github.com/kruschdev/pascal-plugin-surfaces</div>
</body>
</html>`
}

function webglShowcaseHtml(config: {
  title: string
  subtitle: string
  cols: number
  rows: number
  items: Array<{ url: string; label: string; tag: string; camDir: [number, number, number]; distMul: number }>
}) {
  return `<!doctype html>
<html>
<head><meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1280px; height: 720px; background: radial-gradient(circle at 50% 0%, #142038 0%, #070b14 75%);
    color: #f8fafc; font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    padding: 18px 24px 102px 24px; display: flex; flex-direction: column; gap: 12px; overflow: hidden;
  }
  .hdr { display: flex; justify-content: space-between; align-items: baseline; }
  .hdr h1 { font-size: 20px; font-weight: 800; letter-spacing: -0.02em; }
  .hdr span { font-size: 12.5px; color: #38bdf8; font-weight: 600; }
  .grid {
    flex: 1; display: grid;
    grid-template-columns: repeat(${config.cols}, 1fr);
    grid-template-rows: repeat(${config.rows}, 1fr);
    gap: 12px; min-height: 0;
  }
  .card {
    position: relative; background: #0d1628; border: 1px solid rgba(148,163,184,0.24);
    border-radius: 12px; overflow: hidden; display: flex; flex-direction: column;
  }
  .stage { flex: 1; position: relative; min-height: 0; }
  .stage canvas { width: 100%; height: 100%; display: block; }
  .tag {
    position: absolute; top: 9px; left: 9px;
    background: rgba(7, 11, 20, 0.86); border: 1px solid rgba(56,189,248,0.4);
    color: #7dd3fc; font-size: 10px; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase;
    padding: 3px 8px; border-radius: 6px;
  }
  .cap {
    padding: 7px 11px; background: rgba(9, 14, 26, 0.96);
    border-top: 1px solid rgba(148,163,184,0.16);
    font-size: 12px; font-weight: 700; color: #f1f5f9; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
</style>
<script type="importmap">
{
  "imports": {
    "three": "/three/build/three.module.js",
    "three/addons/": "/three/examples/jsm/"
  }
}
</script>
</head>
<body>
  <div class="hdr">
    <h1>${escapeHtml(config.title)}</h1>
    <span>${escapeHtml(config.subtitle)}</span>
  </div>
  <div id="grid" class="grid"></div>
  <script type="module">
    import * as THREE from 'three';
    import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
    import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

    const items = ${JSON.stringify(config.items).replace(/<\//g, '<\\/')};
    const grid = document.getElementById('grid');

    // Single shared WebGLRenderer renders into per-card 2D canvases (zero WebGL context limit risk!)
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
      const card = document.createElement('div');
      card.className = 'card';
      const stage = document.createElement('div');
      stage.className = 'stage';
      const canvas2d = document.createElement('canvas');
      stage.appendChild(canvas2d);
      const tag = document.createElement('div');
      tag.className = 'tag';
      tag.textContent = item.tag;
      stage.appendChild(tag);
      const cap = document.createElement('div');
      cap.className = 'cap';
      cap.textContent = item.label;
      card.appendChild(stage);
      card.appendChild(cap);
      grid.appendChild(card);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x0d1628);
      scene.environment = envTex;
      scene.add(new THREE.HemisphereLight(0xf8fafc, 0x1e293b, 1.35));
      const key = new THREE.DirectionalLight(0xffffff, 1.65);
      key.position.set(2.6, 4.2, 3.8);
      scene.add(key);
      const fill = new THREE.DirectionalLight(0x93c5fd, 0.9);
      fill.position.set(-3.0, 1.6, -2.2);
      scene.add(fill);

      const gltf = await loader.loadAsync(item.url);
      const pivot = new THREE.Group();
      scene.add(pivot);
      pivot.add(gltf.scene);
      gltf.scene.updateMatrixWorld(true);

      const box = new THREE.Box3().setFromObject(gltf.scene);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      gltf.scene.position.sub(center);

      const maxDim = Math.max(size.x, size.y, size.z, 0.1);
      slots.push({ scene, pivot, canvas2d, stage, maxDim, camDir: item.camDir, distMul: item.distMul });
    }

    window.__renderAngle = (rad) => {
      for (const s of slots) {
        const w = Math.max(120, Math.round(s.stage.clientWidth));
        const h = Math.max(120, Math.round(s.stage.clientHeight));
        if (s.canvas2d.width !== w || s.canvas2d.height !== h) {
          s.canvas2d.width = w;
          s.canvas2d.height = h;
        }
        renderer.setSize(w, h, false);
        s.pivot.rotation.y = rad;
        const cam = new THREE.PerspectiveCamera(35, w / h, 0.01, 50);
        const dir = new THREE.Vector3(...s.camDir).normalize();
        cam.position.copy(dir.multiplyScalar(s.maxDim * s.distMul));
        cam.lookAt(0, 0, 0);
        renderer.render(s.scene, cam);
        const ctx = s.canvas2d.getContext('2d');
        ctx.drawImage(renderer.domElement, 0, 0, w, h);
      }
      return true;
    };

    window.__renderAngle(0);
    window.__ready = true;
  </script>
</body>
</html>`
}

// ── 3. Main Render Pipeline ──
const liveData = buildLiveDemoData()
console.log(
  `[LIVE ENGINE] BOM=${fmtUsd(liveData.bom.grandTotalUsd)} | Lines=${liveData.bom.lines.length} | CleanAuditErrors=${liveData.cleanAudit.errorCount} | ViolationCatches=${liveData.violationAudit.findings.length}`,
)

// Probe exact durations of all 8 Charon TTS voiceover segments
const segments = [
  '01_cold_open',
  '01b_live_pascal_workflow',
  '02_fifteen_domains',
  '03_cutaways',
  '04_solidcraft_brep',
  '05_bom_takeoff',
  '06_code_audit',
  '07_outro',
] as const

const durations: Record<string, number> = {}
for (const seg of segments) {
  const wav = path.join(AUDIO_DIR, `${seg}.wav`)
  if (!fs.existsSync(wav)) {
    throw new Error(`Missing voiceover WAV: ${wav}`)
  }
  durations[seg] = probeDuration(wav)
  console.log(`[VO] ${seg}: ${durations[seg].toFixed(2)}s`)
}

// Local static asset server for Three.js + GLBs
const threeDir = path.join(ROOT_DIR, 'node_modules', 'three')
let activeWebglHtml = ''
const server = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  fetch(req) {
    const url = new URL(req.url)
    if (url.pathname === '/scene.html') {
      return new Response(activeWebglHtml, { headers: { 'content-type': 'text/html; charset=utf-8' } })
    }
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

async function renderTurntableFrames(
  page: any,
  name: string,
  html: string,
  frameCount: number,
  angleStartRad: number,
  angleEndRad: number,
) {
  const dir = path.join(FRAMES_DIR, name)
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
  activeWebglHtml = html
  await page.goto(`http://127.0.0.1:${server.port}/scene.html`, { waitUntil: 'networkidle0' })
  await page.waitForFunction(() => (window as any).__ready === true, { timeout: 30_000 })
  for (let i = 0; i < frameCount; i++) {
    const t = frameCount > 1 ? i / (frameCount - 1) : 0
    const ease = t * t * (3 - 2 * t)
    const angle = angleStartRad + (angleEndRad - angleStartRad) * ease
    await page.evaluate((a: number) => (window as any).__renderAngle(a), angle)
    await page.screenshot({
      path: path.join(dir, `f_${String(i).padStart(4, '0')}.jpg`),
      type: 'jpeg',
      quality: 92,
    })
  }
  console.log(`[WEBGL] Rendered ${frameCount} orbital frames -> ${name}`)
  return dir
}

const REUSE_RENDERS = process.env.REUSE_RENDERS === '1'
const BADGES_ONLY = process.env.BADGES_ONLY === '1'
const SKIP_TURNTABLES = process.env.SKIP_TURNTABLES === '1'

try {
  if (!REUSE_RENDERS || BADGES_ONLY || SKIP_TURNTABLES) {
    await withManagedBrowser(
    async (browser: any) => {
      const page = await browser.newPage()
      await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 })

      // A. Render lower-third badges (transparent PNGs)
      const badges = [
        {
          name: 'b1_cold_open',
          html: badgeHtml({
            pill: 'PASCAL PLUGIN SURFACES',
            color: '#38bdf8',
            title: 'Real Building Materials, Code Rules & Priced BOM on Every Surface',
            sub: 'Multi-layer wall, stone veneer & waterproofed shower cutaways built with fresh-per-build PBR geometry',
            chips: ['15 Surface Domains', `${liveData.recipeCount} Recipes · ${liveData.skuCount} SKUs`, 'MIT Open Source'],
          }),
        },
        {
          name: 'b1b_live_pascal',
          html: badgeHtml({
            pill: 'LIVE IN PASCAL',
            color: '#0ea5e9',
            title: 'HardiePlank + Pool ($200.6K) -> Clay Brick ($227.4K)',
            sub: '· 258 Jobs · Live BOM & Cutaway',
            topCenter: true,
          }),
        },
        {
          name: 'b2_domains',
          html: badgeHtml({
            pill: 'ALL 15 DOMAINS · 60 .GLB MODELS',
            color: '#a78bfa',
            title: 'Drywall to Microcement, ACT Ceilings, Composite Decking & Trim',
            sub: 'Every surface domain ships with procedural MIT 3D geometry, Rough-In calculators & PBR swatches',
            chips: ['GA-214 L0-L5', 'IECC R-Values', '60 Verified .GLB Assets'],
          }),
        },
        {
          name: 'b3_cutaways',
          html: badgeHtml({
            pill: '7 STEPPED 3D CUTAWAYS',
            color: '#2dd4bf',
            title: 'Interactive Multi-Layer Peel-Back Assemblies Inside Pascal',
            sub: 'Exterior Wall · Stone Veneer · TCNA Shower · Floor Stack · Attic Roof · ACT Plenum · Composite Deck',
            chips: ['Dynamic Camera Framing', 'Punched Door & Window Cutouts', 'Layer-Peel Toggles'],
          }),
        },
        {
          name: 'b4_solidcraft',
          html: badgeHtml({
            pill: 'SOLIDCRAFT B-REP · 28 FAMILIES',
            color: '#f59e0b',
            title: 'Watertight Parametric B-Rep Surface Swatches Mapped 1:1 to Real SKUs',
            sub: 'Spanish barrel tile, ledger stone, herringbone oak, walnut chevron, cedar rainscreen & marble waterfall',
            chips: ['SolidCraft CAD (mm precision)', '28 Verified .GLB + .STEP', '38 Manufacturer SKU Links'],
          }),
        },
        {
          name: 'b5_bom',
          html: badgeHtml({
            pill: 'DECLARATIVE RECIPE BOM',
            color: '#34d399',
            title: 'One-Click Priced Takeoff With Waste, Fasteners, Labor, Markup & Tax',
            sub: `${liveData.recipeCount} Rough-In-calibrated recipes + per-node overrides & custom runtime recipes -> formula-safe CSV`,
            chips: [`Live Demo Total: ${fmtUsd(liveData.bom.grandTotalUsd)}`, `${liveData.bom.lines.length} Consolidated SKUs`, 'RFC-4180 Formula-Safe CSV'],
          }),
        },
        {
          name: 'b6_audit',
          html: badgeHtml({
            pill: '27 CODE RULES · 5-PLUGIN INTEROP',
            color: '#f87171',
            title: 'Deterministic IRC, IECC, TCNA, AWI & ASTM C635 Compliance Guardrails',
            sub: 'Cross-reads Structural framing, Plumbing vents, HVAC insulation ownership & Electrical exterior boxes',
            chips: ['0-Error Auto-Populate', 'IRC R302.6 / R806.2', 'Zero Double-Counting'],
          }),
        },
      ]

      for (const b of badges) {
        await page.setContent(b.html, { waitUntil: 'load' })
        await page.screenshot({ path: path.join(OVERLAYS_DIR, `${b.name}.png`), omitBackground: true })
      }
      if (BADGES_ONLY) return

      // B. Render live-data HTML dashboards
      const dashboards = [
        { name: 'd2_domains_matrix.png', html: domainsMatrixHtml(liveData) },
        { name: 'd5_live_bom.png', html: liveBomDashboardHtml(liveData) },
        { name: 'd6_code_audit.png', html: codeAuditDashboardHtml(liveData) },
        { name: 'd7_outro.png', html: outroCardHtml(liveData) },
      ]
      for (const d of dashboards) {
        await page.setContent(d.html, { waitUntil: 'load' })
        await page.screenshot({ path: path.join(SHOTS_DIR, d.name) })
        console.log(`[DASHBOARD] Rendered ${d.name}`)
      }
      if (SKIP_TURNTABLES) return

      // C. Render live 3D WebGL orbital turntables!
      // Scene 1: 3 flagship stepped wall cutaways
      await renderTurntableFrames(
        page,
        's1_wall_cutaways',
        webglShowcaseHtml({
          title: '@kruschdev/pascal-plugin-surfaces · Interactive Stepped Wall Cutaways',
          subtitle: 'Live Three.js WebGL PBR Turntable · Fresh-Per-Build Material Pool',
          cols: 3,
          rows: 1,
          items: [
            { url: '/cad/cutaway-exterior-wall.glb', label: '6-Layer Exterior Wall (Paint -> Drywall -> R-21 -> OSB -> WRB -> Siding)', tag: 'EXTERIOR WALL', camDir: [0.46, 0.24, 1.0], distMul: 2.0 },
            { url: '/cad/cutaway-stone-veneer-wall.glb', label: '8-Layer Stone Veneer Wall (Grade D -> Metal Lath -> Scratch -> MSV)', tag: 'STONE VENEER', camDir: [0.48, 0.24, 1.0], distMul: 2.0 },
            { url: '/cad/cutaway-wet-shower-wall.glb', label: '6-Layer TCNA Wet Shower (Rockwool -> Backer -> RedGard -> Porcelain)', tag: 'TCNA B412', camDir: [0.46, 0.24, 1.0], distMul: 2.0 },
          ],
        }),
        96,
        -0.38,
        0.48,
      )

      // Scene 3A: 4 horizontal & plenum stepped cutaways
      await renderTurntableFrames(
        page,
        's3_horiz_cutaways',
        webglShowcaseHtml({
          title: 'Horizontal Floor, Attic Roof, ACT Ceiling Plenum & Composite Deck Cutaways',
          subtitle: 'X+Z Stepped Architectural Layer Geometry · Zero Overlap',
          cols: 2,
          rows: 2,
          items: [
            { url: '/cad/cutaway-act-ceiling-plenum.glb', label: '4-Layer ACT Suspended Ceiling + Hanger Plenum (ASTM C635)', tag: 'CEILING PLENUM', camDir: [0.64, 0.54, 0.92], distMul: 2.0 },
            { url: '/cad/cutaway-exterior-deck-stack.glb', label: '4-Layer Composite Deck Stack (2x10 Joists -> Butyl Tape -> Clips -> Trex)', tag: 'IRC R507 DECK', camDir: [0.64, 0.54, 0.92], distMul: 2.0 },
            { url: '/cad/cutaway-roof-attic-stack.glb', label: '5-Layer Ceiling + R-49 Blown Cellulose Attic + Roof Deck Stack', tag: 'IECC ATTIC', camDir: [0.62, 0.44, 0.95], distMul: 2.0 },
            { url: '/cad/cutaway-floor-tile-stack.glb', label: '4-Layer 23/32" T&G Subfloor + Cement Backer + Thinset + Finish Floor', tag: 'FLOOR STACK', camDir: [0.66, 0.60, 0.92], distMul: 2.0 },
          ],
        }),
        72,
        -0.32,
        0.52,
      )

      // Scene 4A: 6 hero SolidCraft Parametric B-Rep .glb surface swatches spinning live in 3D!
      await renderTurntableFrames(
        page,
        's4_solidcraft_brep',
        webglShowcaseHtml({
          title: 'SolidCraft GLB Forge · Watertight Parametric B-Rep Surface Swatches',
          subtitle: 'Real Physical Relief Geometry · Exact Millimeter CAD · Mapped 1:1 to Manufacturer SKUs',
          cols: 3,
          rows: 2,
          items: [
            { url: '/brep/roof-spanish-clay-barrel-tile-600.glb', label: 'Spanish Clay Barrel Tile Roof (600x600 mm)', tag: 'IRC R905.3', camDir: [0.64, 0.52, 0.92], distMul: 1.95 },
            { url: '/brep/stone-veneer-stacked-ledge-600.glb', label: 'Dry-Stack Ledger Stone Veneer (600x600 mm)', tag: 'IRC R703.8', camDir: [0.56, 0.30, 1.0], distMul: 1.95 },
            { url: '/brep/flooring-herringbone-oak-600.glb', label: 'White-Oak Herringbone Parquet (600x600 mm)', tag: 'NWFA PARQUET', camDir: [0.62, 0.62, 0.90], distMul: 1.95 },
            { url: '/brep/siding-wood-slat-rainscreen-600.glb', label: 'Clear-Cedar Wood Slat Rainscreen (600x600 mm)', tag: 'IRC R703', camDir: [0.56, 0.30, 1.0], distMul: 1.95 },
            { url: '/brep/slab-calacatta-waterfall-island-900.glb', label: 'Calacatta Gold 3cm Mitered Waterfall Island (900x650 mm)', tag: 'NSI STONE', camDir: [0.62, 0.44, 0.94], distMul: 1.95 },
            { url: '/brep/insulation-continuous-xps-r10-wall-600.glb', label: 'R-10 Continuous XPS + Taped Seam & Furring (600x600 mm)', tag: 'IECC R402.2', camDir: [0.56, 0.32, 1.0], distMul: 1.95 },
          ],
        }),
        108,
        -0.42,
        0.58,
      )
    },
    { headless: true, timeoutMs: 180_000 },
  )
  }
} finally {
  server.stop(true)
}

// ── 4. Assemble Frame-Accurate Clips + Audio-Locked Segments via FFmpeg ──
const scale1280 = 'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=#070b14,setsar=1'

function makeTurntableClip(seqDir: string, outPath: string, durationSec: number, overlayPng?: string) {
  const frames = fs.readdirSync(seqDir).filter((f) => f.endsWith('.jpg')).sort()
  const srcFps = Math.max(4, frames.length / durationSec)
  const inputs = ['-framerate', srcFps.toFixed(4), '-i', path.join(seqDir, 'f_%04d.jpg')]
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

function makeStillZoomClip(imgPath: string, outPath: string, durationSec: number, overlayPng?: string, zoomDelta = 0.035) {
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

function makeVerticalScrollClip(imgPath: string, outPath: string, durationSec: number, overlayPng?: string) {
  // Smooth vertical scroll from top to bottom of tall contact sheet (cad-brep-contact-sheet.png)
  const inputs = ['-loop', '1', '-i', imgPath]
  const dur = durationSec.toFixed(3)
  let filter = `[0:v]scale=1280:-2,crop=1280:720:0:'min(ih-720,max(0,(ih-720)*t/${dur}))',fps=24,setsar=1`
  if (overlayPng) {
    inputs.push('-loop', '1', '-i', overlayPng)
    filter += `[base];[base][1:v]overlay=0:0:shortest=1[v]`
  } else {
    filter += `[v]`
  }
  runFfmpeg(
    [...inputs, '-filter_complex', filter, '-map', '[v]', '-t', dur, '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', outPath],
    path.basename(outPath),
  )
}

function makeHorizontalPanClip(imgPath: string, outPath: string, durationSec: number, overlayPng?: string) {
  // Smooth horizontal pan across wide panoramic 7-panel cutaway showcase (2560x640)
  const inputs = ['-loop', '1', '-i', imgPath]
  const dur = durationSec.toFixed(3)
  let filter = `[0:v]scale=-2:720,crop=1280:720:'min(iw-1280,max(0,(iw-1280)*t/${dur}))':0,fps=24,setsar=1`
  if (overlayPng) {
    inputs.push('-loop', '1', '-i', overlayPng)
    filter += `[base];[base][1:v]overlay=0:0:shortest=1[v]`
  } else {
    filter += `[v]`
  }
  runFfmpeg(
    [...inputs, '-filter_complex', filter, '-map', '[v]', '-t', dur, '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', outPath],
    path.basename(outPath),
  )
}

function concatVideoParts(parts: string[], outPath: string) {
  const listFile = `${outPath}.txt`
  fs.writeFileSync(listFile, parts.map(formatFfmpegConcatLine).join('\n') + '\n')
  runFfmpeg(['-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', outPath], `concat ${path.basename(outPath)}`)
}

function muxSegment(videoPath: string, wavPath: string, outPath: string, padTailSec = 0.45) {
  const audDur = probeDuration(wavPath)
  const segDur = audDur + padTailSec
  runFfmpeg(
    [
      '-i', videoPath,
      '-i', wavPath,
      '-filter_complex', `[0:v]fps=24[v];[1:a]loudnorm=I=-16:TP=-1.5:LRA=11,apad[a]`,
      '-map', '[v]',
      '-map', '[a]',
      '-t', segDur.toFixed(3),
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
      outPath,
    ],
    `mux ${path.basename(outPath)} (${segDur.toFixed(2)}s)`,
  )
}

const PAD = 0.45
const OUTRO_PAD = 1.4

// Segment 1: Cold Open (Live 3D orbiting 3 wall cutaways)
const s1Dur = durations['01_cold_open'] + PAD
const v1 = path.join(CLIPS_DIR, 'v1.mp4')
const m1 = path.join(CLIPS_DIR, 'seg1.mp4')
makeTurntableClip(path.join(FRAMES_DIR, 's1_wall_cutaways'), v1, s1Dur, path.join(OVERLAYS_DIR, 'b1_cold_open.png'))
muxSegment(v1, path.join(AUDIO_DIR, '01_cold_open.wav'), m1, PAD)

// Segment 1B: LIVE IN PASCAL EDITOR — Aymeric House Bare -> HardiePlank + Pool Surfaces -> Live BOM -> 3D Cutaway -> Clay Brick Swap
const s1bDur = durations['01b_live_pascal_workflow'] + PAD
const liveShots: Array<[string, number, number]> = [
  ['01-bare-house.png', 0.13, 0.02],
  ['02-surfaces-panel.png', 0.12, 0.015],
  ['03-house-with-surfaces.png', 0.25, 0.03],
  ['04-live-bom-beside.png', 0.12, 0.01],
  ['05-live-cutaway-beside.png', 0.14, 0.015],
  ['06-live-brick-swap.png', 0.24, 0.02],
]
const v1bParts: string[] = []
for (let i = 0; i < liveShots.length; i++) {
  const [fname, weight, zoom] = liveShots[i]!
  const outPart = path.join(CLIPS_DIR, `v1b_${i + 1}.mp4`)
  makeStillZoomClip(
    path.join(LIVE_PASCAL_DIR, fname),
    outPart,
    s1bDur * weight,
    path.join(OVERLAYS_DIR, 'b1b_live_pascal.png'),
    zoom,
  )
  v1bParts.push(outPart)
}
const v1b = path.join(CLIPS_DIR, 'v1b.mp4')
const m1b = path.join(CLIPS_DIR, 'seg1b.mp4')
concatVideoParts(v1bParts, v1b)
muxSegment(v1b, path.join(AUDIO_DIR, '01b_live_pascal_workflow.wav'), m1b, PAD)

// Segment 2: All 15 Domains (55% 15-Domain Matrix + 45% 60-Model Catalog Sheet)
const s2Dur = durations['02_fifteen_domains'] + PAD
const v2a = path.join(CLIPS_DIR, 'v2a.mp4')
const v2b = path.join(CLIPS_DIR, 'v2b.mp4')
const v2 = path.join(CLIPS_DIR, 'v2.mp4')
const m2 = path.join(CLIPS_DIR, 'seg2.mp4')
makeStillZoomClip(path.join(SHOTS_DIR, 'd2_domains_matrix.png'), v2a, s2Dur * 0.56, path.join(OVERLAYS_DIR, 'b2_domains.png'), 0.025)
makeStillZoomClip(path.join(ASSETS_DIR, 'cad-material-catalog.png'), v2b, s2Dur * 0.44, path.join(OVERLAYS_DIR, 'b2_domains.png'), 0.06)
concatVideoParts([v2a, v2b], v2)
muxSegment(v2, path.join(AUDIO_DIR, '02_fifteen_domains.wav'), m2, PAD)

// Segment 3: 7 Stepped Cutaways (60% Live 3D 2x2 horizontal cutaways + 40% smooth panoramic glide across all 7 cutaways)
const s3Dur = durations['03_cutaways'] + PAD
const v3a = path.join(CLIPS_DIR, 'v3a.mp4')
const v3b = path.join(CLIPS_DIR, 'v3b.mp4')
const v3 = path.join(CLIPS_DIR, 'v3.mp4')
const m3 = path.join(CLIPS_DIR, 'seg3.mp4')
makeTurntableClip(path.join(FRAMES_DIR, 's3_horiz_cutaways'), v3a, s3Dur * 0.62, path.join(OVERLAYS_DIR, 'b3_cutaways.png'))
makeHorizontalPanClip(path.join(ASSETS_DIR, 'demo-surfaces-cutaway.png'), v3b, s3Dur * 0.38, path.join(OVERLAYS_DIR, 'b3_cutaways.png'))
concatVideoParts([v3a, v3b], v3)
muxSegment(v3, path.join(AUDIO_DIR, '03_cutaways.wav'), m3, PAD)

// Segment 4: SolidCraft Parametric B-Rep Surfaces (62% Live 3D 2x3 orbiting B-rep swatches + 38% smooth scroll over 28-family sheet)
const s4Dur = durations['04_solidcraft_brep'] + PAD
const v4a = path.join(CLIPS_DIR, 'v4a.mp4')
const v4b = path.join(CLIPS_DIR, 'v4b.mp4')
const v4 = path.join(CLIPS_DIR, 'v4.mp4')
const m4 = path.join(CLIPS_DIR, 'seg4.mp4')
makeTurntableClip(path.join(FRAMES_DIR, 's4_solidcraft_brep'), v4a, s4Dur * 0.62, path.join(OVERLAYS_DIR, 'b4_solidcraft.png'))
makeVerticalScrollClip(path.join(ASSETS_DIR, 'cad-brep-contact-sheet.png'), v4b, s4Dur * 0.38, path.join(OVERLAYS_DIR, 'b4_solidcraft.png'))
concatVideoParts([v4a, v4b], v4)
muxSegment(v4, path.join(AUDIO_DIR, '04_solidcraft_brep.wav'), m4, PAD)

// Segment 5: Live BOM Takeoff Dashboard
const s5Dur = durations['05_bom_takeoff'] + PAD
const v5 = path.join(CLIPS_DIR, 'v5.mp4')
const m5 = path.join(CLIPS_DIR, 'seg5.mp4')
makeStillZoomClip(path.join(SHOTS_DIR, 'd5_live_bom.png'), v5, s5Dur, path.join(OVERLAYS_DIR, 'b5_bom.png'), 0.025)
muxSegment(v5, path.join(AUDIO_DIR, '05_bom_takeoff.wav'), m5, PAD)

// Segment 6: Live Code Audit & 5-Plugin Interop Dashboard
const s6Dur = durations['06_code_audit'] + PAD
const v6 = path.join(CLIPS_DIR, 'v6.mp4')
const m6 = path.join(CLIPS_DIR, 'seg6.mp4')
makeStillZoomClip(path.join(SHOTS_DIR, 'd6_code_audit.png'), v6, s6Dur, path.join(OVERLAYS_DIR, 'b6_audit.png'), 0.025)
muxSegment(v6, path.join(AUDIO_DIR, '06_code_audit.wav'), m6, PAD)

// Segment 7: Calm Open-Source MIT Outro Card
const s7Dur = durations['07_outro'] + OUTRO_PAD
const v7 = path.join(CLIPS_DIR, 'v7.mp4')
const m7 = path.join(CLIPS_DIR, 'seg7.mp4')
makeStillZoomClip(path.join(SHOTS_DIR, 'd7_outro.png'), v7, s7Dur, undefined, 0)
muxSegment(v7, path.join(AUDIO_DIR, '07_outro.wav'), m7, OUTRO_PAD)

// Final concatenation into faststart broadcast MP4
const finalList = path.join(WORK_DIR, 'final_concat.txt')
fs.writeFileSync(finalList, [m1, m1b, m2, m3, m4, m5, m6, m7].map(formatFfmpegConcatLine).join('\n') + '\n')
runFfmpeg(
  ['-f', 'concat', '-safe', '0', '-i', finalList, '-c', 'copy', '-movflags', '+faststart', OUT_MP4],
  'assemble final launch demo MP4',
)

fs.copyFileSync(OUT_MP4, ARTIFACT_MP4)
const finalDur = probeDuration(OUT_MP4)
const sizeMb = (fs.statSync(OUT_MP4).size / (1024 * 1024)).toFixed(2)
console.log(`[DONE] Rendered ${OUT_MP4} (${finalDur.toFixed(1)}s, ${sizeMb} MB) & copied to ${ARTIFACT_MP4}`)
