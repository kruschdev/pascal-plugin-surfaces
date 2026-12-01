/**
 * Procedural 3D CAD Surface & Multi-Layer Cutaway Builders (`src/cad/surfaces-geometry.ts`).
 *
 * Pure Three.js + domain types: zero React, `@pascal-app/editor`, `@pascal-app/viewer`, or `next`.
 */

import {
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  Path,
  Shape,
  ShapeUtils,
  Vector2,
} from 'three'
import {
  type SiteGradeSpec,
  pointInOrOnSimplePolygon2D,
  sampleSiteGradeElevation,
  sampleWallGradeProfile,
} from '../surfaces/site-grade'
import {
  type CeilingSystemKind,
  type CounterEdgeProfile,
  type DeckingKind,
  type DrywallBoardKind,
  type FlooringKind,
  type InsulationKind,
  type PaintFinish,
  type PlasterKind,
  type RoofingKind,
  type SheathingKind,
  type SidingKind,
  type StoneSlabKind,
  type StoneVeneerKind,
  type TileAreaKind,
  type TileMaterialKind,
  type TrimPackageKind,
  type Vec2,
  type WallGradeProfilePoint,
  type WallPanelingKind,
} from '../surfaces/tables'
import { createSurfacesMaterialPool } from './materials'

function safeNum(v: number | undefined, fallback: number, min = -Infinity, max = Infinity): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback
  return Math.max(min, Math.min(max, n))
}

export type WallOpeningHole = {
  readonly startU: number
  readonly endU: number
  readonly sillYM: number
  readonly headYM: number
}

export type WallSurfaceCadParams = {
  readonly start: Vec2
  readonly end: Vec2
  readonly heightM: number
  readonly wallThicknessM?: number
  readonly openings?: readonly WallOpeningHole[]
  readonly side: 'interior' | 'exterior' | 'both'
  readonly exteriorNormalSign?: -1 | 0 | 1
  readonly jobDomain: string
  readonly drywallBoard?: DrywallBoardKind
  readonly paintFinish?: PaintFinish
  readonly colorHex?: string
  readonly sheathingKind?: SheathingKind
  readonly sidingKind?: SidingKind
  readonly stoneVeneerKind?: StoneVeneerKind
  readonly includeWeepScreed?: boolean
  readonly tileMaterial?: TileMaterialKind
  readonly panelingKind?: WallPanelingKind
  readonly plasterKind?: PlasterKind
  readonly trimPackage?: TrimPackageKind
  /** Optional sloped or stepped bottom grade contour along wall distance `u` (meters). */
  readonly gradeProfile?: readonly WallGradeProfilePoint[]
}

type WallRectHole = { u0: number; u1: number; y0: number; y1: number }

function resolveDisjointWallHoles(
  lenM: number,
  heightM: number,
  openings?: readonly WallOpeningHole[],
): WallRectHole[] {
  const margin = 0.02
  const raw: WallRectHole[] = []
  for (const op of openings ?? []) {
    const rawU0 = safeNum(op.startU, 0, margin, lenM - margin)
    const rawU1 = safeNum(op.endU, 0, margin, lenM - margin)
    const u0 = Math.min(rawU0, rawU1)
    const u1 = Math.max(rawU0, rawU1)
    const rawY0 = safeNum(op.sillYM, 0, margin, heightM - margin)
    const rawY1 = safeNum(op.headYM, 0, margin, heightM - margin)
    const y0 = Math.min(rawY0, rawY1)
    const y1 = Math.max(rawY0, rawY1)
    if (u1 - u0 >= 0.15 && y1 - y0 >= 0.15) {
      raw.push({ u0, u1, y0, y1 })
    }
  }
  if (raw.length <= 1) return raw

  // Transitive fixed-point merge of overlapping/touching rectangles so Three.js Shape.holes are guaranteed disjoint
  const pad = 0.015
  const merged: WallRectHole[] = raw.map((r) => ({ ...r }))
  let changed = true
  while (changed) {
    changed = false
    for (let i = 0; i < merged.length; i++) {
      const a = merged[i]!
      for (let j = i + 1; j < merged.length; j++) {
        const b = merged[j]!
        const overlapU = a.u0 <= b.u1 + pad && a.u1 >= b.u0 - pad
        const overlapY = a.y0 <= b.y1 + pad && a.y1 >= b.y0 - pad
        if (overlapU && overlapY) {
          a.u0 = Math.min(a.u0, b.u0)
          a.u1 = Math.max(a.u1, b.u1)
          a.y0 = Math.min(a.y0, b.y0)
          a.y1 = Math.max(a.y1, b.y1)
          merged.splice(j, 1)
          changed = true
          break
        }
      }
      if (changed) break
    }
  }
  merged.sort((a, b) => a.u0 - b.u0 || a.y0 - b.y0)
  return merged
}

function applyWorldMeterBoxUvs(geo: BoxGeometry, widthM: number, heightM: number, depthM: number): BoxGeometry {
  const uv = geo.attributes.uv
  const normal = geo.attributes.normal
  if (!uv || !normal) return geo
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(normal.getX(i))
    const ny = Math.abs(normal.getY(i))
    const u = uv.getX(i)
    const v = uv.getY(i)
    if (ny > 0.5) {
      // Top / bottom faces (roof slabs, horizontal surfaces)
      uv.setXY(i, u * widthM, v * depthM)
    } else if (nx > 0.5) {
      // Side edges
      uv.setXY(i, u * depthM, v * heightM)
    } else {
      // Front / back faces (wall faces)
      uv.setXY(i, u * widthM, v * heightM)
    }
  }
  uv.needsUpdate = true
  return geo
}

function sampleContourBy(pts: ReadonlyArray<{ u: number; by: number }>, u: number): number {
  if (pts.length === 0) return 0
  if (u <= pts[0]!.u) return pts[0]!.by
  const last = pts[pts.length - 1]!
  if (u >= last.u) return last.by
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!
    const b = pts[i + 1]!
    if (u >= a.u && u <= b.u) {
      const span = b.u - a.u
      const t = span > 1e-9 ? (u - a.u) / span : 0
      return a.by + (b.by - a.by) * t
    }
  }
  return last.by
}

function createPunchedWallSkinGeometry(
  lenM: number,
  heightM: number,
  skinT: number,
  openings?: readonly WallOpeningHole[],
  gradeProfile?: readonly WallGradeProfilePoint[],
): ExtrudeGeometry | BoxGeometry {
  const validHoles = resolveDisjointWallHoles(lenM, heightM, openings)
  const rawFinite = Array.isArray(gradeProfile)
    ? gradeProfile
        .map((pt, idx) => ({ u: pt.u, bottomYM: pt.bottomYM, idx }))
        .filter((pt) => Number.isFinite(pt.u) && Number.isFinite(pt.bottomYM))
    : []
  const hasGradeProfile = rawFinite.length >= 2
  if (validHoles.length === 0 && !hasGradeProfile) {
    return applyWorldMeterBoxUvs(new BoxGeometry(lenM, heightM, skinT), lenM, heightM, skinT)
  }

  const shape = new Shape()
  let contourPts: Array<{ u: number; by: number }> | null = null
  if (hasGradeProfile) {
    const clampBy = (val: number) => Math.max(-4.0, Math.min(heightM - 0.15, val))
    const bottomPts: Array<{ u: number; by: number }> = rawFinite
      .sort((a, b) => a.u - b.u || a.idx - b.idx)
      .map((pt) => ({
        u: Math.max(0, Math.min(lenM, pt.u)),
        by: clampBy(pt.bottomYM),
      }))
    const sampleAtStart = clampBy(sampleWallGradeProfile(lenM, gradeProfile, 0))
    const sampleAtEnd = clampBy(sampleWallGradeProfile(lenM, gradeProfile, lenM))
    contourPts = [{ u: 0, by: sampleAtStart }]
    for (const pt of bottomPts) {
      const prev = contourPts[contourPts.length - 1]!
      if (Math.abs(pt.u - prev.u) <= 1e-7 && Math.abs(pt.by - prev.by) <= 1e-7) continue
      if (pt.u >= lenM - 1e-4 && Math.abs(pt.by - sampleAtEnd) <= 1e-7) continue
      let nextU = pt.u
      if (nextU <= prev.u) {
        if (prev.u < lenM - 1e-4) {
          nextU = Math.min(lenM - 1e-4, prev.u + 1e-4)
        } else {
          continue
        }
      } else if (nextU >= lenM) {
        if (prev.u < lenM - 1e-4) {
          nextU = lenM - 1e-4
        } else {
          continue
        }
      }
      if (nextU > prev.u) {
        contourPts.push({ u: nextU, by: pt.by })
      }
    }
    const lastPt = contourPts[contourPts.length - 1]!
    if (lastPt.u < lenM) {
      contourPts.push({ u: lenM, by: sampleAtEnd })
    }
    for (let i = 0; i < contourPts.length; i++) {
      const pt = contourPts[i]!
      if (i === 0) shape.moveTo(pt.u - lenM / 2, pt.by)
      else shape.lineTo(pt.u - lenM / 2, pt.by)
    }
    shape.lineTo(lenM / 2, heightM)
    shape.lineTo(-lenM / 2, heightM)
    shape.closePath()
  } else {
    shape.moveTo(-lenM / 2, 0)
    shape.lineTo(lenM / 2, 0)
    shape.lineTo(lenM / 2, heightM)
    shape.lineTo(-lenM / 2, heightM)
    shape.closePath()
  }

  for (const h of validHoles) {
    let minLocalBottom = 0.02
    if (contourPts) {
      let maxContourBy = Math.max(
        sampleContourBy(contourPts, h.u0),
        sampleContourBy(contourPts, h.u1),
      )
      for (const pt of contourPts) {
        if (pt.u >= h.u0 && pt.u <= h.u1) {
          maxContourBy = Math.max(maxContourBy, pt.by)
        }
      }
      minLocalBottom = maxContourBy + 0.02
    }
    const y0 = Math.max(h.y0, minLocalBottom)
    if (h.y1 - y0 < 0.15) continue
    const hole = new Path()
    const x0 = h.u0 - lenM / 2
    const x1 = h.u1 - lenM / 2
    // Clockwise winding for interior hole cutouts
    hole.moveTo(x0, y0)
    hole.lineTo(x0, h.y1)
    hole.lineTo(x1, h.y1)
    hole.lineTo(x1, y0)
    hole.closePath()
    shape.holes.push(hole)
  }

  const extrude = new ExtrudeGeometry(shape, { depth: skinT, bevelEnabled: false })
  extrude.translate(0, 0, -skinT / 2)
  return extrude
}

