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
import { extractBuildingSurfaceAnatomy } from './geometry'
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

function defaultWallInsulationForZone(climateZone: ClimateZone, studDepth: '2x4' | '2x6'): InsulationKind {
  const spec = CLIMATE_ZONE_SPECS[climateZone]
  if (studDepth === '2x4') return spec.ieccWallR >= 15 ? 'rockwool-thermal-r15' : 'fiberglass-batt-r13'
  return spec.ieccWallR >= 20 ? 'fiberglass-batt-r21' : 'fiberglass-batt-r19'
}

function defaultAtticInsulationForZone(climateZone: ClimateZone): InsulationKind {
  const spec = CLIMATE_ZONE_SPECS[climateZone]
  if (spec.ieccAtticR >= 60) return 'blown-cellulose-r60'
  if (spec.ieccAtticR >= 49) return 'blown-cellulose-r49'
  return 'blown-cellulose-r38'
}

export function planSurfacesAutoPopulate(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  options: SurfacesAutoPopulateOptions = {},
): SurfacesAutoPopulatePlan {
  const climateZone: ClimateZone = options.climateZone ?? '4A'
  const finishLevel: DrywallFinishLevel = options.drywallFinishLevel ?? 4
  const paintTier: PaintQualityTier = options.paintTier ?? 'mid-tier'
  const exteriorSiding: SidingKind = options.exteriorSiding ?? 'fiber-cement-lap'
  const exteriorSheathing: SheathingKind = options.exteriorSheathing ?? 'osb-7/16'
  const roofMaterial: RoofingKind = options.roofMaterial ?? 'asphalt-architectural'
  const counterMaterial: StoneSlabKind = options.counterMaterial ?? 'granite-polished'
  const includeStoneVeneerAccent = options.includeStoneVeneerAccent ?? true
  const stoneVeneerKind: StoneVeneerKind = options.stoneVeneerKind ?? 'manufactured-stone-veneer'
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

  const deleteIds: string[] = []
  if (clearExisting) {
    for (const n of Object.values(nodes)) {
      if (!n.type.startsWith('surfaces:')) continue
      if (options.levelId && !belongsToLevel(nodes, n, options.levelId)) continue
      deleteIds.push(n.id)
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
  const hasSurvivingAssembly = Object.values(nodes).some(
    (n) => n.type === 'surfaces:assembly' && !deleteSet.has(n.id),
  )

  for (const lvlId of targetLevels) {
    const levelWalls = anatomy.walls.filter((w) => w.levelId === lvlId || (w.levelId === null && lvlId === firstLevelId))
    const levelRooms = anatomy.rooms.filter(
      (r) => (r.levelId === lvlId || (r.levelId === null && lvlId === firstLevelId)) && !r.isOutdoor,
    )
    const levelRoofs = anatomy.roofPlanes.filter((rp) => rp.levelId === lvlId || (rp.levelId === null && lvlId === topLevelId))

    // 1. Whole-building `surfaces:assembly` orchestrator node (placed once on primary target level when no surviving assembly exists)
    if (lvlId === targetLevels[0] && !hasSurvivingAssembly) {
      const asmId = nextId('srfasm')
      create.push({
        parentId: lvlId,
        node: {
          object: 'node',
          id: asmId,
          type: 'surfaces:assembly',
          name: 'Building Surface & Insulation Package',
          parentId: lvlId,
          visible: true,
          metadata: {},
          position: [0, 0, 0],
          rotation: 0,
          climateZone,
          drywallFinishLevel: finishLevel,
          paintTier,
          exteriorSheathing,
          exteriorSiding,
          roofMaterial,
          wallInsulationKind: wallInsul,
          atticInsulationKind: atticInsul,
          includeInsulation,
          includeAirSealing: includeInsulation,
          vaporBarrier: zoneSpec.vaporRetarderWarmSide ? 'kraft-faced' : 'none',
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
          customRecipes: {},
        },
      })
      assemblies += 1
    }

    // 2. Wall Finishes (Exterior Envelope + Interior Drywall/Paint + Front Stone Veneer Accent)
    const extWalls = levelWalls.filter((w) => w.isExterior)
    // Pick longest exterior wall for optional architectural stone veneer wainscot accent
    const accentWallId =
      includeStoneVeneerAccent && extWalls.length > 0
        ? [...extWalls].sort((a, b) => b.netAreaSqft - a.netAreaSqft)[0]?.id ?? null
        : null

    for (const w of levelWalls) {
      if (w.isExterior) {
        const isAccent = w.id === accentWallId
        create.push({
          parentId: lvlId,
          node: {
            object: 'node',
            id: nextId('srfwl'),
            type: 'surfaces:wall-finish',
            name: isAccent ? `Exterior Stone Veneer Accent (${w.id})` : `Exterior Wall Envelope (${w.id})`,
            parentId: lvlId,
            visible: true,
            metadata: {},
            hostWallId: w.id,
            start: [w.start[0], w.start[1]],
            end: [w.end[0], w.end[1]],
            heightM: w.heightM,
            wallThicknessM: w.thicknessM,
            openings: w.openings.map((o) => ({ startU: o.startU, endU: o.endU, sillYM: o.sillYM, headYM: o.headYM })),
            side: 'exterior',
            exteriorNormalSign: w.exteriorNormalSign,
            jobDomain: isAccent ? 'stone-veneer' : 'siding',
            sheathingKind: exteriorSheathing,
            wrbKind: isAccent
              ? 'grade-d-2layer'
              : exteriorSheathing.startsWith('zip-system')
                ? 'zip-integrated-tape'
                : 'tyvek-housewrap',
            sidingKind: exteriorSiding,
            stoneVeneerKind: isAccent ? stoneVeneerKind : undefined,
            insulationKind: includeInsulation ? wallInsul : undefined,
            includeSheathing: true,
            includeWeepScreed: isAccent,
            gradeClearanceIn: isAccent ? 4 : 6,
            ...(isAccent ? { colorHex: '#8c8378' } : {}),
            roomName: w.leftRoomName ?? w.rightRoomName ?? 'Exterior',
            roomKind: 'exterior',
          },
        })
        wallFinishes += 1
      }

      // Interior wall finish (drywall + GA-214 finish + paint)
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
      const boardKind = defaultDrywallBoardForRoom(interiorRoomKind, false, anatomy.crossTrade.studSpacingIn)
      const paintFinish = defaultPaintFinishForRoom(interiorRoomKind, false)
      const wallFinishLevel: DrywallFinishLevel = interiorRoomKind === 'garage' ? 2 : finishLevel

      create.push({
        parentId: lvlId,
        node: {
          object: 'node',
          id: nextId('srfwl'),
          type: 'surfaces:wall-finish',
          name: `Interior Drywall & Paint — ${roomLabel}`,
          parentId: lvlId,
          visible: true,
          metadata: {},
          hostWallId: w.id,
          start: [w.start[0], w.start[1]],
          end: [w.end[0], w.end[1]],
          heightM: w.heightM,
          wallThicknessM: w.thicknessM,
          openings: w.openings.map((o) => ({ startU: o.startU, endU: o.endU, sillYM: o.sillYM, headYM: o.headYM })),
          side: w.isExterior ? 'interior' : 'both',
          exteriorNormalSign: w.exteriorNormalSign,
          jobDomain: 'drywall',
          drywallBoard: boardKind,
          drywallSheetSize: '4x8',
          drywallFinishLevel: wallFinishLevel,
          drywallTexture: 'smooth',
          drywallLayers: boardKind === 'fire-rated-type-x-5/8' ? 2 : 1,
          studSpacing,
          includePaint: true,
          paintType: 'interior-latex',
          paintFinish,
          paintTier,
          paintCoats: 2,
          includePrimer: true,
          colorHex: interiorRoomKind === 'bathroom' ? '#f8fafc' : '#f1efe8',
          roomName: roomLabel,
          roomKind: interiorRoomKind,
        },
      })
      wallFinishes += 1
    }

    // 3. Per-Room Floor Finishes (Flooring / Tiling + Ceiling Drywall/Paint) & Countertops
    for (const room of levelRooms) {
      const isWetTile = WET_TILE_ROOMS.has(room.roomKind)
      const floorSpec = defaultFlooringForRoom(room.roomKind)
      const ceilBoard = defaultDrywallBoardForRoom(room.roomKind, true, anatomy.crossTrade.studSpacingIn)

      create.push({
        parentId: lvlId,
        node: {
          object: 'node',
          id: nextId('srffl'),
          type: 'surfaces:floor-finish',
          name: `${room.name} ${isWetTile ? 'Tile' : 'Floor'} & Ceiling`,
          parentId: lvlId,
          visible: true,
          metadata: {},
          roomId: room.id,
          roomName: room.name,
          roomKind: room.roomKind,
          polygon: room.polygon.map((p) => [p[0], p[1]]),
          elevationY: 0.015,
          ceilingHeightM: round2(room.ceilingHeightFt * FEET_TO_METERS),
          jobDomain: isWetTile ? 'tiling' : 'flooring',
          flooringKind: floorSpec.kind,
          installMethod: floorSpec.method,
          flooringPattern: 'straight',
          tileMaterial: room.roomKind === 'bathroom' ? 'porcelain' : 'ceramic',
          tileSize: '12x24',
          tileAreaKind: 'floor',
          tilePattern: 'brick-offset',
          groutKind: 'sanded',
          substrateWood: room.roomKind !== 'garage',
          substrateConcrete: room.roomKind === 'garage',
          includeWaterproofing: room.roomKind === 'bathroom',
          includeCeilingDrywall: true,
          ceilingDrywallBoard: ceilBoard,
          ceilingPaintFinish: 'flat',
          needsLeveling: false,
        },
      })
      floorFinishes += 1

      // Wet shower surround tile in bathrooms
      if (room.roomKind === 'bathroom') {
        const isPrimary = /master|primary|ensuite/i.test(room.name)
        const showerW = 1.52
        const showerD = isPrimary ? 1.07 : 0.91
        const [cx, cz] = room.centroid
        create.push({
          parentId: lvlId,
          node: {
            object: 'node',
            id: nextId('srffl'),
            type: 'surfaces:floor-finish',
            name: `${room.name} Shower Surround Tile`,
            parentId: lvlId,
            visible: true,
            metadata: {},
            roomId: room.id,
            roomName: `${room.name} Shower`,
            roomKind: 'bathroom',
            polygon: [
              [round2(cx - showerW / 2), round2(cz - showerD / 2)],
              [round2(cx + showerW / 2), round2(cz - showerD / 2)],
              [round2(cx + showerW / 2), round2(cz + showerD / 2)],
              [round2(cx - showerW / 2), round2(cz + showerD / 2)],
            ],
            elevationY: 0.02,
            ceilingHeightM: 2.13,
            jobDomain: 'tiling',
            tileMaterial: 'ceramic',
            tileSize: 'subway-3x6',
            tileAreaKind: 'shower-surround',
            tilePattern: 'brick-offset',
            groutKind: 'unsanded',
            substrateWood: false,
            includeWaterproofing: true,
            includeCeilingDrywall: false,
            explicitAreaSqft: isPrimary ? 60 : 45,
          },
        })
        floorFinishes += 1
      }

      // Kitchen & Bathroom Granite/Marble Countertops
      if (includeCountertops && (room.roomKind === 'kitchen' || room.roomKind === 'bathroom')) {
        const [cx, cz] = room.centroid
        const isKitchen = room.roomKind === 'kitchen'
        const slabKind: StoneSlabKind = isKitchen ? counterMaterial : 'marble-carrara-polished'
        const lenM = isKitchen ? Math.min(3.6, Math.max(2.1, Math.sqrt(room.floorAreaSqft) * 0.28)) : /master|primary/i.test(room.name) ? 1.52 : 0.92
        const depthM = isKitchen ? 0.65 : 0.56
        create.push({
          parentId: lvlId,
          node: {
            object: 'node',
            id: nextId('srfsl'),
            type: 'surfaces:counter-slab',
            name: isKitchen ? `${room.name} ${kitchenSlabDisplayLabel(slabKind)} Countertop` : `${room.name} Marble Vanity Top`,
            parentId: lvlId,
            visible: true,
            metadata: {},
            position: [round2(cx), 0.914, round2(cz)],
            rotation: 0,
            roomName: room.name,
            application: isKitchen ? 'kitchen-counter' : 'vanity',
            slabKind,
            thicknessCm: 3,
            lengthM: round2(lenM),
            depthM: round2(depthM),
            edgeProfile: 'eased',
            cutoutCount: isKitchen ? 2 : 1,
            overhangIn: isKitchen ? 1.5 : 1.0,
            hasSupportBrackets: true,
            sealed: true,
            includeBacksplash: isKitchen,
          },
        })
        counterSlabs += 1
      }
    }

    // 4. Roof Finishes (reads exact 7-type roof shell planes from `pascal-mep-kernel`)
    for (const rp of levelRoofs) {
      const effectiveRoofKind: RoofingKind =
        rp.roofType === 'flat' || rp.riseOver12 < 2 ? 'tpo-flat-membrane' : roofMaterial
      create.push({
        parentId: lvlId,
        node: {
          object: 'node',
          id: nextId('srfrf'),
          type: 'surfaces:roof-finish',
          name: `Roof Finish (${rp.roofType} ${rp.riseOver12}:12)`,
          parentId: lvlId,
          visible: true,
          metadata: {},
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
          includeIceShield: zoneSpec.requiresIceShield || rp.valleyLf > 0,
          includeDripEdge: true,
          includeRidgeVent: rp.roofType !== 'flat' && rp.roofType !== 'shed' && rp.roofType !== 'conical',
          hasSoffitIntake: rp.roofType !== 'flat',
          includeSoffitFascia: rp.roofType !== 'flat',
          soffitFasciaKind: 'vinyl-vented-soffit',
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
      const isPool = /\b(pool|piscine|swimming|spa|hot\s*tub|plunge)\b/i.test(oz.name)
      if (isPool) {
        create.push({
          parentId: lvlId,
          node: {
            object: 'node',
            id: nextId('srffl'),
            type: 'surfaces:floor-finish',
            name: `${oz.name} Surfaces (Plaster, Glass Waterline Tile & Travertine Coping)`,
            parentId: lvlId,
            visible: true,
            metadata: {},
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
        continue
      }
      const isDeck = /deck|porch|balcony|veranda/i.test(oz.name)
      create.push({
        parentId: lvlId,
        node: {
          object: 'node',
          id: nextId('srffl'),
          type: 'surfaces:floor-finish',
          name: `${oz.name} (${isDeck ? 'Composite Deck' : 'Exterior Pavers'})`,
          parentId: lvlId,
          visible: true,
          metadata: {},
          roomId: oz.id,
          roomName: oz.name,
          roomKind: 'exterior',
          polygon: oz.polygon.map((p) => [p[0], p[1]]),
          elevationY: 0.02,
          ceilingHeightM: 2.74,
          jobDomain: 'decking',
          deckingKind: isDeck ? 'composite-trex' : 'porcelain-exterior-paver',
          includeCeilingDrywall: false,
          includeTrimPackage: false,
        },
      })
      floorFinishes += 1
    }
  }

  return {
    deleteIds,
    create,
    summary: `Auto-populated surfaces package (${climateZone}): ${assemblies} assembly, ${wallFinishes} wall finishes, ${floorFinishes} floor/tile/ceiling jobs, ${roofFinishes} roof jobs, ${counterSlabs} stone slab countertops.`,
    counts: {
      assemblies,
      wallFinishes,
      floorFinishes,
      roofFinishes,
      counterSlabs,
    },
  }
}
