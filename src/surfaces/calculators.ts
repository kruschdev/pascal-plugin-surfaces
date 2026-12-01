/**
 * All 15 Deterministic Surface Job Calculators (`src/surfaces/calculators.ts`).
 *
 * Ports every Rough-In calculator (`boardwise`, `brushwise`, `climacore/insulation`,
 * `frameup`, `stoneset`, `cabinet-counter-calculator`, `floorwise`, `tileset`, `ridgeline`)
 * onto the Declarative Job-Driven Material Recipe Engine (`evaluateSurfaceJob`) so every job
 * returns BOTH domain-specific summaries AND exact formula-backed `EvaluatedMaterialLine[]`.
 *
 * Pure framework-free TypeScript: zero `three`, `react`, `@pascal-app/*`, `next`, or `node:*`.
 */

import type { MaterialSku } from './catalog'
import {
  BUILTIN_SURFACE_RECIPES,
  type EvaluatedSurfaceJob,
  type MaterialRule,
  type MaterialRulePatch,
  type RecipeOverride,
  type SurfaceJobRecipe,
  evaluateSurfaceJob,
  getSurfaceRecipe,
} from './recipes'
import {
  CLIMATE_ZONE_SPECS,
  type CeilingSystemKind,
  type ClimateZone,
  type CounterApplication,
  type CounterEdgeProfile,
  DRYWALL_SCREWS_PER_SHEET,
  DRYWALL_SHEET_SQFT,
  type DeckingKind,
  type DrywallBoardKind,
  type DrywallFinishLevel,
  type DrywallSheetSize,
  type DrywallTexture,
  FLOORING_PATTERN_WASTE_MULT,
  type FlooringInstallMethod,
  type FlooringKind,
  type FlooringPattern,
  GA214_FINISH_SPECS,
  GROUT_SQFT_PER_25LB_BAG,
  type GroutKind,
  INSULATION_R_VALUE,
  type InsulationKind,
  PAINT_COVERAGE_SQFT_PER_GAL,
  PAINT_TIER_PRICE_MULTIPLIER,
  type PaintFinish,
  type PaintQualityTier,
  type PaintType,
  type PlasterKind,
  type RoofNailPattern,
  type RoofUnderlaymentKind,
  type RoofingKind,
  STONE_SLAB_SQFT_PER_RAW_SLAB,
  type SheathingKind,
  type SidingKind,
  type SoffitFasciaKind,
  type StoneSlabKind,
  type StoneVeneerKind,
  THINSET_SQFT_PER_50LB_BAG,
  type TileAreaKind,
  type TileMaterialKind,
  type TilePattern,
  type TileSizeKind,
  type TrimPackageKind,
  type VaporBarrierKind,
  WET_TILE_AREAS,
  type WallPanelingKind,
  type WrbKind,
  round2,
} from './tables'

export type SharedCalcOptions = {
  readonly laborRateUsd?: number
  readonly override?: RecipeOverride
  readonly customRecipes?: Readonly<Record<string, SurfaceJobRecipe>>
  readonly customSkus?: Readonly<Record<string, MaterialSku>>
}

function resolveRecipe(
  recipeId: string,
  customRecipes?: Readonly<Record<string, SurfaceJobRecipe>>,
): SurfaceJobRecipe {
  return getSurfaceRecipe(recipeId, customRecipes) ?? BUILTIN_SURFACE_RECIPES[recipeId]!
}

function mergeOverride(basePatches: readonly MaterialRulePatch[], user?: RecipeOverride, defaultWastePct?: number): RecipeOverride {
  const byId = new Map<string, MaterialRulePatch>()
  for (const p of basePatches) {
    const prev = byId.get(p.ruleId)
    byId.set(p.ruleId, prev ? { ...prev, ...p } : p)
  }
  const userPatches = Array.isArray(user?.rulePatches) ? user.rulePatches : []
  for (const p of userPatches) {
    if (!p || typeof p.ruleId !== 'string') continue
    const prev = byId.get(p.ruleId)
    byId.set(p.ruleId, prev ? { ...prev, ...p } : p)
  }
  const safeWaste =
    typeof user?.wastePct === 'number' && Number.isFinite(user.wastePct)
      ? Math.max(0, user.wastePct)
      : typeof defaultWastePct === 'number' && Number.isFinite(defaultWastePct)
        ? Math.max(0, defaultWastePct)
        : undefined
  return {
    wastePct: safeWaste,
    rulePatches: [...byId.values()],
    extraRules: Array.isArray(user?.extraRules) ? user.extraRules : undefined,
  }
}

// ═══════════════════════════════════════════════════════════
// 1. Drywall & GA-214 Finishes (BoardWise)
// ═══════════════════════════════════════════════════════════

export type DrywallJobInput = SharedCalcOptions & {
  readonly netAreaSqft: number
  readonly boardKind?: DrywallBoardKind
  readonly sheetSize?: DrywallSheetSize
  readonly finishLevel?: DrywallFinishLevel
  readonly texture?: DrywallTexture
  readonly studSpacing?: '16oc' | '24oc'
  readonly layers?: number
  readonly corners?: number
  readonly perimeterLf?: number
  readonly wastePct?: number
}

function drywallSheetSku(boardKind: DrywallBoardKind, sheetSize: DrywallSheetSize): string {
  if (boardKind === 'mold-resistant-1/2') return sheetSize === '4x12' ? 'dw-sheet-mold-4x12' : 'dw-sheet-mold-4x8'
  if (boardKind === 'fire-rated-type-x-5/8') return sheetSize === '4x12' ? 'dw-sheet-typex-4x12' : 'dw-sheet-typex-4x8'
  if (boardKind === 'ceiling-sag-resistant-5/8') return 'dw-sheet-sag-4x12'
  if (boardKind === 'soundproof-5/8') return 'dw-sheet-sound-4x8'
  if (boardKind === 'abuse-resistant-1/2') return 'dw-sheet-abuse-4x8'
  if (sheetSize === '4x10') return 'dw-sheet-half-4x10'
  if (sheetSize === '4x12') return 'dw-sheet-half-4x12'
  return 'dw-sheet-half-4x8'
}

export function calcDrywallJob(input: DrywallJobInput): EvaluatedSurfaceJob & {
  readonly sheets: number
  readonly layers: number
  readonly finishLevel: DrywallFinishLevel
  readonly finishLabel: string
} {
  const boardKind = input.boardKind ?? 'standard-1/2'
  const sheetSize = input.sheetSize ?? '4x8'
  const rawFinishLevel = input.finishLevel ?? 4
  const finishLevel: DrywallFinishLevel =
    typeof rawFinishLevel === 'number' && Object.hasOwn(GA214_FINISH_SPECS, rawFinishLevel)
      ? (rawFinishLevel as DrywallFinishLevel)
      : 4
  const texture: DrywallTexture = input.texture ?? 'smooth'
  const studSpacing: '16oc' | '24oc' = input.studSpacing === '24oc' ? '24oc' : '16oc'
  const layers =
    typeof input.layers === 'number' && Number.isFinite(input.layers)
      ? Math.max(1, Math.round(input.layers))
      : boardKind === 'fire-rated-type-x-5/8'
        ? 2
        : 1
  const ga = GA214_FINISH_SPECS[finishLevel]

  const recipeId =
    boardKind === 'fire-rated-type-x-5/8'
      ? 'drywall:fire-rated-type-x'
      : boardKind === 'mold-resistant-1/2'
        ? 'drywall:moisture-resistant'
        : boardKind === 'soundproof-5/8'
          ? 'drywall:soundproof-acoustic'
          : 'drywall:standard-interior'
  const recipe = resolveRecipe(recipeId, input.customRecipes)

  const patches: MaterialRulePatch[] = [
    { ruleId: 'sheets', skuId: drywallSheetSku(boardKind, sheetSize) },
    {
      ruleId: 'screws',
      skuId: typeof boardKind === 'string' && boardKind.includes('5/8') ? 'dw-screws-162-lb' : 'dw-screws-125-lb',
      factor: DRYWALL_SCREWS_PER_SHEET[studSpacing],
    },
  ]

  const safeArea = Number.isFinite(input.netAreaSqft) ? Math.max(0, input.netAreaSqft) : 0
  const evaluated = evaluateSurfaceJob({
    recipe,
    metrics: {
      netAreaSqft: safeArea,
      cornerCount: input.corners ?? (safeArea > 0 ? 4 : 0),
      perimeterLf: input.perimeterLf ?? (safeArea > 0 ? Math.ceil(Math.sqrt(safeArea) * 4) : 0),
    },
    ctx: {
      finishLevel,
      finishCompoundMult: ga.compoundMultiplier,
      finishTapeMult: ga.tapeMultiplier,
      layers,
      hasTexture: texture !== 'smooth' && texture !== 'level-5-skim',
      laborRateUsd: input.laborRateUsd,
    },
    override: mergeOverride(patches, input.override, input.wastePct),
    customSkus: input.customSkus,
  })

  const sheetLine = evaluated.lines.find((l) => l.ruleId === 'sheets')
  return {
    ...evaluated,
    sheets: sheetLine?.quantity ?? 0,
    layers,
    finishLevel,
    finishLabel: ga.label,
  }
}

// ═══════════════════════════════════════════════════════════
// 2. Paint & Coatings (BrushWise)
// ═══════════════════════════════════════════════════════════