function computeHorizontalTrimSpans(
  lenM: number,
  yMin: number,
  yMax: number,
  openings?: readonly WallOpeningHole[],
): Array<{ u0: number; u1: number }> {
  const gaps: Array<{ u0: number; u1: number }> = []
  for (const op of openings ?? []) {
    const sill = safeNum(op.sillYM, 0, 0, 20)
    const head = safeNum(op.headYM, 0, 0, 20)
    const oy0 = Math.min(sill, head)
    const oy1 = Math.max(sill, head)
    if (oy1 <= yMin || oy0 >= yMax) continue
    const u0 = safeNum(Math.min(op.startU, op.endU), 0, 0, lenM)
    const u1 = safeNum(Math.max(op.startU, op.endU), 0, 0, lenM)
    if (u1 - u0 >= 0.15) gaps.push({ u0, u1 })
  }
  if (gaps.length === 0) return [{ u0: 0, u1: lenM }]
  gaps.sort((a, b) => a.u0 - b.u0)
  const spans: Array<{ u0: number; u1: number }> = []
  let cursor = 0
  for (const g of gaps) {
    if (g.u0 - cursor > 0.05) spans.push({ u0: cursor, u1: g.u0 })
    cursor = Math.max(cursor, g.u1)
  }
  if (lenM - cursor > 0.05) spans.push({ u0: cursor, u1: lenM })
  return spans
}

function computeBaseTrimSpans(lenM: number, openings?: readonly WallOpeningHole[]): Array<{ u0: number; u1: number }> {
  return computeHorizontalTrimSpans(lenM, -0.01, 0.08, openings)
}

export function buildWallSurfaceCad(params: WallSurfaceCadParams): Group {
  const pool = createSurfacesMaterialPool()
  const group = new Group()
  group.name = 'surfaces-wall-finish-cad'

  const sx = safeNum(params.start[0], 0)
  const sz = safeNum(params.start[1], 0)
  const ex = safeNum(params.end[0], 4)
  const ez = safeNum(params.end[1], 0)
  const dx = ex - sx
  const dz = ez - sz
  const lenM = safeNum(Math.hypot(dx, dz), 0.2, 0.2)
  const heightM = safeNum(params.heightM, 2.7432, 0.3, 20)
  const wallHalfT = safeNum(params.wallThicknessM, 0.15, 0.05, 1.0) / 2
  const yaw = Math.atan2(-dz, dx)

  const container = new Group()
  container.position.set((sx + ex) / 2, 0, (sz + ez) / 2)
  container.rotation.y = yaw

  const extSign = params.exteriorNormalSign ?? 0
  const signs: number[] =
    params.side === 'both'
      ? [1, -1]
      : params.side === 'exterior'
        ? [extSign !== 0 ? extSign : 1]
        : [extSign !== 0 ? -extSign : -1]

  const hasSlopedGradeBottom =
    Array.isArray(params.gradeProfile) &&
    params.gradeProfile.length >= 2 &&
    params.gradeProfile.some((p) => Number.isFinite(p.bottomYM) && Math.abs(p.bottomYM) > 0.01)

  // Dedicated architectural trim & molding geometry (baseboard, crown, chair rail, door/window casing)
  if (params.jobDomain === 'trim') {
    const trimMat = pool.make({ color: params.colorHex?.trim() || '#f8fafc', roughness: 0.32, metalness: 0 })
    const trimDepth = 0.018
    const pkg = params.trimPackage ?? 'craftsman-square'
    const baseH = pkg === 'modern-minimal' ? 0.095 : 0.133
    const hasCrown = pkg === 'craftsman-square' || pkg === 'luxury-crown-wainscot'
    const hasChairRail = pkg === 'luxury-crown-wainscot'
    const holes = resolveDisjointWallHoles(lenM, heightM, params.openings)

    for (const sgn of signs) {
      const zOffset = sgn * (wallHalfT + trimDepth / 2 + 0.014)
      // Baseboard split cleanly around floor-level openings (omitted when sloped gradeProfile trims wall bottom)
      if (!hasSlopedGradeBottom) {
        for (const span of computeHorizontalTrimSpans(lenM, -0.01, baseH, params.openings)) {
          const spanW = span.u1 - span.u0
          const baseMesh = new Mesh(new BoxGeometry(spanW, baseH, trimDepth), trimMat)
          baseMesh.position.set((span.u0 + span.u1) / 2 - lenM / 2, baseH / 2, zOffset)
          container.add(baseMesh)
        }
      }
      // Crown molding along top of wall (split cleanly around full-height openings)
      if (hasCrown && heightM >= 1.5) {
        const crownH = 0.11
        for (const span of computeHorizontalTrimSpans(lenM, heightM - crownH, heightM, params.openings)) {
          const spanW = span.u1 - span.u0
          const crownMesh = new Mesh(new BoxGeometry(spanW, crownH, trimDepth + 0.008), trimMat)
          crownMesh.position.set((span.u0 + span.u1) / 2 - lenM / 2, heightM - crownH / 2, zOffset)
          container.add(crownMesh)
        }
      }
      // Chair rail at 0.91m height for luxury wainscot package (split cleanly around doors/windows)
      if (hasChairRail && heightM >= 1.5) {
        const railY = 0.914
        const railH = 0.075
        for (const span of computeHorizontalTrimSpans(lenM, railY - railH / 2, railY + railH / 2, params.openings)) {
          const spanW = span.u1 - span.u0
          const railMesh = new Mesh(new BoxGeometry(spanW, railH, trimDepth + 0.004), trimMat)
          railMesh.position.set((span.u0 + span.u1) / 2 - lenM / 2, railY, zOffset)
          container.add(railMesh)
        }
      }
      // Door & window perimeter casing frames around openings (stepped proud of running trim to avoid coplanar Z-fighting)
      const casingW = 0.089
      const casingDepth = trimDepth + 0.004
      const casingZ = sgn * (wallHalfT + casingDepth / 2 + 0.014)
      for (const h of holes) {
        const openW = h.u1 - h.u0
        const midX = (h.u0 + h.u1) / 2 - lenM / 2
        const headCenterY = Math.min(heightM - casingW / 2, h.y1 + casingW / 2)
        const headBottomY = headCenterY - casingW / 2
        const jambH = Math.max(0.02, Math.min(h.y1, headBottomY) - h.y0)
        const jambMidY = h.y0 + jambH / 2
        // Head casing
        const head = new Mesh(new BoxGeometry(openW + casingW * 2, casingW, casingDepth), trimMat)
        head.position.set(midX, headCenterY, casingZ)
        container.add(head)
        // Left & right jamb casings (capped strictly beneath head casing)
        const leftJamb = new Mesh(new BoxGeometry(casingW, jambH, casingDepth), trimMat)
        leftJamb.position.set(h.u0 - lenM / 2 - casingW / 2, jambMidY, casingZ)
        container.add(leftJamb)
        const rightJamb = new Mesh(new BoxGeometry(casingW, jambH, casingDepth), trimMat)
        rightJamb.position.set(h.u1 - lenM / 2 + casingW / 2, jambMidY, casingZ)
        container.add(rightJamb)
      }
    }

    group.add(container)
    return group
  }

  // Step interior finish skins (`paint`, `plaster`, `tiling`, `wall-paneling`) and exterior cladding proud of
  // `0.012m` drywall / sheathing substrates (`+0.001m` -> outer face `+0.013m`) at `+0.014m` standoff (zero Z-fighting).
  const isProudFinishSkin =
    params.jobDomain === 'paint' ||
    params.jobDomain === 'plaster' ||
    params.jobDomain === 'tiling' ||
    params.jobDomain === 'wall-paneling' ||
    params.jobDomain === 'siding' ||
    params.jobDomain === 'stone-veneer'
  const skinT =
    params.jobDomain === 'stone-veneer'
      ? 0.036
      : params.jobDomain === 'wall-paneling'
        ? 0.018
        : params.jobDomain === 'siding'
          ? 0.016
          : params.jobDomain === 'drywall' || params.jobDomain === 'sheathing'
            ? 0.012
            : params.jobDomain === 'paint'
              ? 0.004
              : 0.014
  const skinStandoffM =
    params.jobDomain === 'drywall' || params.jobDomain === 'sheathing'
      ? 0.001
      : isProudFinishSkin
        ? 0.014
        : 0.002
  const primaryMat =
    params.jobDomain === 'stone-veneer'
      ? pool.stoneVeneerFor(params.stoneVeneerKind ?? 'manufactured-stone-veneer', params.colorHex)
      : params.jobDomain === 'siding'
        ? pool.sidingFor(params.sidingKind ?? 'fiber-cement-lap', params.colorHex)
        : params.jobDomain === 'sheathing'
          ? pool.sheathingFor(params.sheathingKind ?? 'osb-7/16')
          : params.jobDomain === 'tiling'
            ? pool.tileFor(params.tileMaterial ?? 'ceramic', params.colorHex)
            : params.jobDomain === 'wall-paneling'
              ? pool.panelingFor(params.panelingKind ?? 'shiplap-mdf', params.colorHex)
              : params.jobDomain === 'plaster'
                ? pool.plasterFor(params.plasterKind ?? 'venetian-lime-plaster', params.colorHex)
                : params.colorHex
                  ? pool.paintFor(params.colorHex, params.paintFinish ?? 'eggshell')
                  : pool.drywallFor(params.drywallBoard ?? 'standard-1/2')

  const skinGeo = createPunchedWallSkinGeometry(lenM, heightM, skinT, params.openings, params.gradeProfile)
  const skinPosY = skinGeo instanceof BoxGeometry ? heightM / 2 : 0
  for (const sgn of signs) {
    const zOffset = sgn * (wallHalfT + skinT / 2 + skinStandoffM)
    const mesh = new Mesh(skinGeo, primaryMat)
    // ExtrudeGeometry rests at y = 0..heightM; BoxGeometry is centered at y = 0
    mesh.position.set(0, skinPosY, zOffset)
    container.add(mesh)

    // Subtle architectural siding reveal strips or stone veneer base weep screed (split around doors;
    // omitted when sloped gradeProfile trims the wall bottom away from flat y = 0)
    if (
      !hasSlopedGradeBottom &&
      params.jobDomain === 'siding' &&
      params.sidingKind !== 'stucco-3coat' &&
      params.sidingKind !== 'architectural-concrete'
    ) {
      const accentMat = pool.metalFlashing()
      for (const span of computeBaseTrimSpans(lenM, params.openings)) {
        const spanW = span.u1 - span.u0
        const drip = new Mesh(new BoxGeometry(spanW, 0.025, skinT + 0.006), accentMat)
        drip.position.set((span.u0 + span.u1) / 2 - lenM / 2, 0.015, zOffset)
        container.add(drip)
      }
    } else if (!hasSlopedGradeBottom && params.jobDomain === 'stone-veneer' && params.includeWeepScreed !== false) {
      const screedMat = pool.metalFlashing()
      for (const span of computeBaseTrimSpans(lenM, params.openings)) {
        const spanW = span.u1 - span.u0
        const screed = new Mesh(new BoxGeometry(spanW, 0.03, skinT + 0.008), screedMat)
        screed.position.set((span.u0 + span.u1) / 2 - lenM / 2, 0.02, zOffset)
        container.add(screed)
      }
    }
  }

  group.add(container)
  return group
}

