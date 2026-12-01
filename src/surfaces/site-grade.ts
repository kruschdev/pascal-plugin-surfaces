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
