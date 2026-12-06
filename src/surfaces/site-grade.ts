/**
 * Pure Site Grading, Sloped Terrain Elevation Sampling & Wall Grade Profile Math (`src/surfaces/site-grade.ts`).
 *
 * Framework-free TypeScript: zero `three`, `react`, `@pascal-app/*`, `next`, or `node:*`.
 */

import { polygonArea2D } from '@kruschdev/pascal-mep-kernel/anatomy'
import {
  type GradeElevationPoint,
  type GradeSlopeProfilePoint,
  SITE_GRADE_UNIT_COST_USD_PER_SQFT,
  SQM_TO_SQFT,
  type SiteGradeFlatPad,
  type SiteGradeSurfaceKind,
  type Vec2,
  type WallGradeProfilePoint,
  round2,
  round3,
} from './tables'

export type SiteGradeSpec = {
  readonly polygon: readonly Vec2[]
  readonly surfaceKind?: SiteGradeSurfaceKind
  readonly slopeAxis?: 'z' | 'x'
  /** Ordered elevation contour stations along `slopeAxis` (world meters). */
  readonly slopeProfile?: readonly GradeSlopeProfilePoint[]
  /** Uniform slope percentage (e.g. `5` = 5% grade = 6" fall over 10 ft) when `slopeProfile` is omitted. */
  readonly slopePct?: number
  /** Compass/plan direction of ascending slope in degrees (`0` = +X, `90` = +Z, `-90` = -Z). */
  readonly slopeDirectionDeg?: number
  /** Reference elevation at polygon centroid (m) when using uniform `slopePct`. */
  readonly originElevationY?: number
  /** Optional local 3D spot elevation overrides blended smoothly via inverse-distance weighting. */
  readonly elevationPoints?: readonly GradeElevationPoint[]
  /** Optional flat graded pads (e.g. garage pad, building footprint cut, courtyard terrace) carved smoothly into slope. */
  readonly flatPads?: readonly SiteGradeFlatPad[]
  /** Bottom earth-skirt datum elevation in meters (e.g. street/reservoir base). */
  readonly baseDatumY?: number
}

export type SiteGradeMetrics = {
  readonly planAreaSqft: number
  readonly slopedAreaSqft: number
  readonly minElevationM: number
  readonly maxElevationM: number
  readonly verticalRiseM: number
  readonly effectiveSlopePct: number
  readonly maxLocalSlopePct: number
  readonly earthVolumeCuYd: number
  readonly estimatedCostUsd: number
}

function finiteOr(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

function safeCoord(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback
  return Math.max(-1e4, Math.min(1e4, n))
}

function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t))
  return c * c * (3 - 2 * c)
}

export function pointInSimplePolygon2D(x: number, z: number, poly: readonly Vec2[]): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Array.isArray(poly) || poly.length < 3) return false
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = safeCoord(poly[i]?.[0], 0)
    const zi = safeCoord(poly[i]?.[1], 0)
    const xj = safeCoord(poly[j]?.[0], 0)
    const zj = safeCoord(poly[j]?.[1], 0)
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi
    if (intersect) inside = !inside
  }
  return inside
}

function pointOnSegment2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  eps: number,
): boolean {
  const dx = bx - ax
  const dz = bz - az
  const lenSq = dx * dx + dz * dz
  if (lenSq <= eps * eps) {
    return Math.hypot(px - ax, pz - az) <= eps
  }
  const t = ((px - ax) * dx + (pz - az) * dz) / lenSq
  const clampedT = Math.max(0, Math.min(1, t))
  const projX = ax + clampedT * dx
  const projZ = az + clampedT * dz
  return Math.hypot(px - projX, pz - projZ) <= eps
}

export function pointInOrOnSimplePolygon2D(
  x: number,
  z: number,
  poly: readonly Vec2[],
  eps = 1e-6,
): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Array.isArray(poly) || poly.length < 3) return false
  const safeEps = Number.isFinite(eps) ? Math.max(0, eps) : 1e-6
  const sx = safeCoord(x, 0)
  const sz = safeCoord(z, 0)
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = safeCoord(poly[i]?.[0], 0)
    const zi = safeCoord(poly[i]?.[1], 0)
    const xj = safeCoord(poly[j]?.[0], 0)
    const zj = safeCoord(poly[j]?.[1], 0)
    if (pointOnSegment2D(sx, sz, xi, zi, xj, zj, safeEps)) return true
  }
  return pointInSimplePolygon2D(sx, sz, poly)
}

/**
 * Evaluate exact terrain elevation `Y` (meters) at world `(x, z)` from a `SiteGradeSpec`.
 *
 * Resolution order:
 * 1. Piecewise-linear contour interpolation along `slopeAxis` (`slopeProfile`), OR uniform planar grade (`slopePct` + `slopeDirectionDeg`).
 * 2. Smooth inverse-distance blending of optional `elevationPoints` spot elevations (within `8 m` influence radius).
 * 3. Smoothly blended `flatPads` (e.g. excavated garage pad or upper terrace pad) with configurable transition apron `blendM`.
 */
