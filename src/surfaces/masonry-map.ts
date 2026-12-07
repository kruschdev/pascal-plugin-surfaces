/**
 * Deterministic Automated Contractor Masonry & Veneer Map Compiler (`src/surfaces/masonry-map.ts`).
 *
 * Compiles any Pascal 3D scene graph (and optional explicit masonry zones & live veneer overrides) into:
 * - First-class Masonry & Veneer Zone Assignments (`MS-01..MS-08` across fireplace surrounds, raised hearths,
 *   chimney chases, foundation skirts, exterior wainscots, porch piers, accent walls, and site hardscape)
 * - Commercial Masonry Pack Rounding (`computeMasonryPackBreakdown`): flat boxes/crates, outside-corner LF boxes,
 *   `80 lb` polymer-modified / Type S mortar bags, `2.5 lb` galvanized diamond metal lath sheets, 2-layer Grade-D
 *   WRB rolls, `10 ft` J-weep screed tracks, exterior weep vents @ `24"` OC, breathable masonry sealer gallons,
 *   and hearth cap slab SF
 * - IRC Building Code Advisories (`IRC R703.8.2` adhered veneer `<= 15 psf` dead-load / structural ledger checks,
 *   `IRC R703.8.6` exterior weep vents & base drainage checks, `IRC R1001.11` hearth extension front/side minimums,
 *   and `IRC R1003.10` combustible mantel / trim clearance checks)
 * - Live Veneer Swap Delta (`compareMasonryZoneSwap`) for instant 3D viewer & `Sheet A9.02` cost/weight/pack deltas
 *
 * Pure framework-free TypeScript: zero `three`, `react`, `@pascal-app/*`, `next`, `node:*`, or `bun:*`.
 */

import { calcStoneVeneerJob } from './calculators'
import { getMaterialSku, type MaterialSku } from './catalog'
import { extractBuildingSurfaceAnatomy, type SurfaceWallAnalysis } from './geometry'
import { normalizeHexColor } from './paint-map'
import type { EvaluatedMaterialLine } from './recipes'
import { METERS_TO_FEET, SQM_TO_SQFT, type SceneNodeLike, type StoneVeneerKind, round2 } from './tables'

export type MasonryZoneRole =
  | 'fireplace-surround'
  | 'fireplace-hearth'
  | 'fireplace-chimney-chase'
  | 'foundation-skirt'
  | 'exterior-wainscot'
  | 'porch-pier'
  | 'accent-wall'
  | 'site-hardscape'

export type MasonryPattern =
  | 'dry-stack-ledgestone'
  | 'rubble-fieldstone'
  | 'honed-slab'
  | 'running-bond-brick'
  | 'whitewashed-thin-brick'
  | 'split-face-cmu'
  | 'ashlar-limestone'
  | 'full-bed-ledge'

export type MortarJointStyle =
  | 'dry-stack'
  | 'recessed'
  | 'buttered-slab'
  | 'concave'
  | 'overgrout-german-smear'
  | 'flush'
  | 'raked'

export type MasonryInstallationClass = 'adhered' | 'full-bed' | 'slab-cap'

export type MasonrySwatchSpec = {
  readonly tag: string
  readonly manufacturer: string
  readonly productName: string
  readonly hex: string
  readonly accentHex: string
  readonly mortarHex: string
  readonly veneerKind: StoneVeneerKind
  readonly pattern: MasonryPattern
  readonly mortarJoint: MortarJointStyle
  readonly installationClass: MasonryInstallationClass
  readonly depthMm: number
  readonly deadLoadPsf: number
  readonly wastePct: number
  readonly flatBoxSqft: number
  readonly cornerBoxLf: number
  readonly mortarSqftPer80LbBag: number
  readonly catalogFlatSkuId: string
  readonly catalogCornerSkuId: string | null
  readonly requiresLath: boolean
  readonly requiresStructuralLedger: boolean
  readonly requiresSealer: boolean
}

export type MasonryZoneInput = {
  readonly zoneId: string
  readonly label: string
  readonly zoneRole: MasonryZoneRole
  readonly tag?: string
  readonly isExterior?: boolean
  readonly roomId?: string | null
  readonly roomName?: string | null
  readonly levelId?: string | null
  readonly wallIds?: readonly string[]
  readonly netAreaSqft: number
  readonly outsideCornerLf?: number
  readonly baseWeepLf?: number
  readonly hasStructuralLedger?: boolean
  readonly hasWeepScreed?: boolean
  readonly hasWeepVents?: boolean
  /** Optional fireplace / hearth opening & clearance geometry (inches / sq ft) for IRC R1001.11 & R1003.10 checks. */
  readonly fireboxOpeningWidthIn?: number
  readonly fireboxOpeningHeightIn?: number
  readonly fireboxOpeningSqft?: number
  readonly hearthFrontExtensionIn?: number
  readonly hearthSideExtensionIn?: number
  readonly hearthThicknessIn?: number
  readonly mantelClearanceAboveOpeningIn?: number
  readonly mantelProjectionIn?: number
}

export type MasonryZoneOverride = {
  readonly tag?: string
  readonly label?: string
  readonly netAreaSqft?: number
  readonly outsideCornerLf?: number
  readonly baseWeepLf?: number
  readonly isExterior?: boolean
  readonly hasStructuralLedger?: boolean
  readonly hasWeepScreed?: boolean
  readonly hasWeepVents?: boolean
  readonly fireboxOpeningWidthIn?: number
  readonly fireboxOpeningHeightIn?: number
  readonly fireboxOpeningSqft?: number
  readonly hearthFrontExtensionIn?: number
  readonly hearthSideExtensionIn?: number
  readonly hearthThicknessIn?: number
  readonly mantelClearanceAboveOpeningIn?: number
  readonly mantelProjectionIn?: number
}

export type MasonryAdvisorySeverity = 'info' | 'warning' | 'error'

export type MasonryCodeAdvisory = {
  readonly id: string
  readonly codeSection: 'IRC R703.8.2' | 'IRC R703.8.6' | 'IRC R1001.11' | 'IRC R1003.10'
  readonly severity: MasonryAdvisorySeverity
  readonly zoneId: string
  readonly zoneLabel: string
  readonly tag: string
  readonly title: string
  readonly message: string
}

export type MasonryPackBreakdown = {
  readonly flatSqftWithWaste: number
  readonly flatBoxes: number
  readonly flatPurchasedSqft: number
  readonly cornerLfWithWaste: number
  readonly cornerBoxes: number
  readonly cornerPurchasedLf: number
  readonly mortar80LbBags: number
  readonly metalLathSheets: number
  readonly wrbGradeDRolls: number
  readonly weepScreed10FtLengths: number
  readonly weepVentsEach: number
  readonly sealerGallons: number
  readonly slabCapSqft: number
  readonly materialUsd: number
}

export type MasonryZoneAssignment = {
  readonly zoneId: string
  readonly label: string
  readonly zoneRole: MasonryZoneRole
  readonly tag: string
  readonly productName: string
  readonly hex: string
  readonly mortarHex: string
  readonly pattern: MasonryPattern
  readonly mortarJoint: MortarJointStyle
  readonly installationClass: MasonryInstallationClass
  readonly isExterior: boolean
  readonly roomId: string | null
  readonly roomName: string | null
  readonly levelId: string | null
  readonly wallIds: readonly string[]
  readonly netAreaSqft: number
  readonly outsideCornerLf: number
  readonly baseWeepLf: number
  readonly depthMm: number
  readonly deadLoadPsf: number
  readonly totalDeadLoadLbs: number
  readonly hasStructuralLedger: boolean
  readonly hasWeepScreed: boolean
  readonly hasWeepVents: boolean
  readonly fireboxOpeningSqft: number | null
  readonly hearthFrontExtensionIn: number | null
  readonly hearthSideExtensionIn: number | null
  readonly hearthThicknessIn: number | null
  readonly mantelClearanceAboveOpeningIn: number | null
  readonly mantelProjectionIn: number | null
  readonly packs: MasonryPackBreakdown
  readonly laborHours: number
  readonly materialUsd: number
  readonly laborUsd: number
  readonly totalUsd: number
  readonly advisoryIds: readonly string[]
}

export type MasonryScheduleLine = {
  readonly tag: string
  readonly manufacturer: string
  readonly productName: string
  readonly hex: string
  readonly accentHex: string
  readonly mortarHex: string
  readonly veneerKind: StoneVeneerKind
  readonly pattern: MasonryPattern
  readonly mortarJoint: MortarJointStyle
  readonly installationClass: MasonryInstallationClass
  readonly depthMm: number
  readonly deadLoadPsf: number
  readonly netAreaSqft: number
  readonly outsideCornerLf: number
  readonly baseWeepLf: number
  readonly totalDeadLoadLbs: number
  readonly packs: MasonryPackBreakdown
  readonly laborHours: number
  readonly materialUsd: number
  readonly laborUsd: number
  readonly totalUsd: number
  readonly zoneIds: readonly string[]
  readonly zoneLabels: readonly string[]
  readonly wallIds: readonly string[]
}

export type ContractorMasonryMapTotals = {
  readonly zoneCount: number
  readonly netFlatAreaSqft: number
  readonly netInteriorAreaSqft: number
  readonly netExteriorAreaSqft: number
  readonly netSlabCapSqft: number
  readonly totalOutsideCornerLf: number
  readonly totalBaseWeepLf: number
  readonly totalDeadLoadLbs: number
  readonly totalFlatBoxes: number
  readonly totalCornerBoxes: number
  readonly totalMortar80LbBags: number
  readonly totalMetalLathSheets: number
  readonly totalWrbGradeDRolls: number
  readonly totalWeepScreedLengths: number
  readonly totalWeepVents: number
  readonly totalSealerGallons: number
  readonly materialUsd: number
  readonly laborHours: number
  readonly laborUsd: number
  readonly totalUsd: number
  readonly warningCount: number
  readonly errorCount: number
}

export type CompileContractorMasonryMapOptions = {
  readonly swatches?: readonly Partial<MasonrySwatchSpec>[]
  readonly zones?: readonly MasonryZoneInput[]
  readonly zoneOverrides?: Readonly<Record<string, MasonryZoneOverride>>
  readonly autoExtractSceneZones?: boolean
  readonly includeExteriorWainscotFallback?: boolean
  readonly laborRateUsd?: number
  readonly applySealer?: boolean
  readonly customSkus?: Readonly<Record<string, MaterialSku>>
}

export type ContractorMasonryMap = {
  readonly swatches: readonly MasonrySwatchSpec[]
  readonly zones: readonly MasonryZoneAssignment[]
  readonly schedule: readonly MasonryScheduleLine[]
  readonly accessoryLines: readonly EvaluatedMaterialLine[]
  readonly advisories: readonly MasonryCodeAdvisory[]
  readonly totals: ContractorMasonryMapTotals
}

export type MasonrySwapDelta = {
  readonly zoneId: string
  readonly zoneLabel: string
  readonly fromTag: string
  readonly toTag: string
  readonly deltaMaterialUsd: number
  readonly deltaLaborUsd: number
  readonly deltaTotalUsd: number
  readonly deltaLaborHours: number
  readonly deltaDeadLoadPsf: number
  readonly deltaDeadLoadLbs: number
  readonly deltaMortar80LbBags: number
  readonly deltaFlatBoxes: number
  readonly deltaCornerBoxes: number
  readonly requiresStructuralLedgerChange: boolean
  readonly addedAdvisories: readonly MasonryCodeAdvisory[]
  readonly resolvedAdvisories: readonly MasonryCodeAdvisory[]
  readonly updatedMap: ContractorMasonryMap
}

