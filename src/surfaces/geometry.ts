/**
 * Spatial Anatomy Adapter (`src/surfaces/geometry.ts`).
 *
 * Consumes `@kruschdev/pascal-mep-kernel/anatomy` (`compileBuildingAnatomy`) to extract:
 * - Exterior vs interior wall classification (via concave footprint normal probing)
 * - Exact net wall areas after door/window deductions, opening counts, opening perimeters, and corner counts
 * - Room polygons, floor/ceiling areas, perimeters, and multilingual room types
 * - 7-type canonical roof shell geometry (flat/shed/gable/hip/dutch/mansard/conical -> true pitched area,
 *   eave LF, rake LF, ridge/hip LF, valley LF, and wall-flashing LF)
 * - Cross-trade interop context from Structural (`studSpacingIn`), Plumbing (vent stacks -> roof pipe boots),
 *   and Electrical (exterior wall boxes -> air-sealing gaskets).
 *
 * Pure framework-free TypeScript: zero `three`, `react`, `@pascal-app/*`, `next`, or `node:*`.
 */

import {
  type CanonicalRoofSegment,
  type CanonicalWall,
  belongsToLevel,
  compileBuildingAnatomy,
  polygonArea2D,
  resolveNodeLevelId,
} from '@kruschdev/pascal-mep-kernel/anatomy'
import {
  METERS_TO_FEET,
  type RoomKind,
  SQM_TO_SQFT,
  type SceneNodeLike,
  type Vec2,
  classifyRoomKind,
  pitchMultiplierFromDeg,
  riseOver12FromDeg,
  round2,
} from './tables'

export type WallOpeningCutout = {
  readonly id: string
  readonly kind: 'door' | 'window'
  readonly startU: number
  readonly endU: number
  readonly sillYM: number
  readonly headYM: number
}

export type SurfaceWallAnalysis = {
  readonly id: string
  readonly levelId: string | null
  readonly start: Vec2
  readonly end: Vec2
  readonly lengthM: number
  readonly lengthFt: number
  readonly heightM: number
  readonly heightFt: number
  readonly thicknessM: number
  readonly ux: number
  readonly uz: number
  readonly nx: number
  readonly nz: number
  /** Whether the wall separates conditioned interior from exterior (at least one face faces outside). */
  readonly isExterior: boolean
  /** Normal sign pointing toward exterior (+1 along `(nx, nz)` or -1 along `(-nx, -nz)`), or `0` for interior partitions. */
  readonly exteriorNormalSign: -1 | 0 | 1
  readonly grossAreaSqft: number
  readonly openingAreaSqft: number
  readonly netAreaSqft: number
  readonly openingCount: number
  readonly doorCount: number
  readonly windowCount: number
  readonly openingPerimeterLf: number
  /** Exact wall-local opening cutouts for 3D punched surface geometry. */
  readonly openings: readonly WallOpeningCutout[]
  /** Nearest room on the positive-normal interior side (if any). */
  readonly leftRoomId: string | null
  readonly leftRoomName: string | null
  readonly leftRoomKind: RoomKind
  /** Nearest room on the negative-normal interior side (if any). */
  readonly rightRoomId: string | null
  readonly rightRoomName: string | null
  readonly rightRoomKind: RoomKind
}

export type SurfaceRoomAnalysis = {
  readonly id: string
  readonly levelId: string | null
  readonly name: string
  readonly roomKind: RoomKind
  readonly polygon: readonly Vec2[]
  readonly centroid: Vec2
  readonly floorAreaSqft: number
  readonly ceilingAreaSqft: number
  readonly perimeterLf: number
  readonly ceilingHeightFt: number
  readonly grossWallAreaSqft: number
  readonly netWallAreaSqft: number
  readonly openingCount: number
  readonly doorCount: number
  readonly cornerCount: number
  readonly isOutdoor: boolean
}

