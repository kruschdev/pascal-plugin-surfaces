/**
 * Declarative Job-Driven Material Recipe Engine (`src/surfaces/recipes.ts`).
 *
 * Defines HOW every surface job computes its required materials from 3D geometry + job options:
 *   `SurfaceJobRecipe` = ordered physical assembly layers + parametric `MaterialRule[]`.
 *
 * Supports:
 * - Built-in Rough-In-calibrated recipes across all 15 surface domains
 * - Per-node `RecipeOverride` (swap SKUs, tweak waste/coverage/price, disable items, add extra rules)
 * - Custom user/MCP `SurfaceJobRecipe` definitions passed alongside or merged with built-ins
 *
 * Pure framework-free TypeScript: zero `three`, `react`, `@pascal-app/*`, `next`, or `node:*`.
 */

import { type MaterialSku, type MaterialUnit, getMaterialSku } from './catalog'
import {
  type ClimateZone,
  type DrywallFinishLevel,
  type FlooringInstallMethod,
  type SurfaceDomain,
  type SurfaceSubstrate,
  round2,
} from './tables'

export type MaterialDriver =
  | 'net-area-sqft'
  | 'gross-area-sqft'
  | 'pitched-roof-sqft'
  | 'perimeter-lf'
  | 'opening-count'
  | 'opening-perimeter-lf'
  | 'door-count'
  | 'corner-count'
  | 'edge-lf'
  | 'cutout-count'
  | 'eave-lf'
  | 'rake-lf'
  | 'ridge-lf'
  | 'ridge-hip-lf'
  | 'valley-lf'
  | 'wall-flashing-lf'
  | 'roof-penetration-count'
  | 'eave-bay-count'
  | 'exterior-box-count'
  | 'overhang-edge-lf'
  | 'parent-rule-qty'
  | 'fixed'

export type MaterialRole =
  | 'primary'
  | 'substrate'
  | 'underlayment'
  | 'waterproofing'
  | 'wrb'
  | 'primer'
  | 'finish'
  | 'adhesive'
  | 'fastener'
  | 'flashing'
  | 'trim'
  | 'sealer'
  | 'consumable'

export type MaterialRuleCondition = {
  readonly wetArea?: boolean
  readonly fireRated?: boolean
  readonly includePrimer?: boolean
  readonly needsLeveling?: boolean
  readonly requiresIceShield?: boolean
  readonly minFinishLevel?: DrywallFinishLevel
  readonly minOverhangIn?: number
  readonly installMethods?: readonly FlooringInstallMethod[]
  readonly substrateWood?: boolean
  readonly substrateConcrete?: boolean
  readonly isTwoCmSlab?: boolean
  readonly hasCrawlspace?: boolean
  readonly needsVaporBarrier?: boolean
  readonly needsSealer?: boolean
  readonly hasTexture?: boolean
}

export type MaterialRule = {
  readonly id: string
  readonly skuId: string
  readonly role: MaterialRole
  readonly driver: MaterialDriver
  readonly parentRuleId?: string
  /** Scalar multiplier applied to driver value before dividing by coverage (default 1). */
  readonly factor?: number
  /** Override SKU's `coveragePerUnit` (e.g., finish-dependent paint or tile-size thinset). */
  readonly coverageOverride?: number
  /** Apply job waste % (default false unless set true). */
  readonly applyWaste?: boolean
  /** Override job waste % for this specific material rule. */
  readonly wastePctOverride?: number
  /** Multiply output by `ctx.coats` or `ctx.layers` when specified. */
  readonly scaleBy?: 'coats' | 'layers' | 'finish-compound' | 'finish-tape' | 'pattern-waste' | 'thickness-in'
  /** Quantity rounding rule (default 'ceil'). */
  readonly rounding?: 'ceil' | 'tenth' | 'exact'
  readonly minQuantity?: number
  readonly when?: MaterialRuleCondition
  readonly formulaNote?: string
}

export type SurfaceAssemblyLayer = {
  readonly name: string
  readonly thicknessMm: number
  readonly colorHex: string
  readonly roughness: number
  readonly metalness: number
  readonly opacity?: number
  readonly skuId?: string
}

export type SurfaceJobRecipe = {
  readonly id: string
  readonly domain: SurfaceDomain
  readonly substrate: SurfaceSubstrate
  readonly label: string
  readonly description: string
  readonly defaultWastePct: number
  readonly codeRef?: string
  readonly layers: readonly SurfaceAssemblyLayer[]
  readonly rules: readonly MaterialRule[]
}

export type MaterialRulePatch = {
  readonly ruleId: string
  readonly skuId?: string
  readonly factor?: number
  readonly coverageOverride?: number
  readonly wastePctOverride?: number
  readonly unitMaterialUsdOverride?: number
  readonly disabled?: boolean
}

export type RecipeOverride = {
  readonly wastePct?: number
  readonly rulePatches?: readonly MaterialRulePatch[]
  readonly extraRules?: readonly MaterialRule[]
}

export type JobGeometryMetrics = {
  readonly netAreaSqft: number
  readonly grossAreaSqft?: number
  readonly pitchedRoofSqft?: number
  readonly perimeterLf?: number
  readonly openingCount?: number
  readonly openingPerimeterLf?: number
  readonly doorCount?: number
  readonly cornerCount?: number
  readonly edgeLf?: number
  readonly cutoutCount?: number
  readonly eaveLf?: number
  readonly rakeLf?: number
  readonly ridgeLf?: number
  readonly ridgeHipLf?: number
  readonly valleyLf?: number
  readonly wallFlashingLf?: number
  readonly roofPenetrationCount?: number
  readonly eaveBayCount?: number
  readonly exteriorBoxCount?: number
  readonly overhangEdgeLf?: number
}

export type JobEvaluationContext = {
  readonly climateZone?: ClimateZone
  readonly wetArea?: boolean
  readonly fireRated?: boolean
  readonly includePrimer?: boolean
  readonly needsLeveling?: boolean
  readonly requiresIceShield?: boolean
  readonly finishLevel?: DrywallFinishLevel
  readonly finishCompoundMult?: number
  readonly finishTapeMult?: number
  readonly coats?: number
  readonly layers?: number
  readonly patternWasteMult?: number
  readonly thicknessIn?: number
  readonly overhangIn?: number
  readonly installMethod?: FlooringInstallMethod
  readonly substrateWood?: boolean
  readonly substrateConcrete?: boolean
  readonly isTwoCmSlab?: boolean
  readonly hasCrawlspace?: boolean
  readonly needsVaporBarrier?: boolean
  readonly needsSealer?: boolean
  readonly hasTexture?: boolean
  readonly priceMultiplier?: number
  readonly laborRateUsd?: number
}

export type EvaluatedMaterialLine = {
  readonly ruleId: string
  readonly skuId: string
  readonly domain: SurfaceDomain
  readonly category: string
  readonly role: MaterialRole
  readonly label: string
  readonly unit: MaterialUnit
  readonly driver: MaterialDriver
  readonly driverValue: number
  readonly quantity: number
  readonly unitMaterialUsd: number
  readonly materialUsd: number
  readonly laborHours: number
  readonly laborUsd: number
  readonly totalUsd: number
  readonly formulaNote: string
}

export type EvaluatedSurfaceJob = {
  readonly recipeId: string
  readonly domain: SurfaceDomain
  readonly label: string
  readonly substrate: SurfaceSubstrate
  readonly netAreaSqft: number
  readonly lines: readonly EvaluatedMaterialLine[]
  readonly totalMaterialUsd: number
  readonly totalLaborHours: number
  readonly totalLaborUsd: number
  readonly totalUsd: number
}

function conditionMatches(when: MaterialRuleCondition | undefined, ctx: JobEvaluationContext): boolean {
  if (when === undefined) return true
  if (typeof (when as unknown) === 'boolean') return Boolean(when)
  if (!when || typeof when !== 'object') return false
  if (when.wetArea !== undefined && Boolean(ctx.wetArea) !== when.wetArea) return false
  if (when.fireRated !== undefined && Boolean(ctx.fireRated) !== when.fireRated) return false
  if (when.includePrimer !== undefined && Boolean(ctx.includePrimer) !== when.includePrimer) return false
  if (when.needsLeveling !== undefined && Boolean(ctx.needsLeveling) !== when.needsLeveling) return false
  if (when.requiresIceShield !== undefined && Boolean(ctx.requiresIceShield) !== when.requiresIceShield) return false
  const finishLvl =
    typeof ctx.finishLevel === 'number' && Number.isFinite(ctx.finishLevel) ? ctx.finishLevel : 4
  if (when.minFinishLevel !== undefined && finishLvl < when.minFinishLevel) return false
  const overhang =
    typeof ctx.overhangIn === 'number' && Number.isFinite(ctx.overhangIn) ? ctx.overhangIn : 0
  if (when.minOverhangIn !== undefined && overhang < when.minOverhangIn) return false
  if (when.installMethods !== undefined) {
    if (!Array.isArray(when.installMethods) || !ctx.installMethod || !when.installMethods.includes(ctx.installMethod)) {
      return false
    }
  }
  if (when.substrateWood !== undefined && Boolean(ctx.substrateWood) !== when.substrateWood) return false
  if (when.substrateConcrete !== undefined && Boolean(ctx.substrateConcrete) !== when.substrateConcrete) return false
  if (when.isTwoCmSlab !== undefined && Boolean(ctx.isTwoCmSlab) !== when.isTwoCmSlab) return false
  if (when.hasCrawlspace !== undefined && Boolean(ctx.hasCrawlspace) !== when.hasCrawlspace) return false
  if (when.needsVaporBarrier !== undefined && Boolean(ctx.needsVaporBarrier) !== when.needsVaporBarrier) return false
  if (when.needsSealer !== undefined && Boolean(ctx.needsSealer) !== when.needsSealer) return false
  if (when.hasTexture !== undefined && Boolean(ctx.hasTexture) !== when.hasTexture) return false
  return true
}

function safeMetric(v: number | undefined): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : 0
}

function resolveDriverValue(
  driver: MaterialDriver,
  metrics: JobGeometryMetrics,
  evaluatedByRuleId: ReadonlyMap<string, number>,
  parentRuleId?: string,
): number {
  switch (driver) {
    case 'net-area-sqft':
      return safeMetric(metrics.netAreaSqft)
    case 'gross-area-sqft':
      return safeMetric(metrics.grossAreaSqft ?? metrics.netAreaSqft)
    case 'pitched-roof-sqft':
      return safeMetric(metrics.pitchedRoofSqft ?? metrics.netAreaSqft)
    case 'perimeter-lf':
      return safeMetric(metrics.perimeterLf)
    case 'opening-count':
      return safeMetric(metrics.openingCount)
    case 'opening-perimeter-lf':
      return safeMetric(metrics.openingPerimeterLf ?? safeMetric(metrics.openingCount) * 16)
    case 'door-count':
      return safeMetric(metrics.doorCount)
    case 'corner-count':
      return safeMetric(metrics.cornerCount)
    case 'edge-lf':
      return safeMetric(metrics.edgeLf)
    case 'cutout-count':
      return safeMetric(metrics.cutoutCount)
    case 'eave-lf':
      return safeMetric(metrics.eaveLf)
    case 'rake-lf':
      return safeMetric(metrics.rakeLf)
    case 'ridge-lf':
      return safeMetric(metrics.ridgeLf ?? metrics.ridgeHipLf)
    case 'ridge-hip-lf':
      return safeMetric(metrics.ridgeHipLf)
    case 'valley-lf':
      return safeMetric(metrics.valleyLf)
    case 'wall-flashing-lf':
      return safeMetric(metrics.wallFlashingLf)
    case 'roof-penetration-count':
      return safeMetric(metrics.roofPenetrationCount)
    case 'eave-bay-count':
      return safeMetric(metrics.eaveBayCount)
    case 'exterior-box-count':
      return safeMetric(metrics.exteriorBoxCount)
    case 'overhang-edge-lf':
      return safeMetric(metrics.overhangEdgeLf)
    case 'parent-rule-qty':
      return parentRuleId ? safeMetric(evaluatedByRuleId.get(parentRuleId)) : 0
    case 'fixed':
      return 1
  }
}

/**
 * Evaluate a `SurfaceJobRecipe` against concrete 3D geometry metrics, context flags,
 * optional per-node `RecipeOverride`, and optional custom SKUs.
 */