export type PaintJobInput = SharedCalcOptions & {
  readonly netAreaSqft: number
  readonly paintType?: PaintType
  readonly finish?: PaintFinish
  readonly qualityTier?: PaintQualityTier
  readonly coats?: number
  readonly includePrimer?: boolean
  readonly trimLf?: number
  readonly openingCount?: number
  readonly isCeiling?: boolean
}

function paintTopcoatSku(paintType: PaintType, isCeiling: boolean, finish: PaintFinish): string {
  if (isCeiling && paintType === 'interior-latex' && finish === 'flat') return 'pt-ceiling-flat'
  switch (paintType) {
    case 'exterior-acrylic': return 'pt-exterior-acrylic'
    case 'enamel-alkyd-urethane': return 'pt-trim-enamel'
    case 'epoxy-2part': return 'pt-epoxy-2part'
    case 'wood-stain-poly': return 'pt-wood-stain'
    case 'elastomeric-stucco': return 'pt-elastomeric'
    case 'limewash-mineral': return 'pt-limewash'
    case 'primer-pva': return 'pt-primer-pva'
    case 'primer-stain-blocking': return 'pt-primer-stainblock'
    case 'primer-masonry-bonding': return 'pt-primer-masonry'
    default: return 'pt-interior-latex'
  }
}

export function calcPaintJob(input: PaintJobInput): EvaluatedSurfaceJob & {
  readonly paintGallons: number
  readonly primerGallons: number
  readonly coverageSqftPerGal: number
} {
  const paintType = typeof input.paintType === 'string' ? input.paintType : 'interior-latex'
  const isPrimerOnly = paintType.startsWith('primer-')
  const defaultFinish: PaintFinish = input.isCeiling ? 'flat' : 'eggshell'
  const finish: PaintFinish =
    typeof input.finish === 'string' && Object.hasOwn(PAINT_COVERAGE_SQFT_PER_GAL, input.finish)
      ? input.finish
      : defaultFinish
  const defaultCoats = input.isCeiling || isPrimerOnly ? 1 : 2
  const coats =
    typeof input.coats === 'number' && Number.isFinite(input.coats)
      ? Math.max(1, input.coats)
      : defaultCoats
  const includePrimer = isPrimerOnly ? false : (input.includePrimer ?? true)
  const tier: PaintQualityTier =
    typeof input.qualityTier === 'string' && Object.hasOwn(PAINT_TIER_PRICE_MULTIPLIER, input.qualityTier)
      ? input.qualityTier
      : 'mid-tier'
  const isExterior = paintType === 'exterior-acrylic' || paintType === 'elastomeric-stucco'
  const recipeId = isExterior ? 'paint:exterior-acrylic-system' : 'paint:interior-wall-system'
  const recipe = resolveRecipe(recipeId, input.customRecipes)

  const coverage =
    paintType === 'elastomeric-stucco'
      ? 120
      : paintType === 'enamel-alkyd-urethane'
        ? 150
        : paintType === 'epoxy-2part'
          ? 250
          : paintType === 'limewash-mineral' ||
              paintType === 'primer-stain-blocking' ||
              paintType === 'primer-masonry-bonding'
            ? 300
            : paintType === 'primer-pva' || paintType === 'wood-stain-poly'
              ? 350
              : (PAINT_COVERAGE_SQFT_PER_GAL[finish] ?? 375)

  const patches: MaterialRulePatch[] = [
    { ruleId: 'topcoat', skuId: paintTopcoatSku(paintType, Boolean(input.isCeiling), finish), coverageOverride: coverage },
  ]
  if (paintType === 'elastomeric-stucco' || paintType === 'limewash-mineral') {
    patches.push({ ruleId: 'primer', skuId: 'pt-primer-masonry' })
  }
  if (isPrimerOnly) {
    patches.push({ ruleId: 'trim-enamel', disabled: true })
  }

  const evaluated = evaluateSurfaceJob({
    recipe,
    metrics: {
      netAreaSqft: input.netAreaSqft,
      perimeterLf: input.trimLf ?? 0,
      openingCount: input.openingCount ?? 0,
    },
    ctx: {
      coats,
      includePrimer,
      priceMultiplier: PAINT_TIER_PRICE_MULTIPLIER[tier],
      laborRateUsd: input.laborRateUsd,
    },
    override: mergeOverride(patches, input.override),
    customSkus: input.customSkus,
  })

  const topLine = evaluated.lines.find((l) => l.ruleId === 'topcoat')
  const primerLine = evaluated.lines.find((l) => l.ruleId === 'primer')
  return {
    ...evaluated,
    paintGallons: isPrimerOnly ? 0 : (topLine?.quantity ?? 0),
    primerGallons: isPrimerOnly ? (topLine?.quantity ?? 0) : (primerLine?.quantity ?? 0),
    coverageSqftPerGal: coverage,
  }
}

// ═══════════════════════════════════════════════════════════
// 3. Insulation & Air Sealing (ClimaCore)
// ═══════════════════════════════════════════════════════════

export type InsulationJobInput = SharedCalcOptions & {
  readonly netAreaSqft: number
  readonly insulationKind?: InsulationKind
  readonly studSpacing?: '16oc' | '24oc'
  readonly perimeterLf?: number
  readonly openingCount?: number
  readonly exteriorBoxCount?: number
  readonly eaveBayCount?: number
  readonly thicknessIn?: number
  readonly vaporBarrier?: VaporBarrierKind
  readonly hasCrawlspace?: boolean
  readonly wastePct?: number
}

function insulationSkuFor(kind: InsulationKind, studSpacing: '16oc' | '24oc'): { skuId: string; recipeId: string; coverageOverride?: number } {
  const is24 = studSpacing === '24oc'
  switch (kind) {
    case 'fiberglass-batt-r13': return { skuId: is24 ? 'ins-batt-r13-23' : 'ins-batt-r13-15', recipeId: 'insulation:wall-cavity-batt' }
    case 'fiberglass-batt-r19': return { skuId: is24 ? 'ins-batt-r19-23' : 'ins-batt-r19-15', recipeId: 'insulation:wall-cavity-batt' }
    case 'fiberglass-batt-r21': return { skuId: is24 ? 'ins-batt-r21-23' : 'ins-batt-r21-15', recipeId: 'insulation:wall-cavity-batt' }
    case 'fiberglass-batt-r30': return { skuId: 'ins-batt-r30-15', recipeId: 'insulation:wall-cavity-batt' }
    case 'rockwool-thermal-r15': return { skuId: 'ins-rockwool-r15', recipeId: 'insulation:wall-cavity-batt' }
    case 'rockwool-thermal-r23': return { skuId: 'ins-rockwool-r23', recipeId: 'insulation:wall-cavity-batt' }
    case 'rockwool-acoustic': return { skuId: 'ins-rockwool-acoustic', recipeId: 'insulation:interior-acoustic' }
    case 'blown-cellulose-r38': return { skuId: 'ins-blown-cellulose', recipeId: 'insulation:attic-blown-in', coverageOverride: 40 }
    case 'blown-cellulose-r49': return { skuId: 'ins-blown-cellulose', recipeId: 'insulation:attic-blown-in', coverageOverride: 31 }
    case 'blown-cellulose-r60': return { skuId: 'ins-blown-cellulose', recipeId: 'insulation:attic-blown-in', coverageOverride: 26 }
    case 'blown-fiberglass-r49': return { skuId: 'ins-blown-fiberglass', recipeId: 'insulation:attic-blown-in', coverageOverride: 34 }
    case 'spray-foam-closed-cell': return { skuId: 'ins-spray-closed-600bf', recipeId: 'insulation:spray-foam-rim-envelope' }
    case 'spray-foam-open-cell': return { skuId: 'ins-spray-open-1000bf', recipeId: 'insulation:spray-foam-rim-envelope' }
    case 'rigid-foam-xps-r10': return { skuId: 'ins-rigid-xps-2in', recipeId: 'insulation:wall-cavity-batt' }
    case 'rigid-foam-polyiso-r13': return { skuId: 'ins-rigid-polyiso-2in', recipeId: 'insulation:wall-cavity-batt' }
    default: return { skuId: is24 ? 'ins-batt-r19-23' : 'ins-batt-r19-15', recipeId: 'insulation:wall-cavity-batt' }
  }
}