export type SurfaceRoofPlaneAnalysis = {
  readonly id: string
  readonly levelId: string | null
  readonly roofType: CanonicalRoofSegment['roofType']
  readonly cx: number
  readonly cz: number
  readonly eaveY: number
  readonly peakY: number
  readonly widthM: number
  readonly depthM: number
  readonly yaw: number
  readonly pitchDeg: number
  readonly riseOver12: number
  readonly pitchMultiplier: number
  readonly flatAreaSqft: number
  readonly pitchedAreaSqft: number
  readonly eaveLf: number
  readonly rakeLf: number
  readonly ridgeLf: number
  readonly hipLf: number
  readonly ridgeHipLf: number
  readonly valleyLf: number
  readonly wallFlashingLf: number
}

export type CrossTradeSurfaceContext = {
  readonly studSpacingIn: 16 | 24
  readonly exteriorStudDepth: '2x4' | '2x6'
  readonly plumbingVentStackCount: number
  readonly exteriorElectricalBoxCount: number
  readonly hasStructuralAssembly: boolean
}

export type BuildingSurfaceAnatomy = {
  readonly levelIds: readonly string[]
  readonly walls: readonly SurfaceWallAnalysis[]
  readonly rooms: readonly SurfaceRoomAnalysis[]
  readonly roofPlanes: readonly SurfaceRoofPlaneAnalysis[]
  readonly crossTrade: CrossTradeSurfaceContext
  readonly totalExteriorWallNetSqft: number
  readonly totalInteriorWallNetSqft: number
  readonly totalConditionedFloorSqft: number
  readonly totalExteriorPerimeterLf: number
  readonly totalExteriorCorners: number
  readonly totalRoofPitchedSqft: number
}

function polygonPerimeterM(poly: readonly Vec2[]): number {
  if (poly.length < 2) return 0
  let sum = 0
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!
    const b = poly[(i + 1) % poly.length]!
    sum += Math.hypot(b[0] - a[0], b[1] - a[1])
  }
  return sum
}

function pointInPoly2D(px: number, pz: number, poly: readonly Vec2[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i]![0]
    const zi = poly[i]![1]
    const xj = poly[j]![0]
    const zj = poly[j]![1]
    const intersect = zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi
    if (intersect) inside = !inside
  }
  return inside
}

function analyzeRoofSegment(seg: CanonicalRoofSegment, hostLevelId?: string | null): SurfaceRoofPlaneAnalysis {
  const widthFt = seg.effWidth * METERS_TO_FEET
  const depthFt = seg.effDepth * METERS_TO_FEET
  const flatAreaSqft =
    seg.roofType === 'conical'
      ? round2(Math.max(1, Math.PI * (widthFt / 2) * (depthFt / 2)))
      : round2(Math.max(1, widthFt * depthFt))
  const pitchMult = seg.roofType === 'flat' || seg.pitchDeg <= 0.1 ? 1.0 : pitchMultiplierFromDeg(seg.pitchDeg)
  const riseOver12 = seg.roofType === 'flat' ? 0 : riseOver12FromDeg(seg.pitchDeg)
  const pitchedAreaSqft = round2(flatAreaSqft * pitchMult)

  let eaveLf = 0
  let rakeLf = 0
  let ridgeLf = 0
  let hipLf = 0
  let ridgeHipLf = 0
  const valleyLf = 0
  let wallFlashingLf = 0

  switch (seg.roofType) {
    case 'flat':
      eaveLf = round2(2 * (widthFt + depthFt))
      break
    case 'shed':
      eaveLf = round2(widthFt)
      rakeLf = round2(2 * depthFt * pitchMult)
      wallFlashingLf = round2(widthFt)
      break
    case 'gable':
      eaveLf = round2(2 * widthFt)
      rakeLf = round2(2 * depthFt * pitchMult)
      ridgeLf = round2(widthFt)
      ridgeHipLf = ridgeLf
      break
    case 'hip':
    case 'dutch':
    case 'mansard': {
      eaveLf = round2(2 * (widthFt + depthFt))
      const shortSide = Math.min(widthFt, depthFt)
      const longSide = Math.max(widthFt, depthFt)
      ridgeLf = round2(longSide - shortSide)
      const hipRun = (shortSide / 2) * Math.SQRT2
      const hipLen = Math.hypot(hipRun, (shortSide / 2) * (riseOver12 / 12))
      hipLf = round2(4 * hipLen)
      ridgeHipLf = round2(ridgeLf + hipLf)
      break
    }
    case 'conical': {
      const r = Math.max(widthFt, depthFt) / 2
      eaveLf = round2(2 * Math.PI * r)
      const slant = Math.hypot(r, r * (riseOver12 / 12))
      hipLf = round2(slant * 2)
      ridgeHipLf = hipLf
      break
    }
  }

  return {
    id: seg.id,
    levelId: hostLevelId !== undefined ? hostLevelId : seg.levelId,
    roofType: seg.roofType,
    cx: seg.cx,
    cz: seg.cz,
    eaveY: seg.eaveY,
    peakY: seg.peakY,
    widthM: seg.effWidth,
    depthM: seg.effDepth,
    yaw: seg.effYaw,
    pitchDeg: round2(seg.pitchDeg),
    riseOver12,
    pitchMultiplier: pitchMult,
    flatAreaSqft,
    pitchedAreaSqft,
    eaveLf,
    rakeLf,
    ridgeLf,
    hipLf,
    ridgeHipLf,
    valleyLf,
    wallFlashingLf,
  }
}