export function evaluateSurfaceJob(params: {
  readonly recipe: SurfaceJobRecipe
  readonly metrics: JobGeometryMetrics
  readonly ctx?: JobEvaluationContext
  readonly override?: RecipeOverride
  readonly customSkus?: Readonly<Record<string, MaterialSku>>
}): EvaluatedSurfaceJob {
  const { recipe, metrics, override, customSkus } = params
  const ctx: JobEvaluationContext = params.ctx ?? {}
  const laborRateUsd =
    typeof ctx.laborRateUsd === 'number' && Number.isFinite(ctx.laborRateUsd)
      ? Math.max(0, ctx.laborRateUsd)
      : 65
  const rawDefaultWaste =
    typeof recipe.defaultWastePct === 'number' && Number.isFinite(recipe.defaultWastePct)
      ? Math.max(0, recipe.defaultWastePct)
      : 0
  const baseWastePct =
    typeof override?.wastePct === 'number' && Number.isFinite(override.wastePct)
      ? Math.max(0, override.wastePct)
      : rawDefaultWaste
  const patchByRule = new Map<string, MaterialRulePatch>()
  const rawPatches = Array.isArray(override?.rulePatches) ? override.rulePatches : []
  for (const patch of rawPatches) {
    if (patch && typeof patch.ruleId === 'string') {
      patchByRule.set(patch.ruleId, patch)
    }
  }

  const baseRules = Array.isArray(recipe.rules) ? recipe.rules : []
  const rawExtra = Array.isArray(override?.extraRules) ? override.extraRules : []
  const allRules: readonly MaterialRule[] = [...baseRules, ...rawExtra]
  const evaluatedQty = new Map<string, number>()
  const lines: EvaluatedMaterialLine[] = []

  let totalMaterialUsd = 0
  let totalLaborHours = 0
  let totalLaborUsd = 0

  for (const rule of allRules) {
    if (!rule || typeof rule !== 'object' || typeof rule.id !== 'string') continue
    const patch = patchByRule.get(rule.id)
    if (patch?.disabled) continue
    if (!conditionMatches(rule.when, ctx)) continue

    const skuId = patch?.skuId ?? rule.skuId
    const sku = getMaterialSku(skuId, customSkus)
    if (!sku) continue

    const minQuantity =
      typeof rule.minQuantity === 'number' && Number.isFinite(rule.minQuantity)
        ? Math.max(0, rule.minQuantity)
        : 0
    const driverValue = resolveDriverValue(rule.driver, metrics, evaluatedQty, rule.parentRuleId)
    if (!Number.isFinite(driverValue) || (driverValue <= 0 && minQuantity <= 0)) continue

    const rawFactor = patch?.factor ?? rule.factor ?? 1
    const factor = typeof rawFactor === 'number' && Number.isFinite(rawFactor) ? Math.max(0, rawFactor) : 0
    const rawCov = patch?.coverageOverride ?? rule.coverageOverride ?? sku.coveragePerUnit
    const coverage = typeof rawCov === 'number' && Number.isFinite(rawCov) ? Math.max(1e-6, rawCov) : 1

    let scaleMult = 1
    if (rule.scaleBy === 'coats') {
      scaleMult =
        typeof ctx.coats === 'number' && Number.isFinite(ctx.coats) ? Math.max(1, ctx.coats) : 2
    } else if (rule.scaleBy === 'layers') {
      scaleMult =
        typeof ctx.layers === 'number' && Number.isFinite(ctx.layers) ? Math.max(1, ctx.layers) : 1
    } else if (rule.scaleBy === 'finish-compound') {
      scaleMult =
        typeof ctx.finishCompoundMult === 'number' && Number.isFinite(ctx.finishCompoundMult)
          ? Math.max(0, ctx.finishCompoundMult)
          : 1
    } else if (rule.scaleBy === 'finish-tape') {
      scaleMult =
        typeof ctx.finishTapeMult === 'number' && Number.isFinite(ctx.finishTapeMult)
          ? Math.max(0, ctx.finishTapeMult)
          : 1
    } else if (rule.scaleBy === 'thickness-in') {
      scaleMult =
        typeof ctx.thicknessIn === 'number' && Number.isFinite(ctx.thicknessIn)
          ? Math.max(0.5, ctx.thicknessIn)
          : 2
    }

    if (!Number.isFinite(scaleMult) || scaleMult <= 0) continue

    let wastePct = 0
    if (rule.applyWaste) {
      const base =
        typeof patch?.wastePctOverride === 'number' && Number.isFinite(patch.wastePctOverride)
          ? Math.max(0, patch.wastePctOverride)
          : typeof rule.wastePctOverride === 'number' && Number.isFinite(rule.wastePctOverride)
            ? Math.max(0, rule.wastePctOverride)
            : baseWastePct
      const patMult =
        typeof ctx.patternWasteMult === 'number' && Number.isFinite(ctx.patternWasteMult)
          ? Math.max(0, ctx.patternWasteMult)
          : 1
      wastePct = rule.scaleBy === 'pattern-waste' ? base * patMult : base
    }
    const wasteMult = 1 + Math.max(0, wastePct) / 100

    const rawQty = ((driverValue * factor) / coverage) * wasteMult * scaleMult
    if (!Number.isFinite(rawQty)) continue
    const rounding = rule.rounding ?? 'ceil'
    let qty =
      rounding === 'ceil'
        ? Math.ceil(rawQty)
        : rounding === 'tenth'
          ? Math.ceil(rawQty * 10) / 10
          : round2(rawQty)

    if (rule.minQuantity !== undefined && minQuantity > 0 && driverValue > 0) {
      qty = Math.max(minQuantity, qty)
    }
    if (!Number.isFinite(qty) || qty <= 0) continue

    evaluatedQty.set(rule.id, qty)

    const safePriceMult =
      typeof ctx.priceMultiplier === 'number' && Number.isFinite(ctx.priceMultiplier)
        ? Math.max(0, ctx.priceMultiplier)
        : 1
    const priceMult = rule.role === 'primary' || rule.role === 'finish' ? safePriceMult : 1
    const safeSkuUnitUsd = Number.isFinite(sku.unitMaterialUsd) ? Math.max(0, sku.unitMaterialUsd) : 0
    const baseUnitMat =
      typeof patch?.unitMaterialUsdOverride === 'number' && Number.isFinite(patch.unitMaterialUsdOverride)
        ? Math.max(0, patch.unitMaterialUsdOverride)
        : safeSkuUnitUsd
    const unitMat = round2(baseUnitMat * priceMult)
    const matUsd = round2(qty * unitMat)
    const safeLaborHrsPerUnit =
      typeof sku.laborHrsPerUnit === 'number' && Number.isFinite(sku.laborHrsPerUnit)
        ? Math.max(0, sku.laborHrsPerUnit)
        : 0
    const labHrs = round2(qty * safeLaborHrsPerUnit)
    const labUsd = round2(labHrs * laborRateUsd)
    const lineTotal = round2(matUsd + labUsd)

    totalMaterialUsd += matUsd
    totalLaborHours += labHrs
    totalLaborUsd += labUsd

    lines.push({
      ruleId: rule.id,
      skuId: sku.id,
      domain: sku.domain,
      category: sku.category,
      role: rule.role,
      label: sku.label,
      unit: sku.unit,
      driver: rule.driver,
      driverValue: round2(driverValue),
      quantity: qty,
      unitMaterialUsd: unitMat,
      materialUsd: matUsd,
      laborHours: labHrs,
      laborUsd: labUsd,
      totalUsd: lineTotal,
      formulaNote:
        rule.formulaNote ??
        `${round2(driverValue)} ${rule.driver} × ${factor} / ${coverage}${wastePct > 0 ? ` (+${round2(wastePct)}% waste)` : ''}`,
    })
  }

  return {
    recipeId: recipe.id,
    domain: recipe.domain,
    label: recipe.label,
    substrate: recipe.substrate,
    netAreaSqft: round2(safeMetric(metrics.netAreaSqft)),
    lines,
    totalMaterialUsd: round2(totalMaterialUsd),
    totalLaborHours: round2(totalLaborHours),
    totalLaborUsd: round2(totalLaborUsd),
    totalUsd: round2(totalMaterialUsd + totalLaborUsd),
  }
}

// ═══════════════════════════════════════════════════════════
// Built-In Declarative Surface Job Recipes (All 15 Domains)
// ═══════════════════════════════════════════════════════════

