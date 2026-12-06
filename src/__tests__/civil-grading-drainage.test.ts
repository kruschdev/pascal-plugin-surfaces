import { describe, expect, test } from 'bun:test'
import {
  auditSceneSurfaces,
  checkUndergroundUtilityClearance,
  computeCutFillEarthwork,
  evaluateUndergroundPipeCover,
  type SiteGradeSpec,
  type UndergroundUtilityRun,
} from '../surfaces'

describe('Civil Cut/Fill Earthwork, CLSM Remediation, Pipe Cover & Utility Crossing Rules', () => {
  const lotPoly: readonly [number, number][] = [
    [0, 0],
    [20, 0],
    [20, 20],
    [0, 20],
  ]

  test('computeCutFillEarthwork computes cut/fill cu yd, honors separate-permit exclusion masks, and prices CLSM remediation zones', () => {
    const existing: SiteGradeSpec = {
      polygon: lotPoly,
      slopePct: 0,
      originElevationY: 30.0, // ~98.4 ft
    }
    const proposed: SiteGradeSpec = {
      polygon: lotPoly,
      slopePct: 0,
      originElevationY: 29.0, // 1.0 m uniform cut across 400 sqm => 400 cu m => 523.18 cu yd
    }

    const full = computeCutFillEarthwork(existing, proposed, { gridDivisions: 20 })
    expect(full.cutCuYd).toBeCloseTo(523.18, 0)
    expect(full.fillCuYd).toBe(0)
    expect(full.netExportCuYd).toBeCloseTo(523.18, 0)
    expect(full.maxCutM).toBeCloseTo(1.0, 2)

    // Exclude half the lot as "PER SEPARATE B-PERMIT" and add a LAWA-style Bottom 87.5 ft -> CLSM to 93.0 ft zone (5.5 ft = 1.6764 m)
    const masked = computeCutFillEarthwork(existing, proposed, {
      gridDivisions: 20,
      excludedPolygons: [
        [
          [10, 0],
          [20, 0],
          [20, 20],
          [10, 20],
        ],
      ],
      remediationZones: [
        {
          id: 'clsm-526-534',
          polygon: [
            [0, 0],
            [10, 0],
            [10, 10],
            [0, 10],
          ],
          bottomElevationM: 26.67, // 87.5 ft
          topElevationM: 28.3464, // 93.0 ft (delta = 1.6764 m over 100 sqm = 167.64 cu m => 219.26 cu yd)
          material: 'clsm',
        },
      ],
    })
    expect(masked.cutCuYd).toBeCloseTo(261.59, 0)
    expect(masked.clsmBackfillCuYd).toBeCloseTo(219.26, 0)
  })

  test('evaluateUndergroundPipeCover flags concrete blanket when burial cover < 3\'-0" (0.9144 m)', () => {
    const grade: SiteGradeSpec = {
      polygon: lotPoly,
      slopePct: 0,
      originElevationY: 31.0,
    }
    const shallowStormDrain: UndergroundUtilityRun = {
      id: 'SD-101',
      trade: 'SD',
      startXZ: [2, 10],
      endXZ: [18, 10],
      startInvertY: 30.1, // crown = 30.4048 -> cover = 0.5952 m (< 0.9144 m)
      endInvertY: 29.5, // crown = 29.8048 -> cover = 1.1952 m (>= 0.9144 m)
      outerDiameterM: 0.3048, // 12" HDPE
    }

    const res = evaluateUndergroundPipeCover(grade, shallowStormDrain, 0.9144, 32)
    expect(res.needsConcreteBlanket).toBe(true)
    expect(res.minObservedCoverM).toBeCloseTo(0.595, 2)
    expect(res.blanketLengthM).toBeGreaterThan(7.5)
    expect(res.blanketLengthM).toBeLessThan(9.5)
    expect(res.slopePct).toBeCloseTo(3.75, 1)

    const deepStormDrain: UndergroundUtilityRun = {
      ...shallowStormDrain,
      startInvertY: 29.0,
      endInvertY: 28.8,
    }
    const okRes = evaluateUndergroundPipeCover(grade, deepStormDrain, 0.9144, 16)
    expect(okRes.needsConcreteBlanket).toBe(false)
    expect(okRes.blanketLengthM).toBe(0)
  })

  test('checkUndergroundUtilityClearance catches Storm Drain vs Electrical ductbank crossing conflict (RFI pending)', () => {
    const stormDrain: UndergroundUtilityRun = {
      id: 'SD-204',
      trade: 'SD',
      startXZ: [0, 10],
      endXZ: [20, 10],
      startInvertY: 29.0,
      endInvertY: 28.8, // at x=10: invert=28.9, top=29.2048
      outerDiameterM: 0.3048,
    }
    const electDuctbankConflict: UndergroundUtilityRun = {
      id: 'E-duct-1',
      trade: 'E',
      startXZ: [10, 0],
      endXZ: [10, 20],
      startInvertY: 29.1, // at z=10: invert=29.1, top=29.4 -> overlaps SD crown (29.2048)!
      endInvertY: 29.1,
      outerDiameterM: 0.3,
    }

    const clash = checkUndergroundUtilityClearance(stormDrain, electDuctbankConflict, 0.3048)
    expect(clash.crossesInPlan).toBe(true)
    expect(clash.hasConflict).toBe(true)
    expect(clash.crossingPointXZ).toEqual([10, 10])
    expect(clash.verticalClearanceM).toBeLessThan(0)
    expect(clash.reason).toContain('SD/E')
    expect(clash.reason).toContain('RFI')

    const electDuctbankClear: UndergroundUtilityRun = {
      ...electDuctbankConflict,
      startInvertY: 29.8,
      endInvertY: 29.8,
    }
    const clear = checkUndergroundUtilityClearance(stormDrain, electDuctbankClear, 0.3048)
    expect(clear.crossesInPlan).toBe(true)
    expect(clear.hasConflict).toBe(false)
    expect(clear.verticalClearanceM).toBeCloseTo(0.595, 2)
  })

  test('Phase 3 /audit-fix regressions (BUG-S1, BUG-S2, OPT-S1)', () => {
    // BUG-S1a: Collinear shared-trench 3D clash is detected (including elevation crossover inside overlap)
    const sdCollinear: UndergroundUtilityRun = {
      id: 'SD-collinear',
      trade: 'SD',
      startXZ: [0, 10],
      endXZ: [20, 10],
      startInvertY: 29.0,
      endInvertY: 29.0,
      outerDiameterM: 0.3048,
    }
    const electCollinear: UndergroundUtilityRun = {
      id: 'E-collinear',
      trade: 'E',
      startXZ: [5, 10],
      endXZ: [15, 10],
      startInvertY: 29.1,
      endInvertY: 29.1,
      outerDiameterM: 0.3,
    }
    const collinearClash = checkUndergroundUtilityClearance(sdCollinear, electCollinear, 0.3048)
    expect(collinearClash.crossesInPlan).toBe(true)
    expect(collinearClash.hasConflict).toBe(true)
    expect(collinearClash.verticalClearanceM).not.toBeNull()
    expect(collinearClash.verticalClearanceM!).toBeLessThan(0)

    // BUG-S1b: Non-crossing runs return JSON-safe `null` (never `Infinity`)
    const parallelFar: UndergroundUtilityRun = {
      ...electCollinear,
      startXZ: [5, 15],
      endXZ: [15, 15],
    }
    const noCross = checkUndergroundUtilityClearance(sdCollinear, parallelFar, 0.3048)
    expect(noCross.crossesInPlan).toBe(false)
    expect(noCross.verticalClearanceM).toBeNull()
    expect(JSON.parse(JSON.stringify(noCross)).verticalClearanceM).toBeNull()

    // BUG-S2: End-point cover deficiency (i === n) produces positive blanketLengthM and is direction-symmetric
    const flatGrade: SiteGradeSpec = {
      polygon: lotPoly,
      slopePct: 0,
      originElevationY: 31.0,
    }
    const endDeficient: UndergroundUtilityRun = {
      trade: 'SD',
      startXZ: [0, 10],
      endXZ: [16, 10],
      startInvertY: 29.0,
      endInvertY: 29.8, // cover drops below 0.9144 only in final segment near endXZ
      outerDiameterM: 0.3048,
    }
    const endDeficientReversed: UndergroundUtilityRun = {
      ...endDeficient,
      startXZ: endDeficient.endXZ,
      endXZ: endDeficient.startXZ,
      startInvertY: endDeficient.endInvertY,
      endInvertY: endDeficient.startInvertY,
    }
    const fwd = evaluateUndergroundPipeCover(flatGrade, endDeficient, 0.9144, 16)
    const rev = evaluateUndergroundPipeCover(flatGrade, endDeficientReversed, 0.9144, 16)
    expect(fwd.needsConcreteBlanket).toBe(true)
    expect(fwd.blanketLengthM).toBeGreaterThan(0.3)
    expect(fwd.blanketLengthM).toBeCloseTo(rev.blanketLengthM, 2)

    // OPT-S1: NaN remediation elevations rejected, non-CLSM separated from CLSM, extreme polygon coords clamped
    const earthwork = computeCutFillEarthwork(flatGrade, flatGrade, {
      remediationZones: [
        {
          id: 'nan-zone',
          polygon: [[0, 0], [10, 0], [10, 10], [0, 10]],
          bottomElevationM: Number.NaN,
          topElevationM: 28.35,
          material: 'clsm',
        },
        {
          id: 'rock-zone',
          polygon: [[0, 0], [10, 0], [10, 10], [0, 10]],
          bottomElevationM: 28.0,
          topElevationM: 29.0, // 100 cu m => 130.80 cu yd crushed rock
          material: 'crushed-rock',
        },
        {
          id: 'huge-clsm-zone',
          polygon: [[0, 0], [1e160, 0], [1e160, 10], [0, 10]],
          bottomElevationM: 28.0,
          topElevationM: 29.0,
          material: 'clsm',
        },
      ],
    })
    expect(earthwork.otherRemediationBackfillCuYd).toBeCloseTo(130.8, 0)
    expect(Number.isFinite(earthwork.clsmBackfillCuYd)).toBe(true)
  })

  test('Phase 4 delta convergence regressions (S4-BUG1..2, S4-OPT1..2)', () => {
    // S4-BUG1: Zero-length riser as runA preserves caller trade order ("SD/E") in reason
    const riserA: UndergroundUtilityRun = {
      trade: 'SD',
      startXZ: [10, 10],
      endXZ: [10, 10],
      startInvertY: 29.0,
      endInvertY: 29.0,
      outerDiameterM: 0.3,
    }
    const ductB: UndergroundUtilityRun = {
      trade: 'E',
      startXZ: [5, 10],
      endXZ: [15, 10],
      startInvertY: 29.1,
      endInvertY: 29.1,
      outerDiameterM: 0.3,
    }
    const riserClash = checkUndergroundUtilityClearance(riserA, ductB, 0.3048)
    expect(riserClash.crossesInPlan).toBe(true)
    expect(riserClash.hasConflict).toBe(true)
    expect(riserClash.reason).toContain('SD/E')

    // S4-BUG2: Slightly skewed near-parallel pipes within combined outer radii are flagged as 3D trench clash
    const pipeA: UndergroundUtilityRun = {
      trade: 'SD',
      startXZ: [0, 10],
      endXZ: [20, 10],
      startInvertY: 29.0,
      endInvertY: 29.0,
      outerDiameterM: 0.6,
    }
    const pipeBSkewed: UndergroundUtilityRun = {
      trade: 'E',
      startXZ: [0, 10.2],
      endXZ: [20, 10.21],
      startInvertY: 29.0,
      endInvertY: 29.0,
      outerDiameterM: 0.6,
    }
    const skewedClash = checkUndergroundUtilityClearance(pipeA, pipeBSkewed, 0.3048)
    expect(skewedClash.crossesInPlan).toBe(true)
    expect(skewedClash.hasConflict).toBe(true)
    expect(skewedClash.verticalClearanceM).not.toBeNull()
    expect(skewedClash.verticalClearanceM!).toBeLessThan(0)

    // S4-OPT1: Remediation zone honors excludedPolygons mask and clamps extreme elevation overflow
    const flatGrade: SiteGradeSpec = {
      polygon: lotPoly,
      slopePct: 0,
      originElevationY: 31.0,
    }
    const maskedRem = computeCutFillEarthwork(flatGrade, flatGrade, {
      gridDivisions: 20,
      excludedPolygons: [[[5, 0], [20, 0], [20, 20], [5, 20]]], // excludes half of [0..10]x[0..10]
      remediationZones: [
        {
          polygon: [[0, 0], [10, 0], [10, 10], [0, 10]],
          bottomElevationM: 28.0,
          topElevationM: 29.0, // only 50 sqm in-scope => ~65.4 cu yd
          material: 'clsm',
        },
        {
          polygon: [[0, 0], [1, 0], [1, 1], [0, 1]],
          bottomElevationM: -1e308,
          topElevationM: 1e308,
          material: 'engineered-fill',
        },
      ],
    })
    expect(maskedRem.clsmBackfillCuYd).toBeCloseTo(65.4, 0)
    expect(Number.isFinite(maskedRem.otherRemediationBackfillCuYd)).toBe(true)

    // S4-OPT2: Malformed runtime startXZ/endXZ does not throw TypeError
    const malformed = { trade: 'SD' } as unknown as UndergroundUtilityRun
    expect(() => evaluateUndergroundPipeCover(flatGrade, malformed)).not.toThrow()
    expect(() => checkUndergroundUtilityClearance(malformed, pipeA)).not.toThrow()
  })

  test('auditSceneSurfaces wires SRF-CIVIL-MIN-COVER and SRF-CIVIL-UTILITY-CROSSING onto surfaces:site-grade nodes', () => {
    const report = auditSceneSurfaces({
      site_1: { id: 'site_1', type: 'site', children: ['sg_airport'] },
      sg_airport: {
        id: 'sg_airport',
        type: 'surfaces:site-grade',
        name: 'ITF West Economy Apron',
        polygon: lotPoly,
        surfaceKind: 'concrete-swale',
        slopePct: 2.5,
        originElevationY: 31.0,
        undergroundUtilities: [
          {
            id: 'SD-101',
            trade: 'SD',
            startXZ: [0, 10],
            endXZ: [20, 10],
            startInvertY: 30.1, // shallow cover (< 0.9144 m)
            endInvertY: 29.6,
            outerDiameterM: 0.3048,
          },
          {
            id: 'E-duct-1',
            trade: 'E',
            startXZ: [10, 0],
            endXZ: [10, 20],
            startInvertY: 29.9, // overlaps SD-101 at (10, 10) where SD invert = 29.85, top = 30.1548
            endInvertY: 29.9,
            outerDiameterM: 0.3,
            hasConcreteBlanket: true, // suppresses SRF-CIVIL-MIN-COVER for E-duct-1
          },
        ],
      },
    })

    const coverFindings = report.findings.filter((f) => f.ruleId === 'SRF-CIVIL-MIN-COVER')
    expect(coverFindings).toHaveLength(1)
    expect(coverFindings[0]?.severity).toBe('warning')
    expect(coverFindings[0]?.title).toContain('SD-101')

    const crossingFindings = report.findings.filter((f) => f.ruleId === 'SRF-CIVIL-UTILITY-CROSSING')
    expect(crossingFindings).toHaveLength(1)
    expect(crossingFindings[0]?.severity).toBe('error')
    expect(crossingFindings[0]?.message).toContain('SD/E')

    // Wave 3 /audit-fix regressions (W3-BUG1..2, W3-OPT1, W3-P4-BUG1, W3-P4-CON1):
    // 1. Low-datum site (0.5m) with NaN/null inverts or coerced coords MUST be skipped (0 phantom cover/crossing findings)
    const lowDatumBadReport = auditSceneSurfaces({
      site_1: { id: 'site_1', type: 'site', children: ['sg_low'] },
      sg_low: {
        id: 'sg_low',
        type: 'surfaces:site-grade',
        name: 'Low Datum Malformed Guard',
        polygon: lotPoly,
        surfaceKind: 'concrete-swale',
        slopePct: 2.5,
        originElevationY: 0.5,
        undergroundUtilities: [
          {
            id: 'nan-inverts',
            trade: 'SD',
            startXZ: [0, 10],
            endXZ: [10, 10],
            startInvertY: Number.NaN,
            endInvertY: Number.POSITIVE_INFINITY,
          },
          {
            id: 'coerced-coords',
            trade: 'E',
            startXZ: [null, 10],
            endXZ: ['', false],
            startInvertY: 0.1,
            endInvertY: 0.1,
          },
        ],
      },
    })
    expect(lowDatumBadReport.findings.filter((f) => f.ruleId === 'SRF-CIVIL-MIN-COVER')).toHaveLength(0)
    expect(lowDatumBadReport.findings.filter((f) => f.ruleId === 'SRF-CIVIL-UTILITY-CROSSING')).toHaveLength(0)

    // 2. Valid finite inverts with Object.create(null) trade & negative outerDiameterM sanitize cleanly to SD + 0.3048m
    const protoTradeReport = auditSceneSurfaces({
      site_1: { id: 'site_1', type: 'site', children: ['sg_proto'] },
      sg_proto: {
        id: 'sg_proto',
        type: 'surfaces:site-grade',
        polygon: lotPoly,
        surfaceKind: 'concrete-swale',
        slopePct: 2.5,
        originElevationY: 1.0,
        undergroundUtilities: [
          {
            id: 'proto-run',
            trade: Object.create(null),
            startXZ: [0, 10],
            endXZ: [10, 10],
            startInvertY: 0.2,
            endInvertY: 0.2,
            outerDiameterM: -2,
          },
        ],
      },
    })
    const protoCover = protoTradeReport.findings.filter((f) => f.ruleId === 'SRF-CIVIL-MIN-COVER')
    expect(protoCover).toHaveLength(1)
    expect(protoCover[0]?.title).toContain('SD')
  })
})
