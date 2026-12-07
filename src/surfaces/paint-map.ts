/**
 * Deterministic Automated Contractor Paint-Map & Commercial Pack Compiler (`src/surfaces/paint-map.ts`).
 *
 * Compiles any Pascal 3D scene graph (and optional PBR / room / accent-wall overrides) into:
 * - Room-by-room Finish Callout Assignments (`PT-01..PT-07`, wet-area mildew-resistant satin,
 *   vaulted/critical-light GA-214 Level 5 skim prep, ceiling dead-flat, urethane alkyd trim/doors)
 * - Per-wall-face (`positive` / `negative`) Contractor Paint Callouts with exact door/window deductions
 * - Consolidated Finish Paint & Primer Schedules (`Sherwin-Williams` / `Benjamin Moore` color codes,
 *   sRGB hex swatches, WCAG/CIE relative luminance LRV `0..100`, sheen, coats, and coverage)
 * - Cost-optimal Commercial `5-gal` Pail + `1-gal` Can Pack Rounding (`computePaintPackBreakdown`)
 *
 * Pure framework-free TypeScript: zero `three`, `react`, `@pascal-app/*`, `next`, `node:*`, or `bun:*`.
 */

import { calcPaintJob } from './calculators'
import { getMaterialSku, type MaterialSku } from './catalog'
import { extractBuildingSurfaceAnatomy, type SurfaceRoomAnalysis, type SurfaceWallAnalysis } from './geometry'
import type { EvaluatedMaterialLine } from './recipes'
import {
  type DrywallFinishLevel,
  PAINT_COVERAGE_SQFT_PER_GAL,
  PAINT_TIER_PRICE_MULTIPLIER,
  type PaintFinish,
  type PaintQualityTier,
  type PaintType,
  type RoomKind,
  type SceneNodeLike,
  round2,
} from './tables'

export type PaintSurfaceRole =
  | 'interior-wall-field'
  | 'interior-wall-accent'
  | 'interior-wet-wall'
  | 'interior-ceiling'
  | 'interior-trim-door'
  | 'exterior-body'
  | 'exterior-trim'

export type PaintSwatchSpec = {
  readonly tag: string
  readonly manufacturer: string
  readonly colorCode: string
  readonly colorName: string
  readonly hex: string
  /** Light Reflectance Value (`0..100`), explicit or derived from sRGB relative luminance. */
  readonly lrv: number
  readonly surfaceRole: PaintSurfaceRole
  readonly paintType: PaintType
  readonly sheen: PaintFinish
  readonly coats: number
  readonly ga214Level: DrywallFinishLevel
  readonly catalogSkuId: string
  readonly primerSkuId: string | null
}

export type PaintPackBreakdown = {
  readonly gallonsExact: number
  readonly totalWholeGallons: number
  readonly fiveGalPails: number
  readonly oneGalCans: number
  readonly purchasedGallons: number
  readonly overageGallons: number
  readonly unitOneGalUsd: number
  readonly unitFiveGalPailUsd: number
  readonly materialUsd: number
}

export type RoomPaintAssignment = {
  readonly roomId: string
  readonly roomName: string
  readonly levelId: string | null
  readonly roomKind: RoomKind
  readonly isWetArea: boolean
  readonly isVaulted: boolean
  readonly wallFieldTag: string
  readonly accentWallTag: string | null
  readonly accentWallIds: readonly string[]
  readonly ceilingTag: string
  readonly trimTag: string
  readonly netFieldWallSqft: number
  readonly netAccentWallSqft: number
  readonly netCeilingSqft: number
  readonly trimLinearFt: number
  readonly doorCount: number
  readonly windowCount: number
  readonly ga214Level: DrywallFinishLevel
}

export type WallFacePaintCallout = {
  readonly wallId: string
  readonly levelId: string | null
  readonly side: 'positive' | 'negative'
  readonly isExterior: boolean
  readonly roomId: string | null
  readonly roomName: string | null
  readonly tag: string
  readonly hex: string
  readonly sheen: PaintFinish
  readonly grossFaceSqft: number
  readonly openingDeductionSqft: number
  readonly netFaceSqft: number
  readonly ga214Level: DrywallFinishLevel
}

export type PaintScheduleLine = {
  readonly tag: string
  readonly manufacturer: string
  readonly colorCode: string
  readonly colorName: string
  readonly hex: string
  readonly lrv: number
  readonly surfaceRole: PaintSurfaceRole
  readonly paintType: PaintType
  readonly sheen: PaintFinish
  readonly ga214Level: DrywallFinishLevel
  readonly coats: number
  readonly netAreaSqft: number
  readonly linearFt: number
  readonly coverageSqftPerGal: number
  readonly gallonsExact: number
  readonly packs: PaintPackBreakdown
  readonly laborHours: number
  readonly materialUsd: number
  readonly laborUsd: number
  readonly totalUsd: number
  readonly rooms: readonly string[]
  readonly wallIds: readonly string[]
}

export type ContractorPaintMapTotals = {
  readonly netInteriorWallSqft: number
  readonly netCeilingSqft: number
  readonly netExteriorBodySqft: number
  readonly totalTrimLf: number
  readonly totalPaintGallonsExact: number
  readonly totalPrimerGallonsExact: number
  readonly totalPurchasedPaintGallons: number
  readonly totalPurchasedPrimerGallons: number
  readonly totalFiveGalPails: number
  readonly totalOneGalCans: number
  readonly paintMaterialUsd: number
  readonly primerMaterialUsd: number
  readonly sundriesMaterialUsd: number
  readonly materialUsd: number
  readonly laborHours: number
  readonly laborUsd: number
  readonly totalUsd: number
}