const BUILTIN_RECIPE_LIST: readonly SurfaceJobRecipe[] = [
  // ─── 1. Drywall Recipes ────────────────────────────────────
  {
    id: 'drywall:standard-interior',
    domain: 'drywall',
    substrate: 'wall-interior',
    label: '1/2" Standard Drywall + GA-214 Finish',
    description: 'Standard 1/2" gypsum board with screws, paper joint tape, GA-214 finish compound, and corner bead.',
    defaultWastePct: 10,
    codeRef: 'IRC R702 / GA-214',
    layers: [
      { name: '1/2" Gypsum Board', thicknessMm: 12.7, colorHex: '#eceae4', roughness: 0.88, metalness: 0, skuId: 'dw-sheet-half-4x8' },
      { name: 'GA-214 Joint Tape & Compound', thicknessMm: 2.0, colorHex: '#f8fafc', roughness: 0.82, metalness: 0, skuId: 'dw-compound-allpurpose' },
    ],
    rules: [
      { id: 'sheets', skuId: 'dw-sheet-half-4x8', role: 'primary', driver: 'net-area-sqft', applyWaste: true, scaleBy: 'layers', formulaNote: 'net sqft / sheet coverage + waste × layers' },
      { id: 'screws', skuId: 'dw-screws-125-lb', role: 'fastener', driver: 'parent-rule-qty', parentRuleId: 'sheets', factor: 32, formulaNote: '32 screws/sheet @ 16" OC (200 screws/lb)' },
      { id: 'tape', skuId: 'dw-tape-paper-500', role: 'finish', driver: 'parent-rule-qty', parentRuleId: 'sheets', factor: 6, scaleBy: 'finish-tape', when: { minFinishLevel: 1 }, formulaNote: '6 lf joint tape per sheet (500 ft roll)' },
      { id: 'compound', skuId: 'dw-compound-allpurpose', role: 'finish', driver: 'net-area-sqft', factor: 0.16, coverageOverride: 61.7, scaleBy: 'finish-compound', when: { minFinishLevel: 1 }, formulaNote: '0.16 lbs/sqft × GA-214 level factor (61.7 lb / 4.5-gal bucket ≈ 385 sqft @ L4)' },
      { id: 'texture', skuId: 'dw-texture-mud', role: 'finish', driver: 'net-area-sqft', when: { hasTexture: true }, formulaNote: '50 lb texture bag per 400 sqft' },
      { id: 'corner-bead', skuId: 'dw-corner-bead-8ft', role: 'trim', driver: 'corner-count', factor: 8, when: { minFinishLevel: 1 }, formulaNote: '1 × 8 ft corner bead per corner' },
    ],
  },
  {
    id: 'drywall:moisture-resistant',
    domain: 'drywall',
    substrate: 'wall-interior',
    label: '1/2" Mold-Resistant Green/Purple Drywall',
    description: 'High-moisture gypsum board for bathrooms, kitchens, laundry, and mudrooms per IRC R702.3.7.',
    defaultWastePct: 10,
    codeRef: 'IRC R702.3.7 / GA-214',
    layers: [
      { name: '1/2" Mold-Resistant Board', thicknessMm: 12.7, colorHex: '#8ab89d', roughness: 0.86, metalness: 0, skuId: 'dw-sheet-mold-4x8' },
      { name: 'Moisture-Resistant Tape & Mud', thicknessMm: 2.0, colorHex: '#f8fafc', roughness: 0.82, metalness: 0, skuId: 'dw-compound-allpurpose' },
    ],
    rules: [
      { id: 'sheets', skuId: 'dw-sheet-mold-4x8', role: 'primary', driver: 'net-area-sqft', applyWaste: true, scaleBy: 'layers' },
      { id: 'screws', skuId: 'dw-screws-125-lb', role: 'fastener', driver: 'parent-rule-qty', parentRuleId: 'sheets', factor: 32 },
      { id: 'tape', skuId: 'dw-tape-mesh-300', role: 'finish', driver: 'parent-rule-qty', parentRuleId: 'sheets', factor: 6, scaleBy: 'finish-tape', when: { minFinishLevel: 1 } },
      { id: 'compound', skuId: 'dw-compound-allpurpose', role: 'finish', driver: 'net-area-sqft', factor: 0.16, coverageOverride: 61.7, scaleBy: 'finish-compound', when: { minFinishLevel: 1 } },
      { id: 'corner-bead', skuId: 'dw-corner-bead-8ft', role: 'trim', driver: 'corner-count', factor: 8, when: { minFinishLevel: 1 } },
    ],
  },
  {
    id: 'drywall:fire-rated-type-x',
    domain: 'drywall',
    substrate: 'wall-interior',
    label: '5/8" Type X Fire-Rated Drywall (Double Layer)',
    description: 'Garage-to-living fire separation assembly per IRC R302.6 with 1-5/8" screws and fire-taped seams.',
    defaultWastePct: 10,
    codeRef: 'IRC R302.6',
    layers: [
      { name: '5/8" Type X Base Layer', thicknessMm: 15.9, colorHex: '#dfd8cc', roughness: 0.88, metalness: 0, skuId: 'dw-sheet-typex-4x8' },
      { name: '5/8" Type X Face Layer', thicknessMm: 15.9, colorHex: '#e8e2d7', roughness: 0.88, metalness: 0, skuId: 'dw-sheet-typex-4x8' },
    ],
    rules: [
      { id: 'sheets', skuId: 'dw-sheet-typex-4x8', role: 'primary', driver: 'net-area-sqft', applyWaste: true, scaleBy: 'layers', formulaNote: 'IRC R302.6 double-layer 5/8" Type X' },
      { id: 'screws', skuId: 'dw-screws-162-lb', role: 'fastener', driver: 'parent-rule-qty', parentRuleId: 'sheets', factor: 32, formulaNote: '1-5/8" coarse screws for 5/8" Type X' },
      { id: 'tape', skuId: 'dw-tape-paper-500', role: 'finish', driver: 'parent-rule-qty', parentRuleId: 'sheets', factor: 6, scaleBy: 'finish-tape', when: { minFinishLevel: 1 } },
      { id: 'compound', skuId: 'dw-compound-allpurpose', role: 'finish', driver: 'net-area-sqft', factor: 0.16, coverageOverride: 61.7, scaleBy: 'finish-compound', when: { minFinishLevel: 1 } },
      { id: 'corner-bead', skuId: 'dw-corner-bead-8ft', role: 'trim', driver: 'corner-count', factor: 8, when: { minFinishLevel: 1 } },
    ],
  },
  {
    id: 'drywall:soundproof-acoustic',
    domain: 'drywall',
    substrate: 'wall-interior',
    label: '5/8" QuietRock Soundproof Acoustic Drywall',
    description: 'High-STC damped acoustic gypsum board with perimeter acoustic sealant.',
    defaultWastePct: 10,
    codeRef: 'IBC 1206 / STC 52+',
    layers: [
      { name: '5/8" Acoustic Damped Gypsum', thicknessMm: 15.9, colorHex: '#cdd5df', roughness: 0.85, metalness: 0, skuId: 'dw-sheet-sound-4x8' },
    ],
    rules: [
      { id: 'sheets', skuId: 'dw-sheet-sound-4x8', role: 'primary', driver: 'net-area-sqft', applyWaste: true, scaleBy: 'layers' },
      { id: 'screws', skuId: 'dw-screws-162-lb', role: 'fastener', driver: 'parent-rule-qty', parentRuleId: 'sheets', factor: 32 },
      { id: 'tape', skuId: 'dw-tape-paper-500', role: 'finish', driver: 'parent-rule-qty', parentRuleId: 'sheets', factor: 6, scaleBy: 'finish-tape', when: { minFinishLevel: 1 } },
      { id: 'compound', skuId: 'dw-compound-lightweight', role: 'finish', driver: 'net-area-sqft', factor: 0.16, coverageOverride: 61.7, scaleBy: 'finish-compound', when: { minFinishLevel: 1 } },
      { id: 'sealant', skuId: 'dw-acoustic-sealant', role: 'sealer', driver: 'perimeter-lf', factor: 2, formulaNote: 'Top & bottom perimeter acoustic caulk' },
    ],
  },

  // ─── 2. Paint & Coatings Recipes ───────────────────────────
  {
    id: 'paint:interior-wall-system',
    domain: 'paint',
    substrate: 'wall-interior',
    label: 'Interior Latex Wall Paint System (Primer + Coats + Supplies)',
    description: 'BrushWise interior painting system with PVA drywall primer, finish topcoat, trim enamel, caulk, tape, rollers, and brushes.',
    defaultWastePct: 0,
    codeRef: 'SSPC / MPI',
    layers: [
      { name: 'PVA Drywall Sealer Primer', thicknessMm: 0.1, colorHex: '#f8fafc', roughness: 0.92, metalness: 0, skuId: 'pt-primer-pva' },
      { name: 'Interior Acrylic Finish Coats', thicknessMm: 0.2, colorHex: '#f1efe8', roughness: 0.75, metalness: 0, skuId: 'pt-interior-latex' },
    ],
    rules: [
      { id: 'primer', skuId: 'pt-primer-pva', role: 'primer', driver: 'net-area-sqft', coverageOverride: 300, rounding: 'tenth', when: { includePrimer: true }, formulaNote: '1 coat PVA primer @ 300 sqft/gal' },
      { id: 'topcoat', skuId: 'pt-interior-latex', role: 'primary', driver: 'net-area-sqft', scaleBy: 'coats', rounding: 'tenth', formulaNote: 'net sqft × coats / sheen coverage' },
      { id: 'trim-enamel', skuId: 'pt-trim-enamel', role: 'trim', driver: 'perimeter-lf', coverageOverride: 150, scaleBy: 'coats', rounding: 'tenth', formulaNote: 'trim LF / 150 lf per gal × coats' },
      { id: 'caulk', skuId: 'pt-caulk-acrylic', role: 'consumable', driver: 'perimeter-lf', coverageOverride: 50 },
      { id: 'tape', skuId: 'pt-tape-blue', role: 'consumable', driver: 'net-area-sqft', coverageOverride: 500 },
      { id: 'drop-cloths', skuId: 'pt-drop-cloth', role: 'consumable', driver: 'net-area-sqft', coverageOverride: 200, minQuantity: 1 },
      { id: 'rollers', skuId: 'pt-roller-cover', role: 'consumable', driver: 'net-area-sqft', coverageOverride: 200, minQuantity: 1 },
      { id: 'brushes', skuId: 'pt-sash-brush', role: 'consumable', driver: 'net-area-sqft', coverageOverride: 900, minQuantity: 1 },
      { id: 'sandpaper', skuId: 'pt-sandpaper-pack', role: 'consumable', driver: 'net-area-sqft', coverageOverride: 350, minQuantity: 1 },
    ],
  },
  {
    id: 'paint:exterior-acrylic-system',
    domain: 'paint',
    substrate: 'wall-exterior',
    label: 'Exterior Weather-Shield Acrylic Paint System',
    description: 'Exterior stain-blocking primer + 2-coat 100% acrylic weather-shield finish + exterior caulk.',
    defaultWastePct: 0,
    codeRef: 'SSPC / Exterior MPI',
    layers: [
      { name: 'Exterior Adhesion Primer', thicknessMm: 0.12, colorHex: '#f8fafc', roughness: 0.90, metalness: 0, skuId: 'pt-primer-stainblock' },
      { name: 'Exterior 100% Acrylic Topcoat', thicknessMm: 0.25, colorHex: '#dce3ea', roughness: 0.58, metalness: 0, skuId: 'pt-exterior-acrylic' },
    ],
    rules: [
      { id: 'primer', skuId: 'pt-primer-stainblock', role: 'primer', driver: 'net-area-sqft', coverageOverride: 300, rounding: 'tenth', when: { includePrimer: true } },
      { id: 'topcoat', skuId: 'pt-exterior-acrylic', role: 'primary', driver: 'net-area-sqft', scaleBy: 'coats', rounding: 'tenth' },
      { id: 'ext-caulk', skuId: 'sd-ext-caulk', role: 'consumable', driver: 'opening-count', factor: 1.5 },
      { id: 'tape', skuId: 'pt-tape-blue', role: 'consumable', driver: 'net-area-sqft', coverageOverride: 500 },
      { id: 'rollers', skuId: 'pt-roller-cover', role: 'consumable', driver: 'net-area-sqft', coverageOverride: 200, minQuantity: 1 },
    ],
  },

  // ─── 3. Insulation & Air Sealing Recipes (ClimaCore) ───────
  {
    id: 'insulation:wall-cavity-batt',
    domain: 'insulation',
    substrate: 'wall-cavity',
    label: 'Exterior Wall Cavity Batt Insulation + Air Sealing',
    description: 'IECC wall cavity fiberglass/rockwool batts matched to stud spacing, T50 staples, acoustic caulk, foam cans, and exterior box gaskets.',
    defaultWastePct: 5,
    codeRef: 'IECC R402 / IRC N1102',
    layers: [
      { name: 'Cavity Batt Insulation', thicknessMm: 140, colorHex: '#f5a3b7', roughness: 0.96, metalness: 0, skuId: 'ins-batt-r19-15' },
    ],
    rules: [
      { id: 'batts', skuId: 'ins-batt-r19-15', role: 'primary', driver: 'net-area-sqft', applyWaste: true },
      { id: 'staples', skuId: 'ins-staples-t50', role: 'fastener', driver: 'parent-rule-qty', parentRuleId: 'batts', coverageOverride: 15, minQuantity: 1 },
      { id: 'caulk', skuId: 'dw-acoustic-sealant', role: 'sealer', driver: 'perimeter-lf', factor: 2, coverageOverride: 30 },
      { id: 'foam-cans', skuId: 'ins-foam-can', role: 'sealer', driver: 'opening-count', factor: 2, coverageOverride: 15, minQuantity: 2 },
      { id: 'box-gaskets', skuId: 'ins-box-gasket', role: 'sealer', driver: 'exterior-box-count' },
      { id: 'vapor-barrier', skuId: 'ins-vapor-poly-6mil', role: 'waterproofing', driver: 'net-area-sqft', applyWaste: true, when: { needsVaporBarrier: true } },
    ],
  },
  {
    id: 'insulation:attic-blown-in',
    domain: 'insulation',
    substrate: 'attic',
    label: 'Attic Blown-In Cellulose/Fiberglass + Rafter Baffles',
    description: 'IECC R-38..R-60 attic loose-fill insulation with eave rafter vent baffles and insulated hatch cover.',
    defaultWastePct: 0,
    codeRef: 'IECC R402.2 / IRC R806.3',
    layers: [
      { name: 'Blown-In Attic Loose-Fill', thicknessMm: 340, colorHex: '#b5afa2', roughness: 0.98, metalness: 0, skuId: 'ins-blown-cellulose' },
    ],
    rules: [
      { id: 'bags', skuId: 'ins-blown-cellulose', role: 'primary', driver: 'net-area-sqft', coverageOverride: 31 },
      { id: 'baffles', skuId: 'ins-rafter-baffle', role: 'trim', driver: 'eave-bay-count', formulaNote: '1 baffle per eave rafter bay to keep soffit intake open' },
      { id: 'hatch-cover', skuId: 'ins-attic-hatch-cover', role: 'sealer', driver: 'fixed', factor: 1 },
    ],
  },
  {
    id: 'insulation:spray-foam-rim-envelope',
    domain: 'insulation',
    substrate: 'rim-joist',
    label: 'Closed-Cell Spray Foam (Rim Joist / Envelope)',
    description: '2-component closed-cell spray foam (R-6.5/in) + fireblock penetration foam cans.',
    defaultWastePct: 5,
    codeRef: 'IECC R402.4',
    layers: [
      { name: 'Closed-Cell Spray Foam', thicknessMm: 51, colorHex: '#e6c580', roughness: 0.82, metalness: 0, skuId: 'ins-spray-closed-600bf' },
    ],
    rules: [
      { id: 'foam-kits', skuId: 'ins-spray-closed-600bf', role: 'primary', driver: 'net-area-sqft', scaleBy: 'thickness-in', applyWaste: true, formulaNote: 'sqft × thickness(in) / 600 board-ft per kit' },
      { id: 'vapor-barrier', skuId: 'ins-vapor-poly-6mil', role: 'waterproofing', driver: 'net-area-sqft', applyWaste: true, when: { hasCrawlspace: true } },
    ],
  },
  {
    id: 'insulation:interior-acoustic',
    domain: 'insulation',
    substrate: 'wall-cavity',
    label: 'Interior Acoustic Soundproofing (Rockwool Safe-n-Sound)',
    description: 'Mineral wool sound-attenuation batts for bathrooms, bedrooms, and mechanical partitions.',
    defaultWastePct: 5,
    codeRef: 'IBC 1206 Acoustic',
    layers: [
      { name: 'Rockwool Safe-n-Sound Batt', thicknessMm: 89, colorHex: '#7d7758', roughness: 0.97, metalness: 0, skuId: 'ins-rockwool-acoustic' },
    ],
    rules: [
      { id: 'acoustic-batts', skuId: 'ins-rockwool-acoustic', role: 'primary', driver: 'net-area-sqft', applyWaste: true },
      { id: 'acoustic-caulk', skuId: 'dw-acoustic-sealant', role: 'sealer', driver: 'perimeter-lf', factor: 2, coverageOverride: 30 },
    ],
  },

  // ─── 4. Sheathing & WRB Recipes (FrameUp) ──────────────────
  {
    id: 'sheathing:exterior-wall-wrb',
    domain: 'sheathing',
    substrate: 'wall-exterior',
    label: '7/16" OSB Wall Sheathing + Tyvek WRB + Flashing',
    description: 'Structural wall sheathing (4x8) with 8d ring-shank nails, Tyvek HomeWrap, seam tape, cap nails, and window/door flashing tape.',
    defaultWastePct: 10,
    codeRef: 'IRC R602.10 / R703.2',
    layers: [
      { name: '7/16" OSB Structural Sheathing', thicknessMm: 11.1, colorHex: '#c8a265', roughness: 0.86, metalness: 0, skuId: 'sh-osb-716' },
      { name: 'Tyvek HomeWrap WRB', thicknessMm: 0.5, colorHex: '#f1f5f9', roughness: 0.65, metalness: 0, skuId: 'wrb-tyvek-roll' },
    ],
    rules: [
      { id: 'sheets', skuId: 'sh-osb-716', role: 'primary', driver: 'net-area-sqft', applyWaste: true },
      { id: 'nails', skuId: 'sh-nails-8d-box', role: 'fastener', driver: 'parent-rule-qty', parentRuleId: 'sheets', factor: 60, formulaNote: '60 × 8d ring-shank nails/sheet (6" edge / 12" field)' },
      { id: 'wrb', skuId: 'wrb-tyvek-roll', role: 'wrb', driver: 'net-area-sqft', applyWaste: true },
      { id: 'seam-tape', skuId: 'wrb-seam-tape', role: 'wrb', driver: 'perimeter-lf', factor: 1.5, minQuantity: 1 },
      { id: 'cap-nails', skuId: 'wrb-cap-nails-box', role: 'fastener', driver: 'net-area-sqft', factor: 6, minQuantity: 1 },
      { id: 'flashing-tape', skuId: 'wrb-flashing-tape', role: 'flashing', driver: 'opening-count', coverageOverride: 6 },
    ],
  },
  {
    id: 'sheathing:roof-deck',
    domain: 'sheathing',
    substrate: 'roof',
    label: '5/8" OSB / CDX Roof Deck Sheathing + H-Clips',
    description: 'Structural roof sheathing panels with 8d nails and panel-edge H-clips.',
    defaultWastePct: 10,
    codeRef: 'IRC R803.2',
    layers: [
      { name: '5/8" Structural Roof Decking', thicknessMm: 15.9, colorHex: '#be9554', roughness: 0.86, metalness: 0, skuId: 'sh-osb-58' },
    ],
    rules: [
      { id: 'sheets', skuId: 'sh-osb-58', role: 'primary', driver: 'pitched-roof-sqft', applyWaste: true },
      { id: 'nails', skuId: 'sh-nails-8d-box', role: 'fastener', driver: 'parent-rule-qty', parentRuleId: 'sheets', factor: 60 },
      { id: 'h-clips', skuId: 'sh-h-clips', role: 'fastener', driver: 'parent-rule-qty', parentRuleId: 'sheets', factor: 1 },
    ],
  },
  {
    id: 'sheathing:subfloor-tg',
    domain: 'sheathing',
    substrate: 'subfloor',
    label: '23/32" T&G Structural Subfloor + PL400 Adhesive',
    description: 'Tongue-and-groove subfloor sheathing glued and nailed/screwed to floor joists.',
    defaultWastePct: 10,
    codeRef: 'IRC R503.2',
    layers: [
      { name: '23/32" T&G Subfloor Sheathing', thicknessMm: 18.3, colorHex: '#c29958', roughness: 0.82, metalness: 0, skuId: 'sh-osb-2332-tg' },
    ],
    rules: [
      { id: 'sheets', skuId: 'sh-osb-2332-tg', role: 'primary', driver: 'net-area-sqft', applyWaste: true },
      { id: 'adhesive', skuId: 'sh-subfloor-adhesive', role: 'adhesive', driver: 'parent-rule-qty', parentRuleId: 'sheets', coverageOverride: 4 },
      { id: 'nails', skuId: 'sh-nails-8d-box', role: 'fastener', driver: 'parent-rule-qty', parentRuleId: 'sheets', factor: 60 },
    ],
  },

  // ─── 5. Exterior Siding Recipes (FrameUp) ──────────────────
  {
    id: 'siding:fiber-cement-lap',
    domain: 'siding',
    substrate: 'wall-exterior',
    label: 'Fiber-Cement Lap Siding (HardiePlank) Complete Package',
    description: 'HardiePlank 8.25"×12ft lap siding with starter strip, exterior PVC/fiber-cement casing trim, corner boards, frieze, Z-flashing, nails, and caulk.',
    defaultWastePct: 10,
    codeRef: 'IRC R703.10',
    layers: [
      { name: 'Fiber-Cement Lap Siding', thicknessMm: 8, colorHex: '#6c7c8c', roughness: 0.70, metalness: 0, skuId: 'sd-hardie-plank' },
    ],
    rules: [
      { id: 'siding', skuId: 'sd-hardie-plank', role: 'primary', driver: 'net-area-sqft', applyWaste: true, formulaNote: 'net sqft × (1+waste) / 4.25 sqft per 12ft board' },
      { id: 'starter', skuId: 'sd-starter-12ft', role: 'trim', driver: 'perimeter-lf' },
      { id: 'corners', skuId: 'sd-corner-post', role: 'trim', driver: 'corner-count' },
      { id: 'casing-trim', skuId: 'sd-ext-trim-16ft', role: 'trim', driver: 'opening-perimeter-lf' },
      { id: 'frieze', skuId: 'sd-frieze-12ft', role: 'trim', driver: 'perimeter-lf' },
      { id: 'z-flashing', skuId: 'sd-z-flashing-10ft', role: 'flashing', driver: 'opening-count', factor: 4 },
      { id: 'kickout', skuId: 'sd-kickout-flashing', role: 'flashing', driver: 'wall-flashing-lf', coverageOverride: 12, formulaNote: 'Kick-out diverter flashing at roof-to-wall intersections' },
      { id: 'nails', skuId: 'sd-nails-lb', role: 'fastener', driver: 'net-area-sqft', factor: 2, applyWaste: true },
      { id: 'caulk', skuId: 'sd-ext-caulk', role: 'sealer', driver: 'opening-count', factor: 1.5 },
    ],
  },
  {
    id: 'siding:vinyl-lap',
    domain: 'siding',
    substrate: 'wall-exterior',
    label: 'Double 4.5" Vinyl Lap Siding Package',
    description: 'Vinyl siding squares with starter strip, J-channel around openings/soffit, corner posts, and ring-shank nails.',
    defaultWastePct: 10,
    codeRef: 'IRC R703.11',
    layers: [
      { name: 'Vinyl Lap Siding', thicknessMm: 12, colorHex: '#cbd5e1', roughness: 0.55, metalness: 0, skuId: 'sd-vinyl-sq' },
    ],
    rules: [
      { id: 'siding', skuId: 'sd-vinyl-sq', role: 'primary', driver: 'net-area-sqft', applyWaste: true },
      { id: 'starter', skuId: 'sd-starter-12ft', role: 'trim', driver: 'perimeter-lf' },
      { id: 'j-channel', skuId: 'sd-j-channel', role: 'trim', driver: 'opening-perimeter-lf' },
      { id: 'corners', skuId: 'sd-corner-post', role: 'trim', driver: 'corner-count' },
      { id: 'nails', skuId: 'sd-nails-lb', role: 'fastener', driver: 'net-area-sqft', factor: 1, applyWaste: true },
    ],
  },
  {
    id: 'siding:board-and-batten',
    domain: 'siding',
    substrate: 'wall-exterior',
    label: 'Vertical Board & Batten Exterior Siding',
    description: '4x8 vertical board & batten panels with battens, trim, Z-flashing, fasteners, and exterior caulk.',
    defaultWastePct: 10,
    codeRef: 'IRC R703.5',
    layers: [
      { name: 'Board & Batten Panels', thicknessMm: 14, colorHex: '#e5e7eb', roughness: 0.68, metalness: 0, skuId: 'sd-board-batten' },
    ],
    rules: [
      { id: 'siding', skuId: 'sd-board-batten', role: 'primary', driver: 'net-area-sqft', applyWaste: true },
      { id: 'corners', skuId: 'sd-corner-post', role: 'trim', driver: 'corner-count' },
      { id: 'casing-trim', skuId: 'sd-ext-trim-16ft', role: 'trim', driver: 'opening-perimeter-lf' },
      { id: 'z-flashing', skuId: 'sd-z-flashing-10ft', role: 'flashing', driver: 'perimeter-lf' },
      { id: 'nails', skuId: 'sd-nails-lb', role: 'fastener', driver: 'net-area-sqft', factor: 2, applyWaste: true },
      { id: 'caulk', skuId: 'sd-ext-caulk', role: 'sealer', driver: 'opening-count', factor: 1.5 },
    ],
  },
  {
    id: 'siding:architectural-concrete',
    domain: 'siding',
    substrate: 'wall-exterior',
    label: 'Smooth Board-Formed Architectural Poured Concrete Finish',
    description: 'Cast-in-place architectural concrete retaining & stem wall finish with formwork reveal joints and polyurethane joint sealant (no wood siding trim or nails).',
    defaultWastePct: 8,
    codeRef: 'ACI 303R / IRC R404',
    layers: [
      { name: 'Architectural Poured Concrete Finish', thicknessMm: 25, colorHex: '#a8a6a1', roughness: 0.84, metalness: 0.02, skuId: 'sd-arch-concrete' },
    ],
    rules: [
      { id: 'siding', skuId: 'sd-arch-concrete', role: 'primary', driver: 'net-area-sqft', applyWaste: true, formulaNote: 'net architectural concrete finish sqft × (1+waste)' },
      { id: 'caulk', skuId: 'sd-ext-caulk', role: 'sealer', driver: 'perimeter-lf', coverageOverride: 30, formulaNote: 'Control-joint & penetration polyurethane sealant' },
    ],
  },

  // ─── 6. Stone Veneer & Masonry Recipes (StoneSet) ──────────
  {
    id: 'stone-veneer:manufactured-msv',
    domain: 'stone-veneer',
    substrate: 'wall-exterior',
    label: 'Manufactured Stone Veneer (MSV) Wood-Frame System',
    description: '2-layer Grade D WRB, 2.5 lb self-furring metal lath, scratch coat & setting mortar, stone flats + corners, weep screed, and Z-flashing.',
    defaultWastePct: 10,
    codeRef: 'IRC R703.8.2 / TMS 402',
    layers: [
      { name: '2-Layer Grade D Building Paper', thicknessMm: 1.0, colorHex: '#1f2937', roughness: 0.85, metalness: 0, skuId: 'sv-grade-d-paper' },
      { name: '2.5 lb Self-Furring Metal Lath', thicknessMm: 6.0, colorHex: '#94a3b8', roughness: 0.45, metalness: 0.75, skuId: 'sv-metal-lath' },
      { name: '1/2" Scratch Coat + Veneer Mortar', thicknessMm: 16.0, colorHex: '#a8a29e', roughness: 0.92, metalness: 0, skuId: 'sv-mortar-80lb' },
      { name: 'Manufactured Stone Veneer', thicknessMm: 38.0, colorHex: '#8c8378', roughness: 0.82, metalness: 0, skuId: 'sv-msv-flats' },
    ],
    rules: [
      { id: 'stone-flats', skuId: 'sv-msv-flats', role: 'primary', driver: 'net-area-sqft', applyWaste: true },
      { id: 'corners', skuId: 'sv-corner-lf', role: 'trim', driver: 'corner-count', factor: 8 },
      { id: 'grade-d-wrb', skuId: 'sv-grade-d-paper', role: 'wrb', driver: 'net-area-sqft', applyWaste: true, when: { substrateWood: true } },
      { id: 'metal-lath', skuId: 'sv-metal-lath', role: 'substrate', driver: 'net-area-sqft', applyWaste: true, when: { substrateWood: true } },
      { id: 'mortar', skuId: 'sv-mortar-80lb', role: 'adhesive', driver: 'net-area-sqft', factor: 0.04, coverageOverride: 1, formulaNote: '0.04 × 80 lb veneer mortar bags/sqft (scratch + setting bed)' },
      { id: 'weep-screed', skuId: 'sv-weep-screed', role: 'flashing', driver: 'perimeter-lf' },
      { id: 'z-flashing', skuId: 'sd-z-flashing-10ft', role: 'flashing', driver: 'perimeter-lf' },
      { id: 'sealer', skuId: 'sv-stone-sealer', role: 'sealer', driver: 'net-area-sqft', when: { needsSealer: true } },
    ],
  },
  {
    id: 'stone-veneer:brick-veneer',
    domain: 'stone-veneer',
    substrate: 'wall-exterior',
    label: 'Clay Brick Veneer Wall System',
    description: 'Modular clay brick (7/sqft) with Type N/S mortar, weep vents @ 24" OC, and base flashing.',
    defaultWastePct: 5,
    codeRef: 'IRC R703.8',
    layers: [
      { name: 'Modular Clay Face Brick + Mortar', thicknessMm: 92, colorHex: '#923d2d', roughness: 0.82, metalness: 0, skuId: 'sv-clay-brick' },
    ],
    rules: [
      { id: 'bricks', skuId: 'sv-clay-brick', role: 'primary', driver: 'net-area-sqft', factor: 7, applyWaste: true },
      { id: 'grade-d-wrb', skuId: 'sv-grade-d-paper', role: 'wrb', driver: 'net-area-sqft', applyWaste: true, when: { substrateWood: true } },
      { id: 'mortar', skuId: 'sv-mortar-80lb', role: 'adhesive', driver: 'net-area-sqft', factor: 0.047, coverageOverride: 1 },
      { id: 'weep-vents', skuId: 'sv-weep-vent', role: 'flashing', driver: 'perimeter-lf' },
      { id: 'flashing', skuId: 'sd-z-flashing-10ft', role: 'flashing', driver: 'perimeter-lf' },
      { id: 'sealer', skuId: 'sv-stone-sealer', role: 'sealer', driver: 'net-area-sqft', when: { needsSealer: true } },
    ],
  },

  // ─── 7. Granite, Marble & Stone Slab Recipes ───────────────
  {
    id: 'stone-slab:granite-counter',
    domain: 'stone-slab',
    substrate: 'countertop',
    label: '3cm Natural Granite Slab Surface',
    description: 'Fabricated natural granite slab with CNC edge polishing, sink/cooktop cutouts, color-matched seam epoxy, overhang steel corbels, and penetrating sealer.',
    defaultWastePct: 15,
    codeRef: 'NSI Dimension Stone Design Manual',
    layers: [
      { name: '3cm Natural Granite Slab', thicknessMm: 30, colorHex: '#4b5563', roughness: 0.14, metalness: 0.08, skuId: 'sl-granite-polished' },
    ],
    rules: [
      { id: 'slab-sqft', skuId: 'sl-granite-polished', role: 'primary', driver: 'net-area-sqft', applyWaste: true, formulaNote: 'net sqft + 15% kerf/vein waste' },
      { id: 'edge-fab', skuId: 'sl-edge-fab-lf', role: 'finish', driver: 'edge-lf' },
      { id: 'cutouts', skuId: 'sl-cutout-sink', role: 'finish', driver: 'cutout-count' },
      { id: 'plywood-sub', skuId: 'sh-cdx-34-tg', role: 'substrate', driver: 'net-area-sqft', when: { isTwoCmSlab: true } },
      { id: 'corbels', skuId: 'sl-corbel-steel', role: 'fastener', driver: 'overhang-edge-lf', when: { minOverhangIn: 10 }, formulaNote: 'Hidden steel support brackets @ 24" OC for >10" granite overhang' },
      { id: 'seam-epoxy', skuId: 'sl-epoxy-seam-kit', role: 'adhesive', driver: 'net-area-sqft', minQuantity: 1 },
      { id: 'sealer', skuId: 'sl-impregnating-sealer', role: 'sealer', driver: 'net-area-sqft', minQuantity: 1 },
    ],
  },
  {
    id: 'stone-slab:marble-surface',
    domain: 'stone-slab',
    substrate: 'countertop',
    label: '3cm Natural Marble Slab Surface (Carrara / Calacatta)',
    description: 'Book-matched natural marble slab (20% vein-match waste) with CNC edge profile, cutouts, tighter >6" overhang corbels, epoxy seam kit, and mandatory impregnating sealer.',
    defaultWastePct: 20,
    codeRef: 'NSI Marble Design Manual',
    layers: [
      { name: '3cm Natural Veined Marble Slab', thicknessMm: 30, colorHex: '#eceef0', roughness: 0.12, metalness: 0.06, skuId: 'sl-marble-carrara' },
    ],
    rules: [
      { id: 'slab-sqft', skuId: 'sl-marble-carrara', role: 'primary', driver: 'net-area-sqft', applyWaste: true, formulaNote: 'net sqft + 20% vein/book-match waste' },
      { id: 'edge-fab', skuId: 'sl-edge-fab-lf', role: 'finish', driver: 'edge-lf' },
      { id: 'cutouts', skuId: 'sl-cutout-sink', role: 'finish', driver: 'cutout-count' },
      { id: 'plywood-sub', skuId: 'sh-cdx-34-tg', role: 'substrate', driver: 'net-area-sqft', when: { isTwoCmSlab: true } },
      { id: 'corbels', skuId: 'sl-corbel-steel', role: 'fastener', driver: 'overhang-edge-lf', when: { minOverhangIn: 6 }, formulaNote: 'Hidden steel support brackets @ 24" OC for >6" marble overhang' },
      { id: 'seam-epoxy', skuId: 'sl-epoxy-seam-kit', role: 'adhesive', driver: 'net-area-sqft', minQuantity: 1 },
      { id: 'sealer', skuId: 'sl-impregnating-sealer', role: 'sealer', driver: 'net-area-sqft', minQuantity: 1 },
    ],
  },

  // ─── 8. Flooring Recipes (FloorWise) ───────────────────────
  {
    id: 'flooring:hardwood-solid',
    domain: 'flooring',
    substrate: 'floor',
    label: '3/4" Solid Hardwood Flooring Package',
    description: 'Solid oak/maple planks with pattern-scaled waste, flooring cleats (or adhesive), self-leveler if needed, transitions, and baseboard/shoe molding.',
    defaultWastePct: 10,
    codeRef: 'NWFA Installation Guidelines',
    layers: [
      { name: '3/4" Solid Hardwood Planks', thicknessMm: 19, colorHex: '#a97442', roughness: 0.45, metalness: 0, skuId: 'fl-hardwood-box' },
    ],
    rules: [
      { id: 'flooring', skuId: 'fl-hardwood-box', role: 'primary', driver: 'net-area-sqft', applyWaste: true, scaleBy: 'pattern-waste' },
      { id: 'cleats', skuId: 'fl-cleats-box', role: 'fastener', driver: 'net-area-sqft', factor: 3, when: { installMethods: ['nail-down'] }, formulaNote: '3 cleats/sqft (500/box)' },
      { id: 'adhesive', skuId: 'fl-adhesive-gal', role: 'adhesive', driver: 'net-area-sqft', rounding: 'tenth', when: { installMethods: ['glue-down'] } },
      { id: 'thinset', skuId: 'tl-thinset-50lb', role: 'adhesive', driver: 'net-area-sqft', applyWaste: true, when: { installMethods: ['thinset'] }, formulaNote: 'Polymer-modified thinset mortar for natural stone flooring' },
      { id: 'underlayment', skuId: 'fl-underlay-foam', role: 'underlayment', driver: 'net-area-sqft', when: { installMethods: ['float', 'click-lock'] } },
      { id: 'vapor-barrier', skuId: 'ins-vapor-poly-6mil', role: 'waterproofing', driver: 'net-area-sqft', when: { substrateConcrete: true } },
      { id: 'leveler', skuId: 'fl-leveler-bag', role: 'substrate', driver: 'net-area-sqft', when: { needsLeveling: true } },
      { id: 'transitions', skuId: 'fl-transition-strip', role: 'trim', driver: 'door-count', minQuantity: 1 },
      { id: 'baseboard', skuId: 'fl-baseboard-lf', role: 'trim', driver: 'perimeter-lf' },
    ],
  },
  {
    id: 'flooring:lvp-click-lock',
    domain: 'flooring',
    substrate: 'floor',
    label: '20-Mil Rigid Core LVP Click-Lock Package',
    description: 'Waterproof click-lock luxury vinyl plank with acoustic/vapor underlayment, doorway transitions, and baseboard.',
    defaultWastePct: 10,
    codeRef: 'ASTM F3261 / RFCI',
    layers: [
      { name: '2mm Acoustic Vapor Underlayment', thicknessMm: 2, colorHex: '#93c5fd', roughness: 0.80, metalness: 0, skuId: 'fl-underlay-foam' },
      { name: '20-Mil Rigid Core LVP Plank', thicknessMm: 7, colorHex: '#9c7c5c', roughness: 0.50, metalness: 0, skuId: 'fl-lvp-box' },
    ],
    rules: [
      { id: 'flooring', skuId: 'fl-lvp-box', role: 'primary', driver: 'net-area-sqft', applyWaste: true, scaleBy: 'pattern-waste' },
      { id: 'underlayment', skuId: 'fl-underlay-foam', role: 'underlayment', driver: 'net-area-sqft' },
      { id: 'leveler', skuId: 'fl-leveler-bag', role: 'substrate', driver: 'net-area-sqft', when: { needsLeveling: true } },
      { id: 'transitions', skuId: 'fl-transition-strip', role: 'trim', driver: 'door-count', minQuantity: 1 },
      { id: 'baseboard', skuId: 'fl-baseboard-lf', role: 'trim', driver: 'perimeter-lf' },
    ],
  },
  {
    id: 'flooring:carpet-pad',
    domain: 'flooring',
    substrate: 'floor',
    label: 'Residential Carpet + 8-lb Rebond Pad Package',
    description: 'Stain-resistant carpet (sqyd) with 8-lb rebond cushion pad and doorway transitions.',
    defaultWastePct: 10,
    codeRef: 'CRI 105',
    layers: [
      { name: '8-lb Rebond Carpet Cushion Pad', thicknessMm: 11, colorHex: '#d97706', roughness: 0.95, metalness: 0, skuId: 'fl-carpet-pad-roll' },
      { name: 'Residential Plush Carpet', thicknessMm: 14, colorHex: '#cfc7bc', roughness: 0.96, metalness: 0, skuId: 'fl-carpet-sqyd' },
    ],
    rules: [
      { id: 'carpet', skuId: 'fl-carpet-sqyd', role: 'primary', driver: 'net-area-sqft', applyWaste: true },
      { id: 'pad', skuId: 'fl-carpet-pad-roll', role: 'underlayment', driver: 'net-area-sqft', applyWaste: true },
      { id: 'transitions', skuId: 'fl-transition-strip', role: 'trim', driver: 'door-count', minQuantity: 1 },
    ],
  },

  // ─── 9. Tiling & Waterproofing Recipes (TileSet) ───────────
  {
    id: 'tiling:porcelain-floor-wet',
    domain: 'tiling',
    substrate: 'floor',
    label: 'Porcelain / Ceramic / Stone Tile System (TCNA)',
    description: 'Tile with 15% waste, size-calibrated thinset mortar, sanded/unsanded/epoxy grout, cement backer board + screws (wood subfloor), liquid waterproofing (wet areas), spacers, Schluter edge trim, and silicone.',
    defaultWastePct: 15,
    codeRef: 'TCNA Handbook / ANSI A108',
    layers: [
      { name: 'Cement Backer Board (HardieBacker)', thicknessMm: 6.4, colorHex: '#94a3b8', roughness: 0.90, metalness: 0, skuId: 'tl-cement-board' },
      { name: 'Liquid Waterproofing Membrane', thicknessMm: 1.0, colorHex: '#ef4444', roughness: 0.55, metalness: 0, skuId: 'tl-waterproofing-gal' },
      { name: 'Polymer-Modified Thinset Bed', thicknessMm: 6.0, colorHex: '#9ca3af', roughness: 0.92, metalness: 0, skuId: 'tl-thinset-50lb' },
      { name: 'Porcelain / Stone Tile + Grout', thicknessMm: 10.0, colorHex: '#d6d3d1', roughness: 0.30, metalness: 0.05, skuId: 'tl-porcelain-sqft' },
    ],
    rules: [
      { id: 'tile', skuId: 'tl-porcelain-sqft', role: 'primary', driver: 'net-area-sqft', applyWaste: true, scaleBy: 'pattern-waste' },
      { id: 'thinset', skuId: 'tl-thinset-50lb', role: 'adhesive', driver: 'net-area-sqft', applyWaste: true },
      { id: 'grout', skuId: 'tl-grout-sanded', role: 'finish', driver: 'net-area-sqft', applyWaste: true },
      { id: 'cement-board', skuId: 'tl-cement-board', role: 'substrate', driver: 'net-area-sqft', when: { substrateWood: true } },
      { id: 'backer-screws', skuId: 'tl-backer-screws-box', role: 'fastener', driver: 'net-area-sqft', when: { substrateWood: true } },
      { id: 'waterproofing', skuId: 'tl-waterproofing-gal', role: 'waterproofing', driver: 'net-area-sqft', factor: 1.1, when: { wetArea: true }, formulaNote: '10% seam overlap liquid/sheet waterproofing for wet zones' },
      { id: 'spacers', skuId: 'tl-spacers-bag', role: 'consumable', driver: 'net-area-sqft', applyWaste: true },
      { id: 'edge-trim', skuId: 'tl-schluter-trim', role: 'trim', driver: 'edge-lf' },
      { id: 'silicone', skuId: 'tl-silicone-caulk', role: 'sealer', driver: 'perimeter-lf', minQuantity: 1 },
      { id: 'stone-sealer', skuId: 'sl-impregnating-sealer', role: 'sealer', driver: 'net-area-sqft', when: { needsSealer: true } },
    ],
  },
  {
    id: 'tiling:pool-surfaces',
    domain: 'tiling',
    substrate: 'floor',
    label: 'Swimming Pool Plaster, Glass Waterline Tile & Travertine Coping',
    description: 'Submerged quartz/pebble pool basin plaster, 6"x6" frost-proof glass mosaic waterline tile band, polymer-modified submerged thinset, 2-part epoxy grout, 12"x24" bullnose travertine pool coping, and penetrating stone sealer (TCNA P601 / ANSI A108).',
    defaultWastePct: 12,
    codeRef: 'TCNA P601 / ANSI A108',
    layers: [
      { name: 'Liquid Pool Basin Waterproofing', thicknessMm: 1.5, colorHex: '#ef4444', roughness: 0.55, metalness: 0, skuId: 'tl-waterproofing-gal' },
      { name: 'Quartz / Pebble Pool Plaster', thicknessMm: 12.0, colorHex: '#38bdf8', roughness: 0.35, metalness: 0.04, skuId: 'tl-pool-plaster-pebble' },
      { name: '6"x6" Glass Mosaic Waterline Tile', thicknessMm: 8.0, colorHex: '#0ea5e9', roughness: 0.08, metalness: 0.14, skuId: 'tl-pool-waterline-glass' },
      { name: 'Bullnose Travertine Pool Coping', thicknessMm: 35.0, colorHex: '#dfd3be', roughness: 0.46, metalness: 0, skuId: 'tl-pool-coping-travertine' },
    ],
    rules: [
      { id: 'pool-plaster', skuId: 'tl-pool-plaster-pebble', role: 'primary', driver: 'net-area-sqft', factor: 1.55, applyWaste: true, formulaNote: 'Basin floor + ~5ft avg vertical wall area (1.55x footprint) + waste' },
      { id: 'waterline-tile', skuId: 'tl-pool-waterline-glass', role: 'finish', driver: 'perimeter-lf', factor: 0.5, applyWaste: true, formulaNote: '6-inch (0.5 ft) glass mosaic waterline band around pool perimeter' },
      { id: 'pool-coping', skuId: 'tl-pool-coping-travertine', role: 'trim', driver: 'perimeter-lf', applyWaste: true, formulaNote: '12"x24" bullnose travertine coping stones around pool perimeter' },
      { id: 'thinset', skuId: 'tl-thinset-50lb', role: 'adhesive', driver: 'perimeter-lf', factor: 1.5, applyWaste: true, formulaNote: 'Submerged polymer-modified thinset for waterline tile + coping bed' },
      { id: 'grout', skuId: 'tl-grout-epoxy', role: 'finish', driver: 'perimeter-lf', factor: 0.5, applyWaste: true, minQuantity: 1, formulaNote: 'Chemical-resistant 2-part epoxy grout for submerged waterline' },
      { id: 'waterproofing', skuId: 'tl-waterproofing-gal', role: 'waterproofing', driver: 'perimeter-lf', factor: 2.0, minQuantity: 1, when: { wetArea: true }, formulaNote: 'Perimeter bond-beam & tile band waterproofing membrane' },
      { id: 'coping-sealer', skuId: 'sl-impregnating-sealer', role: 'sealer', driver: 'perimeter-lf', factor: 1.0, minQuantity: 1, formulaNote: 'Saltwater/chlorine-safe penetrating natural stone coping sealer' },
    ],
  },

  // ─── 10. Roofing Recipes (RidgeLine) ───────────────────────
  {
    id: 'roofing:architectural-shingle',
    domain: 'roofing',
    substrate: 'roof',
    label: 'Architectural Asphalt Shingle Complete Roof System',
    description: 'Architectural shingles (3 bundles/sq + 12% waste), synthetic underlayment, ice & water shield, drip edge, ridge cap, continuous ridge vent, step & valley flashing, pipe boots, and coil nails.',
    defaultWastePct: 12,
    codeRef: 'IRC R905.2 / R806',
    layers: [
      { name: 'Synthetic Roof Underlayment', thicknessMm: 1.0, colorHex: '#64748b', roughness: 0.78, metalness: 0, skuId: 'rf-underlay-synth' },
      { name: 'Architectural Asphalt Shingles', thicknessMm: 8.0, colorHex: '#3f444c', roughness: 0.80, metalness: 0, skuId: 'rf-shingle-arch' },
    ],
    rules: [
      { id: 'shingles', skuId: 'rf-shingle-arch', role: 'primary', driver: 'pitched-roof-sqft', applyWaste: true, formulaNote: '3 bundles per square (33.33 sqft/bundle) + waste' },
      { id: 'underlayment', skuId: 'rf-underlay-synth', role: 'underlayment', driver: 'pitched-roof-sqft' },
      { id: 'ice-shield-eave', skuId: 'rf-ice-shield', role: 'waterproofing', driver: 'eave-lf', factor: 3, when: { requiresIceShield: true }, formulaNote: 'eave LF × 3 ft strip / 200 sqft roll (IRC R905.1.2)' },
      { id: 'ice-shield-valley', skuId: 'rf-ice-shield', role: 'waterproofing', driver: 'valley-lf', factor: 3, formulaNote: 'valley LF × 3 ft strip / 200 sqft roll' },
      { id: 'drip-edge-eave', skuId: 'rf-drip-edge', role: 'flashing', driver: 'eave-lf' },
      { id: 'drip-edge-rake', skuId: 'rf-drip-edge', role: 'flashing', driver: 'rake-lf' },
      { id: 'ridge-cap', skuId: 'rf-ridge-cap', role: 'trim', driver: 'ridge-hip-lf' },
      { id: 'ridge-vent', skuId: 'rf-ridge-vent', role: 'trim', driver: 'ridge-lf', formulaNote: 'Continuous ridge vent on horizontal ridges only (never on sloped hips)' },
      { id: 'step-flashing', skuId: 'rf-step-flashing', role: 'flashing', driver: 'wall-flashing-lf' },
      { id: 'valley-flashing', skuId: 'rf-valley-flashing', role: 'flashing', driver: 'valley-lf' },
      { id: 'pipe-boots', skuId: 'rf-pipe-boot', role: 'flashing', driver: 'roof-penetration-count' },
      { id: 'nails', skuId: 'rf-coil-nails', role: 'fastener', driver: 'pitched-roof-sqft', factor: 3.2, applyWaste: true, formulaNote: '320 nails/square (480/sq high-wind) / 7,200 per box' },
    ],
  },
  {
    id: 'roofing:standing-seam-metal',
    domain: 'roofing',
    substrate: 'roof',
    label: '24-Ga Standing Seam Metal Roof System',
    description: 'Concealed-fastener standing seam metal roof with high-temp underlayment, drip edge, ridge cap/vent, flashing, and pipe boots.',
    defaultWastePct: 10,
    codeRef: 'IRC R905.10',
    layers: [
      { name: 'High-Temp Synthetic Underlayment', thicknessMm: 1.5, colorHex: '#475569', roughness: 0.72, metalness: 0, skuId: 'rf-ice-shield' },
      { name: '24-Ga Kynar Standing Seam Metal', thicknessMm: 38.0, colorHex: '#334155', roughness: 0.34, metalness: 0.75, skuId: 'rf-metal-standing' },
    ],
    rules: [
      { id: 'panels', skuId: 'rf-metal-standing', role: 'primary', driver: 'pitched-roof-sqft', applyWaste: true },
      { id: 'underlayment', skuId: 'rf-ice-shield', role: 'underlayment', driver: 'pitched-roof-sqft' },
      { id: 'drip-edge', skuId: 'rf-drip-edge', role: 'flashing', driver: 'eave-lf' },
      { id: 'rake-edge', skuId: 'rf-drip-edge', role: 'flashing', driver: 'rake-lf' },
      { id: 'ridge-cap', skuId: 'rf-ridge-cap', role: 'trim', driver: 'ridge-hip-lf' },
      { id: 'pipe-boots', skuId: 'rf-pipe-boot', role: 'flashing', driver: 'roof-penetration-count' },
    ],
  },
  {
    id: 'roofing:tpo-flat-membrane',
    domain: 'roofing',
    substrate: 'roof',
    label: '60-Mil TPO Low-Slope / Flat Roof Membrane System',
    description: 'Mechanically attached or adhered 60-mil TPO membrane with perimeter drip/termination metal and pipe boots (IRC R905.13).',
    defaultWastePct: 10,
    codeRef: 'IRC R905.13',
    layers: [
      { name: '60-Mil Reinforced TPO Membrane', thicknessMm: 2.0, colorHex: '#e2e8f0', roughness: 0.60, metalness: 0, skuId: 'rf-tpo-membrane' },
    ],
    rules: [
      { id: 'membrane', skuId: 'rf-tpo-membrane', role: 'primary', driver: 'pitched-roof-sqft', applyWaste: true },
      { id: 'edge-metal', skuId: 'rf-drip-edge', role: 'flashing', driver: 'eave-lf' },
      { id: 'pipe-boots', skuId: 'rf-pipe-boot', role: 'flashing', driver: 'roof-penetration-count' },
    ],
  },

  // ─── 11. Wall Paneling & Wallcoverings ───────────────────────
  {
    id: 'paneling:shiplap-wainscot',
    domain: 'wall-paneling',
    substrate: 'wall-interior',
    label: 'Interior Shiplap / Beadboard Wainscoting Wall System',
    description: 'Shiplap or beadboard wall paneling (+12% cut waste), 18-ga brad nails, construction adhesive, and perimeter cap trim.',
    defaultWastePct: 12,
    codeRef: 'AWI Architectural Woodwork',
    layers: [
      { name: 'Shiplap / Beadboard Paneling', thicknessMm: 14, colorHex: '#f1f5f9', roughness: 0.52, metalness: 0, skuId: 'wp-shiplap-mdf' },
    ],
    rules: [
      { id: 'panels', skuId: 'wp-shiplap-mdf', role: 'primary', driver: 'net-area-sqft', applyWaste: true },
      { id: 'brads', skuId: 'wp-brad-nails', role: 'fastener', driver: 'net-area-sqft', factor: 3.5, minQuantity: 1, formulaNote: '3.5 brad nails/sqft @ 16" OC studs' },
      { id: 'adhesive', skuId: 'sh-subfloor-adhesive', role: 'adhesive', driver: 'net-area-sqft', factor: 0.025, coverageOverride: 1, minQuantity: 1, formulaNote: '1 construction adhesive tube per 40 sqft' },
      { id: 'cap-trim', skuId: 'tr-chair-rail', role: 'trim', driver: 'perimeter-lf', applyWaste: true },
    ],
  },
  {
    id: 'paneling:acoustic-wood-slat',
    domain: 'wall-paneling',
    substrate: 'wall-interior',
    label: 'Acoustic Felt-Backed Wood Slat Wall Paneling',
    description: '2x8 acoustic wood slat panels on sound-absorbing PET felt backing with construction adhesive and black finish screws.',
    defaultWastePct: 10,
    codeRef: 'ASTM E84 / Acoustic NRC 0.80',
    layers: [
      { name: 'Acoustic PET Felt + Wood Slats', thicknessMm: 21, colorHex: '#a47148', roughness: 0.58, metalness: 0, skuId: 'wp-acoustic-slat' },
    ],
    rules: [
      { id: 'panels', skuId: 'wp-acoustic-slat', role: 'primary', driver: 'net-area-sqft', applyWaste: true },
      { id: 'adhesive', skuId: 'sh-subfloor-adhesive', role: 'adhesive', driver: 'net-area-sqft', factor: 0.03, coverageOverride: 1, minQuantity: 1, formulaNote: '1 construction adhesive tube per ~33 sqft' },
      { id: 'fasteners', skuId: 'wp-slat-screws', role: 'fastener', driver: 'net-area-sqft', factor: 1.5, minQuantity: 1, formulaNote: 'Black finish screws through PET felt into studs' },
    ],
  },
  {
    id: 'paneling:frp-wet-wall',
    domain: 'wall-paneling',
    substrate: 'wet-wall',
    label: 'Commercial Sanitary FRP Fiberglass Wet-Wall System',
    description: '0.090" pebbled white FRP fiberglass panels, trowel-on FRP adhesive, PVC divider/corner moldings, and perimeter silicone.',
    defaultWastePct: 10,
    codeRef: 'NSF / Commercial Food & Laundry Wall',
    layers: [
      { name: '0.090" Sanitary FRP Panel + PVC Trim', thicknessMm: 2.3, colorHex: '#f8fafc', roughness: 0.35, metalness: 0, skuId: 'wp-frp-panel' },
    ],
    rules: [
      { id: 'panels', skuId: 'wp-frp-panel', role: 'primary', driver: 'net-area-sqft', applyWaste: true },
      { id: 'adhesive', skuId: 'wp-frp-adhesive', role: 'adhesive', driver: 'net-area-sqft', applyWaste: true },
      { id: 'moldings', skuId: 'wp-frp-trim', role: 'trim', driver: 'perimeter-lf', factor: 1.5, minQuantity: 2, formulaNote: 'Vertical panel dividers + inside/outside corners + top J-cap' },
      { id: 'silicone', skuId: 'tl-silicone-caulk', role: 'sealer', driver: 'perimeter-lf', minQuantity: 1 },
    ],
  },
  {
    id: 'paneling:wallpaper-system',
    domain: 'wall-paneling',
    substrate: 'wall-interior',
    label: 'Architectural Wallpaper / Type II Vinyl Wallcovering',
    description: 'Pattern-matched wallcovering rolls (+15% repeat waste), acrylic wallcovering sizing primer, and heavy-duty strippable paste.',
    defaultWastePct: 15,
    codeRef: 'WA / Type II Commercial Wallcovering',
    layers: [
      { name: 'Wallpaper / Woven Wallcovering', thicknessMm: 1.2, colorHex: '#e2e8f0', roughness: 0.50, metalness: 0.02, skuId: 'wp-wallpaper-vinyl' },
    ],
    rules: [
      { id: 'rolls', skuId: 'wp-wallpaper-vinyl', role: 'primary', driver: 'net-area-sqft', applyWaste: true },
      { id: 'primer', skuId: 'pt-primer-stainblock', role: 'primer', driver: 'net-area-sqft', formulaNote: 'Acrylic wallcovering sizing primer (strippable drywall protection)' },
      { id: 'paste', skuId: 'wp-wallpaper-paste', role: 'adhesive', driver: 'net-area-sqft', applyWaste: true },
    ],
  },

  // ─── 12. Specialty Plasters & Microcement ────────────────────
  {
    id: 'plaster:venetian-lime',
    domain: 'plaster',
    substrate: 'wall-interior',
    label: 'Venetian Lime / Roman Clay Architectural Plaster System',
    description: 'Quartz-grit bonding primer, multi-coat hand-troweled slaked-lime plaster, and protective beeswax/olive-soap sealer.',
    defaultWastePct: 10,
    codeRef: 'ASTM C926 / Lime Plaster Craft',
    layers: [
      { name: 'Quartz Bonding Primer', thicknessMm: 0.4, colorHex: '#e2e8f0', roughness: 0.85, metalness: 0, skuId: 'pl-quartz-primer' },
      { name: 'Hand-Troweled Venetian Lime Plaster', thicknessMm: 3.0, colorHex: '#e7e2d9', roughness: 0.24, metalness: 0.04, skuId: 'pl-venetian-lime' },
    ],
    rules: [
      { id: 'primer', skuId: 'pl-quartz-primer', role: 'primer', driver: 'net-area-sqft', applyWaste: true },
      { id: 'plaster', skuId: 'pl-venetian-lime', role: 'primary', driver: 'net-area-sqft', applyWaste: true },
      { id: 'sealer', skuId: 'pl-sealer-wax', role: 'sealer', driver: 'net-area-sqft', applyWaste: true },
    ],
  },
  {
    id: 'plaster:microcement-seamless',
    domain: 'plaster',
    substrate: 'wet-wall',
    label: 'Seamless Waterproof Microcement / Tadelakt System',
    description: 'Quartz bonding primer, alkali-resistant fiberglass mesh, 2-part microcement or hydraulic lime Tadelakt coats, and 2K waterproof matte polyurethane sealer.',
    defaultWastePct: 10,
    codeRef: 'TCNA / Seamless Wet-Area Coating',
    layers: [
      { name: 'Alkali-Resistant Mesh + Basecoat', thicknessMm: 1.5, colorHex: '#cbd5e1', roughness: 0.85, metalness: 0, skuId: 'pl-alkali-mesh' },
      { name: 'Seamless Microcement / Tadelakt Finish', thicknessMm: 3.5, colorHex: '#a8a29e', roughness: 0.30, metalness: 0.02, skuId: 'pl-microcement-kit' },
    ],
    rules: [
      { id: 'primer', skuId: 'pl-quartz-primer', role: 'primer', driver: 'net-area-sqft', applyWaste: true },
      { id: 'mesh', skuId: 'pl-alkali-mesh', role: 'substrate', driver: 'net-area-sqft', applyWaste: true },
      { id: 'plaster', skuId: 'pl-microcement-kit', role: 'primary', driver: 'net-area-sqft', applyWaste: true },
      { id: 'sealer', skuId: 'pl-sealer-poly-2k', role: 'sealer', driver: 'net-area-sqft', factor: 2, applyWaste: true, formulaNote: '2 coats 2K polyurethane waterproof sealer' },
    ],
  },

  // ─── 13. Architectural Ceilings ──────────────────────────────
  {
    id: 'ceiling:act-drop-grid',
    domain: 'ceiling',
    substrate: 'ceiling',
    label: 'Suspended Acoustic Drop Ceiling (ACT 2x2 / 2x4 + T-Bar Grid)',
    description: 'Mineral-fiber acoustic tiles (+10% waste), 15/16" T-bar main runners (4 ft OC), cross tees, perimeter wall angle, and 12-ga galvanized hanger wire (ASTM C635).',
    defaultWastePct: 10,
    codeRef: 'ASTM C635 / CISCA',
    layers: [
      { name: '15/16" Steel T-Bar Suspension Grid', thicknessMm: 38, colorHex: '#cbd5e1', roughness: 0.36, metalness: 0.65, skuId: 'cl-grid-main-runner' },
      { name: 'Mineral-Fiber Acoustic Ceiling Tiles', thicknessMm: 16, colorHex: '#f1f5f9', roughness: 0.88, metalness: 0, skuId: 'cl-act-tile-2x2' },
    ],
    rules: [
      { id: 'tiles', skuId: 'cl-act-tile-2x2', role: 'primary', driver: 'net-area-sqft', applyWaste: true },
      { id: 'main-runners', skuId: 'cl-grid-main-runner', role: 'substrate', driver: 'net-area-sqft', factor: 0.27, applyWaste: true, formulaNote: 'Main runners @ 4 ft OC (~0.27 lf/sqft)' },
      { id: 'cross-tees', skuId: 'cl-grid-cross-tee', role: 'substrate', driver: 'net-area-sqft', factor: 0.52, applyWaste: true, formulaNote: '4 ft & 2 ft cross tees (~0.52 lf/sqft)' },
      { id: 'wall-angle', skuId: 'cl-grid-wall-angle', role: 'trim', driver: 'perimeter-lf', applyWaste: true },
      { id: 'hanger-wire', skuId: 'cl-hanger-wire', role: 'fastener', driver: 'net-area-sqft', factor: 0.25, minQuantity: 1, formulaNote: '12-ga hanger wires @ 4x4 ft spacing' },
    ],
  },
  {
    id: 'ceiling:tg-wood-plank',
    domain: 'ceiling',
    substrate: 'ceiling',
    label: 'Tongue-and-Groove Wood Plank Architectural Ceiling',
    description: '1x6 clear cedar or knotty pine T&G ceiling planks (+12% waste), 18-ga finish brads, construction adhesive, and perimeter crown/cove trim.',
    defaultWastePct: 12,
    codeRef: 'AWI / Wood Ceiling Craft',
    layers: [
      { name: '1x6 T&G Wood Plank Ceiling', thicknessMm: 18, colorHex: '#b47442', roughness: 0.62, metalness: 0, skuId: 'cl-tg-cedar-plank' },
    ],
    rules: [
      { id: 'planks', skuId: 'cl-tg-cedar-plank', role: 'primary', driver: 'net-area-sqft', applyWaste: true },
      { id: 'brads', skuId: 'wp-brad-nails', role: 'fastener', driver: 'net-area-sqft', factor: 4, minQuantity: 1 },
      { id: 'trim', skuId: 'tr-crown-525', role: 'trim', driver: 'perimeter-lf', applyWaste: true },
    ],
  },
  {
    id: 'ceiling:pressed-tin-tile',
    domain: 'ceiling',
    substrate: 'ceiling',
    label: '2x2 Pressed-Tin Embossed Steel Ceiling System',
    description: '2x2 embossed tin ceiling tiles (+10% border cut waste), cone-head nails, and perimeter cornice molding.',
    defaultWastePct: 10,
    codeRef: 'Historic Metal Ceiling Standard',
    layers: [
      { name: '2x2 Embossed Tin-Plated Steel Tiles', thicknessMm: 1.5, colorHex: '#cbd5e1', roughness: 0.26, metalness: 0.85, skuId: 'cl-pressed-tin-tile' },
    ],
    rules: [
      { id: 'tiles', skuId: 'cl-pressed-tin-tile', role: 'primary', driver: 'net-area-sqft', applyWaste: true },
      { id: 'nails', skuId: 'wp-brad-nails', role: 'fastener', driver: 'net-area-sqft', factor: 3, minQuantity: 1 },
      { id: 'cornice', skuId: 'tr-crown-525', role: 'trim', driver: 'perimeter-lf', applyWaste: true },
    ],
  },
  {
    id: 'ceiling:exposed-painted-deck',
    domain: 'ceiling',
    substrate: 'ceiling',
    label: 'Exposed Structural Deck Dryfall Spray Ceiling',
    description: 'Commercial flat dryfall spray coating over exposed trusses, joists, and MEP utilities (1.4x surface area multiplier for ribbed/joist geometry).',
    defaultWastePct: 10,
    codeRef: 'SSPC / Industrial Dryfall Coating',
    layers: [
      { name: 'Matte Dryfall Exposed-Deck Coating', thicknessMm: 0.3, colorHex: '#1e293b', roughness: 0.90, metalness: 0, skuId: 'cl-dryfall-paint' },
    ],
    rules: [
      { id: 'dryfall', skuId: 'cl-dryfall-paint', role: 'primary', driver: 'net-area-sqft', factor: 1.4, applyWaste: true, formulaNote: '1.4x area factor for exposed joists/ducts' },
    ],
  },

  // ─── 14. Exterior Decking, Patio Hardscape & Soffit/Fascia ───
  {
    id: 'decking:composite-deck',
    domain: 'decking',
    substrate: 'deck',
    label: 'Composite Grooved Exterior Decking System (IRC R507)',
    description: 'Capped composite deck boards (+10% cut waste), hidden stainless clip fasteners, and waterproof butyl joist flashing tape.',
    defaultWastePct: 10,
    codeRef: 'IRC R507',
    layers: [
      { name: 'Butyl Joist Tape Protection', thicknessMm: 1.0, colorHex: '#1f2937', roughness: 0.80, metalness: 0, skuId: 'dk-joist-tape' },
      { name: 'Capped Composite Grooved Decking', thicknessMm: 25.0, colorHex: '#7c5c43', roughness: 0.64, metalness: 0, skuId: 'dk-composite-board' },
    ],
    rules: [
      { id: 'boards', skuId: 'dk-composite-board', role: 'primary', driver: 'net-area-sqft', applyWaste: true },
      { id: 'clips', skuId: 'dk-hidden-clips', role: 'fastener', driver: 'net-area-sqft', applyWaste: true },
      { id: 'joist-tape', skuId: 'dk-joist-tape', role: 'waterproofing', driver: 'net-area-sqft', factor: 0.85, minQuantity: 1, formulaNote: '~0.85 lf joist top per sqft @ 16" OC' },
    ],
  },
  {
    id: 'decking:wood-deck',
    domain: 'decking',
    substrate: 'deck',
    label: 'Wood Exterior Decking System (PT Pine / Cedar / Ipe)',
    description: '5/4x6 exterior wood decking (+10% waste), 316 stainless steel deck screws, and butyl joist flashing tape (IRC R507.2).',
    defaultWastePct: 10,
    codeRef: 'IRC R507.2',
    layers: [
      { name: '5/4x6 Exterior Wood Decking', thicknessMm: 26.0, colorHex: '#a56338', roughness: 0.72, metalness: 0, skuId: 'dk-cedar-board' },
    ],
    rules: [
      { id: 'boards', skuId: 'dk-cedar-board', role: 'primary', driver: 'net-area-sqft', applyWaste: true },
      { id: 'screws', skuId: 'dk-stainless-screws', role: 'fastener', driver: 'net-area-sqft', applyWaste: true },
      { id: 'joist-tape', skuId: 'dk-joist-tape', role: 'waterproofing', driver: 'net-area-sqft', factor: 0.85, minQuantity: 1 },
    ],
  },
  {
    id: 'decking:exterior-paver-patio',
    domain: 'decking',
    substrate: 'deck',
    label: 'Exterior Porcelain / Concrete Paver Patio & Membrane',
    description: '2cm exterior porcelain or interlocking concrete pavers (+10% cut waste) with polymeric joint stabilizing sand.',
    defaultWastePct: 10,
    codeRef: 'ICPI / TCNA Exterior Pavers',
    layers: [
      { name: 'Exterior Porcelain / Concrete Patio Pavers', thicknessMm: 20.0, colorHex: '#94a3b8', roughness: 0.62, metalness: 0.02, skuId: 'dk-porcelain-paver' },
    ],
    rules: [
      { id: 'pavers', skuId: 'dk-porcelain-paver', role: 'primary', driver: 'net-area-sqft', applyWaste: true },
      { id: 'poly-sand', skuId: 'dk-paver-sand', role: 'consumable', driver: 'net-area-sqft', applyWaste: true },
    ],
  },
  {
    id: 'decking:waterproof-membrane',
    domain: 'decking',
    substrate: 'deck',
    label: 'Walkable 60-Mil PVC Waterproof Deck Membrane System',
    description: '60-mil walkable PVC waterproof deck membrane (+12% overlap waste), solvent-free contact adhesive, perimeter metal drip termination flashing, and waterproof seam sealant.',
    defaultWastePct: 12,
    codeRef: 'IRC R905.13 / ICC-ES Walkable Roof-Deck Membrane',
    layers: [
      { name: 'PVC Membrane Contact Adhesive', thicknessMm: 0.5, colorHex: '#e2e8f0', roughness: 0.80, metalness: 0, skuId: 'dk-membrane-adhesive' },
      { name: '60-Mil Walkable PVC Waterproof Membrane', thicknessMm: 1.5, colorHex: '#cbd5e1', roughness: 0.56, metalness: 0, skuId: 'dk-waterproof-membrane' },
    ],
    rules: [
      { id: 'membrane', skuId: 'dk-waterproof-membrane', role: 'primary', driver: 'net-area-sqft', applyWaste: true },
      { id: 'adhesive', skuId: 'dk-membrane-adhesive', role: 'adhesive', driver: 'net-area-sqft', applyWaste: true },
      { id: 'termination-drip', skuId: 'rf-drip-edge', role: 'flashing', driver: 'perimeter-lf', applyWaste: true, formulaNote: 'Perimeter drip & termination flashing' },
      { id: 'seam-sealant', skuId: 'tl-silicone-caulk', role: 'sealer', driver: 'perimeter-lf', minQuantity: 1, formulaNote: 'Perimeter & transition waterproof sealant' },
    ],
  },
  {
    id: 'decking:soffit-fascia-envelope',
    domain: 'decking',
    substrate: 'soffit-fascia',
    label: 'Vented Roof Soffit & Fascia Perimeter System (IRC R806.2)',
    description: 'Continuous vented eave soffit panels (for balanced ridge-vent intake), 6" perimeter fascia wrap along eaves/rakes, and F/J-channel receivers.',
    defaultWastePct: 10,
    codeRef: 'IRC R806.2',
    layers: [
      { name: 'Continuous Vented Soffit + 6" Fascia Wrap', thicknessMm: 12.0, colorHex: '#f1f5f9', roughness: 0.44, metalness: 0, skuId: 'sf-vented-vinyl' },
    ],
    rules: [
      { id: 'soffit', skuId: 'sf-vented-vinyl', role: 'primary', driver: 'eave-lf', factor: 1.5, applyWaste: true, formulaNote: 'eave LF × overhang width' },
      { id: 'fascia-eave', skuId: 'sf-fascia-wrap', role: 'trim', driver: 'eave-lf', applyWaste: true },
      { id: 'fascia-rake', skuId: 'sf-fascia-wrap', role: 'trim', driver: 'rake-lf', applyWaste: true },
      { id: 'j-channel', skuId: 'sf-j-channel', role: 'trim', driver: 'eave-lf', factor: 2, applyWaste: true, formulaNote: 'Wall F-channel + eave fascia receiver' },
      { id: 'j-channel-rake', skuId: 'sf-j-channel', role: 'trim', driver: 'rake-lf', applyWaste: true, formulaNote: 'Boxed gable rake soffit receiver' },
    ],
  },

  // ─── 15. Interior Finish Trim & Molding ──────────────────────
  {
    id: 'trim:interior-molding-package',
    domain: 'trim',
    substrate: 'trim',
    label: 'Interior Finish Trim & Molding Package (Base, Casing, Crown, Chair Rail)',
    description: 'Room perimeter baseboard, door/window casing, optional crown molding & chair rail (+12% miter waste), 16-ga finish nails, wood filler, and urethane trim enamel.',
    defaultWastePct: 12,
    codeRef: 'AWI Architectural Millwork',
    layers: [
      { name: 'Primed Interior Baseboard, Casing & Crown', thicknessMm: 16.0, colorHex: '#f8fafc', roughness: 0.32, metalness: 0, skuId: 'tr-baseboard-525' },
    ],
    rules: [
      { id: 'baseboard', skuId: 'tr-baseboard-525', role: 'primary', driver: 'perimeter-lf', applyWaste: true },
      { id: 'casing', skuId: 'tr-casing-350', role: 'trim', driver: 'opening-perimeter-lf', applyWaste: true },
      { id: 'crown', skuId: 'tr-crown-525', role: 'trim', driver: 'perimeter-lf', applyWaste: true, when: { minFinishLevel: 4 }, formulaNote: 'Perimeter crown molding (Craftsman / Luxury packages)' },
      { id: 'chair-rail', skuId: 'tr-chair-rail', role: 'trim', driver: 'perimeter-lf', applyWaste: true, when: { minFinishLevel: 5 }, formulaNote: 'Chair rail & picture-frame wainscot trim (Luxury package)' },
      { id: 'nails', skuId: 'tr-finish-nails', role: 'fastener', driver: 'edge-lf', factor: 2.5, minQuantity: 1, formulaNote: '16-ga finish nails scaled by total molding LF' },
      { id: 'filler', skuId: 'tr-wood-filler', role: 'consumable', driver: 'edge-lf', minQuantity: 1, formulaNote: 'Wood filler & acrylic miter caulk scaled by total molding LF' },
      { id: 'trim-enamel', skuId: 'pt-trim-enamel', role: 'finish', driver: 'edge-lf', factor: 0.75, coverageOverride: 150, scaleBy: 'coats', minQuantity: 1, formulaNote: '2 coats urethane trim enamel (~0.75 sqft paintable face per molding LF)' },
    ],
  },
]