export function resolveBuildingId(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  startId?: string | null,
): string | null {
  if (!startId || !Object.hasOwn(nodes, startId)) return null
  let cur: SceneNodeLike | undefined = nodes[startId]
  const visited = new Set<string>()
  while (cur && !visited.has(cur.id)) {
    visited.add(cur.id)
    if (cur.type === 'building') return cur.id
    cur =
      typeof cur.parentId === 'string' && cur.parentId && Object.hasOwn(nodes, cur.parentId)
        ? nodes[cur.parentId]
        : undefined
  }
  return null
}

function detectCrossTradeContext(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  levelIdFilter?: string | null,
  primaryLevelId?: string | null,
): CrossTradeSurfaceContext {
  let studSpacingIn: 16 | 24 = 16
  let exteriorStudDepth: '2x4' | '2x6' = '2x6'
  let plumbingVentStackCount = 0
  let exteriorElectricalBoxCount = 0
  const structuralAssemblies: SceneNodeLike[] = []

  for (const n of Object.values(nodes)) {
    if (n.visible === false) continue
    if (n.type === 'structural:assembly') {
      structuralAssemblies.push(n)
    } else if (n.type === 'plumbing:pipe-run') {
      const sys = String(n.system ?? '').toLowerCase()
      if (sys.includes('vent')) plumbingVentStackCount += 1
    } else if (n.type === 'electrical:device') {
      const kind = String(n.deviceKind ?? '').toLowerCase()
      if (kind.includes('receptacle') || kind.includes('switch') || kind.includes('outlet')) {
        exteriorElectricalBoxCount += 1
      }
    }
  }

  const hasStructuralAssembly = structuralAssemblies.length > 0
  if (hasStructuralAssembly) {
    let preferredAssemblies: SceneNodeLike[] = []
    if (levelIdFilter) {
      preferredAssemblies = structuralAssemblies.filter((n) => belongsToLevel(nodes, n, levelIdFilter))
      if (preferredAssemblies.length === 0) {
        const targetBldgId = resolveBuildingId(nodes, levelIdFilter)
        if (targetBldgId) {
          preferredAssemblies = structuralAssemblies.filter((n) => resolveBuildingId(nodes, n.id) === targetBldgId)
        }
      }
    } else if (structuralAssemblies.length > 1) {
      const nonGarageBldgAssemblies = structuralAssemblies.filter((n) => {
        const bId = resolveBuildingId(nodes, n.id)
        if (!bId) return false
        const bName = String(nodes[bId]?.name ?? '')
        return !/\b(garage|carport|shed|outbuilding|accessory)\b/i.test(bName)
      })
      if (nonGarageBldgAssemblies.length > 0) {
        preferredAssemblies = nonGarageBldgAssemblies
      } else if (primaryLevelId) {
        const primaryBldgId = resolveBuildingId(nodes, primaryLevelId)
        if (primaryBldgId) {
          preferredAssemblies = structuralAssemblies.filter((n) => resolveBuildingId(nodes, n.id) === primaryBldgId)
        }
      }
    }
    const effectiveAssemblies = preferredAssemblies.length > 0 ? preferredAssemblies : structuralAssemblies
    for (const n of effectiveAssemblies) {
      if (n.studSpacingIn === 24) studSpacingIn = 24
      else if (n.studSpacingIn === 16) studSpacingIn = 16
      if (n.studSize === '2x4') exteriorStudDepth = '2x4'
      else if (n.studSize === '2x6') exteriorStudDepth = '2x6'
    }
  }

  // Approximate ~35% of electrical wall boxes sit on exterior envelope walls when not explicitly tagged
  const estimatedExteriorBoxes = exteriorElectricalBoxCount > 0 ? Math.max(4, Math.ceil(exteriorElectricalBoxCount * 0.35)) : 0

  return {
    studSpacingIn,
    exteriorStudDepth,
    plumbingVentStackCount,
    exteriorElectricalBoxCount: estimatedExteriorBoxes,
    hasStructuralAssembly,
  }
}