export type RoomPaintOverride = {
  readonly wallFieldTag?: string
  readonly accentWallTag?: string | null
  readonly accentWallIds?: readonly string[]
  readonly ceilingTag?: string
  readonly trimTag?: string
  readonly isVaulted?: boolean
  /** Optional sloped/vaulted ceiling area multiplier (`>= 1`, e.g. `1.414` for `12:12` pitch). */
  readonly ceilingAreaMultiplier?: number
  readonly ga214Level?: DrywallFinishLevel
}

export type CompileContractorPaintMapOptions = {
  readonly swatches?: readonly Partial<PaintSwatchSpec>[]
  readonly roomOverrides?: Readonly<Record<string, RoomPaintOverride>>
  readonly vaultedRoomIds?: readonly string[]
  /** Default pitch multiplier applied to `vaultedRoomIds` when no per-room multiplier is set (default `1.35`). */
  readonly defaultVaultCeilingMultiplier?: number
  readonly includeExterior?: boolean
  readonly qualityTier?: PaintQualityTier
  readonly laborRateUsd?: number
  /** Bulk discount on a 5-gal pail relative to `5 * unitOneGalUsd` (default `0.12` -> 12% Contractor Pail savings). */
  readonly fiveGalBulkDiscount?: number
  readonly customSkus?: Readonly<Record<string, MaterialSku>>
}

export type ContractorPaintMap = {
  readonly swatches: readonly PaintSwatchSpec[]
  readonly rooms: readonly RoomPaintAssignment[]
  readonly wallFaces: readonly WallFacePaintCallout[]
  readonly schedule: readonly PaintScheduleLine[]
  readonly primerSchedule: readonly PaintScheduleLine[]
  readonly sundries: readonly EvaluatedMaterialLine[]
  readonly totals: ContractorPaintMapTotals
}

const HEX6_RE = /^#?([0-9a-fA-F]{6})$/
const HEX3_RE = /^#?([0-9a-fA-F]{3})$/

export function normalizeHexColor(raw: unknown, fallback = '#F2EFE9'): string {
  if (typeof raw !== 'string') return fallback
  const trimmed = raw.trim()
  const m6 = HEX6_RE.exec(trimmed)
  if (m6) return `#${m6[1]!.toUpperCase()}`
  const m3 = HEX3_RE.exec(trimmed)
  if (m3) {
    const [r, g, b] = m3[1]!.toUpperCase().split('')
    return `#${r}${r}${g}${g}${b}${b}`
  }
  return fallback
}

/**
 * Compute architectural Light Reflectance Value (`0..100`) from sRGB hex via IEC 61966-2-1 linearization.
 */