export function sampleSiteGradeElevation(spec: SiteGradeSpec, x: number, z: number): number {
  const sx = finiteOr(x, 0)
  const sz = finiteOr(z, 0)

  let y = finiteOr(spec.originElevationY, 0)

  const finiteProfile = Array.isArray(spec.slopeProfile)
    ? spec.slopeProfile.filter(
        (p): p is GradeSlopeProfilePoint =>
          Boolean(p) && Number.isFinite(p.axisCoord) && Number.isFinite(p.elevationY),
      )
    : []
  if (finiteProfile.length >= 2) {
    const sorted = [...finiteProfile].sort((a, b) => a.axisCoord - b.axisCoord)
    const coord = spec.slopeAxis === 'x' ? sx : sz
    if (coord <= sorted[0]!.axisCoord) {
      y = sorted[0]!.elevationY
    } else if (coord >= sorted[sorted.length - 1]!.axisCoord) {
      y = sorted[sorted.length - 1]!.elevationY
    } else {
      for (let i = 0; i < sorted.length - 1; i++) {
        const a = sorted[i]!
        const b = sorted[i + 1]!
        if (coord >= a.axisCoord && coord <= b.axisCoord) {
          const span = b.axisCoord - a.axisCoord
          const t = span > 1e-6 ? (coord - a.axisCoord) / span : 0
          // Slight smoothstep interpolation so hillside contours curve organically like A3.10/A4.10
          const s = 0.65 * t + 0.35 * smoothstep01(t)
          y = a.elevationY + (b.elevationY - a.elevationY) * s
          break
        }
      }
    }
  } else if (typeof spec.slopePct === 'number' && Number.isFinite(spec.slopePct) && Math.abs(spec.slopePct) > 1e-6) {
    const poly = spec.polygon
    let cx = 0
    let cz = 0
    if (Array.isArray(poly) && poly.length > 0) {
      for (const p of poly) {
        cx += finiteOr(p[0], 0)
        cz += finiteOr(p[1], 0)
      }
      cx /= poly.length
      cz /= poly.length
    }
    const rad = (finiteOr(spec.slopeDirectionDeg, -90) * Math.PI) / 180
    const dx = sx - cx
    const dz = sz - cz
    const along = dx * Math.cos(rad) + dz * Math.sin(rad)
    y += along * (spec.slopePct / 100)
  }

  // Optional local 3D spot elevations (smooth IDW blending)
  if (Array.isArray(spec.elevationPoints) && spec.elevationPoints.length > 0) {
    let wSum = 0
    let ySum = 0
    const radius = 8.0
    for (const pt of spec.elevationPoints) {
      if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.z) || !Number.isFinite(pt.elevationY)) continue
      const d = Math.hypot(sx - pt.x, sz - pt.z)
      if (d < 0.05) {
        y = pt.elevationY
        wSum = 0
        break
      }
      if (d < radius) {
        const w = Math.pow(1 - d / radius, 2) / (d * d + 0.25)
        wSum += w
        ySum += w * pt.elevationY
      }
    }
    if (wSum > 0) {
      const blend = Math.min(1, wSum / (wSum + 0.25))
      y = y * (1 - blend) + (ySum / wSum) * blend
    }
  }

  // Optional excavated/leveled building & courtyard pads with smooth side aprons
  if (Array.isArray(spec.flatPads) && spec.flatPads.length > 0) {
    for (const pad of spec.flatPads) {
      if (!pad || typeof pad !== 'object') continue
      const minX = Math.min(finiteOr(pad.minX, 0), finiteOr(pad.maxX, 0))
      const maxX = Math.max(finiteOr(pad.minX, 0), finiteOr(pad.maxX, 0))
      const minZ = Math.min(finiteOr(pad.minZ, 0), finiteOr(pad.maxZ, 0))
      const maxZ = Math.max(finiteOr(pad.minZ, 0), finiteOr(pad.maxZ, 0))
      const padY = finiteOr(pad.elevationY, 0)
      const blendM = Math.max(0.05, finiteOr(pad.blendM, 0.75))

      const dx = sx < minX ? minX - sx : sx > maxX ? sx - maxX : 0
      const dz = sz < minZ ? minZ - sz : sz > maxZ ? sz - maxZ : 0
      const dist = Math.hypot(dx, dz)
      if (dist <= 0) {
        y = padY
      } else if (dist < blendM) {
        const w = 1 - smoothstep01(dist / blendM)
        y = y * (1 - w) + padY * w
      }
    }
  }

  return y
}

/**
 * Sample sloped/stepped bottom wall elevation (`bottomYM`) at distance `u` along a wall of length `lenM`.
 */
export function sampleWallGradeProfile(
  lenM: number,
  profile: readonly WallGradeProfilePoint[] | undefined,
  u: number,
): number {
  if (!Array.isArray(profile) || profile.length === 0) return 0
  const sorted = [...profile]
    .filter((p) => Number.isFinite(p.u) && Number.isFinite(p.bottomYM))
    .sort((a, b) => a.u - b.u)
  if (sorted.length === 0) return 0
  const cu = Math.max(0, Math.min(Math.max(0, lenM), finiteOr(u, 0)))
  if (sorted.length === 1 || cu <= sorted[0]!.u) return sorted[0]!.bottomYM
  if (cu >= sorted[sorted.length - 1]!.u) return sorted[sorted.length - 1]!.bottomYM
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i]!
    const b = sorted[i + 1]!
    if (cu >= a.u && cu <= b.u) {
      const span = b.u - a.u
      const t = span > 1e-6 ? (cu - a.u) / span : 0
      return a.bottomYM + (b.bottomYM - a.bottomYM) * t
    }
  }
  return 0
}

