/**
 * Fresh per-build PBR material factory for clean-room MIT 3D surface CAD builders.
 * Editor-free and React-free: zero React, `@pascal-app/editor`, `@pascal-app/viewer`, or `next` imports.
 *
 * IMPORTANT: Always call `createSurfacesMaterialPool()` fresh per build call.
 * NEVER cache global singleton materials so Pascal `<GeometrySystem>` disposal never breaks sibling meshes.
 */

import {
  Color,
  DataTexture,
  DoubleSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  RGBAFormat,
  RepeatWrapping,
  SRGBColorSpace,
  UnsignedByteType,
} from 'three'
import {
  type CeilingSystemKind,
  type DeckingKind,
  type DrywallBoardKind,
  type FlooringKind,
  type InsulationKind,
  PAINT_FINISH_ROUGHNESS,
  type PaintFinish,
  type PlasterKind,
  type RoofingKind,
  type SheathingKind,
  type SidingKind,
  type SiteGradeSurfaceKind,
  type StoneSlabKind,
  type StoneVeneerKind,
  type TileMaterialKind,
  type WallPanelingKind,
} from '../surfaces/tables'

export type SurfaceTexturePattern =
  | 'lap-siding'
  | 'board-batten'
  | 'vertical-slat'
  | 'shiplap'
  | 'stone-ledger'
  | 'brick-bond'
  | 'cmu-block'
  | 'wood-plank'
  | 'deck-plank'
  | 'tile-grid'
  | 'marble-vein'
  | 'plaster-mottle'
  | 'act-grid'
  | 'standing-seam'
  | 'shingle-course'
  | 'clay-barrel'
  | 'stucco-grain'
  | 'concrete-formwork'
  | 'concrete-paving'

export type SurfacesMaterialPool = {
  readonly make: (params: {
    color: string | number
    roughness?: number
    metalness?: number
    opacity?: number
    doubleSided?: boolean
    pattern?: SurfaceTexturePattern
    bumpScale?: number
  }) => MeshStandardMaterial
  readonly drywallFor: (kind: DrywallBoardKind) => MeshStandardMaterial
  readonly paintFor: (colorHex: string, finish: PaintFinish) => MeshStandardMaterial
  readonly insulationFor: (kind: InsulationKind) => MeshStandardMaterial
  readonly sheathingFor: (kind: SheathingKind) => MeshStandardMaterial
  readonly wrb: () => MeshStandardMaterial
  readonly sidingFor: (kind: SidingKind, colorHex?: string) => MeshStandardMaterial
  readonly stoneVeneerFor: (kind: StoneVeneerKind, colorHex?: string) => MeshStandardMaterial
  readonly stoneSlabFor: (kind: StoneSlabKind, colorHex?: string) => MeshStandardMaterial
  readonly flooringFor: (kind: FlooringKind, colorHex?: string) => MeshStandardMaterial
  readonly tileFor: (kind: TileMaterialKind, colorHex?: string) => MeshStandardMaterial
  readonly roofingFor: (kind: RoofingKind, colorHex?: string) => MeshStandardMaterial
  readonly panelingFor: (kind: WallPanelingKind, colorHex?: string) => MeshStandardMaterial
  readonly plasterFor: (kind: PlasterKind, colorHex?: string) => MeshStandardMaterial
  readonly ceilingFor: (kind: CeilingSystemKind, colorHex?: string) => MeshStandardMaterial
  readonly deckingFor: (kind: DeckingKind, colorHex?: string) => MeshStandardMaterial
  readonly siteGradeFor: (kind: SiteGradeSurfaceKind, colorHex?: string) => MeshStandardMaterial
  readonly earthCutSkirt: () => MeshStandardMaterial
  readonly metalFlashing: () => MeshStandardMaterial
  readonly framingStud: () => MeshStandardMaterial
  readonly dispose: () => void
}

function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123
  return n - Math.floor(n)
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)))
}

/**
 * Generates paired 1:1 world-meter (`1 UV unit = 1m`) procedural albedo + bump `DataTexture`s.
 * Pure Three.js `Uint8Array` (zero DOM/Canvas dependency); auto-disposed by `pool.dispose()`.
 */