function countWallCorners(walls: readonly SurfaceWallAnalysis[]): number {
  const endpoints = new Map<string, number>()
  const key = (lvl: string | null, x: number, z: number) => `${lvl ?? ''}:${Math.round(x * 10)}:${Math.round(z * 10)}`
  for (const w of walls) {
    if (!w.isExterior) continue
    const k1 = key(w.levelId, w.start[0], w.start[1])
    const k2 = key(w.levelId, w.end[0], w.end[1])
    endpoints.set(k1, (endpoints.get(k1) ?? 0) + 1)
    endpoints.set(k2, (endpoints.get(k2) ?? 0) + 1)
  }
  let corners = 0
  for (const count of endpoints.values()) {
    if (count >= 2) corners += 1
  }
  return corners > 0 ? corners : walls.some((w) => w.isExterior) ? 4 : 0
}

/**
 * Compile full building surface geometry & cross-trade context from a Pascal scene graph.
 */
export function extractBuildingSurfaceAnatomy(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  targetLevelId?: string | null,
): BuildingSurfaceAnatomy {
  const anatomy = compileBuildingAnatomy(nodes)
  // Pre-collect roof segment IDs adopted onto any walled level across the building BEFORE filtering
  // `levelIds` to `targetLevelId`, so calling `extractBuildingSurfaceAnatomy(nodes, 'lvlRoof')` on a
  // wall-less roof level never emits duplicate un-adopted roof planes already owned by a walled story.
  const adoptedRoofOwnerBySegId = new Map<string, string>()
  for (const bldgLvlId of anatomy.levelIds) {
    for (const seg of anatomy.getRoofShell(bldgLvlId).segments) {
      if (seg.adoptedFromWallLessLevel) {
        adoptedRoofOwnerBySegId.set(seg.id, bldgLvlId)
      }
    }
  }

  const levelIds =
    targetLevelId !== undefined && targetLevelId !== null
      ? [targetLevelId]
      : anatomy.levelIds.length > 0
        ? anatomy.levelIds
        : [null]

  const walls: SurfaceWallAnalysis[] = []
  const rooms: SurfaceRoomAnalysis[] = []
  const roofPlanes: SurfaceRoofPlaneAnalysis[] = []
  const seenRoofIds = new Set<string>()

  for (const lvlId of levelIds) {
    const levelHeightM = anatomy.getLevelHeightM(lvlId)
    const fp = anatomy.getFootprint(lvlId)
    const canonicalWalls: readonly CanonicalWall[] = anatomy.getWalls(lvlId)

    // Rooms on this level
    const levelRooms: SurfaceRoomAnalysis[] = []
    for (const rp of fp.roomPolygons) {
      const roomKind = classifyRoomKind(rp.name, rp.rawCategory)
      const isOutdoor = roomKind === 'exterior'
      const perimFt = round2(polygonPerimeterM(rp.polygon) * METERS_TO_FEET)
      const ceilHFt = round2(levelHeightM * METERS_TO_FEET)
      const grossWallSqft = round2(perimFt * ceilHFt)
      const corners = Math.max(4, rp.polygon.length)
      const room: SurfaceRoomAnalysis = {
        id: rp.id,
        levelId: lvlId,
        name: rp.name || 'Room',
        roomKind,
        polygon: rp.polygon,
        centroid: rp.centroid,
        floorAreaSqft: round2(rp.areaSqFt),
        ceilingAreaSqft: isOutdoor ? 0 : round2(rp.areaSqFt),
        perimeterLf: perimFt,
        ceilingHeightFt: ceilHFt,
        grossWallAreaSqft: grossWallSqft,
        netWallAreaSqft: grossWallSqft,
        openingCount: 0,
        doorCount: 0,
        cornerCount: corners,
        isOutdoor,
      }
      levelRooms.push(room)
    }

    // Fallback: if scene has slabs/bounded faces but zero explicit room/zone polygons, synthesize from bounded faces
    if (levelRooms.length === 0 && fp.boundedFaces.length > 0) {
      fp.boundedFaces.forEach((face, idx) => {
        const areaSqM = Math.abs(polygonArea2D(face))
        if (areaSqM < 1.0) return
        let cx = 0
        let cz = 0
        for (const p of face) {
          cx += p[0]
          cz += p[1]
        }
        cx /= face.length
        cz /= face.length
        const perimFt = round2(polygonPerimeterM(face) * METERS_TO_FEET)
        const ceilHFt = round2(levelHeightM * METERS_TO_FEET)
        const areaSqft = round2(areaSqM * SQM_TO_SQFT)
        levelRooms.push({
          id: `face_${lvlId ?? 'all'}_${idx + 1}`,
          levelId: lvlId,
          name: `Room ${idx + 1}`,
          roomKind: 'living',
          polygon: face,
          centroid: [cx, cz],
          floorAreaSqft: areaSqft,
          ceilingAreaSqft: areaSqft,
          perimeterLf: perimFt,
          ceilingHeightFt: ceilHFt,
          grossWallAreaSqft: round2(perimFt * ceilHFt),
          netWallAreaSqft: round2(perimFt * ceilHFt),
          openingCount: 0,
          doorCount: 0,
          cornerCount: Math.max(4, face.length),
          isOutdoor: false,
        })
      })
    }

    const roomOpeningArea = new Map<string, number>()
    const roomOpeningCount = new Map<string, number>()
    const roomDoorCount = new Map<string, number>()

    const findRoomAt = (px: number, pz: number): SurfaceRoomAnalysis | null => {
      for (const r of levelRooms) {
        if (!r.isOutdoor && pointInPoly2D(px, pz, r.polygon)) return r
      }
      return null
    }

    for (const w of canonicalWalls) {
      const midX = (w.start[0] + w.end[0]) / 2
      const midZ = (w.start[1] + w.end[1]) / 2
      const probeDist = Math.max(0.22, w.thicknessM / 2 + 0.18)
      const posX = midX + w.nx * probeDist
      const posZ = midZ + w.nz * probeDist
      const negX = midX - w.nx * probeDist
      const negZ = midZ - w.nz * probeDist

      const posInside = fp.isPointInside(posX, posZ, { precedence: 'wall-first' })
      const negInside = fp.isPointInside(negX, negZ, { precedence: 'wall-first' })
      const isExterior = posInside !== negInside || (!posInside && !negInside)
      const exteriorNormalSign: -1 | 0 | 1 = !isExterior ? 0 : !posInside ? 1 : -1

      const leftRoom = findRoomAt(posX, posZ)
      const rightRoom = findRoomAt(negX, negZ)

      const lengthFt = round2(w.lengthM * METERS_TO_FEET)
      const heightFt = round2(w.heightM * METERS_TO_FEET)
      const grossAreaSqft = round2(lengthFt * heightFt)

      let openingAreaSqft = 0
      let openingPerimeterLf = 0
      let doorCount = 0
      let windowCount = 0

      const openings: WallOpeningCutout[] = []
      for (const op of w.openings) {
        const ow = op.widthM * METERS_TO_FEET
        const oh = op.heightM * METERS_TO_FEET
        openingAreaSqft += ow * oh
        openingPerimeterLf += op.kind === 'door' ? ow + 2 * oh : 2 * (ow + oh)
        if (op.kind === 'door') doorCount += 1
        else windowCount += 1
        openings.push({
          id: op.id,
          kind: op.kind,
          startU: round2(op.startU),
          endU: round2(op.endU),
          sillYM: round2(op.rawSillYM),
          headYM: round2(op.headYM),
        })
      }

      openingAreaSqft = round2(openingAreaSqft)
      openingPerimeterLf = round2(openingPerimeterLf)
      const netAreaSqft = round2(Math.max(0, grossAreaSqft - openingAreaSqft))

      // Attribute opening deductions to adjacent interior room(s) (deduplicated for interior stub/wing walls)
      const uniqueAdjRooms =
        leftRoom && rightRoom && leftRoom.id === rightRoom.id ? [leftRoom] : [leftRoom, rightRoom]
      for (const adj of uniqueAdjRooms) {
        if (!adj) continue
        roomOpeningArea.set(adj.id, (roomOpeningArea.get(adj.id) ?? 0) + openingAreaSqft)
        roomOpeningCount.set(adj.id, (roomOpeningCount.get(adj.id) ?? 0) + w.openings.length)
        roomDoorCount.set(adj.id, (roomDoorCount.get(adj.id) ?? 0) + doorCount)
      }

      walls.push({
        id: w.id,
        levelId: lvlId,
        start: w.start,
        end: w.end,
        lengthM: w.lengthM,
        lengthFt,
        heightM: w.heightM,
        heightFt,
        thicknessM: w.thicknessM,
        ux: w.ux,
        uz: w.uz,
        nx: w.nx,
        nz: w.nz,
        isExterior,
        exteriorNormalSign,
        grossAreaSqft,
        openingAreaSqft,
        netAreaSqft,
        openingCount: w.openings.length,
        doorCount,
        windowCount,
        openingPerimeterLf,
        openings,
        leftRoomId: leftRoom?.id ?? null,
        leftRoomName: leftRoom?.name ?? null,
        leftRoomKind: leftRoom?.roomKind ?? 'other',
        rightRoomId: rightRoom?.id ?? null,
        rightRoomName: rightRoom?.name ?? null,
        rightRoomKind: rightRoom?.roomKind ?? 'other',
      })
    }

    // Finalize net wall areas on rooms
    for (const r of levelRooms) {
      const ded = roomOpeningArea.get(r.id) ?? 0
      rooms.push({
        ...r,
        netWallAreaSqft: round2(Math.max(0, r.grossWallAreaSqft - ded)),
        openingCount: roomOpeningCount.get(r.id) ?? 0,
        doorCount: roomDoorCount.get(r.id) ?? 0,
      })
    }

    // Roof shell on this level (`anatomy.getRoofShell(lvlId)` adopts roofs from wall-less roof levels onto `lvlId`)
    const roofShell = anatomy.getRoofShell(lvlId)
    for (const seg of roofShell.segments) {
      const adoptedOwner = adoptedRoofOwnerBySegId.get(seg.id)
      if (adoptedOwner !== undefined && adoptedOwner !== lvlId) {
        continue
      }
      if (seenRoofIds.has(seg.id)) {
        if (seg.adoptedFromWallLessLevel) {
          const prevIdx = roofPlanes.findIndex((rp) => rp.id === seg.id)
          if (prevIdx >= 0) {
            roofPlanes[prevIdx] = analyzeRoofSegment(seg, lvlId)
          }
        }
        continue
      }
      seenRoofIds.add(seg.id)
      roofPlanes.push(analyzeRoofSegment(seg, lvlId))
    }

    // Fallback for standalone childless `type === 'roof'` nodes with direct dimensions
    const hasChildSegment = new Set<string>()
    for (const n of Object.values(nodes)) {
      if (n.type === 'roof-segment' && typeof n.parentId === 'string') {
        hasChildSegment.add(n.parentId)
      }
    }
    const topLevelId = anatomy.levelIds[anatomy.levelIds.length - 1] ?? levelIds[levelIds.length - 1] ?? null
    for (const n of Object.values(nodes)) {
      if (n.type !== 'roof' || n.visible === false) continue
      if (seenRoofIds.has(n.id) || hasChildSegment.has(n.id)) continue
      const roofLvl = resolveNodeLevelId(nodes, n)
      if (lvlId !== null && !belongsToLevel(nodes, n, lvlId)) {
        // Preserve building-level/orphan childless roofs (parentId: null or building) on the top level
        if (!(roofLvl === null && lvlId === topLevelId)) continue
      }
      const w = typeof n.width === 'number' && Number.isFinite(n.width) && n.width > 0.2 ? n.width : 0
      const d = typeof n.depth === 'number' && Number.isFinite(n.depth) && n.depth > 0.2 ? n.depth : 0
      if (w <= 0 || d <= 0) continue
      const pos = Array.isArray(n.position) ? n.position : [0, levelHeightM, 0]
      const rawType = typeof n.roofType === 'string' ? n.roofType.toLowerCase() : 'gable'
      const roofType = (
        ['flat', 'shed', 'gable', 'hip', 'dutch', 'mansard', 'conical'].includes(rawType) ? rawType : 'gable'
      ) as CanonicalRoofSegment['roofType']
      const pitchDeg =
        roofType === 'flat'
          ? 0
          : typeof n.pitch === 'number' && Number.isFinite(n.pitch)
            ? Math.max(0, Math.min(65, n.pitch))
            : 26.57
      const pitchRad = (pitchDeg * Math.PI) / 180
      const yaw = typeof n.rotation === 'number' && Number.isFinite(n.rotation) ? n.rotation : 0
      const cx = typeof pos[0] === 'number' && Number.isFinite(pos[0]) ? pos[0] : 0
      const eaveY = typeof pos[1] === 'number' && Number.isFinite(pos[1]) ? pos[1] : levelHeightM
      const cz = typeof pos[2] === 'number' && Number.isFinite(pos[2]) ? pos[2] : 0
      seenRoofIds.add(n.id)
      roofPlanes.push(
        analyzeRoofSegment({
          id: n.id,
          levelId: lvlId,
          adoptedFromWallLessLevel: false,
          cx,
          cz,
          eaveY,
          width: w,
          depth: d,
          wallHeightM: levelHeightM,
          pitchDeg,
          pitchRad,
          roofType,
          yaw,
          cos: Math.cos(yaw),
          sin: Math.sin(yaw),
          effWidth: w,
          effDepth: d,
          effYaw: yaw,
          effCos: Math.cos(yaw),
          effSin: Math.sin(yaw),
          peakY: eaveY + (roofType === 'shed' ? d : d / 2) * Math.tan(pitchRad),
          overhangM: 0.35,
        }),
      )
    }
  }

  const crossTrade = detectCrossTradeContext(nodes, targetLevelId, anatomy.levelIds[0] ?? null)

  const totalExteriorWallNetSqft = round2(
    walls.filter((w) => w.isExterior).reduce((s, w) => s + w.netAreaSqft, 0),
  )
  // Interior partitions have 2 drywall/paint faces; exterior walls have 1 interior face
  const totalInteriorWallNetSqft = round2(
    walls.reduce((s, w) => s + (w.isExterior ? w.netAreaSqft : w.netAreaSqft * 2), 0),
  )
  const totalConditionedFloorSqft = round2(
    rooms.filter((r) => !r.isOutdoor && r.roomKind !== 'garage').reduce((s, r) => s + r.floorAreaSqft, 0),
  )
  const totalExteriorPerimeterLf = round2(
    walls.filter((w) => w.isExterior).reduce((s, w) => s + w.lengthFt, 0),
  )
  const totalExteriorCorners = countWallCorners(walls)
  const totalRoofPitchedSqft = round2(roofPlanes.reduce((s, rp) => s + rp.pitchedAreaSqft, 0))

  return {
    levelIds: anatomy.levelIds,
    walls,
    rooms,
    roofPlanes,
    crossTrade,
    totalExteriorWallNetSqft,
    totalInteriorWallNetSqft,
    totalConditionedFloorSqft,
    totalExteriorPerimeterLf,
    totalExteriorCorners,
    totalRoofPitchedSqft,
  }
}

export { belongsToLevel, resolveNodeLevelId }