export function calcInsulationJob(input: InsulationJobInput): EvaluatedSurfaceJob & {
  readonly rValue: number
} {
  const rawKind = input.insulationKind ?? 'fiberglass-batt-r19'
  const kind: InsulationKind =
    typeof rawKind === 'string' && Object.hasOwn(INSULATION_R_VALUE, rawKind)
      ? rawKind
      : 'fiberglass-batt-r19'
  const studSpacing = input.studSpacing ?? '16oc'
  const mapped = insulationSkuFor(kind, studSpacing)
  const recipe = resolveRecipe(mapped.recipeId, input.customRecipes)

  const safeArea = Number.isFinite(input.netAreaSqft) ? Math.max(0, input.netAreaSqft) : 0
  const patches: MaterialRulePatch[] = []
  if (mapped.recipeId === 'insulation:wall-cavity-batt') {
    patches.push({ ruleId: 'batts', skuId: mapped.skuId })
    if (kind.startsWith('rigid-foam')) patches.push({ ruleId: 'staples', disabled: true })
  } else if (mapped.recipeId === 'insulation:attic-blown-in') {
    patches.push({ ruleId: 'bags', skuId: mapped.skuId, coverageOverride: mapped.coverageOverride })
    if (safeArea <= 0) patches.push({ ruleId: 'hatch-cover', disabled: true })
  } else if (mapped.recipeId === 'insulation:spray-foam-rim-envelope') {
    patches.push({ ruleId: 'foam-kits', skuId: mapped.skuId })
  }

  const evaluated = evaluateSurfaceJob({
    recipe,
    metrics: {
      netAreaSqft: safeArea,
      perimeterLf: input.perimeterLf ?? 0,
      openingCount: input.openingCount ?? 0,
      exteriorBoxCount: input.exteriorBoxCount ?? 0,
      eaveBayCount: input.eaveBayCount ?? 0,
    },
    ctx: {
      thicknessIn: input.thicknessIn ?? (kind === 'spray-foam-open-cell' ? 3.5 : 2),
      hasCrawlspace:
        Boolean(input.hasCrawlspace) ||
        (input.vaporBarrier === 'poly-6mil' && kind === 'spray-foam-open-cell'),
      needsVaporBarrier: input.vaporBarrier === 'poly-6mil' && kind !== 'spray-foam-closed-cell',
      laborRateUsd: input.laborRateUsd,
    },
    override: mergeOverride(patches, input.override, input.wastePct),
    customSkus: input.customSkus,
  })

  return {
    ...evaluated,
    rValue: Object.hasOwn(INSULATION_R_VALUE, kind) ? INSULATION_R_VALUE[kind] : 19,
  }
}

// ═══════════════════════════════════════════════════════════
// 4. Sheathing & WRB (FrameUp)
// ═══════════════════════════════════════════════════════════

export type SheathingJobInput = SharedCalcOptions & {
  readonly netAreaSqft: number
  readonly sheathingKind?: SheathingKind
  readonly application?: 'wall' | 'roof' | 'subfloor'
  readonly wrbKind?: WrbKind
  readonly includeGradeDPaper?: boolean
  readonly perimeterLf?: number
  readonly openingCount?: number
  readonly wastePct?: number
}

const SHEATHING_SKU_MAP: Readonly<Record<SheathingKind, string>> = {
  'osb-7/16': 'sh-osb-716',
  'osb-1/2': 'sh-osb-12',
  'osb-5/8': 'sh-osb-58',
  'osb-23/32-tg': 'sh-osb-2332-tg',
  'cdx-plywood-1/2': 'sh-cdx-12',
  'cdx-plywood-5/8': 'sh-cdx-58',
  'cdx-plywood-3/4-tg': 'sh-cdx-34-tg',
  'zip-system-7/16': 'sh-zip-716',
  'zip-system-r-sheathing': 'sh-zip-r6',
  'densglass-exterior': 'sh-densglass',
}

export function calcSheathingJob(input: SheathingJobInput): EvaluatedSurfaceJob & {
  readonly sheets: number
} {
  const application = input.application ?? 'wall'
  const fallbackKind: SheathingKind =
    application === 'roof' ? 'osb-5/8' : application === 'subfloor' ? 'osb-23/32-tg' : 'osb-7/16'
  const sheathingKind: SheathingKind =
    typeof input.sheathingKind === 'string' && Object.hasOwn(SHEATHING_SKU_MAP, input.sheathingKind)
      ? input.sheathingKind
      : fallbackKind
  const recipeId =
    application === 'roof'
      ? 'sheathing:roof-deck'
      : application === 'subfloor'
        ? 'sheathing:subfloor-tg'
        : 'sheathing:exterior-wall-wrb'
  const recipe = resolveRecipe(recipeId, input.customRecipes)

  const patches: MaterialRulePatch[] = [{ ruleId: 'sheets', skuId: SHEATHING_SKU_MAP[sheathingKind] }]
  const isZip = sheathingKind === 'zip-system-7/16' || sheathingKind === 'zip-system-r-sheathing'
  if (
    application === 'wall' &&
    (isZip || input.wrbKind === 'none' || input.wrbKind === 'zip-integrated-tape' || input.wrbKind === 'grade-d-2layer')
  ) {
    if (!isZip && input.wrbKind === 'grade-d-2layer' && input.includeGradeDPaper) {
      patches.push({ ruleId: 'wrb', skuId: 'sv-grade-d-paper' })
      patches.push({ ruleId: 'cap-nails', disabled: true })
      patches.push({ ruleId: 'seam-tape', disabled: true })
    } else {
      patches.push({ ruleId: 'wrb', disabled: true })
      patches.push({ ruleId: 'cap-nails', disabled: true })
      if (!isZip && (input.wrbKind === 'none' || input.wrbKind === 'grade-d-2layer')) {
        patches.push({ ruleId: 'seam-tape', disabled: true })
      }
    }
  }

  const evaluated = evaluateSurfaceJob({
    recipe,
    metrics: {
      netAreaSqft: input.netAreaSqft,
      pitchedRoofSqft: input.netAreaSqft,
      perimeterLf: input.perimeterLf ?? 0,
      openingCount: input.openingCount ?? 0,
    },
    ctx: { laborRateUsd: input.laborRateUsd },
    override: mergeOverride(patches, input.override, input.wastePct),
    customSkus: input.customSkus,
  })

  return {
    ...evaluated,
    sheets: evaluated.lines.find((l) => l.ruleId === 'sheets')?.quantity ?? 0,
  }
}

// ═══════════════════════════════════════════════════════════
// 5. Exterior Siding & Cladding (FrameUp)
// ═══════════════════════════════════════════════════════════

export type SidingJobInput = SharedCalcOptions & {
  readonly netAreaSqft: number
  readonly sidingKind?: SidingKind
  readonly perimeterLf?: number
  readonly openingCount?: number
  readonly openingPerimeterLf?: number
  readonly cornerCount?: number
  readonly wallFlashingLf?: number
  readonly includeGradeDWrb?: boolean
  readonly wastePct?: number
}

const SIDING_SKU_MAP: Readonly<Record<SidingKind, string>> = {
  'fiber-cement-lap': 'sd-hardie-plank',
  'vinyl-lap': 'sd-vinyl-sq',
  'cedar-wood-lap': 'sd-cedar-lap',
  'board-and-batten': 'sd-board-batten',
  'engineered-wood-smartside': 'sd-smartside',
  'stucco-3coat': 'sd-stucco-3coat',
  'metal-standing-seam-wall': 'sd-metal-wall',
  'brick-veneer': 'sv-clay-brick',
  'architectural-concrete': 'sd-arch-concrete',
}

export function calcSidingJob(input: SidingJobInput): EvaluatedSurfaceJob {
  const sidingKind: SidingKind =
    typeof input.sidingKind === 'string' && Object.hasOwn(SIDING_SKU_MAP, input.sidingKind)
      ? input.sidingKind
      : 'fiber-cement-lap'
  if (sidingKind === 'brick-veneer') {
    return calcStoneVeneerJob({
      netAreaSqft: input.netAreaSqft,
      veneerKind: 'clay-brick-veneer',
      perimeterLf: input.perimeterLf,
      cornerCount: input.cornerCount,
      includeGradeDWrb: Boolean(input.includeGradeDWrb),
      wastePct: input.wastePct,
      laborRateUsd: input.laborRateUsd,
      override: input.override,
      customRecipes: input.customRecipes,
      customSkus: input.customSkus,
    })
  }

  const recipeId =
    sidingKind === 'vinyl-lap'
      ? 'siding:vinyl-lap'
      : sidingKind === 'board-and-batten'
        ? 'siding:board-and-batten'
        : sidingKind === 'architectural-concrete'
          ? 'siding:architectural-concrete'
          : 'siding:fiber-cement-lap'
  const recipe = resolveRecipe(recipeId, input.customRecipes)

  const safeArea = Number.isFinite(input.netAreaSqft) ? Math.max(0, input.netAreaSqft) : 0
  const patches: MaterialRulePatch[] = [{ ruleId: 'siding', skuId: SIDING_SKU_MAP[sidingKind] }]
  const merged = mergeOverride(patches, input.override, input.wastePct)
  const overrideWithWrb: RecipeOverride | undefined =
    input.includeGradeDWrb && safeArea > 0
      ? {
          ...merged,
          extraRules: [
            ...(merged?.extraRules ?? []),
            {
              id: 'grade-d-wrb',
              skuId: 'sv-grade-d-paper',
              role: 'wrb',
              driver: 'net-area-sqft',
              applyWaste: true,
              formulaNote: '2-layer Grade D building paper WRB (IRC R703.2 / R703.7)',
            },
          ],
        }
      : merged

  return evaluateSurfaceJob({
    recipe,
    metrics: {
      netAreaSqft: safeArea,
      perimeterLf: input.perimeterLf ?? 0,
      openingCount: input.openingCount ?? 0,
      openingPerimeterLf: input.openingPerimeterLf ?? (input.openingCount ?? 0) * 16,
      cornerCount: input.cornerCount ?? (safeArea > 0 ? 4 : 0),
      wallFlashingLf: input.wallFlashingLf ?? 0,
    },
    ctx: { laborRateUsd: input.laborRateUsd },
    override: overrideWithWrb,
    customSkus: input.customSkus,
  })
}