function buildProceduralMaps(
  pattern: SurfaceTexturePattern,
  baseColor: string | number,
): { map: DataTexture; bumpMap: DataTexture } {
  const size = 128
  const albedo = new Uint8Array(size * size * 4)
  const bump = new Uint8Array(size * size * 4)
  const c = new Color(baseColor)
  // Three.js Color stores linear-sRGB internally; convert to sRGB before writing into an SRGBColorSpace DataTexture
  const srgb = { r: 0, g: 0, b: 0 }
  c.getRGB(srgb, SRGBColorSpace)
  const br = srgb.r * 255
  const bg = srgb.g * 255
  const bb = srgb.b * 255

  for (let y = 0; y < size; y++) {
    const v = y / size
    for (let x = 0; x < size; x++) {
      const u = x / size
      let shade = 1.0
      let height = 0.72
      let mixR = 0
      let mixG = 0
      let mixB = 0
      let mixAmt = 0

      switch (pattern) {
        case 'lap-siding': {
          // 6 horizontal beveled clapboard courses per meter (~6.5" reveal)
          const course = (v * 6) % 1
          const row = Math.floor(v * 6)
          if (course < 0.08) {
            shade = 0.56
            height = 0.12
          } else {
            const bevel = 0.90 + course * 0.14
            const grain = (hash2d(Math.floor(u * 40), row * 13 + Math.floor(course * 6)) - 0.5) * 0.06
            shade = bevel + grain
            height = 0.35 + course * 0.60
          }
          break
        }
        case 'board-batten': {
          // 3 vertical board-and-batten ribs per meter (~13" OC)
          const col = (u * 3) % 1
          if (col < 0.14) {
            shade = 1.06
            height = 0.96
          } else if (col < 0.19 || col > 0.96) {
            shade = 0.64
            height = 0.20
          } else {
            const grain = (hash2d(Math.floor(u * 64), Math.floor(v * 16)) - 0.5) * 0.05
            shade = 0.95 + grain
            height = 0.52
          }
          break
        }
        case 'vertical-slat': {
          // Acoustic oak wood slats over dark charcoal PET felt backing (10 slats/m)
          const col = (u * 10) % 1
          const slatIdx = Math.floor(u * 10)
          if (col < 0.34) {
            // Recessed black PET acoustic felt channel
            mixR = 26
            mixG = 30
            mixB = 38
            mixAmt = 0.92
            height = 0.08
          } else {
            const tone = 0.90 + hash2d(slatIdx, 7) * 0.18
            const grain = (hash2d(slatIdx * 5 + Math.floor(col * 8), Math.floor(v * 20)) - 0.5) * 0.07
            shade = tone + grain
            height = 0.95
          }
          break
        }
        case 'shiplap': {
          // Horizontal nickel-gap shiplap boards (6 courses/tile, repeated at 6.5/6 = 1.083/m)
          const course = (v * 6) % 1
          const row = Math.floor(v * 6)
          if (course < 0.07) {
            shade = 0.45
            height = 0.08
          } else {
            const tone = 0.96 + (hash2d(row, 3) - 0.5) * 0.08
            shade = tone
            height = 0.88
          }
          break
        }
        case 'stone-ledger': {
          // Stacked dry-stack ashlar stone courses (8 rows x 3 cols/tile, repeated at 3.2/3 horizontally)
          const row = Math.floor(v * 8)
          const rv = (v * 8) % 1
          const offset = (row % 2) * 0.43 + hash2d(row, 11) * 0.25
          const colRaw = u * 3 + offset
          const colPos = colRaw % 1
          const colIdx = ((Math.floor(colRaw) % 3) + 3) % 3
          if (rv < 0.09 || colPos < 0.04) {
            shade = 0.42
            height = 0.10
          } else {
            const stoneTone = 0.78 + hash2d(colIdx, row) * 0.36
            const rough = (hash2d(Math.floor(u * 48) % 48, Math.floor(v * 48) % 48) - 0.5) * 0.12
            shade = stoneTone + rough
            height = 0.55 + hash2d(colIdx + 3, row + 7) * 0.42
          }
          break
        }
        case 'brick-bond': {
          // Running-bond modular clay brick (14 courses/m, 4 bricks/tile repeated at 4.5/4)
          const row = Math.floor(v * 14)
          const rv = (v * 14) % 1
          const uShift = (row % 2) * 0.5
          const colRaw = u * 4 + uShift
          const colPos = colRaw % 1
          const colIdx = ((Math.floor(colRaw) % 4) + 4) % 4
          if (rv < 0.14 || colPos < 0.06) {
            // Light gray Type S mortar joint
            mixR = 196
            mixG = 193
            mixB = 186
            mixAmt = 0.85
            height = 0.12
          } else {
            const brickVar = 0.82 + hash2d(colIdx, row) * 0.30
            shade = brickVar + (hash2d(x >> 1, y >> 1) - 0.5) * 0.08
            height = 0.86
          }
          break
        }
        case 'cmu-block': {
          // Split-face 8x16 CMU running bond (5 courses/m, 2 blocks/tile repeated at 2.5/2)
          const row = Math.floor(v * 5)
          const rv = (v * 5) % 1
          const colRaw = u * 2 + (row % 2) * 0.5
          const colPos = colRaw % 1
          const colIdx = ((Math.floor(colRaw) % 2) + 2) % 2
          if (rv < 0.07 || colPos < 0.04) {
            shade = 0.55
            height = 0.15
          } else {
            const rock = (hash2d(x >> 1, y >> 1) - 0.5) * 0.18
            shade = 0.88 + hash2d(colIdx, row) * 0.14 + rock
            height = 0.65 + rock * 1.4
          }
          break
        }
        case 'wood-plank': {
          // Staggered interior hardwood / LVP planks (7 rows/m, 1 plank/tile repeated at 1.4/m)
          const row = Math.floor(v * 7)
          const rv = (v * 7) % 1
          const uShift = hash2d(row, 17)
          const plankRaw = u + uShift
          const plankPos = plankRaw % 1
          const plankIdx = 0
          if (rv < 0.045 || plankPos < 0.015) {
            shade = 0.58
            height = 0.25
          } else {
            const tone = 0.88 + hash2d(plankIdx, row) * 0.24
            const grain = Math.sin(v * Math.PI * 2 * 14 + hash2d(plankIdx, row) * 12) * 0.045
            shade = tone + grain
            height = 0.82
          }
          break
        }
        case 'deck-plank': {
          // Exterior grooved deck boards with crisp dark drainage gaps (6 boards/tile repeated at 6.5/6)
          const row = Math.floor(v * 6)
          const rv = (v * 6) % 1
          if (rv < 0.11) {
            mixR = 20
            mixG = 22
            mixB = 28
            mixAmt = 0.90
            height = 0.05
          } else {
            const tone = 0.90 + hash2d(row, 29) * 0.18
            const grain = Math.sin(v * Math.PI * 2 * 18 + u * Math.PI * 2 * 2) * 0.035
            shade = tone + grain
            height = 0.90
          }
          break
        }
        case 'tile-grid': {
          // Staggered rectified tile grid with crisp recessed grout lines (3x2/m)
          const row = Math.floor(v * 3)
          const rv = (v * 3) % 1
          const colRaw = u * 2 + (row % 2) * 0.5
          const colPos = colRaw % 1
          const colIdx = ((Math.floor(colRaw) % 2) + 2) % 2
          if (rv < 0.04 || colPos < 0.028) {
            mixR = 148
            mixG = 152
            mixB = 158
            mixAmt = 0.72
            height = 0.14
          } else {
            const tileTone = 0.94 + hash2d(colIdx, row) * 0.10
            const speckle = (hash2d(x >> 2, y >> 2) - 0.5) * 0.04
            shade = tileTone + speckle
            height = 0.92
          }
          break
        }
        case 'marble-vein': {
          const tau = Math.PI * 2
          const wave = Math.sin(u * tau * 2 + v * tau * 1 + Math.sin(u * tau * 4 - v * tau * 2) * 0.8)
          const vein = Math.pow(Math.max(0, 1 - Math.abs(wave) * 4.5), 2)
          shade = 1.0 - vein * 0.22
          height = 0.92 - vein * 0.06
          break
        }
        case 'plaster-mottle': {
          const tau = Math.PI * 2
          const m1 = Math.sin(u * tau * 2 + Math.cos(v * tau * 2)) * 0.05
          const m2 = (hash2d(x >> 3, y >> 3) - 0.5) * 0.07
          shade = 0.97 + m1 + m2
          height = 0.75 + m1 * 2
          break
        }
        case 'act-grid': {
          // 2x2 suspended ACT drop ceiling T-bar grid (1 tile/unit repeated at 1.64x1.64/m)
          if (u < 0.055 || v < 0.055) {
            mixR = 203
            mixG = 213
            mixB = 225
            mixAmt = 0.85
            height = 0.95
          } else {
            const pinhole = hash2d(x, y) > 0.92 ? -0.10 : 0
            shade = 0.98 + pinhole
            height = 0.74 + pinhole * 2
          }
          break
        }
        case 'standing-seam': {
          // 24-ga standing seam metal ribs (2 pans/tile repeated at 2.5/2 = 1.25 horizontally -> 16" pan)
          const col = (u * 2) % 1
          if (col < 0.07) {
            shade = 1.18
            height = 0.98
          } else if (col < 0.11 || col > 0.97) {
            shade = 0.52
            height = 0.18
          } else {
            shade = 0.96
            height = 0.48
          }
          break
        }
        case 'shingle-course': {
          // Architectural laminated shingle courses (7 courses/m)
          const row = Math.floor(v * 7)
          const rv = (v * 7) % 1
          const tabRaw = u * 3 + (row % 2) * 0.37
          const tabIdx = ((Math.floor(tabRaw) % 3) + 3) % 3
          if (rv < 0.10) {
            shade = 0.48
            height = 0.12
          } else {
            const varTone = 0.80 + hash2d(tabIdx, row) * 0.32
            const grit = (hash2d(x, y) - 0.5) * 0.12
            shade = varTone + grit
            height = 0.45 + rv * 0.45
          }
          break
        }
        case 'clay-barrel': {
          // Spanish clay barrel tile sinusoidal ribs + horizontal lap (3 courses/tile repeated at 3.2/3)
          const rib = Math.sin(u * Math.PI * 10)
          const course = (v * 3) % 1
          const lapShade = course < 0.09 ? 0.55 : 0.86 + rib * 0.22
          shade = lapShade
          height = course < 0.09 ? 0.15 : 0.5 + rib * 0.45
          break
        }
        case 'stucco-grain': {
          const grit = (hash2d(x, y) - 0.5) * 0.12
          shade = 0.96 + grit
          height = 0.65 + grit * 2.5
          break
        }
        case 'concrete-formwork': {
          // Architectural smooth board-formed poured concrete panels (4ft x 4ft formwork grid w/ tie cones & reveals)
          const tau = Math.PI * 2
          const inSeam = u < 0.028 || v < 0.028 || u > 0.985 || v > 0.985
          const nearSeam = u < 0.045 || v < 0.045
          // 2x2 architectural snap-tie cone holes per formwork panel
          let minTieDist = 1.0
          for (const tx of [0.25, 0.75]) {
            for (const ty of [0.25, 0.75]) {
              const d = Math.hypot(u - tx, v - ty)
              if (d < minTieDist) minTieDist = d
            }
          }
          if (inSeam) {
            // Deep recessed shadow formwork reveal groove
            shade = 0.54
            height = 0.08
          } else if (minTieDist < 0.026) {
            // Recessed circular cone tie-hole
            shade = 0.58 + (minTieDist / 0.026) * 0.20
            height = 0.14
          } else if (minTieDist < 0.036) {
            // Crisp cone rim highlight
            shade = 1.04
            height = 0.88
          } else {
            // Subtle architectural poured concrete lift mottle + faint mineral variation
            const lift = Math.sin(v * tau * 3) * 0.032 + Math.cos(u * tau * 2 + v * tau) * 0.028
            const cloud = (hash2d(x >> 3, y >> 3) - 0.5) * 0.065
            const fine = (hash2d(x, y) - 0.5) * 0.045
            shade = (nearSeam ? 1.03 : 0.96) + lift + cloud + fine
            height = 0.78 + cloud * 1.4 + fine * 1.2
          }
          break
        }
        case 'concrete-paving': {
          // Topcast acid-etch architectural concrete paving w/ crisp saw-cut control joints (~6ft panel grid)
          const inJoint = u < 0.022 || v < 0.022
          if (inJoint) {
            shade = 0.58
            height = 0.12
          } else {
            const sand = (hash2d(x, y) - 0.5) * 0.085
            const cloud = (hash2d(x >> 3, y >> 3) - 0.5) * 0.045
            shade = 0.96 + sand + cloud
            height = 0.76 + sand * 1.8
          }
          break
        }
      }

      const r = br * shade * (1 - mixAmt) + mixR * mixAmt
      const g = bg * shade * (1 - mixAmt) + mixG * mixAmt
      const b = bb * shade * (1 - mixAmt) + mixB * mixAmt
      const idx = (y * size + x) * 4
      albedo[idx] = clampByte(r)
      albedo[idx + 1] = clampByte(g)
      albedo[idx + 2] = clampByte(b)
      albedo[idx + 3] = 255

      const hByte = clampByte(height * 255)
      bump[idx] = hByte
      bump[idx + 1] = hByte
      bump[idx + 2] = hByte
      bump[idx + 3] = 255
    }
  }

  const [repU, repV]: [number, number] =
    pattern === 'shiplap' || pattern === 'deck-plank'
      ? [1, 6.5 / 6]
      : pattern === 'stone-ledger'
        ? [3.2 / 3, 1]
        : pattern === 'brick-bond'
          ? [4.5 / 4, 1]
          : pattern === 'cmu-block' || pattern === 'standing-seam'
            ? [2.5 / 2, 1]
            : pattern === 'wood-plank'
              ? [1.4, 1]
              : pattern === 'act-grid'
                ? [1.64, 1.64]
                : pattern === 'clay-barrel'
                  ? [1, 3.2 / 3]
                  : pattern === 'concrete-formwork'
                    ? [0.82, 0.82]
                    : pattern === 'concrete-paving'
                      ? [0.55, 0.55]
                      : [1, 1]

  const map = new DataTexture(albedo, size, size, RGBAFormat, UnsignedByteType)
  map.wrapS = RepeatWrapping
  map.wrapT = RepeatWrapping
  map.repeat.set(repU, repV)
  map.colorSpace = SRGBColorSpace
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true

  const bumpMap = new DataTexture(bump, size, size, RGBAFormat, UnsignedByteType)
  bumpMap.wrapS = RepeatWrapping
  bumpMap.wrapT = RepeatWrapping
  bumpMap.repeat.set(repU, repV)
  bumpMap.magFilter = LinearFilter
  bumpMap.minFilter = LinearMipmapLinearFilter
  bumpMap.generateMipmaps = true
  bumpMap.needsUpdate = true

  return { map, bumpMap }
}