export type FloorSurfaceCadParams = {
  readonly polygon: readonly Vec2[]
  readonly elevationY: number
  readonly ceilingHeightM?: number
  readonly jobDomain: 'flooring' | 'tiling' | 'decking' | 'ceiling'
  readonly flooringKind?: FlooringKind
  readonly tileMaterial?: TileMaterialKind
  readonly tileAreaKind?: TileAreaKind
  readonly deckingKind?: DeckingKind
  readonly ceilingSystem?: CeilingSystemKind
  readonly colorHex?: string
}

function dedupAndValidatePolygon(rawPoly: readonly Vec2[] | undefined): { poly: Vec2[]; signedArea2: number } | null {
  if (!Array.isArray(rawPoly) || rawPoly.length < 3) return null
  const sanitized: Vec2[] = rawPoly.map((p) => [safeNum(p?.[0], 0, -1e4, 1e4), safeNum(p?.[1], 0, -1e4, 1e4)])
  const dedup: Vec2[] = []
  for (const pt of sanitized) {
    const prev = dedup[dedup.length - 1]
    if (!prev || Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) > 1e-6) {
      dedup.push(pt)
    }
  }
  while (dedup.length >= 2) {
    const first = dedup[0]!
    const last = dedup[dedup.length - 1]!
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= 1e-6) {
      dedup.pop()
    } else {
      break
    }
  }
  if (dedup.length < 3) return null
  let signedArea2 = 0
  for (let i = 0; i < dedup.length; i++) {
    const a = dedup[i]!
    const b = dedup[(i + 1) % dedup.length]!
    signedArea2 += a[0] * b[1] - b[0] * a[1]
  }
  if (Math.abs(signedArea2) * 0.5 < 1e-6) return null
  return { poly: dedup, signedArea2 }
}

export function buildFloorSurfaceCad(params: FloorSurfaceCadParams): Group {
  const group = new Group()
  group.name =
    params.tileAreaKind === 'pool-waterline'
      ? 'surfaces-pool-finish-cad'
      : params.jobDomain === 'ceiling'
        ? 'surfaces-ceiling-finish-cad'
        : 'surfaces-floor-finish-cad'

  const validated = dedupAndValidatePolygon(params.polygon)
  if (!validated) return group
  const { poly, signedArea2 } = validated
  const elevationY = safeNum(params.elevationY, 0.015, -50, 100)
  const pool = createSurfacesMaterialPool()

  // Swimming pool / spa surfaces: hollow perimeter bullnose travertine coping + recessed
  // shimmering glass mosaic waterline tile band so the actual swimming pool water stays open!
  if (params.jobDomain === 'tiling' && params.tileAreaKind === 'pool-waterline') {
    const copingMat = pool.make({
      color: '#dfd3be',
      roughness: 0.46,
      metalness: 0,
      pattern: 'tile-grid',
      bumpScale: 0.012,
    })
    const waterlineMat = pool.tileFor(params.tileMaterial ?? 'glass-mosaic', params.colorHex)

    // For CCW in (x, z), inward normal is (-dz, dx); for CW, (dz, -dx)
    const inwardSign = signedArea2 >= 0 ? 1 : -1
    const copingW = 0.30
    const copingH = 0.036
    const tileBandH = 0.16
    const tileBandT = 0.022

    const segs: Array<{ a: Vec2; b: Vec2; dx: number; dz: number; segLen: number }> = []
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]!
      const b = poly[(i + 1) % poly.length]!
      const dx = b[0] - a[0]
      const dz = b[1] - a[1]
      const segLen = Math.hypot(dx, dz)
      if (segLen >= 0.1) segs.push({ a, b, dx, dz, segLen })
    }

    for (let k = 0; k < segs.length; k++) {
      const { a, b, dx, dz, segLen } = segs[k]!
      const inNx = (inwardSign * -dz) / segLen
      const inNz = (inwardSign * dx) / segLen
      const yaw = Math.atan2(-dz, dx)
      const midX = (a[0] + b[0]) / 2
      const midZ = (a[1] + b[1]) / 2

      // Outer bullnose travertine coping stone framing the deck perimeter of the pool
      // 3-color cycle micro-step guarantees no two adjacent coping stones (even on odd polygons) share Y
      const tier = segs.length > 2 && k === segs.length - 1 && k % 2 === 0 ? 2 : k % 2
      const copingLen = segLen + copingW
      const copingGeom = applyWorldMeterBoxUvs(new BoxGeometry(copingLen, copingH, copingW), copingLen, copingH, copingW)
      const copingMesh = new Mesh(copingGeom, copingMat)
      copingMesh.position.set(
        midX - inNx * (copingW * 0.42),
        elevationY + copingH / 2 + tier * 0.0004,
        midZ - inNz * (copingW * 0.42),
      )
      copingMesh.rotation.y = yaw
      group.add(copingMesh)

      // Inner vertical 6" glass mosaic waterline tile band along the upper basin wall
      const tileGeom = applyWorldMeterBoxUvs(new BoxGeometry(segLen, tileBandH, tileBandT), segLen, tileBandH, tileBandT)
      const tileMesh = new Mesh(tileGeom, waterlineMat)
      tileMesh.position.set(
        midX + inNx * (tileBandT / 2),
        elevationY - tileBandH / 2,
        midZ + inNz * (tileBandT / 2),
      )
      tileMesh.rotation.y = yaw
      group.add(tileMesh)
    }
    return group
  }

  const shape = new Shape()
  shape.moveTo(poly[0]![0], -poly[0]![1])
  for (let i = 1; i < poly.length; i++) {
    shape.lineTo(poly[i]![0], -poly[i]![1])
  }
  shape.closePath()

  const thicknessM =
    params.jobDomain === 'decking'
      ? 0.026
      : params.jobDomain === 'ceiling'
        ? 0.020
        : params.jobDomain === 'tiling'
          ? 0.012
          : 0.016
  const geom = new ExtrudeGeometry(shape, { depth: thicknessM, bevelEnabled: false })
  geom.rotateX(-Math.PI / 2)

  const mat =
    params.jobDomain === 'ceiling'
      ? pool.ceilingFor(params.ceilingSystem ?? 'drywall-flat', params.colorHex)
      : params.jobDomain === 'decking'
        ? pool.deckingFor(params.deckingKind ?? 'composite-trex', params.colorHex)
        : params.jobDomain === 'tiling'
          ? pool.tileFor(params.tileMaterial ?? 'porcelain', params.colorHex)
          : pool.flooringFor(params.flooringKind ?? 'solid-hardwood', params.colorHex)

  const mesh = new Mesh(geom, mat)
  mesh.position.y =
    params.jobDomain === 'ceiling'
      ? elevationY + safeNum(params.ceilingHeightM, 2.7432, 1.5, 8) - thicknessM
      : elevationY
  group.add(mesh)
  return group
}

export type RoofSurfaceCadParams = {
  readonly roofType: string
  readonly widthM: number
  readonly depthM: number
  readonly pitchDeg: number
  readonly roofingKind: RoofingKind
  readonly colorHex?: string
}