// ═══════════════════════════════════════════════════════════
// 6. Stone Veneer & Masonry Facings (StoneSet)
// ═══════════════════════════════════════════════════════════

export type StoneVeneerJobInput = SharedCalcOptions & {
  readonly netAreaSqft: number
  readonly veneerKind?: StoneVeneerKind
  readonly perimeterLf?: number
  readonly cornerCount?: number
  readonly substrateWood?: boolean
  readonly includeGradeDWrb?: boolean
  readonly includeWeepScreed?: boolean
  readonly needsSealer?: boolean
  readonly wastePct?: number
}

const VENEER_SPEC_MAP: Readonly<Record<StoneVeneerKind, { skuId: string; factor: number; mortarRate: number; recipeId: string; porous: boolean }>> = {
  'manufactured-stone-veneer': { skuId: 'sv-msv-flats', factor: 1, mortarRate: 0.035, recipeId: 'stone-veneer:manufactured-msv', porous: false },
  'natural-thin-stone-veneer': { skuId: 'sv-natural-thin', factor: 1, mortarRate: 0.04, recipeId: 'stone-veneer:manufactured-msv', porous: true },
  'full-bed-natural-stone': { skuId: 'sv-full-bed-stone', factor: 1, mortarRate: 0.055, recipeId: 'stone-veneer:manufactured-msv', porous: true },
  'thin-brick-veneer': { skuId: 'sv-thin-brick', factor: 7, mortarRate: 0.03, recipeId: 'stone-veneer:manufactured-msv', porous: false },
  'clay-brick-veneer': { skuId: 'sv-clay-brick', factor: 7, mortarRate: 0.047, recipeId: 'stone-veneer:brick-veneer', porous: false },
  'cmu-split-face': { skuId: 'sv-cmu-split', factor: 1.125, mortarRate: 0.035, recipeId: 'stone-veneer:brick-veneer', porous: true },
}

export function calcStoneVeneerJob(input: StoneVeneerJobInput): EvaluatedSurfaceJob {
  const kind: StoneVeneerKind =
    typeof input.veneerKind === 'string' && Object.hasOwn(VENEER_SPEC_MAP, input.veneerKind)
      ? input.veneerKind
      : 'manufactured-stone-veneer'
  const spec = VENEER_SPEC_MAP[kind]
  const recipe = resolveRecipe(spec.recipeId, input.customRecipes)
  const safeArea = Number.isFinite(input.netAreaSqft) ? Math.max(0, input.netAreaSqft) : 0

  const patches: MaterialRulePatch[] = [
    { ruleId: spec.recipeId === 'stone-veneer:brick-veneer' ? 'bricks' : 'stone-flats', skuId: spec.skuId, factor: spec.factor },
    { ruleId: 'mortar', factor: spec.mortarRate },
  ]
  if (input.includeWeepScreed === false) {
    patches.push({ ruleId: 'weep-screed', disabled: true })
    patches.push({ ruleId: 'weep-vents', disabled: true })
  }
  if (input.includeGradeDWrb === false) {
    patches.push({ ruleId: 'grade-d-wrb', disabled: true })
  }

  return evaluateSurfaceJob({
    recipe,
    metrics: {
      netAreaSqft: safeArea,
      perimeterLf: input.perimeterLf ?? (safeArea > 0 ? Math.ceil(safeArea / 8) : 0),
      cornerCount: input.cornerCount ?? (safeArea > 0 ? 2 : 0),
    },
    ctx: {
      substrateWood: input.substrateWood ?? true,
      needsSealer: input.needsSealer ?? spec.porous,
      laborRateUsd: input.laborRateUsd,
    },
    override: mergeOverride(patches, input.override, input.wastePct),
    customSkus: input.customSkus,
  })
}

// ═══════════════════════════════════════════════════════════
// 7. Granite, Marble & Stone Slab Surfaces
// ═══════════════════════════════════════════════════════════

export type StoneSlabJobInput = SharedCalcOptions & {
  readonly netAreaSqft: number
  readonly slabKind?: StoneSlabKind
  readonly thicknessCm?: 2 | 3
  readonly edgeProfile?: CounterEdgeProfile
  readonly application?: CounterApplication
  readonly edgeLf?: number
  readonly cutoutCount?: number
  readonly overhangIn?: number
  readonly overhangEdgeLf?: number
  readonly hasSupportBrackets?: boolean
  readonly sealed?: boolean
  readonly wastePct?: number
}

const SLAB_SKU_MAP: Readonly<Record<StoneSlabKind, { skuId: string; isMarble: boolean; needsSealer: boolean }>> = {
  'granite-polished': { skuId: 'sl-granite-polished', isMarble: false, needsSealer: true },
  'granite-honed': { skuId: 'sl-granite-honed', isMarble: false, needsSealer: true },
  'granite-leathered': { skuId: 'sl-granite-leathered', isMarble: false, needsSealer: true },
  'marble-carrara-polished': { skuId: 'sl-marble-carrara', isMarble: true, needsSealer: true },
  'marble-calacatta-honed': { skuId: 'sl-marble-calacatta', isMarble: true, needsSealer: true },
  'marble-emperador': { skuId: 'sl-marble-emperador', isMarble: true, needsSealer: true },
  'quartz-engineered': { skuId: 'sl-quartz', isMarble: false, needsSealer: false },
  'quartzite-natural': { skuId: 'sl-quartzite', isMarble: false, needsSealer: true },
  soapstone: { skuId: 'sl-soapstone', isMarble: false, needsSealer: false },
  'butcher-block': { skuId: 'sl-butcher-block', isMarble: false, needsSealer: true },
  'concrete-architectural': { skuId: 'sl-concrete', isMarble: false, needsSealer: true },
  'porcelain-slab-sintered': { skuId: 'sl-porcelain-sintered', isMarble: false, needsSealer: false },
}

const EDGE_PROFILE_PRICE_USD: Readonly<Record<CounterEdgeProfile, number>> = {
  eased: 18,
  bevel: 22,
  bullnose: 26,
  ogee: 38,
  'mitered-waterfall': 55,
}

export function calcStoneSlabJob(input: StoneSlabJobInput): EvaluatedSurfaceJob & {
  readonly rawSlabsNeeded: number
  readonly grossSlabSqft: number
} {
  const slabKind: StoneSlabKind =
    typeof input.slabKind === 'string' && Object.hasOwn(SLAB_SKU_MAP, input.slabKind)
      ? input.slabKind
      : 'granite-polished'
  const spec = SLAB_SKU_MAP[slabKind]
  const recipeId = spec.isMarble ? 'stone-slab:marble-surface' : 'stone-slab:granite-counter'
  const recipe = resolveRecipe(recipeId, input.customRecipes)
  const edgeProfile: CounterEdgeProfile =
    typeof input.edgeProfile === 'string' && Object.hasOwn(EDGE_PROFILE_PRICE_USD, input.edgeProfile)
      ? input.edgeProfile
      : 'eased'

  const safeArea = Number.isFinite(input.netAreaSqft) ? Math.max(0, input.netAreaSqft) : 0
  const applySealer = input.sealed !== undefined ? input.sealed && spec.needsSealer : spec.needsSealer
  const patches: MaterialRulePatch[] = [
    { ruleId: 'slab-sqft', skuId: spec.skuId },
    { ruleId: 'edge-fab', unitMaterialUsdOverride: EDGE_PROFILE_PRICE_USD[edgeProfile] },
  ]
  if (!applySealer) {
    patches.push({ ruleId: 'sealer', disabled: true })
  }
  if (input.hasSupportBrackets === false) {
    patches.push({ ruleId: 'corbels', disabled: true })
  }

  const evaluated = evaluateSurfaceJob({
    recipe,
    metrics: {
      netAreaSqft: safeArea,
      edgeLf: input.edgeLf ?? (safeArea > 0 ? round2(safeArea / 2.1) : 0),
      cutoutCount: input.cutoutCount ?? 0,
      overhangEdgeLf:
        input.overhangEdgeLf ??
        (safeArea > 0 && input.overhangIn && input.overhangIn >= 6 ? round2(input.edgeLf ?? 6) : 0),
    },
    ctx: {
      isTwoCmSlab: (input.thicknessCm ?? 3) === 2,
      overhangIn: input.overhangIn ?? 0,
      needsSealer: applySealer,
      laborRateUsd: input.laborRateUsd,
    },
    override: mergeOverride(patches, input.override, input.wastePct),
    customSkus: input.customSkus,
  })

  const grossSlabSqft = evaluated.lines.find((l) => l.ruleId === 'slab-sqft')?.quantity ?? 0
  const rawSlabsNeeded = grossSlabSqft > 0 ? Math.ceil(grossSlabSqft / STONE_SLAB_SQFT_PER_RAW_SLAB) : 0

  return {
    ...evaluated,
    rawSlabsNeeded,
    grossSlabSqft,
  }
}

// ═══════════════════════════════════════════════════════════
// 8. Flooring (FloorWise)
// ═══════════════════════════════════════════════════════════

export type FlooringJobInput = SharedCalcOptions & {
  readonly netAreaSqft: number
  readonly flooringKind?: FlooringKind
  readonly installMethod?: FlooringInstallMethod
  readonly pattern?: FlooringPattern
  readonly perimeterLf?: number
  readonly doorCount?: number
  readonly needsLeveling?: boolean
  readonly substrateConcrete?: boolean
  readonly includeVaporBarrier?: boolean
  readonly includeBaseboard?: boolean
  readonly wastePct?: number
}