/**
 * Compute deterministic plan area, sloped surface area, slope %, earth volume (cu yd),
 * and installed surface cost for a `surfaces:site-grade` node.
 */
export function computeSiteGradeMetrics(spec: SiteGradeSpec): SiteGradeMetrics {
  const rawPoly = spec.polygon
  if (!Array.isArray(rawPoly) || rawPoly.length < 3) {
    return {
      planAreaSqft: 0,
      slopedAreaSqft: 0,
      minElevationM: 0,
      maxElevationM: 0,
      verticalRiseM: 0,
      effectiveSlopePct: 0,
      maxLocalSlopePct: 0,
      earthVolumeCuYd: 0,
      estimatedCostUsd: 0,
    }
  }

  const poly: Vec2[] = rawPoly.map((p) => [safeCoord(p?.[0], 0), safeCoord(p?.[1], 0)])
  const cleanSpec: SiteGradeSpec = { ...spec, polygon: poly }
  const rawAreaSqm = polygonArea2D(poly)
  const planAreaSqm = Number.isFinite(rawAreaSqm) ? Math.max(0, rawAreaSqm) : 0
  const planAreaSqft = round2(planAreaSqm * SQM_TO_SQFT)
  const minX = Math.min(...poly.map((p) => p[0]))
  const maxX = Math.max(...poly.map((p) => p[0]))
  const minZ = Math.min(...poly.map((p) => p[1]))
  const maxZ = Math.max(...poly.map((p) => p[1]))
  const spanX = Math.max(0.25, maxX - minX)
  const spanZ = Math.max(0.25, maxZ - minZ)

  const nx = Math.max(4, Math.min(24, Math.ceil(spanX / 1.5)))
  const nz = Math.max(4, Math.min(24, Math.ceil(spanZ / 1.5)))
  const stepX = spanX / nx
  const stepZ = spanZ / nz

  let minY = Infinity
  let maxY = -Infinity
  let maxLocalSlope = 0
  let sumSlopeFactor = 0
  let sumDepthM = 0
  let samples = 0
  const baseDatumY = safeCoord(spec.baseDatumY, -1.0)

  for (let ix = 0; ix <= nx; ix++) {
    for (let iz = 0; iz <= nz; iz++) {
      const x = minX + ix * stepX
      const z = minZ + iz * stepZ
      if (!pointInOrOnSimplePolygon2D(x, z, poly)) continue
      const y = sampleSiteGradeElevation(cleanSpec, x, z)
      if (y < minY) minY = y
      if (y > maxY) maxY = y

      const stepMagX = Math.min(0.5, stepX)
      const dxStep =
        (ix === nx && nx > 0) ||
        (!pointInOrOnSimplePolygon2D(x + stepMagX, z, poly) && pointInOrOnSimplePolygon2D(x - stepMagX, z, poly))
          ? -stepMagX
          : stepMagX
      const stepMagZ = Math.min(0.5, stepZ)
      const dzStep =
        (iz === nz && nz > 0) ||
        (!pointInOrOnSimplePolygon2D(x, z + stepMagZ, poly) && pointInOrOnSimplePolygon2D(x, z - stepMagZ, poly))
          ? -stepMagZ
          : stepMagZ
      const yDx = sampleSiteGradeElevation(cleanSpec, x + dxStep, z)
      const yDz = sampleSiteGradeElevation(cleanSpec, x, z + dzStep)
      const gx = (yDx - y) / dxStep
      const gz = (yDz - y) / dzStep
      const grad = Math.hypot(gx, gz)
      if (grad > maxLocalSlope) maxLocalSlope = grad
      sumSlopeFactor += Math.sqrt(1 + grad * grad)
      sumDepthM += Math.max(0, y - baseDatumY)
      samples += 1
    }
  }
  for (const [vx, vz] of poly) {
    const vy = sampleSiteGradeElevation(cleanSpec, vx, vz)
    if (vy < minY) minY = vy
    if (vy > maxY) maxY = vy
  }
  if (samples === 0) {
    let cx = 0
    let cz = 0
    for (const p of poly) {
      cx += p[0]
      cz += p[1]
    }
    cx /= poly.length
    cz /= poly.length
    const y = sampleSiteGradeElevation(cleanSpec, cx, cz)
    if (y < minY) minY = y
    if (y > maxY) maxY = y
    sumSlopeFactor = 1
    sumDepthM = Math.max(0, y - baseDatumY)
    samples = 1
  }

  if (!Number.isFinite(minY)) minY = 0
  if (!Number.isFinite(maxY)) maxY = 0
  const verticalRiseM = Math.max(0, maxY - minY)
  const avgSlopeFactor = samples > 0 ? sumSlopeFactor / samples : 1
  const slopedAreaSqft = round2(planAreaSqft * avgSlopeFactor)
  const finiteProfile = Array.isArray(spec.slopeProfile)
    ? spec.slopeProfile.filter(
        (p): p is GradeSlopeProfilePoint =>
          Boolean(p) && Number.isFinite(p.axisCoord) && Number.isFinite(p.elevationY),
      )
    : []
  const hasProfile = finiteProfile.length >= 2
  const dirRad = (finiteOr(spec.slopeDirectionDeg, -90) * Math.PI) / 180
  let projSpanM = 0
  if (!hasProfile) {
    let minProj = Infinity
    let maxProj = -Infinity
    const cosD = Math.cos(dirRad)
    const sinD = Math.sin(dirRad)
    for (const [vx, vz] of poly) {
      const pr = vx * cosD + vz * sinD
      if (pr < minProj) minProj = pr
      if (pr > maxProj) maxProj = pr
    }
    if (Number.isFinite(maxProj - minProj)) projSpanM = maxProj - minProj
  }
  const runM = hasProfile
    ? Math.max(0.5, spec.slopeAxis === 'x' ? spanX : spanZ)
    : Math.max(0.5, projSpanM > 0.25 ? projSpanM : Math.abs(spanX * Math.cos(dirRad)) + Math.abs(spanZ * Math.sin(dirRad)))
  const effectiveSlopePct = round2((verticalRiseM / runM) * 100)
  const maxLocalSlopePct = round2(maxLocalSlope * 100)
  const avgDepthM = samples > 0 ? sumDepthM / samples : 0
  const earthVolumeCuM = planAreaSqm * avgDepthM
  const earthVolumeCuYd = round2(earthVolumeCuM * 1.30795)
  const kind = spec.surfaceKind ?? 'native-hillside'
  const unitUsd =
    typeof kind === 'string' && Object.hasOwn(SITE_GRADE_UNIT_COST_USD_PER_SQFT, kind)
      ? SITE_GRADE_UNIT_COST_USD_PER_SQFT[kind]
      : 3.5
  const estimatedCostUsd = round2(slopedAreaSqft * unitUsd)

  return {
    planAreaSqft,
    slopedAreaSqft,
    minElevationM: round3(minY),
    maxElevationM: round3(maxY),
    verticalRiseM: round3(verticalRiseM),
    effectiveSlopePct,
    maxLocalSlopePct,
    earthVolumeCuYd,
    estimatedCostUsd,
  }
}