export const BUILTIN_SURFACE_RECIPES: Readonly<Record<string, SurfaceJobRecipe>> = Object.fromEntries(
  BUILTIN_RECIPE_LIST.map((r) => [r.id, r]),
)

function isValidSurfaceRecipe(rec: unknown): rec is SurfaceJobRecipe {
  return Boolean(rec) && typeof rec === 'object' && Array.isArray((rec as SurfaceJobRecipe).rules)
}

export function getSurfaceRecipe(
  recipeId: string,
  customRecipes?: Readonly<Record<string, SurfaceJobRecipe>>,
): SurfaceJobRecipe | undefined {
  if (typeof recipeId !== 'string' || !recipeId) return undefined
  if (customRecipes && typeof customRecipes === 'object' && Object.hasOwn(customRecipes, recipeId)) {
    const custom = customRecipes[recipeId]
    if (isValidSurfaceRecipe(custom)) return custom
  }
  if (Object.hasOwn(BUILTIN_SURFACE_RECIPES, recipeId)) {
    const builtin = BUILTIN_SURFACE_RECIPES[recipeId]
    if (isValidSurfaceRecipe(builtin)) return builtin
  }
  return undefined
}

export function listSurfaceRecipes(
  domain?: SurfaceDomain,
  customRecipes?: Readonly<Record<string, SurfaceJobRecipe>>,
): SurfaceJobRecipe[] {
  const byId = new Map<string, SurfaceJobRecipe>()
  for (const [k, r] of Object.entries(BUILTIN_SURFACE_RECIPES)) {
    if (Object.hasOwn(BUILTIN_SURFACE_RECIPES, k) && isValidSurfaceRecipe(r)) {
      byId.set(k, r)
    }
  }
  if (customRecipes && typeof customRecipes === 'object') {
    for (const [k, r] of Object.entries(customRecipes)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue
      if (Object.hasOwn(customRecipes, k) && isValidSurfaceRecipe(r)) {
        byId.set(k, r)
      }
    }
  }
  const all = [...byId.values()]
  return domain ? all.filter((r) => r.domain === domain) : all
}