const FLOORING_SKU_MAP: Readonly<Record<FlooringKind, { skuId: string; recipeId: string; defaultMethod: FlooringInstallMethod }>> = {
  'solid-hardwood': { skuId: 'fl-hardwood-box', recipeId: 'flooring:hardwood-solid', defaultMethod: 'nail-down' },
  'engineered-hardwood': { skuId: 'fl-engineered-box', recipeId: 'flooring:hardwood-solid', defaultMethod: 'float' },
  'lvp-click-lock': { skuId: 'fl-lvp-box', recipeId: 'flooring:lvp-click-lock', defaultMethod: 'click-lock' },
  laminate: { skuId: 'fl-laminate-box', recipeId: 'flooring:lvp-click-lock', defaultMethod: 'click-lock' },
  carpet: { skuId: 'fl-carpet-sqyd', recipeId: 'flooring:carpet-pad', defaultMethod: 'stretch' },
  'natural-stone-floor': { skuId: 'fl-stone-floor-box', recipeId: 'flooring:hardwood-solid', defaultMethod: 'thinset' },
  'polished-concrete': { skuId: 'fl-concrete-polish', recipeId: 'flooring:hardwood-solid', defaultMethod: 'coat' },
  'epoxy-garage-floor': { skuId: 'pt-epoxy-2part', recipeId: 'flooring:hardwood-solid', defaultMethod: 'coat' },
  cork: { skuId: 'fl-cork-box', recipeId: 'flooring:lvp-click-lock', defaultMethod: 'click-lock' },
  bamboo: { skuId: 'fl-bamboo-box', recipeId: 'flooring:hardwood-solid', defaultMethod: 'nail-down' },
}

export function calcFlooringJob(input: FlooringJobInput): EvaluatedSurfaceJob & {
  readonly effectiveWastePct: number
} {
  const kind: FlooringKind =
    typeof input.flooringKind === 'string' && Object.hasOwn(FLOORING_SKU_MAP, input.flooringKind)
      ? input.flooringKind
      : 'lvp-click-lock'
  const mapped = FLOORING_SKU_MAP[kind]
  const rawMethod = input.installMethod ?? mapped.defaultMethod
  const method: FlooringInstallMethod =
    kind === 'epoxy-garage-floor' || kind === 'polished-concrete'
      ? 'coat'
      : kind === 'natural-stone-floor' && rawMethod !== 'glue-down' && rawMethod !== 'thinset'
        ? 'thinset'
        : rawMethod
  const pattern: FlooringPattern =
    typeof input.pattern === 'string' && Object.hasOwn(FLOORING_PATTERN_WASTE_MULT, input.pattern)
      ? input.pattern
      : 'straight'
  const patternMult = mapped.recipeId === 'flooring:carpet-pad' ? 1 : FLOORING_PATTERN_WASTE_MULT[pattern]
  const recipe = resolveRecipe(mapped.recipeId, input.customRecipes)

  const safeArea = Number.isFinite(input.netAreaSqft) ? Math.max(0, input.netAreaSqft) : 0
  const patches: MaterialRulePatch[] = []
  if (mapped.recipeId === 'flooring:carpet-pad') {
    patches.push({ ruleId: 'carpet', skuId: mapped.skuId })
  } else {
    patches.push({ ruleId: 'flooring', skuId: mapped.skuId })
    if (kind === 'epoxy-garage-floor' || kind === 'polished-concrete') {
      patches.push({ ruleId: 'baseboard', disabled: true })
      patches.push({ ruleId: 'transitions', disabled: true })
    } else if (input.includeBaseboard === false) {
      patches.push({ ruleId: 'baseboard', disabled: true })
    }
    if (
      input.includeVaporBarrier === false ||
      kind === 'epoxy-garage-floor' ||
      kind === 'polished-concrete' ||
      method === 'thinset' ||
      method === 'coat'
    ) {
      patches.push({ ruleId: 'vapor-barrier', disabled: true })
    }
  }

  const rawDefaultWaste = Number.isFinite(recipe.defaultWastePct) ? Math.max(0, recipe.defaultWastePct) : 0
  const rawBaseWaste =
    typeof input.override?.wastePct === 'number' && Number.isFinite(input.override.wastePct)
      ? input.override.wastePct
      : typeof input.wastePct === 'number' && Number.isFinite(input.wastePct)
        ? input.wastePct
        : rawDefaultWaste
  const baseWaste = Math.max(0, rawBaseWaste)
  const effectiveWastePct = round2(baseWaste * patternMult)

  const evaluated = evaluateSurfaceJob({
    recipe,
    metrics: {
      netAreaSqft: safeArea,
      perimeterLf: input.perimeterLf ?? (safeArea > 0 ? Math.max(0, Math.ceil(Math.sqrt(safeArea) * 4) - 6) : 0),
      doorCount: input.doorCount ?? (safeArea > 0 ? 1 : 0),
    },
    ctx: {
      installMethod: method,
      patternWasteMult: patternMult,
      needsLeveling: input.needsLeveling ?? false,
      substrateConcrete: input.substrateConcrete ?? false,
      laborRateUsd: input.laborRateUsd,
    },
    override: mergeOverride(patches, input.override, input.wastePct),
    customSkus: input.customSkus,
  })

  return {
    ...evaluated,
    effectiveWastePct,
  }
}

// ═══════════════════════════════════════════════════════════
// 9. Tiling & Waterproofing (TileSet)
// ═══════════════════════════════════════════════════════════

export type TilingJobInput = SharedCalcOptions & {
  readonly netAreaSqft: number
  readonly tileMaterial?: TileMaterialKind
  readonly tileSize?: TileSizeKind
  readonly areaKind?: TileAreaKind
  readonly pattern?: TilePattern
  readonly groutKind?: GroutKind
  readonly substrateWood?: boolean
  readonly includeBackerBoard?: boolean
  readonly includeWaterproofing?: boolean
  readonly perimeterLf?: number
  readonly edgeLf?: number
  readonly wastePct?: number
}

const TILE_MATERIAL_SKU: Readonly<Record<TileMaterialKind, { skuId: string; isNaturalStone: boolean }>> = {
  porcelain: { skuId: 'tl-porcelain-sqft', isNaturalStone: false },
  ceramic: { skuId: 'tl-ceramic-sqft', isNaturalStone: false },
  'marble-tile': { skuId: 'tl-marble-sqft', isNaturalStone: true },
  'granite-tile': { skuId: 'tl-granite-sqft', isNaturalStone: true },
  travertine: { skuId: 'tl-travertine-sqft', isNaturalStone: true },
  slate: { skuId: 'tl-slate-sqft', isNaturalStone: true },
  'glass-mosaic': { skuId: 'tl-glass-mosaic-sqft', isNaturalStone: false },
  zellige: { skuId: 'tl-zellige-sqft', isNaturalStone: false },
  terrazzo: { skuId: 'tl-terrazzo-sqft', isNaturalStone: true },
}

const GROUT_SKU_MAP: Readonly<Record<GroutKind, string>> = {
  sanded: 'tl-grout-sanded',
  unsanded: 'tl-grout-unsanded',
  epoxy: 'tl-grout-epoxy',
}