const CU_M_TO_CU_YD = 1.3079506193

export type SubsurfaceRemediationZone = {
  readonly id?: string
  readonly polygon: readonly Vec2[]
  readonly bottomElevationM: number
  readonly topElevationM: number
  readonly material?: 'clsm' | 'engineered-fill' | 'crushed-rock'
}

export type CutFillEarthworkOptions = {
  /** Optional `GRADING LIMIT` boundary polygon; points outside are excluded. */
  readonly gradingLimitPolygon?: readonly Vec2[]
  /** Optional out-of-scope polygons (e.g., `PER SEPARATE B-PERMIT`) excluded from quantities. */
  readonly excludedPolygons?: readonly (readonly Vec2[])[]
  /** Optional over-excavation + CLSM/slurry backfill zones (e.g., Bottom 87.5 / CLSM to 93.0). */
  readonly remediationZones?: readonly SubsurfaceRemediationZone[]
  /** Grid divisions along X and Z (clamped to 4..48, default 16). */
  readonly gridDivisions?: number
}

export type CutFillEarthworkReport = {
  readonly gradedAreaSqft: number
  readonly cutCuYd: number
  readonly fillCuYd: number
  /** Positive = net export (more cut than fill); negative = net import. */
  readonly netExportCuYd: number
  readonly clsmBackfillCuYd: number
  /** Non-CLSM remediation backfill (`engineered-fill`, `crushed-rock`) volume in cubic yards. */
  readonly otherRemediationBackfillCuYd: number
  readonly maxCutM: number
  readonly maxFillM: number
}

function sanitizePolygon(poly: readonly Vec2[] | undefined): Vec2[] | null {
  if (!Array.isArray(poly) || poly.length < 3) return null
  const out: Vec2[] = []
  for (const p of poly) {
    if (!Array.isArray(p)) return null
    out.push([safeCoord(p[0], 0), safeCoord(p[1], 0)])
  }
  return out
}

/**
 * Computes dual-surface Existing vs. Proposed Cut/Fill earthwork volumes (`cu yd`)
 * with optional `GRADING LIMIT` / separate-permit exclusion masks and CLSM remediation zones.
 */