export function buildRoofSurfaceCad(params: RoofSurfaceCadParams): Group {
  const pool = createSurfacesMaterialPool()
  const group = new Group()
  group.name = 'surfaces-roof-finish-cad'

  const w = safeNum(params.widthM, 6, 0.5, 100)
  const d = safeNum(params.depthM, 6, 0.5, 100)
  const safePitchDeg = safeNum(params.pitchDeg, 26.57, 0, 60)
  const pitchRad = (safePitchDeg * Math.PI) / 180
  const mat = pool.roofingFor(params.roofingKind, params.colorHex)
  const skinT = 0.025

  if (params.roofType === 'flat' || safePitchDeg <= 0.5) {
    const slab = new Mesh(applyWorldMeterBoxUvs(new BoxGeometry(w, skinT, d), w, skinT, d), mat)
    slab.position.set(0, skinT / 2, 0)
    group.add(slab)
    const parapetTrim = new Mesh(new BoxGeometry(w + 0.04, 0.06, 0.03), pool.metalFlashing())
    parapetTrim.position.set(0, 0.03, d / 2)
    group.add(parapetTrim)
    return group
  }

  if (params.roofType === 'conical') {
    const r = Math.max(w, d) / 2
    const h = Math.max(0.3, r * Math.tan(pitchRad))
    const cone = new Mesh(new ConeGeometry(r, h, 24), mat)
    cone.position.set(0, h / 2, 0)
    group.add(cone)
    return group
  }

  if (params.roofType === 'shed') {
    const slopeLen = d / Math.cos(pitchRad)
    const rise = d * Math.tan(pitchRad)
    const panel = new Mesh(applyWorldMeterBoxUvs(new BoxGeometry(w, skinT, slopeLen), w, skinT, slopeLen), mat)
    panel.position.set(0, rise / 2, 0)
    panel.rotation.x = -pitchRad
    group.add(panel)
    return group
  }

  // Gable / Hip / Dutch / Mansard dual-plane pitched roof skin + ridge cap
  const trimMat = pool.metalFlashing()
  const halfD = d / 2
  const rise = halfD * Math.tan(pitchRad)
  const slopeLen = halfD / Math.cos(pitchRad)

  const frontSlope = new Mesh(applyWorldMeterBoxUvs(new BoxGeometry(w, skinT, slopeLen), w, skinT, slopeLen), mat)
  frontSlope.position.set(0, rise / 2, halfD / 2)
  frontSlope.rotation.x = pitchRad
  group.add(frontSlope)

  const backSlope = new Mesh(applyWorldMeterBoxUvs(new BoxGeometry(w, skinT, slopeLen), w, skinT, slopeLen), mat)
  backSlope.position.set(0, rise / 2, -halfD / 2)
  backSlope.rotation.x = -pitchRad
  group.add(backSlope)

  // Ridge cap / vent strip along peak
  const ridgeCap = new Mesh(new BoxGeometry(w + 0.04, 0.045, 0.22), trimMat)
  ridgeCap.position.set(0, rise + 0.02, 0)
  group.add(ridgeCap)

  // Standing seam ribs when metal roof
  if (params.roofingKind === 'standing-seam-metal') {
    const ribSpacing = 0.406 // 16" standing seam panel width
    const ribCount = Math.min(40, Math.max(2, Math.floor(w / ribSpacing)))
    for (let i = 0; i <= ribCount; i++) {
      const x = -w / 2 + (i / ribCount) * w
      const ribF = new Mesh(new BoxGeometry(0.018, 0.038, slopeLen), trimMat)
      ribF.position.set(x, rise / 2 + 0.02, halfD / 2)
      ribF.rotation.x = pitchRad
      group.add(ribF)
      const ribB = new Mesh(new BoxGeometry(0.018, 0.038, slopeLen), trimMat)
      ribB.position.set(x, rise / 2 + 0.02, -halfD / 2)
      ribB.rotation.x = -pitchRad
      group.add(ribB)
    }
  }

  return group
}

export type CounterSlabCadParams = {
  readonly lengthM: number
  readonly depthM: number
  readonly thicknessCm: 2 | 3
  readonly slabKind: StoneSlabKind
  readonly edgeProfile: CounterEdgeProfile
  readonly cutoutCount?: number
  readonly includeBacksplash?: boolean
  readonly overhangIn?: number
  readonly hasSupportBrackets?: boolean
  readonly colorHex?: string
}

export function buildCounterSlabCad(params: CounterSlabCadParams): Group {
  const pool = createSurfacesMaterialPool()
  const group = new Group()
  group.name = 'surfaces-counter-slab-cad'

  const lenM = safeNum(params.lengthM, 2.4, 0.4, 20)
  const depthM = safeNum(params.depthM, 0.65, 0.3, 5)
  const thickM = params.thicknessCm === 2 ? 0.02 : 0.03
  const mat = pool.stoneSlabFor(params.slabKind, params.colorHex)
  const cutoutCount =
    typeof params.cutoutCount === 'number' && Number.isFinite(params.cutoutCount)
      ? Math.max(0, Math.min(6, Math.floor(params.cutoutCount)))
      : 0

  const punchedHoles: Array<{ x0: number; x1: number; halfD: number }> = []
  const canPunchCutouts = cutoutCount > 0 && lenM >= 0.9 && depthM >= 0.55

  // Primary stone slab resting at local y = 0..thickM (punches sink/cooktop cutouts when sized >= 0.9m x 0.55m)
  if (canPunchCutouts) {
    const shape = new Shape()
    shape.moveTo(-lenM / 2, -depthM / 2)
    shape.lineTo(lenM / 2, -depthM / 2)
    shape.lineTo(lenM / 2, depthM / 2)
    shape.lineTo(-lenM / 2, depthM / 2)
    shape.closePath()

    const marginX = 0.12
    const marginZ = 0.10
    const usableL = lenM - 2 * marginX
    const holeCount = Math.min(cutoutCount, Math.max(1, Math.floor(usableL / 0.50)))
    const slotW = usableL / holeCount
    const holeW = Math.min(0.68, Math.max(0.28, slotW * 0.68))
    const holeD = Math.min(0.44, Math.max(0.26, depthM - 2 * marginZ))
    const halfD = holeD / 2

    for (let i = 0; i < holeCount; i++) {
      const cx = -usableL / 2 + slotW * (i + 0.5)
      const x0 = cx - holeW / 2
      const x1 = cx + holeW / 2
      const y0 = -halfD
      const y1 = halfD
      const hole = new Path()
      hole.moveTo(x0, y0)
      hole.lineTo(x0, y1)
      hole.lineTo(x1, y1)
      hole.lineTo(x1, y0)
      hole.closePath()
      shape.holes.push(hole)
      punchedHoles.push({ x0, x1, halfD })
    }

    const slabGeo = new ExtrudeGeometry(shape, { depth: thickM, bevelEnabled: false })
    slabGeo.rotateX(-Math.PI / 2)
    const slab = new Mesh(slabGeo, mat)
    slab.position.set(0, 0, 0)
    group.add(slab)
  } else {
    const slab = new Mesh(applyWorldMeterBoxUvs(new BoxGeometry(lenM, thickM, depthM), lenM, thickM, depthM), mat)
    slab.position.set(0, thickM / 2, 0)
    group.add(slab)
  }

  // Mitered waterfall skirt apron strictly below y = 0 (zero coplanar overlap with primary slab)
  if (params.edgeProfile === 'mitered-waterfall') {
    const skirtH = 0.065
    const dropH = Math.max(0.01, skirtH - thickM)
    const frontEdge = new Mesh(applyWorldMeterBoxUvs(new BoxGeometry(lenM, dropH, 0.02), lenM, dropH, 0.02), mat)
    frontEdge.position.set(0, -dropH / 2, depthM / 2 - 0.01)
    group.add(frontEdge)
  }

  // Optional 4" or 18" stone/tile backsplash strip along back edge
  if (params.includeBacksplash) {
    const bsH = 0.457 // 18" standard backsplash
    const bs = new Mesh(applyWorldMeterBoxUvs(new BoxGeometry(lenM, bsH, 0.018), lenM, bsH, 0.018), mat)
    bs.position.set(0, thickM + bsH / 2, -depthM / 2 + 0.009)
    group.add(bs)
  }

  // Concealed steel support corbels for deep overhangs (>6" marble / >10" granite)
  if ((params.overhangIn ?? 0) >= 6 && params.hasSupportBrackets !== false) {
    const steel = pool.metalFlashing()
    const count = Math.max(2, Math.ceil(lenM / 0.61))
    const bracketLen = Math.min(depthM * 0.75, ((params.overhangIn ?? 10) * 0.0254) + 0.1)
    for (let i = 0; i < count; i++) {
      const x = count === 1 ? 0 : -lenM / 2 + 0.15 + (i / (count - 1)) * (lenM - 0.3)
      let thisBracketLen = bracketLen
      for (const h of punchedHoles) {
        if (x + 0.025 >= h.x0 && x - 0.025 <= h.x1) {
          thisBracketLen = Math.min(thisBracketLen, depthM / 2 - 0.04 - h.halfD)
        }
      }
      if (thisBracketLen < 0.08) continue
      const bracket = new Mesh(new BoxGeometry(0.04, 0.012, thisBracketLen), steel)
      bracket.position.set(x, -0.006, depthM / 2 - thisBracketLen / 2 - 0.03)
      group.add(bracket)
    }
  }

  return group
}

export type CutawayPreset =
  | 'exterior-wall'
  | 'stone-veneer-wall'
  | 'wet-shower-wall'
  | 'floor-tile-stack'
  | 'roof-attic-stack'
  | 'act-ceiling-plenum'
  | 'exterior-deck-stack'

export type AssemblyCutawayParams = {
  readonly preset: CutawayPreset
  readonly sidingKind?: SidingKind
  readonly sheathingKind?: SheathingKind
  readonly insulationKind?: InsulationKind
  readonly drywallBoard?: DrywallBoardKind
  readonly paintFinish?: PaintFinish
  readonly paintColorHex?: string
  readonly roofingKind?: RoofingKind
  readonly tileMaterial?: TileMaterialKind
  readonly stoneVeneerKind?: StoneVeneerKind
  readonly flooringKind?: FlooringKind
  readonly ceilingSystem?: CeilingSystemKind
  readonly deckingKind?: DeckingKind
}

export type CutawayLayerLegend = {
  readonly name: string
  readonly colorHex: string
  readonly thicknessLabel: string
}