export function calcTilingJob(input: TilingJobInput): EvaluatedSurfaceJob {
  const mat: TileMaterialKind =
    typeof input.tileMaterial === 'string' && Object.hasOwn(TILE_MATERIAL_SKU, input.tileMaterial)
      ? input.tileMaterial
      : 'porcelain'
  const size: TileSizeKind =
    typeof input.tileSize === 'string' && Object.hasOwn(THINSET_SQFT_PER_50LB_BAG, input.tileSize)
      ? input.tileSize
      : '12x24'
  const areaKind = input.areaKind ?? 'floor'
  const pattern = input.pattern ?? 'brick-offset'
  const matSpec = TILE_MATERIAL_SKU[mat]

  const safeArea = Number.isFinite(input.netAreaSqft) ? Math.max(0, input.netAreaSqft) : 0
  const fallbackPerim = safeArea > 0 ? Math.ceil(Math.sqrt(safeArea) * 4) : 0
  const safePerim =
    input.perimeterLf !== undefined
      ? (Number.isFinite(input.perimeterLf) ? Math.max(0, input.perimeterLf) : 0)
      : fallbackPerim

  if (areaKind === 'pool-waterline') {
    const poolRecipe = resolveRecipe('tiling:pool-surfaces', input.customRecipes)
    const poolPatches: MaterialRulePatch[] = []
    if (input.tileMaterial && mat !== 'glass-mosaic') {
      poolPatches.push({ ruleId: 'waterline-tile', skuId: matSpec.skuId })
    }
    if (typeof input.groutKind === 'string' && Object.hasOwn(GROUT_SKU_MAP, input.groutKind)) {
      poolPatches.push({ ruleId: 'grout', skuId: GROUT_SKU_MAP[input.groutKind] })
    }
    return evaluateSurfaceJob({
      recipe: poolRecipe,
      metrics: {
        netAreaSqft: safeArea,
        perimeterLf: safePerim,
      },
      ctx: {
        wetArea: input.includeWaterproofing ?? true,
        needsSealer: true,
        laborRateUsd: input.laborRateUsd,
      },
      override: mergeOverride(poolPatches, input.override, input.wastePct),
      customSkus: input.customSkus,
    })
  }

  const defaultGrout: GroutKind = matSpec.isNaturalStone
    ? 'unsanded'
    : areaKind === 'shower-floor'
      ? 'epoxy'
      : 'sanded'
  const groutKind: GroutKind =
    typeof input.groutKind === 'string' && Object.hasOwn(GROUT_SKU_MAP, input.groutKind)
      ? input.groutKind
      : defaultGrout
  const recipe = resolveRecipe('tiling:porcelain-floor-wet', input.customRecipes)

  const patternWasteMult =
    pattern === 'herringbone' || pattern === 'chevron' ? 1.4 : pattern === 'diagonal' || pattern === 'versailles' ? 1.25 : 1.0

  const patches: MaterialRulePatch[] = [
    { ruleId: 'tile', skuId: matSpec.skuId },
    { ruleId: 'thinset', coverageOverride: THINSET_SQFT_PER_50LB_BAG[size] },
    { ruleId: 'grout', skuId: GROUT_SKU_MAP[groutKind], coverageOverride: GROUT_SQFT_PER_25LB_BAG[groutKind] },
  ]

  const isHorizontalFloor = areaKind === 'floor' || areaKind === 'shower-floor'
  const isWetWallSurround = WET_TILE_AREAS.has(areaKind) && !isHorizontalFloor
  const explicitBacker = input.includeBackerBoard === true && !(isHorizontalFloor && input.substrateWood === false)
  const needsBacker =
    explicitBacker ||
    (isHorizontalFloor
      ? (input.substrateWood ?? true)
      : (isWetWallSurround && input.substrateWood !== false) || Boolean(input.substrateWood))

  return evaluateSurfaceJob({
    recipe,
    metrics: {
      netAreaSqft: safeArea,
      perimeterLf: safePerim,
      edgeLf:
        input.edgeLf ??
        (safeArea > 0 && (areaKind === 'backsplash' || areaKind === 'shower-surround')
          ? Math.ceil(Math.sqrt(safeArea) * 2)
          : 0),
    },
    ctx: {
      wetArea: input.includeWaterproofing ?? WET_TILE_AREAS.has(areaKind),
      substrateWood: (input.includeBackerBoard ?? true) && needsBacker,
      needsSealer: matSpec.isNaturalStone,
      patternWasteMult,
      laborRateUsd: input.laborRateUsd,
    },
    override: mergeOverride(patches, input.override, input.wastePct),
    customSkus: input.customSkus,
  })
}

// ═══════════════════════════════════════════════════════════
// 10. Roofing (RidgeLine)
// ═══════════════════════════════════════════════════════════

export type RoofingJobInput = SharedCalcOptions & {
  readonly pitchedAreaSqft: number
  readonly roofingKind?: RoofingKind
  readonly underlaymentKind?: RoofUnderlaymentKind
  readonly nailPattern?: RoofNailPattern
  readonly climateZone?: ClimateZone
  readonly eaveLf?: number
  readonly rakeLf?: number
  readonly ridgeLf?: number
  readonly ridgeHipLf?: number
  readonly valleyLf?: number
  readonly wallFlashingLf?: number
  readonly pipeBoots?: number
  readonly includeIceShield?: boolean
  readonly includeDripEdge?: boolean
  readonly includeRidgeVent?: boolean
  readonly wastePct?: number
}

const ROOFING_SKU_MAP: Readonly<Record<RoofingKind, { skuId: string; recipeId: string }>> = {
  'asphalt-3tab': { skuId: 'rf-shingle-3tab', recipeId: 'roofing:architectural-shingle' },
  'asphalt-architectural': { skuId: 'rf-shingle-arch', recipeId: 'roofing:architectural-shingle' },
  'asphalt-designer': { skuId: 'rf-shingle-designer', recipeId: 'roofing:architectural-shingle' },
  'standing-seam-metal': { skuId: 'rf-metal-standing', recipeId: 'roofing:standing-seam-metal' },
  'corrugated-metal': { skuId: 'rf-metal-corrugated', recipeId: 'roofing:standing-seam-metal' },
  'clay-tile': { skuId: 'rf-clay-tile', recipeId: 'roofing:architectural-shingle' },
  'concrete-tile': { skuId: 'rf-concrete-tile', recipeId: 'roofing:architectural-shingle' },
  'natural-slate': { skuId: 'rf-natural-slate', recipeId: 'roofing:architectural-shingle' },
  'tpo-flat-membrane': { skuId: 'rf-tpo-membrane', recipeId: 'roofing:tpo-flat-membrane' },
  'epdm-flat-membrane': { skuId: 'rf-epdm-membrane', recipeId: 'roofing:tpo-flat-membrane' },
  'cedar-shake': { skuId: 'rf-cedar-shake', recipeId: 'roofing:architectural-shingle' },
}

export function calcRoofingJob(input: RoofingJobInput): EvaluatedSurfaceJob & {
  readonly squares: number
} {
  const kind: RoofingKind =
    typeof input.roofingKind === 'string' && Object.hasOwn(ROOFING_SKU_MAP, input.roofingKind)
      ? input.roofingKind
      : 'asphalt-architectural'
  const mapped = ROOFING_SKU_MAP[kind]
  const recipe = resolveRecipe(mapped.recipeId, input.customRecipes)
  const rawZone = input.climateZone ?? '4A'
  const climateZone: ClimateZone =
    typeof rawZone === 'string' && Object.hasOwn(CLIMATE_ZONE_SPECS, rawZone)
      ? (rawZone as ClimateZone)
      : '4A'
  const zoneSpec = CLIMATE_ZONE_SPECS[climateZone]
  const nailPattern = input.nailPattern ?? 'standard-4'

  const patches: MaterialRulePatch[] = []
  let injectMetalIceShield = false
  if (mapped.recipeId === 'roofing:architectural-shingle') {
    patches.push({ ruleId: 'shingles', skuId: mapped.skuId })
    if (input.underlaymentKind === 'felt-15' || input.underlaymentKind === 'felt-30') {
      patches.push({
        ruleId: 'underlayment',
        skuId: 'rf-underlay-felt15',
        ...(input.underlaymentKind === 'felt-30' ? { coverageOverride: 200 } : {}),
      })
    } else if (input.underlaymentKind === 'high-temp-ice-water') {
      patches.push({ ruleId: 'underlayment', skuId: 'rf-ice-shield' })
      patches.push({ ruleId: 'ice-shield-eave', disabled: true })
      patches.push({ ruleId: 'ice-shield-valley', disabled: true })
    }
    patches.push({ ruleId: 'nails', factor: nailPattern === 'high-wind-6' ? 4.8 : 3.2 })
    if (input.includeDripEdge === false) {
      patches.push({ ruleId: 'drip-edge-eave', disabled: true })
      patches.push({ ruleId: 'drip-edge-rake', disabled: true })
    }
    if (input.includeRidgeVent === false) {
      patches.push({ ruleId: 'ridge-vent', disabled: true })
    }
  } else if (mapped.recipeId === 'roofing:standing-seam-metal') {
    patches.push({ ruleId: 'panels', skuId: mapped.skuId })
    if (input.underlaymentKind === 'synthetic') {
      patches.push({ ruleId: 'underlayment', skuId: 'rf-underlay-synth' })
      injectMetalIceShield = true
    } else if (input.underlaymentKind === 'felt-15' || input.underlaymentKind === 'felt-30') {
      patches.push({
        ruleId: 'underlayment',
        skuId: 'rf-underlay-felt15',
        ...(input.underlaymentKind === 'felt-30' ? { coverageOverride: 200 } : {}),
      })
      injectMetalIceShield = true
    }
    if (input.includeDripEdge === false) {
      patches.push({ ruleId: 'drip-edge', disabled: true })
      patches.push({ ruleId: 'rake-edge', disabled: true })
    }
  } else {
    patches.push({ ruleId: 'membrane', skuId: mapped.skuId })
    if (input.includeDripEdge === false) {
      patches.push({ ruleId: 'edge-metal', disabled: true })
    }
  }

  const safePitched = Number.isFinite(input.pitchedAreaSqft) ? Math.max(0, input.pitchedAreaSqft) : 0
  const rawDefaultWaste = Number.isFinite(recipe.defaultWastePct) ? Math.max(0, recipe.defaultWastePct) : 0
  const rawWastePct =
    typeof input.override?.wastePct === 'number' && Number.isFinite(input.override.wastePct)
      ? input.override.wastePct
      : typeof input.wastePct === 'number' && Number.isFinite(input.wastePct)
        ? input.wastePct
        : rawDefaultWaste
  const wastePct = Math.max(0, rawWastePct)
  const squares = round2((safePitched / 100) * (1 + wastePct / 100))
  const safeValleyLf =
    typeof input.valleyLf === 'number' && Number.isFinite(input.valleyLf) ? Math.max(0, input.valleyLf) : 0
  const requiresIceShield =
    input.includeIceShield !== undefined
      ? input.includeIceShield
      : zoneSpec.requiresIceShield || safeValleyLf > 0

  const mergedRoofOverride = mergeOverride(patches, input.override, input.wastePct)
  const existingRuleIds = new Set<string>([
    ...(Array.isArray(recipe.rules) ? recipe.rules : []).map((r) => r.id),
    ...(mergedRoofOverride.extraRules ?? []).map((r) => r.id),
  ])
  const disabledPatchIds = new Set<string>(
    (mergedRoofOverride.rulePatches ?? []).filter((p) => p.disabled).map((p) => p.ruleId),
  )
  const injectedMetalIceRules: MaterialRule[] = injectMetalIceShield
    ? [
        ...(!existingRuleIds.has('ice-shield-eave') && !disabledPatchIds.has('ice-shield-eave')
          ? [
              {
                id: 'ice-shield-eave',
                skuId: 'rf-ice-shield',
                role: 'waterproofing' as const,
                driver: 'eave-lf' as const,
                factor: 3,
                when: { requiresIceShield: true },
                formulaNote: 'eave LF × 3 ft strip / 200 sqft roll (IRC R905.1.2)',
              },
            ]
          : []),
        ...(!existingRuleIds.has('ice-shield-valley') && !disabledPatchIds.has('ice-shield-valley')
          ? [
              {
                id: 'ice-shield-valley',
                skuId: 'rf-ice-shield',
                role: 'waterproofing' as const,
                driver: 'valley-lf' as const,
                factor: 3,
                formulaNote: 'valley LF × 3 ft strip / 200 sqft roll',
              },
            ]
          : []),
      ]
    : []
  const finalRoofOverride: RecipeOverride =
    injectedMetalIceRules.length > 0
      ? {
          ...mergedRoofOverride,
          extraRules: [...(mergedRoofOverride.extraRules ?? []), ...injectedMetalIceRules],
        }
      : mergedRoofOverride

  const evaluated = evaluateSurfaceJob({
    recipe,
    metrics: {
      netAreaSqft: safePitched,
      pitchedRoofSqft: safePitched,
      eaveLf: input.eaveLf ?? 0,
      rakeLf: input.rakeLf ?? 0,
      ridgeLf: input.ridgeLf ?? input.ridgeHipLf ?? 0,
      ridgeHipLf: input.ridgeHipLf ?? 0,
      valleyLf: input.valleyLf ?? 0,
      wallFlashingLf: input.wallFlashingLf ?? 0,
      roofPenetrationCount: input.pipeBoots ?? 0,
    },
    ctx: {
      climateZone,
      requiresIceShield,
      laborRateUsd: input.laborRateUsd,
    },
    override: finalRoofOverride,
    customSkus: input.customSkus,
  })

  return {
    ...evaluated,
    squares,
  }
}

