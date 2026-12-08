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
  type SiteGradeDtmGrid,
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
  /** Optional USGS 3DEP / LiDAR bare-earth Digital Terrain Model regular grid. */
  readonly dtmGrid?: SiteGradeDtmGrid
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
  readonly gridResolutionM?: number
  readonly showContours?: boolean
  readonly contourIntervalM?: number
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

/**
 * Sample relative elevation `Y` (meters) from a regular bare-earth DTM grid (`SiteGradeDtmGrid`)
 * at world `(x, z)` using clamped bilinear interpolation.
 *
 * Grid layout convention: row-major `iz * nx + ix`, where `ix` advances along `+X` from `minX`
 * by `stepXM ?? stepM`, and `iz` advances along `+Z` from `minZ` by `stepZM ?? stepM`.
 * Returns `null` if the grid or query coordinates are malformed, non-finite, or undersized.
 */
export function sampleDtmGridElevation(
  grid: SiteGradeDtmGrid | null | undefined,
  x: number,
  z: number,
): number | null {
  if (!grid || typeof grid !== 'object') return null
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null
  if (!Number.isFinite(grid.minX) || !Number.isFinite(grid.minZ)) return null
  if (!Number.isInteger(grid.nx) || !Number.isInteger(grid.nz) || grid.nx < 2 || grid.nz < 2) {
    return null
  }

  const stepXM =
    typeof grid.stepXM === 'number' && Number.isFinite(grid.stepXM) && grid.stepXM > 1e-6
      ? grid.stepXM
      : typeof grid.stepM === 'number' && Number.isFinite(grid.stepM) && grid.stepM > 1e-6
        ? grid.stepM
        : NaN
  const stepZM =
    typeof grid.stepZM === 'number' && Number.isFinite(grid.stepZM) && grid.stepZM > 1e-6
      ? grid.stepZM
      : typeof grid.stepM === 'number' && Number.isFinite(grid.stepM) && grid.stepM > 1e-6
        ? grid.stepM
        : NaN
  if (!Number.isFinite(stepXM) || !Number.isFinite(stepZM)) return null

  const elevs = grid.elevationsRelM
  const expectedCount = grid.nx * grid.nz
  if (!Array.isArray(elevs) || elevs.length < expectedCount) return null

  const maxIx = grid.nx - 1
  const maxIz = grid.nz - 1
  const fx = Math.max(0, Math.min(maxIx, (x - grid.minX) / stepXM))
  const fz = Math.max(0, Math.min(maxIz, (z - grid.minZ) / stepZM))

  const ix0 = Math.min(maxIx - 1, Math.floor(fx))
  const iz0 = Math.min(maxIz - 1, Math.floor(fz))
  const ix1 = ix0 + 1
  const iz1 = iz0 + 1

  const tx = Math.max(0, Math.min(1, fx - ix0))
  const tz = Math.max(0, Math.min(1, fz - iz0))

  const e00 = elevs[iz0 * grid.nx + ix0]
  const e10 = elevs[iz0 * grid.nx + ix1]
  const e01 = elevs[iz1 * grid.nx + ix0]
  const e11 = elevs[iz1 * grid.nx + ix1]
  if (
    typeof e00 !== 'number' ||
    typeof e10 !== 'number' ||
    typeof e01 !== 'number' ||
    typeof e11 !== 'number' ||
    !Number.isFinite(e00) ||
    !Number.isFinite(e10) ||
    !Number.isFinite(e01) ||
    !Number.isFinite(e11)
  ) {
    return null
  }

  const e0 = e00 + (e10 - e00) * tx
  const e1 = e01 + (e11 - e01) * tx
  const y = e0 + (e1 - e0) * tz
  return Number.isFinite(y) ? y : null
}

function round6(v: number): number {
  return Math.round(v * 1_000_000) / 1_000_000
}