function resolveInsulationLegend(kind: InsulationKind | undefined, fallback: CutawayLayerLegend): CutawayLayerLegend {
  if (!kind) return fallback
  switch (kind) {
    case 'fiberglass-batt-r13':
      return { name: '2x4 Fiberglass Batt Insulation (R-13)', colorHex: '#f5a3b7', thicknessLabel: '89 mm' }
    case 'fiberglass-batt-r19':
      return { name: '2x6 Fiberglass Batt Insulation (R-19)', colorHex: '#f5a3b7', thicknessLabel: '140 mm' }
    case 'fiberglass-batt-r21':
      return { name: '2x6 Fiberglass Batt Insulation (R-21)', colorHex: '#f5a3b7', thicknessLabel: '140 mm' }
    case 'fiberglass-batt-r30':
      return { name: 'Fiberglass Batt Insulation (R-30)', colorHex: '#f5a3b7', thicknessLabel: '240 mm' }
    case 'rockwool-thermal-r15':
      return { name: 'Rockwool Mineral Wool Batt (R-15)', colorHex: '#8d8663', thicknessLabel: '89 mm' }
    case 'rockwool-thermal-r23':
      return { name: 'Rockwool Mineral Wool Batt (R-23)', colorHex: '#8d8663', thicknessLabel: '140 mm' }
    case 'rockwool-acoustic':
      return { name: 'Rockwool Safe-n-Sound Acoustic Batt', colorHex: '#8d8663', thicknessLabel: '89 mm' }
    case 'blown-cellulose-r38':
      return { name: 'Blown-In Cellulose Insulation (R-38)', colorHex: '#b5afa2', thicknessLabel: '270 mm (scaled)' }
    case 'blown-cellulose-r49':
      return { name: 'Blown-In Cellulose Attic Insulation (R-49)', colorHex: '#b5afa2', thicknessLabel: '340 mm (scaled)' }
    case 'blown-cellulose-r60':
      return { name: 'Blown-In Cellulose Attic Insulation (R-60)', colorHex: '#b5afa2', thicknessLabel: '420 mm (scaled)' }
    case 'blown-fiberglass-r49':
      return { name: 'Blown-In Fiberglass Attic Insulation (R-49)', colorHex: '#f5a3b7', thicknessLabel: '340 mm (scaled)' }
    case 'spray-foam-closed-cell':
      return { name: 'Closed-Cell Spray Foam Insulation (R-21)', colorHex: '#e6c580', thicknessLabel: '89 mm' }
    case 'spray-foam-open-cell':
      return { name: 'Open-Cell Spray Foam Insulation (R-13)', colorHex: '#e6c580', thicknessLabel: '89 mm' }
    case 'rigid-foam-xps-r10':
      return { name: 'Rigid XPS Foam Board Insulation (R-10)', colorHex: '#38bdf8', thicknessLabel: '51 mm' }
    case 'rigid-foam-polyiso-r13':
      return { name: 'Foil-Faced Polyiso Rigid Insulation (R-13)', colorHex: '#cbd5e1', thicknessLabel: '51 mm' }
  }
}

function resolveSheathingLegend(kind: SheathingKind | undefined, fallback: CutawayLayerLegend): CutawayLayerLegend {
  if (!kind) return fallback
  switch (kind) {
    case 'osb-7/16':
      return { name: '7/16" OSB Structural Sheathing', colorHex: '#c8a265', thicknessLabel: '11.1 mm' }
    case 'osb-1/2':
      return { name: '1/2" OSB Structural Sheathing', colorHex: '#c8a265', thicknessLabel: '12.7 mm' }
    case 'osb-5/8':
      return { name: '5/8" OSB Structural Sheathing', colorHex: '#c8a265', thicknessLabel: '15.9 mm' }
    case 'osb-23/32-tg':
      return { name: '23/32" T&G OSB Subfloor Sheathing', colorHex: '#c8a265', thicknessLabel: '18.3 mm' }
    case 'cdx-plywood-1/2':
      return { name: '1/2" CDX Plywood Sheathing', colorHex: '#d4b27c', thicknessLabel: '12.7 mm' }
    case 'cdx-plywood-5/8':
      return { name: '5/8" CDX Plywood Sheathing', colorHex: '#d4b27c', thicknessLabel: '15.9 mm' }
    case 'cdx-plywood-3/4-tg':
      return { name: '3/4" T&G CDX Plywood Subfloor', colorHex: '#d4b27c', thicknessLabel: '19.1 mm' }
    case 'zip-system-7/16':
      return { name: '7/16" ZIP System Sheathing', colorHex: '#4b7b4e', thicknessLabel: '11.1 mm' }
    case 'zip-system-r-sheathing':
      return { name: 'ZIP System R-Sheathing (Insulated)', colorHex: '#4b7b4e', thicknessLabel: '25.4 mm' }
    case 'densglass-exterior':
      return { name: '5/8" DensGlass Fiberglass Mat Sheathing', colorHex: '#d9b543', thicknessLabel: '15.9 mm' }
  }
}

function resolveSidingLegend(
  kind: SidingKind | undefined,
  colorOverride: string | undefined,
  fallback: CutawayLayerLegend,
): CutawayLayerLegend {
  const cleanOverride = colorOverride?.trim()
  if (!kind) {
    return cleanOverride ? { ...fallback, colorHex: cleanOverride } : fallback
  }
  let base: CutawayLayerLegend
  switch (kind) {
    case 'vinyl-lap':
      base = { name: 'Horizontal Vinyl Lap Siding', colorHex: '#cbd5e1', thicknessLabel: '11.0 mm' }
      break
    case 'cedar-wood-lap':
      base = { name: 'Western Red Cedar Bevel Lap Siding', colorHex: '#a36437', thicknessLabel: '14.0 mm' }
      break
    case 'board-and-batten':
      base = { name: 'Vertical Board-and-Batten Siding', colorHex: '#e5e7eb', thicknessLabel: '19.0 mm' }
      break
    case 'engineered-wood-smartside':
      base = { name: 'Engineered Wood Lap Siding (LP SmartSide)', colorHex: '#8d7b68', thicknessLabel: '9.5 mm' }
      break
    case 'stucco-3coat':
      base = { name: '3-Coat Portland Cement Stucco', colorHex: '#e6decb', thicknessLabel: '22.0 mm' }
      break
    case 'metal-standing-seam-wall':
      base = { name: 'Standing Seam Architectural Metal Wall Panel', colorHex: '#334155', thicknessLabel: '16.0 mm' }
      break
    case 'brick-veneer':
      base = { name: 'Modular Clay Brick Veneer', colorHex: '#a84432', thicknessLabel: '92.0 mm' }
      break
    case 'architectural-concrete':
      base = { name: 'Board-Formed Architectural Concrete', colorHex: '#a8a6a1', thicknessLabel: '30.0 mm' }
      break
    default:
      base = { name: 'Fiber-Cement Lap Siding (HardiePlank)', colorHex: '#6c7c8c', thicknessLabel: '8.0 mm' }
      break
  }
  return cleanOverride ? { ...base, colorHex: cleanOverride } : base
}

function resolveRoofingLegend(kind: RoofingKind | undefined, fallback: CutawayLayerLegend): CutawayLayerLegend {
  if (!kind) return fallback
  switch (kind) {
    case 'asphalt-3tab':
      return { name: '3-Tab Asphalt Shingles', colorHex: '#3f444c', thicknessLabel: '10.0 mm' }
    case 'asphalt-architectural':
      return { name: 'Architectural Laminated Asphalt Shingles', colorHex: '#3f444c', thicknessLabel: '14.0 mm' }
    case 'asphalt-designer':
      return { name: 'Designer Heavyweight Asphalt Shingles', colorHex: '#3f444c', thicknessLabel: '18.0 mm' }
    case 'standing-seam-metal':
      return { name: '24-Ga Standing Seam Metal Roofing', colorHex: '#334155', thicknessLabel: '25.0 mm' }
    case 'corrugated-metal':
      return { name: 'Corrugated Structural Metal Roofing', colorHex: '#64748b', thicknessLabel: '19.0 mm' }
    case 'clay-tile':
      return { name: 'Spanish Clay Barrel Roof Tile', colorHex: '#b45334', thicknessLabel: '32.0 mm' }
    case 'concrete-tile':
      return { name: 'Interlocking Concrete Roof Tile', colorHex: '#78716c', thicknessLabel: '28.0 mm' }
    case 'natural-slate':
      return { name: 'Quarried Natural Slate Roof Tile', colorHex: '#374151', thicknessLabel: '16.0 mm' }
    case 'tpo-flat-membrane':
      return { name: '60-Mil TPO Single-Ply Roof Membrane', colorHex: '#e2e8f0', thicknessLabel: '1.5 mm' }
    case 'epdm-flat-membrane':
      return { name: '60-Mil EPDM Rubber Roof Membrane', colorHex: '#1f2937', thicknessLabel: '1.5 mm' }
    case 'cedar-shake':
      return { name: 'Hand-Split Western Red Cedar Shakes', colorHex: '#8d5b34', thicknessLabel: '22.0 mm' }
  }
}