export function computeCutFillEarthwork(
  existingSpec: SiteGradeSpec,
  proposedSpec: SiteGradeSpec,
  options: CutFillEarthworkOptions = {},
): CutFillEarthworkReport {
  const poly = sanitizePolygon(proposedSpec.polygon)
  if (!poly) {
    return {
      gradedAreaSqft: 0,
      cutCuYd: 0,
      fillCuYd: 0,
      netExportCuYd: 0,
      clsmBackfillCuYd: 0,
      otherRemediationBackfillCuYd: 0,
      maxCutM: 0,
      maxFillM: 0,
    }
  }

  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const [x, z] of poly) {
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (z < minZ) minZ = z
    if (z > maxZ) maxZ = z
  }

  const div = Math.max(4, Math.min(48, Math.round(finiteOr(options.gridDivisions, 16))))
  const spanX = Math.max(0.01, maxX - minX)
  const spanZ = Math.max(0.01, maxZ - minZ)
  const stepX = spanX / div
  const stepZ = spanZ / div
  const cellAreaSqm = stepX * stepZ

  const limitPoly = sanitizePolygon(options.gradingLimitPolygon)
  const excludedPolys: Vec2[][] = []
  if (Array.isArray(options.excludedPolygons)) {
    for (const ep of options.excludedPolygons) {
      const clean = sanitizePolygon(ep)
      if (clean) excludedPolys.push(clean)
    }
  }

  let gradedAreaSqm = 0
  let cutCuM = 0
  let fillCuM = 0
  let maxCutM = 0
  let maxFillM = 0

  for (let ix = 0; ix < div; ix += 1) {
    const x = minX + (ix + 0.5) * stepX
    for (let iz = 0; iz < div; iz += 1) {
      const z = minZ + (iz + 0.5) * stepZ
      if (!pointInOrOnSimplePolygon2D(x, z, poly)) continue
      if (limitPoly && !pointInOrOnSimplePolygon2D(x, z, limitPoly)) continue
      if (excludedPolys.some((ep) => pointInOrOnSimplePolygon2D(x, z, ep))) continue

      gradedAreaSqm += cellAreaSqm
      const yExist = sampleSiteGradeElevation(existingSpec, x, z)
      const yProp = sampleSiteGradeElevation(proposedSpec, x, z)
      const delta = yProp - yExist // >0 = fill, <0 = cut
      if (delta < 0) {
        const cut = -delta
        cutCuM += cut * cellAreaSqm
        if (cut > maxCutM) maxCutM = cut
      } else if (delta > 0) {
        fillCuM += delta * cellAreaSqm
        if (delta > maxFillM) maxFillM = delta
      }
    }
  }

  let clsmCuM = 0
  let otherRemediationCuM = 0
  if (Array.isArray(options.remediationZones)) {
    const hasScopeMasks = limitPoly !== null || excludedPolys.length > 0
    for (const zone of options.remediationZones) {
      if (!zone) continue
      if (!Number.isFinite(zone.topElevationM) || !Number.isFinite(zone.bottomElevationM)) continue
      const cleanZonePoly = sanitizePolygon(zone.polygon)
      if (!cleanZonePoly) continue
      const topElev = safeCoord(zone.topElevationM, 0)
      const botElev = safeCoord(zone.bottomElevationM, 0)
      const thicknessM = topElev - botElev
      if (!Number.isFinite(thicknessM) || thicknessM <= 0) continue

      let areaSqm = 0
      if (!hasScopeMasks) {
        areaSqm = Math.abs(polygonArea2D(cleanZonePoly as [number, number][]))
      } else {
        // Integrate masked area inside the remediation zone so out-of-scope permit/grading exclusions apply consistently
        let zMinX = Infinity
        let zMaxX = -Infinity
        let zMinZ = Infinity
        let zMaxZ = -Infinity
        for (const [zx, zz] of cleanZonePoly) {
          if (zx < zMinX) zMinX = zx
          if (zx > zMaxX) zMaxX = zx
          if (zz < zMinZ) zMinZ = zz
          if (zz > zMaxZ) zMaxZ = zz
        }
        const zSpanX = Math.max(0.01, zMaxX - zMinX)
        const zSpanZ = Math.max(0.01, zMaxZ - zMinZ)
        const zStepX = zSpanX / div
        const zStepZ = zSpanZ / div
        const zCellSqm = zStepX * zStepZ
        for (let ix = 0; ix < div; ix += 1) {
          const x = zMinX + (ix + 0.5) * zStepX
          for (let iz = 0; iz < div; iz += 1) {
            const z = zMinZ + (iz + 0.5) * zStepZ
            if (!pointInOrOnSimplePolygon2D(x, z, cleanZonePoly)) continue
            if (limitPoly && !pointInOrOnSimplePolygon2D(x, z, limitPoly)) continue
            if (excludedPolys.some((ep) => pointInOrOnSimplePolygon2D(x, z, ep))) continue
            areaSqm += zCellSqm
          }
        }
      }

      if (Number.isFinite(areaSqm) && areaSqm > 0) {
        if ((zone.material ?? 'clsm') === 'clsm') {
          clsmCuM += areaSqm * thicknessM
        } else {
          otherRemediationCuM += areaSqm * thicknessM
        }
      }
    }
  }

  const cutCuYd = round2(cutCuM * CU_M_TO_CU_YD)
  const fillCuYd = round2(fillCuM * CU_M_TO_CU_YD)
  return {
    gradedAreaSqft: round2(gradedAreaSqm * SQM_TO_SQFT),
    cutCuYd,
    fillCuYd,
    netExportCuYd: round2((cutCuM - fillCuM) * CU_M_TO_CU_YD),
    clsmBackfillCuYd: round2(clsmCuM * CU_M_TO_CU_YD),
    otherRemediationBackfillCuYd: round2(otherRemediationCuM * CU_M_TO_CU_YD),
    maxCutM: round3(maxCutM),
    maxFillM: round3(maxFillM),
  }
}