function isValidDtmGrid(grid: SiteGradeDtmGrid | null | undefined): grid is SiteGradeDtmGrid {
  if (!grid || typeof grid !== 'object') return false
  if (!Number.isFinite(grid.minX) || !Number.isFinite(grid.minZ)) return false
  if (
    !Number.isInteger(grid.nx) ||
    !Number.isInteger(grid.nz) ||
    grid.nx < 2 ||
    grid.nz < 2 ||
    grid.nx > 256 ||
    grid.nz > 256
  ) {
    return false
  }
  if (typeof grid.stepM !== 'number' || !Number.isFinite(grid.stepM) || grid.stepM <= 1e-6) {
    return false
  }
  if (grid.stepXM !== undefined && (typeof grid.stepXM !== 'number' || !Number.isFinite(grid.stepXM) || grid.stepXM <= 1e-6)) {
    return false
  }
  if (grid.stepZM !== undefined && (typeof grid.stepZM !== 'number' || !Number.isFinite(grid.stepZM) || grid.stepZM <= 1e-6)) {
    return false
  }
  const expectedCount = grid.nx * grid.nz
  if (!Array.isArray(grid.elevationsRelM) || grid.elevationsRelM.length < expectedCount) return false
  // Require at least one valid 2x2 bilinear cell so sampleDtmGridElevation can actually evaluate terrain
  for (let iz = 0; iz < grid.nz - 1; iz += 1) {
    for (let ix = 0; ix < grid.nx - 1; ix += 1) {
      const e00 = grid.elevationsRelM[iz * grid.nx + ix]
      const e10 = grid.elevationsRelM[iz * grid.nx + ix + 1]
      const e01 = grid.elevationsRelM[(iz + 1) * grid.nx + ix]
      const e11 = grid.elevationsRelM[(iz + 1) * grid.nx + ix + 1]
      if (
        typeof e00 === 'number' &&
        typeof e10 === 'number' &&
        typeof e01 === 'number' &&
        typeof e11 === 'number' &&
        Number.isFinite(e00) &&
        Number.isFinite(e10) &&
        Number.isFinite(e01) &&
        Number.isFinite(e11)
      ) {
        return true
      }
    }
  }
  return false
}

/**
 * Slices `elevationsRelM` to exact `nx * nz` and infills any sparse non-finite NoData collar cells
 * from nearest finite neighbors (multi-source BFS) so hydrated `SiteGradeDtmGrid` objects always
 * satisfy `SiteGradeDtmGridSchema` without abrupt 0m cliffs on rotated LiDAR swath edges.
 */
function sanitizeDtmGridForSpec(grid: SiteGradeDtmGrid): SiteGradeDtmGrid {
  const { nx, nz } = grid
  const count = nx * nz
  const vals = new Array<number>(count)
  let hasNonFinite = false
  for (let i = 0; i < count; i += 1) {
    const v = grid.elevationsRelM[i]
    if (typeof v === 'number' && Number.isFinite(v)) {
      vals[i] = v
    } else {
      vals[i] = Number.NaN
      hasNonFinite = true
    }
  }
  const hasBadOptionalMeta =
    (grid.datumElevM !== undefined && !Number.isFinite(grid.datumElevM)) ||
    (grid.minRelM !== undefined && !Number.isFinite(grid.minRelM)) ||
    (grid.maxRelM !== undefined && !Number.isFinite(grid.maxRelM))
  if (!hasNonFinite && !hasBadOptionalMeta && grid.elevationsRelM.length === count) {
    return grid
  }
  if (hasNonFinite) {
    const filled = vals.slice()
    const visited = new Uint8Array(count)
    const queue: number[] = []
    for (let i = 0; i < count; i += 1) {
      if (Number.isFinite(filled[i])) {
        visited[i] = 1
        queue.push(i)
      }
    }
    let head = 0
    while (head < queue.length) {
      const idx = queue[head++]!
      const ix = idx % nx
      const iz = (idx - ix) / nx
      const v = filled[idx]!
      const neighbors = [
        ix > 0 ? idx - 1 : -1,
        ix + 1 < nx ? idx + 1 : -1,
        iz > 0 ? idx - nx : -1,
        iz + 1 < nz ? idx + nx : -1,
      ]
      for (const ni of neighbors) {
        if (ni >= 0 && !visited[ni]) {
          visited[ni] = 1
          filled[ni] = v
          queue.push(ni)
        }
      }
    }
    for (let i = 0; i < count; i += 1) {
      vals[i] = Number.isFinite(filled[i]) ? filled[i]! : 0
    }
  }
  const { datumElevM, minRelM, maxRelM, ...rest } = grid
  return {
    ...rest,
    ...(typeof datumElevM === 'number' && Number.isFinite(datumElevM) ? { datumElevM } : {}),
    ...(typeof minRelM === 'number' && Number.isFinite(minRelM) ? { minRelM } : {}),
    ...(typeof maxRelM === 'number' && Number.isFinite(maxRelM) ? { maxRelM } : {}),
    elevationsRelM: vals,
  }
}