// ═══════════════════════════════════════════════════════════
// 11. Wall Paneling & Wallcoverings
// ═══════════════════════════════════════════════════════════

export type WallPanelingJobInput = SharedCalcOptions & {
  readonly netAreaSqft: number
  readonly panelingKind?: WallPanelingKind
  readonly perimeterLf?: number
  readonly wastePct?: number
}

const PANELING_SKU_MAP: Readonly<Record<WallPanelingKind, { skuId: string; recipeId: string; ruleId: string }>> = {
  'shiplap-mdf': { skuId: 'wp-shiplap-mdf', recipeId: 'paneling:shiplap-wainscot', ruleId: 'panels' },
  'shiplap-pine': { skuId: 'wp-shiplap-pine', recipeId: 'paneling:shiplap-wainscot', ruleId: 'panels' },
  'beadboard-wainscoting': { skuId: 'wp-beadboard-panel', recipeId: 'paneling:shiplap-wainscot', ruleId: 'panels' },
  'acoustic-wood-slat': { skuId: 'wp-acoustic-slat', recipeId: 'paneling:acoustic-wood-slat', ruleId: 'panels' },
  'frp-wet-wall': { skuId: 'wp-frp-panel', recipeId: 'paneling:frp-wet-wall', ruleId: 'panels' },
  'wallpaper-vinyl': { skuId: 'wp-wallpaper-vinyl', recipeId: 'paneling:wallpaper-system', ruleId: 'rolls' },
  'wallpaper-grasscloth': { skuId: 'wp-wallpaper-grasscloth', recipeId: 'paneling:wallpaper-system', ruleId: 'rolls' },
}

export function calcWallPanelingJob(input: WallPanelingJobInput): EvaluatedSurfaceJob {
  const kind: WallPanelingKind =
    typeof input.panelingKind === 'string' && Object.hasOwn(PANELING_SKU_MAP, input.panelingKind)
      ? input.panelingKind
      : 'shiplap-mdf'
  const mapped = PANELING_SKU_MAP[kind]
  const recipe = resolveRecipe(mapped.recipeId, input.customRecipes)
  const safeArea = Number.isFinite(input.netAreaSqft) ? Math.max(0, input.netAreaSqft) : 0
  const fallbackPerim = safeArea > 0 ? Math.ceil(Math.sqrt(safeArea) * 2) : 0
  const safePerim =
    input.perimeterLf !== undefined
      ? (Number.isFinite(input.perimeterLf) ? Math.max(0, input.perimeterLf) : 0)
      : fallbackPerim
  const patches: MaterialRulePatch[] = [{ ruleId: mapped.ruleId, skuId: mapped.skuId }]
  // Chair rail cap trim only applies to wainscot beadboard, not full-height shiplap
  if (mapped.recipeId === 'paneling:shiplap-wainscot' && kind !== 'beadboard-wainscoting') {
    patches.push({ ruleId: 'cap-trim', disabled: true })
  }

  return evaluateSurfaceJob({
    recipe,
    metrics: {
      netAreaSqft: safeArea,
      perimeterLf: safePerim,
    },
    ctx: { laborRateUsd: input.laborRateUsd },
    override: mergeOverride(patches, input.override, input.wastePct),
    customSkus: input.customSkus,
  })
}

// ═══════════════════════════════════════════════════════════
// 12. Specialty Plasters & Microcement
// ═══════════════════════════════════════════════════════════

export type PlasterJobInput = SharedCalcOptions & {
  readonly netAreaSqft: number
  readonly plasterKind?: PlasterKind
  readonly wastePct?: number
}

const PLASTER_SKU_MAP: Readonly<Record<PlasterKind, { skuId: string; recipeId: string }>> = {
  'venetian-lime-plaster': { skuId: 'pl-venetian-lime', recipeId: 'plaster:venetian-lime' },
  'roman-clay': { skuId: 'pl-roman-clay', recipeId: 'plaster:venetian-lime' },
  'gypsum-veneer-plaster': { skuId: 'pl-gypsum-veneer', recipeId: 'plaster:venetian-lime' },
  'tadelakt-waterproof': { skuId: 'pl-tadelakt-lime', recipeId: 'plaster:microcement-seamless' },
  'microcement-seamless': { skuId: 'pl-microcement-kit', recipeId: 'plaster:microcement-seamless' },
}

export function calcPlasterJob(input: PlasterJobInput): EvaluatedSurfaceJob {
  const kind: PlasterKind =
    typeof input.plasterKind === 'string' && Object.hasOwn(PLASTER_SKU_MAP, input.plasterKind)
      ? input.plasterKind
      : 'venetian-lime-plaster'
  const mapped = PLASTER_SKU_MAP[kind]
  const recipe = resolveRecipe(mapped.recipeId, input.customRecipes)
  const safeArea = Number.isFinite(input.netAreaSqft) ? Math.max(0, input.netAreaSqft) : 0
  const patches: MaterialRulePatch[] = [{ ruleId: 'plaster', skuId: mapped.skuId }]
  // ASTM C587 gypsum veneer plaster is painted interior gypsum, not lime/wax-sealed
  if (kind === 'gypsum-veneer-plaster') {
    patches.push({ ruleId: 'sealer', disabled: true })
  }

  return evaluateSurfaceJob({
    recipe,
    metrics: { netAreaSqft: safeArea },
    ctx: { laborRateUsd: input.laborRateUsd },
    override: mergeOverride(patches, input.override, input.wastePct),
    customSkus: input.customSkus,
  })
}

// ═══════════════════════════════════════════════════════════
// 13. Architectural Ceilings
// ═══════════════════════════════════════════════════════════

export type CeilingJobInput = SharedCalcOptions & {
  readonly netAreaSqft: number
  readonly ceilingSystem?: CeilingSystemKind
  readonly perimeterLf?: number
  readonly wastePct?: number
}

const CEILING_MAP: Readonly<Record<Exclude<CeilingSystemKind, 'drywall-flat'>, { skuId: string; recipeId: string; ruleId: string }>> = {
  'act-drop-2x2': { skuId: 'cl-act-tile-2x2', recipeId: 'ceiling:act-drop-grid', ruleId: 'tiles' },
  'act-drop-2x4': { skuId: 'cl-act-tile-2x4', recipeId: 'ceiling:act-drop-grid', ruleId: 'tiles' },
  'tg-cedar-plank': { skuId: 'cl-tg-cedar-plank', recipeId: 'ceiling:tg-wood-plank', ruleId: 'planks' },
  'tg-pine-plank': { skuId: 'cl-tg-pine-plank', recipeId: 'ceiling:tg-wood-plank', ruleId: 'planks' },
  'pressed-tin-tile': { skuId: 'cl-pressed-tin-tile', recipeId: 'ceiling:pressed-tin-tile', ruleId: 'tiles' },
  'exposed-painted-deck': { skuId: 'cl-dryfall-paint', recipeId: 'ceiling:exposed-painted-deck', ruleId: 'dryfall' },
}

