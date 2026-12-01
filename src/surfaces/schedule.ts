/**
 * Pure Finish Schedule, Thermal Envelope Summary & Multi-Job Evaluator (`src/surfaces/schedule.ts`).
 *
 * Evaluates all `surfaces:*` nodes in a Pascal scene graph using the Declarative Job-Driven
 * Material Recipe Engine (`calculators.ts` + `recipes.ts`).
 *
 * Pure framework-free TypeScript: zero `three`, `react`, `@pascal-app/*`, `next`, or `node:*`.
 */

import { polygonArea2D } from '@kruschdev/pascal-mep-kernel/anatomy'
import {
  calcCeilingJob,
  calcDeckingJob,
  calcDrywallJob,
  calcFlooringJob,
  calcInsulationJob,
  calcPaintJob,
  calcPlasterJob,
  calcRoofingJob,
  calcSheathingJob,
  calcSidingJob,
  calcSoffitFasciaJob,
  calcStoneSlabJob,
  calcStoneVeneerJob,
  calcTilingJob,
  calcTrimMoldingJob,
  calcWallPanelingJob,
} from './calculators'
import { extractBuildingSurfaceAnatomy } from './geometry'
import {
  type EvaluatedSurfaceJob,
  type RecipeOverride,
  type SurfaceJobRecipe,
  evaluateSurfaceJob,
  getSurfaceRecipe,
} from './recipes'
import { computeSiteGradeMetrics, type SiteGradeSpec, sampleWallGradeProfile } from './site-grade'
import {
  type CeilingSystemKind,
  type ClimateZone,
  type CounterApplication,
  type CounterEdgeProfile,
  type DeckingKind,
  type DrywallBoardKind,
  type DrywallFinishLevel,
  type DrywallSheetSize,
  type DrywallTexture,
  type FlooringInstallMethod,
  type FlooringKind,
  type FlooringPattern,
  type GroutKind,
  INSULATION_R_VALUE,
  type InsulationKind,
  METERS_TO_FEET,
  type PaintFinish,
  type PaintQualityTier,
  type PaintType,
  type PlasterKind,
  type RoofNailPattern,
  type RoofUnderlaymentKind,
  type RoofingKind,
  SQM_TO_SQFT,
  type SceneNodeLike,
  type SheathingKind,
  type SidingKind,
  type SoffitFasciaKind,
  STONE_SLAB_SQFT_PER_RAW_SLAB,
  type StoneSlabKind,
  type StoneVeneerKind,
  type TileAreaKind,
  type TileMaterialKind,
  type TilePattern,
  type TileSizeKind,
  type TrimPackageKind,
  type VaporBarrierKind,
  type Vec2,
  WET_TILE_AREAS,
  type WallGradeProfilePoint,
  type WallPanelingKind,
  type WrbKind,
  csvCell,
  pitchMultiplierFromDeg,
  riseOver12FromDeg,
  round2,
} from './tables'

export type RoomFinishScheduleRow = {
  readonly roomId: string
  readonly roomName: string
  readonly roomKind: string
  readonly floorAreaSqft: number
  readonly wallNetSqft: number
  readonly ceilingSqft: number
  readonly drywallSpec: string
  readonly paintSpec: string
  readonly floorSpec: string
  readonly ceilingSpec: string
}

export type CounterSlabScheduleRow = {
  readonly nodeId: string
  readonly name: string
  readonly roomName: string
  readonly application: CounterApplication
  readonly slabKind: StoneSlabKind
  readonly thicknessCm: 2 | 3
  readonly netAreaSqft: number
  readonly grossSlabSqft: number
  readonly rawSlabsNeeded: number
  readonly edgeLf: number
  readonly cutoutCount: number
  readonly overhangIn: number
  readonly totalUsd: number
}

export type RoofTakeoffScheduleRow = {
  readonly nodeId: string
  readonly name: string
  readonly roofType: string
  readonly riseOver12: number
  readonly roofingKind: RoofingKind
  readonly flatAreaSqft: number
  readonly pitchedAreaSqft: number
  readonly squares: number
  readonly totalUsd: number
}

export type InsulationEnvelopeSummary = {
  readonly climateZone: ClimateZone
  readonly enabled: boolean
  readonly wallInsulationKind: InsulationKind
  readonly wallRValue: number
  readonly atticInsulationKind: InsulationKind
  readonly atticRValue: number
  readonly exteriorWallNetSqft: number
  readonly atticAreaSqft: number
  readonly rimJoistSqft: number
  readonly vaporBarrier: VaporBarrierKind
}

export type EvaluatedNodeJob = {
  readonly nodeId: string
  readonly nodeName: string
  readonly job: EvaluatedSurfaceJob
}

export type SiteGradeScheduleRow = {
  readonly nodeId: string
  readonly name: string
  readonly surfaceKind: string
  readonly planAreaSqft: number
  readonly slopedAreaSqft: number
  readonly minElevationM: number
  readonly maxElevationM: number
  readonly effectiveSlopePct: number
  readonly maxLocalSlopePct: number
  readonly earthVolumeCuYd: number
  readonly totalUsd: number
}

export type SurfacesSchedule = {
  readonly climateZone: ClimateZone
  readonly roomSchedule: readonly RoomFinishScheduleRow[]
  readonly counterSchedule: readonly CounterSlabScheduleRow[]
  readonly roofSchedule: readonly RoofTakeoffScheduleRow[]
  readonly siteGradeSchedule: readonly SiteGradeScheduleRow[]
  readonly insulationSummary: InsulationEnvelopeSummary
  readonly evaluatedJobs: readonly EvaluatedNodeJob[]
  readonly summary: {
    readonly totalExteriorWallSqft: number
    readonly totalInteriorWallSqft: number
    readonly totalFloorSqft: number
    readonly totalRoofPitchedSqft: number
    readonly totalCounterSlabSqft: number
    readonly totalSiteGradeSqft: number
    readonly totalJobCount: number
  }
}

export type SurfacesScheduleOptions = {
  readonly climateZone?: ClimateZone
  readonly laborRateUsd?: number
}

function safeCoord(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback
  return Math.max(-1e4, Math.min(1e4, n))
}

function sanitizePolygon2D(raw: unknown): Vec2[] {
  if (!Array.isArray(raw)) return []
  return raw.map((p) => {
    const pair = Array.isArray(p) ? p : []
    return [safeCoord(pair[0], 0), safeCoord(pair[1], 0)]
  })
}

function resolveBuildingIdForLevel(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  levelId: string | null | undefined,
): string {
  if (!levelId) return '__default_building__'
  const visited = new Set<string>()
  let cur: string | null = levelId
  while (cur && !visited.has(cur)) {
    visited.add(cur)
    const node: SceneNodeLike | undefined = nodes[cur]
    if (!node) break
    if (node.type === 'building') return node.id
    cur = typeof node.parentId === 'string' && node.parentId ? node.parentId : null
  }
  return '__default_building__'
}

function polyPerimeterFt(poly: readonly Vec2[]): number {
  if (poly.length < 2) return 0
  let m = 0
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!
    const b = poly[(i + 1) % poly.length]!
    m += Math.hypot(safeCoord(b[0]) - safeCoord(a[0]), safeCoord(b[1]) - safeCoord(a[1]))
  }
  return round2(m * METERS_TO_FEET)
}

function readCustomRecipes(all: readonly SceneNodeLike[]): Record<string, SurfaceJobRecipe> {
  const merged: Record<string, SurfaceJobRecipe> = {}
  for (const n of all) {
    if (n.type !== 'surfaces:assembly') continue
    const cr = n.customRecipes as Record<string, SurfaceJobRecipe> | undefined
    if (cr && typeof cr === 'object') {
      Object.assign(merged, cr)
    }
  }
  return merged
}