export function createSurfacesMaterialPool(): SurfacesMaterialPool {
  const created: MeshStandardMaterial[] = []
  const createdTextures: DataTexture[] = []
  // Attach DataTextures in browser WebGL runtime; keep headless Node/Bun GLTFExporter lightweight & canvas-free
  const useProceduralMaps = typeof document !== 'undefined'

  const make: SurfacesMaterialPool['make'] = ({
    color,
    roughness = 0.7,
    metalness = 0.0,
    opacity = 1.0,
    doubleSided = false,
    pattern,
    bumpScale = 0.018,
  }) => {
    const cleanColor = typeof color === 'string' ? (color.trim() || '#f1efe8') : color
    let map: DataTexture | undefined
    let bumpMap: DataTexture | undefined
    if (useProceduralMaps && pattern) {
      const pair = buildProceduralMaps(pattern, cleanColor)
      map = pair.map
      bumpMap = pair.bumpMap
      createdTextures.push(map, bumpMap)
    }
    const mat = new MeshStandardMaterial({
      color: map ? 0xffffff : cleanColor,
      roughness,
      metalness,
      opacity,
      transparent: opacity < 1.0,
      depthWrite: opacity >= 1.0,
      ...(map ? { map, bumpMap, bumpScale } : {}),
      ...(doubleSided ? { side: DoubleSide } : {}),
    })
    if (map || bumpMap) {
      // Auto-free procedural DataTextures whenever Pascal's disposeObject3DResources calls material.dispose()
      mat.addEventListener('dispose', () => {
        map?.dispose()
        bumpMap?.dispose()
      })
    }
    created.push(mat)
    return mat
  }

  return {
    make,
    drywallFor(kind) {
      switch (kind) {
        case 'mold-resistant-1/2':
          return make({ color: '#8ab89d', roughness: 0.86 })
        case 'fire-rated-type-x-5/8':
          return make({ color: '#dfd8cc', roughness: 0.88 })
        case 'soundproof-5/8':
          return make({ color: '#cdd5df', roughness: 0.85 })
        case 'abuse-resistant-1/2':
          return make({ color: '#d8dee6', roughness: 0.84 })
        default:
          return make({ color: '#eceae4', roughness: 0.88 })
      }
    },
    paintFor(colorHex, finish) {
      const roughness = PAINT_FINISH_ROUGHNESS[finish] ?? 0.75
      const metalness = finish === 'high-gloss' ? 0.08 : finish === 'semi-gloss' ? 0.04 : 0.0
      return make({ color: colorHex?.trim() || '#f1efe8', roughness, metalness })
    },
    insulationFor(kind) {
      if (kind.startsWith('rockwool')) return make({ color: '#8d8663', roughness: 0.97 })
      if (kind.startsWith('blown-cellulose')) return make({ color: '#b5afa2', roughness: 0.98 })
      if (kind.startsWith('spray-foam')) return make({ color: '#e6c580', roughness: 0.84 })
      if (kind === 'rigid-foam-xps-r10') return make({ color: '#38bdf8', roughness: 0.60 })
      if (kind === 'rigid-foam-polyiso-r13') return make({ color: '#cbd5e1', roughness: 0.35, metalness: 0.50 })
      return make({ color: '#f5a3b7', roughness: 0.96 })
    },
    sheathingFor(kind) {
      if (kind.startsWith('zip-system')) return make({ color: '#4b7b4e', roughness: 0.70 })
      if (kind === 'densglass-exterior') return make({ color: '#d9b543', roughness: 0.84 })
      if (kind.startsWith('cdx-')) return make({ color: '#d4b27c', roughness: 0.78 })
      return make({ color: '#c8a265', roughness: 0.86 })
    },
    wrb() {
      return make({ color: '#f1f5f9', roughness: 0.65 })
    },
    sidingFor(kind, colorHex) {
      let spec: {
        color: string
        roughness: number
        metalness?: number
        pattern: SurfaceTexturePattern
        bumpScale: number
      }
      switch (kind) {
        case 'vinyl-lap':
          spec = { color: '#cbd5e1', roughness: 0.55, pattern: 'lap-siding', bumpScale: 0.018 }
          break
        case 'cedar-wood-lap':
          spec = { color: '#a36437', roughness: 0.76, pattern: 'lap-siding', bumpScale: 0.024 }
          break
        case 'board-and-batten':
          spec = { color: '#e5e7eb', roughness: 0.68, pattern: 'board-batten', bumpScale: 0.026 }
          break
        case 'engineered-wood-smartside':
          spec = { color: '#8d7b68', roughness: 0.72, pattern: 'lap-siding', bumpScale: 0.022 }
          break
        case 'stucco-3coat':
          spec = { color: '#e6decb', roughness: 0.88, pattern: 'stucco-grain', bumpScale: 0.015 }
          break
        case 'metal-standing-seam-wall':
          spec = { color: '#334155', roughness: 0.36, metalness: 0.72, pattern: 'standing-seam', bumpScale: 0.024 }
          break
        case 'brick-veneer':
          spec = { color: '#a84432', roughness: 0.80, pattern: 'brick-bond', bumpScale: 0.028 }
          break
        case 'architectural-concrete':
          spec = { color: '#a8a6a1', roughness: 0.84, metalness: 0.02, pattern: 'concrete-formwork', bumpScale: 0.030 }
          break
        default:
          spec = { color: '#6c7c8c', roughness: 0.70, pattern: 'lap-siding', bumpScale: 0.022 }
          break
      }
      return make({
        ...spec,
        color: colorHex?.trim() || spec.color,
      })
    },
    stoneVeneerFor(kind, colorHex) {
      const override = colorHex?.trim()
      switch (kind) {
        case 'clay-brick-veneer':
        case 'thin-brick-veneer':
          return make({ color: override || '#923d2d', roughness: 0.82, pattern: 'brick-bond', bumpScale: 0.028 })
        case 'cmu-split-face':
          return make({ color: override || '#9ca3af', roughness: 0.88, pattern: 'cmu-block', bumpScale: 0.032 })
        case 'natural-thin-stone-veneer':
        case 'full-bed-natural-stone':
          return make({ color: override || '#78716c', roughness: 0.78, pattern: 'stone-ledger', bumpScale: 0.034 })
        default:
          return make({ color: override || '#8c8378', roughness: 0.82, pattern: 'stone-ledger', bumpScale: 0.034 })
      }
    },
    stoneSlabFor(kind, colorHex) {
      const override = colorHex?.trim()
      switch (kind) {
        case 'granite-polished':
          return make({ color: override || '#4b5563', roughness: 0.14, metalness: 0.08, pattern: 'stucco-grain', bumpScale: 0.004 })
        case 'granite-honed':
          return make({ color: override || '#52525b', roughness: 0.42, metalness: 0.04, pattern: 'stucco-grain', bumpScale: 0.006 })
        case 'granite-leathered':
          return make({ color: override || '#3f3f46', roughness: 0.56, metalness: 0.04, pattern: 'stucco-grain', bumpScale: 0.010 })
        case 'marble-carrara-polished':
          return make({ color: override || '#eceef0', roughness: 0.12, metalness: 0.06, pattern: 'marble-vein', bumpScale: 0.003 })
        case 'marble-calacatta-honed':
          return make({ color: override || '#f5f2ea', roughness: 0.34, metalness: 0.04, pattern: 'marble-vein', bumpScale: 0.004 })
        case 'marble-emperador':
          return make({ color: override || '#5c4638', roughness: 0.14, metalness: 0.06, pattern: 'marble-vein', bumpScale: 0.004 })
        case 'quartz-engineered':
          return make({ color: override || '#f3f4f6', roughness: 0.16, metalness: 0.04, pattern: 'marble-vein', bumpScale: 0.003 })
        case 'quartzite-natural':
          return make({ color: override || '#e7dfd3', roughness: 0.18, metalness: 0.05, pattern: 'marble-vein', bumpScale: 0.004 })
        case 'soapstone':
          return make({ color: override || '#3b4046', roughness: 0.52, metalness: 0.02, pattern: 'plaster-mottle', bumpScale: 0.005 })
        case 'butcher-block':
          return make({ color: override || '#9a6539', roughness: 0.46, pattern: 'wood-plank', bumpScale: 0.008 })
        case 'concrete-architectural':
          return make({ color: override || '#9ca3af', roughness: 0.48, metalness: 0.02, pattern: 'plaster-mottle', bumpScale: 0.008 })
        case 'porcelain-slab-sintered':
          return make({ color: override || '#e5e7eb', roughness: 0.22, metalness: 0.05, pattern: 'marble-vein', bumpScale: 0.003 })
        default:
          return make({ color: override || '#4b5563', roughness: 0.14, metalness: 0.08, pattern: 'stucco-grain', bumpScale: 0.004 })
      }
    },
    flooringFor(kind, colorHex) {
      const override = colorHex?.trim()
      switch (kind) {
        case 'solid-hardwood':
          return make({ color: override || '#a97442', roughness: 0.45, pattern: 'wood-plank', bumpScale: 0.012 })
        case 'engineered-hardwood':
          return make({ color: override || '#bc8a58', roughness: 0.48, pattern: 'wood-plank', bumpScale: 0.012 })
        case 'lvp-click-lock':
          return make({ color: override || '#9c7c5c', roughness: 0.50, pattern: 'wood-plank', bumpScale: 0.010 })
        case 'laminate':
          return make({ color: override || '#b38b61', roughness: 0.46, pattern: 'wood-plank', bumpScale: 0.010 })
        case 'carpet':
          return make({ color: override || '#cfc7bc', roughness: 0.96, pattern: 'stucco-grain', bumpScale: 0.014 })
        case 'natural-stone-floor':
          return make({ color: override || '#ded5c5', roughness: 0.32, metalness: 0.04, pattern: 'tile-grid', bumpScale: 0.014 })
        case 'polished-concrete':
          return make({ color: override || '#94a3b8', roughness: 0.24, metalness: 0.05, pattern: 'plaster-mottle', bumpScale: 0.006 })
        case 'epoxy-garage-floor':
          return make({ color: override || '#64748b', roughness: 0.16, metalness: 0.06, pattern: 'stucco-grain', bumpScale: 0.004 })
        case 'cork':
          return make({ color: override || '#b6895b', roughness: 0.72, pattern: 'stucco-grain', bumpScale: 0.012 })
        case 'bamboo':
          return make({ color: override || '#c69c65', roughness: 0.44, pattern: 'wood-plank', bumpScale: 0.010 })
        default:
          return make({ color: override || '#9c7c5c', roughness: 0.50, pattern: 'wood-plank', bumpScale: 0.010 })
      }
    },
    tileFor(kind, colorHex) {
      const override = colorHex?.trim()
      switch (kind) {
        case 'ceramic':
          return make({ color: override || '#f1f5f9', roughness: 0.28, metalness: 0.04, pattern: 'tile-grid', bumpScale: 0.014 })
        case 'marble-tile':
          return make({ color: override || '#eef0f2', roughness: 0.16, metalness: 0.06, pattern: 'tile-grid', bumpScale: 0.012 })
        case 'granite-tile':
          return make({ color: override || '#475569', roughness: 0.15, metalness: 0.08, pattern: 'tile-grid', bumpScale: 0.012 })
        case 'travertine':
          return make({ color: override || '#d8c9b0', roughness: 0.44, pattern: 'tile-grid', bumpScale: 0.016 })
        case 'slate':
          return make({ color: override || '#475569', roughness: 0.68, metalness: 0.02, pattern: 'tile-grid', bumpScale: 0.020 })
        case 'glass-mosaic':
          return make({ color: override || '#67e8f9', roughness: 0.10, metalness: 0.12, pattern: 'tile-grid', bumpScale: 0.014 })
        case 'zellige':
          return make({ color: override || '#e2e8f0', roughness: 0.22, metalness: 0.05, pattern: 'tile-grid', bumpScale: 0.016 })
        case 'terrazzo':
          return make({ color: override || '#d4d4d8', roughness: 0.26, metalness: 0.03, pattern: 'stucco-grain', bumpScale: 0.008 })
        default:
          return make({ color: override || '#d6d3d1', roughness: 0.30, metalness: 0.05, pattern: 'tile-grid', bumpScale: 0.014 })
      }
    },
    roofingFor(kind, colorHex) {
      const override = colorHex?.trim()
      switch (kind) {
        case 'standing-seam-metal':
          return make({ color: override || '#334155', roughness: 0.34, metalness: 0.75, pattern: 'standing-seam', bumpScale: 0.026 })
        case 'corrugated-metal':
          return make({ color: override || '#64748b', roughness: 0.38, metalness: 0.72, pattern: 'standing-seam', bumpScale: 0.022 })
        case 'clay-tile':
          return make({ color: override || '#b45334', roughness: 0.74, pattern: 'clay-barrel', bumpScale: 0.032 })
        case 'concrete-tile':
          return make({ color: override || '#78716c', roughness: 0.80, pattern: 'clay-barrel', bumpScale: 0.028 })
        case 'natural-slate':
          return make({ color: override || '#374151', roughness: 0.62, metalness: 0.04, pattern: 'shingle-course', bumpScale: 0.024 })
        case 'tpo-flat-membrane':
          return make({ color: override || '#e2e8f0', roughness: 0.60 })
        case 'epdm-flat-membrane':
          return make({ color: override || '#1f2937', roughness: 0.78 })
        case 'cedar-shake':
          return make({ color: override || '#8d5b34', roughness: 0.86, pattern: 'shingle-course', bumpScale: 0.026 })
        default:
          return make({ color: override || '#3f444c', roughness: 0.80, pattern: 'shingle-course', bumpScale: 0.022 })
      }
    },
    panelingFor(kind, colorHex) {
      const override = colorHex?.trim()
      switch (kind) {
        case 'shiplap-pine':
          return make({ color: override || '#d4a373', roughness: 0.64, pattern: 'shiplap', bumpScale: 0.020 })
        case 'beadboard-wainscoting':
          return make({ color: override || '#f1f5f9', roughness: 0.52, pattern: 'board-batten', bumpScale: 0.016 })
        case 'acoustic-wood-slat':
          return make({ color: override || '#a47148', roughness: 0.58, pattern: 'vertical-slat', bumpScale: 0.030 })
        case 'frp-wet-wall':
          return make({ color: override || '#f8fafc', roughness: 0.35, pattern: 'stucco-grain', bumpScale: 0.008 })
        case 'wallpaper-grasscloth':
          return make({ color: override || '#cbb89d', roughness: 0.84, pattern: 'stucco-grain', bumpScale: 0.014 })
        case 'wallpaper-vinyl':
          return make({ color: override || '#e2e8f0', roughness: 0.50, metalness: 0.02, pattern: 'plaster-mottle', bumpScale: 0.006 })
        default:
          return make({ color: override || '#f1f5f9', roughness: 0.50, pattern: 'shiplap', bumpScale: 0.020 })
      }
    },
    plasterFor(kind, colorHex) {
      const override = colorHex?.trim()
      switch (kind) {
        case 'tadelakt-waterproof':
          return make({ color: override || '#d6cdc0', roughness: 0.20, metalness: 0.03, pattern: 'plaster-mottle', bumpScale: 0.010 })
        case 'microcement-seamless':
          return make({ color: override || '#a8a29e', roughness: 0.36, metalness: 0.02, pattern: 'plaster-mottle', bumpScale: 0.010 })
        case 'roman-clay':
          return make({ color: override || '#d8cfc4', roughness: 0.62, pattern: 'plaster-mottle', bumpScale: 0.014 })
        case 'gypsum-veneer-plaster':
          return make({ color: override || '#f1efe8', roughness: 0.42, pattern: 'plaster-mottle', bumpScale: 0.006 })
        default:
          return make({ color: override || '#e7e2d9', roughness: 0.24, metalness: 0.04, pattern: 'plaster-mottle', bumpScale: 0.010 })
      }
    },
    ceilingFor(kind, colorHex) {
      const override = colorHex?.trim()
      switch (kind) {
        case 'drywall-flat':
          return make({ color: override || '#f8fafc', roughness: 0.88 })
        case 'tg-cedar-plank':
          return make({ color: override || '#b47442', roughness: 0.62, pattern: 'wood-plank', bumpScale: 0.014 })
        case 'tg-pine-plank':
          return make({ color: override || '#d8b482', roughness: 0.66, pattern: 'wood-plank', bumpScale: 0.014 })
        case 'pressed-tin-tile':
          return make({ color: override || '#cbd5e1', roughness: 0.26, metalness: 0.85, pattern: 'act-grid', bumpScale: 0.022 })
        case 'exposed-painted-deck':
          return make({ color: override || '#1e293b', roughness: 0.90 })
        default:
          return make({ color: override || '#f1f5f9', roughness: 0.88, pattern: 'act-grid', bumpScale: 0.018 })
      }
    },
    deckingFor(kind, colorHex) {
      const override = colorHex?.trim()
      switch (kind) {
        case 'pressure-treated-pine':
          return make({ color: override || '#9c7a4c', roughness: 0.76, pattern: 'deck-plank', bumpScale: 0.022 })
        case 'western-red-cedar-deck':
          return make({ color: override || '#a56338', roughness: 0.72, pattern: 'deck-plank', bumpScale: 0.022 })
        case 'ipe-hardwood-deck':
          return make({ color: override || '#5c3a21', roughness: 0.52, pattern: 'deck-plank', bumpScale: 0.020 })
        case 'porcelain-exterior-paver':
          return make({ color: override || '#94a3b8', roughness: 0.62, metalness: 0.02, pattern: 'tile-grid', bumpScale: 0.018 })
        case 'concrete-paver-patio':
          return make({ color: override || '#a8a29e', roughness: 0.82, pattern: 'tile-grid', bumpScale: 0.022 })
        case 'waterproof-deck-membrane':
          return make({ color: override || '#cbd5e1', roughness: 0.56, pattern: 'stucco-grain', bumpScale: 0.008 })
        default:
          return make({ color: override || '#7c5c43', roughness: 0.64, pattern: 'deck-plank', bumpScale: 0.022 })
      }
    },
    siteGradeFor(kind, colorHex) {
      const override = colorHex?.trim()
      switch (kind) {
        case 'turf-lawn':
          return make({ color: override || '#5b7a46', roughness: 0.94, pattern: 'stucco-grain', bumpScale: 0.018 })
        case 'decomposed-granite':
          return make({ color: override || '#b8a890', roughness: 0.92, pattern: 'stucco-grain', bumpScale: 0.022 })
        case 'gravel-drainage':
          return make({ color: override || '#8f9296', roughness: 0.90, pattern: 'stucco-grain', bumpScale: 0.028 })
        case 'concrete-swale':
          return make({ color: override || '#b2b0aa', roughness: 0.84, pattern: 'concrete-paving', bumpScale: 0.016 })
        case 'topcast-driveway':
          return make({ color: override || '#9f9d98', roughness: 0.86, pattern: 'concrete-paving', bumpScale: 0.018 })
        case 'mulch-planter':
          return make({ color: override || '#5e4938', roughness: 0.96, pattern: 'stucco-grain', bumpScale: 0.026 })
        case 'exposed-earth-cut':
          return make({ color: override || '#7c6b57', roughness: 0.95, pattern: 'stucco-grain', bumpScale: 0.024 })
        default:
          return make({ color: override || '#61744c', roughness: 0.94, pattern: 'stucco-grain', bumpScale: 0.020 })
      }
    },
    earthCutSkirt() {
      return make({ color: '#585046', roughness: 0.96, doubleSided: true })
    },
    metalFlashing() {
      return make({ color: '#94a3b8', roughness: 0.32, metalness: 0.82 })
    },
    framingStud() {
      return make({ color: '#d6b07c', roughness: 0.82 })
    },
    dispose() {
      for (const m of created) m.dispose()
      for (const t of createdTextures) t.dispose()
    },
  }
}
