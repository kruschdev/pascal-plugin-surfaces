/**
 * Pure Agent Operations (`@kruschdev/pascal-plugin-surfaces/agent-operations`).
 * Runs identically in Pascal's MCP server, detached scene runtime, or live editor tab
 * in a single undo step (`DECISIONS.md` E-016 & E-018).
 */

import type { AnyNode } from '@pascal-app/core'
import type { AgentContext, AgentOperations, SceneNodes } from '@pascal-app/core/agent-operations'
import { refuse } from '@pascal-app/core/agent-tools'
import { type SurfaceAuditResult, auditSceneSurfaces } from './surfaces/audit'
import { type SurfacesAutoPopulateOptions, planSurfacesAutoPopulate } from './surfaces/autopopulate'
import { getMaterialSku } from './surfaces/catalog'
import { belongsToLevel, extractBuildingSurfaceAnatomy, resolveBuildingId } from './surfaces/geometry'
import { type SurfacesBomResult, buildSurfacesBom, formatSurfacesBomCsv } from './surfaces/pricing'
import type { MaterialRule, SurfaceJobRecipe } from './surfaces/recipes'
import { type SurfacesSchedule, buildSurfacesSchedule, formatSurfacesScheduleCsv } from './surfaces/schedule'
import { type SiteGradeMetrics, type SiteGradeSpec, computeSiteGradeMetrics } from './surfaces/site-grade'
import {
  type ClimateZone,
  type RoomKind,
  type SceneNodeLike,
  type SiteGradeSurfaceKind,
  type SurfaceDomain,
  type SurfaceSubstrate,
  type TileAreaKind,
  WET_TILE_AREAS,
  defaultDrywallBoardForRoom,
  defaultPaintFinishForRoom,
} from './surfaces/tables'

const RESERVED_RECIPE_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

function asRecord(nodes: SceneNodes): Readonly<Record<string, SceneNodeLike>> {
  return nodes as unknown as Readonly<Record<string, SceneNodeLike>>
}

function resolveLevelId(nodes: SceneNodes, requested: string | undefined, ctx: AgentContext): string | null {
  if (requested !== undefined) {
    const candidate = nodes[requested] as { type?: string } | undefined
    return candidate?.type === 'level' ? requested : null
  }
  if (ctx.activeLevelId) {
    const active = nodes[ctx.activeLevelId] as { type?: string } | undefined
    if (active?.type === 'level') return ctx.activeLevelId
  }
  for (const n of Object.values(nodes)) {
    if ((n as { type?: string }).type === 'level') return (n as { id: string }).id
  }
  return null
}

function deterministicId(prefix: string, nodes: SceneNodes): string {
  let idx = 1
  while (nodes[`${prefix}_${idx}`]) idx += 1
  return `${prefix}_${idx}`
}