/**
 * Builds a clean regular bare-earth `SiteGradeDtmGrid` from ASPRS LAS/3DEP point tuples
 * `[x, yRel, z, tag]`, filtering strictly to `tag === 2` (ASPRS Class 2 Bare-Earth Ground)
 * and interpolating each grid node via finite-guarded inverse-distance weighting (IDW).
 */
export function buildDtmGridFromGroundPoints(
  points: readonly [number, number, number, number][],
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
  stepM = 1.0,
): SiteGradeDtmGrid | null {
  if (!Array.isArray(points) || points.length === 0 || !bounds || typeof bounds !== 'object') {
    return null
  }
  if (
    !Number.isFinite(bounds.minX) ||
    !Number.isFinite(bounds.maxX) ||
    !Number.isFinite(bounds.minZ) ||
    !Number.isFinite(bounds.maxZ)
  ) {
    return null
  }

  const minX = safeCoord(Math.min(bounds.minX, bounds.maxX))
  const maxX = safeCoord(Math.max(bounds.minX, bounds.maxX))
  const minZ = safeCoord(Math.min(bounds.minZ, bounds.maxZ))
  const maxZ = safeCoord(Math.max(bounds.minZ, bounds.maxZ))
  const spanX = maxX - minX
  const spanZ = maxZ - minZ
  if (spanX < 1e-3 || spanZ < 1e-3) return null

  const cleanStepM =
    typeof stepM === 'number' && Number.isFinite(stepM) ? Math.max(0.25, Math.min(50, stepM)) : 1.0

  const rawGroundPts: [number, number, number][] = []
  for (const pt of points) {
    if (!Array.isArray(pt) || pt.length < 4) continue
    const [px, py, pz, tag] = pt
    if (tag !== 2) continue
    if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) continue
    rawGroundPts.push([safeCoord(px), safeCoord(py), safeCoord(pz)])
  }
  if (rawGroundPts.length === 0) return null

  // Clamp maximum grid dimension to 256x256 to prevent pathological memory allocation
  const nx = Math.max(2, Math.min(256, Math.ceil(spanX / cleanStepM) + 1))
  const nz = Math.max(2, Math.min(256, Math.ceil(spanZ / cleanStepM) + 1))
  const stepXM = spanX / (nx - 1)
  const stepZM = spanZ / (nz - 1)

  // Spatially bin very dense point clouds (> 4096 pts) over a padded neighborhood around bounds
  // so distant off-site tile points never collapse into parcel-perimeter bins.
  let groundPts = rawGroundPts
  if (rawGroundPts.length > 4096) {
    const padX = Math.max(cleanStepM * 4, spanX * 0.25)
    const padZ = Math.max(cleanStepM * 4, spanZ * 0.25)
    const nearPts = rawGroundPts.filter(
      ([px, , pz]) =>
        px >= minX - padX && px <= maxX + padX && pz >= minZ - padZ && pz <= maxZ + padZ,
    )
    const activePts = nearPts.length > 0 ? nearPts : rawGroundPts
    let pMinX = Infinity
    let pMaxX = -Infinity
    let pMinZ = Infinity
    let pMaxZ = -Infinity
    for (const [px, , pz] of activePts) {
      if (px < pMinX) pMinX = px
      if (px > pMaxX) pMaxX = px
      if (pz < pMinZ) pMinZ = pz
      if (pz > pMaxZ) pMaxZ = pz
    }
    const pSpanX = Math.max(1e-3, pMaxX - pMinX)
    const pSpanZ = Math.max(1e-3, pMaxZ - pMinZ)
    const binNx = Math.min(64, Math.max(8, nx))
    const binNz = Math.min(64, Math.max(8, nz))
    const bins = new Map<number, [number, number, number, number]>()
    for (const [px, py, pz] of activePts) {
      const bx = Math.max(0, Math.min(binNx - 1, Math.floor(((px - pMinX) / pSpanX) * binNx)))
      const bz = Math.max(0, Math.min(binNz - 1, Math.floor(((pz - pMinZ) / pSpanZ) * binNz)))
      const key = bz * binNx + bx
      const prev = bins.get(key)
      if (prev) {
        prev[0] += px
        prev[1] += py
        prev[2] += pz
        prev[3] += 1
      } else {
        bins.set(key, [px, py, pz, 1])
      }
    }
    groundPts = []
    for (const [sx, sy, sz, count] of bins.values()) {
      groundPts.push([sx / count, sy / count, sz / count])
    }
  }

  const elevationsRelM = new Array<number>(nx * nz)
  let minRelM = Infinity
  let maxRelM = -Infinity
  const epsSq = 1e-4

  for (let iz = 0; iz < nz; iz += 1) {
    const gz = minZ + iz * stepZM
    for (let ix = 0; ix < nx; ix += 1) {
      const gx = minX + ix * stepXM
      let wSum = 0
      let ySum = 0
      let exactY: number | null = null

      for (let k = 0; k < groundPts.length; k += 1) {
        const gp = groundPts[k]!
        const dx = gx - gp[0]
        const dz = gz - gp[2]
        const distSq = dx * dx + dz * dz
        if (distSq < 1e-8) {
          exactY = gp[1]
          break
        }
        const w = 1 / (distSq + epsSq)
        wSum += w
        ySum += w * gp[1]
      }

      const cellY = exactY !== null ? exactY : wSum > 0 ? round3(ySum / wSum) : 0
      const safeY = Number.isFinite(cellY) ? round3(cellY) : 0
      elevationsRelM[iz * nx + ix] = safeY
      if (safeY < minRelM) minRelM = safeY
      if (safeY > maxRelM) maxRelM = safeY
    }
  }

  return {
    source: 'usgs-3dep-ground-idw',
    minX: round3(minX),
    minZ: round3(minZ),
    stepXM: round6(stepXM),
    stepZM: round6(stepZM),
    stepM: round6(cleanStepM),
    nx,
    nz,
    minRelM: Number.isFinite(minRelM) ? round3(minRelM) : 0,
    maxRelM: Number.isFinite(maxRelM) ? round3(maxRelM) : 0,
    elevationsRelM,
  }
}

