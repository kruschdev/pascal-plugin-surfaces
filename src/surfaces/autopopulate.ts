/**
 * One-Click Whole-Building Surface Package Auto-Populator (`src/surfaces/autopopulate.ts`).
 *
 * Scans rooms, interior/exterior walls, 7-type roof shells, and structural/plumbing interop
 * via `extractBuildingSurfaceAnatomy` to generate a complete, 0-error code-compliant set of
 * `surfaces:assembly`, `surfaces:wall-finish`, `surfaces:floor-finish`, `surfaces:roof-finish`,
 * and `surfaces:counter-slab` nodes in a single deterministic pass.
 *
 * Pure framework-free TypeScript: zero `three`, `react`, `@pascal-app/*`, `next`, or `node:*`.
 */

import { belongsToLevel } from '@kruschdev/pascal-mep-kernel/anatomy'
import {
  type BlueprintCounterSpec,
  type BlueprintRoomSurfacePlan,
  type RoomPlumbingFixtureEvidence,
  defaultGroutForTileMaterial,
  defaultInstallMethodForFlooring,
  detectRoomPlumbingFixtures,
  hasBlueprintSurfaceContext,
  isPowderOrHalfBathName,
  resolveBlueprintEnvelopePlan,
  resolveBlueprintRoofPlan,
  resolveBlueprintRoomPlan,
  resolveBlueprintWallPlan,
} from './blueprint-resolver'
import { extractBuildingSurfaceAnatomy, resolveBuildingId } from './geometry'
import {
  CLIMATE_ZONE_SPECS,
  type ClimateZone,
  type DrywallFinishLevel,
  FEET_TO_METERS,
  FIRE_RATED_ROOMS,
  HIGH_MOISTURE_ROOMS,
  type InsulationKind,
  type PaintQualityTier,
  type RoofingKind,
  type SceneNodeLike,
  type SheathingKind,
  type SidingKind,
  type StoneSlabKind,
  type StoneVeneerKind,
  WET_TILE_ROOMS,
  defaultDrywallBoardForRoom,
  defaultFlooringForRoom,
  defaultPaintFinishForRoom,
  round2,
} from './tables'

export type SurfacesAutoPopulateOptions = {
  readonly levelId?: string | null
  readonly climateZone?: ClimateZone
  readonly drywallFinishLevel?: DrywallFinishLevel
  readonly paintTier?: PaintQualityTier
  readonly exteriorSiding?: SidingKind
  readonly exteriorSheathing?: SheathingKind
  readonly roofMaterial?: RoofingKind
  readonly counterMaterial?: StoneSlabKind
  readonly includeStoneVeneerAccent?: boolean
  readonly stoneVeneerKind?: StoneVeneerKind
  readonly includeInsulation?: boolean
  readonly includeCountertops?: boolean
  readonly clearExisting?: boolean
}

export type PlannedSurfaceNode = {
  readonly parentId: string
  readonly node: Record<string, unknown>
}

export type SurfacesAutoPopulatePlan = {
  readonly deleteIds: string[]
  readonly create: PlannedSurfaceNode[]
  readonly summary: string
  readonly counts: {
    readonly assemblies: number
    readonly wallFinishes: number
    readonly floorFinishes: number
    readonly roofFinishes: number
    readonly counterSlabs: number
  }
}

function kitchenSlabDisplayLabel(slabKind: StoneSlabKind): string {
  if (slabKind.startsWith('marble-')) return 'Marble'
  if (slabKind.startsWith('granite-')) return 'Granite'
  if (slabKind === 'quartz-engineered') return 'Quartz'
  if (slabKind === 'quartzite-natural') return 'Quartzite'
  if (slabKind === 'soapstone') return 'Soapstone'
  if (slabKind === 'butcher-block') return 'Butcher Block'
  if (slabKind === 'concrete-architectural') return 'Concrete'
  return 'Sintered Porcelain'
}

function safeClimateZone(raw: unknown, fallback: ClimateZone = '4A'): ClimateZone {
  return typeof raw === 'string' && Object.hasOwn(CLIMATE_ZONE_SPECS, raw) ? (raw as ClimateZone) : fallback
}

function defaultWallInsulationForZone(climateZone: ClimateZone, studDepth: '2x4' | '2x6'): InsulationKind {
  const spec = CLIMATE_ZONE_SPECS[safeClimateZone(climateZone)]
  if (studDepth === '2x4') return spec.ieccWallR >= 15 ? 'rockwool-thermal-r15' : 'fiberglass-batt-r13'
  return spec.ieccWallR >= 20 ? 'fiberglass-batt-r21' : 'fiberglass-batt-r19'
}

function defaultAtticInsulationForZone(climateZone: ClimateZone): InsulationKind {
  const spec = CLIMATE_ZONE_SPECS[safeClimateZone(climateZone)]
  if (spec.ieccAtticR >= 60) return 'blown-cellulose-r60'
  if (spec.ieccAtticR >= 49) return 'blown-cellulose-r49'
  return 'blown-cellulose-r38'
}

