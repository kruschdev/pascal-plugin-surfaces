import { describe, expect, it } from 'bun:test'
import { SiteGradeDtmGridSchema, SurfacesSiteGradeNode } from '../nodes/site-grade'
import {
  buildDtmGridFromGroundPoints,
  buildSiteGradeFromUsgsDtm,
  checkUndergroundUtilityClearance,
  computeCutFillEarthwork,
  computeSiteGradeMetrics,
  evaluateUndergroundPipeCover,
  pointInOrOnSimplePolygon2D,
  sampleDtmGridElevation,
  sampleSiteGradeElevation,
  sampleWallGradeProfile,
} from '../surfaces/site-grade'
import {
  pitchMultiplierFromDeg,
  riseOver12FromDeg,
  type SiteGradeDtmGrid,
  type Vec2,
} from '../surfaces/tables'

describe('USGS 3DEP Bare-Earth DTM Grid Support', () => {
  const quadPoly: readonly Vec2[] = [
    [0, 0],
    [10, 0],
    [10, 20],
    [0, 20],
  ]

  // 2x2 grid: X in [0, 10] (stepXM=10), Z in [0, 20] (stepZM=20)
  // Corners: (0,0)->2m, (10,0)->6m, (0,20)->10m, (10,20)->18m
  const sampleGrid: SiteGradeDtmGrid = {
    source: 'usgs-3dep-1m',
    minX: 0,
    minZ: 0,
    stepXM: 10,
    stepZM: 20,
    stepM: 10,
    nx: 2,
    nz: 2,
    datumElevM: 120.5,
    minRelM: 2,
    maxRelM: 18,
    elevationsRelM: [2, 6, 10, 18],
  }

  it('performs exact clamped bilinear interpolation and handles stepXM/stepZM fallback to stepM', () => {
    // Exact corners
    expect(sampleDtmGridElevation(sampleGrid, 0, 0)).toBeCloseTo(2, 6)
    expect(sampleDtmGridElevation(sampleGrid, 10, 0)).toBeCloseTo(6, 6)
    expect(sampleDtmGridElevation(sampleGrid, 0, 20)).toBeCloseTo(10, 6)
    expect(sampleDtmGridElevation(sampleGrid, 10, 20)).toBeCloseTo(18, 6)

    // Midpoint (tx=0.5, tz=0.5): e0 = 4, e1 = 14 -> y = 9
    expect(sampleDtmGridElevation(sampleGrid, 5, 10)).toBeCloseTo(9, 6)
    // Asymmetric interior point (tx=0.25, tz=0.75): e0 = 3, e1 = 12 -> y = 3 + 9*0.75 = 9.75
    expect(sampleDtmGridElevation(sampleGrid, 2.5, 15)).toBeCloseTo(9.75, 6)

    // Clamping outside bounds
    expect(sampleDtmGridElevation(sampleGrid, -50, -50)).toBeCloseTo(2, 6)
    expect(sampleDtmGridElevation(sampleGrid, 999, 999)).toBeCloseTo(18, 6)
    expect(sampleDtmGridElevation(sampleGrid, 5, -10)).toBeCloseTo(4, 6)

    // Fallback to stepM when stepXM/stepZM are omitted
    const uniformStepGrid: SiteGradeDtmGrid = {
      minX: -5,
      minZ: -5,
      stepM: 10,
      nx: 2,
      nz: 2,
      elevationsRelM: [0, 4, 8, 12],
    }
    expect(sampleDtmGridElevation(uniformStepGrid, 0, 0)).toBeCloseTo(6, 6)
  })

  it('rejects malformed, non-finite, or undersized DTM grids cleanly', () => {
    expect(sampleDtmGridElevation(null, 0, 0)).toBeNull()
    expect(sampleDtmGridElevation(undefined, 0, 0)).toBeNull()
    expect(sampleDtmGridElevation(sampleGrid, Number.NaN, 0)).toBeNull()
    expect(sampleDtmGridElevation(sampleGrid, 0, Number.POSITIVE_INFINITY)).toBeNull()

    // Undersized nx / nz
    expect(
      sampleDtmGridElevation({ ...sampleGrid, nx: 1, elevationsRelM: [1, 2] }, 0, 0),
    ).toBeNull()

    // Short elevationsRelM buffer
    expect(
      sampleDtmGridElevation({ ...sampleGrid, elevationsRelM: [2, 6, 10] }, 5, 5),
    ).toBeNull()

    // Non-positive stepM
    expect(
      sampleDtmGridElevation({ ...sampleGrid, stepXM: undefined, stepZM: undefined, stepM: 0 }, 5, 5),
    ).toBeNull()

    // NaN inside interpolated cell
    expect(
      sampleDtmGridElevation({ ...sampleGrid, elevationsRelM: [2, Number.NaN, 10, 18] }, 5, 5),
    ).toBeNull()
  })

  it('integrates dtmGrid -> elevationPoints IDW -> flatPads smooth carving in sampleSiteGradeElevation', () => {
    const baseSpec = {
      polygon: quadPoly,
      dtmGrid: sampleGrid,
      // Even with a steep fallback slopePct, valid dtmGrid takes precedence as base terrain
      slopePct: 45,
      originElevationY: -100,
    }
    expect(sampleSiteGradeElevation(baseSpec, 5, 10)).toBeCloseTo(9, 5)

    // Layer 2: Spot elevation override at (5, 10) -> 12.5m
    const withSpot = {
      ...baseSpec,
      elevationPoints: [{ x: 5, z: 10, elevationY: 12.5 }],
    }
    expect(sampleSiteGradeElevation(withSpot, 5, 10)).toBeCloseTo(12.5, 5)
    // Far corner (10, 20) is > 8m away from (5, 10) (dist = sqrt(25+100)=11.18m), unaffected
    expect(sampleSiteGradeElevation(withSpot, 10, 20)).toBeCloseTo(18, 5)

    // Layer 3: Flat pad carved into the hillside at Y = 6.0m with 1.0m blend apron
    const withPad = {
      ...withSpot,
      flatPads: [{ minX: 3, maxX: 7, minZ: 8, maxZ: 12, elevationY: 6.0, blendM: 1.0 }],
    }
    // Inside pad: exact pad elevation overrides both DTM and spot elevation
    expect(sampleSiteGradeElevation(withPad, 5, 10)).toBeCloseTo(6.0, 6)
    // Halfway across blend apron at (7.5, 10), dist = 0.5m -> smooth transition between pad (6.0) and hillside
    const apronY = sampleSiteGradeElevation(withPad, 7.5, 10)
    expect(apronY).toBeGreaterThan(6.0)
    expect(apronY).toBeLessThan(12.5)

    // Invalid dtmGrid gracefully falls back to slopePct / originElevationY
    const fallbackSpec = {
      polygon: quadPoly,
      dtmGrid: { ...sampleGrid, elevationsRelM: [1] },
      slopePct: 0,
      originElevationY: 4.25,
    }
    expect(sampleSiteGradeElevation(fallbackSpec, 5, 10)).toBeCloseTo(4.25, 6)
  })

  it('builds a bare-earth DTM grid from [x, yRel, z, tag] point clouds filtering strictly to tag === 2', () => {
    const pts: [number, number, number, number][] = [
      // Bare-earth ground points (tag === 2) following plane y = 0.5 * x + 0.25 * z
      [0, 0, 0, 2],
      [10, 5, 0, 2],
      [0, 5, 20, 2],
      [10, 10, 20, 2],
      [5, 5, 10, 2],
      // Vegetation / Canopy / Building roof noise (tag !== 2) that MUST be ignored
      [5, 42.0, 10, 5],
      [0, 35.0, 0, 6],
      [10, -99.0, 20, 1],
      // Non-finite garbage tuple
      [Number.NaN, 50, 0, 2],
    ]

    const dtm = buildDtmGridFromGroundPoints(pts, { minX: 0, maxX: 10, minZ: 0, maxZ: 20 }, 5)
    expect(dtm).not.toBeNull()
    expect(dtm!.nx).toBe(3)
    expect(dtm!.nz).toBe(5)
    expect(dtm!.elevationsRelM.length).toBe(15)
    expect(dtm!.minRelM).toBeCloseTo(0, 3)
    expect(dtm!.maxRelM).toBeCloseTo(10, 3)

    // Canopy/building points at 42m & 35m were excluded; exact ground nodes match plane
    expect(sampleDtmGridElevation(dtm!, 0, 0)).toBeCloseTo(0, 3)
    expect(sampleDtmGridElevation(dtm!, 10, 20)).toBeCloseTo(10, 3)
    expect(sampleDtmGridElevation(dtm!, 5, 10)).toBeCloseTo(5, 3)

    // Returns null if no tag===2 ground points exist
    expect(
      buildDtmGridFromGroundPoints([[0, 10, 0, 5]], { minX: 0, maxX: 10, minZ: 0, maxZ: 10 }, 2),
    ).toBeNull()
  })

  it('builds a full SiteGradeSpec via buildSiteGradeFromUsgsDtm and computes earthwork cut/fill', () => {
    const groundPoints: [number, number, number, number][] = [
      [0, 2, 0, 2],
      [10, 4, 0, 2],
      [0, 6, 20, 2],
      [10, 8, 20, 2],
    ]

    const existingGrade = buildSiteGradeFromUsgsDtm({
      polygon: quadPoly,
      groundPoints,
      gridResolutionM: 2.0,
      showContours: true,
    })
    expect(existingGrade.dtmGrid).toBeDefined()
    expect(existingGrade.baseDatumY).toBeCloseTo(1.0, 2) // minRelM (2.0) - 1.0

    const proposedGrade = buildSiteGradeFromUsgsDtm({
      polygon: quadPoly,
      dtmGrid: existingGrade.dtmGrid,
      flatPads: [{ minX: 2, maxX: 8, minZ: 5, maxZ: 15, elevationY: 3.0, blendM: 0.5 }],
    })

    const metrics = computeSiteGradeMetrics(existingGrade)
    expect(metrics.planAreaSqft).toBeGreaterThan(2100)
    expect(metrics.maxElevationM).toBeGreaterThan(metrics.minElevationM)

    const earthwork = computeCutFillEarthwork(existingGrade, proposedGrade, { gridDivisions: 20 })
    expect(earthwork.cutCuYd).toBeGreaterThan(0)
  })

  it('validates SurfacesSiteGradeNode with SiteGradeDtmGridSchema', () => {
    const parsedGrid = SiteGradeDtmGridSchema.safeParse(sampleGrid)
    expect(parsedGrid.success).toBe(true)

    const badGrid = SiteGradeDtmGridSchema.safeParse({
      ...sampleGrid,
      nx: 4,
      nz: 4,
      elevationsRelM: [1, 2, 3, 4],
    })
    expect(badGrid.success).toBe(false)

    const parsedNode = SurfacesSiteGradeNode.parse({
      name: 'USGS 3DEP Hillside',
      polygon: quadPoly,
      dtmGrid: sampleGrid,
    })
    expect(parsedNode.dtmGrid?.nx).toBe(2)
    expect(parsedNode.dtmGrid?.elevationsRelM).toEqual([2, 6, 10, 18])

    // Rejects oversized grid (>256x256) and non-finite elevation entries
    expect(
      SiteGradeDtmGridSchema.safeParse({
        ...sampleGrid,
        nx: 300,
        nz: 2,
        elevationsRelM: new Array(600).fill(0),
      }).success,
    ).toBe(false)
    expect(
      SiteGradeDtmGridSchema.safeParse({
        ...sampleGrid,
        elevationsRelM: [1, Number.NaN, 2, 3],
      }).success,
    ).toBe(false)
  })

  it('catches shallow-angle and opposite-grade 3D pipe collisions analytically', () => {
    // 100m runs diverging by 1cm at x=0..100, colliding directly at x=0 (invert -2.0m both, OD 0.3048m)
    const shallow = checkUndergroundUtilityClearance(
      { trade: 'SD', startXZ: [0, -0.005], endXZ: [100, 0.005], startInvertY: -2.0, endInvertY: -4.0, outerDiameterM: 0.3048 },
      { trade: 'E', startXZ: [0, 0.005], endXZ: [100, -0.005], startInvertY: -2.0, endInvertY: -2.0, outerDiameterM: 0.3048 },
    )
    expect(shallow.crossesInPlan).toBe(true)
    expect(shallow.hasConflict).toBe(true)
    expect(shallow.verticalClearanceM!).toBeLessThan(0)

    // Two 300m skewed runs (non-crossing centerlines, offset 5cm..6cm horizontally) crossing vertically between coarse samples
    const skewed = checkUndergroundUtilityClearance(
      { trade: 'SD', startXZ: [0, 0], endXZ: [300, 0], startInvertY: -1.0, endInvertY: -16.0, outerDiameterM: 0.3048 },
      { trade: 'SS', startXZ: [0, 0.05], endXZ: [300, 0.06], startInvertY: -16.0, endInvertY: -1.0, outerDiameterM: 0.3048 },
    )
    expect(skewed.crossesInPlan).toBe(true)
    expect(skewed.hasConflict).toBe(true)
    expect(skewed.verticalClearanceM!).toBeLessThan(0)

    // Symmetric convex 3D shell check: short flat runA vs sloped runB must agree under swapping runA <-> runB
    const shortFlat = { trade: 'SD' as const, startXZ: [0, -0.2] as Vec2, endXZ: [0, 0.2] as Vec2, startInvertY: 0, endInvertY: 0, outerDiameterM: 1.0 }
    const slopedCross = { trade: 'E' as const, startXZ: [-5, 0] as Vec2, endXZ: [5, 0] as Vec2, startInvertY: -2.4, endInvertY: 0.1, outerDiameterM: 1.0 }
    const ab = checkUndergroundUtilityClearance(shortFlat, slopedCross, 0.15)
    const ba = checkUndergroundUtilityClearance(slopedCross, shortFlat, 0.15)
    expect(ab.hasConflict).toBe(true)
    expect(ba.hasConflict).toBe(true)
    expect(ab.verticalClearanceM!).toBeCloseTo(ba.verticalClearanceM!, 3)
  })

  it('guards NaN pitch helpers, sub-mm DTM spans, far exterior polygon queries, nullish inputs, and partial-NaN DTM swaths', () => {
    expect(riseOver12FromDeg(Number.NaN)).toBe(0)
    expect(pitchMultiplierFromDeg(Number.NaN)).toBe(1)

    // Sub-millimeter span returns null instead of emitting stepXM: 0
    expect(
      buildDtmGridFromGroundPoints([[0, 2.5, 0, 2]], { minX: 0, maxX: 0.0004, minZ: 0, maxZ: 10 }, 1.0),
    ).toBeNull()

    // Exterior point beyond 10,000 must not clamp onto polygon boundary
    const farPoly: Vec2[] = [[0, 0], [10000, 0], [10000, 100], [0, 100]]
    expect(pointInOrOnSimplePolygon2D(50000, 50, farPoly)).toBe(false)

    // Nullish elements do not throw TypeError
    expect(
      Number.isFinite(
        sampleSiteGradeElevation({ polygon: [null as unknown as Vec2], slopePct: 5 }, 0, 0),
      ),
    ).toBe(true)
    expect(sampleWallGradeProfile(10, [null as unknown as { u: number; bottomYM: number }], 5)).toBe(0)
    expect(
      evaluateUndergroundPipeCover({ polygon: quadPoly }, null as unknown as Parameters<typeof evaluateUndergroundPipeCover>[1]).minObservedCoverM,
    ).toBeDefined()

    // Partial-NaN corner at (minX, minZ) must not discard valid interior DTM swath
    const partialSwath: SiteGradeDtmGrid = {
      minX: 0,
      minZ: 0,
      stepM: 5,
      nx: 3,
      nz: 3,
      elevationsRelM: [Number.NaN, 1, 2, 1, 2, 3, 2, 3, 4],
    }
    const spec = buildSiteGradeFromUsgsDtm({
      polygon: [[5, 5], [10, 5], [10, 10], [5, 10]],
      dtmGrid: partialSwath,
    })
    expect(spec.dtmGrid).toBeDefined()
    const metrics = computeSiteGradeMetrics(spec)
    expect(metrics.maxElevationM).toBeCloseTo(4, 2)

    // 2x2 grid with only 1 finite value has 0 valid bilinear cells -> falls back to groundPoints
    const singleFiniteGrid: SiteGradeDtmGrid = {
      minX: 0,
      minZ: 0,
      stepM: 5,
      nx: 2,
      nz: 2,
      elevationsRelM: [10, Number.NaN, Number.NaN, Number.NaN],
    }
    const fallbackBuilt = buildSiteGradeFromUsgsDtm({
      polygon: quadPoly,
      dtmGrid: singleFiniteGrid,
      groundPoints: [[0, -4, 0, 2], [10, -4, 20, 2]],
    })
    expect(fallbackBuilt.dtmGrid?.source).toBe('usgs-3dep-ground-idw')
    expect(fallbackBuilt.baseDatumY).toBeCloseTo(-5, 2)

    // Precomputed DTM omitting minRelM with negative elevations computes baseDatumY = minElev - 1
    const negGrid: SiteGradeDtmGrid = {
      minX: 0,
      minZ: 0,
      stepM: 10,
      nx: 2,
      nz: 2,
      elevationsRelM: [-5, -4, -3, -2],
    }
    const negSpec = buildSiteGradeFromUsgsDtm({ polygon: quadPoly, dtmGrid: negGrid })
    expect(negSpec.baseDatumY).toBeCloseTo(-6, 2)

    // Round 2: partial-NaN rotated swath is infilled cleanly (no 0m cliff) and passes SurfacesSiteGradeNode Zod schema
    const swathWithCornerNaN: SiteGradeDtmGrid = {
      minX: 0,
      minZ: 0,
      stepM: 1,
      nx: 3,
      nz: 3,
      elevationsRelM: [15, 15, 15, 15, 15, 15, 15, 15, Number.NaN],
    }
    const hydratedSpec = buildSiteGradeFromUsgsDtm({ polygon: quadPoly, dtmGrid: swathWithCornerNaN })
    expect(hydratedSpec.dtmGrid).toBeDefined()
    expect(sampleSiteGradeElevation(hydratedSpec, 2, 2)).toBeCloseTo(15, 3)
    expect(() =>
      SurfacesSiteGradeNode.parse({
        name: 'Infilled Swath',
        polygon: quadPoly,
        dtmGrid: hydratedSpec.dtmGrid,
      }),
    ).not.toThrow()
  })
})