export function calcCeilingJob(input: CeilingJobInput): EvaluatedSurfaceJob {
  const safeArea = Number.isFinite(input.netAreaSqft) ? Math.max(0, input.netAreaSqft) : 0
  const fallbackPerim = safeArea > 0 ? Math.ceil(Math.sqrt(safeArea) * 4) : 0
  const safePerim =
    input.perimeterLf !== undefined
      ? (Number.isFinite(input.perimeterLf) ? Math.max(0, input.perimeterLf) : 0)
      : fallbackPerim

  if (input.ceilingSystem === 'drywall-flat') {
    const dw = calcDrywallJob({
      netAreaSqft: safeArea,
      boardKind: 'ceiling-sag-resistant-5/8',
      sheetSize: '4x12',
      finishLevel: 4,
      corners: 0,
      perimeterLf: safePerim,
      wastePct: input.wastePct,
      laborRateUsd: input.laborRateUsd,
      override: input.override,
      customRecipes: input.customRecipes,
      customSkus: input.customSkus,
    })
    return { ...dw, domain: 'ceiling', substrate: 'ceiling' }
  }

  const sys: Exclude<CeilingSystemKind, 'drywall-flat'> =
    typeof input.ceilingSystem === 'string' && Object.hasOwn(CEILING_MAP, input.ceilingSystem)
      ? (input.ceilingSystem as Exclude<CeilingSystemKind, 'drywall-flat'>)
      : 'act-drop-2x2'
  const mapped = CEILING_MAP[sys]
  const recipe = resolveRecipe(mapped.recipeId, input.customRecipes)
  const patches: MaterialRulePatch[] = [{ ruleId: mapped.ruleId, skuId: mapped.skuId }]
  // ASTM C635 / CISCA: 2x4 lay-in grids omit intermediate 2 ft cross tees (~0.26 LF/sqft vs 0.52 for 2x2)
  if (sys === 'act-drop-2x4') {
    patches.push({ ruleId: 'cross-tees', factor: 0.26 })
  }

  return evaluateSurfaceJob({
    recipe,
    metrics: {
      netAreaSqft: safeArea,
      perimeterLf: safePerim,
    },
    ctx: { laborRateUsd: input.laborRateUsd },
    override: mergeOverride(patches, input.override, input.wastePct),
    customSkus: input.customSkus,
  })
}

// ═══════════════════════════════════════════════════════════
// 14. Exterior Decking, Patio Hardscape & Soffit/Fascia
// ═══════════════════════════════════════════════════════════

export type DeckingJobInput = SharedCalcOptions & {
  readonly netAreaSqft: number
  readonly deckingKind?: DeckingKind
  readonly perimeterLf?: number
  readonly wastePct?: number
}

const DECKING_MAP: Readonly<Record<DeckingKind, { skuId: string; recipeId: string; ruleId: string }>> = {
  'composite-trex': { skuId: 'dk-composite-board', recipeId: 'decking:composite-deck', ruleId: 'boards' },
  'pressure-treated-pine': { skuId: 'dk-pt-pine-board', recipeId: 'decking:wood-deck', ruleId: 'boards' },
  'western-red-cedar-deck': { skuId: 'dk-cedar-board', recipeId: 'decking:wood-deck', ruleId: 'boards' },
  'ipe-hardwood-deck': { skuId: 'dk-ipe-board', recipeId: 'decking:wood-deck', ruleId: 'boards' },
  'porcelain-exterior-paver': { skuId: 'dk-porcelain-paver', recipeId: 'decking:exterior-paver-patio', ruleId: 'pavers' },
  'concrete-paver-patio': { skuId: 'dk-concrete-paver', recipeId: 'decking:exterior-paver-patio', ruleId: 'pavers' },
  'waterproof-deck-membrane': { skuId: 'dk-waterproof-membrane', recipeId: 'decking:waterproof-membrane', ruleId: 'membrane' },
}

export function calcDeckingJob(input: DeckingJobInput): EvaluatedSurfaceJob {
  const kind: DeckingKind =
    typeof input.deckingKind === 'string' && Object.hasOwn(DECKING_MAP, input.deckingKind)
      ? input.deckingKind
      : 'composite-trex'
  const mapped = DECKING_MAP[kind]
  const recipe = resolveRecipe(mapped.recipeId, input.customRecipes)
  const safeArea = Number.isFinite(input.netAreaSqft) ? Math.max(0, input.netAreaSqft) : 0
  const fallbackPerim = safeArea > 0 ? Math.ceil(Math.sqrt(safeArea) * 4) : 0
  const safePerim =
    input.perimeterLf !== undefined
      ? (Number.isFinite(input.perimeterLf) ? Math.max(0, input.perimeterLf) : 0)
      : fallbackPerim
  const patches: MaterialRulePatch[] = [{ ruleId: mapped.ruleId, skuId: mapped.skuId }]

  return evaluateSurfaceJob({
    recipe,
    metrics: {
      netAreaSqft: safeArea,
      perimeterLf: safePerim,
    },
    ctx: { laborRateUsd: input.laborRateUsd },
    override: mergeOverride(patches, input.override, input.wastePct),
    customSkus: input.customSkus,
  })
}

export type SoffitFasciaJobInput = SharedCalcOptions & {
  readonly eaveLf: number
  readonly rakeLf?: number
  readonly soffitFasciaKind?: SoffitFasciaKind
  readonly overhangFt?: number
  readonly wastePct?: number
}

const SOFFIT_SKU_MAP: Readonly<Record<SoffitFasciaKind, string>> = {
  'vinyl-vented-soffit': 'sf-vented-vinyl',
  'aluminum-vented-soffit': 'sf-vented-aluminum',
  'fiber-cement-vented-soffit': 'sf-vented-hardie',
  'cedar-tg-soffit': 'sf-vented-cedar',
}

export function calcSoffitFasciaJob(input: SoffitFasciaJobInput): EvaluatedSurfaceJob {
  const kind: SoffitFasciaKind =
    typeof input.soffitFasciaKind === 'string' && Object.hasOwn(SOFFIT_SKU_MAP, input.soffitFasciaKind)
      ? input.soffitFasciaKind
      : 'vinyl-vented-soffit'
  const recipe = resolveRecipe('decking:soffit-fascia-envelope', input.customRecipes)
  const safeEave = Number.isFinite(input.eaveLf) ? Math.max(0, input.eaveLf) : 0
  const safeRake = input.rakeLf !== undefined && Number.isFinite(input.rakeLf) ? Math.max(0, input.rakeLf) : 0
  const safeOverhang =
    input.overhangFt !== undefined && Number.isFinite(input.overhangFt) ? Math.max(0, input.overhangFt) : 1.5
  const patches: MaterialRulePatch[] = [
    { ruleId: 'soffit', skuId: SOFFIT_SKU_MAP[kind], factor: safeOverhang },
  ]

  return evaluateSurfaceJob({
    recipe,
    metrics: {
      netAreaSqft: round2(safeEave * safeOverhang),
      eaveLf: safeEave,
      rakeLf: safeRake,
    },
    ctx: { laborRateUsd: input.laborRateUsd },
    override: mergeOverride(patches, input.override, input.wastePct),
    customSkus: input.customSkus,
  })
}

// ═══════════════════════════════════════════════════════════
// 15. Interior Finish Trim & Molding
// ═══════════════════════════════════════════════════════════

export type TrimMoldingJobInput = SharedCalcOptions & {
  readonly perimeterLf: number
  readonly openingPerimeterLf?: number
  readonly trimPackage?: TrimPackageKind
  readonly wastePct?: number
}

export function calcTrimMoldingJob(input: TrimMoldingJobInput): EvaluatedSurfaceJob {
  const pkg = input.trimPackage ?? 'craftsman-square'
  const recipe = resolveRecipe('trim:interior-molding-package', input.customRecipes)
  const safePerim = Number.isFinite(input.perimeterLf) ? Math.max(0, input.perimeterLf) : 0
  const safeOpen =
    input.openingPerimeterLf !== undefined && Number.isFinite(input.openingPerimeterLf)
      ? Math.max(0, input.openingPerimeterLf)
      : 0
  const finishLevel =
    pkg === 'luxury-crown-wainscot' ? 5 : pkg === 'craftsman-square' ? 4 : 3

  const patches: MaterialRulePatch[] = []
  if (pkg === 'modern-minimal') {
    patches.push({ ruleId: 'baseboard', skuId: 'tr-baseboard-modern' })
  }

  // Total molding LF drives finish nails, wood filler/caulk, and urethane trim enamel (handles casing-only & multi-tier packages)
  const totalMoldingLf =
    safePerim + safeOpen + (finishLevel >= 4 ? safePerim : 0) + (finishLevel >= 5 ? safePerim : 0)

  return evaluateSurfaceJob({
    recipe,
    metrics: {
      netAreaSqft: 0,
      perimeterLf: safePerim,
      openingPerimeterLf: safeOpen,
      edgeLf: totalMoldingLf,
    },
    ctx: {
      finishLevel,
      coats: 2,
      laborRateUsd: input.laborRateUsd,
    },
    override: mergeOverride(patches, input.override, input.wastePct),
    customSkus: input.customSkus,
  })
}