export const DEFAULT_CONTRACTOR_MASONRY_SWATCHES: readonly MasonrySwatchSpec[] = [
  {
    tag: 'MS-01',
    manufacturer: 'Eldorado Stone',
    productName: 'Cultured Dry-Stack Ledgestone (Nordic Peak)',
    hex: '#8C857B',
    accentHex: '#A69E93',
    mortarHex: '#59544E',
    veneerKind: 'manufactured-stone-veneer',
    pattern: 'dry-stack-ledgestone',
    mortarJoint: 'dry-stack',
    installationClass: 'adhered',
    depthMm: 38,
    deadLoadPsf: 10.5,
    wastePct: 10,
    flatBoxSqft: 12,
    cornerBoxLf: 8,
    mortarSqftPer80LbBag: 22,
    catalogFlatSkuId: 'sv-msv-flats',
    catalogCornerSkuId: 'sv-corner-lf',
    requiresLath: true,
    requiresStructuralLedger: false,
    requiresSealer: true,
  },
  {
    tag: 'MS-02',
    manufacturer: 'Delgado Stone',
    productName: 'Natural Cut Fieldstone Thin Veneer',
    hex: '#7D7468',
    accentHex: '#9A8B78',
    mortarHex: '#6E685F',
    veneerKind: 'natural-thin-stone-veneer',
    pattern: 'rubble-fieldstone',
    mortarJoint: 'recessed',
    installationClass: 'adhered',
    depthMm: 44,
    deadLoadPsf: 13.5,
    wastePct: 12,
    flatBoxSqft: 10,
    cornerBoxLf: 8,
    mortarSqftPer80LbBag: 20,
    catalogFlatSkuId: 'sv-natural-thin',
    catalogCornerSkuId: 'sv-corner-lf',
    requiresLath: true,
    requiresStructuralLedger: false,
    requiresSealer: true,
  },
  {
    tag: 'MS-03',
    manufacturer: 'Indiana Limestone Co.',
    productName: 'Honed Indiana Limestone Hearth / Cap Slab',
    hex: '#CFC8BC',
    accentHex: '#DED8CE',
    mortarHex: '#B8B0A2',
    veneerKind: 'natural-thin-stone-veneer',
    pattern: 'honed-slab',
    mortarJoint: 'buttered-slab',
    installationClass: 'slab-cap',
    depthMm: 50,
    deadLoadPsf: 18.0,
    wastePct: 8,
    flatBoxSqft: 16,
    cornerBoxLf: 0,
    mortarSqftPer80LbBag: 35,
    catalogFlatSkuId: 'sl-granite-honed',
    catalogCornerSkuId: null,
    requiresLath: false,
    requiresStructuralLedger: false,
    requiresSealer: true,
  },
  {
    tag: 'MS-04',
    manufacturer: 'Glen-Gery',
    productName: 'Modular Clay Face Brick (Running Bond)',
    hex: '#9E4B3B',
    accentHex: '#7F392C',
    mortarHex: '#C2BCB2',
    veneerKind: 'clay-brick-veneer',
    pattern: 'running-bond-brick',
    mortarJoint: 'concave',
    installationClass: 'full-bed',
    depthMm: 92,
    deadLoadPsf: 39.0,
    wastePct: 8,
    flatBoxSqft: 40,
    cornerBoxLf: 10,
    mortarSqftPer80LbBag: 13,
    catalogFlatSkuId: 'sv-clay-brick',
    catalogCornerSkuId: 'sv-corner-lf',
    requiresLath: false,
    requiresStructuralLedger: true,
    requiresSealer: false,
  },
  {
    tag: 'MS-05',
    manufacturer: 'General Shale',
    productName: 'Whitewashed Thin Brick (German Smear)',
    hex: '#DFDAD2',
    accentHex: '#B98D79',
    mortarHex: '#EDEAE4',
    veneerKind: 'thin-brick-veneer',
    pattern: 'whitewashed-thin-brick',
    mortarJoint: 'overgrout-german-smear',
    installationClass: 'adhered',
    depthMm: 16,
    deadLoadPsf: 6.5,
    wastePct: 8,
    flatBoxSqft: 15,
    cornerBoxLf: 10,
    mortarSqftPer80LbBag: 24,
    catalogFlatSkuId: 'sv-thin-brick',
    catalogCornerSkuId: 'sv-corner-lf',
    requiresLath: true,
    requiresStructuralLedger: false,
    requiresSealer: true,
  },
  {
    tag: 'MS-06',
    manufacturer: 'Echelon Masonry',
    productName: 'Split-Face Architectural CMU Veneer',
    hex: '#9B9A96',
    accentHex: '#83827E',
    mortarHex: '#7A7975',
    veneerKind: 'cmu-split-face',
    pattern: 'split-face-cmu',
    mortarJoint: 'concave',
    installationClass: 'full-bed',
    depthMm: 194,
    deadLoadPsf: 42.0,
    wastePct: 7,
    flatBoxSqft: 32,
    cornerBoxLf: 0,
    mortarSqftPer80LbBag: 12,
    catalogFlatSkuId: 'sv-cmu-split',
    catalogCornerSkuId: null,
    requiresLath: false,
    requiresStructuralLedger: true,
    requiresSealer: true,
  },
  {
    tag: 'MS-07',
    manufacturer: 'Cultured Stone',
    productName: 'Cast Ashlar Limestone (Buff Coursed)',
    hex: '#C7B9A3',
    accentHex: '#B5A58D',
    mortarHex: '#D5CCB9',
    veneerKind: 'manufactured-stone-veneer',
    pattern: 'ashlar-limestone',
    mortarJoint: 'flush',
    installationClass: 'adhered',
    depthMm: 42,
    deadLoadPsf: 14.2,
    wastePct: 10,
    flatBoxSqft: 12,
    cornerBoxLf: 8,
    mortarSqftPer80LbBag: 21,
    catalogFlatSkuId: 'sv-natural-thin',
    catalogCornerSkuId: 'sv-corner-lf',
    requiresLath: true,
    requiresStructuralLedger: false,
    requiresSealer: true,
  },
  {
    tag: 'MS-08',
    manufacturer: 'Buechel Stone',
    productName: 'Full-Bed Natural Ledge Stone (Quarried Ridge)',
    hex: '#6C675E',
    accentHex: '#877F73',
    mortarHex: '#524E47',
    veneerKind: 'full-bed-natural-stone',
    pattern: 'full-bed-ledge',
    mortarJoint: 'raked',
    installationClass: 'full-bed',
    depthMm: 105,
    deadLoadPsf: 46.0,
    wastePct: 15,
    flatBoxSqft: 25,
    cornerBoxLf: 10,
    mortarSqftPer80LbBag: 11,
    catalogFlatSkuId: 'sv-full-bed-stone',
    catalogCornerSkuId: 'sv-corner-lf',
    requiresLath: false,
    requiresStructuralLedger: true,
    requiresSealer: true,
  },
]

const VALID_ZONE_ROLES: ReadonlySet<MasonryZoneRole> = new Set<MasonryZoneRole>([
  'fireplace-surround',
  'fireplace-hearth',
  'fireplace-chimney-chase',
  'foundation-skirt',
  'exterior-wainscot',
  'porch-pier',
  'accent-wall',
  'site-hardscape',
])

const VALID_PATTERNS: ReadonlySet<MasonryPattern> = new Set<MasonryPattern>([
  'dry-stack-ledgestone',
  'rubble-fieldstone',
  'honed-slab',
  'running-bond-brick',
  'whitewashed-thin-brick',
  'split-face-cmu',
  'ashlar-limestone',
  'full-bed-ledge',
])

const VALID_MORTAR_JOINTS: ReadonlySet<MortarJointStyle> = new Set<MortarJointStyle>([
  'dry-stack',
  'recessed',
  'buttered-slab',
  'concave',
  'overgrout-german-smear',
  'flush',
  'raked',
])

const VALID_VENEER_KINDS: ReadonlySet<StoneVeneerKind> = new Set<StoneVeneerKind>([
  'manufactured-stone-veneer',
  'natural-thin-stone-veneer',
  'full-bed-natural-stone',
  'thin-brick-veneer',
  'clay-brick-veneer',
  'cmu-split-face',
])

const VALID_INSTALL_CLASSES: ReadonlySet<MasonryInstallationClass> = new Set<MasonryInstallationClass>([
  'adhered',
  'full-bed',
  'slab-cap',
])

function isUnsafeObjectKey(k: string): boolean {
  const lower = k.toLowerCase()
  return lower === '__proto__' || lower === 'constructor' || lower === 'prototype'
}

function safeNonNeg(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback
}

function safePositiveOrNull(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null
}

function resolveSku(skuId: string, customSkus?: Readonly<Record<string, MaterialSku>>): MaterialSku | undefined {
  return getMaterialSku(skuId, customSkus)
}

function defaultTagForRole(role: MasonryZoneRole): string {
  switch (role) {
    case 'fireplace-hearth':
      return 'MS-03'
    case 'fireplace-surround':
    case 'fireplace-chimney-chase':
      return 'MS-01'
    case 'foundation-skirt':
    case 'exterior-wainscot':
      return 'MS-02'
    case 'porch-pier':
      return 'MS-07'
    case 'accent-wall':
      return 'MS-05'
    case 'site-hardscape':
      return 'MS-03'
  }
}

function defaultIsExteriorForRole(role: MasonryZoneRole): boolean {
  return (
    role === 'foundation-skirt' ||
    role === 'exterior-wainscot' ||
    role === 'porch-pier' ||
    role === 'site-hardscape'
  )
}

function mergeMasonrySwatchCatalog(overrides?: readonly Partial<MasonrySwatchSpec>[]): Map<string, MasonrySwatchSpec> {
  const byTag = new Map<string, MasonrySwatchSpec>()
  for (const base of DEFAULT_CONTRACTOR_MASONRY_SWATCHES) {
    byTag.set(base.tag, base)
  }
  if (!Array.isArray(overrides)) return byTag

  for (const ov of overrides) {
    if (!ov || typeof ov !== 'object' || typeof ov.tag !== 'string' || !ov.tag.trim()) continue
    const tag = ov.tag.trim().toUpperCase()
    if (isUnsafeObjectKey(tag)) continue
    const existing = byTag.get(tag) ?? DEFAULT_CONTRACTOR_MASONRY_SWATCHES[0]!
    const hex = normalizeHexColor(ov.hex ?? existing.hex, existing.hex)
    const accentHex = normalizeHexColor(ov.accentHex ?? existing.accentHex, existing.accentHex)
    const mortarHex = normalizeHexColor(ov.mortarHex ?? existing.mortarHex, existing.mortarHex)
    const veneerKind: StoneVeneerKind =
      typeof ov.veneerKind === 'string' && VALID_VENEER_KINDS.has(ov.veneerKind)
        ? ov.veneerKind
        : existing.veneerKind
    const pattern: MasonryPattern =
      typeof ov.pattern === 'string' && VALID_PATTERNS.has(ov.pattern) ? ov.pattern : existing.pattern
    const mortarJoint: MortarJointStyle =
      typeof ov.mortarJoint === 'string' && VALID_MORTAR_JOINTS.has(ov.mortarJoint)
        ? ov.mortarJoint
        : existing.mortarJoint
    const installationClass: MasonryInstallationClass =
      typeof ov.installationClass === 'string' && VALID_INSTALL_CLASSES.has(ov.installationClass)
        ? ov.installationClass
        : existing.installationClass

    byTag.set(tag, {
      tag,
      manufacturer:
        typeof ov.manufacturer === 'string' && ov.manufacturer.trim()
          ? ov.manufacturer.trim()
          : existing.manufacturer,
      productName:
        typeof ov.productName === 'string' && ov.productName.trim()
          ? ov.productName.trim()
          : existing.productName,
      hex,
      accentHex,
      mortarHex,
      veneerKind,
      pattern,
      mortarJoint,
      installationClass,
      depthMm: Math.max(8, round2(safeNonNeg(ov.depthMm, existing.depthMm))),
      deadLoadPsf: Math.max(1, round2(safeNonNeg(ov.deadLoadPsf, existing.deadLoadPsf))),
      wastePct: Math.min(35, Math.max(0, round2(safeNonNeg(ov.wastePct, existing.wastePct)))),
      flatBoxSqft: Math.max(1, round2(safeNonNeg(ov.flatBoxSqft, existing.flatBoxSqft))),
      cornerBoxLf: round2(safeNonNeg(ov.cornerBoxLf, existing.cornerBoxLf)),
      mortarSqftPer80LbBag: Math.max(
        5,
        round2(safeNonNeg(ov.mortarSqftPer80LbBag, existing.mortarSqftPer80LbBag)),
      ),
      catalogFlatSkuId:
        typeof ov.catalogFlatSkuId === 'string' && ov.catalogFlatSkuId.trim()
          ? ov.catalogFlatSkuId.trim()
          : existing.catalogFlatSkuId,
      catalogCornerSkuId:
        ov.catalogCornerSkuId === null
          ? null
          : typeof ov.catalogCornerSkuId === 'string' && ov.catalogCornerSkuId.trim()
            ? ov.catalogCornerSkuId.trim()
            : existing.catalogCornerSkuId,
      requiresLath: typeof ov.requiresLath === 'boolean' ? ov.requiresLath : existing.requiresLath,
      requiresStructuralLedger:
        typeof ov.requiresStructuralLedger === 'boolean'
          ? ov.requiresStructuralLedger
          : existing.requiresStructuralLedger,
      requiresSealer: typeof ov.requiresSealer === 'boolean' ? ov.requiresSealer : existing.requiresSealer,
    })
  }
  return byTag
}