export type UsgsDtmSiteGradeInput = {
  readonly polygon: readonly Vec2[]
  readonly dtmGrid?: SiteGradeDtmGrid | null
  readonly groundPoints?: readonly [number, number, number, number][]
  readonly flatPads?: readonly SiteGradeFlatPad[]
  readonly surfaceKind?: SiteGradeSurfaceKind
  readonly gridResolutionM?: number
  readonly showContours?: boolean
  readonly contourIntervalM?: number
  readonly baseDatumY?: number
}

/**
 * Constructs a complete `SiteGradeSpec` backed by either a precomputed USGS 3DEP `SiteGradeDtmGrid`
 * or raw `[x, yRel, z, tag]` LiDAR ground points, automatically deriving polygon bounds and
 * a safe earth-skirt `baseDatumY` when omitted.
 */
export function buildSiteGradeFromUsgsDtm(input: UsgsDtmSiteGradeInput): SiteGradeSpec {
  const poly: Vec2[] = Array.isArray(input.polygon)
    ? input.polygon.map((p) => [safeCoord(p?.[0], 0), safeCoord(p?.[1], 0)])
    : []

  let resolvedGrid: SiteGradeDtmGrid | undefined = isValidDtmGrid(input.dtmGrid)
    ? sanitizeDtmGridForSpec(input.dtmGrid)
    : undefined

  if (!resolvedGrid && Array.isArray(input.groundPoints) && input.groundPoints.length > 0 && poly.length >= 3) {
    let minX = Infinity
    let maxX = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    for (const [px, pz] of poly) {
      if (px < minX) minX = px
      if (px > maxX) maxX = px
      if (pz < minZ) minZ = pz
      if (pz > maxZ) maxZ = pz
    }
    const stepM =
      typeof input.gridResolutionM === 'number' && Number.isFinite(input.gridResolutionM)
        ? Math.max(0.35, Math.min(10, input.gridResolutionM))
        : 1.0
    const built = buildDtmGridFromGroundPoints(input.groundPoints, { minX, maxX, minZ, maxZ }, stepM)
    if (built) resolvedGrid = built
  }

  let defaultBaseDatumY = -1.0
  if (resolvedGrid) {
    if (typeof resolvedGrid.minRelM === 'number' && Number.isFinite(resolvedGrid.minRelM)) {
      defaultBaseDatumY = round3(resolvedGrid.minRelM - 1.0)
    } else {
      let minElev = Infinity
      const cellCount = resolvedGrid.nx * resolvedGrid.nz
      for (let i = 0; i < cellCount; i += 1) {
        const v = resolvedGrid.elevationsRelM[i]
        if (typeof v === 'number' && Number.isFinite(v) && v < minElev) {
          minElev = v
        }
      }
      if (Number.isFinite(minElev)) {
        defaultBaseDatumY = round3(minElev - 1.0)
      }
    }
  }

  return {
    polygon: poly,
    surfaceKind: input.surfaceKind ?? 'native-hillside',
    ...(resolvedGrid ? { dtmGrid: resolvedGrid } : {}),
    slopePct: 0,
    originElevationY: 0,
    ...(Array.isArray(input.flatPads) && input.flatPads.length > 0 ? { flatPads: input.flatPads } : {}),
    baseDatumY:
      typeof input.baseDatumY === 'number' && Number.isFinite(input.baseDatumY)
        ? input.baseDatumY
        : defaultBaseDatumY,
    ...(typeof input.gridResolutionM === 'number' && Number.isFinite(input.gridResolutionM)
      ? { gridResolutionM: Math.max(0.35, Math.min(3.0, input.gridResolutionM)) }
      : {}),
    ...(typeof input.showContours === 'boolean' ? { showContours: input.showContours } : {}),
    ...(typeof input.contourIntervalM === 'number' && Number.isFinite(input.contourIntervalM)
      ? { contourIntervalM: Math.max(0.15, Math.min(5.0, input.contourIntervalM)) }
      : {}),
  }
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
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = safeCoord(poly[i]?.[0], 0)
    const zi = safeCoord(poly[i]?.[1], 0)
    const xj = safeCoord(poly[j]?.[0], 0)
    const zj = safeCoord(poly[j]?.[1], 0)
    if (pointOnSegment2D(x, z, xi, zi, xj, zj, safeEps)) return true
  }
  return pointInSimplePolygon2D(x, z, poly)
}