export function computeHexLrv(hex: string): number {
  const norm = normalizeHexColor(hex, '#FFFFFF').slice(1)
  const toLinear = (chan255: number): number => {
    const s = chan255 / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  const r = toLinear(Number.parseInt(norm.slice(0, 2), 16))
  const g = toLinear(Number.parseInt(norm.slice(2, 4), 16))
  const b = toLinear(Number.parseInt(norm.slice(4, 6), 16))
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return round2(Math.max(0, Math.min(100, y * 100)))
}

export const DEFAULT_CONTRACTOR_PAINT_SWATCHES: readonly PaintSwatchSpec[] = [
  {
    tag: 'PT-01',
    manufacturer: 'Sherwin-Williams',
    colorCode: 'SW 7008',
    colorName: 'Alabaster',
    hex: '#F2EFE9',
    lrv: 82,
    surfaceRole: 'interior-wall-field',
    paintType: 'interior-latex',
    sheen: 'eggshell',
    coats: 2,
    ga214Level: 4,
    catalogSkuId: 'pt-interior-latex',
    primerSkuId: 'pt-primer-pva',
  },
  {
    tag: 'PT-02',
    manufacturer: 'Sherwin-Williams',
    colorCode: 'SW 6228',
    colorName: 'Refuge',
    hex: '#5E747F',
    lrv: 17,
    surfaceRole: 'interior-wall-accent',
    paintType: 'interior-latex',
    sheen: 'satin',
    coats: 2,
    ga214Level: 5,
    catalogSkuId: 'pt-interior-latex',
    primerSkuId: 'pt-primer-stainblock',
  },
  {
    tag: 'PT-03',
    manufacturer: 'Benjamin Moore',
    colorCode: 'BM OC-17',
    colorName: 'White Dove (Bath & Spa)',
    hex: '#F0EFEA',
    lrv: 83.2,
    surfaceRole: 'interior-wet-wall',
    paintType: 'interior-latex',
    sheen: 'satin',
    coats: 2,
    ga214Level: 4,
    catalogSkuId: 'pt-interior-latex',
    primerSkuId: 'pt-primer-stainblock',
  },
  {
    tag: 'PT-04',
    manufacturer: 'Sherwin-Williams',
    colorCode: 'SW 7757',
    colorName: 'High Reflective White',
    hex: '#F7F8F6',
    lrv: 93,
    surfaceRole: 'interior-ceiling',
    paintType: 'interior-latex',
    sheen: 'flat',
    coats: 2,
    ga214Level: 4,
    catalogSkuId: 'pt-ceiling-flat',
    primerSkuId: 'pt-primer-pva',
  },
  {
    tag: 'PT-05',
    manufacturer: 'Sherwin-Williams',
    colorCode: 'SW 7006',
    colorName: 'Extra White (Emerald Urethane)',
    hex: '#F4F5F4',
    lrv: 86,
    surfaceRole: 'interior-trim-door',
    paintType: 'enamel-alkyd-urethane',
    sheen: 'semi-gloss',
    coats: 2,
    ga214Level: 0,
    catalogSkuId: 'pt-trim-enamel',
    primerSkuId: 'pt-primer-stainblock',
  },
  {
    tag: 'PT-06',
    manufacturer: 'Sherwin-Williams',
    colorCode: 'SW 7621',
    colorName: 'Silvermist Slate',
    hex: '#7A8B99',
    lrv: 26,
    surfaceRole: 'exterior-body',
    paintType: 'exterior-acrylic',
    sheen: 'satin',
    coats: 2,
    ga214Level: 0,
    catalogSkuId: 'pt-exterior-acrylic',
    primerSkuId: null,
  },
  {
    tag: 'PT-07',
    manufacturer: 'Sherwin-Williams',
    colorCode: 'SW 7005',
    colorName: 'Pure White Exterior Trim',
    hex: '#EDECE6',
    lrv: 84,
    surfaceRole: 'exterior-trim',
    paintType: 'exterior-acrylic',
    sheen: 'semi-gloss',
    coats: 2,
    ga214Level: 0,
    catalogSkuId: 'pt-exterior-acrylic',
    primerSkuId: null,
  },
]

const WET_ROOM_KINDS: ReadonlySet<RoomKind> = new Set<RoomKind>(['bathroom', 'laundry', 'kitchen'])

function safePositive(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback
}

function clampGa214(v: unknown, fallback: DrywallFinishLevel): DrywallFinishLevel {
  if (v === 0 || v === 1 || v === 2 || v === 3 || v === 4 || v === 5) return v
  return fallback
}

export function computePaintPackBreakdown(
  gallonsNeeded: number,
  options?: {
    readonly unitOneGalUsd?: number
    readonly fiveGalBulkDiscount?: number
  },
): PaintPackBreakdown {
  const exact = safePositive(gallonsNeeded, 0)
  const unitOneGalUsd = round2(Math.max(0.01, safePositive(options?.unitOneGalUsd, 54)))
  const discountRaw = options?.fiveGalBulkDiscount
  const discount =
    typeof discountRaw === 'number' && Number.isFinite(discountRaw)
      ? Math.max(0, Math.min(0.45, discountRaw))
      : 0.12
  const unitFiveGalPailUsd = round2(unitOneGalUsd * 5 * (1 - discount))

  if (exact <= 1e-6) {
    return {
      gallonsExact: 0,
      totalWholeGallons: 0,
      fiveGalPails: 0,
      oneGalCans: 0,
      purchasedGallons: 0,
      overageGallons: 0,
      unitOneGalUsd,
      unitFiveGalPailUsd,
      materialUsd: 0,
    }
  }

  const wholeGallons = Math.max(1, Math.ceil(exact - 1e-9))
  const basePails = Math.floor(wholeGallons / 5)
  const remCans = wholeGallons % 5
  const mixedCost = round2(basePails * unitFiveGalPailUsd + remCans * unitOneGalUsd)
  const allPailsCount = remCans > 0 ? basePails + 1 : basePails
  const allPailsCost = round2(allPailsCount * unitFiveGalPailUsd)

  const chooseAllPails = remCans > 0 && allPailsCost < mixedCost
  const fiveGalPails = chooseAllPails ? allPailsCount : basePails
  const oneGalCans = chooseAllPails ? 0 : remCans
  const purchasedGallons = fiveGalPails * 5 + oneGalCans
  const materialUsd = chooseAllPails ? allPailsCost : mixedCost

  return {
    gallonsExact: round2(exact),
    totalWholeGallons: wholeGallons,
    fiveGalPails,
    oneGalCans,
    purchasedGallons,
    overageGallons: round2(Math.max(0, purchasedGallons - exact)),
    unitOneGalUsd,
    unitFiveGalPailUsd,
    materialUsd,
  }
}

function resolveSku(skuId: string, customSkus?: Readonly<Record<string, MaterialSku>>): MaterialSku | undefined {
  return getMaterialSku(skuId, customSkus)
}

function mergeSwatchCatalog(overrides?: readonly Partial<PaintSwatchSpec>[]): Map<string, PaintSwatchSpec> {
  const byTag = new Map<string, PaintSwatchSpec>()
  for (const base of DEFAULT_CONTRACTOR_PAINT_SWATCHES) {
    byTag.set(base.tag, base)
  }
  if (!Array.isArray(overrides)) return byTag

  for (const ov of overrides) {
    if (!ov || typeof ov !== 'object' || typeof ov.tag !== 'string' || !ov.tag.trim()) continue
    const tag = ov.tag.trim().toUpperCase()
    const existing = byTag.get(tag) ?? DEFAULT_CONTRACTOR_PAINT_SWATCHES[0]!
    const hex = normalizeHexColor(ov.hex ?? existing.hex, existing.hex)
    const lrv =
      typeof ov.lrv === 'number' && Number.isFinite(ov.lrv)
        ? round2(Math.max(0, Math.min(100, ov.lrv)))
        : ov.hex !== undefined
          ? computeHexLrv(hex)
          : existing.lrv
    const coats =
      typeof ov.coats === 'number' && Number.isFinite(ov.coats)
        ? Math.max(1, Math.min(4, Math.round(ov.coats)))
        : existing.coats
    const sheen: PaintFinish =
      typeof ov.sheen === 'string' && Object.hasOwn(PAINT_COVERAGE_SQFT_PER_GAL, ov.sheen)
        ? ov.sheen
        : existing.sheen
    byTag.set(tag, {
      tag,
      manufacturer: typeof ov.manufacturer === 'string' && ov.manufacturer.trim() ? ov.manufacturer.trim() : existing.manufacturer,
      colorCode: typeof ov.colorCode === 'string' && ov.colorCode.trim() ? ov.colorCode.trim() : existing.colorCode,
      colorName: typeof ov.colorName === 'string' && ov.colorName.trim() ? ov.colorName.trim() : existing.colorName,
      hex,
      lrv,
      surfaceRole: ov.surfaceRole ?? existing.surfaceRole,
      paintType: ov.paintType ?? existing.paintType,
      sheen,
      coats,
      ga214Level: clampGa214(ov.ga214Level, existing.ga214Level),
      catalogSkuId: typeof ov.catalogSkuId === 'string' && ov.catalogSkuId.trim() ? ov.catalogSkuId.trim() : existing.catalogSkuId,
      primerSkuId:
        ov.primerSkuId === null
          ? null
          : typeof ov.primerSkuId === 'string' && ov.primerSkuId.trim()
            ? ov.primerSkuId.trim()
            : existing.primerSkuId,
    })
  }
  return byTag
}

function extractNodeHexOverrides(
  nodes: Readonly<Record<string, SceneNodeLike>>,
): Map<string, { hex?: string; finish?: PaintFinish; ga214Level?: DrywallFinishLevel }> {
  const roomFinishNodes = new Map<string, { hex?: string; finish?: PaintFinish; ga214Level?: DrywallFinishLevel }>()
  for (const id of Object.keys(nodes)) {
    const n = nodes[id]
    if (!n || typeof n !== 'object') continue
    if (n.type !== 'surfaces:wall-finish') continue
    const rec = n as Record<string, unknown>
    const roomId = typeof rec.roomId === 'string' && rec.roomId.trim() ? rec.roomId.trim() : null
    if (!roomId) continue
    const hex = typeof rec.paintColorHex === 'string' ? normalizeHexColor(rec.paintColorHex, '') : ''
    const finish =
      typeof rec.paintFinish === 'string' && Object.hasOwn(PAINT_COVERAGE_SQFT_PER_GAL, rec.paintFinish)
        ? (rec.paintFinish as PaintFinish)
        : undefined
    const ga214Level: DrywallFinishLevel | undefined =
      rec.finishLevel === 0 ||
      rec.finishLevel === 1 ||
      rec.finishLevel === 2 ||
      rec.finishLevel === 3 ||
      rec.finishLevel === 4 ||
      rec.finishLevel === 5
        ? rec.finishLevel
        : undefined
    roomFinishNodes.set(roomId, {
      hex: hex || undefined,
      finish,
      ga214Level,
    })
  }
  return roomFinishNodes
}

function computeCoverageForSwatch(swatch: PaintSwatchSpec): number {
  if (swatch.paintType === 'elastomeric-stucco') return 120
  if (swatch.paintType === 'enamel-alkyd-urethane') return 150
  if (swatch.paintType === 'epoxy-2part') return 250
  if (
    swatch.paintType === 'limewash-mineral' ||
    swatch.paintType === 'primer-stain-blocking' ||
    swatch.paintType === 'primer-masonry-bonding'
  ) {
    return 300
  }
  if (swatch.paintType === 'primer-pva' || swatch.paintType === 'wood-stain-poly') return 350
  return PAINT_COVERAGE_SQFT_PER_GAL[swatch.sheen] ?? 375
}

type SwatchAccumulator = {
  swatch: PaintSwatchSpec
  netAreaSqft: number
  linearFt: number
  rooms: Set<string>
  wallIds: Set<string>
}

export function compileContractorPaintMap(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  options?: CompileContractorPaintMapOptions,
): ContractorPaintMap {
  const safeNodes: Record<string, SceneNodeLike> = {}
  if (nodes && typeof nodes === 'object') {
    for (const [k, v] of Object.entries(nodes)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        safeNodes[k] = v
      }
    }
  }
  const anatomy = extractBuildingSurfaceAnatomy(safeNodes)
  const swatchMap = mergeSwatchCatalog(options?.swatches)
  const nodeRoomFinishes = extractNodeHexOverrides(safeNodes)

  const qualityTier: PaintQualityTier =
    typeof options?.qualityTier === 'string' && Object.hasOwn(PAINT_TIER_PRICE_MULTIPLIER, options.qualityTier)
      ? options.qualityTier
      : 'mid-tier'
  const tierMult = PAINT_TIER_PRICE_MULTIPLIER[qualityTier]
  const laborRateUsd = safePositive(options?.laborRateUsd, 65) > 0 ? safePositive(options?.laborRateUsd, 65) : 65
  const fiveGalBulkDiscount = options?.fiveGalBulkDiscount
  const includeExterior = options?.includeExterior !== false
  const vaultedSet = new Set<string>(options?.vaultedRoomIds ?? [])
  const defaultVaultMult =
    typeof options?.defaultVaultCeilingMultiplier === 'number' &&
    Number.isFinite(options.defaultVaultCeilingMultiplier) &&
    options.defaultVaultCeilingMultiplier >= 1
      ? options.defaultVaultCeilingMultiplier
      : 1.35

  const roomById = new Map<string, SurfaceRoomAnalysis>()
  for (const r of anatomy.rooms) {
    roomById.set(r.id, r)
  }

  // Group interior wall faces by roomId so per-wall face deductions and accent walls reconcile 1:1
  const wallFacesByRoom = new Map<string, Array<{ wall: SurfaceWallAnalysis; side: 'positive' | 'negative' }>>()
  for (const w of anatomy.walls) {
    const posIsExterior = w.isExterior && w.exteriorNormalSign === 1
    const negIsExterior = w.isExterior && w.exteriorNormalSign === -1
    if (!posIsExterior && w.leftRoomId) {
      const list = wallFacesByRoom.get(w.leftRoomId) ?? []
      list.push({ wall: w, side: 'positive' })
      wallFacesByRoom.set(w.leftRoomId, list)
    }
    if (!negIsExterior && w.rightRoomId) {
      const list = wallFacesByRoom.get(w.rightRoomId) ?? []
      list.push({ wall: w, side: 'negative' })
      wallFacesByRoom.set(w.rightRoomId, list)
    }
  }

  const roomAssignments: RoomPaintAssignment[] = []
  const wallFaceCallouts: WallFacePaintCallout[] = []
  const accum = new Map<string, SwatchAccumulator>()

  const getOrCreateAccum = (tag: string): SwatchAccumulator => {
    const resolvedSwatch = swatchMap.get(tag) ?? swatchMap.get('PT-01') ?? DEFAULT_CONTRACTOR_PAINT_SWATCHES[0]!
    let cur = accum.get(resolvedSwatch.tag)
    if (!cur) {
      cur = {
        swatch: resolvedSwatch,
        netAreaSqft: 0,
        linearFt: 0,
        rooms: new Set<string>(),
        wallIds: new Set<string>(),
      }
      accum.set(resolvedSwatch.tag, cur)
    }
    return cur
  }

  const roomTagChoice = new Map<
    string,
    {
      fieldTag: string
      accentTag: string | null
      accentSet: ReadonlySet<string>
      ga214Level: DrywallFinishLevel
    }
  >()

  let totalInteriorWallSqft = 0
  let totalCeilingSqft = 0
  let totalExteriorBodySqft = 0
  let totalTrimLf = 0
  let totalInteriorOpeningCount = 0

  for (const room of anatomy.rooms) {
    if (room.isOutdoor || room.roomKind === 'garage') continue

    const ov =
      options?.roomOverrides && Object.hasOwn(options.roomOverrides, room.id)
        ? options.roomOverrides[room.id]
        : undefined
    const nodeOv = nodeRoomFinishes.get(room.id)
    const isWetArea = WET_ROOM_KINDS.has(room.roomKind)
    const isVaulted =
      ov?.isVaulted ??
      (vaultedSet.has(room.id) || /vault|cathedral|great\s*room/i.test(room.name))

    const ga214Level: DrywallFinishLevel = clampGa214(
      ov?.ga214Level ?? nodeOv?.ga214Level,
      isVaulted ? 5 : 4,
    )

    let defaultFieldTag = isWetArea ? 'PT-03' : 'PT-01'
    if (nodeOv?.hex) {
      const targetSheen = nodeOv.finish ?? (isWetArea ? 'satin' : 'eggshell')
      const sheenCode = targetSheen.replace(/[^a-zA-Z]/g, '').slice(0, 4).toUpperCase()
      const customTag = `PT-RM-${nodeOv.hex.slice(1)}-${sheenCode}-L${ga214Level}${isWetArea ? 'W' : 'D'}`
      if (!swatchMap.has(customTag)) {
        swatchMap.set(customTag, {
          tag: customTag,
          manufacturer: 'Custom Selection',
          colorCode: nodeOv.hex,
          colorName: `${room.name} Custom`,
          hex: nodeOv.hex,
          lrv: computeHexLrv(nodeOv.hex),
          surfaceRole: isWetArea ? 'interior-wet-wall' : 'interior-wall-field',
          paintType: 'interior-latex',
          sheen: targetSheen,
          coats: 2,
          ga214Level,
          catalogSkuId: 'pt-interior-latex',
          primerSkuId: isWetArea ? 'pt-primer-stainblock' : 'pt-primer-pva',
        })
      }
      defaultFieldTag = customTag
    }

    const normTag = (t: unknown): string | null =>
      typeof t === 'string' && t.trim() ? t.trim().toUpperCase() : null
    const reqField = normTag(ov?.wallFieldTag)
    const fieldTag = reqField && swatchMap.has(reqField) ? reqField : defaultFieldTag
    const reqCeil = normTag(ov?.ceilingTag)
    const ceilingTag = reqCeil && swatchMap.has(reqCeil) ? reqCeil : 'PT-04'
    const reqTrim = normTag(ov?.trimTag)
    const trimTag = reqTrim && swatchMap.has(reqTrim) ? reqTrim : 'PT-05'

    const roomFaces = wallFacesByRoom.get(room.id) ?? []
    const validRoomWallIds = new Set(roomFaces.map((f) => f.wall.id))
    let accentWallIds: string[] = []
    let accentTag: string | null = null
    const reqAccent = normTag(ov?.accentWallTag)
    if (ov?.accentWallTag === null) {
      accentTag = null
    } else if (reqAccent && swatchMap.has(reqAccent)) {
      accentTag = reqAccent
      const callerProvidedWallIds = Array.isArray(ov?.accentWallIds) && ov.accentWallIds.length > 0
      if (Array.isArray(ov?.accentWallIds)) {
        const seenW = new Set<string>()
        for (const rawWid of ov.accentWallIds) {
          if (typeof rawWid === 'string' && validRoomWallIds.has(rawWid) && !seenW.has(rawWid)) {
            seenW.add(rawWid)
            accentWallIds.push(rawWid)
          }
        }
      }
      if (!callerProvidedWallIds && accentWallIds.length === 0 && roomFaces.length > 0) {
        const longest = [...roomFaces].sort((a, b) => b.wall.netAreaSqft - a.wall.netAreaSqft)[0]
        if (longest) accentWallIds = [longest.wall.id]
      }
      if (accentWallIds.length === 0) {
        accentTag = null
      }
    } else if (
      (room.roomKind === 'living' || room.roomKind === 'bedroom') &&
      isVaulted &&
      swatchMap.has('PT-02') &&
      roomFaces.length >= 2
    ) {
      // Auto-assign focal feature wall in vaulted living/primary suite unless disabled
      const solidOrLongest =
        [...roomFaces]
          .filter((f) => f.wall.doorCount === 0)
          .sort((a, b) => b.wall.netAreaSqft - a.wall.netAreaSqft)[0] ??
        [...roomFaces].sort((a, b) => b.wall.netAreaSqft - a.wall.netAreaSqft)[0]
      if (solidOrLongest && solidOrLongest.wall.netAreaSqft >= 40) {
        accentTag = 'PT-02'
        accentWallIds = [solidOrLongest.wall.id]
      }
    }

    const accentSet = new Set<string>(accentWallIds)

    roomTagChoice.set(room.id, { fieldTag, accentTag, accentSet, ga214Level })

    let netFieldSqft = 0
    let netAccentSqft = 0
    let windowCount = 0
    if (roomFaces.length > 0) {
      for (const { wall } of roomFaces) {
        windowCount += wall.windowCount
        if (accentTag && accentSet.has(wall.id)) {
          netAccentSqft += wall.netAreaSqft
        } else {
          netFieldSqft += wall.netAreaSqft
        }
      }
    } else {
      netFieldSqft = safePositive(room.netWallAreaSqft, 0)
    }

    const ceilingMult =
      typeof ov?.ceilingAreaMultiplier === 'number' &&
      Number.isFinite(ov.ceilingAreaMultiplier) &&
      ov.ceilingAreaMultiplier >= 1
        ? ov.ceilingAreaMultiplier
        : isVaulted
          ? defaultVaultMult
          : 1
    const netCeilingSqft = round2(safePositive(room.ceilingAreaSqft, room.floorAreaSqft) * ceilingMult)
    // Baseboard + door/window casing equivalent linear footage (`~17 ft` casing per interior door/window opening side)
    const trimLinearFt = round2(
      safePositive(room.perimeterLf, 0) + (room.doorCount + windowCount) * 17,
    )

    netFieldSqft = round2(netFieldSqft)
    netAccentSqft = round2(netAccentSqft)

    if (netFieldSqft > 0) {
      const a = getOrCreateAccum(fieldTag)
      a.netAreaSqft += netFieldSqft
      a.rooms.add(room.name)
    }
    if (accentTag && netAccentSqft > 0) {
      const a = getOrCreateAccum(accentTag)
      a.netAreaSqft += netAccentSqft
      a.rooms.add(room.name)
      for (const wid of accentWallIds) a.wallIds.add(wid)
    }
    if (netCeilingSqft > 0) {
      const a = getOrCreateAccum(ceilingTag)
      a.netAreaSqft += netCeilingSqft
      a.rooms.add(room.name)
    }
    if (trimLinearFt > 0) {
      const a = getOrCreateAccum(trimTag)
      a.linearFt += trimLinearFt
      // Convert trim & casing LF (`~0.55 sqft/LF` average exposed profile + `21 sqft/door side`) into paintable area
      a.netAreaSqft += round2(room.perimeterLf * 0.55 + room.doorCount * 21 + windowCount * 8.5)
      a.rooms.add(room.name)
    }

    totalInteriorWallSqft += netFieldSqft + netAccentSqft
    totalCeilingSqft += netCeilingSqft
    totalTrimLf += trimLinearFt
    totalInteriorOpeningCount += room.openingCount

    roomAssignments.push({
      roomId: room.id,
      roomName: room.name,
      levelId: room.levelId,
      roomKind: room.roomKind,
      isWetArea,
      isVaulted,
      wallFieldTag: fieldTag,
      accentWallTag: accentTag,
      accentWallIds,
      ceilingTag,
      trimTag,
      netFieldWallSqft: netFieldSqft,
      netAccentWallSqft: netAccentSqft,
      netCeilingSqft,
      trimLinearFt,
      doorCount: room.doorCount,
      windowCount,
      ga214Level,
    })
  }

  // Emit per-wall-face callouts (both interior faces and exterior facade faces)
  for (const wall of anatomy.walls) {
    const sides: Array<{
      side: 'positive' | 'negative'
      isExt: boolean
      roomId: string | null
      roomName: string | null
    }> = [
      {
        side: 'positive',
        isExt:
          wall.isExterior &&
          (wall.exteriorNormalSign === 1 || (wall.exteriorNormalSign === 0 && !wall.leftRoomId)),
        roomId: wall.leftRoomId,
        roomName: wall.leftRoomName,
      },
      {
        side: 'negative',
        isExt: wall.isExterior && wall.exteriorNormalSign === -1,
        roomId: wall.rightRoomId,
        roomName: wall.rightRoomName,
      },
    ]

    for (const s of sides) {
      if (s.isExt) {
        if (!includeExterior) continue
        const extSwatch = swatchMap.get('PT-06') ?? DEFAULT_CONTRACTOR_PAINT_SWATCHES[5]!
        const a = getOrCreateAccum(extSwatch.tag)
        a.netAreaSqft += wall.netAreaSqft
        a.wallIds.add(wall.id)
        a.rooms.add('Exterior Facade')
        totalExteriorBodySqft += wall.netAreaSqft

        const extTrimLf = round2(wall.lengthFt + wall.openingPerimeterLf)
        if (extTrimLf > 0 && swatchMap.has('PT-07')) {
          const trimAcc = getOrCreateAccum('PT-07')
          trimAcc.linearFt += extTrimLf
          trimAcc.netAreaSqft += round2(extTrimLf * 0.65)
          trimAcc.wallIds.add(wall.id)
          trimAcc.rooms.add('Exterior Trim & Fascia')
          totalTrimLf += extTrimLf
        }

        wallFaceCallouts.push({
          wallId: wall.id,
          levelId: wall.levelId,
          side: s.side,
          isExterior: true,
          roomId: null,
          roomName: 'Exterior Facade',
          tag: extSwatch.tag,
          hex: extSwatch.hex,
          sheen: extSwatch.sheen,
          grossFaceSqft: wall.grossAreaSqft,
          openingDeductionSqft: wall.openingAreaSqft,
          netFaceSqft: wall.netAreaSqft,
          ga214Level: 0,
        })
        continue
      }

      if (!s.roomId) {
        // Fallback ONLY for wall-only scenes with zero room polygons where the wall is interior
        if (wall.isExterior || anatomy.rooms.length > 0) continue
        const fbSwatch = swatchMap.get('PT-01') ?? DEFAULT_CONTRACTOR_PAINT_SWATCHES[0]!
        const a = getOrCreateAccum(fbSwatch.tag)
        a.netAreaSqft += wall.netAreaSqft
        a.wallIds.add(wall.id)
        a.rooms.add('Unassigned Interior')
        totalInteriorWallSqft += wall.netAreaSqft
        wallFaceCallouts.push({
          wallId: wall.id,
          levelId: wall.levelId,
          side: s.side,
          isExterior: false,
          roomId: null,
          roomName: 'Unassigned Interior',
          tag: fbSwatch.tag,
          hex: fbSwatch.hex,
          sheen: fbSwatch.sheen,
          grossFaceSqft: wall.grossAreaSqft,
          openingDeductionSqft: wall.openingAreaSqft,
          netFaceSqft: wall.netAreaSqft,
          ga214Level: 4,
        })
        continue
      }

      const rm = roomById.get(s.roomId)
      if (!rm || rm.isOutdoor || rm.roomKind === 'garage') continue
      const choice = roomTagChoice.get(s.roomId)
      const chosenTag =
        choice?.accentTag && choice.accentSet.has(wall.id)
          ? choice.accentTag
          : (choice?.fieldTag ?? 'PT-01')
      const sw = swatchMap.get(chosenTag) ?? DEFAULT_CONTRACTOR_PAINT_SWATCHES[0]!
      const acc = getOrCreateAccum(sw.tag)
      acc.wallIds.add(wall.id)

      wallFaceCallouts.push({
        wallId: wall.id,
        levelId: wall.levelId,
        side: s.side,
        isExterior: false,
        roomId: s.roomId,
        roomName: s.roomName ?? rm.name,
        tag: sw.tag,
        hex: sw.hex,
        sheen: sw.sheen,
        grossFaceSqft: wall.grossAreaSqft,
        openingDeductionSqft: wall.openingAreaSqft,
        netFaceSqft: wall.netAreaSqft,
        ga214Level: choice?.ga214Level ?? 4,
      })
    }
  }

  // Build Paint Schedule Lines & Primer Aggregations
  const schedule: PaintScheduleLine[] = []
  const primerAgg = new Map<
    string,
    {
      primerSkuId: string
      netAreaSqft: number
      rooms: Set<string>
      wallIds: Set<string>
    }
  >()

  const sortedTags = [...accum.keys()].sort((a, b) => a.localeCompare(b))
  for (const tag of sortedTags) {
    const entry = accum.get(tag)!
    const netSqft = round2(entry.netAreaSqft)
    const lf = round2(entry.linearFt)
    if (netSqft <= 0) continue

    const sw = entry.swatch
    const sku = resolveSku(sw.catalogSkuId, options?.customSkus)
    const coverage = computeCoverageForSwatch(sw)
    const wasteFactor = 1.08 // 8% roller/spray transfer & cut-in loss matching BrushWise recipe
    const gallonsExact = round2(((netSqft * sw.coats) / coverage) * wasteFactor)
    const baseOneGalUsd = round2((sku?.unitMaterialUsd ?? 54) * tierMult)
    const packs = computePaintPackBreakdown(gallonsExact, {
      unitOneGalUsd: baseOneGalUsd,
      fiveGalBulkDiscount,
    })

    const laborHrsPerGal = sku?.laborHrsPerUnit ?? 1.45
    const prepMult = sw.ga214Level === 5 ? 1.18 : 1.0
    const laborHours = round2(gallonsExact * laborHrsPerGal * prepMult)
    const laborUsd = round2(laborHours * laborRateUsd)
    const totalUsd = round2(packs.materialUsd + laborUsd)

    schedule.push({
      tag: sw.tag,
      manufacturer: sw.manufacturer,
      colorCode: sw.colorCode,
      colorName: sw.colorName,
      hex: sw.hex,
      lrv: sw.lrv,
      surfaceRole: sw.surfaceRole,
      paintType: sw.paintType,
      sheen: sw.sheen,
      ga214Level: sw.ga214Level,
      coats: sw.coats,
      netAreaSqft: netSqft,
      linearFt: lf,
      coverageSqftPerGal: coverage,
      gallonsExact,
      packs,
      laborHours,
      materialUsd: packs.materialUsd,
      laborUsd,
      totalUsd,
      rooms: [...entry.rooms].sort((a, b) => a.localeCompare(b)),
      wallIds: [...entry.wallIds].sort((a, b) => a.localeCompare(b)),
    })

    if (sw.primerSkuId) {
      let p = primerAgg.get(sw.primerSkuId)
      if (!p) {
        p = { primerSkuId: sw.primerSkuId, netAreaSqft: 0, rooms: new Set(), wallIds: new Set() }
        primerAgg.set(sw.primerSkuId, p)
      }
      p.netAreaSqft += netSqft
      for (const r of entry.rooms) p.rooms.add(r)
      for (const wid of entry.wallIds) p.wallIds.add(wid)
    }
  }

  const primerSchedule: PaintScheduleLine[] = []
  let pIdx = 1
  for (const [primerSkuId, p] of [...primerAgg.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const sku = resolveSku(primerSkuId, options?.customSkus)
    const isStainBlock = primerSkuId.includes('stain')
    const isMasonry = primerSkuId.includes('masonry')
    const coverage = isStainBlock || isMasonry ? 300 : 350
    const netSqft = round2(p.netAreaSqft)
    const gallonsExact = round2((netSqft / coverage) * 1.08)
    const baseOneGalUsd = round2((sku?.unitMaterialUsd ?? 24) * tierMult)
    const packs = computePaintPackBreakdown(gallonsExact, {
      unitOneGalUsd: baseOneGalUsd,
      fiveGalBulkDiscount,
    })
    const laborHours = round2(gallonsExact * (sku?.laborHrsPerUnit ?? 1.1))
    const laborUsd = round2(laborHours * laborRateUsd)
    primerSchedule.push({
      tag: `PRM-${String(pIdx).padStart(2, '0')}`,
      manufacturer: isStainBlock ? 'Zinsser / Kilz' : 'Sherwin-Williams',
      colorCode: isStainBlock ? 'Bulls Eye 1-2-3' : isMasonry ? 'Loxon Masonry' : 'PVA Drywall Primer',
      colorName: sku?.label ?? 'Drywall Sealer Primer',
      hex: '#F8FAFC',
      lrv: 94,
      surfaceRole: 'interior-wall-field',
      paintType: isStainBlock ? 'primer-stain-blocking' : isMasonry ? 'primer-masonry-bonding' : 'primer-pva',
      sheen: 'flat',
      ga214Level: 0,
      coats: 1,
      netAreaSqft: netSqft,
      linearFt: 0,
      coverageSqftPerGal: coverage,
      gallonsExact,
      packs,
      laborHours,
      materialUsd: packs.materialUsd,
      laborUsd,
      totalUsd: round2(packs.materialUsd + laborUsd),
      rooms: [...p.rooms].sort((a, b) => a.localeCompare(b)),
      wallIds: [...p.wallIds].sort((a, b) => a.localeCompare(b)),
    })
    pIdx += 1
  }

  // Evaluate sundries (caulk, painter's tape, drop cloths, roller covers, sash brushes, sandpaper)
  const totalPaintedAreaSqft = round2(
    totalInteriorWallSqft + totalCeilingSqft + totalExteriorBodySqft,
  )
  const sundriesEval =
    totalPaintedAreaSqft > 0
      ? calcPaintJob({
          netAreaSqft: totalPaintedAreaSqft,
          trimLf: totalTrimLf,
          openingCount: totalInteriorOpeningCount,
          includePrimer: false,
          qualityTier,
          laborRateUsd,
          customSkus: options?.customSkus,
        })
      : null
  const sundries = (sundriesEval?.lines ?? []).filter(
    (l) => l.ruleId !== 'topcoat' && l.ruleId !== 'primer' && l.ruleId !== 'trim-enamel',
  )

  const paintMaterialUsd = round2(schedule.reduce((s, l) => s + l.materialUsd, 0))
  const primerMaterialUsd = round2(primerSchedule.reduce((s, l) => s + l.materialUsd, 0))
  const sundriesMaterialUsd = round2(sundries.reduce((s, l) => s + l.materialUsd, 0))
  const sundriesLaborHours = round2(sundries.reduce((s, l) => s + l.laborHours, 0))
  const sundriesLaborUsd = round2(sundries.reduce((s, l) => s + l.laborUsd, 0))

  const totalPaintGallonsExact = round2(schedule.reduce((s, l) => s + l.gallonsExact, 0))
  const totalPrimerGallonsExact = round2(primerSchedule.reduce((s, l) => s + l.gallonsExact, 0))
  const totalPurchasedPaintGallons = schedule.reduce((s, l) => s + l.packs.purchasedGallons, 0)
  const totalPurchasedPrimerGallons = primerSchedule.reduce((s, l) => s + l.packs.purchasedGallons, 0)
  const totalFiveGalPails =
    schedule.reduce((s, l) => s + l.packs.fiveGalPails, 0) +
    primerSchedule.reduce((s, l) => s + l.packs.fiveGalPails, 0)
  const totalOneGalCans =
    schedule.reduce((s, l) => s + l.packs.oneGalCans, 0) +
    primerSchedule.reduce((s, l) => s + l.packs.oneGalCans, 0)

  const laborHours = round2(
    schedule.reduce((s, l) => s + l.laborHours, 0) +
      primerSchedule.reduce((s, l) => s + l.laborHours, 0) +
      sundriesLaborHours,
  )
  const laborUsd = round2(
    schedule.reduce((s, l) => s + l.laborUsd, 0) +
      primerSchedule.reduce((s, l) => s + l.laborUsd, 0) +
      sundriesLaborUsd,
  )
  const materialUsd = round2(paintMaterialUsd + primerMaterialUsd + sundriesMaterialUsd)

  const activeSwatches = [...swatchMap.values()].sort((a, b) => a.tag.localeCompare(b.tag))

  return {
    swatches: activeSwatches,
    rooms: roomAssignments,
    wallFaces: wallFaceCallouts,
    schedule,
    primerSchedule,
    sundries,
    totals: {
      netInteriorWallSqft: round2(totalInteriorWallSqft),
      netCeilingSqft: round2(totalCeilingSqft),
      netExteriorBodySqft: round2(totalExteriorBodySqft),
      totalTrimLf: round2(totalTrimLf),
      totalPaintGallonsExact,
      totalPrimerGallonsExact,
      totalPurchasedPaintGallons,
      totalPurchasedPrimerGallons,
      totalFiveGalPails,
      totalOneGalCans,
      paintMaterialUsd,
      primerMaterialUsd,
      sundriesMaterialUsd,
      materialUsd,
      laborHours,
      laborUsd,
      totalUsd: round2(materialUsd + laborUsd),
    },
  }
}