function finiteNum(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

export type SurfacesOpChanges = {
  create?: Array<{ node: AnyNode; parentId: string }>
  update?: Array<{ id: string; patch: Record<string, unknown> }>
  delete?: string[]
}

export const surfacesAgentOperations = {
  surfaces_autopopulate: (
    nodes: SceneNodes,
    input: SurfacesAutoPopulateOptions,
    ctx: AgentContext,
  ): {
    result: {
      summary: string
      counts: ReturnType<typeof planSurfacesAutoPopulate>['counts']
      audit: SurfaceAuditResult
    }
    changes: SurfacesOpChanges
  } => {
    const levelId = input.levelId ? resolveLevelId(nodes, input.levelId, ctx) : null
    if (input.levelId && !levelId) {
      refuse('level_not_found', `Level "${input.levelId}" was not found in the scene.`)
    }
    const plan = planSurfacesAutoPopulate(asRecord(nodes), {
      ...input,
      ...(levelId ? { levelId } : {}),
    })
    if (plan.create.length === 0) {
      const hasAnyLevel = Object.values(nodes).some((n) => (n as { type?: string }).type === 'level')
      if (hasAnyLevel) {
        refuse(
          'nothing_to_populate',
          levelId
            ? `Level "${levelId}" has no unpopulated walls, rooms, or un-adopted roof surfaces to populate.`
            : 'Scene levels have no unpopulated walls, rooms, or roof surfaces to populate.',
        )
      }
      refuse('level_not_found', 'No building level found in scene to populate surfaces.')
    }

    // Preview post-op audit deterministically
    const preview: Record<string, SceneNodeLike> = { ...asRecord(nodes) }
    for (const delId of plan.deleteIds) delete preview[delId]
    for (const item of plan.create) {
      const n = item.node as SceneNodeLike
      preview[n.id] = n
    }
    const audit = auditSceneSurfaces(preview, { climateZone: input.climateZone as ClimateZone | undefined })

    return {
      result: {
        summary: plan.summary,
        counts: plan.counts,
        audit,
      },
      changes: {
        delete: plan.deleteIds,
        create: plan.create.map((c) => ({ node: c.node as unknown as AnyNode, parentId: c.parentId })),
      },
    }
  },

  surfaces_apply_wall_finish: (
    nodes: SceneNodes,
    input: Record<string, unknown>,
    ctx: AgentContext,
  ): {
    result: { nodeId: string; name: string; side: string; jobDomain: string; levelId: string }
    changes: SurfacesOpChanges
  } => {
    const rec = asRecord(nodes)
    const hostWallId = typeof input.hostWallId === 'string' && input.hostWallId ? input.hostWallId : undefined
    const needsAnatomy =
      Boolean(hostWallId) || input.drywallBoard === undefined || input.studSpacing === undefined
    const anatomy = needsAnatomy ? extractBuildingSurfaceAnatomy(rec) : undefined
    const hostWall = hostWallId ? anatomy?.walls.find((w) => w.id === hostWallId) : undefined
    if (hostWallId && !hostWall) {
      refuse('wall_not_found', `Host wall "${hostWallId}" was not found in the scene.`)
    }
    const levelId = resolveLevelId(
      nodes,
      input.levelId !== undefined ? (input.levelId as string) : (hostWall?.levelId || undefined),
      ctx,
    )
    if (!levelId) refuse('level_not_found', 'No level found in scene to host wall finish.')
    const hasMultipleBuildings =
      needsAnatomy && Object.values(rec).filter((n) => n.type === 'building').length > 1
    const studSpacingIn: 16 | 24 = hasMultipleBuildings
      ? extractBuildingSurfaceAnatomy(rec, levelId).crossTrade.studSpacingIn
      : (anatomy?.crossTrade.studSpacingIn ?? 16)
    const id = deterministicId('srfwl', nodes)
    const side = String(input.side ?? 'interior')
    const jobDomain = String(input.jobDomain ?? 'drywall')
    const isExteriorSurface =
      side === 'exterior' ||
      (side === 'both' && (jobDomain === 'siding' || jobDomain === 'stone-veneer' || jobDomain === 'sheathing'))
    const roomName = String(input.roomName ?? 'Living Room')
    const resolvedRoomKind = String(input.roomKind ?? 'living').trim().toLowerCase()
    const name = String(input.name ?? `${roomName} Wall (${jobDomain})`)
    const openings = Array.isArray(input.openings)
      ? input.openings
      : (hostWall?.openings ?? []).map((o) => ({
          startU: o.startU,
          endU: o.endU,
          sillYM: o.sillYM,
          headYM: o.headYM,
        }))

    const sheathingKind = String(input.sheathingKind ?? 'osb-7/16')
    const defaultWrb =
      jobDomain === 'stone-veneer'
        ? 'grade-d-2layer'
        : sheathingKind.startsWith('zip-system')
          ? 'zip-integrated-tape'
          : 'tyvek-housewrap'
    const includePaint = typeof input.includePaint === 'boolean' ? input.includePaint : true
    const resolvedBoard =
      (typeof input.drywallBoard === 'string' && input.drywallBoard ? input.drywallBoard : undefined) ??
      defaultDrywallBoardForRoom(resolvedRoomKind as RoomKind, false, studSpacingIn)
    const resolvedPaintFinish =
      (typeof input.paintFinish === 'string' && input.paintFinish ? input.paintFinish : undefined) ??
      defaultPaintFinishForRoom(resolvedRoomKind as RoomKind, false)
    const resolvedColorHex =
      typeof input.colorHex === 'string' && input.colorHex
        ? input.colorHex
        : jobDomain === 'paint' || (jobDomain === 'drywall' && includePaint)
          ? '#f1efe8'
          : undefined

    const node = {
      object: 'node',
      id,
      type: 'surfaces:wall-finish',
      name,
      parentId: levelId,
      visible: true,
      metadata: {},
      hostWallId,
      start: input.start ?? hostWall?.start ?? [0, 0],
      end: input.end ?? hostWall?.end ?? [4, 0],
      heightM: finiteNum(input.heightM, hostWall?.heightM ?? 2.7432),
      wallThicknessM: finiteNum(input.wallThicknessM, hostWall?.thicknessM ?? 0.15),
      openings,
      side,
      exteriorNormalSign: hostWall?.exteriorNormalSign ?? (isExteriorSurface ? 1 : 0),
      jobDomain,
      roomName,
      roomKind: resolvedRoomKind,
      drywallBoard: resolvedBoard,
      drywallSheetSize: input.drywallSheetSize ?? '4x8',
      drywallFinishLevel: input.drywallFinishLevel ?? 4,
      drywallTexture: input.drywallTexture ?? 'smooth',
      drywallLayers:
        typeof input.drywallLayers === 'number' && Number.isFinite(input.drywallLayers)
          ? Math.max(1, Math.round(input.drywallLayers))
          : resolvedBoard === 'fire-rated-type-x-5/8'
            ? 2
            : 1,
      studSpacing: input.studSpacing ?? (studSpacingIn === 24 ? '24oc' : '16oc'),
      includePaint,
      paintType: input.paintType ?? (isExteriorSurface ? 'exterior-acrylic' : 'interior-latex'),
      paintFinish: resolvedPaintFinish,
      paintTier: input.paintTier ?? 'mid-tier',
      paintCoats: input.paintCoats ?? 2,
      includePrimer: input.includePrimer ?? true,
      ...(resolvedColorHex !== undefined ? { colorHex: resolvedColorHex } : {}),
      includeSheathing:
        typeof input.includeSheathing === 'boolean'
          ? input.includeSheathing
          : input.sidingKind === 'architectural-concrete' || input.isRetainingWall === true
            ? false
            : jobDomain === 'siding' || jobDomain === 'stone-veneer' || jobDomain === 'sheathing',
      sheathingKind,
      wrbKind:
        input.wrbKind ??
        (input.sidingKind === 'architectural-concrete' || input.isRetainingWall === true ? 'none' : defaultWrb),
      sidingKind: input.sidingKind ?? 'fiber-cement-lap',
      stoneVeneerKind: input.stoneVeneerKind,
      insulationKind: input.insulationKind,
      includeWeepScreed: typeof input.includeWeepScreed === 'boolean' ? input.includeWeepScreed : true,
      gradeClearanceIn:
        typeof input.gradeClearanceIn === 'number' && Number.isFinite(input.gradeClearanceIn)
          ? Math.max(0, input.gradeClearanceIn)
          : input.sidingKind === 'architectural-concrete' || input.isRetainingWall === true
            ? 0
            : jobDomain === 'stone-veneer'
              ? 4
              : 6,
      ...(Array.isArray(input.gradeProfile) ? { gradeProfile: input.gradeProfile } : {}),
      ...(typeof input.isRetainingWall === 'boolean' ? { isRetainingWall: input.isRetainingWall } : {}),
      ...(input.tileMaterial ? { tileMaterial: input.tileMaterial } : {}),
      ...(input.tileSize ? { tileSize: input.tileSize } : {}),
      ...(input.tileAreaKind ? { tileAreaKind: input.tileAreaKind } : {}),
      ...(input.tilePattern ? { tilePattern: input.tilePattern } : {}),
      ...(input.groutKind ? { groutKind: input.groutKind } : {}),
      ...(typeof input.includeBackerBoard === 'boolean'
        ? { includeBackerBoard: input.includeBackerBoard }
        : jobDomain === 'tiling'
          ? {
              includeBackerBoard:
                WET_TILE_AREAS.has(String(input.tileAreaKind ?? 'accent-wall') as TileAreaKind) &&
                String(input.tileAreaKind ?? 'accent-wall') !== 'pool-waterline',
            }
          : {}),
      ...(typeof input.includeWaterproofing === 'boolean'
        ? { includeWaterproofing: input.includeWaterproofing }
        : jobDomain === 'tiling'
          ? { includeWaterproofing: WET_TILE_AREAS.has(String(input.tileAreaKind ?? 'accent-wall') as TileAreaKind) }
          : {}),
      ...(input.panelingKind ? { panelingKind: input.panelingKind } : {}),
      ...(input.plasterKind ? { plasterKind: input.plasterKind } : {}),
      ...(input.trimPackage ? { trimPackage: input.trimPackage } : {}),
      ...(typeof input.customRecipeId === 'string' && input.customRecipeId ? { customRecipeId: input.customRecipeId } : {}),
      ...(input.recipeOverride && typeof input.recipeOverride === 'object' ? { recipeOverride: input.recipeOverride } : {}),
    } as unknown as AnyNode

    return {
      result: { nodeId: id, name, side, jobDomain, levelId },
      changes: { create: [{ node, parentId: levelId }] },
    }
  },

  surfaces_apply_floor_finish: (
    nodes: SceneNodes,
    input: Record<string, unknown>,
    ctx: AgentContext,
  ): {
    result: { nodeId: string; name: string; jobDomain: string; levelId: string }
    changes: SurfacesOpChanges
  } => {
    const levelId = resolveLevelId(nodes, input.levelId as string | undefined, ctx)
    if (!levelId) refuse('level_not_found', 'No level found in scene to host floor finish.')
    const id = deterministicId('srffl', nodes)
    const roomName = String(input.roomName ?? 'Living Room')
    const roomKind = String(input.roomKind ?? 'living').trim().toLowerCase()
    const jobDomain = String(input.jobDomain ?? 'flooring')
    const flooringKind = String(input.flooringKind ?? 'solid-hardwood')
    const tileAreaKind = String(input.tileAreaKind ?? 'floor')
    const defaultInstallMethod =
      flooringKind === 'lvp-click-lock' || flooringKind === 'laminate' || flooringKind === 'cork'
        ? 'click-lock'
        : flooringKind === 'engineered-hardwood'
          ? 'glue-down'
          : flooringKind === 'carpet'
            ? 'stretch'
            : flooringKind === 'natural-stone-floor'
              ? 'thinset'
              : flooringKind === 'epoxy-garage-floor' || flooringKind === 'polished-concrete'
                ? 'coat'
                : 'nail-down'
    const isNonFloorTileArea =
      jobDomain === 'tiling' && tileAreaKind !== 'floor' && tileAreaKind !== 'shower-floor'
    const resolvedSubstrateConcrete =
      typeof input.substrateConcrete === 'boolean'
        ? input.substrateConcrete
        : roomKind === 'garage' && input.substrateWood !== true
    const defaultSubstrateWood =
      !resolvedSubstrateConcrete && jobDomain !== 'decking' && tileAreaKind !== 'pool-waterline' && roomKind !== 'garage'
    const name = String(input.name ?? `${roomName} (${jobDomain})`)

    const node = {
      object: 'node',
      id,
      type: 'surfaces:floor-finish',
      name,
      parentId: levelId,
      visible: true,
      metadata: {},
      ...(typeof input.roomId === 'string' && input.roomId ? { roomId: input.roomId } : {}),
      roomName,
      roomKind,
      polygon: input.polygon ?? [[0, 0], [4, 0], [4, 4], [0, 4]],
      elevationY: finiteNum(input.elevationY, 0.015),
      ceilingHeightM: finiteNum(input.ceilingHeightM, 2.7432),
      ...(typeof input.explicitAreaSqft === 'number' && Number.isFinite(input.explicitAreaSqft) && input.explicitAreaSqft >= 0
        ? { explicitAreaSqft: input.explicitAreaSqft }
        : {}),
      ...(typeof input.colorHex === 'string' && input.colorHex ? { colorHex: input.colorHex } : {}),
      jobDomain,
      flooringKind,
      installMethod: input.installMethod ?? defaultInstallMethod,
      flooringPattern: input.flooringPattern ?? 'straight',
      needsLeveling: Boolean(input.needsLeveling),
      substrateWood: typeof input.substrateWood === 'boolean' ? input.substrateWood : defaultSubstrateWood,
      substrateConcrete: resolvedSubstrateConcrete,
      includeVaporBarrier: typeof input.includeVaporBarrier === 'boolean' ? input.includeVaporBarrier : true,
      tileMaterial: input.tileMaterial ?? 'porcelain',
      tileSize: input.tileSize ?? '12x24',
      tileAreaKind,
      tilePattern: input.tilePattern ?? 'brick-offset',
      groutKind: input.groutKind ?? 'sanded',
      includeBackerBoard:
        typeof input.includeBackerBoard === 'boolean'
          ? input.includeBackerBoard
          : tileAreaKind !== 'pool-waterline',
      includeWaterproofing:
        typeof input.includeWaterproofing === 'boolean'
          ? input.includeWaterproofing
          : jobDomain === 'tiling' && WET_TILE_AREAS.has(tileAreaKind as TileAreaKind),
      deckingKind: input.deckingKind ?? 'composite-trex',
      includeCeilingDrywall:
        typeof input.includeCeilingDrywall === 'boolean'
          ? input.includeCeilingDrywall
          : jobDomain !== 'decking' && !isNonFloorTileArea,
      ceilingSystem:
        input.ceilingSystem ?? (jobDomain === 'ceiling' && roomKind !== 'garage' ? 'act-drop-2x2' : 'drywall-flat'),
      ceilingDrywallBoard:
        input.ceilingDrywallBoard ?? (roomKind === 'garage' ? 'fire-rated-type-x-5/8' : 'standard-1/2'),
      ceilingPaintFinish: input.ceilingPaintFinish ?? 'flat',
      includeTrimPackage: Boolean(input.includeTrimPackage),
      trimPackage: input.trimPackage ?? 'craftsman-square',
      ...(typeof input.customRecipeId === 'string' && input.customRecipeId ? { customRecipeId: input.customRecipeId } : {}),
      ...(input.recipeOverride && typeof input.recipeOverride === 'object' ? { recipeOverride: input.recipeOverride } : {}),
    } as unknown as AnyNode

    return {
      result: { nodeId: id, name, jobDomain, levelId },
      changes: { create: [{ node, parentId: levelId }] },
    }
  },

  surfaces_apply_roof_finish: (
    nodes: SceneNodes,
    input: Record<string, unknown>,
    ctx: AgentContext,
  ): {
    result: { nodeId: string; name: string; roofingKind: string; levelId: string }
    changes: SurfacesOpChanges
  } => {
    const hostRoofId = typeof input.hostRoofId === 'string' && input.hostRoofId ? input.hostRoofId : undefined
    const rec = asRecord(nodes)
    const hostRoof = hostRoofId
      ? (() => {
          const planes = extractBuildingSurfaceAnatomy(rec).roofPlanes
          return (
            planes.find((r) => r.id === hostRoofId) ??
            planes.find((r) => rec[r.id]?.parentId === hostRoofId)
          )
        })()
      : undefined
    if (hostRoofId && !hostRoof) {
      refuse('roof_not_found', `Host roof "${hostRoofId}" was not found in the scene.`)
    }
    const requestedLevelId = resolveLevelId(
      nodes,
      input.levelId !== undefined ? (input.levelId as string) : (hostRoof?.levelId || undefined),
      ctx,
    )
    if (!requestedLevelId) refuse('level_not_found', 'No level found in scene to host roof finish.')
    const hostRoofLevelId =
      hostRoof?.levelId && rec[hostRoof.levelId]?.type === 'level' ? hostRoof.levelId : undefined
    const levelId = hostRoofLevelId ?? requestedLevelId
    const id = deterministicId('srfrf', nodes)
    const roofingKind = String(input.roofingKind ?? 'asphalt-architectural')
    const name = String(input.name ?? `Roof Finish (${roofingKind})`)
    const isFlatMembrane = roofingKind === 'tpo-flat-membrane' || roofingKind === 'epdm-flat-membrane'
    const resolvedRoofType = String(
      input.roofType ?? hostRoof?.roofType ?? (isFlatMembrane ? 'flat' : 'gable'),
    )

    const node = {
      object: 'node',
      id,
      type: 'surfaces:roof-finish',
      name,
      parentId: levelId,
      visible: true,
      metadata: {},
      hostRoofId,
      position: input.position ?? (hostRoof ? [hostRoof.cx, hostRoof.eaveY, hostRoof.cz] : [0, 2.8, 0]),
      rotation: finiteNum(input.rotation, hostRoof?.yaw ?? 0),
      roofType: resolvedRoofType,
      widthM: finiteNum(input.widthM, hostRoof?.widthM ?? 10),
      depthM: finiteNum(input.depthM, hostRoof?.depthM ?? 8),
      pitchDeg:
        typeof input.pitchDeg === 'number' && Number.isFinite(input.pitchDeg)
          ? input.pitchDeg
          : resolvedRoofType === 'flat'
            ? 0
            : (hostRoof?.pitchDeg ?? 26.57),
      roofingKind,
      underlaymentKind: input.underlaymentKind ?? 'synthetic',
      nailPattern: input.nailPattern ?? 'standard-4',
      includeRoofSheathing: input.includeRoofSheathing ?? true,
      roofSheathingKind: input.roofSheathingKind ?? 'osb-5/8',
      includeIceShield: input.includeIceShield ?? true,
      includeDripEdge: typeof input.includeDripEdge === 'boolean' ? input.includeDripEdge : true,
      includeRidgeVent:
        typeof input.includeRidgeVent === 'boolean'
          ? input.includeRidgeVent
          : resolvedRoofType !== 'flat' && resolvedRoofType !== 'shed' && resolvedRoofType !== 'conical',
      hasSoffitIntake:
        typeof input.hasSoffitIntake === 'boolean'
          ? input.hasSoffitIntake
          : typeof input.includeSoffitFascia === 'boolean'
            ? input.includeSoffitFascia
            : resolvedRoofType !== 'flat',
      includeSoffitFascia:
        typeof input.includeSoffitFascia === 'boolean'
          ? input.includeSoffitFascia
          : resolvedRoofType !== 'flat',
      soffitFasciaKind: input.soffitFasciaKind ?? 'vinyl-vented-soffit',
      pipeBoots:
        typeof input.pipeBoots === 'number' && Number.isFinite(input.pipeBoots)
          ? Math.max(0, Math.round(input.pipeBoots))
          : 2,
      ...(typeof input.colorHex === 'string' && input.colorHex ? { colorHex: input.colorHex } : {}),
      ...(typeof input.customRecipeId === 'string' && input.customRecipeId ? { customRecipeId: input.customRecipeId } : {}),
      ...(input.recipeOverride && typeof input.recipeOverride === 'object' ? { recipeOverride: input.recipeOverride } : {}),
    } as unknown as AnyNode

    return {
      result: { nodeId: id, name, roofingKind, levelId },
      changes: { create: [{ node, parentId: levelId }] },
    }
  },

  surfaces_place_counter_slab: (
    nodes: SceneNodes,
    input: Record<string, unknown>,
    ctx: AgentContext,
  ): {
    result: { nodeId: string; name: string; slabKind: string; levelId: string }
    changes: SurfacesOpChanges
  } => {
    const levelId = resolveLevelId(nodes, input.levelId as string | undefined, ctx)
    if (!levelId) refuse('level_not_found', 'No level found in scene to host stone slab countertop.')
    const id = deterministicId('srfsl', nodes)
    const slabKind = String(input.slabKind ?? 'granite-polished')
    const roomName = String(input.roomName ?? 'Kitchen')
    const app = String(input.application ?? 'kitchen-counter')
    const name = String(input.name ?? `${roomName} ${slabKind}`)
    const defaultCutoutCount =
      app === 'kitchen-counter' || app === 'vanity' || app === 'bath-vanity' || app === 'laundry-folding' ? 1 : 0
    const defaultIncludeBacksplash =
      app === 'kitchen-counter' || app === 'vanity' || app === 'bath-vanity' || app === 'bar-top'

    const node = {
      object: 'node',
      id,
      type: 'surfaces:counter-slab',
      name,
      parentId: levelId,
      visible: true,
      metadata: {},
      position: input.position ?? [0, 0.914, 0],
      rotation: finiteNum(input.rotation, 0),
      roomName,
      application: app,
      slabKind,
      thicknessCm: input.thicknessCm === 2 ? 2 : 3,
      lengthM: finiteNum(input.lengthM, 2.44),
      depthM: finiteNum(input.depthM, 0.65),
      edgeProfile: input.edgeProfile ?? 'eased',
      cutoutCount:
        typeof input.cutoutCount === 'number' && Number.isFinite(input.cutoutCount)
          ? Math.max(0, Math.round(input.cutoutCount))
          : defaultCutoutCount,
      overhangIn:
        typeof input.overhangIn === 'number' && Number.isFinite(input.overhangIn)
          ? Math.max(0, input.overhangIn)
          : 1.5,
      hasSupportBrackets: input.hasSupportBrackets ?? true,
      sealed: input.sealed ?? true,
      includeBacksplash:
        typeof input.includeBacksplash === 'boolean' ? input.includeBacksplash : defaultIncludeBacksplash,
      ...(typeof input.colorHex === 'string' && input.colorHex ? { colorHex: input.colorHex } : {}),
      ...(typeof input.customRecipeId === 'string' && input.customRecipeId ? { customRecipeId: input.customRecipeId } : {}),
      ...(input.recipeOverride && typeof input.recipeOverride === 'object' ? { recipeOverride: input.recipeOverride } : {}),
    } as unknown as AnyNode

    return {
      result: { nodeId: id, name, slabKind, levelId },
      changes: { create: [{ node, parentId: levelId }] },
    }
  },

  surfaces_define_recipe: (
    nodes: SceneNodes,
    input: {
      levelId?: string
      recipeId: string
      domain: SurfaceDomain
      substrate?: SurfaceSubstrate
      label: string
      description?: string
      defaultWastePct?: number
      rules: readonly MaterialRule[]
    },
    ctx: AgentContext,
  ): {
    result: { recipeId: string; assemblyId: string; ruleCount: number }
    changes: SurfacesOpChanges
  } => {
    const trimmedRecipeId = typeof input.recipeId === 'string' ? input.recipeId.trim() : ''
    if (!trimmedRecipeId || RESERVED_RECIPE_KEYS.has(trimmedRecipeId)) {
      refuse('invalid_recipe_id', `Recipe ID "${String(input.recipeId)}" is invalid or reserved.`)
    }

    const rec = asRecord(nodes)
    let targetLvl: string | null = null
    if (input.levelId !== undefined) {
      targetLvl = resolveLevelId(nodes, input.levelId, ctx)
      if (!targetLvl) {
        refuse('level_not_found', `Level "${input.levelId}" was not found in the scene.`)
      }
    }

    const seenRuleIds = new Set<string>()
    const normalizedRules: MaterialRule[] = []
    for (const rule of input.rules) {
      const trimmedRuleId = typeof rule.id === 'string' ? rule.id.trim() : ''
      if (!trimmedRuleId || RESERVED_RECIPE_KEYS.has(trimmedRuleId)) {
        refuse('invalid_recipe_id', `Rule ID "${String(rule.id)}" is invalid or reserved.`)
      }
      if (seenRuleIds.has(trimmedRuleId)) {
        refuse('duplicate_rule_id', `Duplicate material rule ID "${trimmedRuleId}" in recipe "${trimmedRecipeId}".`)
      }
      if (!getMaterialSku(rule.skuId)) {
        refuse('invalid_sku', `Unknown material SKU "${rule.skuId}" in rule "${trimmedRuleId}".`)
      }
      let normalizedParentId: string | undefined
      if (rule.driver === 'parent-rule-qty') {
        const parentId = typeof rule.parentRuleId === 'string' ? rule.parentRuleId.trim() : ''
        if (!parentId || !seenRuleIds.has(parentId)) {
          refuse(
            'invalid_parent_rule',
            `Rule "${trimmedRuleId}" uses driver "parent-rule-qty" but parentRuleId "${String(rule.parentRuleId ?? '')}" does not reference an earlier rule.`,
          )
        }
        normalizedParentId = parentId
      }
      seenRuleIds.add(trimmedRuleId)
      normalizedRules.push({
        ...rule,
        id: trimmedRuleId,
        ...(normalizedParentId !== undefined ? { parentRuleId: normalizedParentId } : {}),
      })
    }

    const recipe: SurfaceJobRecipe = {
      id: trimmedRecipeId,
      domain: input.domain,
      substrate: input.substrate ?? 'wall-interior',
      label: input.label,
      description: input.description ?? 'Custom surface job recipe',
      defaultWastePct: finiteNum(input.defaultWastePct, 10),
      layers: [],
      rules: normalizedRules,
    }

    const allAssemblies = Object.values(rec).filter((n) => n.type === 'surfaces:assembly')
    let existingAsm: SceneNodeLike | undefined
    if (targetLvl) {
      const targetBldgId = resolveBuildingId(rec, targetLvl)
      existingAsm =
        allAssemblies.find((a) => belongsToLevel(rec, a, targetLvl)) ??
        (targetBldgId
          ? allAssemblies.find((a) => resolveBuildingId(rec, a.id) === targetBldgId)
          : allAssemblies.find((a) => resolveBuildingId(rec, a.id) === null))
    } else {
      const activeBldgId = ctx.activeLevelId ? resolveBuildingId(rec, ctx.activeLevelId) : null
      existingAsm =
        (activeBldgId ? allAssemblies.find((a) => resolveBuildingId(rec, a.id) === activeBldgId) : undefined) ??
        allAssemblies[0]
    }

    const buildSafeCustomRecipes = (
      prev: Record<string, SurfaceJobRecipe> | undefined,
    ): Record<string, SurfaceJobRecipe> => {
      const staged: Record<string, SurfaceJobRecipe> = Object.create(null) as Record<string, SurfaceJobRecipe>
      if (prev && typeof prev === 'object' && !Array.isArray(prev)) {
        for (const [k, v] of Object.entries(prev)) {
          if (!RESERVED_RECIPE_KEYS.has(k)) {
            staged[k] = v
          }
        }
      }
      staged[recipe.id] = recipe
      const out: Record<string, SurfaceJobRecipe> = {}
      for (const [k, v] of Object.entries(staged)) {
        Object.defineProperty(out, k, {
          value: v,
          enumerable: true,
          writable: true,
          configurable: true,
        })
      }
      return out
    }

    if (existingAsm) {
      const prev = existingAsm.customRecipes as Record<string, SurfaceJobRecipe> | undefined
      return {
        result: { recipeId: recipe.id, assemblyId: existingAsm.id, ruleCount: recipe.rules.length },
        changes: {
          update: [{ id: existingAsm.id, patch: { customRecipes: buildSafeCustomRecipes(prev) } }],
        },
      }
    }

    const levelId = targetLvl ?? resolveLevelId(nodes, undefined, ctx)
    if (!levelId) refuse('level_not_found', 'No level found in scene to host surfaces assembly.')
    const asmId = deterministicId('srfasm', nodes)
    const node = {
      object: 'node',
      id: asmId,
      type: 'surfaces:assembly',
      name: 'Building Surface & Insulation Package',
      parentId: levelId,
      visible: true,
      metadata: {},
      position: [0, 0, 0],
      rotation: 0,
      climateZone: '4A',
      drywallFinishLevel: 4,
      paintTier: 'mid-tier',
      exteriorSheathing: 'osb-7/16',
      exteriorSiding: 'fiber-cement-lap',
      roofMaterial: 'asphalt-architectural',
      wallInsulationKind: 'fiberglass-batt-r21',
      atticInsulationKind: 'blown-cellulose-r49',
      includeInsulation: true,
      includeAirSealing: true,
      vaporBarrier: 'kraft-faced',
      customRecipes: buildSafeCustomRecipes(undefined),
    } as unknown as AnyNode

    return {
      result: { recipeId: recipe.id, assemblyId: asmId, ruleCount: recipe.rules.length },
      changes: { create: [{ node, parentId: levelId }] },
    }
  },

  surfaces_generate_schedule: (
    nodes: SceneNodes,
    input: {
      climateZone?: ClimateZone
      laborRateUsd?: number
      materialMarkupPct?: number
      salesTaxPct?: number
    },
    _ctx: AgentContext,
  ): {
    result: {
      schedule: SurfacesSchedule
      bom: SurfacesBomResult
      scheduleCsv: string
      bomCsv: string
    }
  } => {
    const rec = asRecord(nodes)
    const schedule = buildSurfacesSchedule(rec, {
      climateZone: input.climateZone,
      laborRateUsd: input.laborRateUsd,
    })
    const bom = buildSurfacesBom(rec, {
      climateZone: input.climateZone,
      laborRateUsd: input.laborRateUsd,
      materialMarkupPct: input.materialMarkupPct,
      salesTaxPct: input.salesTaxPct,
      schedule,
    })
    return {
      result: {
        schedule,
        bom,
        scheduleCsv: formatSurfacesScheduleCsv(schedule),
        bomCsv: formatSurfacesBomCsv(bom),
      },
    }
  },

  surfaces_place_site_grade: (
    nodes: SceneNodes,
    input: {
      levelId?: string
      name?: string
      polygon: Array<[number, number]>
      surfaceKind?: SiteGradeSurfaceKind
      colorHex?: string
      slopeAxis?: 'z' | 'x'
      slopeProfile?: Array<{ axisCoord: number; elevationY: number }>
      slopePct?: number
      slopeDirectionDeg?: number
      originElevationY?: number
      elevationPoints?: Array<{ x: number; z: number; elevationY: number }>
      flatPads?: Array<{ minX: number; maxX: number; minZ: number; maxZ: number; elevationY: number; blendM?: number }>
      baseDatumY?: number
      gridResolutionM?: number
      includeSkirt?: boolean
      showContours?: boolean
      contourIntervalM?: number
      drainageAwayFromFoundation?: boolean
      hasApprovedSwale?: boolean
      hasRetainingWall?: boolean
    },
    ctx: AgentContext,
  ): {
    result: { nodeId: string; name: string; surfaceKind: SiteGradeSurfaceKind; parentId: string; metrics: SiteGradeMetrics }
    changes: SurfacesOpChanges
  } => {
    if (!Array.isArray(input.polygon) || input.polygon.length < 3) {
      refuse('invalid_polygon', 'surfaces_place_site_grade requires a polygon with at least 3 [x, z] points.')
    }
    if (input.levelId !== undefined) {
      const target = nodes[input.levelId] as { type?: string } | undefined
      if (!target || (target.type !== 'level' && target.type !== 'site')) {
        refuse('level_not_found', `Level or site "${input.levelId}" was not found in the scene.`)
      }
    }
    const siteNode = Object.values(nodes).find((n) => (n as { type?: string }).type === 'site') as { id: string } | undefined
    const parentId =
      input.levelId ??
      siteNode?.id ??
      resolveLevelId(nodes, undefined, ctx)
    if (!parentId) refuse('level_not_found', 'No site or level found in scene to host site grade.')

    const id = deterministicId('srfgrd', nodes)
    const surfaceKind: SiteGradeSurfaceKind = input.surfaceKind ?? 'native-hillside'
    const name = input.name ?? `Sloped Site Grade (${surfaceKind})`
    const spec: SiteGradeSpec = {
      polygon: input.polygon,
      surfaceKind,
      slopeAxis: input.slopeAxis ?? 'z',
      slopeProfile: input.slopeProfile,
      slopePct: input.slopePct ?? 5,
      slopeDirectionDeg: input.slopeDirectionDeg ?? -90,
      originElevationY: input.originElevationY ?? 0,
      elevationPoints: input.elevationPoints,
      flatPads: input.flatPads,
      baseDatumY: input.baseDatumY ?? -1.0,
    }
    const metrics = computeSiteGradeMetrics(spec)

    const node = {
      object: 'node',
      id,
      type: 'surfaces:site-grade',
      name,
      parentId,
      visible: true,
      metadata: {},
      polygon: input.polygon,
      surfaceKind,
      ...(input.colorHex ? { colorHex: input.colorHex } : {}),
      slopeAxis: spec.slopeAxis,
      ...(input.slopeProfile ? { slopeProfile: input.slopeProfile } : {}),
      slopePct: spec.slopePct,
      slopeDirectionDeg: spec.slopeDirectionDeg,
      originElevationY: spec.originElevationY,
      ...(input.elevationPoints ? { elevationPoints: input.elevationPoints } : {}),
      ...(input.flatPads ? { flatPads: input.flatPads } : {}),
      baseDatumY: spec.baseDatumY,
      gridResolutionM: input.gridResolutionM ?? 0.85,
      includeSkirt: input.includeSkirt ?? true,
      showContours: input.showContours ?? false,
      contourIntervalM: input.contourIntervalM ?? 0.6096,
      drainageAwayFromFoundation: input.drainageAwayFromFoundation ?? true,
      hasApprovedSwale: input.hasApprovedSwale ?? false,
      hasRetainingWall: input.hasRetainingWall ?? false,
    } as unknown as AnyNode

    return {
      result: { nodeId: id, name, surfaceKind, parentId, metrics },
      changes: { create: [{ node, parentId }] },
    }
  },

  surfaces_audit_code: (
    nodes: SceneNodes,
    input: { climateZone?: ClimateZone },
    _ctx: AgentContext,
  ): { result: SurfaceAuditResult } => {
    return {
      result: auditSceneSurfaces(asRecord(nodes), { climateZone: input.climateZone }),
    }
  },
} satisfies Record<string, unknown>

export const surfacesOperations: AgentOperations = surfacesAgentOperations as unknown as AgentOperations
export default surfacesOperations