export function computeMasonryPackBreakdown(params: {
  readonly swatch: MasonrySwatchSpec
  readonly netAreaSqft: number
  readonly exteriorAreaSqft?: number
  readonly outsideCornerLf?: number
  readonly baseWeepLf?: number
  readonly isExterior?: boolean
  readonly applySealer?: boolean
  readonly customSkus?: Readonly<Record<string, MaterialSku>>
}): MasonryPackBreakdown {
  const sw = params.swatch
  const netArea = safeNonNeg(params.netAreaSqft, 0)
  const cornerLf = safeNonNeg(params.outsideCornerLf, 0)
  const baseWeepLf = safeNonNeg(params.baseWeepLf, 0)
  const isExt = params.isExterior === true
  const applySealer = params.applySealer !== false && sw.requiresSealer

  if (netArea <= 1e-6 && cornerLf <= 1e-6) {
    return {
      flatSqftWithWaste: 0,
      flatBoxes: 0,
      flatPurchasedSqft: 0,
      cornerLfWithWaste: 0,
      cornerBoxes: 0,
      cornerPurchasedLf: 0,
      mortar80LbBags: 0,
      metalLathSheets: 0,
      wrbGradeDRolls: 0,
      weepScreed10FtLengths: 0,
      weepVentsEach: 0,
      sealerGallons: 0,
      slabCapSqft: 0,
      materialUsd: 0,
    }
  }

  const wasteMult = 1 + sw.wastePct / 100
  const isSlabCap = sw.installationClass === 'slab-cap'
  const canUseCorners = !isSlabCap && sw.catalogCornerSkuId !== null && sw.cornerBoxLf > 0 && cornerLf > 0

  // Deduct 0.75 sqft of flat veneer per LF of outside corner piece only when corner units exist
  const effectiveFlatNet = canUseCorners ? Math.max(0, netArea - cornerLf * 0.75) : netArea
  const flatSqftWithWaste = round2(effectiveFlatNet * wasteMult)
  const boxSizeSqft = Math.max(1, sw.flatBoxSqft)
  const flatBoxes =
    flatSqftWithWaste > 0 ? Math.ceil((flatSqftWithWaste - 1e-9) / boxSizeSqft) : 0
  const flatPurchasedSqft = isSlabCap ? flatSqftWithWaste : round2(flatBoxes * boxSizeSqft)
  const slabCapSqft = isSlabCap ? flatSqftWithWaste : 0

  const cornerLfWithWaste = canUseCorners ? round2(cornerLf * 1.08) : 0
  const cornerBoxes = canUseCorners ? Math.ceil((cornerLfWithWaste - 1e-9) / sw.cornerBoxLf) : 0
  const cornerPurchasedLf = canUseCorners ? round2(cornerBoxes * sw.cornerBoxLf) : 0

  const totalMortarCoverageSqft = flatSqftWithWaste + cornerLfWithWaste
  const mortar80LbBags =
    totalMortarCoverageSqft > 0
      ? Math.max(1, Math.ceil((totalMortarCoverageSqft - 1e-9) / Math.max(5, sw.mortarSqftPer80LbBag)))
      : 0

  // 2.5 lb galvanized diamond metal lath sheet = 27" x 96" = 18 sqft gross (~16.2 sqft net after laps)
  const metalLathSheets =
    sw.requiresLath && netArea > 0 ? Math.max(1, Math.ceil(((netArea * 1.1) - 1e-9) / 18)) : 0

  // 2-layer Grade-D asphalt-saturated building paper behind exterior adhered/full-bed masonry (~324 sqft/roll, 2 layers)
  const extArea = isExt ? safeNonNeg(params.exteriorAreaSqft, netArea) : 0
  const wrbGradeDRolls =
    isExt && !isSlabCap && extArea > 0 ? Math.max(1, Math.ceil(((extArea * 2.15) - 1e-9) / 324)) : 0

  // Foundation / base J-weep screed in 10-ft lengths for exterior adhered veneer
  const effectiveBaseLf =
    isExt && !isSlabCap
      ? baseWeepLf > 0
        ? baseWeepLf
        : extArea > 0
          ? round2(Math.max(4, Math.sqrt(extArea) * 1.5))
          : 0
      : 0
  const weepScreed10FtLengths =
    isExt && sw.installationClass === 'adhered' && effectiveBaseLf > 0
      ? Math.max(1, Math.ceil(((effectiveBaseLf * 1.08) - 1e-9) / 10))
      : 0

  // IRC R703.8.6 exterior cavity weep vents spaced max 24" (2 ft) on center along base flashing
  const weepVentsEach =
    isExt && sw.installationClass === 'full-bed' && effectiveBaseLf > 0
      ? Math.max(2, Math.ceil((effectiveBaseLf - 1e-9) / 2))
      : 0

  // Breathable siloxane masonry sealer (~150 sqft per gallon on porous stone/thin-brick)
  const sealerGallons =
    applySealer && netArea > 0 ? Math.max(1, Math.ceil(((netArea + cornerLf) - 1e-9) / 150)) : 0

  const flatSku = resolveSku(sw.catalogFlatSkuId, params.customSkus)
  const cornerSku = sw.catalogCornerSkuId ? resolveSku(sw.catalogCornerSkuId, params.customSkus) : undefined
  const mortarSku = resolveSku('sv-mortar-80lb', params.customSkus)
  const lathSku = resolveSku('sv-metal-lath', params.customSkus)
  const wrbSku = resolveSku('sv-grade-d-paper', params.customSkus)
  const screedSku = resolveSku('sv-weep-screed', params.customSkus)
  const ventSku = resolveSku('sv-weep-vent', params.customSkus)
  const sealerSku = resolveSku('sv-stone-sealer', params.customSkus)

  const flatUnitUsd = flatSku?.unitMaterialUsd ?? (isSlabCap ? 58 : 10.5)
  const cornerUnitUsd = cornerSku?.unitMaterialUsd ?? 14.5
  const mortarUnitUsd = mortarSku?.unitMaterialUsd ?? 16.5
  const lathUnitUsd = lathSku?.unitMaterialUsd ?? 14.0
  const wrbUnitUsd = wrbSku?.unitMaterialUsd ?? 42.0
  const screedUnitUsd = screedSku?.unitMaterialUsd ?? 11.5
  const ventUnitUsd = ventSku?.unitMaterialUsd ?? 1.85
  const sealerUnitUsd = sealerSku?.unitMaterialUsd ?? 46.0

  const materialUsd = round2(
    flatPurchasedSqft * flatUnitUsd +
      cornerPurchasedLf * cornerUnitUsd +
      mortar80LbBags * mortarUnitUsd +
      metalLathSheets * lathUnitUsd +
      wrbGradeDRolls * wrbUnitUsd +
      weepScreed10FtLengths * screedUnitUsd +
      weepVentsEach * ventUnitUsd +
      sealerGallons * sealerUnitUsd,
  )

  return {
    flatSqftWithWaste,
    flatBoxes,
    flatPurchasedSqft,
    cornerLfWithWaste,
    cornerBoxes,
    cornerPurchasedLf,
    mortar80LbBags,
    metalLathSheets,
    wrbGradeDRolls,
    weepScreed10FtLengths,
    weepVentsEach,
    sealerGallons,
    slabCapSqft,
    materialUsd,
  }
}

function computeZoneLaborHours(
  sw: MasonrySwatchSpec,
  packs: MasonryPackBreakdown,
  customSkus?: Readonly<Record<string, MaterialSku>>,
): number {
  const flatSku = resolveSku(sw.catalogFlatSkuId, customSkus)
  const cornerSku = sw.catalogCornerSkuId ? resolveSku(sw.catalogCornerSkuId, customSkus) : undefined
  const lathSku = resolveSku('sv-metal-lath', customSkus)
  const wrbSku = resolveSku('sv-grade-d-paper', customSkus)
  const screedSku = resolveSku('sv-weep-screed', customSkus)
  const sealerSku = resolveSku('sv-stone-sealer', customSkus)

  const defaultFlatHrs =
    sw.installationClass === 'full-bed' ? 0.34 : sw.installationClass === 'slab-cap' ? 0.42 : 0.22
  const flatHrs = packs.flatSqftWithWaste * (flatSku?.laborHrsPerUnit ?? defaultFlatHrs)
  const cornerHrs = packs.cornerLfWithWaste * (cornerSku?.laborHrsPerUnit ?? 0.28)
  const lathHrs = packs.metalLathSheets * (lathSku?.laborHrsPerUnit ?? 0.35)
  const wrbHrs = packs.wrbGradeDRolls * (wrbSku?.laborHrsPerUnit ?? 0.75)
  const screedHrs = packs.weepScreed10FtLengths * (screedSku?.laborHrsPerUnit ?? 0.25)
  const sealerHrs = packs.sealerGallons * (sealerSku?.laborHrsPerUnit ?? 0.6)

  return round2(flatHrs + cornerHrs + lathHrs + wrbHrs + screedHrs + sealerHrs)
}

function inferTagFromText(text: string, role: MasonryZoneRole): string {
  const lower = text.toLowerCase()
  if (role === 'fireplace-hearth' || /limestone\s*slab|hearth\s*cap|honed\s*slab/.test(lower)) return 'MS-03'
  if (/german\s*smear|whitewash|thin\s*brick/.test(lower)) return 'MS-05'
  if (/clay\s*brick|face\s*brick|running\s*bond/.test(lower)) return 'MS-04'
  if (/cmu|split[-\s]*face/.test(lower)) return 'MS-06'
  if (/full[-\s]*bed/.test(lower)) return 'MS-08'
  if (/ashlar|cast\s*stone|cast\s*limestone/.test(lower)) return 'MS-07'
  if (/fieldstone|rubble/.test(lower)) return 'MS-02'
  if (/ledgestone|dry[-\s]*stack|cultured/.test(lower)) return 'MS-01'
  return defaultTagForRole(role)
}

function extractNodeAreaSqft(rec: Record<string, unknown>, fallbackSqft: number): number {
  const explicitSqft =
    safePositiveOrNull(rec.netAreaSqft) ?? safePositiveOrNull(rec.areaSqft) ?? safePositiveOrNull(rec.sqft)
  if (explicitSqft !== null && explicitSqft > 0) return round2(explicitSqft)

  const explicitSqm = safePositiveOrNull(rec.areaSqm) ?? safePositiveOrNull(rec.surfaceAreaSqm)
  if (explicitSqm !== null && explicitSqm > 0) return round2(explicitSqm * SQM_TO_SQFT)

  const wM = safePositiveOrNull(rec.width) ?? safePositiveOrNull(rec.widthM)
  const hM = safePositiveOrNull(rec.height) ?? safePositiveOrNull(rec.heightM)
  const dM =
    safePositiveOrNull(rec.depth) ??
    safePositiveOrNull(rec.depthM) ??
    safePositiveOrNull(rec.length) ??
    safePositiveOrNull(rec.lengthM)

  if (wM !== null && dM !== null && hM !== null && wM > 0 && hM > 0) {
    const isHorizontal = hM < 0.25 && dM >= 0.25
    const sqm = isHorizontal ? wM * dM : wM * hM + 2 * dM * hM
    if (sqm > 0) return round2(sqm * SQM_TO_SQFT)
  } else if (wM !== null && hM !== null && wM > 0 && hM > 0) {
    return round2(wM * hM * SQM_TO_SQFT)
  } else if (hM === null && wM !== null && dM !== null && wM > 0 && dM > 0) {
    return round2(wM * dM * SQM_TO_SQFT)
  }
  return fallbackSqft
}