export function planSurfacesAutoPopulate(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  options: SurfacesAutoPopulateOptions = {},
): SurfacesAutoPopulatePlan {
  const envelopePlan = resolveBlueprintEnvelopePlan(nodes)
  const hasBlueprintContext = hasBlueprintSurfaceContext(nodes)

  const climateZone: ClimateZone = safeClimateZone(options.climateZone ?? envelopePlan.climateZone, '4A')
  const finishLevel: DrywallFinishLevel = options.drywallFinishLevel ?? envelopePlan.drywallFinishLevel ?? 4
  const paintTier: PaintQualityTier = options.paintTier ?? envelopePlan.paintTier ?? 'mid-tier'
  const exteriorSiding: SidingKind = options.exteriorSiding ?? envelopePlan.exteriorSiding ?? 'fiber-cement-lap'
  const exteriorSheathing: SheathingKind = options.exteriorSheathing ?? 'osb-7/16'
  const roofMaterial: RoofingKind = options.roofMaterial ?? envelopePlan.roofMaterial ?? 'asphalt-architectural'
  const flatRoofMaterial: RoofingKind = envelopePlan.flatRoofMaterial ?? 'tpo-flat-membrane'
  const counterMaterial: StoneSlabKind = options.counterMaterial ?? envelopePlan.counterMaterial ?? 'granite-polished'
  // When a scene carries blueprint/finish-deck context without requesting stone veneer, do not slap arbitrary stone onto side walls.
  const includeStoneVeneerAccent =
    options.includeStoneVeneerAccent ?? envelopePlan.includeStoneVeneerAccent ?? !hasBlueprintContext
  const stoneVeneerKind: StoneVeneerKind =
    options.stoneVeneerKind ?? envelopePlan.stoneVeneerKind ?? 'manufactured-stone-veneer'
  const includeInsulation = options.includeInsulation ?? true
  const includeCountertops = options.includeCountertops ?? true
  const clearExisting = options.clearExisting ?? true

  const anatomy = extractBuildingSurfaceAnatomy(nodes, options.levelId ?? undefined)
  const targetLevels =
    options.levelId && nodes[options.levelId]
      ? [options.levelId]
      : anatomy.levelIds.length > 0
        ? [...anatomy.levelIds]
        : []

  const RESERVED_RECIPE_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
  const preservedCustomRecipes: Record<string, unknown> = {}
  const deleteIds: string[] = []
  if (clearExisting) {
    for (const n of Object.values(nodes)) {
      if (!n.type.startsWith('surfaces:') || n.type === 'surfaces:site-grade') continue
      if (options.levelId && !belongsToLevel(nodes, n, options.levelId)) continue
      deleteIds.push(n.id)
      if (n.type === 'surfaces:assembly' && n.customRecipes && typeof n.customRecipes === 'object' && !Array.isArray(n.customRecipes)) {
        for (const [k, v] of Object.entries(n.customRecipes as Record<string, unknown>)) {
          if (RESERVED_RECIPE_KEYS.has(k)) continue
          Object.defineProperty(preservedCustomRecipes, k, {
            value: v,
            enumerable: true,
            writable: true,
            configurable: true,
          })
        }
      }
    }
  }

  const create: PlannedSurfaceNode[] = []
  const usedIds = new Set<string>(Object.keys(nodes))
  for (const id of deleteIds) usedIds.delete(id)

  const nextId = (prefix: string): string => {
    let idx = 1
    while (usedIds.has(`${prefix}_${idx}`)) idx += 1
    const id = `${prefix}_${idx}`
    usedIds.add(id)
    return id
  }

  let assemblies = 0
  let wallFinishes = 0
  let floorFinishes = 0
  let roofFinishes = 0
  let counterSlabs = 0
  let blueprintReferencedRooms = 0
  let totalInteriorRooms = 0

  const studSpacing = anatomy.crossTrade.studSpacingIn === 24 ? '24oc' : '16oc'
  const wallInsul = defaultWallInsulationForZone(climateZone, anatomy.crossTrade.exteriorStudDepth)
  const atticInsul = defaultAtticInsulationForZone(climateZone)
  const zoneSpec = CLIMATE_ZONE_SPECS[climateZone]

  const firstLevelId = anatomy.levelIds[0] ?? targetLevels[0] ?? null
  const topLevelId = anatomy.levelIds[anatomy.levelIds.length - 1] ?? targetLevels[targetLevels.length - 1] ?? null
  const primaryRoofId =
    anatomy.roofPlanes.length > 0
      ? [...anatomy.roofPlanes].sort((a, b) => b.pitchedAreaSqft - a.pitchedAreaSqft)[0]?.id ?? null
      : null

  const deleteSet = new Set(deleteIds)
  const coveredBuildingKeys = new Set<string>()
  for (const n of Object.values(nodes)) {
    if (n.type === 'surfaces:assembly' && !deleteSet.has(n.id)) {
      coveredBuildingKeys.add(resolveBuildingId(nodes, n.id) ?? '__default_building__')
    }
  }

  const survivingWallFinishKeys = new Set<string>()
  const survivingFloorByRoomIdKeys = new Set<string>()
  const survivingFloorByParentNameKeys = new Set<string>()
  const survivingRoofHostIds = new Set<string>()
  const survivingCounterKeys = new Set<string>()

  if (!clearExisting) {
    for (const n of Object.values(nodes)) {
      if (deleteSet.has(n.id) || !n.type.startsWith('surfaces:')) continue
      if (n.type === 'surfaces:wall-finish') {
        if (typeof n.hostWallId === 'string' && n.hostWallId) {
          survivingWallFinishKeys.add(`${n.hostWallId}::${String(n.side ?? 'interior')}::${String(n.jobDomain ?? 'drywall')}`)
        }
      } else if (n.type === 'surfaces:floor-finish') {
        const jd = String(n.jobDomain ?? 'flooring')
        const tak = String(n.tileAreaKind ?? 'floor')
        if (typeof n.roomId === 'string' && n.roomId) {
          survivingFloorByRoomIdKeys.add(`${n.roomId}::${jd}::${tak}`)
        } else {
          const pid = String(n.parentId ?? '')
          const rn = String(n.roomName ?? '').trim().toLowerCase()
          if (rn) survivingFloorByParentNameKeys.add(`${pid}::${rn}::${jd}::${tak}`)
        }
      } else if (n.type === 'surfaces:roof-finish') {
        if (typeof n.hostRoofId === 'string' && n.hostRoofId) {
          survivingRoofHostIds.add(n.hostRoofId)
        }
      } else if (n.type === 'surfaces:counter-slab') {
        const pid = String(n.parentId ?? '')
        const rn = String(n.roomName ?? '').trim().toLowerCase()
        const app = String(n.application ?? 'kitchen-counter')
        survivingCounterKeys.add(`${pid}::${rn}::${app}`)
      }
    }
  }

  const hasExistingFloorFinish = (
    rId: string | undefined,
    parentId: string,
    rName: string,
    jd: string,
    tak: string,
  ): boolean => {
    if (clearExisting) return false
    if (rId && survivingFloorByRoomIdKeys.has(`${rId}::${jd}::${tak}`)) return true
    return survivingFloorByParentNameKeys.has(`${parentId}::${rName.trim().toLowerCase()}::${jd}::${tak}`)
  }

  for (const lvlId of targetLevels) {
    const levelBuildingKey = resolveBuildingId(nodes, lvlId) ?? '__default_building__'
    const levelCrossTrade =
      targetLevels.length > 1 || coveredBuildingKeys.size > 0
        ? extractBuildingSurfaceAnatomy(nodes, lvlId).crossTrade
        : anatomy.crossTrade
    const levelStudSpacing = levelCrossTrade.studSpacingIn === 24 ? '24oc' : '16oc'
    const levelEnvelopePlan = resolveBlueprintEnvelopePlan(nodes, lvlId)
    const levelClimateZone: ClimateZone = safeClimateZone(
      options.climateZone ?? levelEnvelopePlan.climateZone,
      climateZone,
    )
    const levelZoneSpec = CLIMATE_ZONE_SPECS[levelClimateZone]
    const levelWallInsul = defaultWallInsulationForZone(levelClimateZone, levelCrossTrade.exteriorStudDepth)
    const levelAtticInsul = defaultAtticInsulationForZone(levelClimateZone)
    const levelFinishLevel: DrywallFinishLevel =
      options.drywallFinishLevel ?? levelEnvelopePlan.drywallFinishLevel ?? finishLevel
    const levelPaintTier: PaintQualityTier = options.paintTier ?? levelEnvelopePlan.paintTier ?? paintTier
    const levelCounterMaterial: StoneSlabKind =
      options.counterMaterial ?? levelEnvelopePlan.counterMaterial ?? counterMaterial
    const levelExteriorSiding: SidingKind = options.exteriorSiding ?? levelEnvelopePlan.exteriorSiding ?? exteriorSiding
    const levelRoofMaterial: RoofingKind = options.roofMaterial ?? levelEnvelopePlan.roofMaterial ?? roofMaterial
    const levelFlatRoofMaterial: RoofingKind = levelEnvelopePlan.flatRoofMaterial ?? flatRoofMaterial
    const levelIncludeStoneVeneer =
      options.includeStoneVeneerAccent ?? levelEnvelopePlan.includeStoneVeneerAccent ?? includeStoneVeneerAccent
    const levelStoneVeneerKind: StoneVeneerKind =
      options.stoneVeneerKind ?? levelEnvelopePlan.stoneVeneerKind ?? stoneVeneerKind

    const levelWalls = anatomy.walls.filter((w) => w.levelId === lvlId || (w.levelId === null && lvlId === firstLevelId))
    const levelRooms = anatomy.rooms.filter(
      (r) => (r.levelId === lvlId || (r.levelId === null && lvlId === firstLevelId)) && !r.isOutdoor,
    )
    const levelRoofs = anatomy.roofPlanes.filter((rp) => rp.levelId === lvlId || (rp.levelId === null && lvlId === topLevelId))

    // Pre-resolve blueprint room finish plans for all interior rooms on this level
    const roomPlanById = new Map<
      string,
      { plan: BlueprintRoomSurfacePlan; hasBlueprintSpec: boolean; fixtures: RoomPlumbingFixtureEvidence }
    >()
    const roomPlanByName = new Map<
      string,
      { plan: BlueprintRoomSurfacePlan; hasBlueprintSpec: boolean; fixtures: RoomPlumbingFixtureEvidence }
    >()
    for (const room of levelRooms) {
      const resolved = resolveBlueprintRoomPlan(nodes, room, levelEnvelopePlan)
      roomPlanById.set(room.id, resolved)
      roomPlanByName.set(room.name.trim().toLowerCase(), resolved)
      totalInteriorRooms += 1
      if (resolved.hasBlueprintSpec) blueprintReferencedRooms += 1
    }

    // 1. Building-scoped `surfaces:assembly` orchestrator node (placed once per building when no surviving assembly exists for that building)
    if (!coveredBuildingKeys.has(levelBuildingKey)) {
      coveredBuildingKeys.add(levelBuildingKey)
      const asmId = nextId('srfasm')
      const asmBpSource = levelEnvelopePlan.sourceRef ?? envelopePlan.sourceRef
      create.push({
        parentId: lvlId,
        node: {
          object: 'node',
          id: asmId,
          type: 'surfaces:assembly',
          name: 'Building Surface & Insulation Package',
          parentId: lvlId,
          visible: true,
          metadata: {
            ...(hasBlueprintContext ? { blueprintReferenced: true } : {}),
            ...(asmBpSource ? { blueprintSource: asmBpSource } : {}),
          },
          position: [0, 0, 0],
          rotation: 0,
          climateZone: levelClimateZone,
          drywallFinishLevel: levelFinishLevel,
          paintTier: levelPaintTier,
          exteriorSheathing,
          exteriorSiding: levelExteriorSiding,
          roofMaterial: levelRoofMaterial,
          wallInsulationKind: levelWallInsul,
          atticInsulationKind: levelAtticInsul,
          includeInsulation,
          includeAirSealing: includeInsulation,
          vaporBarrier: levelZoneSpec.vaporRetarderWarmSide ? 'kraft-faced' : 'none',
          visibleLayers: {
            sheathing: true,
            wrb: true,
            insulation: true,
            siding: true,
            stoneVeneer: true,
            drywall: true,
            paint: true,
            flooring: true,
            tiling: true,
            roofing: true,
            countertops: true,
          },
          customRecipes: preservedCustomRecipes,
        },
      })
      assemblies += 1
    }

    // 2. Wall Finishes (Blueprint-aware Exterior Envelope + Interior Drywall/Paint/Statement Tile/Plaster/Paneling)
    const extWalls = levelWalls.filter((w) => w.isExterior)
    // Pick longest exterior wall for optional architectural stone veneer wainscot accent
    const accentWallId =
      levelIncludeStoneVeneer && extWalls.length > 0
        ? [...extWalls].sort((a, b) => b.netAreaSqft - a.netAreaSqft)[0]?.id ?? null
        : null

    const featureWallRooms = new Set<string>()

    for (const w of levelWalls) {
      const wallPlan = resolveBlueprintWallPlan(nodes, w)

      if (w.isExterior) {
        const wallStoneVeneer: StoneVeneerKind | undefined =
          wallPlan.stoneVeneerKind === 'none'
            ? undefined
            : wallPlan.stoneVeneerKind ?? (w.id === accentWallId ? levelStoneVeneerKind : undefined)
        const isAccent = Boolean(wallStoneVeneer)
        const wallSiding: SidingKind = wallPlan.exteriorSiding ?? levelExteriorSiding
        const isConcreteWall = !isAccent && wallSiding === 'architectural-concrete'
        const isStuccoWall = !isAccent && wallSiding === 'stucco-3coat'
        const isBrickWall = !isAccent && wallSiding === 'brick-veneer'
        const extJobDomain = isAccent ? 'stone-veneer' : 'siding'
        const extColor =
          wallPlan.exteriorColorHex ??
          levelEnvelopePlan.exteriorColorHex ??
          wallPlan.materialExteriorColorHex ??
          (isAccent ? '#8c8378' : undefined)
        const bpSource = wallPlan.sourceRef ?? levelEnvelopePlan.sourceRef
        if (clearExisting || !survivingWallFinishKeys.has(`${w.id}::exterior::${extJobDomain}`)) {
          create.push({
            parentId: lvlId,
            node: {
              object: 'node',
              id: nextId('srfwl'),
              type: 'surfaces:wall-finish',
              name: isAccent ? `Exterior Stone Veneer Accent (${w.id})` : `Exterior Wall Envelope (${w.id})`,
              parentId: lvlId,
              visible: true,
              metadata: {
                ...(hasBlueprintContext || wallPlan.exteriorSiding || wallPlan.exteriorColorHex
                  ? { blueprintReferenced: true }
                  : {}),
                ...(bpSource ? { blueprintSource: bpSource } : {}),
              },
              hostWallId: w.id,
              start: [w.start[0], w.start[1]],
              end: [w.end[0], w.end[1]],
              heightM: w.heightM,
              wallThicknessM: w.thicknessM,
              openings: w.openings.map((o) => ({ startU: o.startU, endU: o.endU, sillYM: o.sillYM, headYM: o.headYM })),
              side: 'exterior',
              exteriorNormalSign: w.exteriorNormalSign,
              jobDomain: extJobDomain,
              sheathingKind: exteriorSheathing,
              wrbKind: isAccent
                ? 'grade-d-2layer'
                : isConcreteWall
                  ? 'none'
                  : exteriorSheathing.startsWith('zip-system')
                    ? 'zip-integrated-tape'
                    : 'tyvek-housewrap',
              sidingKind: wallSiding,
              stoneVeneerKind: isAccent ? wallStoneVeneer : undefined,
              insulationKind: includeInsulation ? levelWallInsul : undefined,
              includeSheathing: !isConcreteWall,
              includeWeepScreed: isAccent || isStuccoWall,
              gradeClearanceIn: isConcreteWall ? 0 : isAccent || isStuccoWall || isBrickWall ? 4 : 6,
              ...(extColor ? { colorHex: extColor } : {}),
              roomName: w.leftRoomName ?? w.rightRoomName ?? 'Exterior',
              roomKind: 'exterior',
            },
          })
          wallFinishes += 1
        }
      }

      // Interior wall finish (drywall + GA-214 finish + blueprint paint/accent finishes)
      const interiorRoomKind =
        FIRE_RATED_ROOMS.has(w.leftRoomKind) || FIRE_RATED_ROOMS.has(w.rightRoomKind)
          ? 'garage'
          : HIGH_MOISTURE_ROOMS.has(w.leftRoomKind)
            ? w.leftRoomKind
            : HIGH_MOISTURE_ROOMS.has(w.rightRoomKind)
              ? w.rightRoomKind
              : w.leftRoomName
                ? w.leftRoomKind
                : w.rightRoomKind
      const roomLabel = w.leftRoomName ?? w.rightRoomName ?? 'Interior'
      const leftEntry =
        (w.leftRoomId ? roomPlanById.get(w.leftRoomId) : undefined) ??
        (w.leftRoomName ? roomPlanByName.get(w.leftRoomName.trim().toLowerCase()) : undefined)
      const rightEntry =
        (w.rightRoomId ? roomPlanById.get(w.rightRoomId) : undefined) ??
        (w.rightRoomName ? roomPlanByName.get(w.rightRoomName.trim().toLowerCase()) : undefined)
      // Prefer whichever adjacent room actually carries a blueprint spec (`{}` is truthy in JS!) and merge defined fields
      const primaryEntry = leftEntry?.hasBlueprintSpec
        ? leftEntry
        : rightEntry?.hasBlueprintSpec
          ? rightEntry
          : (leftEntry ?? rightEntry)
      const secondaryEntry = primaryEntry === leftEntry ? rightEntry : leftEntry
      const pPlan = primaryEntry?.plan
      const sPlan = secondaryEntry?.plan
      const adjPlan: BlueprintRoomSurfacePlan | undefined =
        pPlan || sPlan
          ? {
              wallColorHex: pPlan?.wallColorHex ?? sPlan?.wallColorHex,
              wallPaintFinish: pPlan?.wallPaintFinish ?? sPlan?.wallPaintFinish,
              wallPaintLabel: pPlan?.wallPaintLabel ?? sPlan?.wallPaintLabel,
              sourceRef: pPlan?.sourceRef ?? sPlan?.sourceRef,
            }
          : undefined
      const boardKind = defaultDrywallBoardForRoom(interiorRoomKind, false, levelCrossTrade.studSpacingIn)
      const defaultPaintFinish = defaultPaintFinishForRoom(interiorRoomKind, false)
      // Preserve moisture-resistant paint sheen in wet rooms (avoid flat/matte SSPC violations)
      const paintFinish =
        adjPlan?.wallPaintFinish &&
        !(HIGH_MOISTURE_ROOMS.has(interiorRoomKind) && (adjPlan.wallPaintFinish === 'flat' || adjPlan.wallPaintFinish === 'matte'))
          ? adjPlan.wallPaintFinish
          : defaultPaintFinish
      const wallFinishLevel: DrywallFinishLevel = interiorRoomKind === 'garage' ? 2 : levelFinishLevel
      const intColor =
        wallPlan.interiorColorHex ??
        adjPlan?.wallColorHex ??
        levelEnvelopePlan.interiorWallColorHex ??
        wallPlan.materialInteriorColorHex ??
        (interiorRoomKind === 'bathroom' ? '#f8fafc' : '#f1efe8')
      const intBpSource = wallPlan.sourceRef ?? adjPlan?.sourceRef ?? levelEnvelopePlan.sourceRef

      const intSide = w.isExterior ? 'interior' : 'both'
      if (clearExisting || !survivingWallFinishKeys.has(`${w.id}::${intSide}::drywall`)) {
        create.push({
          parentId: lvlId,
          node: {
            object: 'node',
            id: nextId('srfwl'),
            type: 'surfaces:wall-finish',
            name: `Interior Drywall & Paint — ${roomLabel}`,
            parentId: lvlId,
            visible: true,
            metadata: {
              ...(hasBlueprintContext || leftEntry?.hasBlueprintSpec || rightEntry?.hasBlueprintSpec
                ? { blueprintReferenced: true }
                : {}),
              ...(intBpSource ? { blueprintSource: intBpSource } : {}),
              ...(adjPlan?.wallPaintLabel ? { blueprintFinishLabel: adjPlan.wallPaintLabel } : {}),
            },
            hostWallId: w.id,
            start: [w.start[0], w.start[1]],
            end: [w.end[0], w.end[1]],
            heightM: w.heightM,
            wallThicknessM: w.thicknessM,
            openings: w.openings.map((o) => ({ startU: o.startU, endU: o.endU, sillYM: o.sillYM, headYM: o.headYM })),
            side: intSide,
            exteriorNormalSign: w.exteriorNormalSign,
            jobDomain: 'drywall',
            drywallBoard: boardKind,
            drywallSheetSize: '4x8',
            drywallFinishLevel: wallFinishLevel,
            drywallTexture: 'smooth',
            drywallLayers: boardKind === 'fire-rated-type-x-5/8' ? 2 : 1,
            studSpacing: levelStudSpacing,
            includePaint: true,
            paintType: 'interior-latex',
            paintFinish,
            paintTier: levelPaintTier,
            paintCoats: 2,
            includePrimer: true,
            colorHex: intColor,
            roomName: roomLabel,
            roomKind: interiorRoomKind,
          },
        })
        wallFinishes += 1
      }

      // Emit blueprint-specified feature wall finish (tiling / plaster / wall-paneling) from wall or room plans.
      // Evaluate both adjacent rooms on shared partitions so a previously tiled left room never suppresses the right room.
      const wallExplicitDomain = wallPlan.interiorJobDomain
      const featureCandidates: Array<{
        key: string
        roomId?: string | null
        side: 'left' | 'right' | 'wall'
        name: string
        kind: typeof interiorRoomKind
        domain: 'tiling' | 'plaster' | 'wall-paneling'
        wallColorHex?: string
        tileMaterial?: BlueprintRoomSurfacePlan['wallTileMaterial']
        tileSize?: BlueprintRoomSurfacePlan['wallTileSize']
        tileAreaKind?: BlueprintRoomSurfacePlan['wallTileAreaKind']
        plasterKind?: BlueprintRoomSurfacePlan['wallPlasterKind']
        panelingKind?: BlueprintRoomSurfacePlan['wallPanelingKind']
        sourceRef?: string
        label?: string
      }> = []

      if (wallExplicitDomain === 'tiling' || wallExplicitDomain === 'plaster' || wallExplicitDomain === 'wall-paneling') {
        featureCandidates.push({
          key: `wall:${w.id}`,
          roomId: w.leftRoomId ?? w.rightRoomId,
          side: w.leftRoomName && !w.rightRoomName ? 'left' : 'wall',
          name: roomLabel,
          kind: interiorRoomKind,
          domain: wallExplicitDomain,
          wallColorHex: wallPlan.interiorColorHex ?? adjPlan?.wallColorHex,
          tileMaterial: wallPlan.tileMaterial,
          tileSize: wallPlan.tileSize,
          tileAreaKind: wallPlan.tileAreaKind,
          plasterKind: wallPlan.plasterKind,
          panelingKind: wallPlan.panelingKind,
          sourceRef: wallPlan.sourceRef,
        })
      } else {
        for (const sideCandidate of [
          { side: 'left' as const, id: w.leftRoomId, entry: leftEntry, name: w.leftRoomName, kind: w.leftRoomKind },
          { side: 'right' as const, id: w.rightRoomId, entry: rightEntry, name: w.rightRoomName, kind: w.rightRoomKind },
        ]) {
          const dom = sideCandidate.entry?.plan.wallJobDomain
          if (sideCandidate.name && (dom === 'tiling' || dom === 'plaster' || dom === 'wall-paneling')) {
            featureCandidates.push({
              key: sideCandidate.id ? `room-id:${sideCandidate.id}` : `room:${sideCandidate.name.toLowerCase()}`,
              roomId: sideCandidate.id,
              side: sideCandidate.side,
              name: sideCandidate.name,
              kind: sideCandidate.kind,
              domain: dom,
              wallColorHex: sideCandidate.entry!.plan.wallColorHex,
              tileMaterial: sideCandidate.entry!.plan.wallTileMaterial,
              tileSize: sideCandidate.entry!.plan.wallTileSize,
              tileAreaKind: sideCandidate.entry!.plan.wallTileAreaKind,
              plasterKind: sideCandidate.entry!.plan.wallPlasterKind,
              panelingKind: sideCandidate.entry!.plan.wallPanelingKind,
              sourceRef: sideCandidate.entry!.plan.sourceRef,
              label: sideCandidate.entry!.plan.wallPaintLabel,
            })
          }
        }
      }

      for (const fc of featureCandidates) {
        if (featureWallRooms.has(fc.key)) continue
        featureWallRooms.add(fc.key)
        if (!clearExisting && survivingWallFinishKeys.has(`${w.id}::interior::${fc.domain}`)) continue
        // On shared interior partitions (exteriorNormalSign === 0), orient `-extSign` into the owning room (`left` = +1 -> extSign = -1; `right` = -1 -> extSign = 1)
        const featureExtNormalSign: -1 | 0 | 1 =
          w.exteriorNormalSign !== 0
            ? w.exteriorNormalSign
            : fc.side === 'left'
              ? -1
              : 1
        const fcRoom =
          (fc.roomId ? levelRooms.find((r) => r.id === fc.roomId) : undefined) ??
          levelRooms.find((r) => r.name.trim().toLowerCase() === fc.name.trim().toLowerCase())
        const fcEntry =
          (fc.roomId ? roomPlanById.get(fc.roomId) : undefined) ??
          roomPlanByName.get(fc.name.trim().toLowerCase())
        const fcFixtures = fcEntry?.fixtures ?? (fcRoom ? detectRoomPlumbingFixtures(nodes, fcRoom) : undefined)
        const fcPlanHasWet =
          fcEntry?.plan.hasShower === true ||
          fcEntry?.plan.hasTub === true ||
          fcEntry?.plan.wetSurroundAreaKind === 'shower-surround' ||
          fcEntry?.plan.wetSurroundAreaKind === 'tub-surround'
        const isDryPowderRoom =
          isPowderOrHalfBathName(fc.name) && !fcPlanHasWet && !fcFixtures?.hasShower && !fcFixtures?.hasTub
        if (fc.domain === 'tiling') {
          const tileMat = fc.tileMaterial ?? 'porcelain'
          const tileSize = fc.tileSize ?? '12x24'
          const areaKind = fc.tileAreaKind ?? 'accent-wall'
          create.push({
            parentId: lvlId,
            node: {
              object: 'node',
              id: nextId('srfwl'),
              type: 'surfaces:wall-finish',
              name: `${fc.name} Statement Wall Tile`,
              parentId: lvlId,
              visible: true,
              metadata: {
                blueprintReferenced: true,
                ...(fc.sourceRef ? { blueprintSource: fc.sourceRef } : {}),
                ...(fc.label ? { blueprintFinishLabel: fc.label } : {}),
              },
              hostWallId: w.id,
              start: [w.start[0], w.start[1]],
              end: [w.end[0], w.end[1]],
              heightM: w.heightM,
              wallThicknessM: w.thicknessM,
              openings: w.openings.map((o) => ({ startU: o.startU, endU: o.endU, sillYM: o.sillYM, headYM: o.headYM })),
              side: 'interior',
              exteriorNormalSign: featureExtNormalSign,
              jobDomain: 'tiling',
              tileMaterial: tileMat,
              tileSize,
              tileAreaKind: areaKind,
              groutKind: defaultGroutForTileMaterial(tileMat, true),
              includeBackerBoard: true,
              includeWaterproofing: areaKind === 'shower-surround' || areaKind === 'tub-surround' || areaKind === 'niche',
              roomName: fc.name,
              roomKind: fc.kind,
            },
          })
          wallFinishes += 1
        } else if (fc.domain === 'plaster') {
          const requestedPlaster = fc.plasterKind ?? 'venetian-lime-plaster'
          // Protect high-moisture rooms with waterproof plaster automatically (excluding dry half-baths / powder rooms)
          const safePlaster =
            HIGH_MOISTURE_ROOMS.has(fc.kind) && !isDryPowderRoom && requestedPlaster !== 'microcement-seamless'
              ? 'tadelakt-waterproof'
              : requestedPlaster
          create.push({
            parentId: lvlId,
            node: {
              object: 'node',
              id: nextId('srfwl'),
              type: 'surfaces:wall-finish',
              name: `${fc.name} Feature Plaster Wall`,
              parentId: lvlId,
              visible: true,
              metadata: {
                blueprintReferenced: true,
                ...(fc.sourceRef ? { blueprintSource: fc.sourceRef } : {}),
                ...(fc.label ? { blueprintFinishLabel: fc.label } : {}),
              },
              hostWallId: w.id,
              start: [w.start[0], w.start[1]],
              end: [w.end[0], w.end[1]],
              heightM: w.heightM,
              wallThicknessM: w.thicknessM,
              openings: w.openings.map((o) => ({ startU: o.startU, endU: o.endU, sillYM: o.sillYM, headYM: o.headYM })),
              side: 'interior',
              exteriorNormalSign: featureExtNormalSign,
              jobDomain: 'plaster',
              plasterKind: safePlaster,
              ...(fc.wallColorHex ? { colorHex: fc.wallColorHex } : {}),
              roomName: fc.name,
              roomKind: fc.kind,
            },
          })
          wallFinishes += 1
        } else if (fc.domain === 'wall-paneling') {
          const requestedPanel = fc.panelingKind ?? 'shiplap-pine'
          // Avoid AWI MDF / moisture-sensitive paneling errors in wet rooms (excluding dry half-baths / powder rooms)
          const safePanel =
            HIGH_MOISTURE_ROOMS.has(fc.kind) &&
            !isDryPowderRoom &&
            (requestedPanel === 'shiplap-mdf' || requestedPanel === 'wallpaper-grasscloth' || requestedPanel === 'acoustic-wood-slat')
              ? 'frp-wet-wall'
              : requestedPanel
          create.push({
            parentId: lvlId,
            node: {
              object: 'node',
              id: nextId('srfwl'),
              type: 'surfaces:wall-finish',
              name: `${fc.name} Feature Wall Paneling`,
              parentId: lvlId,
              visible: true,
              metadata: {
                blueprintReferenced: true,
                ...(fc.sourceRef ? { blueprintSource: fc.sourceRef } : {}),
                ...(fc.label ? { blueprintFinishLabel: fc.label } : {}),
              },
              hostWallId: w.id,
              start: [w.start[0], w.start[1]],
              end: [w.end[0], w.end[1]],
              heightM: w.heightM,
              wallThicknessM: w.thicknessM,
              openings: w.openings.map((o) => ({ startU: o.startU, endU: o.endU, sillYM: o.sillYM, headYM: o.headYM })),
              side: 'interior',
              exteriorNormalSign: featureExtNormalSign,
              jobDomain: 'wall-paneling',
              panelingKind: safePanel,
              ...(fc.wallColorHex ? { colorHex: fc.wallColorHex } : {}),
              roomName: fc.name,
              roomKind: fc.kind,
            },
          })
          wallFinishes += 1
        }
      }
    }

    // 3. Per-Room Floor Finishes (Blueprint-aware Flooring / Tiling + Ceiling) & Countertops
    for (const room of levelRooms) {
      const roomEntry = roomPlanById.get(room.id)
      const roomPlan = roomEntry?.plan ?? {}
      const roomHasBp = Boolean(roomEntry?.hasBlueprintSpec)
      const ceilBoard = defaultDrywallBoardForRoom(room.roomKind, true, levelCrossTrade.studSpacingIn)

      const defaultFloorSpec = defaultFlooringForRoom(room.roomKind)
      const resolvedFloorDomain: 'flooring' | 'tiling' =
        roomPlan.floorJobDomain === 'flooring' || roomPlan.floorJobDomain === 'tiling'
          ? roomPlan.floorJobDomain
          : WET_TILE_ROOMS.has(room.roomKind)
            ? 'tiling'
            : 'flooring'

      const isWetTile = resolvedFloorDomain === 'tiling'
      const isFireRatedRoom = FIRE_RATED_ROOMS.has(room.roomKind)
      const resolvedFlooringKind =
        roomPlan.flooringKind ??
        (!isWetTile && !isFireRatedRoom && levelEnvelopePlan.defaultFlooringKind
          ? levelEnvelopePlan.defaultFlooringKind
          : defaultFloorSpec.kind)
      const resolvedInstallMethod =
        roomPlan.floorInstallMethod ??
        (roomPlan.flooringKind
          ? defaultInstallMethodForFlooring(roomPlan.flooringKind)
          : !isWetTile && !isFireRatedRoom && levelEnvelopePlan.defaultFlooringKind
            ? (levelEnvelopePlan.defaultFloorInstallMethod ?? defaultInstallMethodForFlooring(levelEnvelopePlan.defaultFlooringKind))
            : defaultFloorSpec.method)

      const resolvedTileMat = roomPlan.floorTileMaterial ?? (room.roomKind === 'bathroom' ? 'porcelain' : 'ceramic')
      const resolvedTileSize = roomPlan.floorTileSize ?? '12x24'
      const resolvedGrout = defaultGroutForTileMaterial(resolvedTileMat, false)
      const floorBpSource = roomPlan.sourceRef ?? levelEnvelopePlan.sourceRef
      const resolvedFloorColorHex = roomPlan.floorColorHex ?? (!isWetTile ? levelEnvelopePlan.defaultFloorColorHex : undefined)

      const roomFloorJobDomain = isWetTile ? 'tiling' : 'flooring'
      if (!hasExistingFloorFinish(room.id, lvlId, room.name, roomFloorJobDomain, 'floor')) {
        create.push({
          parentId: lvlId,
          node: {
            object: 'node',
            id: nextId('srffl'),
            type: 'surfaces:floor-finish',
            name: `${room.name} ${isWetTile ? 'Tile' : 'Floor'} & Ceiling`,
            parentId: lvlId,
            visible: true,
            metadata: {
              ...(roomHasBp || levelEnvelopePlan.defaultFlooringKind ? { blueprintReferenced: true } : {}),
              ...(floorBpSource ? { blueprintSource: floorBpSource } : {}),
              ...(roomPlan.floorLabel ? { blueprintFinishLabel: roomPlan.floorLabel } : {}),
              ...(resolvedFloorColorHex ? { floorColorHex: resolvedFloorColorHex } : {}),
            },
            roomId: room.id,
            roomName: room.name,
            roomKind: room.roomKind,
            polygon: room.polygon.map((p) => [p[0], p[1]]),
            elevationY: 0.015,
            ceilingHeightM: round2(room.ceilingHeightFt * FEET_TO_METERS),
            jobDomain: roomFloorJobDomain,
            flooringKind: resolvedFlooringKind,
            installMethod: resolvedInstallMethod,
            flooringPattern: roomPlan.floorPattern ?? 'straight',
            tileMaterial: resolvedTileMat,
            tileSize: resolvedTileSize,
            tileAreaKind: 'floor',
            tilePattern: roomPlan.floorTilePattern ?? 'brick-offset',
            groutKind: resolvedGrout,
            substrateWood: room.roomKind !== 'garage',
            substrateConcrete: room.roomKind === 'garage',
            includeVaporBarrier: true,
            includeBackerBoard: true,
            includeWaterproofing: room.roomKind === 'bathroom',
            // IRC R302.6: Fire-rated garage ceilings MUST stay continuous 5/8" Type X flat drywall
            includeCeilingDrywall: isFireRatedRoom ? true : (roomPlan.includeCeilingDrywall ?? true),
            ceilingSystem: isFireRatedRoom ? 'drywall-flat' : (roomPlan.ceilingSystem ?? 'drywall-flat'),
            ceilingDrywallBoard: ceilBoard,
            ceilingPaintFinish: 'flat',
            needsLeveling: false,
          },
        })
        floorFinishes += 1
      }

      // Wet shower / tub surround tile in full bathrooms (never emitted for Powder Rooms / half-baths)
      if (room.roomKind === 'bathroom' && roomPlan.wetSurroundAreaKind !== 'none') {
        const surroundKind = roomPlan.wetSurroundAreaKind ?? 'shower-surround'
        const isPrimary = /master|primary|ensuite/i.test(room.name)
        const isTub = surroundKind === 'tub-surround'
        const surroundRoomName = `${room.name} ${isTub ? 'Tub' : 'Shower'}`
        if (!hasExistingFloorFinish(room.id, lvlId, surroundRoomName, 'tiling', surroundKind)) {
          const showerW = 1.52
          const showerD = isPrimary ? 1.07 : isTub ? 0.81 : 0.91
          const [cx, cz] = room.centroid
          const wetTileMat = roomPlan.wetSurroundTileMaterial ?? 'ceramic'
          const wetTileSize = roomPlan.wetSurroundTileSize ?? (roomPlan.wetSurroundTileMaterial ? '12x24' : 'subway-3x6')
          create.push({
            parentId: lvlId,
            node: {
              object: 'node',
              id: nextId('srffl'),
              type: 'surfaces:floor-finish',
              name: `${room.name} ${isTub ? 'Tub' : 'Shower'} Surround Tile`,
              parentId: lvlId,
              visible: true,
              metadata: {
                ...(roomHasBp ? { blueprintReferenced: true } : {}),
                ...(floorBpSource ? { blueprintSource: floorBpSource } : {}),
                ...(roomPlan.wallPaintLabel ? { blueprintFinishLabel: roomPlan.wallPaintLabel } : {}),
              },
              roomId: room.id,
              roomName: surroundRoomName,
              roomKind: 'bathroom',
              polygon: [
                [round2(cx - showerW / 2), round2(cz - showerD / 2)],
                [round2(cx + showerW / 2), round2(cz - showerD / 2)],
                [round2(cx + showerW / 2), round2(cz + showerD / 2)],
                [round2(cx - showerW / 2), round2(cz + showerD / 2)],
              ],
              elevationY: 0.02,
              ceilingHeightM: isTub ? 1.83 : 2.13,
              jobDomain: 'tiling',
              tileMaterial: wetTileMat,
              tileSize: wetTileSize,
              tileAreaKind: surroundKind,
              tilePattern: 'brick-offset',
              groutKind: defaultGroutForTileMaterial(wetTileMat, true),
              substrateWood: true,
              includeBackerBoard: true,
              includeWaterproofing: true,
              includeCeilingDrywall: false,
              explicitAreaSqft: roomPlan.wetSurroundAreaSqft ?? (isPrimary ? 60 : 45),
            },
          })
          floorFinishes += 1
        }
      }

      // Blueprint-driven Countertops, Waterfall Islands, Vanities & Fireplace Hearths
      if (includeCountertops && !roomPlan.skipCountertop) {
        const bpCounters: readonly BlueprintCounterSpec[] | undefined = roomPlan.countertops
        // Shared mathematical solver: anchor counter/vanity slabs over placed lavatory / kitchen-sink / laundry fixtures
        // and subtract all 1D keepout intervals (showers, tubs, toilets, and doorway swings) so the slab is strictly disjoint
        // from every FRN-CLR-02 / FRN-CLR-06 clearance prism.
        const solveClearCounterSlab = (
          isKitchenLike: boolean,
          appKind: string,
          desiredLenM: number,
          slabDepthM: number,
          fallbackX: number,
          fallbackZ: number,
          fallbackRot = 0,
        ): { x: number; z: number; rot: number; lenM: number; sinkCount: number } => {
          if (appKind === 'island') {
            return { x: fallbackX, z: fallbackZ, rot: fallbackRot, lenM: desiredLenM, sinkCount: 1 }
          }
          const pointInRoom = (px: number, pz: number): boolean => {
            const poly = room.polygon
            if (poly.length < 3) return false
            let inside = false
            for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
              const xi = poly[i]![0]
              const zi = poly[i]![1]
              const xj = poly[j]![0]
              const zj = poly[j]![1]
              const intersect = zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi || 1e-12) + xi
              if (intersect) inside = !inside
            }
            return inside
          }
          const extractYaw = (rot: unknown): number => {
            if (typeof rot === 'number' && Number.isFinite(rot)) return rot
            if (Array.isArray(rot) && typeof rot[1] === 'number' && Number.isFinite(rot[1])) return rot[1]
            return 0
          }

          const hostFixtureRe = isKitchenLike
            ? /^kitchen-sink$/i
            : room.roomKind === 'laundry'
              ? /^(laundry-sink|clothes-washer)$/i
              : /^lavatory$/i
          const keepoutFixtureRe = /^(shower|bathtub|tub-shower-combo|water-closet|toilet|urinal|bidet)$/i
          const hostSinks: Array<{ x: number; z: number; yaw: number }> = []
          const plumbingKeepoutBoxes: Array<{ corners: Array<[number, number]> }> = []
          const doorKeepoutBoxes: Array<{ corners: Array<[number, number]> }> = []

          for (const fn of Object.values(nodes)) {
            if (!fn || fn.visible === false || fn.type !== 'plumbing:fixture') continue
            if (!belongsToLevel(nodes, fn, lvlId)) continue
            const fp = Array.isArray(fn.position) ? fn.position : null
            if (!fp || typeof fp[0] !== 'number' || typeof fp[2] !== 'number') continue
            if (!Number.isFinite(fp[0]) || !Number.isFinite(fp[2])) continue
            const fk = String((fn as Record<string, unknown>).fixtureKind ?? (fn as Record<string, unknown>).kind ?? '').toLowerCase()
            const fYaw = extractYaw(fn.rotation)
            const inThisRoom =
              pointInRoom(fp[0], fp[2]) ||
              String(fn.name ?? '')
                .toLowerCase()
                .startsWith(room.name.trim().toLowerCase())

            if (inThisRoom && appKind !== 'hearth' && hostFixtureRe.test(fk)) {
              hostSinks.push({ x: fp[0], z: fp[2], yaw: fYaw })
            } else if (keepoutFixtureRe.test(fk)) {
              const [fw, fd, accD]: [number, number, number] =
                fk === 'bathtub' || fk === 'tub-shower-combo'
                  ? [1.62, 0.78, 0.61]
                  : fk === 'shower'
                    ? [1.15, 0.92, 0.61]
                    : [0.46, 0.72, 0.53]
              const fux = Math.cos(fYaw)
              const fuz = -Math.sin(fYaw)
              const fvx = Math.sin(fYaw)
              const fvz = Math.cos(fYaw)
              const z0 = -fd / 2
              const z1 = fd / 2 + accD
              plumbingKeepoutBoxes.push({
                corners: [
                  [fp[0] - (fw / 2) * fux + z0 * fvx, fp[2] - (fw / 2) * fuz + z0 * fvz],
                  [fp[0] + (fw / 2) * fux + z0 * fvx, fp[2] + (fw / 2) * fuz + z0 * fvz],
                  [fp[0] + (fw / 2) * fux + z1 * fvx, fp[2] + (fw / 2) * fuz + z1 * fvz],
                  [fp[0] - (fw / 2) * fux + z1 * fvx, fp[2] - (fw / 2) * fuz + z1 * fvz],
                ],
              })
            }
          }

          for (const lw of levelWalls) {
            const wx = lw.end[0] - lw.start[0]
            const wz = lw.end[1] - lw.start[1]
            const wLen = Math.hypot(wx, wz)
            if (wLen < 1e-4) continue
            const wtx = wx / wLen
            const wtz = wz / wLen
            const wnx = -wtz
            const wnz = wtx
            for (const op of lw.openings) {
              if (op.kind !== 'door' && op.sillYM > 0.15) continue
              const doorNode = nodes[op.id] as Record<string, unknown> | undefined
              const openingWidth = Math.max(0.6, op.endU - op.startU)
              const metaObj = (doorNode?.metadata as Record<string, unknown> | undefined) ?? undefined
              const metaText = `${String(doorNode?.doorType ?? '')} ${String(metaObj?.doorType ?? '')} ${String(doorNode?.swingDirection ?? '')} ${String(doorNode?.name ?? '')}`
              const isNonSwinging =
                /(pocket|sliding|barn|bifold|bi-fold|overhead|o\.h\.d\.)/i.test(metaText) ||
                openingWidth >= 2.2
              const midU = (op.startU + op.endU) / 2
              const halfW = (op.endU - op.startU) / 2 + 0.1
              const swingD =
                lw.thicknessM / 2 +
                (isNonSwinging ? 0.65 : Math.max(0.76, Math.min(1.05, openingWidth * 0.9)))
              const dcx = lw.start[0] + wtx * midU
              const dcz = lw.start[1] + wtz * midU
              doorKeepoutBoxes.push({
                corners: [
                  [dcx - wtx * halfW - wnx * swingD, dcz - wtz * halfW - wnz * swingD],
                  [dcx + wtx * halfW - wnx * swingD, dcz + wtz * halfW - wnz * swingD],
                  [dcx + wtx * halfW + wnx * swingD, dcz + wtz * halfW + wnz * swingD],
                  [dcx - wtx * halfW + wnx * swingD, dcz - wtz * halfW + wnz * swingD],
                ],
              })
            }
          }

          const allKeepoutBoxes = [...plumbingKeepoutBoxes, ...doorKeepoutBoxes]

          // Build candidate anchor frames: placed sink(s) first (with micro depth-nudges to clear adjacent-room door prisms),
          // then room-perimeter wall segments (inward-facing)
          const anchors: Array<{ x: number; z: number; yaw: number; prefLo: number; prefHi: number; isSinkAnchor?: boolean }> = []
          if (hostSinks.length > 0) {
            const s0 = hostSinks[0]!
            const ux0 = Math.cos(s0.yaw)
            const uz0 = -Math.sin(s0.yaw)
            const vx0 = Math.sin(s0.yaw)
            const vz0 = Math.cos(s0.yaw)
            let pLo = -desiredLenM / 2
            let pHi = desiredLenM / 2
            for (let si = 1; si < hostSinks.length; si++) {
              const s2 = hostSinks[si]!
              const du = (s2.x - s0.x) * ux0 + (s2.z - s0.z) * uz0
              const dv = (s2.x - s0.x) * vx0 + (s2.z - s0.z) * vz0
              if (Math.abs(dv) <= 0.25 && Math.cos(s0.yaw - s2.yaw) >= 0.85 && Math.abs(du) <= 2.2) {
                pLo = Math.min(pLo, du - 0.43)
                pHi = Math.max(pHi, du + 0.43)
              }
            }
            for (const vShift of [0, 0.06, -0.06, 0.1, -0.1]) {
              const ax = s0.x + vx0 * vShift
              const az = s0.z + vz0 * vShift
              if (vShift !== 0 && !pointInRoom(ax, az)) continue
              anchors.push({ x: ax, z: az, yaw: s0.yaw, prefLo: pLo, prefHi: pHi, isSinkAnchor: true })
            }
          }
          if (room.polygon.length >= 3 && (hostSinks.length === 0 || allKeepoutBoxes.length > 0)) {
            const poly = room.polygon
            const edges: Array<{ mx: number; mz: number; yaw: number; len: number }> = []
            for (let ei = 0; ei < poly.length; ei++) {
              const p1 = poly[ei]!
              const p2 = poly[(ei + 1) % poly.length]!
              const edx = p2[0] - p1[0]
              const edz = p2[1] - p1[1]
              const eLen = Math.hypot(edx, edz)
              if (eLen < 0.7) continue
              const etx = edx / eLen
              const etz = edz / eLen
              let inNx = -etz
              let inNz = etx
              const midX = (p1[0] + p2[0]) / 2
              const midZ = (p1[1] + p2[1]) / 2
              if ((fallbackX - midX) * inNx + (fallbackZ - midZ) * inNz < 0) {
                inNx = -inNx
                inNz = -inNz
              }
              const off = slabDepthM / 2 + 0.09
              const ax = midX + inNx * off
              const az = midZ + inNz * off
              const yaw = Math.atan2(inNx, inNz)
              edges.push({ mx: ax, mz: az, yaw, len: eLen })
            }
            edges.sort((a, b) => b.len - a.len)
            for (const ed of edges) {
              anchors.push({
                x: ed.mx,
                z: ed.mz,
                yaw: ed.yaw,
                prefLo: -desiredLenM / 2,
                prefHi: desiredLenM / 2,
              })
            }
          }

          let bestChoice: { x: number; z: number; rot: number; lenM: number; score: number } | null = null
          const keepoutPasses =
            plumbingKeepoutBoxes.length > 0 && doorKeepoutBoxes.length > 0
              ? [allKeepoutBoxes, plumbingKeepoutBoxes]
              : [allKeepoutBoxes]
          for (const activeKeepoutBoxes of keepoutPasses) {
            if (bestChoice) break
            for (let ai = 0; ai < anchors.length; ai++) {
              const anc = anchors[ai]!
              const ux = Math.cos(anc.yaw)
              const uz = -Math.sin(anc.yaw)
              const vx = Math.sin(anc.yaw)
              const vz = Math.cos(anc.yaw)
              const polyUs = room.polygon.map(([px, pz]) => (px - anc.x) * ux + (pz - anc.z) * uz)
              const domLo = polyUs.length >= 3 ? Math.min(...polyUs) + 0.04 : anc.prefLo
              const domHi = polyUs.length >= 3 ? Math.max(...polyUs) - 0.04 : anc.prefHi
              if (domHi - domLo < 0.34) continue

              // Subtract all overlapping keepout intervals `[oUMin - 0.05, oUMax + 0.05]` from `[domLo, domHi]`
              let freeSpans: Array<[number, number]> = [[domLo, domHi]]
              for (const kb of activeKeepoutBoxes) {
                let oUMin = Number.POSITIVE_INFINITY
                let oUMax = Number.NEGATIVE_INFINITY
                let oVMin = Number.POSITIVE_INFINITY
                let oVMax = Number.NEGATIVE_INFINITY
                for (const [kx, kz] of kb.corners) {
                  const ku = (kx - anc.x) * ux + (kz - anc.z) * uz
                  const kv = (kx - anc.x) * vx + (kz - anc.z) * vz
                  if (ku < oUMin) oUMin = ku
                  if (ku > oUMax) oUMax = ku
                  if (kv < oVMin) oVMin = kv
                  if (kv > oVMax) oVMax = kv
                }
                if (oVMax < -slabDepthM / 2 - 0.04 || oVMin > slabDepthM / 2 + 0.04) continue
                const bLo = oUMin - 0.05
                const bHi = oUMax + 0.05
                const nextSpans: Array<[number, number]> = []
                for (const [fLo, fHi] of freeSpans) {
                  if (bHi <= fLo || bLo >= fHi) {
                    nextSpans.push([fLo, fHi])
                  } else {
                    if (bLo - fLo >= 0.34) nextSpans.push([fLo, bLo])
                    if (fHi - bHi >= 0.34) nextSpans.push([bHi, fHi])
                  }
                }
                freeSpans = nextSpans
                if (freeSpans.length === 0) break
              }

              const prefCenter = (anc.prefLo + anc.prefHi) / 2
              const prefSpan = Math.max(0.36, anc.prefHi - anc.prefLo)
              for (const [fLo, fHi] of freeSpans) {
                const avail = fHi - fLo
                if (avail < 0.34) continue
                const useLen = Math.min(prefSpan, avail)
                const cLo = fLo + useLen / 2
                const cHi = fHi - useLen / 2
                const uMid = Math.max(cLo, Math.min(cHi, prefCenter))
                const containsSink = Boolean(anc.isSinkAnchor) && hostSinks.length > 0 && fLo <= 0.15 && fHi >= -0.15
                const score =
                  (containsSink ? 100 : anc.isSinkAnchor && hostSinks.length > 0 ? 40 : 0) +
                  Math.min(useLen, desiredLenM) * 10 -
                  Math.abs(uMid - prefCenter) * 4 -
                  ai * 0.5
                if (!bestChoice || score > bestChoice.score) {
                  bestChoice = {
                    x: anc.x + ux * uMid,
                    z: anc.z + uz * uMid,
                    rot: anc.yaw,
                    lenM: useLen,
                    score,
                  }
                }
                if (containsSink && useLen >= Math.min(0.65, desiredLenM)) break
              }
              if (bestChoice && anc.isSinkAnchor && hostSinks.length > 0 && bestChoice.score >= 100) break
            }
          }

          if (bestChoice) {
            return {
              x: bestChoice.x,
              z: bestChoice.z,
              rot: bestChoice.rot,
              lenM: Math.max(0.34, bestChoice.lenM),
              sinkCount: Math.max(1, hostSinks.length),
            }
          }
          return { x: fallbackX, z: fallbackZ, rot: fallbackRot, lenM: desiredLenM, sinkCount: Math.max(1, hostSinks.length) }
        }

        if (bpCounters && bpCounters.length > 0) {
          const [cx, cz] = room.centroid
          bpCounters.forEach((spec, idx) => {
            const isKitchen = room.roomKind === 'kitchen'
            const app = spec.application ?? (isKitchen ? 'kitchen-counter' : 'vanity')
            if (!clearExisting && survivingCounterKeys.has(`${lvlId}::${room.name.trim().toLowerCase()}::${app}`)) {
              return
            }
            const slabKind: StoneSlabKind =
              spec.slabKind ?? (isKitchen ? levelCounterMaterial : 'marble-carrara-polished')
            const defaultLen =
              app === 'island'
                ? 3.05
                : app === 'kitchen-counter'
                  ? Math.min(3.6, Math.max(2.1, Math.sqrt(room.floorAreaSqft) * 0.28))
                  : app === 'hearth'
                    ? 1.98
                    : /master|primary/i.test(room.name)
                      ? 1.83
                      : 0.92
            const defaultDepth = app === 'island' ? 1.12 : app === 'kitchen-counter' ? 0.65 : 0.56
            const rawLenM = Math.max(0.4, Math.min(12, spec.lengthM ?? defaultLen))
            const depthM = Math.max(0.3, Math.min(3, spec.depthM ?? defaultDepth))
            const elevY = app === 'hearth' ? 0.12 : 0.914
            const solved = spec.position
              ? {
                  x: spec.position[0],
                  z: spec.position[2],
                  rot: spec.rotation ?? 0,
                  lenM: rawLenM,
                  sinkCount: 1,
                }
              : solveClearCounterSlab(isKitchen, app, rawLenM, depthM, cx, cz + idx * 1.45, spec.rotation ?? 0)
            const pos: [number, number, number] = spec.position
              ? [round2(spec.position[0]), round2(spec.position[1]), round2(spec.position[2])]
              : [round2(solved.x), elevY, round2(solved.z)]
            create.push({
              parentId: lvlId,
              node: {
                object: 'node',
                id: nextId('srfsl'),
                type: 'surfaces:counter-slab',
                name:
                  spec.name ??
                  (isKitchen
                    ? `${room.name} ${kitchenSlabDisplayLabel(slabKind)} Countertop`
                    : `${room.name} ${kitchenSlabDisplayLabel(slabKind)} Vanity Top`),
                parentId: lvlId,
                visible: true,
                metadata: {
                  blueprintReferenced: true,
                  ...(floorBpSource ? { blueprintSource: floorBpSource } : {}),
                  ...(spec.colorHex ? { colorHex: spec.colorHex } : {}),
                },
                position: pos,
                rotation: round2(spec.position ? (spec.rotation ?? 0) : solved.rot),
                roomName: room.name,
                application: app,
                slabKind,
                thicknessCm: 3,
                lengthM: round2(solved.lenM),
                depthM: round2(depthM),
                edgeProfile: spec.edgeProfile ?? 'eased',
                cutoutCount: spec.cutoutCount ?? (app === 'kitchen-counter' ? 1 : app === 'hearth' ? 0 : 1),
                overhangIn: spec.overhangIn ?? (app === 'island' ? 10 : app === 'hearth' ? 0 : isKitchen ? 1.5 : 1.0),
                hasSupportBrackets: true,
                sealed: true,
                includeBacksplash: spec.includeBacksplash ?? (app === 'kitchen-counter'),
              },
            })
            counterSlabs += 1
          })
        } else if (room.roomKind === 'kitchen' || room.roomKind === 'bathroom') {
          const isKitchen = room.roomKind === 'kitchen'
          const defaultApp = isKitchen ? 'kitchen-counter' : 'vanity'
          if (clearExisting || !survivingCounterKeys.has(`${lvlId}::${room.name.trim().toLowerCase()}::${defaultApp}`)) {
            const [cx, cz] = room.centroid
            const slabKind: StoneSlabKind = isKitchen ? levelCounterMaterial : 'marble-carrara-polished'
            const baseLenM = isKitchen
              ? Math.min(3.6, Math.max(2.1, Math.sqrt(room.floorAreaSqft) * 0.28))
              : /master|primary/i.test(room.name)
                ? 1.52
                : 0.92
            const depthM = isKitchen ? 0.65 : 0.56
            const solved = solveClearCounterSlab(isKitchen, defaultApp, baseLenM, depthM, cx, cz, 0)

            create.push({
              parentId: lvlId,
              node: {
                object: 'node',
                id: nextId('srfsl'),
                type: 'surfaces:counter-slab',
                name: isKitchen ? `${room.name} ${kitchenSlabDisplayLabel(slabKind)} Countertop` : `${room.name} Marble Vanity Top`,
                parentId: lvlId,
                visible: true,
                metadata: {
                  ...(roomHasBp ? { blueprintReferenced: true } : {}),
                  ...(floorBpSource ? { blueprintSource: floorBpSource } : {}),
                },
                position: [round2(solved.x), 0.914, round2(solved.z)],
                rotation: round2(solved.rot),
                roomName: room.name,
                application: defaultApp,
                slabKind,
                thicknessCm: 3,
                lengthM: round2(solved.lenM),
                depthM: round2(depthM),
                edgeProfile: 'eased',
                cutoutCount: isKitchen ? 2 : Math.max(1, Math.min(2, solved.sinkCount)),
                overhangIn: isKitchen ? 1.5 : 1.0,
                hasSupportBrackets: true,
                sealed: true,
                includeBacksplash: isKitchen,
              },
            })
            counterSlabs += 1
          }
        }
      }
    }

    // 4. Roof Finishes (reads exact 7-type roof shell planes + blueprint segment specs)
    for (const rp of levelRoofs) {
      if (!clearExisting && survivingRoofHostIds.has(rp.id)) continue
      const roofPlan = resolveBlueprintRoofPlan(nodes, rp)
      const isLowSlope = rp.roofType === 'flat' || rp.riseOver12 < 2
      let effectiveRoofKind: RoofingKind =
        roofPlan.roofingKind ?? (isLowSlope ? levelFlatRoofMaterial : levelRoofMaterial)
      // Enforce IRC R905.2.2 minimum 2:12 pitch for asphalt shingles
      if (isLowSlope && effectiveRoofKind.startsWith('asphalt-')) {
        effectiveRoofKind = levelFlatRoofMaterial
      }
      const includeSoffitFascia = roofPlan.includeSoffitFascia ?? rp.roofType !== 'flat'
      const roofBpSource = roofPlan.sourceRef ?? levelEnvelopePlan.sourceRef
      create.push({
        parentId: lvlId,
        node: {
          object: 'node',
          id: nextId('srfrf'),
          type: 'surfaces:roof-finish',
          name: `Roof Finish (${rp.roofType} ${rp.riseOver12}:12)`,
          parentId: lvlId,
          visible: true,
          metadata: {
            ...(hasBlueprintContext || roofPlan.roofingKind ? { blueprintReferenced: true } : {}),
            ...(roofBpSource ? { blueprintSource: roofBpSource } : {}),
            ...(roofPlan.colorHex ? { colorHex: roofPlan.colorHex } : {}),
          },
          hostRoofId: rp.id,
          position: [rp.cx, rp.eaveY, rp.cz],
          rotation: rp.yaw,
          roofType: rp.roofType,
          widthM: rp.widthM,
          depthM: rp.depthM,
          pitchDeg: rp.pitchDeg,
          roofingKind: effectiveRoofKind,
          underlaymentKind: 'synthetic',
          nailPattern: 'standard-4',
          includeRoofSheathing: true,
          roofSheathingKind: 'osb-5/8',
          includeIceShield: levelZoneSpec.requiresIceShield || rp.valleyLf > 0,
          includeDripEdge: true,
          // IRC R806.2: never enable continuous ridge exhaust vent without balanced soffit intake
          includeRidgeVent: includeSoffitFascia && rp.roofType !== 'flat' && rp.roofType !== 'shed' && rp.roofType !== 'conical',
          hasSoffitIntake: includeSoffitFascia,
          includeSoffitFascia,
          soffitFasciaKind: roofPlan.soffitFasciaKind ?? 'vinyl-vented-soffit',
          pipeBoots: rp.id === primaryRoofId ? Math.max(1, anatomy.crossTrade.plumbingVentStackCount) : 0,
        },
      })
      roofFinishes += 1
    }

    // 5. Outdoor Deck / Patio / Lanai Hardscape & Swimming Pool Surfaces (excluded from conditioned sqft)
    const outdoorZones = anatomy.rooms.filter(
      (r) => r.isOutdoor && (r.levelId === lvlId || (r.levelId === null && lvlId === firstLevelId)),
    )
    for (const oz of outdoorZones) {
      const ozResolved = resolveBlueprintRoomPlan(nodes, oz, levelEnvelopePlan)
      const isPool = /\b(pool|piscine|swimming|spa|hot\s*tub|plunge)\b/i.test(oz.name)
      if (isPool) {
        if (!hasExistingFloorFinish(oz.id, lvlId, oz.name, 'tiling', 'pool-waterline')) {
          create.push({
            parentId: lvlId,
            node: {
              object: 'node',
              id: nextId('srffl'),
              type: 'surfaces:floor-finish',
              name: `${oz.name} Surfaces (Plaster, Glass Waterline Tile & Travertine Coping)`,
              parentId: lvlId,
              visible: true,
              metadata: {
                ...(ozResolved.hasBlueprintSpec ? { blueprintReferenced: true } : {}),
                ...(ozResolved.plan.sourceRef ? { blueprintSource: ozResolved.plan.sourceRef } : {}),
              },
              roomId: oz.id,
              roomName: oz.name,
              roomKind: 'exterior',
              polygon: oz.polygon.map((p) => [p[0], p[1]]),
              elevationY: 0.015,
              ceilingHeightM: 2.74,
              jobDomain: 'tiling',
              tileMaterial: 'glass-mosaic',
              tileSize: 'mosaic-2x2',
              tileAreaKind: 'pool-waterline',
              tilePattern: 'straight-stack',
              groutKind: 'epoxy',
              substrateWood: false,
              includeBackerBoard: false,
              includeWaterproofing: true,
              includeCeilingDrywall: false,
              includeTrimPackage: false,
            },
          })
          floorFinishes += 1
        }
        continue
      }
      if (hasExistingFloorFinish(oz.id, lvlId, oz.name, 'decking', 'floor')) continue
      const isDeck = /deck|porch|balcony|veranda/i.test(oz.name)
      const resolvedDeckingKind =
        ozResolved.plan.deckingKind ?? (isDeck ? 'composite-trex' : 'porcelain-exterior-paver')
      create.push({
        parentId: lvlId,
        node: {
          object: 'node',
          id: nextId('srffl'),
          type: 'surfaces:floor-finish',
          name: `${oz.name} (${resolvedDeckingKind === 'waterproof-deck-membrane' ? 'Waterproof Deck' : resolvedDeckingKind === 'concrete-paver-patio' ? 'Concrete Pavers' : isDeck ? 'Composite Deck' : 'Exterior Pavers'})`,
          parentId: lvlId,
          visible: true,
          metadata: {
            ...(ozResolved.hasBlueprintSpec ? { blueprintReferenced: true } : {}),
            ...(ozResolved.plan.sourceRef ? { blueprintSource: ozResolved.plan.sourceRef } : {}),
          },
          roomId: oz.id,
          roomName: oz.name,
          roomKind: 'exterior',
          polygon: oz.polygon.map((p) => [p[0], p[1]]),
          elevationY: 0.02,
          ceilingHeightM: 2.74,
          jobDomain: 'decking',
          deckingKind: resolvedDeckingKind,
          includeCeilingDrywall: false,
          includeTrimPackage: false,
        },
      })
      floorFinishes += 1
    }
  }

  const bpSuffix =
    blueprintReferencedRooms > 0
      ? ` [blueprint-referenced: ${blueprintReferencedRooms}/${totalInteriorRooms} rooms]`
      : ''

  return {
    deleteIds,
    create,
    summary: `Auto-populated surfaces package (${climateZone}): ${assemblies} assembly, ${wallFinishes} wall finishes, ${floorFinishes} floor/tile/ceiling jobs, ${roofFinishes} roof jobs, ${counterSlabs} stone slab countertops.${bpSuffix}`,
    counts: {
      assemblies,
      wallFinishes,
      floorFinishes,
      roofFinishes,
      counterSlabs,
    },
  }
}