export function buildSurfacesSchedule(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  options: SurfacesScheduleOptions = {},
): SurfacesSchedule {
  const allNodes = Object.values(nodes)
  const all = allNodes.filter((n) => n.visible !== false)
  const asm =
    all.find((n) => n.type === 'surfaces:assembly') ??
    allNodes.find((n) => n.type === 'surfaces:assembly')
  const climateZone: ClimateZone =
    options.climateZone ?? ((asm?.climateZone as ClimateZone | undefined) ?? '4A')
  const laborRateUsd = options.laborRateUsd ?? 65
  const customRecipes = readCustomRecipes(allNodes)

  const anatomy = extractBuildingSurfaceAnatomy(nodes)
  const wallById = new Map(anatomy.walls.map((w) => [w.id, w]))
  const roofById = new Map(anatomy.roofPlanes.map((r) => [r.id, r]))

  const evaluatedJobs: EvaluatedNodeJob[] = []
  const counterSchedule: CounterSlabScheduleRow[] = []
  const roofSchedule: RoofTakeoffScheduleRow[] = []

  const studSpacing: '16oc' | '24oc' = anatomy.crossTrade.studSpacingIn === 24 ? '24oc' : '16oc'

  // 1. Evaluate `surfaces:wall-finish` nodes
  for (const n of all) {
    if (n.type !== 'surfaces:wall-finish') continue
    const hostWall = typeof n.hostWallId === 'string' ? wallById.get(n.hostWallId) : undefined
    const side = String(n.side ?? 'interior')
    const faceCount = side === 'both' ? 2 : 1
    const override = n.recipeOverride as RecipeOverride | undefined

    let lengthFt = hostWall?.lengthFt ?? 0
    if (lengthFt <= 0 && Array.isArray(n.start) && Array.isArray(n.end)) {
      const s = n.start as readonly number[]
      const e = n.end as readonly number[]
      lengthFt = round2(Math.hypot((e[0] ?? 0) - (s[0] ?? 0), (e[1] ?? 0) - (s[1] ?? 0)) * METERS_TO_FEET)
    }
    const heightFt =
      typeof n.heightM === 'number' && Number.isFinite(n.heightM) && n.heightM > 0
        ? round2(n.heightM * METERS_TO_FEET)
        : (hostWall?.heightFt ?? 9)
    let openingCount = hostWall?.openingCount ?? 0
    let openingPerimLf = hostWall?.openingPerimeterLf ?? 0
    let nodeOpeningAreaSqft = 0
    if (!hostWall && Array.isArray(n.openings) && n.openings.length > 0) {
      for (const rawOp of n.openings as ReadonlyArray<Record<string, unknown>>) {
        const u0 = typeof rawOp.startU === 'number' && Number.isFinite(rawOp.startU) ? rawOp.startU : 0
        const u1 = typeof rawOp.endU === 'number' && Number.isFinite(rawOp.endU) ? rawOp.endU : 0
        const y0 = typeof rawOp.sillYM === 'number' && Number.isFinite(rawOp.sillYM) ? rawOp.sillYM : 0
        const y1 = typeof rawOp.headYM === 'number' && Number.isFinite(rawOp.headYM) ? rawOp.headYM : 0
        const owFt = Math.abs(u1 - u0) * METERS_TO_FEET
        const ohFt = Math.abs(y1 - y0) * METERS_TO_FEET
        if (owFt <= 0.1 || ohFt <= 0.1) continue
        openingCount += 1
        nodeOpeningAreaSqft += owFt * ohFt
        const isDoor = Math.min(y0, y1) <= 0.08
        openingPerimLf += isDoor ? owFt + 2 * ohFt : 2 * (owFt + ohFt)
      }
      openingPerimLf = round2(openingPerimLf)
      nodeOpeningAreaSqft = round2(nodeOpeningAreaSqft)
    }
    const lenM =
      hostWall?.lengthM && hostWall.lengthM > 0
        ? hostWall.lengthM
        : lengthFt > 0
          ? lengthFt / METERS_TO_FEET
          : 0
    const hM =
      typeof n.heightM === 'number' && Number.isFinite(n.heightM) && n.heightM > 0
        ? n.heightM
        : heightFt / METERS_TO_FEET
    const rawGradeProfile =
      side !== 'interior' && Array.isArray(n.gradeProfile)
        ? (n.gradeProfile as readonly WallGradeProfilePoint[]).filter(
            (pt) => pt && Number.isFinite(pt.u) && Number.isFinite(pt.bottomYM),
          )
        : []
    const hasSlopedGrade = rawGradeProfile.length >= 2 && lenM > 0.05 && hM > 0.05
    const hostWallHeightMatches = !hostWall || Math.abs(heightFt - hostWall.heightFt) <= 0.05

    let singleFaceGrossSqft: number
    let singleFaceNetSqft: number
    if (hasSlopedGrade) {
      const stationSet = new Set<number>([0, lenM])
      for (const pt of rawGradeProfile) {
        if (pt.u > 0.001 && pt.u < lenM - 0.001) {
          stationSet.add(pt.u)
        }
      }
      const sortedU = [...stationSet].sort((a, b) => a - b)
      let grossSqm = 0
      for (let i = 0; i < sortedU.length - 1; i++) {
        const u0 = sortedU[i]!
        const u1 = sortedU[i + 1]!
        const by0 = Math.max(-4.0, Math.min(hM - 0.15, sampleWallGradeProfile(lenM, rawGradeProfile, u0)))
        const by1 = Math.max(-4.0, Math.min(hM - 0.15, sampleWallGradeProfile(lenM, rawGradeProfile, u1)))
        const h0 = Math.max(0, hM - by0)
        const h1 = Math.max(0, hM - by1)
        grossSqm += 0.5 * (h0 + h1) * (u1 - u0)
      }
      const rawOpenings: ReadonlyArray<{ startU: number; endU: number; sillYM: number; headYM: number }> = hostWall
        ? hostWall.openings
        : Array.isArray(n.openings)
          ? (n.openings as ReadonlyArray<Record<string, unknown>>).map((op) => ({
              startU: safeCoord(op.startU, 0),
              endU: safeCoord(op.endU, 0),
              sillYM: safeCoord(op.sillYM, 0),
              headYM: safeCoord(op.headYM, 0),
            }))
          : []
      let clippedOpenSqm = 0
      for (const op of rawOpenings) {
        const u0 = Math.max(0, Math.min(lenM, Math.min(op.startU, op.endU)))
        const u1 = Math.max(0, Math.min(lenM, Math.max(op.startU, op.endU)))
        const opW = u1 - u0
        if (opW <= 0.05) continue
        const y0 = Math.min(op.sillYM, op.headYM)
        const y1 = Math.max(op.sillYM, op.headYM)
        let maxGradeRaw = Math.max(
          sampleWallGradeProfile(lenM, rawGradeProfile, u0),
          sampleWallGradeProfile(lenM, rawGradeProfile, (u0 + u1) * 0.5),
          sampleWallGradeProfile(lenM, rawGradeProfile, u1),
        )
        for (const pt of rawGradeProfile) {
          if (pt.u > u0 && pt.u < u1) {
            maxGradeRaw = Math.max(maxGradeRaw, pt.bottomYM, sampleWallGradeProfile(lenM, rawGradeProfile, pt.u))
          }
        }
        const localBottom = Math.max(-4.0, Math.min(hM - 0.15, maxGradeRaw))
        const clippedH = Math.max(0, Math.min(y1, hM) - Math.max(y0, localBottom))
        if (clippedH > 0.05) {
          clippedOpenSqm += opW * clippedH
        }
      }
      singleFaceGrossSqft = round2(Math.max(0, grossSqm * SQM_TO_SQFT))
      singleFaceNetSqft = round2(Math.max(0, (grossSqm - clippedOpenSqm) * SQM_TO_SQFT))
    } else {
      singleFaceNetSqft = hostWall
        ? hostWallHeightMatches
          ? hostWall.netAreaSqft
          : (() => {
              let clippedOpenSqft = 0
              for (const op of hostWall.openings) {
                const clippedH = Math.max(0, Math.min(op.headYM, hM) - Math.max(op.sillYM, 0))
                const opW = Math.max(0, op.endU - op.startU)
                if (clippedH > 0.05 && opW > 0.05) {
                  clippedOpenSqft += opW * clippedH * SQM_TO_SQFT
                }
              }
              return round2(Math.max(0, lengthFt * heightFt - clippedOpenSqft))
            })()
        : round2(Math.max(0, lengthFt * heightFt - nodeOpeningAreaSqft))
      singleFaceGrossSqft = hostWall && hostWallHeightMatches ? hostWall.grossAreaSqft : round2(lengthFt * heightFt)
    }
    const netSqft = round2(singleFaceNetSqft * faceCount)
    const nodeName = n.name ?? n.id

    // Direct custom recipe execution when `customRecipeId` is explicitly bound on the node
    const boundRecipeId = typeof n.customRecipeId === 'string' && n.customRecipeId ? n.customRecipeId : null
    if (boundRecipeId) {
      const customRec = getSurfaceRecipe(boundRecipeId, customRecipes)
      if (customRec) {
        evaluatedJobs.push({
          nodeId: n.id,
          nodeName,
          job: evaluateSurfaceJob({
            recipe: customRec,
            metrics: {
              netAreaSqft: netSqft,
              grossAreaSqft: round2(singleFaceGrossSqft * faceCount),
              perimeterLf: lengthFt * faceCount,
              openingCount: openingCount * faceCount,
              openingPerimeterLf: round2(openingPerimLf * faceCount),
              cornerCount: 2,
            },
            ctx: { laborRateUsd },
            override,
          }),
        })
        continue
      }
    }

    if (side === 'exterior') {
      const domain = String(n.jobDomain ?? 'siding')
      const effectiveWrb: WrbKind =
        (n.wrbKind as WrbKind | undefined) ?? (domain === 'stone-veneer' ? 'grade-d-2layer' : 'tyvek-housewrap')
      const isCladdingDomain = domain === 'siding' || domain === 'stone-veneer'
      if (isCladdingDomain && n.includeSheathing !== false) {
        evaluatedJobs.push({
          nodeId: n.id,
          nodeName: `${nodeName} — Sheathing & WRB`,
          job: calcSheathingJob({
            netAreaSqft: singleFaceNetSqft,
            sheathingKind: (n.sheathingKind as SheathingKind | undefined) ?? 'osb-7/16',
            wrbKind: effectiveWrb,
            application: 'wall',
            perimeterLf: lengthFt,
            openingCount,
            laborRateUsd,
            customRecipes,
          }),
        })
      }
      if (domain === 'stone-veneer') {
        evaluatedJobs.push({
          nodeId: n.id,
          nodeName,
          job: calcStoneVeneerJob({
            netAreaSqft: singleFaceNetSqft,
            veneerKind: (n.stoneVeneerKind as StoneVeneerKind | undefined) ?? 'manufactured-stone-veneer',
            perimeterLf: lengthFt,
            cornerCount: round2((heightFt / 8) * 2),
            substrateWood: true,
            includeGradeDWrb: effectiveWrb === 'grade-d-2layer',
            includeWeepScreed: n.includeWeepScreed !== false,
            laborRateUsd,
            override,
            customRecipes,
          }),
        })
      } else if (domain === 'tiling') {
        evaluatedJobs.push({
          nodeId: n.id,
          nodeName,
          job: calcTilingJob({
            netAreaSqft: netSqft,
            tileMaterial: (n.tileMaterial as TileMaterialKind | undefined) ?? 'ceramic',
            tileSize: (n.tileSize as TileSizeKind | undefined) ?? 'subway-3x6',
            areaKind: (n.tileAreaKind as TileAreaKind | undefined) ?? 'accent-wall',
            pattern: (n.tilePattern as TilePattern | undefined) ?? 'brick-offset',
            groutKind: (n.groutKind as GroutKind | undefined) ?? 'unsanded',
            substrateWood: n.substrateWood !== false,
            includeBackerBoard: n.includeBackerBoard !== false,
            includeWaterproofing: Boolean(n.includeWaterproofing),
            perimeterLf: lengthFt * 2 * faceCount,
            edgeLf: heightFt * 2 * faceCount,
            laborRateUsd,
            override,
            customRecipes,
          }),
        })
      } else if (domain === 'wall-paneling') {
        evaluatedJobs.push({
          nodeId: n.id,
          nodeName,
          job: calcWallPanelingJob({
            netAreaSqft: netSqft,
            panelingKind: (n.panelingKind as WallPanelingKind | undefined) ?? 'shiplap-mdf',
            perimeterLf: lengthFt * faceCount,
            laborRateUsd,
            override,
            customRecipes,
          }),
        })
      } else if (domain === 'plaster') {
        evaluatedJobs.push({
          nodeId: n.id,
          nodeName,
          job: calcPlasterJob({
            netAreaSqft: netSqft,
            plasterKind: (n.plasterKind as PlasterKind | undefined) ?? 'venetian-lime-plaster',
            laborRateUsd,
            override,
            customRecipes,
          }),
        })
      } else if (domain === 'trim') {
        evaluatedJobs.push({
          nodeId: n.id,
          nodeName,
          job: calcTrimMoldingJob({
            perimeterLf: lengthFt * faceCount,
            openingPerimeterLf: openingPerimLf,
            trimPackage: (n.trimPackage as TrimPackageKind | undefined) ?? 'craftsman-square',
            laborRateUsd,
            override,
            customRecipes,
          }),
        })
      } else if (domain === 'paint') {
        evaluatedJobs.push({
          nodeId: n.id,
          nodeName,
          job: calcPaintJob({
            netAreaSqft: singleFaceNetSqft,
            paintType: (n.paintType as PaintType | undefined) ?? 'exterior-acrylic',
            finish: (n.paintFinish as PaintFinish | undefined) ?? 'satin',
            qualityTier: (n.paintTier as PaintQualityTier | undefined) ?? 'mid-tier',
            coats: typeof n.paintCoats === 'number' ? n.paintCoats : 2,
            includePrimer: n.includePrimer !== false,
            openingCount,
            laborRateUsd,
            override,
            customRecipes,
          }),
        })
      } else if (domain === 'sheathing') {
        // Standalone exterior sheathing + WRB job: forward node recipeOverride directly
        evaluatedJobs.push({
          nodeId: n.id,
          nodeName,
          job: calcSheathingJob({
            netAreaSqft: singleFaceNetSqft,
            sheathingKind: (n.sheathingKind as SheathingKind | undefined) ?? 'osb-7/16',
            wrbKind: effectiveWrb,
            includeGradeDPaper: effectiveWrb === 'grade-d-2layer',
            application: 'wall',
            perimeterLf: lengthFt,
            openingCount,
            laborRateUsd,
            override,
            customRecipes,
          }),
        })
      } else {
        evaluatedJobs.push({
          nodeId: n.id,
          nodeName,
          job: calcSidingJob({
            netAreaSqft: singleFaceNetSqft,
            sidingKind: (n.sidingKind as SidingKind | undefined) ?? 'fiber-cement-lap',
            perimeterLf: lengthFt,
            openingCount,
            openingPerimeterLf: openingPerimLf,
            cornerCount: 1,
            includeGradeDWrb: effectiveWrb === 'grade-d-2layer',
            laborRateUsd,
            override,
            customRecipes,
          }),
        })
      }
    } else {
      // Interior wall finish: drywall + optional paint (or standalone paint / tile / stone veneer accent)
      const domain = String(n.jobDomain ?? 'drywall')
      if (domain === 'tiling') {
        const areaKind = (n.tileAreaKind as TileAreaKind | undefined) ?? 'accent-wall'
        evaluatedJobs.push({
          nodeId: n.id,
          nodeName,
          job: calcTilingJob({
            netAreaSqft: netSqft,
            tileMaterial: (n.tileMaterial as TileMaterialKind | undefined) ?? 'ceramic',
            tileSize: (n.tileSize as TileSizeKind | undefined) ?? 'subway-3x6',
            areaKind,
            pattern: (n.tilePattern as TilePattern | undefined) ?? 'brick-offset',
            groutKind: (n.groutKind as GroutKind | undefined) ?? 'unsanded',
            substrateWood: Boolean(n.includeBackerBoard) || (WET_TILE_AREAS.has(areaKind) && areaKind !== 'pool-waterline'),
            includeBackerBoard: n.includeBackerBoard !== false,
            includeWaterproofing: Boolean(n.includeWaterproofing),
            perimeterLf: lengthFt * 2 * faceCount,
            edgeLf: heightFt * 2 * faceCount,
            laborRateUsd,
            override,
            customRecipes,
          }),
        })
      } else if (domain === 'stone-veneer') {
        evaluatedJobs.push({
          nodeId: n.id,
          nodeName,
          job: calcStoneVeneerJob({
            netAreaSqft: netSqft,
            veneerKind: (n.stoneVeneerKind as StoneVeneerKind | undefined) ?? 'manufactured-stone-veneer',
            perimeterLf: lengthFt * faceCount,
            cornerCount: round2((heightFt / 8) * 2 * faceCount),
            substrateWood: true,
            includeGradeDWrb: n.wrbKind === 'grade-d-2layer',
            includeWeepScreed: n.includeWeepScreed !== false,
            laborRateUsd,
            override,
            customRecipes,
          }),
        })
      } else if (domain === 'wall-paneling') {
        evaluatedJobs.push({
          nodeId: n.id,
          nodeName,
          job: calcWallPanelingJob({
            netAreaSqft: netSqft,
            panelingKind: (n.panelingKind as WallPanelingKind | undefined) ?? 'shiplap-mdf',
            perimeterLf: lengthFt * faceCount,
            laborRateUsd,
            override,
            customRecipes,
          }),
        })
      } else if (domain === 'plaster') {
        evaluatedJobs.push({
          nodeId: n.id,
          nodeName,
          job: calcPlasterJob({
            netAreaSqft: netSqft,
            plasterKind: (n.plasterKind as PlasterKind | undefined) ?? 'venetian-lime-plaster',
            laborRateUsd,
            override,
            customRecipes,
          }),
        })
      } else if (domain === 'trim') {
        evaluatedJobs.push({
          nodeId: n.id,
          nodeName,
          job: calcTrimMoldingJob({
            perimeterLf: lengthFt * faceCount,
            openingPerimeterLf: openingPerimLf * faceCount,
            trimPackage: (n.trimPackage as TrimPackageKind | undefined) ?? 'craftsman-square',
            laborRateUsd,
            override,
            customRecipes,
          }),
        })
      } else if (domain === 'paint') {
        const trimLf = round2((lengthFt + openingPerimLf * 0.5) * faceCount)
        evaluatedJobs.push({
          nodeId: n.id,
          nodeName,
          job: calcPaintJob({
            netAreaSqft: netSqft,
            paintType: (n.paintType as PaintType | undefined) ?? 'interior-latex',
            finish: (n.paintFinish as PaintFinish | undefined) ?? 'eggshell',
            qualityTier: (n.paintTier as PaintQualityTier | undefined) ?? 'mid-tier',
            coats: typeof n.paintCoats === 'number' ? n.paintCoats : 2,
            includePrimer: n.includePrimer !== false,
            trimLf,
            openingCount: openingCount * faceCount,
            laborRateUsd,
            override,
            customRecipes,
          }),
        })
      } else {
        evaluatedJobs.push({
          nodeId: n.id,
          nodeName: `${nodeName} — Drywall`,
          job: calcDrywallJob({
            netAreaSqft: netSqft,
            boardKind: (n.drywallBoard as DrywallBoardKind | undefined) ?? 'standard-1/2',
            sheetSize: (n.drywallSheetSize as DrywallSheetSize | undefined) ?? '4x8',
            finishLevel: ((typeof n.drywallFinishLevel === 'number' ? n.drywallFinishLevel : 4) as DrywallFinishLevel),
            texture: (n.drywallTexture as DrywallTexture | undefined) ?? 'smooth',
            studSpacing: (n.studSpacing as '16oc' | '24oc' | undefined) ?? studSpacing,
            layers: typeof n.drywallLayers === 'number' ? n.drywallLayers : undefined,
            corners: 2,
            perimeterLf: lengthFt * faceCount,
            laborRateUsd,
            override,
            customRecipes,
          }),
        })
        if (n.includePaint !== false) {
          const trimLf = round2((lengthFt + openingPerimLf * 0.5) * faceCount)
          evaluatedJobs.push({
            nodeId: n.id,
            nodeName: `${nodeName} — Paint`,
            job: calcPaintJob({
              netAreaSqft: netSqft,
              paintType: (n.paintType as PaintType | undefined) ?? 'interior-latex',
              finish: (n.paintFinish as PaintFinish | undefined) ?? 'eggshell',
              qualityTier: (n.paintTier as PaintQualityTier | undefined) ?? 'mid-tier',
              coats: typeof n.paintCoats === 'number' ? n.paintCoats : 2,
              includePrimer: n.includePrimer !== false,
              trimLf,
              openingCount: openingCount * faceCount,
              laborRateUsd,
              customRecipes,
            }),
          })
        }
      }
    }
  }

  // 2. Evaluate `surfaces:floor-finish` nodes (Flooring / Tiling + optional Ceiling Drywall/Paint)
  const floorByRoomId = new Map<string, SceneNodeLike>()
  const floorByLevelAndName = new Map<string, SceneNodeLike>()
  const floorByRoomName = new Map<string, SceneNodeLike>()
  const floorByAnyRoomName = new Map<string, SceneNodeLike>()
  const ceilByRoomId = new Map<string, SceneNodeLike>()
  const ceilByLevelAndName = new Map<string, SceneNodeLike>()
  const ceilByRoomName = new Map<string, SceneNodeLike>()
  const ceilByAnyRoomName = new Map<string, SceneNodeLike>()
  let totalFloorSqft = 0

  for (const n of all) {
    if (n.type !== 'surfaces:floor-finish') continue
    const poly = sanitizePolygon2D(n.polygon)
    const rawPolyAreaSqm = poly.length >= 3 ? Math.abs(polygonArea2D(poly)) : 0
    const polyAreaSqft = Number.isFinite(rawPolyAreaSqm) ? round2(rawPolyAreaSqm * SQM_TO_SQFT) : 0
    const areaSqft =
      typeof n.explicitAreaSqft === 'number' && Number.isFinite(n.explicitAreaSqft) && n.explicitAreaSqft > 0
        ? n.explicitAreaSqft
        : poly.length >= 3
          ? polyAreaSqft
          : 120
    const perimLf = poly.length >= 3 ? polyPerimeterFt(poly) : Math.ceil(Math.sqrt(Math.max(0, areaSqft)) * 4)
    const domain = String(n.jobDomain ?? 'flooring')
    const override = n.recipeOverride as RecipeOverride | undefined
    const nodeName = n.name ?? n.id

    const isRoomFloor =
      domain !== 'decking' &&
      domain !== 'ceiling' &&
      (domain !== 'tiling' || !n.tileAreaKind || n.tileAreaKind === 'floor' || n.tileAreaKind === 'shower-floor')

    if (isRoomFloor) {
      if (typeof n.roomId === 'string' && n.roomId) {
        floorByRoomId.set(n.roomId, n)
      }
      if (typeof n.roomName === 'string') {
        const lower = n.roomName.toLowerCase()
        floorByAnyRoomName.set(lower, n)
        if (typeof n.parentId === 'string' && n.parentId) {
          floorByLevelAndName.set(`${n.parentId}::${lower}`, n)
        } else {
          floorByRoomName.set(lower, n)
        }
      }
      totalFloorSqft += areaSqft
    }

    const boundFloorRecipeId = typeof n.customRecipeId === 'string' && n.customRecipeId ? n.customRecipeId : null
    const customRec = boundFloorRecipeId ? getSurfaceRecipe(boundFloorRecipeId, customRecipes) : undefined

    const isActiveCeiling = domain === 'ceiling' || (isRoomFloor && n.includeCeilingDrywall !== false)
    if (isActiveCeiling) {
      // Dedicated `jobDomain === 'ceiling'` nodes take precedence over room-floor defaults
      const isDedicated = domain === 'ceiling'
      if (typeof n.roomId === 'string' && n.roomId && (isDedicated || !ceilByRoomId.has(n.roomId))) {
        ceilByRoomId.set(n.roomId, n)
      }
      if (typeof n.roomName === 'string') {
        const lower = n.roomName.toLowerCase()
        if (isDedicated || !ceilByAnyRoomName.has(lower)) ceilByAnyRoomName.set(lower, n)
        if (typeof n.parentId === 'string' && n.parentId) {
          const lk = `${n.parentId}::${lower}`
          if (isDedicated || !ceilByLevelAndName.has(lk)) ceilByLevelAndName.set(lk, n)
        } else if (isDedicated || !ceilByRoomName.has(lower)) {
          ceilByRoomName.set(lower, n)
        }
      }
    }

    if (customRec) {
      evaluatedJobs.push({
        nodeId: n.id,
        nodeName,
        job: evaluateSurfaceJob({
          recipe: customRec,
          metrics: { netAreaSqft: areaSqft, perimeterLf: perimLf, doorCount: 1 },
          ctx: { laborRateUsd },
          override,
        }),
      })
    } else if (domain === 'decking') {
      evaluatedJobs.push({
        nodeId: n.id,
        nodeName,
        job: calcDeckingJob({
          netAreaSqft: areaSqft,
          deckingKind: (n.deckingKind as DeckingKind | undefined) ?? 'composite-trex',
          perimeterLf: perimLf,
          laborRateUsd,
          override,
          customRecipes,
        }),
      })
    } else if (domain === 'tiling') {
      evaluatedJobs.push({
        nodeId: n.id,
        nodeName,
        job: calcTilingJob({
          netAreaSqft: areaSqft,
          tileMaterial: (n.tileMaterial as TileMaterialKind | undefined) ?? 'porcelain',
          tileSize: (n.tileSize as TileSizeKind | undefined) ?? '12x24',
          areaKind: (n.tileAreaKind as TileAreaKind | undefined) ?? 'floor',
          pattern: (n.tilePattern as TilePattern | undefined) ?? 'brick-offset',
          groutKind: (n.groutKind as GroutKind | undefined) ?? 'sanded',
          substrateWood: n.substrateWood !== false,
          includeBackerBoard: n.includeBackerBoard !== false,
          includeWaterproofing: Boolean(n.includeWaterproofing),
          perimeterLf: perimLf,
          laborRateUsd,
          override,
          customRecipes,
        }),
      })
    } else if (domain !== 'ceiling') {
      evaluatedJobs.push({
        nodeId: n.id,
        nodeName,
        job: calcFlooringJob({
          netAreaSqft: areaSqft,
          flooringKind: (n.flooringKind as FlooringKind | undefined) ?? 'solid-hardwood',
          installMethod: n.installMethod as FlooringInstallMethod | undefined,
          pattern: (n.flooringPattern as FlooringPattern | undefined) ?? 'straight',
          perimeterLf: Math.max(0, perimLf - 3),
          doorCount: 1,
          needsLeveling: Boolean(n.needsLeveling),
          substrateConcrete: Boolean(n.substrateConcrete),
          includeVaporBarrier: n.includeVaporBarrier !== false,
          includeBaseboard: !n.includeTrimPackage,
          laborRateUsd,
          override,
          customRecipes,
        }),
      })
    }

    const ceilingSys = (n.ceilingSystem as CeilingSystemKind | undefined) ?? 'drywall-flat'
    const runCeiling =
      (domain === 'ceiling' && !customRec) || (isRoomFloor && n.includeCeilingDrywall !== false)
    if (runCeiling) {
      if (ceilingSys !== 'drywall-flat') {
        evaluatedJobs.push({
          nodeId: n.id,
          nodeName: `${nodeName} — Architectural Ceiling (${ceilingSys})`,
          job: calcCeilingJob({
            netAreaSqft: areaSqft,
            ceilingSystem: ceilingSys,
            perimeterLf: perimLf,
            laborRateUsd,
            override: domain === 'ceiling' ? override : undefined,
            customRecipes,
          }),
        })
      } else {
        evaluatedJobs.push({
          nodeId: n.id,
          nodeName: `${nodeName} — Ceiling Drywall`,
          job: calcDrywallJob({
            netAreaSqft: areaSqft,
            boardKind: (n.ceilingDrywallBoard as DrywallBoardKind | undefined) ?? 'standard-1/2',
            sheetSize: '4x12',
            finishLevel: 4,
            studSpacing,
            corners: 0,
            perimeterLf: perimLf,
            laborRateUsd,
            override: domain === 'ceiling' ? override : undefined,
            customRecipes,
          }),
        })
        evaluatedJobs.push({
          nodeId: n.id,
          nodeName: `${nodeName} — Ceiling Paint`,
          job: calcPaintJob({
            netAreaSqft: areaSqft,
            paintType: 'interior-latex',
            finish: (n.ceilingPaintFinish as PaintFinish | undefined) ?? 'flat',
            coats: 1,
            includePrimer: true,
            isCeiling: true,
            laborRateUsd,
            customRecipes,
          }),
        })
      }
    }

    if (n.includeTrimPackage && isRoomFloor) {
      evaluatedJobs.push({
        nodeId: n.id,
        nodeName: `${nodeName} — Interior Trim & Molding`,
        job: calcTrimMoldingJob({
          perimeterLf: perimLf,
          openingPerimeterLf: 20,
          trimPackage: (n.trimPackage as TrimPackageKind | undefined) ?? 'craftsman-square',
          laborRateUsd,
          customRecipes,
        }),
      })
    }
  }

  // 3. Evaluate `surfaces:counter-slab` nodes (Granite, Marble, Quartz, etc.)
  let totalCounterSlabSqft = 0
  for (const n of all) {
    if (n.type !== 'surfaces:counter-slab') continue
    const lenM = typeof n.lengthM === 'number' && Number.isFinite(n.lengthM) && n.lengthM > 0 ? n.lengthM : 2.44
    const depthM = typeof n.depthM === 'number' && Number.isFinite(n.depthM) && n.depthM > 0 ? n.depthM : 0.65
    const netSqft = round2(lenM * METERS_TO_FEET * (depthM * METERS_TO_FEET))
    totalCounterSlabSqft += netSqft
    const edgeLf = round2(lenM * METERS_TO_FEET + (n.application === 'island' ? lenM * METERS_TO_FEET + depthM * METERS_TO_FEET * 2 : 0))
    const slabKind = (n.slabKind as StoneSlabKind | undefined) ?? 'granite-polished'
    const thicknessCm: 2 | 3 = n.thicknessCm === 2 ? 2 : 3
    const cutoutCount =
      typeof n.cutoutCount === 'number' && Number.isFinite(n.cutoutCount) && n.cutoutCount >= 0 ? n.cutoutCount : 1
    const overhangIn =
      typeof n.overhangIn === 'number' && Number.isFinite(n.overhangIn) && n.overhangIn >= 0 ? n.overhangIn : 1.5
    const override = n.recipeOverride as RecipeOverride | undefined
    const boundCounterRecipeId = typeof n.customRecipeId === 'string' && n.customRecipeId ? n.customRecipeId : null
    const boundCounterRecipe = boundCounterRecipeId ? getSurfaceRecipe(boundCounterRecipeId, customRecipes) : undefined

    const slabJob = boundCounterRecipe
      ? (() => {
          const ev = evaluateSurfaceJob({
            recipe: boundCounterRecipe,
            metrics: {
              netAreaSqft: netSqft,
              edgeLf,
              cutoutCount,
              overhangEdgeLf: overhangIn >= 6 ? round2(lenM * METERS_TO_FEET) : 0,
            },
            ctx: { laborRateUsd },
            override,
          })
          const effWaste = override?.wastePct ?? boundCounterRecipe.defaultWastePct
          const grossSlabSqft = round2(netSqft * (1 + Math.max(0, effWaste) / 100))
          return {
            ...ev,
            grossSlabSqft,
            rawSlabsNeeded: grossSlabSqft > 0 ? Math.ceil(grossSlabSqft / STONE_SLAB_SQFT_PER_RAW_SLAB) : 0,
          }
        })()
      : calcStoneSlabJob({
          netAreaSqft: netSqft,
          slabKind,
          thicknessCm,
          edgeProfile: (n.edgeProfile as CounterEdgeProfile | undefined) ?? 'eased',
          application: (n.application as CounterApplication | undefined) ?? 'kitchen-counter',
          edgeLf,
          cutoutCount,
          overhangIn,
          overhangEdgeLf: overhangIn >= 6 ? round2(lenM * METERS_TO_FEET) : 0,
          hasSupportBrackets: n.hasSupportBrackets !== false,
          sealed: n.sealed !== false,
          laborRateUsd,
          override,
          customRecipes,
        })

    evaluatedJobs.push({ nodeId: n.id, nodeName: n.name ?? n.id, job: slabJob })

    if (n.includeBacksplash && n.application !== 'full-backsplash') {
      const bsSqft = round2(lenM * METERS_TO_FEET * 1.5) // 18" standard backsplash
      evaluatedJobs.push({
        nodeId: n.id,
        nodeName: `${n.name ?? n.id} — Backsplash Tile`,
        job: calcTilingJob({
          netAreaSqft: bsSqft,
          tileMaterial: 'ceramic',
          tileSize: 'subway-3x6',
          areaKind: 'backsplash',
          groutKind: 'unsanded',
          substrateWood: false,
          edgeLf: round2(lenM * METERS_TO_FEET),
          laborRateUsd,
          customRecipes,
        }),
      })
    }

    counterSchedule.push({
      nodeId: n.id,
      name: n.name ?? n.id,
      roomName: String(n.roomName ?? 'Kitchen'),
      application: (n.application as CounterApplication | undefined) ?? 'kitchen-counter',
      slabKind,
      thicknessCm,
      netAreaSqft: netSqft,
      grossSlabSqft: slabJob.grossSlabSqft,
      rawSlabsNeeded: slabJob.rawSlabsNeeded,
      edgeLf,
      cutoutCount,
      overhangIn,
      totalUsd: slabJob.totalUsd,
    })
  }

  // 4. Evaluate `surfaces:roof-finish` nodes
  let totalRoofPitchedSqft = 0
  for (const n of all) {
    if (n.type !== 'surfaces:roof-finish') continue
    const hostRoof = typeof n.hostRoofId === 'string' ? roofById.get(n.hostRoofId) : undefined
    const widthFt = hostRoof
      ? hostRoof.widthM * METERS_TO_FEET
      : (typeof n.widthM === 'number' && Number.isFinite(n.widthM) && n.widthM > 0 ? n.widthM : 10) * METERS_TO_FEET
    const depthFt = hostRoof
      ? hostRoof.depthM * METERS_TO_FEET
      : (typeof n.depthM === 'number' && Number.isFinite(n.depthM) && n.depthM > 0 ? n.depthM : 8) * METERS_TO_FEET
    const roofTypeStr = String(n.roofType ?? hostRoof?.roofType ?? 'gable')
    const pitchDeg =
      roofTypeStr === 'flat'
        ? 0
        : typeof n.pitchDeg === 'number' && Number.isFinite(n.pitchDeg) && n.pitchDeg >= 0
          ? n.pitchDeg
          : (hostRoof?.pitchDeg ?? 26.57)
    const rise = riseOver12FromDeg(pitchDeg)
    const isFlatRoof = roofTypeStr === 'flat' || pitchDeg <= 0.1
    const isHipRoof = roofTypeStr === 'hip' || roofTypeStr === 'dutch' || roofTypeStr === 'mansard'
    const isConicalRoof = roofTypeStr === 'conical'
    const hostRoofMatches =
      Boolean(hostRoof) &&
      Math.abs(pitchDeg - hostRoof!.pitchDeg) <= 0.05 &&
      roofTypeStr === hostRoof!.roofType
    const fallbackFlatAreaSqft = isConicalRoof
      ? round2(Math.max(1, Math.PI * (widthFt / 2) * (depthFt / 2)))
      : round2(widthFt * depthFt)
    const flatAreaSqft = hostRoofMatches ? hostRoof!.flatAreaSqft : fallbackFlatAreaSqft
    const pitchedAreaSqft = hostRoofMatches
      ? hostRoof!.pitchedAreaSqft
      : round2(flatAreaSqft * (isFlatRoof ? 1.0 : pitchMultiplierFromDeg(pitchDeg)))
    totalRoofPitchedSqft += pitchedAreaSqft

    const roofingKind = (n.roofingKind as RoofingKind | undefined) ?? 'asphalt-architectural'
    const shortSideFt = Math.min(widthFt, depthFt)
    const longSideFt = Math.max(widthFt, depthFt)
    const conicalRadiusFt = longSideFt / 2
    const fallbackEaveLf = isConicalRoof
      ? round2(2 * Math.PI * conicalRadiusFt)
      : isFlatRoof || isHipRoof
        ? round2(2 * (widthFt + depthFt))
        : roofTypeStr === 'shed'
          ? round2(widthFt)
          : round2(2 * widthFt)
    const fallbackRakeLf = isFlatRoof || isHipRoof || isConicalRoof ? 0 : round2(2 * depthFt * pitchMultiplierFromDeg(pitchDeg))
    const fallbackRidgeLf = isFlatRoof || roofTypeStr === 'shed' || isConicalRoof
      ? 0
      : isHipRoof
        ? round2(longSideFt - shortSideFt)
        : round2(widthFt)
    const fallbackHipLf = isConicalRoof
      ? round2(2 * Math.hypot(conicalRadiusFt, conicalRadiusFt * (rise / 12)))
      : isHipRoof
        ? round2(4 * Math.hypot((shortSideFt / 2) * Math.SQRT2, (shortSideFt / 2) * (rise / 12)))
        : 0
    const fallbackRidgeHipLf = round2(fallbackRidgeLf + fallbackHipLf)

    const eaveLf = hostRoofMatches ? hostRoof!.eaveLf : fallbackEaveLf
    const rakeLf = hostRoofMatches ? hostRoof!.rakeLf : fallbackRakeLf
    const ridgeLf = hostRoofMatches ? hostRoof!.ridgeLf : fallbackRidgeLf
    const ridgeHipLf = hostRoofMatches ? hostRoof!.ridgeHipLf : fallbackRidgeHipLf
    const valleyLf = hostRoof?.valleyLf ?? 0
    const wallFlashingLf = hostRoofMatches ? hostRoof!.wallFlashingLf : (roofTypeStr === 'shed' ? round2(widthFt) : 0)
    const pipeBootsCount =
      typeof n.pipeBoots === 'number' && Number.isFinite(n.pipeBoots) && n.pipeBoots >= 0
        ? n.pipeBoots
        : Math.max(1, anatomy.crossTrade.plumbingVentStackCount)

    const override = n.recipeOverride as RecipeOverride | undefined
    const boundRoofRecipeId = typeof n.customRecipeId === 'string' && n.customRecipeId ? n.customRecipeId : null
    const boundRoofRecipe = boundRoofRecipeId ? getSurfaceRecipe(boundRoofRecipeId, customRecipes) : undefined

    const roofJob = boundRoofRecipe
      ? (() => {
          const ev = evaluateSurfaceJob({
            recipe: boundRoofRecipe,
            metrics: {
              netAreaSqft: pitchedAreaSqft,
              pitchedRoofSqft: pitchedAreaSqft,
              eaveLf,
              rakeLf,
              ridgeLf,
              ridgeHipLf,
              valleyLf,
              wallFlashingLf,
              roofPenetrationCount: pipeBootsCount,
            },
            ctx: { laborRateUsd },
            override,
          })
          const effWaste = override?.wastePct ?? boundRoofRecipe.defaultWastePct
          return {
            ...ev,
            squares: round2((pitchedAreaSqft * (1 + Math.max(0, effWaste) / 100)) / 100),
          }
        })()
      : calcRoofingJob({
          pitchedAreaSqft,
          roofingKind,
          underlaymentKind: (n.underlaymentKind as RoofUnderlaymentKind | undefined) ?? 'synthetic',
          nailPattern: (n.nailPattern as RoofNailPattern | undefined) ?? 'standard-4',
          climateZone,
          eaveLf,
          rakeLf,
          ridgeLf,
          ridgeHipLf,
          valleyLf,
          wallFlashingLf,
          pipeBoots: pipeBootsCount,
          includeIceShield: typeof n.includeIceShield === 'boolean' ? n.includeIceShield : undefined,
          includeDripEdge: typeof n.includeDripEdge === 'boolean' ? n.includeDripEdge : undefined,
          includeRidgeVent: typeof n.includeRidgeVent === 'boolean' ? n.includeRidgeVent : undefined,
          laborRateUsd,
          override,
          customRecipes,
        })

    evaluatedJobs.push({ nodeId: n.id, nodeName: n.name ?? n.id, job: roofJob })

    if (n.includeRoofSheathing !== false) {
      evaluatedJobs.push({
        nodeId: n.id,
        nodeName: `${n.name ?? n.id} — Roof Deck Sheathing`,
        job: calcSheathingJob({
          netAreaSqft: pitchedAreaSqft,
          sheathingKind: (n.roofSheathingKind as SheathingKind | undefined) ?? 'osb-5/8',
          application: 'roof',
          laborRateUsd,
          customRecipes,
        }),
      })
    }

    if (n.includeSoffitFascia !== false && !isFlatRoof && eaveLf > 0) {
      evaluatedJobs.push({
        nodeId: n.id,
        nodeName: `${n.name ?? n.id} — Vented Soffit & Fascia`,
        job: calcSoffitFasciaJob({
          eaveLf,
          rakeLf,
          soffitFasciaKind: (n.soffitFasciaKind as SoffitFasciaKind | undefined) ?? 'vinyl-vented-soffit',
          laborRateUsd,
          customRecipes,
        }),
      })
    }

    roofSchedule.push({
      nodeId: n.id,
      name: n.name ?? n.id,
      roofType: String(n.roofType ?? hostRoof?.roofType ?? 'gable'),
      riseOver12: rise,
      roofingKind,
      flatAreaSqft,
      pitchedAreaSqft,
      squares: roofJob.squares,
      totalUsd: roofJob.totalUsd,
    })
  }

  // 5. Evaluate Assembly-Level Insulation & Air Sealing (Domain #10 — ClimaCore)
  const wallInsulKind: InsulationKind = (asm?.wallInsulationKind as InsulationKind | undefined) ?? 'fiberglass-batt-r21'
  const atticInsulKind: InsulationKind = (asm?.atticInsulationKind as InsulationKind | undefined) ?? 'blown-cellulose-r49'
  const includeInsulation = asm ? asm.includeInsulation !== false : false
  const vaporBarrier: VaporBarrierKind = (asm?.vaporBarrier as VaporBarrierKind | undefined) ?? 'kraft-faced'
  const extWallSqft = anatomy.totalExteriorWallNetSqft
  // Avoid double-counting stacked stories inside a single multi-story building while summing independent buildings
  const levelsByBuilding = new Map<string, Set<string>>()
  for (const lvlId of anatomy.levelIds) {
    const bId = resolveBuildingIdForLevel(nodes, lvlId)
    let set = levelsByBuilding.get(bId)
    if (!set) {
      set = new Set<string>()
      levelsByBuilding.set(bId, set)
    }
    set.add(lvlId)
  }
  const conditionedByBuildingAndLevel = new Map<string, Map<string, number>>()
  for (const r of anatomy.rooms) {
    if (r.isOutdoor || r.roomKind === 'garage') continue
    const bId = resolveBuildingIdForLevel(nodes, r.levelId)
    const lvlKey = r.levelId ?? '__default__'
    let byLvl = conditionedByBuildingAndLevel.get(bId)
    if (!byLvl) {
      byLvl = new Map<string, number>()
      conditionedByBuildingAndLevel.set(bId, byLvl)
    }
    byLvl.set(lvlKey, (byLvl.get(lvlKey) ?? 0) + r.floorAreaSqft)
    let lSet = levelsByBuilding.get(bId)
    if (!lSet) {
      lSet = new Set<string>()
      levelsByBuilding.set(bId, lSet)
    }
    lSet.add(lvlKey)
  }
  const roofFlatByBuilding = new Map<string, number>()
  for (const rp of anatomy.roofPlanes) {
    const bId = resolveBuildingIdForLevel(nodes, rp.levelId)
    roofFlatByBuilding.set(bId, (roofFlatByBuilding.get(bId) ?? 0) + rp.flatAreaSqft)
  }
  let summedAtticSqft = 0
  if (conditionedByBuildingAndLevel.size === 0) {
    summedAtticSqft = anatomy.totalConditionedFloorSqft
  } else {
    for (const [bId, byLvl] of conditionedByBuildingAndLevel.entries()) {
      const bTotalCond = [...byLvl.values()].reduce((s, v) => s + v, 0)
      const bMaxSingle = Math.max(0, ...byLvl.values())
      const bRoofFlat = roofFlatByBuilding.get(bId) ?? 0
      const bLevelCount = levelsByBuilding.get(bId)?.size ?? byLvl.size
      summedAtticSqft +=
        bLevelCount <= 1 ? bTotalCond : Math.min(bTotalCond, bRoofFlat > 0 ? bRoofFlat : bMaxSingle)
    }
  }
  const atticAreaSqft = round2(summedAtticSqft)
  const rimJoistSqft = round2(anatomy.totalExteriorPerimeterLf * 0.95) // ~11.5" tall rim band

  const includeAirSealing = asm ? asm.includeAirSealing !== false : false

  if (asm && includeInsulation) {
    if (extWallSqft > 0) {
      evaluatedJobs.push({
        nodeId: asm.id,
        nodeName: includeAirSealing ? 'Exterior Wall Cavity Insulation & Air Sealing' : 'Exterior Wall Cavity Insulation',
        job: calcInsulationJob({
          netAreaSqft: extWallSqft,
          insulationKind: wallInsulKind,
          thicknessIn: wallInsulKind === 'spray-foam-closed-cell' ? 3.25 : undefined,
          studSpacing,
          perimeterLf: includeAirSealing ? anatomy.totalExteriorPerimeterLf : 0,
          openingCount: includeAirSealing
            ? anatomy.walls.filter((w) => w.isExterior).reduce((s, w) => s + w.openingCount, 0)
            : 0,
          exteriorBoxCount: includeAirSealing ? anatomy.crossTrade.exteriorElectricalBoxCount : 0,
          vaporBarrier,
          laborRateUsd,
          override: includeAirSealing
            ? undefined
            : {
                rulePatches: [
                  { ruleId: 'caulk', disabled: true },
                  { ruleId: 'foam-cans', disabled: true },
                  { ruleId: 'box-gaskets', disabled: true },
                ],
              },
          customRecipes,
        }),
      })
    }
    if (atticAreaSqft > 0) {
      const totalRoofEaveLf = anatomy.roofPlanes.reduce((s, rp) => s + rp.eaveLf, 0)
      const atticEaveLf =
        totalRoofEaveLf > 0
          ? totalRoofEaveLf
          : (anatomy.totalExteriorPerimeterLf / Math.max(1, anatomy.levelIds.length)) * 0.5
      const eaveBays = Math.max(8, Math.ceil(atticEaveLf / (studSpacing === '24oc' ? 2 : 1.333)))
      evaluatedJobs.push({
        nodeId: asm.id,
        nodeName: 'Attic Blown-In Insulation & Rafter Baffles',
        job: calcInsulationJob({
          netAreaSqft: atticAreaSqft,
          insulationKind: atticInsulKind,
          studSpacing,
          eaveBayCount: eaveBays,
          laborRateUsd,
          customRecipes,
        }),
      })
    }
    if (rimJoistSqft > 0) {
      evaluatedJobs.push({
        nodeId: asm.id,
        nodeName: 'Rim Joist Closed-Cell Spray Foam',
        job: calcInsulationJob({
          netAreaSqft: rimJoistSqft,
          insulationKind: 'spray-foam-closed-cell',
          thicknessIn: 2,
          laborRateUsd,
          customRecipes,
        }),
      })
    }
  }

  // 6. Room Finish Schedule summary
  const roomSchedule: RoomFinishScheduleRow[] = anatomy.rooms
    .filter((r) => !r.isOutdoor)
    .map((r) => {
      const rNameLower = r.name.toLowerCase()
      const levelKey = r.levelId ? `${r.levelId}::${rNameLower}` : null
      const flNode =
        floorByRoomId.get(r.id) ??
        (levelKey ? floorByLevelAndName.get(levelKey) : undefined) ??
        floorByRoomName.get(rNameLower) ??
        (!r.levelId ? floorByAnyRoomName.get(rNameLower) : undefined)
      const flCustomRec =
        flNode && typeof flNode.customRecipeId === 'string' && flNode.customRecipeId
          ? getSurfaceRecipe(flNode.customRecipeId, customRecipes)
          : undefined
      const floorSpec = flNode
        ? flCustomRec
          ? flCustomRec.label
          : flNode.jobDomain === 'tiling'
            ? `${String(flNode.tileMaterial ?? 'porcelain')} tile (${String(flNode.tileSize ?? '12x24')})`
            : `${String(flNode.flooringKind ?? 'solid-hardwood')} (${String(flNode.flooringPattern ?? 'straight')})`
        : 'Unassigned'
      const ceilNode =
        ceilByRoomId.get(r.id) ??
        (levelKey ? ceilByLevelAndName.get(levelKey) : undefined) ??
        ceilByRoomName.get(rNameLower) ??
        (!r.levelId ? ceilByAnyRoomName.get(rNameLower) : undefined)
      const ceilSpec = ceilNode
        ? ceilNode.ceilingSystem && ceilNode.ceilingSystem !== 'drywall-flat'
          ? String(ceilNode.ceilingSystem)
          : `${String(ceilNode.ceilingDrywallBoard ?? 'standard-1/2')} + ${String(ceilNode.ceilingPaintFinish ?? 'flat')} paint`
        : 'Standard'
      const roomWallsLevel = all.filter(
        (n) =>
          n.type === 'surfaces:wall-finish' &&
          n.side !== 'exterior' &&
          (!r.levelId || n.parentId === r.levelId) &&
          String(n.roomName ?? '').toLowerCase() === rNameLower,
      )
      const roomWalls =
        roomWallsLevel.length > 0
          ? roomWallsLevel
          : all.filter(
              (n) =>
                n.type === 'surfaces:wall-finish' &&
                n.side !== 'exterior' &&
                (!r.levelId || !n.parentId) &&
                String(n.roomName ?? '').toLowerCase() === rNameLower,
            )
      const drywallWall = roomWalls.find((n) => String(n.jobDomain ?? 'drywall') === 'drywall')
      const specialtyWall = drywallWall
        ? undefined
        : (roomWalls.find((n) => String(n.jobDomain ?? 'drywall') !== 'paint') ?? roomWalls[0])
      const drywallSpec = drywallWall
        ? `${String(drywallWall.drywallBoard ?? 'standard-1/2')} (L${String(drywallWall.drywallFinishLevel ?? 4)})`
        : specialtyWall
          ? (() => {
              const d = String(specialtyWall.jobDomain ?? 'drywall')
              if (d === 'wall-paneling') return `Paneling: ${String(specialtyWall.panelingKind ?? 'shiplap-mdf')}`
              if (d === 'plaster') return `Plaster: ${String(specialtyWall.plasterKind ?? 'venetian-lime-plaster')}`
              if (d === 'tiling') return `Wall Tile: ${String(specialtyWall.tileMaterial ?? 'ceramic')}`
              if (d === 'stone-veneer') return `Veneer: ${String(specialtyWall.stoneVeneerKind ?? 'manufactured-stone-veneer')}`
              if (d === 'trim') return `Trim: ${String(specialtyWall.trimPackage ?? 'craftsman-square')}`
              return 'Existing Substrate'
            })()
          : '1/2" standard (L4)'
      const paintWall = roomWalls.find((n) => {
        const d = String(n.jobDomain ?? 'drywall')
        return d === 'paint' || (d === 'drywall' && n.includePaint !== false)
      })
      const paintSpec = paintWall
        ? `${String(paintWall.paintType ?? 'interior-latex')} · ${String(paintWall.paintFinish ?? 'eggshell')}`
        : roomWalls.length > 0
          ? 'None'
          : 'interior-latex · eggshell'

      return {
        roomId: r.id,
        roomName: r.name,
        roomKind: r.roomKind,
        floorAreaSqft: r.floorAreaSqft,
        wallNetSqft: r.netWallAreaSqft,
        ceilingSqft: r.ceilingAreaSqft,
        drywallSpec,
        paintSpec,
        floorSpec,
        ceilingSpec: ceilSpec,
      }
    })

  const siteGradeSchedule: SiteGradeScheduleRow[] = []
  let totalSiteGradeSqft = 0
  for (const n of all) {
    if (n.type !== 'surfaces:site-grade' || !Array.isArray(n.polygon) || n.polygon.length < 3) continue
    const cleanGradePoly = sanitizePolygon2D(n.polygon)
    const surfaceKind = String(n.surfaceKind ?? 'native-hillside') as SiteGradeSpec['surfaceKind']
    const m = computeSiteGradeMetrics({
      polygon: cleanGradePoly,
      surfaceKind,
      slopeAxis: n.slopeAxis === 'x' ? 'x' : 'z',
      slopeProfile: Array.isArray(n.slopeProfile) ? (n.slopeProfile as SiteGradeSpec['slopeProfile']) : undefined,
      slopePct: typeof n.slopePct === 'number' ? n.slopePct : undefined,
      slopeDirectionDeg: typeof n.slopeDirectionDeg === 'number' ? n.slopeDirectionDeg : undefined,
      originElevationY: typeof n.originElevationY === 'number' ? n.originElevationY : 0,
      elevationPoints: Array.isArray(n.elevationPoints) ? (n.elevationPoints as SiteGradeSpec['elevationPoints']) : undefined,
      flatPads: Array.isArray(n.flatPads) ? (n.flatPads as SiteGradeSpec['flatPads']) : undefined,
      baseDatumY: typeof n.baseDatumY === 'number' ? n.baseDatumY : -1.0,
    })
    totalSiteGradeSqft += m.slopedAreaSqft
    siteGradeSchedule.push({
      nodeId: n.id,
      name: String(n.name ?? 'Sloped Site Grade'),
      surfaceKind: String(surfaceKind ?? 'native-hillside'),
      planAreaSqft: m.planAreaSqft,
      slopedAreaSqft: m.slopedAreaSqft,
      minElevationM: m.minElevationM,
      maxElevationM: m.maxElevationM,
      effectiveSlopePct: m.effectiveSlopePct,
      maxLocalSlopePct: m.maxLocalSlopePct,
      earthVolumeCuYd: m.earthVolumeCuYd,
      totalUsd: m.estimatedCostUsd,
    })
  }

  return {
    climateZone,
    roomSchedule,
    counterSchedule,
    roofSchedule,
    siteGradeSchedule,
    insulationSummary: {
      climateZone,
      enabled: includeInsulation,
      wallInsulationKind: wallInsulKind,
      wallRValue: INSULATION_R_VALUE[wallInsulKind],
      atticInsulationKind: atticInsulKind,
      atticRValue: INSULATION_R_VALUE[atticInsulKind],
      exteriorWallNetSqft: extWallSqft,
      atticAreaSqft,
      rimJoistSqft,
      vaporBarrier,
    },
    evaluatedJobs,
    summary: {
      totalExteriorWallSqft: anatomy.totalExteriorWallNetSqft,
      totalInteriorWallSqft: anatomy.totalInteriorWallNetSqft,
      totalFloorSqft: round2(totalFloorSqft > 0 ? totalFloorSqft : anatomy.totalConditionedFloorSqft),
      totalRoofPitchedSqft: round2(totalRoofPitchedSqft > 0 ? totalRoofPitchedSqft : anatomy.totalRoofPitchedSqft),
      totalCounterSlabSqft: round2(totalCounterSlabSqft),
      totalSiteGradeSqft: round2(totalSiteGradeSqft),
      totalJobCount: evaluatedJobs.length,
    },
  }
}

export function formatSurfacesScheduleCsv(schedule: SurfacesSchedule): string {
  const header = 'Room,Type,Floor SqFt,Wall Net SqFt,Ceiling SqFt,Drywall,Paint,Flooring/Tile,Ceiling'
  const rows = schedule.roomSchedule.map((r) =>
    [
      csvCell(r.roomName),
      csvCell(r.roomKind),
      r.floorAreaSqft,
      r.wallNetSqft,
      r.ceilingSqft,
      csvCell(r.drywallSpec),
      csvCell(r.paintSpec),
      csvCell(r.floorSpec),
      csvCell(r.ceilingSpec),
    ].join(','),
  )
  return [header, ...rows].join('\n')
}