function autoExtractZonesFromScene(
  safeNodes: Readonly<Record<string, SceneNodeLike>>,
  walls: readonly SurfaceWallAnalysis[],
  includeExteriorWainscotFallback: boolean,
): MasonryZoneInput[] {
  const extracted: MasonryZoneInput[] = []
  const seenIds = new Set<string>()
  const wallById = new Map<string, SurfaceWallAnalysis>()
  for (const w of walls) wallById.set(w.id, w)
  const hasExplicitHearthNode = Object.values(safeNodes).some((n) => {
    if (!n || typeof n !== 'object') return false
    const r = n as Record<string, unknown>
    const nt = typeof r.type === 'string' ? r.type.trim() : ''
    const app = typeof r.application === 'string' ? r.application.trim() : ''
    const nm = typeof r.name === 'string' ? r.name : typeof r.label === 'string' ? r.label : ''
    return (nt === 'surfaces:counter-slab' && (app === 'hearth' || /hearth|fireplace/i.test(nm))) || /\bhearth\b/i.test(nt)
  })

  for (const nodeId of Object.keys(safeNodes)) {
    if (isUnsafeObjectKey(nodeId)) continue
    const node = safeNodes[nodeId]
    if (!node || typeof node !== 'object') continue
    const rec = node as Record<string, unknown>
    const nodeType = typeof rec.type === 'string' ? rec.type.trim() : ''
    const nodeKind = typeof rec.kind === 'string' ? rec.kind.trim() : ''
    const nodeName = typeof rec.name === 'string' ? rec.name.trim() : typeof rec.label === 'string' ? rec.label.trim() : ''
    const domain = typeof rec.domain === 'string' ? rec.domain.trim() : ''
    const application = typeof rec.application === 'string' ? rec.application.trim() : ''
    const finishText = [
      nodeType,
      nodeKind,
      nodeName,
      domain,
      application,
      typeof rec.wallFinish === 'string' ? rec.wallFinish : '',
      typeof rec.siding === 'string' ? rec.siding : '',
      typeof rec.sidingKind === 'string' ? rec.sidingKind : '',
      typeof rec.veneerKind === 'string' ? rec.veneerKind : '',
      typeof rec.masonryZoneRole === 'string' ? rec.masonryZoneRole : '',
    ].join(' ')

    // 1. Explicit `surfaces:wall-finish` (only when stone/brick/masonry) or `surfaces:stone-veneer` nodes
    const hasMasonryKeyword = /\b(stone|brick|masonry|veneer|cmu|ledgestone|fieldstone)\b/i.test(finishText)
    if (
      nodeType === 'surfaces:stone-veneer' ||
      domain === 'stone-veneer' ||
      (nodeType === 'surfaces:wall-finish' && (Boolean(rec.veneerKind) || hasMasonryKeyword)) ||
      (nodeType.startsWith('surfaces:') && nodeType !== 'surfaces:counter-slab' && hasMasonryKeyword)
    ) {
      const wallId = typeof rec.wallId === 'string' && rec.wallId.trim() ? rec.wallId.trim() : null
      const linkedWall = wallId ? wallById.get(wallId) : undefined
      const isExt =
        typeof rec.isExterior === 'boolean'
          ? rec.isExterior
          : linkedWall
            ? linkedWall.isExterior
            : /\b(exterior|facade|skirt|wainscot|foundation|porch|pier)\b/i.test(finishText)
      const roleRaw = typeof rec.masonryZoneRole === 'string' ? (rec.masonryZoneRole as MasonryZoneRole) : null
      const role: MasonryZoneRole =
        roleRaw && VALID_ZONE_ROLES.has(roleRaw)
          ? roleRaw
          : /chimney|chase/i.test(finishText)
            ? 'fireplace-chimney-chase'
            : /fireplace|surround/i.test(finishText)
              ? 'fireplace-surround'
              : /pier|column/i.test(finishText)
                ? 'porch-pier'
                : /skirt|foundation/i.test(finishText)
                  ? 'foundation-skirt'
                  : isExt
                    ? 'exterior-wainscot'
                    : 'accent-wall'

      const areaSqft = linkedWall
        ? linkedWall.netAreaSqft
        : extractNodeAreaSqft(rec, role === 'porch-pier' ? 36 : 85)
      if (areaSqft <= 0) continue

      const zoneId = `mz-${nodeId}`
      if (seenIds.has(zoneId)) continue
      seenIds.add(zoneId)
      const cornerLf = safeNonNeg(
        rec.outsideCornerLf ?? rec.cornerLf,
        linkedWall ? round2(linkedWall.heightFt) : round2(Math.sqrt(areaSqft) * 0.8),
      )
      const baseLf = safeNonNeg(
        rec.baseWeepLf,
        linkedWall ? linkedWall.lengthFt : isExt ? round2(Math.sqrt(areaSqft) * 1.4) : 0,
      )

      extracted.push({
        zoneId,
        label: nodeName || (linkedWall ? `Masonry Wall (${linkedWall.id})` : `Masonry Zone (${nodeId})`),
        zoneRole: role,
        tag:
          typeof rec.masonryTag === 'string' && rec.masonryTag.trim()
            ? rec.masonryTag.trim().toUpperCase()
            : inferTagFromText(finishText, role),
        isExterior: isExt,
        roomId: typeof rec.roomId === 'string' ? rec.roomId : linkedWall?.leftRoomId ?? null,
        roomName: typeof rec.roomName === 'string' ? rec.roomName : linkedWall?.leftRoomName ?? null,
        levelId: typeof rec.levelId === 'string' ? rec.levelId : linkedWall?.levelId ?? null,
        wallIds: wallId ? [wallId] : [],
        netAreaSqft: areaSqft,
        outsideCornerLf: cornerLf,
        baseWeepLf: baseLf,
        hasStructuralLedger: typeof rec.hasStructuralLedger === 'boolean' ? rec.hasStructuralLedger : undefined,
        hasWeepScreed: typeof rec.hasWeepScreed === 'boolean' ? rec.hasWeepScreed : undefined,
        hasWeepVents: typeof rec.hasWeepVents === 'boolean' ? rec.hasWeepVents : undefined,
      })
      continue
    }

    // 2. Hearth / Slab Cap nodes (`surfaces:counter-slab` with `application === 'hearth'` or hearth name)
    if (
      (nodeType === 'surfaces:counter-slab' &&
        (application === 'hearth' || /\b(hearth|fireplace)\b/i.test(finishText))) ||
      /\bhearth\b/i.test(`${nodeType} ${nodeKind} ${nodeName}`)
    ) {
      const areaSqft = extractNodeAreaSqft(rec, 14)
      if (areaSqft <= 0) continue
      const zoneId = `mz-${nodeId}`
      if (seenIds.has(zoneId)) continue
      seenIds.add(zoneId)

      extracted.push({
        zoneId,
        label: nodeName || 'Fireplace Raised Hearth Cap',
        zoneRole: 'fireplace-hearth',
        tag:
          typeof rec.masonryTag === 'string' && rec.masonryTag.trim()
            ? rec.masonryTag.trim().toUpperCase()
            : 'MS-03',
        isExterior: false,
        roomId: typeof rec.roomId === 'string' ? rec.roomId : null,
        roomName: typeof rec.roomName === 'string' ? rec.roomName : null,
        levelId: typeof rec.levelId === 'string' ? rec.levelId : null,
        wallIds: typeof rec.wallId === 'string' && rec.wallId.trim() ? [rec.wallId.trim()] : undefined,
        netAreaSqft: areaSqft,
        outsideCornerLf: 0,
        hearthFrontExtensionIn: safePositiveOrNull(rec.hearthFrontExtensionIn) ?? 20,
        hearthSideExtensionIn: safePositiveOrNull(rec.hearthSideExtensionIn) ?? 12,
        hearthThicknessIn: safePositiveOrNull(rec.hearthThicknessIn) ?? 2.25,
        fireboxOpeningWidthIn: safePositiveOrNull(rec.fireboxOpeningWidthIn) ?? 36,
        fireboxOpeningHeightIn: safePositiveOrNull(rec.fireboxOpeningHeightIn) ?? 28,
      })
      continue
    }

    // 3. Generic fireplace / chimney / masonry pier / flagstone items in 3D scene
    const combinedText = `${nodeType} ${nodeKind} ${nodeName}`
    if (/\b(fireplace|chimney|chase|masonry[-\s]*pier|mailbox[-\s]*pier|flagstone|patio[-\s]*stone)\b/i.test(combinedText)) {
      const isChimney = /\b(chimney|chase)\b/i.test(combinedText)
      const isPier = /\b(masonry[-\s]*pier|mailbox[-\s]*pier|pier)\b/i.test(combinedText)
      const isHardscape = /\b(flagstone|patio[-\s]*stone)\b/i.test(combinedText)
      const role: MasonryZoneRole = isChimney
        ? 'fireplace-chimney-chase'
        : isPier
          ? 'porch-pier'
          : isHardscape
            ? 'site-hardscape'
            : 'fireplace-surround'

      const fallbackArea =
        role === 'fireplace-surround' ? 78 : role === 'fireplace-chimney-chase' ? 110 : role === 'porch-pier' ? 28 : 96
      const areaSqft = extractNodeAreaSqft(rec, fallbackArea)
      const zoneId = `mz-${nodeId}`
      if (seenIds.has(zoneId)) continue
      seenIds.add(zoneId)

      const wMeters = safePositiveOrNull(rec.width) ?? safePositiveOrNull(rec.widthM)
      const hMeters = safePositiveOrNull(rec.height) ?? safePositiveOrNull(rec.heightM)
      const wFt = wMeters !== null && wMeters > 0 ? round2(wMeters * METERS_TO_FEET) : 6
      const hFt = hMeters !== null && hMeters > 0 ? round2(hMeters * METERS_TO_FEET) : 10

      extracted.push({
        zoneId,
        label:
          nodeName ||
          (role === 'fireplace-surround'
            ? 'Fireplace Masonry Surround'
            : role === 'fireplace-chimney-chase'
              ? 'Chimney Masonry Chase'
              : role === 'porch-pier'
                ? 'Masonry Porch / Entry Pier'
                : 'Site Stone Hardscape'),
        zoneRole: role,
        tag:
          typeof rec.masonryTag === 'string' && rec.masonryTag.trim()
            ? rec.masonryTag.trim().toUpperCase()
            : inferTagFromText(finishText, role),
        isExterior: defaultIsExteriorForRole(role) || isChimney,
        roomId: typeof rec.roomId === 'string' ? rec.roomId : null,
        roomName: typeof rec.roomName === 'string' ? rec.roomName : null,
        levelId: typeof rec.levelId === 'string' ? rec.levelId : null,
        wallIds: typeof rec.wallId === 'string' && rec.wallId.trim() ? [rec.wallId.trim()] : undefined,
        netAreaSqft: areaSqft,
        outsideCornerLf: role === 'site-hardscape' ? 0 : round2(hFt * 2),
        baseWeepLf: defaultIsExteriorForRole(role) || isChimney ? round2(wFt * 2) : 0,
        fireboxOpeningWidthIn:
          role === 'fireplace-surround' ? (safePositiveOrNull(rec.fireboxOpeningWidthIn) ?? 36) : undefined,
        fireboxOpeningHeightIn:
          role === 'fireplace-surround' ? (safePositiveOrNull(rec.fireboxOpeningHeightIn) ?? 28) : undefined,
        mantelClearanceAboveOpeningIn:
          role === 'fireplace-surround'
            ? (safePositiveOrNull(rec.mantelClearanceAboveOpeningIn) ?? 14)
            : undefined,
        mantelProjectionIn:
          role === 'fireplace-surround' ? (safePositiveOrNull(rec.mantelProjectionIn) ?? 8) : undefined,
      })

      // Auto-pair a limestone hearth cap zone when a fireplace item exists and no separate hearth node is in scene
      if (role === 'fireplace-surround' && !hasExplicitHearthNode) {
        const hearthId = `mz-${nodeId}-hearth`
        if (!seenIds.has(hearthId)) {
          seenIds.add(hearthId)
          extracted.push({
            zoneId: hearthId,
            label: `${nodeName || 'Fireplace'} Raised Hearth Cap`,
            zoneRole: 'fireplace-hearth',
            tag: 'MS-03',
            isExterior: false,
            roomId: typeof rec.roomId === 'string' ? rec.roomId : null,
            roomName: typeof rec.roomName === 'string' ? rec.roomName : null,
            levelId: typeof rec.levelId === 'string' ? rec.levelId : null,
            netAreaSqft: 14,
            outsideCornerLf: 0,
            fireboxOpeningWidthIn: safePositiveOrNull(rec.fireboxOpeningWidthIn) ?? 36,
            fireboxOpeningHeightIn: safePositiveOrNull(rec.fireboxOpeningHeightIn) ?? 28,
            hearthFrontExtensionIn: safePositiveOrNull(rec.hearthFrontExtensionIn) ?? 20,
            hearthSideExtensionIn: safePositiveOrNull(rec.hearthSideExtensionIn) ?? 12,
            hearthThicknessIn: safePositiveOrNull(rec.hearthThicknessIn) ?? 2.25,
          })
        }
      }
    }
  }

  // Optional exterior foundation skirt fallback derived from exterior wall perimeter (`2.0 ft` exposed stemwall skirt)
  if (extracted.length === 0 && includeExteriorWainscotFallback) {
    const extWalls = walls.filter((w) => w.isExterior && w.lengthFt > 0)
    const totalExtLengthFt = round2(extWalls.reduce((s, w) => s + w.lengthFt, 0))
    if (totalExtLengthFt > 0) {
      const skirtHeightFt = 2.0
      extracted.push({
        zoneId: 'mz-ext-foundation-skirt',
        label: 'Exterior Foundation Masonry Skirt',
        zoneRole: 'foundation-skirt',
        tag: 'MS-02',
        isExterior: true,
        wallIds: extWalls.map((w) => w.id),
        netAreaSqft: round2(totalExtLengthFt * skirtHeightFt),
        outsideCornerLf: round2(Math.max(4, extWalls.length) * skirtHeightFt),
        baseWeepLf: totalExtLengthFt,
        hasWeepScreed: true,
      })
    }
  }

  return extracted
}

