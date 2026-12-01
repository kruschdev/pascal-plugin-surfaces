/**
 * Renders a high-resolution 7-panel showcase (`assets/demo-surfaces-cutaway.png`)
 * of all 7 stepped multi-layer architectural surface & insulation cutaways via Three.js GLTFLoader.
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = fileURLToPath(new URL('..', import.meta.url))
const cadDir = path.join(rootDir, 'assets', 'cad')
const outImg = path.join(rootDir, 'assets', 'demo-surfaces-cutaway.png')

const required = [
  'cutaway-exterior-wall.glb',
  'cutaway-stone-veneer-wall.glb',
  'cutaway-wet-shower-wall.glb',
  'cutaway-floor-tile-stack.glb',
  'cutaway-roof-attic-stack.glb',
  'cutaway-act-ceiling-plenum.glb',
  'cutaway-exterior-deck-stack.glb',
]
for (const file of required) {
  if (!fs.existsSync(path.join(cadDir, file))) {
    throw new Error(`Missing assets/cad/${file}; run bun run export:cad first.`)
  }
}

const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 20px;
    background: #0b1220;
    color: #e2e8f0;
    font-family: system-ui, -apple-system, sans-serif;
    overflow: hidden;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    margin-bottom: 14px;
    padding-bottom: 10px;
    border-bottom: 1px solid rgba(148,163,184,0.22);
  }
  h1 { margin: 0; font-size: 19px; }
  .sub { font-size: 12px; color: #94a3b8; }
  .grid {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 10px;
  }
  .panel {
    background: #111c32;
    border: 1px solid rgba(148,163,184,0.25);
    border-radius: 12px;
    overflow: hidden;
  }
  img { width: 100%; height: 420px; object-fit: cover; display: block; background: #0b1220; }
  .cap { padding: 10px 10px; }
  .cap strong { display: block; font-size: 12px; color: #f8fafc; margin-bottom: 3px; }
  .cap span { font-size: 10px; color: #94a3b8; line-height: 1.35; display: block; }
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
  <header>
    <h1>@kruschdev/pascal-plugin-surfaces: 7 Interactive Stepped Multi-Layer Assembly Cutaways</h1>
    <div class="sub">Interactive WebGL cutaway viewer across all 15 architectural surface &amp; envelope domains (Drywall, Paint, Insulation, WRB, Siding, Stone Veneer, TCNA Shower, Floor, Attic/Roof, ACT Ceiling Plenum &amp; Composite Deck)</div>
  </header>
  <div id="grid" class="grid"></div>
  <script type="module">
    import * as THREE from 'three';
    import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
    import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

    const shots = [
      {
        url: '/cad/cutaway-exterior-wall.glb',
        title: '1. 6-Layer Exterior Wall',
        sub: 'Interior paint & GA-214 drywall -> 2x6 cavity R-21 batt -> OSB sheathing -> Tyvek WRB -> HardiePlank lap siding',
        camDir: [0.52, 0.28, 1.0],
        distMul: 2.05,
      },
      {
        url: '/cad/cutaway-stone-veneer-wall.glb',
        title: '2. 8-Layer Stone Veneer Wall',
        sub: 'Drywall -> R-21 framing -> OSB -> 2-layer Grade D WRB -> 2.5 lb metal lath -> scratch coat -> MSV + weep screed',
        camDir: [0.55, 0.28, 1.0],
        distMul: 2.05,
      },
      {
        url: '/cad/cutaway-wet-shower-wall.glb',
        title: '3. 6-Layer TCNA Wet Shower',
        sub: 'Studs -> Rockwool acoustic -> cement backer board -> liquid waterproofing membrane -> thinset -> porcelain tile',
        camDir: [0.52, 0.28, 1.0],
        distMul: 2.05,
      },
      {
        url: '/cad/cutaway-floor-tile-stack.glb',
        title: '4. 4-Layer Floor / Tile Stack',
        sub: '23/32" T&G subfloor -> cement backer board -> polymer-modified thinset bed -> finish flooring / porcelain tile',
        camDir: [0.68, 0.65, 0.92],
        distMul: 2.1,
      },
      {
        url: '/cad/cutaway-roof-attic-stack.glb',
        title: '5. 5-Layer Attic & Roof Stack',
        sub: '5/8" ceiling drywall -> R-49 blown-in cellulose + baffles -> 5/8" roof OSB -> synthetic underlayment -> shingles',
        camDir: [0.62, 0.42, 0.96],
        distMul: 2.1,
      },
      {
        url: '/cad/cutaway-act-ceiling-plenum.glb',
        title: '6. 4-Layer ACT Ceiling Plenum',
        sub: 'Structural deck -> 12-ga hanger wire plenum -> 15/16" ASTM C635 T-bar grid -> 2x2 mineral-fiber acoustic tile',
        camDir: [0.66, 0.56, 0.92],
        distMul: 2.1,
      },
      {
        url: '/cad/cutaway-exterior-deck-stack.glb',
        title: '7. 4-Layer Exterior Deck Stack',
        sub: 'PT 2x10 deck joists -> butyl waterproof joist tape -> stainless hidden clips -> capped composite decking',
        camDir: [0.66, 0.56, 0.92],
        distMul: 2.1,
      },
    ];

    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(400, 480);
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    const loader = new GLTFLoader();
    const grid = document.getElementById('grid');

    for (const s of shots) {
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x0b1220);
      scene.environment = envTex;
      scene.add(new THREE.HemisphereLight(0xf8fafc, 0x1e293b, 1.35));
      const key = new THREE.DirectionalLight(0xffffff, 1.55);
      key.position.set(2.8, 4.2, 3.6);
      scene.add(key);
      const fill = new THREE.DirectionalLight(0x93c5fd, 0.85);
      fill.position.set(-3.0, 1.4, -2.0);
      scene.add(fill);

      const gltf = await loader.loadAsync(s.url);
      scene.add(gltf.scene);
      gltf.scene.updateMatrixWorld(true);

      const box = new THREE.Box3().setFromObject(gltf.scene);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const maxDim = Math.max(size.x, size.y, size.z, 0.1);
      const camera = new THREE.PerspectiveCamera(36, 400 / 480, 0.01, 50);
      const dir = new THREE.Vector3(...s.camDir).normalize();
      camera.position.copy(center).addScaledVector(dir, maxDim * s.distMul);
      camera.lookAt(center);

      renderer.clear();
      renderer.render(scene, camera);
      renderer.getContext().finish();
      const dataUrl = renderer.domElement.toDataURL('image/png');

      const panel = document.createElement('div');
      panel.className = 'panel';
      panel.innerHTML =
        '<img src="' + dataUrl + '" />' +
        '<div class="cap"><strong>' + s.title + '</strong><span>' + s.sub + '</span></div>';
      grid.appendChild(panel);
    }

` +
  '    document.title = `READY:${shots.length}`;\n' +
  `    await fetch('/done');
  </script>
</body>
</html>`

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

let resolveDone: () => void = () => {}
let doneReceived = false
let donePromise = new Promise<void>((r) => {
  resolveDone = r
})

const threeDir = path.join(rootDir, 'node_modules', 'three')

const server = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(req) {
    const url = new URL(req.url)
    if (url.pathname === '/') {
      return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
    }
    if (url.pathname.startsWith('/three/')) {
      const full = resolveSafeStaticFile(threeDir, url.pathname.slice('/three/'.length))
      if (full) {
        return new Response(Bun.file(full), {
          headers: { 'content-type': 'application/javascript; charset=utf-8' },
        })
      }
    }
    if (url.pathname.startsWith('/cad/')) {
      const full = resolveSafeStaticFile(cadDir, url.pathname.slice('/cad/'.length))
      if (full) {
        return new Response(Bun.file(full), {
          headers: { 'content-type': 'model/gltf-binary' },
        })
      }
    }
    if (url.pathname === '/done') {
      doneReceived = true
      resolveDone()
      return new Response('ok')
    }
    return new Response('Not found', { status: 404 })
  },
})

const chromeBin = process.env.CHROME_BIN || '/usr/bin/google-chrome'
const angleBackend = process.env.CHROME_ANGLE || 'gl-egl'

let abortedBySignal = false

async function runChrome(angle: string): Promise<{ code: number; stderr: string }> {
  if (fs.existsSync(outImg)) {
    fs.unlinkSync(outImg)
  }
  const proc = Bun.spawn(
    [
      chromeBin,
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu-sandbox',
      '--use-gl=angle',
      `--use-angle=${angle}`,
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--virtual-time-budget=35000',
      '--window-size=2560,640',
      `--screenshot=${outImg}`,
      `http://127.0.0.1:${server.port}/`,
    ],
    { stdout: 'ignore', stderr: 'pipe' },
  )
  const killProc = () => {
    try {
      proc.kill('SIGKILL')
    } catch {}
  }
  const onSignal = () => {
    abortedBySignal = true
    killProc()
  }
  process.on('SIGINT', onSignal)
  process.on('SIGTERM', onSignal)
  const timer = setTimeout(killProc, 60_000)
  try {
    const [code, stderr] = await Promise.all([proc.exited, new Response(proc.stderr).text()])
    return { code, stderr }
  } finally {
    clearTimeout(timer)
    process.off('SIGINT', onSignal)
    process.off('SIGTERM', onSignal)
    killProc()
  }
}

try {
  let res = await runChrome(angleBackend)
  if (abortedBySignal) process.exit(130)
  if ((res.code !== 0 || !doneReceived) && angleBackend !== 'swiftshader') {
    console.warn(`ANGLE=${angleBackend} incomplete; retrying with swiftshader...`)
    doneReceived = false
    donePromise = new Promise<void>((r) => {
      resolveDone = r
    })
    res = await runChrome('swiftshader')
  }
  if (!doneReceived) {
    throw new Error('Timed out waiting for /done from headless cutaway renderer')
  }
  if (res.code !== 0 || !fs.existsSync(outImg)) {
    console.error('Chrome cutaway render failed:', res.stderr)
    process.exit(1)
  }
  await donePromise
  console.log(`Rendered 7-panel stepped cutaway showcase (${Math.round(fs.statSync(outImg).size / 1024)} KB) at ${outImg}`)
} finally {
  server.stop(true)
}