/**
 * Evaluate exact terrain elevation `Y` (meters) at world `(x, z)` from a `SiteGradeSpec`.
 *
 * Resolution order:
 * 1. Bare-earth DTM grid (`dtmGrid`) clamped bilinear interpolation if present & valid;
 *    otherwise piecewise-linear contour interpolation along `slopeAxis` (`slopeProfile`),
 *    OR uniform planar grade (`slopePct` + `slopeDirectionDeg` + `originElevationY`).
 * 2. Smooth inverse-distance blending of optional `elevationPoints` spot elevations (within `8 m` influence radius).
 * 3. Smoothly blended `flatPads` (e.g. excavated garage pad or upper terrace pad) with configurable transition apron `blendM`.
 */
export function sampleSiteGradeElevation(spec: SiteGradeSpec, x: number, z: number): number {
  const sx = finiteOr(x, 0)
  const sz = finiteOr(z, 0)

  const dtmY = spec.dtmGrid ? sampleDtmGridElevation(spec.dtmGrid, sx, sz) : null
  let y = finiteOr(spec.originElevationY, 0)

  if (dtmY !== null && Number.isFinite(dtmY)) {
    y = dtmY
  } else {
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
          cx += finiteOr(p?.[0], 0)
          cz += finiteOr(p?.[1], 0)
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
    .filter((p): p is WallGradeProfilePoint => Boolean(p) && Number.isFinite(p.u) && Number.isFinite(p.bottomYM))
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
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const [px, pz] of poly) {
    if (px < minX) minX = px
    if (px > maxX) maxX = px
    if (pz < minZ) minZ = pz
    if (pz > maxZ) maxZ = pz
  }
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
  let usedDtmCount = 0
  const baseDatumY = safeCoord(spec.baseDatumY, -1.0)

  let minSamplePt: Vec2 | null = null
  let maxSamplePt: Vec2 | null = null

  for (let ix = 0; ix <= nx; ix++) {
    for (let iz = 0; iz <= nz; iz++) {
      const x = minX + ix * stepX
      const z = minZ + iz * stepZ
      if (!pointInOrOnSimplePolygon2D(x, z, poly)) continue
      if (cleanSpec.dtmGrid && sampleDtmGridElevation(cleanSpec.dtmGrid, x, z) !== null) {
        usedDtmCount += 1
      }
      const y = sampleSiteGradeElevation(cleanSpec, x, z)
      if (y < minY) {
        minY = y
        minSamplePt = [x, z]
      }
      if (y > maxY) {
        maxY = y
        maxSamplePt = [x, z]
      }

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
    if (vy < minY) {
      minY = vy
      minSamplePt = [vx, vz]
    }
    if (vy > maxY) {
      maxY = vy
      maxSamplePt = [vx, vz]
    }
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
  const hasDtm = usedDtmCount > 0
  const finiteProfile = Array.isArray(spec.slopeProfile)
    ? spec.slopeProfile.filter(
        (p): p is GradeSlopeProfilePoint =>
          Boolean(p) && Number.isFinite(p.axisCoord) && Number.isFinite(p.elevationY),
      )
    : []
  const hasProfile = finiteProfile.length >= 2
  const dirRad = (finiteOr(spec.slopeDirectionDeg, -90) * Math.PI) / 180
  let projSpanM = 0
  if (!hasDtm && !hasProfile) {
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
  const dtmRunM =
    hasDtm && minSamplePt && maxSamplePt
      ? Math.max(0.5, Math.hypot(maxSamplePt[0] - minSamplePt[0], maxSamplePt[1] - minSamplePt[1]))
      : Math.max(0.5, Math.hypot(spanX, spanZ))
  const runM = hasDtm
    ? dtmRunM
    : hasProfile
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
  const sInv = finiteOr(run?.startInvertY, 0)
  const eInv = finiteOr(run?.endInvertY, 0)
  const od = Math.max(0.02, finiteOr(run?.outerDiameterM, 0.3048))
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
  const lenA = Math.hypot(dax, daz)
  const lenB = Math.hypot(dbx, dbz)
  const denom = dax * dbz - daz * dbx

  if (lenA < 1e-9 || lenB < 1e-9 || Math.abs(denom) <= 1e-6 * lenA * lenB) {
    // Check collinear / parallel shared-trench overlap (within combined horizontal outer radii)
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

  // Exact symmetric convex optimization over the 2D horizontal shell-overlap footprint:
  //   Omega = { (t, u) in [0, 1]^2 : |A(t) - B(u)| <= maxPlanRadius }.
  // Since midDiff(t, u) = aMid(t) - bMid(u) is affine and Omega is convex, extrema of midDiff
  // lie strictly on dOmega (the 4 clipped box edges u in {0,1}, t in {0,1} plus the 2 antipodal
  // gradient extrema on |A(t) - B(u)| = maxPlanRadius). If min(midDiff) < 0 < max(midDiff),
  // convexity guarantees an interior 3D centerline intersection (gap = -0.5 * (odA + odB)).
  const tCross = ((bx1 - ax1) * dbz - (bz1 - az1) * dbx) / denom
  const uCross = ((bx1 - ax1) * daz - (bz1 - az1) * dax) / denom
  const centerlinesCross = tCross >= 0 && tCross <= 1 && uCross >= 0 && uCross <= 1

  const daY = aEndInv - aStartInv
  const dbY = bEndInv - bStartInv
  const halfSumOd = 0.5 * (odA + odB)

  let minGapM = Infinity
  let bestPoint: Vec2 | null = null
  let minMid = Infinity
  let minMidPair: [number, number] | null = null
  let maxMid = -Infinity
  let maxMidPair: [number, number] | null = null

  const considerPair = (ta: number, ub: number, preferIfTie = false): void => {
    if (ta < -1e-9 || ta > 1 + 1e-9 || ub < -1e-9 || ub > 1 + 1e-9) return
    const cta = Math.max(0, Math.min(1, ta))
    const cub = Math.max(0, Math.min(1, ub))
    const ax = ax1 + cta * dax
    const az = az1 + cta * daz
    const bx = bx1 + cub * dbx
    const bz = bz1 + cub * dbz
    if (Math.hypot(ax - bx, az - bz) > maxPlanRadius + 1e-6) return
    const aMid = aStartInv + daY * cta + 0.5 * odA
    const bMid = bStartInv + dbY * cub + 0.5 * odB
    const md = aMid - bMid
    if (md < minMid) {
      minMid = md
      minMidPair = [cta, cub]
    }
    if (md > maxMid) {
      maxMid = md
      maxMidPair = [cta, cub]
    }
    const gap = Math.abs(md) - halfSumOd
    if (gap < minGapM - 1e-9 || (preferIfTie && bestPoint === null)) {
      minGapM = gap
      bestPoint = [round3(0.5 * (ax + bx)), round3(0.5 * (az + bz))]
    }
  }

  // 1. Seed with exact centerline crossing when present
  if (centerlinesCross) {
    considerPair(tCross, uCross, true)
  }

  // 2. Clip all four edges of [0, 1]^2 against |A(t) - B(u)| <= maxPlanRadius
  const lenASq = lenA * lenA
  for (const [bpx, bpz, uConst] of [
    [bx1, bz1, 0],
    [bx2, bz2, 1],
  ] as const) {
    const ox = ax1 - bpx
    const oz = az1 - bpz
    const bCoeff = 2 * (ox * dax + oz * daz)
    const cCoeff = ox * ox + oz * oz - maxPlanRadius * maxPlanRadius
    const disc = bCoeff * bCoeff - 4 * lenASq * cCoeff
    if (disc >= 0) {
      const sqrtD = Math.sqrt(disc)
      const tLo = Math.max(0, (-bCoeff - sqrtD) / (2 * lenASq))
      const tHi = Math.min(1, (-bCoeff + sqrtD) / (2 * lenASq))
      if (tHi >= tLo - 1e-12) {
        considerPair(tLo, uConst)
        considerPair(tHi, uConst)
      }
    }
  }

  const lenBSq = lenB * lenB
  for (const [apx, apz, tConst] of [
    [ax1, az1, 0],
    [ax2, az2, 1],
  ] as const) {
    const ox = bx1 - apx
    const oz = bz1 - apz
    const bCoeff = 2 * (ox * dbx + oz * dbz)
    const cCoeff = ox * ox + oz * oz - maxPlanRadius * maxPlanRadius
    const disc = bCoeff * bCoeff - 4 * lenBSq * cCoeff
    if (disc >= 0) {
      const sqrtD = Math.sqrt(disc)
      const uLo = Math.max(0, (-bCoeff - sqrtD) / (2 * lenBSq))
      const uHi = Math.min(1, (-bCoeff + sqrtD) / (2 * lenBSq))
      if (uHi >= uLo - 1e-12) {
        considerPair(tConst, uLo)
        considerPair(tConst, uHi)
      }
    }
  }

  // Also check orthogonal projections of all 4 segment endpoints in case |grad| = 0
  for (const [ta, ax, az] of [
    [0, ax1, az1],
    [1, ax2, az2],
  ] as const) {
    const proj = projectPointToSegment2D(ax, az, bx1, bz1, bx2, bz2)
    if (proj.dist <= maxPlanRadius + 1e-9) considerPair(ta, proj.param)
  }
  for (const [ub, bx, bz] of [
    [0, bx1, bz1],
    [1, bx2, bz2],
  ] as const) {
    const proj = projectPointToSegment2D(bx, bz, ax1, az1, ax2, az2)
    if (proj.dist <= maxPlanRadius + 1e-9) considerPair(proj.param, ub)
  }

  // 3. Evaluate antipodal gradient extrema on the smooth circle |A(t) - B(u)| = maxPlanRadius
  const gx = (daY * dbz - dbY * daz) / denom
  const gz = (-daY * dbx + dbY * dax) / denom
  const gNorm = Math.hypot(gx, gz)
  if (gNorm > 1e-12) {
    for (const sign of [-1, 1] as const) {
      const vx = sign * maxPlanRadius * (gx / gNorm)
      const vz = sign * maxPlanRadius * (gz / gNorm)
      const tExt = tCross + (vx * dbz - vz * dbx) / denom
      const uExt = uCross + (vx * daz - vz * dax) / denom
      if (tExt >= 0 && tExt <= 1 && uExt >= 0 && uExt <= 1) {
        considerPair(tExt, uExt)
      }
    }
  }

  // Also check boundary intersections of |A(t) - B(u)| = maxPlanRadius along the interior line projections
  // when neither antipodal point lands inside [0, 1]^2 (covered by step 2 + step 4 below).
  // 4. Convex chord zero-crossing: if midDiff changes sign inside Omega, midDiff === 0 occurs on the chord!
  if (minMidPair && maxMidPair && minMid < 0 && maxMid > 0 && maxMid - minMid > 1e-12) {
    const alpha = -minMid / (maxMid - minMid)
    const tZero = minMidPair[0] + alpha * (maxMidPair[0] - minMidPair[0])
    const uZero = minMidPair[1] + alpha * (maxMidPair[1] - minMidPair[1])
    considerPair(tZero, uZero)
  }

  if (bestPoint !== null && Number.isFinite(minGapM)) {
    const rawPt = bestPoint as Vec2
    const crossX = round3(ax1 + tCross * dax)
    const crossZ = round3(az1 + tCross * daz)
    const pt: Vec2 =
      centerlinesCross && Math.hypot(rawPt[0] - crossX, rawPt[1] - crossZ) <= maxPlanRadius + 0.01
        ? [crossX, crossZ]
        : rawPt
    const hasConflict = minGapM < minReq
    const kindLabel = centerlinesCross ? 'crossing' : 'near-parallel trench overlap'
    return {
      crossesInPlan: true,
      hasConflict,
      crossingPointXZ: pt,
      verticalClearanceM: round3(minGapM),
      requiredVerticalClearanceM: round3(minReq),
      reason: hasConflict
        ? `${runA.trade}/${runB.trade} ${kindLabel} at (${pt[0]}, ${pt[1]}) has ${round3(minGapM)}m vertical clearance (< ${round3(minReq)}m required) — RFI/reroute required`
        : `${runA.trade}/${runB.trade} ${kindLabel} clears by ${round3(minGapM)}m`,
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