function evaluateZoneAdvisories(params: {
  readonly zoneId: string
  readonly label: string
  readonly zoneRole: MasonryZoneRole
  readonly swatch: MasonrySwatchSpec
  readonly isExterior: boolean
  readonly netAreaSqft: number
  readonly baseWeepLf: number
  readonly hasStructuralLedger: boolean
  readonly hasWeepScreed: boolean
  readonly hasWeepVents: boolean
  readonly fireboxOpeningSqft: number | null
  readonly hearthFrontExtensionIn: number | null
  readonly hearthSideExtensionIn: number | null
  readonly hearthThicknessIn: number | null
  readonly mantelClearanceAboveOpeningIn: number | null
  readonly mantelProjectionIn: number | null
}): MasonryCodeAdvisory[] {
  const out: MasonryCodeAdvisory[] = []
  const sw = params.swatch

  // 1. IRC R703.8.2 — Dead Load & Structural Support / Ledger Check
  if (sw.installationClass === 'adhered' && sw.deadLoadPsf > 15) {
    out.push({
      id: `${params.zoneId}:R703.8.2:adhered-overweight`,
      codeSection: 'IRC R703.8.2',
      severity: 'error',
      zoneId: params.zoneId,
      zoneLabel: params.label,
      tag: sw.tag,
      title: 'Adhered Veneer Exceeds 15 psf Limit',
      message: `${sw.productName} weighs ${sw.deadLoadPsf} psf (> 15.0 psf max for adhered masonry veneer on wood/steel framing under IRC R703.8.2 / TMS 402). Provide engineered brick ledge / shelf angle or switch to <= 15 psf thin veneer.`,
    })
  } else if (
    sw.requiresStructuralLedger &&
    !params.hasStructuralLedger &&
    params.zoneRole !== 'site-hardscape' &&
    params.zoneRole !== 'fireplace-hearth'
  ) {
    out.push({
      id: `${params.zoneId}:R703.8.2:structural-ledger-required`,
      codeSection: 'IRC R703.8.2',
      severity: 'warning',
      zoneId: params.zoneId,
      zoneLabel: params.label,
      tag: sw.tag,
      title: 'Full-Bed Masonry Requires Structural Shelf Angle / Ledge',
      message: `${sw.productName} (${sw.deadLoadPsf} psf full-bed ${sw.veneerKind}) requires a concrete foundation brick ledge or galvanized steel lintel/shelf angle with corrosion-resistant adjustable wall ties @ 16"x24" OC per IRC R703.8.2.`,
    })
  }

  // 2. IRC R703.8.6 — Exterior Weep Screed / Cavity Drainage & Weep Vents @ 24" OC
  if (params.isExterior && sw.installationClass !== 'slab-cap' && params.netAreaSqft > 0) {
    if (sw.installationClass === 'full-bed' && !params.hasWeepVents) {
      out.push({
        id: `${params.zoneId}:R703.8.6:missing-weep-vents`,
        codeSection: 'IRC R703.8.6',
        severity: 'warning',
        zoneId: params.zoneId,
        zoneLabel: params.label,
        tag: sw.tag,
        title: 'Exterior Full-Bed Veneer Requires Weep Vents <= 33" OC (24" OC Spec)',
        message: `Provide through-wall base flashing, 1" min air space (or mortar-net drainage mat), and open-head/wick weep vents spaced max 24" OC along ${params.baseWeepLf} LF base per IRC R703.8.6.`,
      })
    } else if (sw.installationClass === 'adhered' && !params.hasWeepScreed) {
      out.push({
        id: `${params.zoneId}:R703.8.6:missing-weep-screed`,
        codeSection: 'IRC R703.8.6',
        severity: 'warning',
        zoneId: params.zoneId,
        zoneLabel: params.label,
        tag: sw.tag,
        title: 'Exterior Adhered Veneer Requires Corrosion-Resistant Weep Screed',
        message: `Install minimum 0.019" corrosion-resistant J-weep screed >= 4" above earth grade or >= 2" above paved surfaces over 2 layers of Grade-D WRB per IRC R703.8.6 / ASTM C1780.`,
      })
    }
  }

  // 3. IRC R1001.11 — Fireplace Hearth Extension Minimums (< 6 sq ft => 16" front / 8" side; >= 6 sq ft => 20" front / 12" side)
  if (
    params.zoneRole === 'fireplace-hearth' ||
    (params.zoneRole === 'fireplace-surround' &&
      (params.hearthFrontExtensionIn !== null || params.hearthSideExtensionIn !== null))
  ) {
    const openingSqft = params.fireboxOpeningSqft ?? 7.0
    const reqFrontIn = openingSqft >= 6 ? 20 : 16
    const reqSideIn = openingSqft >= 6 ? 12 : 8

    if (params.hearthFrontExtensionIn !== null && params.hearthFrontExtensionIn < reqFrontIn) {
      out.push({
        id: `${params.zoneId}:R1001.11:hearth-front-short`,
        codeSection: 'IRC R1001.11',
        severity: 'error',
        zoneId: params.zoneId,
        zoneLabel: params.label,
        tag: sw.tag,
        title: `Hearth Front Extension Below ${reqFrontIn}" Minimum`,
        message: `Firebox opening is ${round2(openingSqft)} sq ft (${openingSqft >= 6 ? '>= 6' : '< 6'} sq ft threshold): hearth front extension is ${params.hearthFrontExtensionIn}" but IRC R1001.11 mandates >= ${reqFrontIn}" in front of opening.`,
      })
    }
    if (params.hearthSideExtensionIn !== null && params.hearthSideExtensionIn < reqSideIn) {
      out.push({
        id: `${params.zoneId}:R1001.11:hearth-side-short`,
        codeSection: 'IRC R1001.11',
        severity: 'error',
        zoneId: params.zoneId,
        zoneLabel: params.label,
        tag: sw.tag,
        title: `Hearth Side Extension Below ${reqSideIn}" Minimum`,
        message: `Firebox opening is ${round2(openingSqft)} sq ft: hearth side extension is ${params.hearthSideExtensionIn}" but IRC R1001.11 mandates >= ${reqSideIn}" beyond each side of firebox opening.`,
      })
    }
    if (params.hearthThicknessIn !== null && params.hearthThicknessIn < 2) {
      out.push({
        id: `${params.zoneId}:R1001.11:hearth-thin`,
        codeSection: 'IRC R1001.11',
        severity: 'warning',
        zoneId: params.zoneId,
        zoneLabel: params.label,
        tag: sw.tag,
        title: 'Hearth Slab Thickness < 2.0"',
        message: `Hearth cap thickness (${params.hearthThicknessIn}") is under the 2.0" minimum non-combustible hearth extension thickness (IRC R1001.9 / R1001.11); verify listed refractory hearth subbase.`,
      })
    }
  }

  // 4. IRC R1003.10 / R1001.11 Exception 4 — Combustible Mantel & Trim Clearance Above Firebox Opening
  if (
    (params.zoneRole === 'fireplace-surround' || params.zoneRole === 'fireplace-hearth') &&
    params.mantelClearanceAboveOpeningIn !== null
  ) {
    const projIn = params.mantelProjectionIn ?? 1.5
    // IRC R1001.11 Exception 4: >= 6" clearance required; if projection > 1.5", >= 12" clearance required
    const minClearanceIn = projIn > 1.5 ? 12 : 6
    if (params.mantelClearanceAboveOpeningIn < minClearanceIn) {
      out.push({
        id: `${params.zoneId}:R1003.10:mantel-clearance`,
        codeSection: 'IRC R1003.10',
        severity: 'error',
        zoneId: params.zoneId,
        zoneLabel: params.label,
        tag: sw.tag,
        title: `Combustible Mantel Clearance Below ${minClearanceIn}" Minimum`,
        message: `Combustible mantel projects ${projIn}" and sits ${params.mantelClearanceAboveOpeningIn}" above firebox opening; IRC R1001.11 / R1003.10 requires >= ${minClearanceIn}" clearance above opening.`,
      })
    }
  }

  return out
}

type SwatchScheduleAccum = {
  swatch: MasonrySwatchSpec
  netAreaSqft: number
  exteriorAreaSqft: number
  outsideCornerLf: number
  baseWeepLf: number
  totalDeadLoadLbs: number
  isAnyExterior: boolean
  zoneIds: Set<string>
  zoneLabels: Set<string>
  wallIds: Set<string>
}