export function getCutawayLegend(
  preset: CutawayPreset,
  options?: Omit<AssemblyCutawayParams, 'preset'>,
): readonly CutawayLayerLegend[] {
  const paintColor = options?.paintColorHex?.trim()
  switch (preset) {
    case 'stone-veneer-wall':
      return [
        { name: 'Interior Paint Coat', colorHex: paintColor || '#f1efe8', thicknessLabel: '0.2 mm' },
        { name: '1/2" Gypsum Drywall', colorHex: '#eceae4', thicknessLabel: '12.7 mm' },
        resolveInsulationLegend(options?.insulationKind, {
          name: '2x6 Cavity Insulation (R-21)',
          colorHex: '#f5a3b7',
          thicknessLabel: '140 mm',
        }),
        resolveSheathingLegend(options?.sheathingKind, {
          name: '7/16" OSB Structural Sheathing',
          colorHex: '#c8a265',
          thicknessLabel: '11.1 mm',
        }),
        { name: '2-Layer Grade D WRB Paper', colorHex: '#1f2937', thicknessLabel: '1.0 mm' },
        { name: '2.5 lb Self-Furring Metal Lath', colorHex: '#94a3b8', thicknessLabel: '6.0 mm' },
        { name: '1/2" Scratch Coat + Veneer Mortar', colorHex: '#a8a29e', thicknessLabel: '16.0 mm' },
        { name: 'Manufactured / Natural Stone Veneer + Weep Screed', colorHex: '#8c8378', thicknessLabel: '38.0 mm' },
      ]
    case 'wet-shower-wall':
      return [
        { name: '2x4 Stud Framing', colorHex: '#d6b07c', thicknessLabel: '89 mm' },
        resolveInsulationLegend(options?.insulationKind, {
          name: 'Rockwool Safe-n-Sound Acoustic Batt',
          colorHex: '#8d8663',
          thicknessLabel: '89 mm',
        }),
        { name: '1/2" Cement Backer Board (HardieBacker)', colorHex: '#94a3b8', thicknessLabel: '12.7 mm' },
        { name: 'Liquid Waterproofing Membrane (RedGard)', colorHex: '#ef4444', thicknessLabel: '1.0 mm' },
        { name: 'Polymer-Modified Thinset Bed', colorHex: '#9ca3af', thicknessLabel: '6.0 mm' },
        { name: 'Porcelain / Marble Shower Tile + Schluter Edge', colorHex: '#d6d3d1', thicknessLabel: '10.0 mm' },
      ]
    case 'floor-tile-stack':
      return [
        resolveSheathingLegend(options?.sheathingKind, {
          name: '23/32" T&G Structural Subfloor',
          colorHex: '#c29958',
          thicknessLabel: '18.3 mm',
        }),
        { name: '1/4" Cement Backer / Acoustic Underlayment', colorHex: '#94a3b8', thicknessLabel: '6.4 mm' },
        { name: 'Modified Thinset / Urethane Adhesive', colorHex: '#9ca3af', thicknessLabel: '5.0 mm' },
        { name: 'Finish Tile / Hardwood / LVP Surface', colorHex: '#a97442', thicknessLabel: '14.0 mm' },
      ]
    case 'roof-attic-stack':
      return [
        { name: '5/8" Ceiling Sag-Resistant Drywall', colorHex: '#e9e7e0', thicknessLabel: '15.9 mm' },
        resolveInsulationLegend(options?.insulationKind, {
          name: 'Blown-In Cellulose Attic Insulation (R-49)',
          colorHex: '#b5afa2',
          thicknessLabel: '340 mm (scaled)',
        }),
        resolveSheathingLegend(options?.sheathingKind, {
          name: '5/8" OSB Structural Roof Decking',
          colorHex: '#be9554',
          thicknessLabel: '15.9 mm',
        }),
        { name: 'Synthetic Underlayment + Ice & Water Shield', colorHex: '#64748b', thicknessLabel: '2.0 mm' },
        resolveRoofingLegend(options?.roofingKind, {
          name: 'Architectural Shingles / Standing Seam Metal',
          colorHex: '#3f444c',
          thicknessLabel: '18.0 mm',
        }),
      ]
    case 'act-ceiling-plenum':
      return [
        { name: 'Structural Deck / Exposed Painted Slab', colorHex: '#334155', thicknessLabel: '32.0 mm' },
        { name: '12-Ga Galvanized Hanger Wire Plenum Drop', colorHex: '#94a3b8', thicknessLabel: '120 mm' },
        { name: '15/16" Steel T-Bar Main Runners & Cross Tees', colorHex: '#cbd5e1', thicknessLabel: '38.0 mm' },
        { name: '2x2 / 2x4 Mineral-Fiber Acoustic Tile (NRC 0.70)', colorHex: '#f1f5f9', thicknessLabel: '16.0 mm' },
      ]
    case 'exterior-deck-stack':
      return [
        { name: 'Pressure-Treated 2x10 Structural Deck Joists', colorHex: '#9c7a4c', thicknessLabel: '140 mm (scaled)' },
        { name: 'Butyl Waterproof Joist Flashing Tape', colorHex: '#1f2937', thicknessLabel: '4.0 mm' },
        { name: 'Hidden Stainless Fastener Clips / 316 Screws', colorHex: '#cbd5e1', thicknessLabel: '6.0 mm' },
        { name: 'Capped Composite / Cedar / Ipe Decking Boards', colorHex: '#7c5c43', thicknessLabel: '26.0 mm' },
      ]
    default:
      return [
        { name: 'Interior Paint (Primer + 2 Coats)', colorHex: paintColor || '#f1efe8', thicknessLabel: '0.3 mm' },
        { name: '1/2" Gypsum Drywall (GA-214 L4)', colorHex: '#eceae4', thicknessLabel: '12.7 mm' },
        resolveInsulationLegend(options?.insulationKind, {
          name: '2x6 Wall Cavity Insulation (R-21)',
          colorHex: '#f5a3b7',
          thicknessLabel: '140 mm',
        }),
        resolveSheathingLegend(options?.sheathingKind, {
          name: '7/16" OSB Structural Sheathing',
          colorHex: '#c8a265',
          thicknessLabel: '11.1 mm',
        }),
        { name: 'Tyvek HomeWrap WRB', colorHex: '#f1f5f9', thicknessLabel: '0.5 mm' },
        resolveSidingLegend(options?.sidingKind, paintColor, {
          name: 'Exterior Fiber-Cement / Vinyl Siding',
          colorHex: '#6c7c8c',
          thicknessLabel: '12.0 mm',
        }),
      ]
  }
}

/**
 * Interactive stepped 3D multi-layer assembly cutaway showing every surface & envelope
 * material layer peeled back from framing to finish coat.
 */
export function buildAssemblyCutawayCad(params: AssemblyCutawayParams): Group {
  const pool = createSurfacesMaterialPool()
  const group = new Group()
  group.name = `surfaces-cutaway-${params.preset}`

  const totalW = 1.6
  const totalH = 1.4

  if (params.preset === 'stone-veneer-wall') {
    const layers = [
      { depth: 0.003, mat: pool.paintFor(params.paintColorHex ?? '#f1efe8', params.paintFinish ?? 'eggshell'), wFrac: 1.0, hFrac: 1.0 },
      { depth: 0.013, mat: pool.drywallFor(params.drywallBoard ?? 'standard-1/2'), wFrac: 0.92, hFrac: 0.94 },
      { depth: 0.140, mat: pool.insulationFor(params.insulationKind ?? 'fiberglass-batt-r21'), wFrac: 0.84, hFrac: 0.88 },
      { depth: 0.012, mat: pool.sheathingFor(params.sheathingKind ?? 'osb-7/16'), wFrac: 0.75, hFrac: 0.81 },
      { depth: 0.004, mat: pool.make({ color: '#1f2937', roughness: 0.85 }), wFrac: 0.66, hFrac: 0.74 }, // 2-layer Grade D
      { depth: 0.006, mat: pool.metalFlashing(), wFrac: 0.57, hFrac: 0.67 }, // 2.5 lb metal lath
      { depth: 0.016, mat: pool.make({ color: '#a8a29e', roughness: 0.92 }), wFrac: 0.48, hFrac: 0.60 }, // Scratch coat
      { depth: 0.036, mat: pool.stoneVeneerFor(params.stoneVeneerKind ?? 'manufactured-stone-veneer'), wFrac: 0.39, hFrac: 0.53 },
    ]
    let z = 0
    for (const l of layers) {
      const w = totalW * l.wFrac
      const h = totalH * l.hFrac
      const mesh = new Mesh(applyWorldMeterBoxUvs(new BoxGeometry(w, h, l.depth), w, h, l.depth), l.mat)
      mesh.position.set(-totalW / 2 + w / 2, h / 2, z + l.depth / 2)
      group.add(mesh)
      z += l.depth + 0.002
    }
    return group
  }

  if (params.preset === 'wet-shower-wall') {
    const layers = [
      { depth: 0.089, mat: pool.framingStud(), wFrac: 1.0, hFrac: 1.0 },
      { depth: 0.089, mat: pool.insulationFor(params.insulationKind ?? 'rockwool-acoustic'), wFrac: 0.88, hFrac: 0.92 },
      { depth: 0.013, mat: pool.make({ color: '#94a3b8', roughness: 0.90 }), wFrac: 0.76, hFrac: 0.84 }, // Cement backer
      { depth: 0.004, mat: pool.make({ color: '#ef4444', roughness: 0.55 }), wFrac: 0.64, hFrac: 0.76 }, // RedGard waterproofing
      { depth: 0.006, mat: pool.make({ color: '#9ca3af', roughness: 0.92 }), wFrac: 0.56, hFrac: 0.70 }, // Thinset
      { depth: 0.010, mat: pool.tileFor(params.tileMaterial ?? 'porcelain'), wFrac: 0.48, hFrac: 0.64 },
    ]
    let z = 0
    for (const l of layers) {
      const w = totalW * l.wFrac
      const h = totalH * l.hFrac
      const mesh = new Mesh(applyWorldMeterBoxUvs(new BoxGeometry(w, h, l.depth), w, h, l.depth), l.mat)
      mesh.position.set(-totalW / 2 + w / 2, h / 2, z + l.depth / 2)
      group.add(mesh)
      z += l.depth + 0.002
    }
    return group
  }

  if (params.preset === 'floor-tile-stack') {
    const layers = [
      { depth: 0.019, mat: pool.sheathingFor(params.sheathingKind ?? 'osb-23/32-tg'), wFrac: 1.0, zFrac: 1.0 },
      { depth: 0.008, mat: pool.make({ color: '#94a3b8', roughness: 0.90 }), wFrac: 0.84, zFrac: 0.86 },
      { depth: 0.006, mat: pool.make({ color: '#9ca3af', roughness: 0.92 }), wFrac: 0.68, zFrac: 0.72 },
      { depth: 0.016, mat: params.tileMaterial ? pool.tileFor(params.tileMaterial) : pool.flooringFor(params.flooringKind ?? 'solid-hardwood'), wFrac: 0.54, zFrac: 0.58 },
    ]
    let y = 0
    for (const l of layers) {
      const w = totalW * l.wFrac
      const d = 1.0 * l.zFrac
      const mesh = new Mesh(applyWorldMeterBoxUvs(new BoxGeometry(w, l.depth, d), w, l.depth, d), l.mat)
      mesh.position.set(-totalW / 2 + w / 2, y + l.depth / 2, -0.5 + d / 2)
      group.add(mesh)
      y += l.depth + 0.004
    }
    return group
  }

  if (params.preset === 'roof-attic-stack') {
    const layers = [
      { depth: 0.016, mat: pool.drywallFor(params.drywallBoard ?? 'ceiling-sag-resistant-5/8'), wFrac: 1.0, zFrac: 1.0 },
      { depth: 0.240, mat: pool.insulationFor(params.insulationKind ?? 'blown-cellulose-r49'), wFrac: 0.86, zFrac: 0.88 },
      { depth: 0.016, mat: pool.sheathingFor(params.sheathingKind ?? 'osb-5/8'), wFrac: 0.73, zFrac: 0.76 },
      { depth: 0.005, mat: pool.make({ color: '#64748b', roughness: 0.78 }), wFrac: 0.60, zFrac: 0.64 },
      { depth: 0.018, mat: pool.roofingFor(params.roofingKind ?? 'asphalt-architectural'), wFrac: 0.48, zFrac: 0.54 },
    ]
    let y = 0
    for (const l of layers) {
      const w = totalW * l.wFrac
      const d = 1.0 * l.zFrac
      const mesh = new Mesh(applyWorldMeterBoxUvs(new BoxGeometry(w, l.depth, d), w, l.depth, d), l.mat)
      mesh.position.set(-totalW / 2 + w / 2, y + l.depth / 2, -0.5 + d / 2)
      group.add(mesh)
      y += l.depth + 0.003
    }
    return group
  }

  if (params.preset === 'act-ceiling-plenum') {
    // Stepped in X and Z with ceiling finish showcased prominently on top-front for elevated +Y/+Z studio camera
    const layers = [
      { depth: 0.032, mat: pool.make({ color: '#334155', roughness: 0.78 }), wFrac: 1.0, zFrac: 1.0 },
      { depth: 0.120, mat: pool.make({ color: '#64748b', roughness: 0.5, metalness: 0.4, opacity: 0.42 }), wFrac: 0.84, zFrac: 0.86 },
      { depth: 0.038, mat: pool.metalFlashing(), wFrac: 0.68, zFrac: 0.72 },
      { depth: 0.016, mat: pool.ceilingFor(params.ceilingSystem ?? 'act-drop-2x2'), wFrac: 0.54, zFrac: 0.58 },
    ]
    let y = 0
    for (const l of layers) {
      const w = totalW * l.wFrac
      const d = 1.0 * l.zFrac
      const mesh = new Mesh(applyWorldMeterBoxUvs(new BoxGeometry(w, l.depth, d), w, l.depth, d), l.mat)
      mesh.position.set(-totalW / 2 + w / 2, y + l.depth / 2, -0.5 + d / 2)
      group.add(mesh)
      y += l.depth + 0.004
    }
    return group
  }

  if (params.preset === 'exterior-deck-stack') {
    const layers = [
      { depth: 0.140, mat: pool.make({ color: '#9c7a4c', roughness: 0.80 }), wFrac: 1.0, zFrac: 1.0 },
      { depth: 0.004, mat: pool.make({ color: '#1f2937', roughness: 0.75 }), wFrac: 0.84, zFrac: 0.86 },
      { depth: 0.006, mat: pool.metalFlashing(), wFrac: 0.68, zFrac: 0.72 },
      { depth: 0.026, mat: pool.deckingFor(params.deckingKind ?? 'composite-trex'), wFrac: 0.54, zFrac: 0.58 },
    ]
    let y = 0
    for (const l of layers) {
      const w = totalW * l.wFrac
      const d = 1.0 * l.zFrac
      const mesh = new Mesh(applyWorldMeterBoxUvs(new BoxGeometry(w, l.depth, d), w, l.depth, d), l.mat)
      mesh.position.set(-totalW / 2 + w / 2, y + l.depth / 2, -0.5 + d / 2)
      group.add(mesh)
      y += l.depth + 0.004
    }
    return group
  }

  // Default: full 6-layer exterior wall assembly cutaway (stepped back-to-front so all 6 layers remain visible from +Z)
  // Interior Paint -> Drywall -> 2x6 Cavity Insulation -> OSB Sheathing -> Tyvek WRB -> Exterior Siding
  const layers = [
    { depth: 0.003, mat: pool.paintFor(params.paintColorHex ?? '#f1efe8', params.paintFinish ?? 'eggshell'), wFrac: 1.0, hFrac: 1.0 },
    { depth: 0.013, mat: pool.drywallFor(params.drywallBoard ?? 'standard-1/2'), wFrac: 0.88, hFrac: 0.92 },
    { depth: 0.140, mat: pool.insulationFor(params.insulationKind ?? 'fiberglass-batt-r21'), wFrac: 0.76, hFrac: 0.84 },
    { depth: 0.012, mat: pool.sheathingFor(params.sheathingKind ?? 'osb-7/16'), wFrac: 0.64, hFrac: 0.76 },
    { depth: 0.004, mat: pool.wrb(), wFrac: 0.53, hFrac: 0.68 },
    { depth: 0.016, mat: pool.sidingFor(params.sidingKind ?? 'fiber-cement-lap', params.paintColorHex), wFrac: 0.42, hFrac: 0.60 },
  ]
  let z = 0
  for (const l of layers) {
    const w = totalW * l.wFrac
    const h = totalH * l.hFrac
    const mesh = new Mesh(applyWorldMeterBoxUvs(new BoxGeometry(w, h, l.depth), w, h, l.depth), l.mat)
    mesh.position.set(-totalW / 2 + w / 2, h / 2, z + l.depth / 2)
    group.add(mesh)
    z += l.depth + 0.002
  }
  return group
}