export type UndergroundUtilityRun = {
  readonly id?: string
  readonly trade: 'SD' | 'SS' | 'W' | 'FW' | 'E' | 'G' | 'RW' | 'IRR'
  readonly startXZ: Vec2
  readonly endXZ: Vec2
  /** Pipe invert (bottom inside) elevation at `startXZ` in meters. */
  readonly startInvertY: number
  /** Pipe invert (bottom inside) elevation at `endXZ` in meters. */
  readonly endInvertY: number
  /** Nominal outer diameter / ductbank height in meters. */
  readonly outerDiameterM: number
}

export type PipeCoverEvaluation = {
  readonly minObservedCoverM: number
  readonly requiredMinCoverM: number
  readonly needsConcreteBlanket: boolean
  readonly blanketLengthM: number
  readonly worstPointXZ: Vec2
  readonly slopePct: number
}

/**
 * Evaluates burial cover depth (`gradeY(x,z) - pipeCrownY`) along an underground utility run
 * against a minimum cover threshold (default `0.9144 m` = `3'-0"`, flagging concrete blanket protection).
 */
export function evaluateUndergroundPipeCover(
  gradeSpec: SiteGradeSpec,
  run: UndergroundUtilityRun,
  requiredMinCoverM = 0.9144,
  samples = 24,
): PipeCoverEvaluation {
  const sx = safeCoord(run?.startXZ?.[0], 0)
  const sz = safeCoord(run?.startXZ?.[1], 0)
  const ex = safeCoord(run?.endXZ?.[0], 0)
  const ez = safeCoord(run?.endXZ?.[1], 0)
  const sInv = finiteOr(run.startInvertY, 0)
  const eInv = finiteOr(run.endInvertY, 0)
  const od = Math.max(0.02, finiteOr(run.outerDiameterM, 0.3048))
  const minReq = Math.max(0, finiteOr(requiredMinCoverM, 0.9144))
  const n = Math.max(2, Math.min(200, Math.round(finiteOr(samples, 24))))
  const horizLen = Math.hypot(ex - sx, ez - sz)
  const slopePct = horizLen > 1e-4 ? round2((Math.abs(sInv - eInv) / horizLen) * 100) : 0

  let minObservedCoverM = Infinity
  let worstPointXZ: Vec2 = [sx, sz]
  let deficientSteps = 0
  let prevCover = 0

  for (let i = 0; i <= n; i += 1) {
    const t = i / n
    const x = sx + (ex - sx) * t
    const z = sz + (ez - sz) * t
    const crownY = sInv + (eInv - sInv) * t + od
    const gradeY = sampleSiteGradeElevation(gradeSpec, x, z)
    const cover = gradeY - crownY
    if (cover < minObservedCoverM) {
      minObservedCoverM = cover
      worstPointXZ = [round3(x), round3(z)]
    }
    if (i > 0) {
      if (prevCover < minReq && cover < minReq) {
        deficientSteps += 1
      } else if (prevCover < minReq || cover < minReq) {
        const span = Math.abs(cover - prevCover)
        deficientSteps += span > 1e-9 ? (minReq - Math.min(prevCover, cover)) / span : 1
      }
    }
    prevCover = cover
  }

  if (!Number.isFinite(minObservedCoverM)) minObservedCoverM = 0
  const needsConcreteBlanket = minObservedCoverM < minReq
  const blanketLengthM = needsConcreteBlanket ? round3((deficientSteps / n) * horizLen) : 0

  return {
    minObservedCoverM: round3(minObservedCoverM),
    requiredMinCoverM: round3(minReq),
    needsConcreteBlanket,
    blanketLengthM,
    worstPointXZ,
    slopePct,
  }
}

export type UtilityClearanceResult = {
  readonly crossesInPlan: boolean
  readonly hasConflict: boolean
  readonly crossingPointXZ: Vec2 | null
  /** Positive = clear vertical gap between outer shells; negative = 3D clash overlap; `null` when runs do not cross/overlap in plan. */
  readonly verticalClearanceM: number | null
  readonly requiredVerticalClearanceM: number
  readonly reason: string
}

function projectPointToSegment2D(
  px: number,
  pz: number,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
): { param: number; dist: number } {
  const dx = x2 - x1
  const dz = z2 - z1
  const lenSq = dx * dx + dz * dz
  if (lenSq < 1e-12) {
    return { param: 0, dist: Math.hypot(px - x1, pz - z1) }
  }
  const param = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / lenSq))
  return { param, dist: Math.hypot(px - (x1 + param * dx), pz - (z1 + param * dz)) }
}