export function compileContractorMasonryMap(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  options?: CompileContractorMasonryMapOptions,
): ContractorMasonryMap {
  const safeNodes: Record<string, SceneNodeLike> = {}
  if (nodes && typeof nodes === 'object') {
    for (const [k, v] of Object.entries(nodes)) {
      if (isUnsafeObjectKey(k)) continue
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        safeNodes[k] = v
      }
    }
  }

  const anatomy = extractBuildingSurfaceAnatomy(safeNodes)
  const swatchMap = mergeMasonrySwatchCatalog(options?.swatches)
  const laborRateUsd = safeNonNeg(options?.laborRateUsd, 75) > 0 ? safeNonNeg(options?.laborRateUsd, 75) : 75
  const applySealer = options?.applySealer !== false
  const autoExtract = options?.autoExtractSceneZones !== false

  const rawZones: MasonryZoneInput[] = []
  const seenZoneIds = new Set<string>()

  if (Array.isArray(options?.zones)) {
    for (const z of options.zones) {
      if (!z || typeof z !== 'object' || typeof z.zoneId !== 'string' || !z.zoneId.trim()) continue
      const zid = z.zoneId.trim()
      if (isUnsafeObjectKey(zid) || seenZoneIds.has(zid)) continue
      seenZoneIds.add(zid)
      rawZones.push(z)
    }
  }

  if (autoExtract) {
    const autoZones = autoExtractZonesFromScene(
      safeNodes,
      anatomy.walls,
      options?.includeExteriorWainscotFallback === true && rawZones.length === 0,
    )
    for (const z of autoZones) {
      if (seenZoneIds.has(z.zoneId)) continue
      seenZoneIds.add(z.zoneId)
      rawZones.push(z)
    }
  }

  const safeOverrides = options?.zoneOverrides
  const zoneAssignments: MasonryZoneAssignment[] = []
  const advisories: MasonryCodeAdvisory[] = []
  const scheduleAccum = new Map<string, SwatchScheduleAccum>()

  for (const input of rawZones) {
    const zoneId = input.zoneId.trim()
    const ov =
      safeOverrides &&
      typeof safeOverrides === 'object' &&
      !isUnsafeObjectKey(zoneId) &&
      Object.hasOwn(safeOverrides, zoneId)
        ? safeOverrides[zoneId]
        : undefined

    const zoneRole: MasonryZoneRole = VALID_ZONE_ROLES.has(input.zoneRole)
      ? input.zoneRole
      : 'accent-wall'
    const requestedTagRaw = ov?.tag ?? input.tag ?? defaultTagForRole(zoneRole)
    const requestedTag =
      typeof requestedTagRaw === 'string' && requestedTagRaw.trim()
        ? requestedTagRaw.trim().toUpperCase()
        : defaultTagForRole(zoneRole)
    const swatch =
      swatchMap.get(requestedTag) ??
      swatchMap.get(defaultTagForRole(zoneRole)) ??
      DEFAULT_CONTRACTOR_MASONRY_SWATCHES[0]!

    const label =
      typeof ov?.label === 'string' && ov.label.trim()
        ? ov.label.trim()
        : typeof input.label === 'string' && input.label.trim()
          ? input.label.trim()
          : zoneId
    const isExterior =
      typeof ov?.isExterior === 'boolean'
        ? ov.isExterior
        : typeof input.isExterior === 'boolean'
          ? input.isExterior
          : defaultIsExteriorForRole(zoneRole)

    const netAreaSqft = round2(safeNonNeg(ov?.netAreaSqft ?? input.netAreaSqft, 0))
    const outsideCornerLf = round2(safeNonNeg(ov?.outsideCornerLf ?? input.outsideCornerLf, 0))
    const defaultBaseLf =
      isExterior && swatch.installationClass !== 'slab-cap' && netAreaSqft > 0
        ? round2(Math.max(4, Math.sqrt(netAreaSqft) * 1.5))
        : 0
    const baseWeepLf = round2(safeNonNeg(ov?.baseWeepLf ?? input.baseWeepLf, defaultBaseLf))

    const hasStructuralLedger =
      typeof ov?.hasStructuralLedger === 'boolean'
        ? ov.hasStructuralLedger
        : typeof input.hasStructuralLedger === 'boolean'
          ? input.hasStructuralLedger
          : false

    const hasWeepScreed =
      typeof ov?.hasWeepScreed === 'boolean'
        ? ov.hasWeepScreed
        : typeof input.hasWeepScreed === 'boolean'
          ? input.hasWeepScreed
          : isExterior && swatch.installationClass === 'adhered'

    const hasWeepVents =
      typeof ov?.hasWeepVents === 'boolean'
        ? ov.hasWeepVents
        : typeof input.hasWeepVents === 'boolean'
          ? input.hasWeepVents
          : isExterior && swatch.installationClass === 'full-bed'

    const openWIn = safePositiveOrNull(ov?.fireboxOpeningWidthIn ?? input.fireboxOpeningWidthIn)
    const openHIn = safePositiveOrNull(ov?.fireboxOpeningHeightIn ?? input.fireboxOpeningHeightIn)
    const explicitOpenSqft = safePositiveOrNull(ov?.fireboxOpeningSqft ?? input.fireboxOpeningSqft)
    const fireboxOpeningSqft =
      explicitOpenSqft !== null
        ? round2(explicitOpenSqft)
        : openWIn !== null && openHIn !== null && openWIn > 0 && openHIn > 0
          ? round2((openWIn * openHIn) / 144)
          : null

    const hearthFrontExtensionIn = safePositiveOrNull(
      ov?.hearthFrontExtensionIn ?? input.hearthFrontExtensionIn,
    )
    const hearthSideExtensionIn = safePositiveOrNull(
      ov?.hearthSideExtensionIn ?? input.hearthSideExtensionIn,
    )
    const hearthThicknessIn = safePositiveOrNull(ov?.hearthThicknessIn ?? input.hearthThicknessIn)
    const mantelClearanceAboveOpeningIn = safePositiveOrNull(
      ov?.mantelClearanceAboveOpeningIn ?? input.mantelClearanceAboveOpeningIn,
    )
    const mantelProjectionIn = safePositiveOrNull(ov?.mantelProjectionIn ?? input.mantelProjectionIn)

    const packs = computeMasonryPackBreakdown({
      swatch,
      netAreaSqft,
      outsideCornerLf,
      baseWeepLf,
      isExterior,
      applySealer,
      customSkus: options?.customSkus,
    })

    const laborHours = computeZoneLaborHours(swatch, packs, options?.customSkus)
    const laborUsd = round2(laborHours * laborRateUsd)
    const materialUsd = packs.materialUsd
    const totalUsd = round2(materialUsd + laborUsd)
    const hasCornerUnits =
      swatch.installationClass !== 'slab-cap' && swatch.catalogCornerSkuId !== null && swatch.cornerBoxLf > 0
    const totalDeadLoadLbs = round2(
      (netAreaSqft + (hasCornerUnits ? outsideCornerLf * 0.5 : 0)) * swatch.deadLoadPsf,
    )

    const zoneAdvisories = evaluateZoneAdvisories({
      zoneId,
      label,
      zoneRole,
      swatch,
      isExterior,
      netAreaSqft,
      baseWeepLf,
      hasStructuralLedger,
      hasWeepScreed,
      hasWeepVents,
      fireboxOpeningSqft,
      hearthFrontExtensionIn,
      hearthSideExtensionIn,
      hearthThicknessIn,
      mantelClearanceAboveOpeningIn,
      mantelProjectionIn,
    })
    for (const adv of zoneAdvisories) advisories.push(adv)

    const cleanWallIds = Array.isArray(input.wallIds)
      ? input.wallIds.filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
      : []

    zoneAssignments.push({
      zoneId,
      label,
      zoneRole,
      tag: swatch.tag,
      productName: swatch.productName,
      hex: swatch.hex,
      mortarHex: swatch.mortarHex,
      pattern: swatch.pattern,
      mortarJoint: swatch.mortarJoint,
      installationClass: swatch.installationClass,
      isExterior,
      roomId: typeof input.roomId === 'string' ? input.roomId : null,
      roomName: typeof input.roomName === 'string' ? input.roomName : null,
      levelId: typeof input.levelId === 'string' ? input.levelId : null,
      wallIds: cleanWallIds,
      netAreaSqft,
      outsideCornerLf,
      baseWeepLf,
      depthMm: swatch.depthMm,
      deadLoadPsf: swatch.deadLoadPsf,
      totalDeadLoadLbs,
      hasStructuralLedger,
      hasWeepScreed,
      hasWeepVents,
      fireboxOpeningSqft,
      hearthFrontExtensionIn,
      hearthSideExtensionIn,
      hearthThicknessIn,
      mantelClearanceAboveOpeningIn,
      mantelProjectionIn,
      packs,
      laborHours,
      materialUsd,
      laborUsd,
      totalUsd,
      advisoryIds: zoneAdvisories.map((a) => a.id),
    })

    if (netAreaSqft > 0 || outsideCornerLf > 0) {
      let acc = scheduleAccum.get(swatch.tag)
      if (!acc) {
        acc = {
          swatch,
          netAreaSqft: 0,
          exteriorAreaSqft: 0,
          outsideCornerLf: 0,
          baseWeepLf: 0,
          totalDeadLoadLbs: 0,
          isAnyExterior: false,
          zoneIds: new Set<string>(),
          zoneLabels: new Set<string>(),
          wallIds: new Set<string>(),
        }
        scheduleAccum.set(swatch.tag, acc)
      }
      acc.netAreaSqft += netAreaSqft
      acc.outsideCornerLf += outsideCornerLf
      if (isExterior) {
        acc.exteriorAreaSqft += netAreaSqft
        const zoneEffectiveBaseLf =
          swatch.installationClass === 'slab-cap'
            ? 0
            : baseWeepLf > 0
              ? baseWeepLf
              : netAreaSqft > 0
                ? round2(Math.max(4, Math.sqrt(netAreaSqft) * 1.5))
                : 0
        acc.baseWeepLf += zoneEffectiveBaseLf
        acc.isAnyExterior = true
      }
      acc.totalDeadLoadLbs += totalDeadLoadLbs
      acc.zoneIds.add(zoneId)
      acc.zoneLabels.add(label)
      for (const wid of cleanWallIds) acc.wallIds.add(wid)
    }
  }

  // Consolidated Schedule Lines per Tag (`MS-01..MS-08`), pooling pack rounding across zones sharing the same veneer
  const schedule: MasonryScheduleLine[] = []
  const sortedTags = [...scheduleAccum.keys()].sort((a, b) => a.localeCompare(b))
  for (const tag of sortedTags) {
    const entry = scheduleAccum.get(tag)!
    const sw = entry.swatch
    const netSqft = round2(entry.netAreaSqft)
    const cornerLf = round2(entry.outsideCornerLf)
    const baseLf = round2(entry.baseWeepLf)

    const packs = computeMasonryPackBreakdown({
      swatch: sw,
      netAreaSqft: netSqft,
      exteriorAreaSqft: round2(entry.exteriorAreaSqft),
      outsideCornerLf: cornerLf,
      baseWeepLf: baseLf,
      isExterior: entry.isAnyExterior,
      applySealer,
      customSkus: options?.customSkus,
    })
    const laborHours = computeZoneLaborHours(sw, packs, options?.customSkus)
    const laborUsd = round2(laborHours * laborRateUsd)
    const totalUsd = round2(packs.materialUsd + laborUsd)

    schedule.push({
      tag: sw.tag,
      manufacturer: sw.manufacturer,
      productName: sw.productName,
      hex: sw.hex,
      accentHex: sw.accentHex,
      mortarHex: sw.mortarHex,
      veneerKind: sw.veneerKind,
      pattern: sw.pattern,
      mortarJoint: sw.mortarJoint,
      installationClass: sw.installationClass,
      depthMm: sw.depthMm,
      deadLoadPsf: sw.deadLoadPsf,
      netAreaSqft: netSqft,
      outsideCornerLf: cornerLf,
      baseWeepLf: baseLf,
      totalDeadLoadLbs: round2(entry.totalDeadLoadLbs),
      packs,
      laborHours,
      materialUsd: packs.materialUsd,
      laborUsd,
      totalUsd,
      zoneIds: [...entry.zoneIds].sort((a, b) => a.localeCompare(b)),
      zoneLabels: [...entry.zoneLabels].sort((a, b) => a.localeCompare(b)),
      wallIds: [...entry.wallIds].sort((a, b) => a.localeCompare(b)),
    })
  }

  // Evaluate canonical `calcStoneVeneerJob` accessory lines across non-slab veneer area for recipe parity
  const veneerZones = zoneAssignments.filter((z) => z.installationClass !== 'slab-cap' && z.netAreaSqft > 0)
  const totalVeneerSqft = round2(veneerZones.reduce((s, z) => s + z.netAreaSqft, 0))
  const totalVeneerCorners = round2(veneerZones.reduce((s, z) => s + z.outsideCornerLf, 0))
  const totalExtBaseLf = round2(
    veneerZones.filter((z) => z.isExterior).reduce((s, z) => s + z.baseWeepLf, 0),
  )
  const anyExtVeneer = veneerZones.some((z) => z.isExterior)
  const primarySwatch =
    schedule.find((s) => s.installationClass !== 'slab-cap') ?? null

  const stoneEval =
    totalVeneerSqft > 0
      ? calcStoneVeneerJob({
          netAreaSqft: totalVeneerSqft,
          perimeterLf: totalExtBaseLf > 0 ? totalExtBaseLf : undefined,
          cornerCount: totalVeneerCorners > 0 ? Math.max(1, Math.round(totalVeneerCorners / 8)) : 0,
          veneerKind: primarySwatch?.veneerKind ?? 'manufactured-stone-veneer',
          includeGradeDWrb: anyExtVeneer,
          includeWeepScreed: anyExtVeneer && totalExtBaseLf > 0,
          needsSealer: applySealer,
          laborRateUsd,
          customSkus: options?.customSkus,
        })
      : null

  const accessoryLines = (stoneEval?.lines ?? []).filter(
    (l) => l.ruleId !== 'stone-flats' && l.ruleId !== 'bricks' && l.ruleId !== 'veneer-flats' && l.ruleId !== 'veneer-corners',
  )

  const netFlatAreaSqft = round2(zoneAssignments.reduce((s, z) => s + z.netAreaSqft, 0))
  const netExteriorAreaSqft = round2(
    zoneAssignments.filter((z) => z.isExterior).reduce((s, z) => s + z.netAreaSqft, 0),
  )
  const netInteriorAreaSqft = round2(Math.max(0, netFlatAreaSqft - netExteriorAreaSqft))
  const netSlabCapSqft = round2(
    zoneAssignments
      .filter((z) => z.installationClass === 'slab-cap')
      .reduce((s, z) => s + z.netAreaSqft, 0),
  )
  const totalOutsideCornerLf = round2(zoneAssignments.reduce((s, z) => s + z.outsideCornerLf, 0))
  const totalBaseWeepLf = round2(zoneAssignments.reduce((s, z) => s + z.baseWeepLf, 0))
  const totalDeadLoadLbs = round2(zoneAssignments.reduce((s, z) => s + z.totalDeadLoadLbs, 0))

  const totalFlatBoxes = schedule.reduce((s, l) => s + l.packs.flatBoxes, 0)
  const totalCornerBoxes = schedule.reduce((s, l) => s + l.packs.cornerBoxes, 0)
  const totalMortar80LbBags = schedule.reduce((s, l) => s + l.packs.mortar80LbBags, 0)
  const totalMetalLathSheets = schedule.reduce((s, l) => s + l.packs.metalLathSheets, 0)
  const totalWrbGradeDRolls = schedule.reduce((s, l) => s + l.packs.wrbGradeDRolls, 0)
  const totalWeepScreedLengths = schedule.reduce((s, l) => s + l.packs.weepScreed10FtLengths, 0)
  const totalWeepVents = schedule.reduce((s, l) => s + l.packs.weepVentsEach, 0)
  const totalSealerGallons = schedule.reduce((s, l) => s + l.packs.sealerGallons, 0)

  const materialUsd = round2(schedule.reduce((s, l) => s + l.materialUsd, 0))
  const laborHours = round2(schedule.reduce((s, l) => s + l.laborHours, 0))
  const laborUsd = round2(schedule.reduce((s, l) => s + l.laborUsd, 0))
  const totalUsd = round2(materialUsd + laborUsd)

  const warningCount = advisories.filter((a) => a.severity === 'warning').length
  const errorCount = advisories.filter((a) => a.severity === 'error').length

  const activeSwatches = [...swatchMap.values()].sort((a, b) => a.tag.localeCompare(b.tag))

  return {
    swatches: activeSwatches,
    zones: zoneAssignments,
    schedule,
    accessoryLines,
    advisories,
    totals: {
      zoneCount: zoneAssignments.length,
      netFlatAreaSqft,
      netInteriorAreaSqft,
      netExteriorAreaSqft,
      netSlabCapSqft,
      totalOutsideCornerLf,
      totalBaseWeepLf,
      totalDeadLoadLbs,
      totalFlatBoxes,
      totalCornerBoxes,
      totalMortar80LbBags,
      totalMetalLathSheets,
      totalWrbGradeDRolls,
      totalWeepScreedLengths,
      totalWeepVents,
      totalSealerGallons,
      materialUsd,
      laborHours,
      laborUsd,
      totalUsd,
      warningCount,
      errorCount,
    },
  }
}

/**
 * Live Zone Veneer Swap Calculator (`compareMasonryZoneSwap`).
 * Computes exact cost, labor, dead-load, commercial pack, and IRC code advisory deltas when
 * switching `zoneId` to `newTag` in the 3D Masonry Map HUD or `Sheet A9.02` interactive schedule.
 */