export type SiteGradeCadParams = SiteGradeSpec & {
  readonly colorHex?: string
  readonly gridResolutionM?: number
  readonly includeSkirt?: boolean
  readonly showContours?: boolean
  readonly contourIntervalM?: number
}

function normalizeConvexCcw(poly: readonly Vec2[]): Vec2[] | null {
  if (poly.length < 3) return null
  let signedArea2 = 0
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!
    const b = poly[(i + 1) % poly.length]!
    signedArea2 += a[0] * b[1] - b[0] * a[1]
  }
  if (Math.abs(signedArea2) < 1e-6) return null
  const ordered: Vec2[] = signedArea2 > 0 ? poly.map((p) => [p[0], p[1]]) : [...poly].reverse().map((p) => [p[0], p[1]])
  for (let i = 0; i < ordered.length; i++) {
    const a = ordered[i]!
    const b = ordered[(i + 1) % ordered.length]!
    const c = ordered[(i + 2) % ordered.length]!
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])
    if (cross < -1e-6) return null
  }
  return ordered
}

function clipPolyAgainstConvexCcw(subject: readonly Vec2[], clipCcw: readonly Vec2[]): Vec2[] {
  let out: Vec2[] = subject.map((p) => [p[0], p[1]])
  for (let i = 0; i < clipCcw.length && out.length > 0; i++) {
    const a = clipCcw[i]!
    const b = clipCcw[(i + 1) % clipCcw.length]!
    const ex = b[0] - a[0]
    const ez = b[1] - a[1]
    const inside = (p: Vec2) => ex * (p[1] - a[1]) - ez * (p[0] - a[0]) >= -1e-9
    const intersect = (s: Vec2, e: Vec2): Vec2 => {
      const dx = e[0] - s[0]
      const dz = e[1] - s[1]
      const denom = ex * dz - ez * dx
      if (Math.abs(denom) < 1e-12) return [e[0], e[1]]
      const t = ((s[0] - a[0]) * ez - (s[1] - a[1]) * ex) / denom
      return [s[0] + dx * t, s[1] + dz * t]
    }
    const next: Vec2[] = []
    for (let j = 0; j < out.length; j++) {
      const s = out[(j + out.length - 1) % out.length]!
      const e = out[j]!
      const sIn = inside(s)
      const eIn = inside(e)
      if (eIn) {
        if (!sIn) next.push(intersect(s, e))
        next.push(e)
      } else if (sIn) {
        next.push(intersect(s, e))
      }
    }
    out = next
  }
  return out
}

/**
 * Pure Three.js 3D contoured sloped site-grade mesh builder (`buildSiteGradeCad`).
 * Generates a subdivided terrain surface following `slopeProfile` / `slopePct` / `elevationPoints` / `flatPads`,
 * a solid architectural earth-cut perimeter skirt down to `baseDatumY`, and optional topographic contour lines.
 */