/**
 * Checks 2D plan crossing (including collinear/nearly-parallel shared-trench overlap within outer radii)
 * and 3D vertical shell-to-shell clearance between two underground utility runs (e.g., Storm Drain `SD`
 * vs Electrical ductbank `E`), emitting a structured RFI/clash finding when separation is below
 * `minVerticalClearanceM` (default `0.3048 m` = 12").
 */
export function checkUndergroundUtilityClearance(
  runA: UndergroundUtilityRun,
  runB: UndergroundUtilityRun,
  minVerticalClearanceM = 0.3048,
): UtilityClearanceResult {
  const minReq = Math.max(0, finiteOr(minVerticalClearanceM, 0.3048))
  const ax1 = safeCoord(runA?.startXZ?.[0], 0)
  const az1 = safeCoord(runA?.startXZ?.[1], 0)
  const ax2 = safeCoord(runA?.endXZ?.[0], 0)
  const az2 = safeCoord(runA?.endXZ?.[1], 0)
  const bx1 = safeCoord(runB?.startXZ?.[0], 0)
  const bz1 = safeCoord(runB?.startXZ?.[1], 0)
  const bx2 = safeCoord(runB?.endXZ?.[0], 0)
  const bz2 = safeCoord(runB?.endXZ?.[1], 0)

  const aStartInv = finiteOr(runA?.startInvertY, 0)
  const aEndInv = finiteOr(runA?.endInvertY, 0)
  const bStartInv = finiteOr(runB?.startInvertY, 0)
  const bEndInv = finiteOr(runB?.endInvertY, 0)
  const odA = Math.max(0.02, finiteOr(runA?.outerDiameterM, 0.3048))
  const odB = Math.max(0.02, finiteOr(runB?.outerDiameterM, 0.3048))
  const maxPlanRadius = Math.max(1e-6, 0.5 * (odA + odB))

  const dax = ax2 - ax1
  const daz = az2 - az1
  const dbx = bx2 - bx1
  const dbz = bz2 - bz1
  const denom = dax * dbz - daz * dbx

  if (Math.abs(denom) < 1e-9) {
    // Check collinear / parallel shared-trench overlap (within combined horizontal outer radii)
    const lenA = Math.hypot(dax, daz)
    const lenB = Math.hypot(dbx, dbz)

    if (lenA < 1e-9 && lenB < 1e-9) {
      const dist = Math.hypot(bx1 - ax1, bz1 - az1)
      if (dist > maxPlanRadius) {
        return {
          crossesInPlan: false,
          hasConflict: false,
          crossingPointXZ: null,
          verticalClearanceM: null,
          requiredVerticalClearanceM: round3(minReq),
          reason: 'Parallel or non-overlapping runs (no plan crossing)',
        }
      }
      const gapM = Math.max(aStartInv - (bStartInv + odB), bStartInv - (aStartInv + odA))
      const hasConflict = gapM < minReq
      return {
        crossesInPlan: true,
        hasConflict,
        crossingPointXZ: [round3(ax1), round3(az1)],
        verticalClearanceM: round3(gapM),
        requiredVerticalClearanceM: round3(minReq),
        reason: hasConflict
          ? `${runA.trade}/${runB.trade} overlap at (${round3(ax1)}, ${round3(az1)}) has ${round3(gapM)}m vertical clearance (< ${round3(minReq)}m required) — RFI/reroute required`
          : `${runA.trade}/${runB.trade} overlap clears by ${round3(gapM)}m`,
      }
    }

    if (lenA < 1e-9 && lenB >= 1e-9) {
      const swapped = checkUndergroundUtilityClearance(runB, runA, minReq)
      return {
        ...swapped,
        reason: swapped.reason.replace(`${runB.trade}/${runA.trade}`, `${runA.trade}/${runB.trade}`),
      }
    }

    if (lenA >= 1e-9) {
      const uax = dax / lenA
      const uaz = daz / lenA
      const perpDist = Math.abs((bx1 - ax1) * -uaz + (bz1 - az1) * uax)
      if (perpDist < maxPlanRadius) {
        const tB1 = ((bx1 - ax1) * uax + (bz1 - az1) * uaz) / lenA
        const tB2 = ((bx2 - ax1) * uax + (bz2 - az1) * uaz) / lenA
        const t0 = Math.max(0, Math.min(tB1, tB2))
        const t1 = Math.min(1, Math.max(tB1, tB2))
        if (t1 >= t0 - 1e-9) {
          const tSpanB = tB2 - tB1
          const uAt = (tVal: number): number =>
            Math.abs(tSpanB) > 1e-9 ? Math.max(0, Math.min(1, (tVal - tB1) / tSpanB)) : 0
          const midDiffAt = (tVal: number): number => {
            const uVal = uAt(tVal)
            const aMid = aStartInv + (aEndInv - aStartInv) * tVal + 0.5 * odA
            const bMid = bStartInv + (bEndInv - bStartInv) * uVal + 0.5 * odB
            return aMid - bMid
          }
          const gapAt = (tVal: number): number => Math.abs(midDiffAt(tVal)) - 0.5 * (odA + odB)

          const candidates = [t0, t1]
          const d0 = midDiffAt(t0)
          const d1 = midDiffAt(t1)
          if (d0 * d1 < 0 && Math.abs(d1 - d0) > 1e-9) {
            candidates.push(t0 + ((t1 - t0) * -d0) / (d1 - d0))
          }

          let bestT = t0
          let minGapM = Infinity
          for (const tc of candidates) {
            const g = gapAt(tc)
            if (g < minGapM) {
              minGapM = g
              bestT = tc
            }
          }
          const cx = round3(ax1 + bestT * dax)
          const cz = round3(az1 + bestT * daz)
          const hasConflict = minGapM < minReq
          return {
            crossesInPlan: true,
            hasConflict,
            crossingPointXZ: [cx, cz],
            verticalClearanceM: round3(minGapM),
            requiredVerticalClearanceM: round3(minReq),
            reason: hasConflict
              ? `${runA.trade}/${runB.trade} parallel/collinear trench overlap at (${cx}, ${cz}) has ${round3(minGapM)}m vertical clearance (< ${round3(minReq)}m required) — RFI/reroute required`
              : `${runA.trade}/${runB.trade} parallel/collinear trench overlap clears by ${round3(minGapM)}m`,
          }
        }
      }
    }

    return {
      crossesInPlan: false,
      hasConflict: false,
      crossingPointXZ: null,
      verticalClearanceM: null,
      requiredVerticalClearanceM: round3(minReq),
      reason: 'Parallel or non-overlapping runs (no plan crossing)',
    }
  }

  const t = ((bx1 - ax1) * dbz - (bz1 - az1) * dbx) / denom
  const u = ((bx1 - ax1) * daz - (bz1 - az1) * dax) / denom
  if (t < 0 || t > 1 || u < 0 || u > 1) {
    // Centerlines don't cross on [0,1]x[0,1], but skewed/nearly-parallel pipes can still overlap within combined outer radii
    const samples = 24
    let minGapM = Infinity
    let bestPoint: Vec2 | null = null
    for (let i = 0; i <= samples; i += 1) {
      const ta = i / samples
      const ax = ax1 + ta * dax
      const az = az1 + ta * daz
      const proj = projectPointToSegment2D(ax, az, bx1, bz1, bx2, bz2)
      if (proj.dist < maxPlanRadius) {
        const aBot = aStartInv + (aEndInv - aStartInv) * ta
        const bBot = bStartInv + (bEndInv - bStartInv) * proj.param
        const gap = Math.max(aBot - (bBot + odB), bBot - (aBot + odA))
        if (gap < minGapM) {
          minGapM = gap
          bestPoint = [round3(ax), round3(az)]
        }
      }
      const ub = i / samples
      const bx = bx1 + ub * dbx
      const bz = bz1 + ub * dbz
      const projA = projectPointToSegment2D(bx, bz, ax1, az1, ax2, az2)
      if (projA.dist < maxPlanRadius) {
        const aBot = aStartInv + (aEndInv - aStartInv) * projA.param
        const bBot = bStartInv + (bEndInv - bStartInv) * ub
        const gap = Math.max(aBot - (bBot + odB), bBot - (aBot + odA))
        if (gap < minGapM) {
          minGapM = gap
          bestPoint = [round3(bx), round3(bz)]
        }
      }
    }

    if (bestPoint !== null && Number.isFinite(minGapM)) {
      const hasConflict = minGapM < minReq
      return {
        crossesInPlan: true,
        hasConflict,
        crossingPointXZ: bestPoint,
        verticalClearanceM: round3(minGapM),
        requiredVerticalClearanceM: round3(minReq),
        reason: hasConflict
          ? `${runA.trade}/${runB.trade} near-parallel trench overlap at (${bestPoint[0]}, ${bestPoint[1]}) has ${round3(minGapM)}m vertical clearance (< ${round3(minReq)}m required) — RFI/reroute required`
          : `${runA.trade}/${runB.trade} near-parallel trench overlap clears by ${round3(minGapM)}m`,
      }
    }

    return {
      crossesInPlan: false,
      hasConflict: false,
      crossingPointXZ: null,
      verticalClearanceM: null,
      requiredVerticalClearanceM: round3(minReq),
      reason: 'Runs do not intersect in plan',
    }
  }

  const cx = round3(ax1 + t * dax)
  const cz = round3(az1 + t * daz)
  const aBot = aStartInv + (aEndInv - aStartInv) * t
  const aTop = aBot + odA
  const bBot = bStartInv + (bEndInv - bStartInv) * u
  const bTop = bBot + odB

  // Positive gap = clear vertical separation; negative = vertical shell overlap
  const gapM = Math.max(aBot - bTop, bBot - aTop)
  const hasConflict = gapM < minReq

  return {
    crossesInPlan: true,
    hasConflict,
    crossingPointXZ: [cx, cz],
    verticalClearanceM: round3(gapM),
    requiredVerticalClearanceM: round3(minReq),
    reason: hasConflict
      ? `${runA.trade}/${runB.trade} crossing at (${cx}, ${cz}) has ${round3(gapM)}m vertical clearance (< ${round3(minReq)}m required) — RFI/reroute required`
      : `${runA.trade}/${runB.trade} crossing clears by ${round3(gapM)}m`,
  }
}