export function compareMasonryZoneSwap(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  zoneId: string,
  newTag: string,
  options?: CompileContractorMasonryMapOptions,
): MasonrySwapDelta {
  const cleanZoneId = typeof zoneId === 'string' ? zoneId.trim() : ''
  const cleanNewTag = typeof newTag === 'string' && newTag.trim() ? newTag.trim().toUpperCase() : 'MS-01'

  const baselineMap = compileContractorMasonryMap(nodes, options)
  const prevZone = baselineMap.zones.find((z) => z.zoneId === cleanZoneId)

  const mergedOverrides: Record<string, MasonryZoneOverride> = {}
  if (options?.zoneOverrides && typeof options.zoneOverrides === 'object') {
    for (const [k, v] of Object.entries(options.zoneOverrides)) {
      if (isUnsafeObjectKey(k) || !v) continue
      mergedOverrides[k] = v
    }
  }
  if (cleanZoneId && !isUnsafeObjectKey(cleanZoneId)) {
    const existingOv = mergedOverrides[cleanZoneId] ?? {}
    mergedOverrides[cleanZoneId] = {
      ...existingOv,
      tag: cleanNewTag,
    }
  }

  const updatedMap = compileContractorMasonryMap(nodes, {
    ...options,
    zoneOverrides: mergedOverrides,
  })
  const nextZone = updatedMap.zones.find((z) => z.zoneId === cleanZoneId)

  const prevAdvById = new Map<string, MasonryCodeAdvisory>()
  for (const a of baselineMap.advisories) prevAdvById.set(a.id, a)
  const nextAdvById = new Map<string, MasonryCodeAdvisory>()
  for (const a of updatedMap.advisories) nextAdvById.set(a.id, a)

  const addedAdvisories: MasonryCodeAdvisory[] = []
  for (const [id, adv] of nextAdvById) {
    if (!prevAdvById.has(id)) addedAdvisories.push(adv)
  }
  const resolvedAdvisories: MasonryCodeAdvisory[] = []
  for (const [id, adv] of prevAdvById) {
    if (!nextAdvById.has(id)) resolvedAdvisories.push(adv)
  }

  const prevSwatch = prevZone
    ? baselineMap.swatches.find((s) => s.tag === prevZone.tag)
    : undefined
  const nextSwatch = nextZone
    ? updatedMap.swatches.find((s) => s.tag === nextZone.tag)
    : undefined

  return {
    zoneId: cleanZoneId,
    zoneLabel: nextZone?.label ?? prevZone?.label ?? cleanZoneId,
    fromTag: prevZone?.tag ?? cleanNewTag,
    toTag: nextZone?.tag ?? cleanNewTag,
    deltaMaterialUsd: round2(updatedMap.totals.materialUsd - baselineMap.totals.materialUsd),
    deltaLaborUsd: round2(updatedMap.totals.laborUsd - baselineMap.totals.laborUsd),
    deltaTotalUsd: round2(updatedMap.totals.totalUsd - baselineMap.totals.totalUsd),
    deltaLaborHours: round2(updatedMap.totals.laborHours - baselineMap.totals.laborHours),
    deltaDeadLoadPsf: round2((nextZone?.deadLoadPsf ?? 0) - (prevZone?.deadLoadPsf ?? 0)),
    deltaDeadLoadLbs: round2(updatedMap.totals.totalDeadLoadLbs - baselineMap.totals.totalDeadLoadLbs),
    deltaMortar80LbBags: updatedMap.totals.totalMortar80LbBags - baselineMap.totals.totalMortar80LbBags,
    deltaFlatBoxes: updatedMap.totals.totalFlatBoxes - baselineMap.totals.totalFlatBoxes,
    deltaCornerBoxes: updatedMap.totals.totalCornerBoxes - baselineMap.totals.totalCornerBoxes,
    requiresStructuralLedgerChange:
      Boolean(prevSwatch?.requiresStructuralLedger) !== Boolean(nextSwatch?.requiresStructuralLedger),
    addedAdvisories,
    resolvedAdvisories,
    updatedMap,
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Spatial Graph & OpenCypher Ontology Compiler (HydraDB Ready)
// ─────────────────────────────────────────────────────────────────────────────

export type MasonrySpatialNodeKind =
  | 'MasonryZone'
  | 'MasonrySwatch'
  | 'HostWall'
  | 'Room'
  | 'MasonryPackSku'
  | 'IrcCodeRule'

export type MasonrySpatialEdgeKind =
  | 'HOSTED_ON'
  | 'CLAD_WITH'
  | 'REQUIRES_PACK'
  | 'REQUIRES_STRUCTURAL_LEDGER'
  | 'VIOLATES_CODE'

export type MasonrySpatialNode = {
  readonly id: string
  readonly kind: MasonrySpatialNodeKind
  readonly label: string
  readonly props: Readonly<Record<string, string | number | boolean | null>>
}

export type MasonrySpatialEdge = {
  readonly id: string
  readonly kind: MasonrySpatialEdgeKind
  readonly from: string
  readonly to: string
  readonly props: Readonly<Record<string, string | number | boolean | null>>
}

export type MasonrySpatialGraph = {
  readonly map: ContractorMasonryMap
  readonly nodes: readonly MasonrySpatialNode[]
  readonly edges: readonly MasonrySpatialEdge[]
  readonly summary: {
    readonly nodeCount: number
    readonly edgeCount: number
    readonly structuralLedgerEdgeCount: number
    readonly codeViolationEdgeCount: number
    readonly totalDeadLoadLbs: number
    readonly totalUsd: number
  }
}

export type MasonrySpatialGraphDiff = {
  readonly addedNodes: readonly string[]
  readonly removedNodes: readonly string[]
  readonly addedEdges: readonly MasonrySpatialEdge[]
  readonly removedEdges: readonly MasonrySpatialEdge[]
  readonly deltaTotalUsd: number
  readonly deltaDeadLoadLbs: number
  readonly deltaStructuralLedgerEdges: number
  readonly deltaCodeViolationEdges: number
}

const VALID_CYPHER_NODE_KINDS: ReadonlySet<MasonrySpatialNodeKind> = new Set<MasonrySpatialNodeKind>([
  'MasonryZone',
  'MasonrySwatch',
  'HostWall',
  'Room',
  'MasonryPackSku',
  'IrcCodeRule',
])

const VALID_CYPHER_EDGE_KINDS: ReadonlySet<MasonrySpatialEdgeKind> = new Set<MasonrySpatialEdgeKind>([
  'HOSTED_ON',
  'CLAD_WITH',
  'REQUIRES_PACK',
  'REQUIRES_STRUCTURAL_LEDGER',
  'VIOLATES_CODE',
])

function sanitizeCypherString(val: string): string {
  return val
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t')
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
}

function sanitizeCypherIdentifier(raw: string, fallbackPrefix = 'v'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_]/g, '_')
  if (!cleaned || /^[0-9]/.test(cleaned)) {
    return `${fallbackPrefix}_${cleaned}`
  }
  return cleaned
}

function formatCypherPropValue(val: string | number | boolean | null): string {
  if (val === null) return 'null'
  if (typeof val === 'boolean') return val ? 'true' : 'false'
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : '0'
  return `'${sanitizeCypherString(val)}'`
}

function formatCypherPropsMap(
  props: Readonly<Record<string, string | number | boolean | null>>,
): string {
  const entries: string[] = []
  const usedKeys = new Set<string>(['id', 'label'])
  const keys = Object.keys(props).sort((a, b) => a.localeCompare(b))
  for (const k of keys) {
    if (isUnsafeObjectKey(k)) continue
    const val = props[k]
    if (val === undefined || val === null) continue
    const baseKey = sanitizeCypherIdentifier(k, 'p')
    let propKey = baseKey
    let suffix = 1
    while (usedKeys.has(propKey)) {
      propKey = `${baseKey}_${suffix++}`
    }
    usedKeys.add(propKey)
    entries.push(`${propKey}: ${formatCypherPropValue(val)}`)
  }
  return entries.join(', ')
}