export function buildSiteGradeCad(params: SiteGradeCadParams): Group {
  const group = new Group()
  group.name = 'surfaces-site-grade-cad'

  const validated = dedupAndValidatePolygon(params.polygon)
  if (!validated) return group
  const { poly, signedArea2 } = validated
  const pool = createSurfacesMaterialPool()
  const cleanParams: SiteGradeCadParams = { ...params, polygon: poly }

  const minX = Math.min(...poly.map((p) => p[0]))
  const maxX = Math.max(...poly.map((p) => p[0]))
  const minZ = Math.min(...poly.map((p) => p[1]))
  const maxZ = Math.max(...poly.map((p) => p[1]))
  const spanX = Math.max(0.5, maxX - minX)
  const spanZ = Math.max(0.5, maxZ - minZ)

  const res = safeNum(params.gridResolutionM, 0.85, 0.35, 3.0)
  const nx = Math.max(2, Math.min(72, Math.ceil(spanX / res)))
  const nz = Math.max(2, Math.min(72, Math.ceil(spanZ / res)))
  const stepX = spanX / nx
  const stepZ = spanZ / nz

  // Pre-sample grid elevations
  const gridY: number[][] = []
  let minY = Infinity
  let maxY = -Infinity
  for (let ix = 0; ix <= nx; ix++) {
    const col: number[] = []
    const x = minX + ix * stepX
    for (let iz = 0; iz <= nz; iz++) {
      const z = minZ + iz * stepZ
      const y = sampleSiteGradeElevation(cleanParams, x, z)
      if (y < minY) minY = y
      if (y > maxY) maxY = y
      col.push(y)
    }
    gridY.push(col)
  }

  // Emit upward-facing (+Y normal) triangles for all cells inside the site polygon
  const positions: number[] = []
  const uvs: number[] = []
  const contourSegs: number[] = []
  const showContours = params.showContours === true
  const contourStep = safeNum(params.contourIntervalM, 0.6096, 0.15, 5.0)
  const contourLevels: number[] = []
  if (showContours && Number.isFinite(minY) && Number.isFinite(maxY) && maxY - minY >= contourStep * 0.5) {
    const firstLvl = Math.ceil(minY / contourStep) * contourStep
    for (let lv = firstLvl; lv <= maxY - 0.02; lv += contourStep) {
      contourLevels.push(lv)
    }
  }

  const emitContourForTri = (
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    cx: number,
    cy: number,
    cz: number,
  ) => {
    const tMin = Math.min(ay, by, cy)
    const tMax = Math.max(ay, by, cy)
    for (const lv of contourLevels) {
      const lvProbe = lv + 1e-5
      if (lvProbe <= tMin || lvProbe >= tMax) continue
      const hits: Array<[number, number, number]> = []
      const edges: Array<[number, number, number, number, number, number]> = [
        [ax, ay, az, bx, by, bz],
        [bx, by, bz, cx, cy, cz],
        [cx, cy, cz, ax, ay, az],
      ]
      for (const [x0, y0, z0, x1, y1, z1] of edges) {
        if ((y0 < lvProbe && y1 >= lvProbe) || (y1 < lvProbe && y0 >= lvProbe)) {
          const denom = y1 - y0
          if (Math.abs(denom) > 1e-6) {
            const t = (lvProbe - y0) / denom
            hits.push([x0 + (x1 - x0) * t, lv + 0.015, z0 + (z1 - z0) * t])
          }
        }
      }
      if (hits.length >= 2) {
        contourSegs.push(hits[0]![0], hits[0]![1], hits[0]![2], hits[1]![0], hits[1]![1], hits[1]![2])
      }
    }
  }

  const uvScale =
    params.surfaceKind === 'topcast-driveway' || params.surfaceKind === 'concrete-swale' ? 1.0 : 0.25
  const convexCcw = normalizeConvexCcw(poly)

  // Decompose concave polygons into exact CCW triangles via Three.js `ShapeUtils.triangulateShape`
  const concaveTris: Array<{
    ccw: Vec2[]
    minX: number
    maxX: number
    minZ: number
    maxZ: number
  }> = []
  if (!convexCcw && poly.length >= 3) {
    const vecContour = poly.map(([x, z]) => new Vector2(x, z))
    const triIndices = ShapeUtils.triangulateShape(vecContour, [])
    for (const tri of triIndices) {
      const a = poly[tri[0]!]
      const b = poly[tri[1]!]
      const c = poly[tri[2]!]
      if (!a || !b || !c) continue
      const triCcw = normalizeConvexCcw([a, b, c])
      if (!triCcw) continue
      concaveTris.push({
        ccw: triCcw,
        minX: Math.min(a[0], b[0], c[0]),
        maxX: Math.max(a[0], b[0], c[0]),
        minZ: Math.min(a[1], b[1], c[1]),
        maxZ: Math.max(a[1], b[1], c[1]),
      })
    }
  }

  const emitUpwardTri = (
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    cx: number,
    cy: number,
    cz: number,
  ) => {
    // Ensure +Y upward normal: ((b - a) x (c - a)).y = (bz - az)*(cx - ax) - (bx - ax)*(cz - az)
    const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az)
    if (Math.abs(ny) < 1e-8) return
    if (ny > 0) {
      positions.push(ax, ay, az, bx, by, bz, cx, cy, cz)
      uvs.push(ax * uvScale, az * uvScale, bx * uvScale, bz * uvScale, cx * uvScale, cz * uvScale)
      if (contourLevels.length > 0) emitContourForTri(ax, ay, az, bx, by, bz, cx, cy, cz)
    } else {
      positions.push(ax, ay, az, cx, cy, cz, bx, by, bz)
      uvs.push(ax * uvScale, az * uvScale, cx * uvScale, cz * uvScale, bx * uvScale, bz * uvScale)
      if (contourLevels.length > 0) emitContourForTri(ax, ay, az, cx, cy, cz, bx, by, bz)
    }
  }

  for (let ix = 0; ix < nx; ix++) {
    const x0 = minX + ix * stepX
    const x1 = minX + (ix + 1) * stepX
    for (let iz = 0; iz < nz; iz++) {
      const z0 = minZ + iz * stepZ
      const z1 = minZ + (iz + 1) * stepZ

      const y00 = gridY[ix]![iz]!
      const y10 = gridY[ix + 1]![iz]!
      const y01 = gridY[ix]![iz + 1]!
      const y11 = gridY[ix + 1]![iz + 1]!

      if (convexCcw) {
        const in00 = pointInOrOnSimplePolygon2D(x0, z0, poly)
        const in10 = pointInOrOnSimplePolygon2D(x1, z0, poly)
        const in01 = pointInOrOnSimplePolygon2D(x0, z1, poly)
        const in11 = pointInOrOnSimplePolygon2D(x1, z1, poly)
        if (in00 && in10 && in01 && in11) {
          emitUpwardTri(x0, y00, z0, x0, y01, z1, x1, y10, z0)
          emitUpwardTri(x1, y10, z0, x0, y01, z1, x1, y11, z1)
        } else {
          // Exact Sutherland-Hodgman boundary clip so angled/trapezoidal edges meet earth-cut skirt watertight!
          const clipped = clipPolyAgainstConvexCcw(
            [
              [x0, z0],
              [x1, z0],
              [x1, z1],
              [x0, z1],
            ],
            convexCcw,
          )
          if (clipped.length >= 3) {
            const verts = clipped.map(([vx, vz]) => [vx, sampleSiteGradeElevation(cleanParams, vx, vz), vz] as const)
            const v0 = verts[0]!
            for (let k = 1; k < verts.length - 1; k++) {
              const va = verts[k]!
              const vb = verts[k + 1]!
              emitUpwardTri(v0[0], v0[1], v0[2], va[0], va[1], va[2], vb[0], vb[1], vb[2])
            }
          }
        }
      } else if (concaveTris.length > 0) {
        const cellQuad: readonly Vec2[] = [
          [x0, z0],
          [x1, z0],
          [x1, z1],
          [x0, z1],
        ]
        for (const tri of concaveTris) {
          if (x1 <= tri.minX + 1e-6 || x0 >= tri.maxX - 1e-6 || z1 <= tri.minZ + 1e-6 || z0 >= tri.maxZ - 1e-6) {
            continue
          }
          const clipped = clipPolyAgainstConvexCcw(cellQuad, tri.ccw)
          if (clipped.length >= 3) {
            const verts = clipped.map(([vx, vz]) => [vx, sampleSiteGradeElevation(cleanParams, vx, vz), vz] as const)
            const v0 = verts[0]!
            for (let k = 1; k < verts.length - 1; k++) {
              const va = verts[k]!
              const vb = verts[k + 1]!
              emitUpwardTri(v0[0], v0[1], v0[2], va[0], va[1], va[2], vb[0], vb[1], vb[2])
            }
          }
        }
      } else {
        const cx = (x0 + x1) / 2
        const cz = (z0 + z1) / 2
        if (!pointInOrOnSimplePolygon2D(cx, cz, poly)) continue
        emitUpwardTri(x0, y00, z0, x0, y01, z1, x1, y10, z0)
        emitUpwardTri(x1, y10, z0, x0, y01, z1, x1, y11, z1)
      }
    }
  }

  if (positions.length > 0) {
    const topGeo = new BufferGeometry()
    topGeo.setAttribute('position', new Float32BufferAttribute(positions, 3))
    topGeo.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
    topGeo.computeVertexNormals()
    const topMat = pool.siteGradeFor(params.surfaceKind ?? 'native-hillside', params.colorHex)
    const topMesh = new Mesh(topGeo, topMat)
    topMesh.name = 'site-grade-terrain-top'
    topMesh.receiveShadow = true
    group.add(topMesh)
  }

  // Watertight architectural earth-cut side skirt around the polygon perimeter down to baseDatumY
  if (params.includeSkirt !== false) {
    const safeMinY = Number.isFinite(minY) ? minY : 0
    const baseY = safeNum(params.baseDatumY, Math.min(-0.6, safeMinY - 0.5), -1e4, 1e4)
    const effectiveBaseY = Math.min(baseY, safeMinY - 0.02)
    const outwardPositiveSign = signedArea2 >= 0
    const skirtPos: number[] = []
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]!
      const b = poly[(i + 1) % poly.length]!
      const segLen = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (segLen < 1e-6) continue
      const subDiv = Math.max(1, Math.min(80, Math.ceil(segLen / res)))
      for (let s = 0; s < subDiv; s++) {
        const t0 = s / subDiv
        const t1 = (s + 1) / subDiv
        const x0 = a[0] + (b[0] - a[0]) * t0
        const z0 = a[1] + (b[1] - a[1]) * t0
        const x1 = a[0] + (b[0] - a[0]) * t1
        const z1 = a[1] + (b[1] - a[1]) * t1
        const y0 = Math.max(effectiveBaseY, sampleSiteGradeElevation(cleanParams, x0, z0))
        const y1 = Math.max(effectiveBaseY, sampleSiteGradeElevation(cleanParams, x1, z1))
        if (outwardPositiveSign) {
          skirtPos.push(x0, y0, z0, x1, y1, z1, x0, effectiveBaseY, z0)
          skirtPos.push(x1, y1, z1, x1, effectiveBaseY, z1, x0, effectiveBaseY, z0)
        } else {
          skirtPos.push(x0, y0, z0, x0, effectiveBaseY, z0, x1, y1, z1)
          skirtPos.push(x1, y1, z1, x0, effectiveBaseY, z0, x1, effectiveBaseY, z1)
        }
      }
    }
    if (skirtPos.length > 0) {
      const skirtGeo = new BufferGeometry()
      skirtGeo.setAttribute('position', new Float32BufferAttribute(skirtPos, 3))
      skirtGeo.computeVertexNormals()
      const skirtMesh = new Mesh(skirtGeo, pool.earthCutSkirt())
      skirtMesh.name = 'site-grade-earth-skirt'
      skirtMesh.receiveShadow = true
      group.add(skirtMesh)
    }
  }

  if (contourSegs.length > 0) {
    const cGeo = new BufferGeometry()
    cGeo.setAttribute('position', new Float32BufferAttribute(contourSegs, 3))
    const cMat = new LineBasicMaterial({ color: '#d6e3c2', transparent: true, opacity: 0.45 })
    const lines = new LineSegments(cGeo, cMat)
    lines.name = 'site-grade-contours'
    lines.raycast = () => {}
    group.add(lines)
  }

  return group
}