export function compileMasonrySpatialGraph(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  options?: CompileContractorMasonryMapOptions,
): MasonrySpatialGraph {
  const map = compileContractorMasonryMap(nodes, options)
  const swatchByTag = new Map<string, MasonrySwatchSpec>()
  for (const sw of map.swatches) {
    swatchByTag.set(sw.tag, sw)
  }
  const advisoryById = new Map<string, MasonryCodeAdvisory>()
  for (const adv of map.advisories) {
    advisoryById.set(adv.id, adv)
  }

  const nodeById = new Map<string, MasonrySpatialNode>()
  const edgeById = new Map<string, MasonrySpatialEdge>()

  const upsertNode = (node: MasonrySpatialNode): void => {
    if (!node.id || isUnsafeObjectKey(node.id)) return
    if (!nodeById.has(node.id)) {
      nodeById.set(node.id, node)
    }
  }

  const upsertEdge = (edge: MasonrySpatialEdge): void => {
    if (!edge.id || isUnsafeObjectKey(edge.id)) return
    if (!edgeById.has(edge.id)) {
      edgeById.set(edge.id, edge)
    }
  }

  const upsertPackSkuNode = (
    skuId: string,
    fallbackLabel: string,
    defaultUnit: string,
  ): string => {
    const nodeId = `sku:${skuId}`
    if (!nodeById.has(nodeId)) {
      const sku = resolveSku(skuId, options?.customSkus)
      upsertNode({
        id: nodeId,
        kind: 'MasonryPackSku',
        label: sku?.label ?? fallbackLabel,
        props: {
          skuId,
          unit: sku?.unit ?? defaultUnit,
          unitMaterialUsd: sku?.unitMaterialUsd ?? null,
        },
      })
    }
    return nodeId
  }

  for (const zone of map.zones) {
    const zoneNodeId = `masonry-zone:${zone.zoneId}`
    const swatch = swatchByTag.get(zone.tag)

    upsertNode({
      id: zoneNodeId,
      kind: 'MasonryZone',
      label: zone.label,
      props: {
        zoneId: zone.zoneId,
        zoneRole: zone.zoneRole,
        tag: zone.tag,
        installationClass: zone.installationClass,
        isExterior: zone.isExterior,
        levelId: zone.levelId,
        netAreaSqft: zone.netAreaSqft,
        outsideCornerLf: zone.outsideCornerLf,
        baseWeepLf: zone.baseWeepLf,
        deadLoadPsf: zone.deadLoadPsf,
        totalDeadLoadLbs: zone.totalDeadLoadLbs,
        hasStructuralLedger: zone.hasStructuralLedger,
        hasWeepScreed: zone.hasWeepScreed,
        hasWeepVents: zone.hasWeepVents,
        materialUsd: zone.materialUsd,
        laborHours: zone.laborHours,
        laborUsd: zone.laborUsd,
        totalUsd: zone.totalUsd,
      },
    })

    // 1. CLAD_WITH -> MasonrySwatch
    const swatchNodeId = `swatch:${zone.tag}`
    upsertNode({
      id: swatchNodeId,
      kind: 'MasonrySwatch',
      label: swatch ? `${swatch.tag} ${swatch.productName}` : `${zone.tag} ${zone.productName}`,
      props: {
        tag: zone.tag,
        manufacturer: swatch?.manufacturer ?? null,
        productName: swatch?.productName ?? zone.productName,
        hex: zone.hex,
        mortarHex: zone.mortarHex,
        veneerKind: swatch?.veneerKind ?? null,
        pattern: zone.pattern,
        mortarJoint: zone.mortarJoint,
        installationClass: zone.installationClass,
        depthMm: zone.depthMm,
        deadLoadPsf: zone.deadLoadPsf,
        requiresLath: swatch?.requiresLath ?? false,
        requiresStructuralLedger: swatch?.requiresStructuralLedger ?? false,
      },
    })

    upsertEdge({
      id: `edge:CLAD_WITH:${zoneNodeId}->${swatchNodeId}`,
      kind: 'CLAD_WITH',
      from: zoneNodeId,
      to: swatchNodeId,
      props: {
        tag: zone.tag,
        netAreaSqft: zone.netAreaSqft,
        deadLoadPsf: zone.deadLoadPsf,
      },
    })

    // 2. HOSTED_ON -> HostWall(s) and Room
    for (const rawWallId of zone.wallIds) {
      const cleanWallId = rawWallId.trim()
      if (!cleanWallId || isUnsafeObjectKey(cleanWallId)) continue
      const wallNodeId = `wall:${cleanWallId}`
      upsertNode({
        id: wallNodeId,
        kind: 'HostWall',
        label: `Host Wall (${cleanWallId})`,
        props: {
          wallId: cleanWallId,
          isExterior: zone.isExterior,
          levelId: zone.levelId,
        },
      })
      upsertEdge({
        id: `edge:HOSTED_ON:${zoneNodeId}->${wallNodeId}`,
        kind: 'HOSTED_ON',
        from: zoneNodeId,
        to: wallNodeId,
        props: {
          hostKind: 'wall',
          isExterior: zone.isExterior,
        },
      })
    }

    if (zone.roomId && zone.roomId.trim() && !isUnsafeObjectKey(zone.roomId.trim())) {
      const cleanRoomId = zone.roomId.trim()
      const roomNodeId = `room:${cleanRoomId}`
      upsertNode({
        id: roomNodeId,
        kind: 'Room',
        label: zone.roomName?.trim() || `Room (${cleanRoomId})`,
        props: {
          roomId: cleanRoomId,
          roomName: zone.roomName ?? null,
          levelId: zone.levelId,
        },
      })
      upsertEdge({
        id: `edge:HOSTED_ON:${zoneNodeId}->${roomNodeId}`,
        kind: 'HOSTED_ON',
        from: zoneNodeId,
        to: roomNodeId,
        props: {
          hostKind: 'room',
          isExterior: zone.isExterior,
        },
      })
    }

    // 3. REQUIRES_PACK -> MasonryPackSku (for all non-zero pack quantities)
    const p = zone.packs
    const flatSkuId = swatch?.catalogFlatSkuId ?? 'sv-msv-flats'
    const cornerSkuId = swatch?.catalogCornerSkuId ?? 'sv-corner-lf'

    const packSpecs: readonly {
      readonly packField: string
      readonly skuId: string
      readonly fallbackLabel: string
      readonly unit: string
      readonly qty: number
      readonly purchasedQty: number
    }[] = [
      {
        packField: 'flatBoxes',
        skuId: flatSkuId,
        fallbackLabel: `${zone.productName} (Flats)`,
        unit: 'box',
        qty: p.flatBoxes,
        purchasedQty: p.flatPurchasedSqft,
      },
      {
        packField: 'cornerBoxes',
        skuId: cornerSkuId,
        fallbackLabel: 'Masonry Outside Corner Veneer',
        unit: 'box',
        qty: p.cornerBoxes,
        purchasedQty: p.cornerPurchasedLf,
      },
      {
        packField: 'mortar80LbBags',
        skuId: 'sv-mortar-80lb',
        fallbackLabel: '80 lb Polymer-Modified / Type S Veneer Mortar',
        unit: 'bag',
        qty: p.mortar80LbBags,
        purchasedQty: p.mortar80LbBags,
      },
      {
        packField: 'metalLathSheets',
        skuId: 'sv-metal-lath',
        fallbackLabel: '2.5 lb Galvanized Diamond Metal Lath Sheet (27"x96")',
        unit: 'sheet',
        qty: p.metalLathSheets,
        purchasedQty: p.metalLathSheets,
      },
      {
        packField: 'wrbGradeDRolls',
        skuId: 'sv-grade-d-paper',
        fallbackLabel: '2-Layer Grade-D Asphalt WRB Building Paper Roll',
        unit: 'roll',
        qty: p.wrbGradeDRolls,
        purchasedQty: p.wrbGradeDRolls,
      },
      {
        packField: 'weepScreed10FtLengths',
        skuId: 'sv-weep-screed',
        fallbackLabel: 'Corrosion-Resistant J-Weep Screed (10 ft)',
        unit: 'length',
        qty: p.weepScreed10FtLengths,
        purchasedQty: p.weepScreed10FtLengths * 10,
      },
      {
        packField: 'weepVentsEach',
        skuId: 'sv-weep-vent',
        fallbackLabel: 'Exterior Masonry Cavity Weep Vent',
        unit: 'each',
        qty: p.weepVentsEach,
        purchasedQty: p.weepVentsEach,
      },
      {
        packField: 'sealerGallons',
        skuId: 'sv-stone-sealer',
        fallbackLabel: 'Breathable Siloxane Masonry Sealer',
        unit: 'gallon',
        qty: p.sealerGallons,
        purchasedQty: p.sealerGallons,
      },
      {
        packField: 'slabCapSqft',
        skuId: `${flatSkuId}:slab-cap`,
        fallbackLabel: `${zone.productName} (Hearth / Slab Cap SF)`,
        unit: 'sqft',
        qty: p.slabCapSqft,
        purchasedQty: p.slabCapSqft,
      },
    ]

    for (const item of packSpecs) {
      if (item.qty <= 0) continue
      const skuNodeId = upsertPackSkuNode(item.skuId, item.fallbackLabel, item.unit)
      upsertEdge({
        id: `edge:REQUIRES_PACK:${zoneNodeId}->${skuNodeId}:${item.packField}`,
        kind: 'REQUIRES_PACK',
        from: zoneNodeId,
        to: skuNodeId,
        props: {
          packField: item.packField,
          quantity: item.qty,
          purchasedQuantity: item.purchasedQty,
          unit: item.unit,
        },
      })
    }

    // 4. REQUIRES_STRUCTURAL_LEDGER -> primary HostWall or 'structural:foundation-ledger'
    const needsStructuralLedger =
      Boolean(swatch?.requiresStructuralLedger) || (swatch?.deadLoadPsf ?? zone.deadLoadPsf) > 15
    if (needsStructuralLedger) {
      const primaryWallId = zone.wallIds.find((w) => w.trim().length > 0 && !isUnsafeObjectKey(w.trim()))
      let ledgerTargetId: string
      if (primaryWallId) {
        const cleanWallId = primaryWallId.trim()
        ledgerTargetId = `wall:${cleanWallId}`
        upsertNode({
          id: ledgerTargetId,
          kind: 'HostWall',
          label: `Host Wall (${cleanWallId})`,
          props: {
            wallId: cleanWallId,
            isExterior: zone.isExterior,
            levelId: zone.levelId,
          },
        })
      } else {
        ledgerTargetId = 'structural:foundation-ledger'
        upsertNode({
          id: ledgerTargetId,
          kind: 'HostWall',
          label: 'Structural Foundation Brick Ledge / Steel Shelf Angle',
          props: {
            wallId: 'foundation-ledger',
            synthetic: true,
          },
        })
      }

      upsertEdge({
        id: `edge:REQUIRES_STRUCTURAL_LEDGER:${zoneNodeId}->${ledgerTargetId}`,
        kind: 'REQUIRES_STRUCTURAL_LEDGER',
        from: zoneNodeId,
        to: ledgerTargetId,
        props: {
          deadLoadPsf: zone.deadLoadPsf,
          totalDeadLoadLbs: zone.totalDeadLoadLbs,
          hasStructuralLedger: zone.hasStructuralLedger,
          installationClass: zone.installationClass,
        },
      })
    }

    // 5. VIOLATES_CODE -> IrcCodeRule for each advisory attached to the zone
    for (const advId of zone.advisoryIds) {
      const adv = advisoryById.get(advId)
      if (!adv) continue
      const ruleKey = adv.codeSection.replace(/\s+/g, '-')
      const ruleNodeId = `irc-rule:${ruleKey}`
      upsertNode({
        id: ruleNodeId,
        kind: 'IrcCodeRule',
        label: adv.codeSection,
        props: {
          codeSection: adv.codeSection,
        },
      })
      upsertEdge({
        id: `edge:VIOLATES_CODE:${zoneNodeId}->${ruleNodeId}:${adv.id}`,
        kind: 'VIOLATES_CODE',
        from: zoneNodeId,
        to: ruleNodeId,
        props: {
          advisoryId: adv.id,
          codeSection: adv.codeSection,
          severity: adv.severity,
          title: adv.title,
          message: adv.message,
        },
      })
    }
  }

  const sortedNodes = [...nodeById.values()].sort((a, b) => a.id.localeCompare(b.id))
  const sortedEdges = [...edgeById.values()].sort((a, b) => a.id.localeCompare(b.id))

  const structuralLedgerEdgeCount = sortedEdges.filter(
    (e) => e.kind === 'REQUIRES_STRUCTURAL_LEDGER',
  ).length
  const codeViolationEdgeCount = sortedEdges.filter((e) => e.kind === 'VIOLATES_CODE').length

  return {
    map,
    nodes: sortedNodes,
    edges: sortedEdges,
    summary: {
      nodeCount: sortedNodes.length,
      edgeCount: sortedEdges.length,
      structuralLedgerEdgeCount,
      codeViolationEdgeCount,
      totalDeadLoadLbs: map.totals.totalDeadLoadLbs,
      totalUsd: map.totals.totalUsd,
    },
  }
}

export function diffMasonrySpatialGraphs(
  before: MasonrySpatialGraph,
  after: MasonrySpatialGraph,
): MasonrySpatialGraphDiff {
  const beforeNodeIds = new Set<string>(before.nodes.map((n) => n.id))
  const afterNodeIds = new Set<string>(after.nodes.map((n) => n.id))

  const addedNodes = after.nodes
    .filter((n) => !beforeNodeIds.has(n.id))
    .map((n) => n.id)
    .sort((a, b) => a.localeCompare(b))
  const removedNodes = before.nodes
    .filter((n) => !afterNodeIds.has(n.id))
    .map((n) => n.id)
    .sort((a, b) => a.localeCompare(b))

  const beforeEdgeById = new Map<string, MasonrySpatialEdge>(before.edges.map((e) => [e.id, e]))
  const afterEdgeById = new Map<string, MasonrySpatialEdge>(after.edges.map((e) => [e.id, e]))
  const edgeChanged = (a: MasonrySpatialEdge, b: MasonrySpatialEdge): boolean =>
    a.kind !== b.kind ||
    a.from !== b.from ||
    a.to !== b.to ||
    formatCypherPropsMap(a.props) !== formatCypherPropsMap(b.props)

  const addedEdges = after.edges
    .filter((e) => !beforeEdgeById.has(e.id) || edgeChanged(beforeEdgeById.get(e.id)!, e))
    .sort((a, b) => a.id.localeCompare(b.id))
  const removedEdges = before.edges
    .filter((e) => !afterEdgeById.has(e.id) || edgeChanged(e, afterEdgeById.get(e.id)!))
    .sort((a, b) => a.id.localeCompare(b.id))

  return {
    addedNodes,
    removedNodes,
    addedEdges,
    removedEdges,
    deltaTotalUsd: round2(after.summary.totalUsd - before.summary.totalUsd),
    deltaDeadLoadLbs: round2(after.summary.totalDeadLoadLbs - before.summary.totalDeadLoadLbs),
    deltaStructuralLedgerEdges:
      after.summary.structuralLedgerEdgeCount - before.summary.structuralLedgerEdgeCount,
    deltaCodeViolationEdges:
      after.summary.codeViolationEdgeCount - before.summary.codeViolationEdgeCount,
  }
}

export function exportMasonryGraphCypher(graph: MasonrySpatialGraph): string {
  const lines: string[] = [
    '// Pascal Masonry & Veneer Spatial Graph — OpenCypher Export (HydraDB)',
    `// Nodes: ${graph.summary.nodeCount} | Edges: ${graph.summary.edgeCount} | Dead Load: ${graph.summary.totalDeadLoadLbs} lbs | Total: $${graph.summary.totalUsd}`,
  ]

  const labelById = new Map<string, MasonrySpatialNodeKind>()
  const sortedNodes = [...graph.nodes].sort((a, b) => a.id.localeCompare(b.id))
  for (let i = 0; i < sortedNodes.length; i++) {
    const node = sortedNodes[i]!
    const label: MasonrySpatialNodeKind = VALID_CYPHER_NODE_KINDS.has(node.kind)
      ? node.kind
      : 'MasonryZone'
    labelById.set(node.id, label)
    const alias = sanitizeCypherIdentifier(`n_${i}_${node.id}`, 'n')
    const extraProps = formatCypherPropsMap(node.props)
    const setProps = extraProps
      ? `label: ${formatCypherPropValue(node.label)}, ${extraProps}`
      : `label: ${formatCypherPropValue(node.label)}`
    lines.push(`MERGE (${alias}:${label} {id: ${formatCypherPropValue(node.id)}}) SET ${alias} += {${setProps}};`)
  }

  const sortedEdges = [...graph.edges].sort((a, b) => a.id.localeCompare(b.id))
  for (let i = 0; i < sortedEdges.length; i++) {
    const edge = sortedEdges[i]!
    const relType: MasonrySpatialEdgeKind = VALID_CYPHER_EDGE_KINDS.has(edge.kind)
      ? edge.kind
      : 'HOSTED_ON'
    const srcLabel = labelById.get(edge.from)
    const dstLabel = labelById.get(edge.to)
    const srcPattern = srcLabel ? `:${srcLabel}` : ''
    const dstPattern = dstLabel ? `:${dstLabel}` : ''
    const srcAlias = sanitizeCypherIdentifier(`src_${i}`, 'src')
    const dstAlias = sanitizeCypherIdentifier(`dst_${i}`, 'dst')
    const relAlias = sanitizeCypherIdentifier(`rel_${i}`, 'rel')
    const extraProps = formatCypherPropsMap(edge.props)
    const setClause = extraProps ? ` SET ${relAlias} += {${extraProps}}` : ''
    lines.push(
      `MATCH (${srcAlias}${srcPattern} {id: ${formatCypherPropValue(edge.from)}}), (${dstAlias}${dstPattern} {id: ${formatCypherPropValue(edge.to)}}) MERGE (${srcAlias})-[${relAlias}:${relType} {id: ${formatCypherPropValue(edge.id)}}]->(${dstAlias})${setClause};`,
    )
  }

  return lines.join('\n')
}
