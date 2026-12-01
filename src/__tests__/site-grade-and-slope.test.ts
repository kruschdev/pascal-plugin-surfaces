import { describe, expect, test } from 'bun:test'
import { Box3, Mesh } from 'three'
import { z } from 'zod'
import { surfacesAgentOperations } from '../agent-operations'
import { surfacesAgentTools } from '../agent-tools'
import { buildSiteGradeCad, buildWallSurfaceCad } from '../cad/surfaces-geometry'
import { surfacesWallFinishRenderDefinition } from '../nodes/wall-finish'
import { auditSceneSurfaces } from '../surfaces/audit'
import { calcSidingJob } from '../surfaces/calculators'
import { buildSurfacesBom } from '../surfaces/pricing'
import { buildSurfacesSchedule } from '../surfaces/schedule'
import { computeSiteGradeMetrics, sampleSiteGradeElevation, sampleWallGradeProfile } from '../surfaces/site-grade'

describe('Sloped Site Grading & Wall Grade-Following Cladding', () => {
  const lotPoly: Array<[number, number]> = [
    [-2, -18],
    [14, -18],
    [14, 24],
    [-2, 24],
  ]

  test('sampleSiteGradeElevation interpolates slopeProfile and carves flatPads smoothly', () => {
    const spec = {
      polygon: lotPoly,
      surfaceKind: 'native-hillside' as const,
      slopeAxis: 'z' as const,
      slopeProfile: [
        { axisCoord: -18, elevationY: 3.1 },
        { axisCoord: 0, elevationY: 2.2 },
        { axisCoord: 15, elevationY: 0.0 },
        { axisCoord: 24, elevationY: -1.2 },
      ],
      flatPads: [{ minX: 1.5, maxX: 9.3, minZ: 5.8, maxZ: 15.1, elevationY: 0.0, blendM: 0.8 }],
      baseDatumY: -2.0,
    }

    // North top of hillside
    expect(sampleSiteGradeElevation(spec, 12, -18)).toBeCloseTo(3.1, 3)
    // South street bottom
    expect(sampleSiteGradeElevation(spec, 12, 24)).toBeCloseTo(-1.2, 3)
    // Inside excavated B1 garage pad
    expect(sampleSiteGradeElevation(spec, 5.0, 10.0)).toBeCloseTo(0.0, 3)
    // Monotonically descending north -> south outside pad
    const yMidNorth = sampleSiteGradeElevation(spec, 12, -6)
    const yMidSouth = sampleSiteGradeElevation(spec, 12, 6)
    expect(yMidNorth).toBeGreaterThan(yMidSouth)

    const metrics = computeSiteGradeMetrics(spec)
    expect(metrics.planAreaSqft).toBeGreaterThan(7000)
    expect(metrics.slopedAreaSqft).toBeGreaterThan(metrics.planAreaSqft)
    expect(metrics.effectiveSlopePct).toBeGreaterThan(8)
    expect(metrics.earthVolumeCuYd).toBeGreaterThan(100)
  })

  test('buildSiteGradeCad produces non-empty contoured 3D terrain mesh, earth skirt, and contour lines', () => {
    const grp = buildSiteGradeCad({
      polygon: lotPoly,
      surfaceKind: 'native-hillside',
      slopeAxis: 'z',
      slopeProfile: [
        { axisCoord: -18, elevationY: 3.1 },
        { axisCoord: 15, elevationY: 0.0 },
        { axisCoord: 24, elevationY: -1.2 },
      ],
      baseDatumY: -2.0,
      gridResolutionM: 1.2,
      includeSkirt: true,
      showContours: true,
      contourIntervalM: 0.6096,
    })

    const meshes: Mesh[] = []
    grp.traverse((c) => {
      if ((c as Mesh).isMesh) meshes.push(c as Mesh)
    })
    expect(meshes.length).toBe(2) // terrain top + earth-cut skirt
    const box = new Box3().setFromObject(grp)
    expect(box.min.y).toBeCloseTo(-2.0, 2)
    expect(box.max.y).toBeCloseTo(3.1, 1)
    expect(grp.children.some((c) => c.name === 'site-grade-contours')).toBe(true)
  })

  test('buildWallSurfaceCad honors sloped gradeProfile on exterior retaining/siding walls', () => {
    const profile = [
      { u: 0, bottomYM: 0.0 },
      { u: 5, bottomYM: 1.1 },
      { u: 10, bottomYM: 2.2 },
    ]
    expect(sampleWallGradeProfile(10, profile, 2.5)).toBeCloseTo(0.55, 3)

    const grp = buildWallSurfaceCad({
      start: [0, 0],
      end: [10, 0],
      heightM: 3.2,
      wallThicknessM: 0.28,
      side: 'exterior',
      exteriorNormalSign: 1,
      jobDomain: 'siding',
      sidingKind: 'stucco-3coat',
      colorHex: '#A2A09B',
      gradeProfile: profile,
    })
    const box = new Box3().setFromObject(grp)
    expect(box.min.y).toBeCloseTo(0.0, 2)
    expect(box.max.y).toBeCloseTo(3.2, 2)
    expect(box.max.x - box.min.x).toBeCloseTo(10, 1)
  })

  test('surfaces_place_site_grade Zod tool, operation, schedule & IRC R401.3 drainage audit work end-to-end', () => {
    const tool = surfacesAgentTools.tools.find((t) => t.name === 'surfaces_place_site_grade')
    expect(tool).toBeDefined()
    const parsed = z.object(tool!.input).parse({
      polygon: lotPoly,
      surfaceKind: 'native-hillside',
      slopePct: 8,
      hasRetainingWall: true,
    })
    expect(parsed.surfaceKind).toBe('native-hillside')
    expect(parsed.slopePct).toBe(8)

    const scene: Record<string, any> = {
      site_1: { id: 'site_1', type: 'site', children: ['bldg_1'] },
      bldg_1: { id: 'bldg_1', type: 'building', parentId: 'site_1', children: ['lvl_1'] },
      lvl_1: { id: 'lvl_1', type: 'level', parentId: 'bldg_1', level: 0, height: 3.2, children: [] },
    }
    const opRes = surfacesAgentOperations.surfaces_place_site_grade(
      scene as any,
      {
        name: 'Windsor Hills Sloped Grade',
        polygon: lotPoly,
        surfaceKind: 'native-hillside',
        slopeAxis: 'z',
        slopeProfile: [
          { axisCoord: -18, elevationY: 3.1 },
          { axisCoord: 15, elevationY: 0.0 },
          { axisCoord: 24, elevationY: -1.2 },
        ],
        hasRetainingWall: true,
        drainageAwayFromFoundation: true,
      },
      { activeLevelId: 'lvl_1' },
    )
    expect(opRes.result.nodeId).toBe('srfgrd_1')
    expect(opRes.result.metrics.effectiveSlopePct).toBeGreaterThan(5)

    scene[opRes.result.nodeId] = opRes.changes.create![0]!.node
    const cleanAudit = auditSceneSurfaces(scene, { climateZone: '3B' })
    expect(cleanAudit.errorCount).toBe(0)
    expect(cleanAudit.warningCount).toBe(0)

    const sched = buildSurfacesSchedule(scene, { climateZone: '3B' })
    expect(sched.siteGradeSchedule.length).toBe(1)
    expect(sched.summary.totalSiteGradeSqft).toBeGreaterThan(7000)

    // Negative drainage triggers IRC R401.3 error
    scene[opRes.result.nodeId].drainageAwayFromFoundation = false
    const badAudit = auditSceneSurfaces(scene, { climateZone: '3B' })
    expect(badAudit.findings.some((f) => f.ruleId === 'SRF-IRC-R401-3-NEGATIVE-DRAINAGE')).toBe(true)
  })

  test('architectural-concrete siding kind renders sloped concrete retaining walls and resolves in CAD & catalog', () => {
    const grp = buildWallSurfaceCad({
      start: [0, 0],
      end: [8, 0],
      heightM: 3.2,
      wallThicknessM: 0.305,
      side: 'exterior',
      exteriorNormalSign: 1,
      jobDomain: 'siding',
      sidingKind: 'architectural-concrete',
      colorHex: '#A8A6A1',
      gradeProfile: [
        { u: 0, bottomYM: 0 },
        { u: 8, bottomYM: 1.5 },
      ],
    })
    const box = new Box3().setFromObject(grp)
    expect(box.min.y).toBeCloseTo(0, 2)
    expect(box.max.y).toBeCloseTo(3.2, 2)
    expect(box.max.x - box.min.x).toBeCloseTo(8, 1)
  })

  test('audit-fix regressions (B1..B7, O4): geometryKey gradeProfile, concrete audit/BOM exemption, site-grade BOM rollup, clipped trapezoid CAD & diagonal slope metrics', () => {
    // B1: wall-finish geometryKey tracks gradeProfile changes
    const baseWall = surfacesWallFinishRenderDefinition.schema.parse({
      id: 'srfwl_gp1',
      name: 'Sloped Concrete Wall',
      side: 'exterior',
      jobDomain: 'siding',
      sidingKind: 'architectural-concrete',
    })
    const slopedWall = {
      ...baseWall,
      gradeProfile: [
        { u: 0, bottomYM: 0 },
        { u: 4, bottomYM: 1.2 },
      ],
    }
    expect(surfacesWallFinishRenderDefinition.geometryKey!(slopedWall)).not.toBe(
      surfacesWallFinishRenderDefinition.geometryKey!(baseWall),
    )

    // B2: cast-in-place architectural-concrete / retaining wall passes audit with 0 errors without OSB/WRB/6" clearance
    const scene: Record<string, any> = {
      site_1: { id: 'site_1', type: 'site', children: ['bldg_1'] },
      bldg_1: { id: 'bldg_1', type: 'building', parentId: 'site_1', children: ['lvl_1'] },
      lvl_1: { id: 'lvl_1', type: 'level', parentId: 'bldg_1', level: 0, height: 3.2, children: [] },
    }
    const wallOp = surfacesAgentOperations.surfaces_apply_wall_finish(
      scene as any,
      {
        levelId: 'lvl_1',
        side: 'exterior',
        jobDomain: 'siding',
        sidingKind: 'architectural-concrete',
        isRetainingWall: true,
      },
      { activeLevelId: 'lvl_1' },
    )
    const createdWall = wallOp.changes.create![0]!.node as any
    expect(createdWall.includeSheathing).toBe(false)
    expect(createdWall.wrbKind).toBe('none')
    expect(createdWall.gradeClearanceIn).toBe(0)
    scene[createdWall.id] = createdWall
    const concAudit = auditSceneSurfaces(scene, { climateZone: '3B' })
    expect(concAudit.errorCount).toBe(0)

    // B3: architectural-concrete siding recipe emits concrete SKU + caulk, ZERO wood starter strips / nails / frieze
    const concJob = calcSidingJob({ netAreaSqft: 320, sidingKind: 'architectural-concrete', perimeterLf: 40 })
    expect(concJob.recipeId).toBe('siding:architectural-concrete')
    expect(concJob.lines.some((l) => l.skuId === 'sd-arch-concrete')).toBe(true)
    expect(concJob.lines.some((l) => l.skuId === 'sd-nails-lb' || l.skuId === 'sd-starter-12ft' || l.skuId === 'sd-frieze-12ft')).toBe(false)

    // B4 & B6: site-grade rolls into buildSurfacesBom() and filters AABB points outside trapezoidal polygon
    const trapPoly: Array<[number, number]> = [
      [-6, -20],
      [18, -20],
      [24, 30],
      [-2, 26],
    ]
    const diagMetrics = computeSiteGradeMetrics({
      polygon: trapPoly,
      surfaceKind: 'topcast-driveway',
      slopePct: 10,
      slopeDirectionDeg: 45,
      originElevationY: 0,
    })
    expect(diagMetrics.effectiveSlopePct).toBeGreaterThan(7)
    expect(diagMetrics.effectiveSlopePct).toBeLessThan(12)

    const sgOp = surfacesAgentOperations.surfaces_place_site_grade(
      scene as any,
      {
        name: 'Trapezoidal Lot',
        polygon: trapPoly,
        surfaceKind: 'topcast-driveway',
        slopePct: 6,
        slopeDirectionDeg: -90,
        hasRetainingWall: true,
      },
      { activeLevelId: 'lvl_1' },
    )
    scene[sgOp.result.nodeId] = sgOp.changes.create![0]!.node
    const bom = buildSurfacesBom(scene, { climateZone: '3B' })
    expect(bom.lines.some((l) => l.skuId === 'sg-topcast-driveway')).toBe(true)
    expect(bom.grandTotalUsd).toBeGreaterThanOrEqual(sgOp.result.metrics.estimatedCostUsd)

    // B5 & O4: clipped trapezoidal terrain stays strictly inside polygon bounds (zero jagged overhang) and uses 1.0 UV scale for topcast-driveway
    const trapCad = buildSiteGradeCad({
      polygon: trapPoly,
      surfaceKind: 'topcast-driveway',
      slopePct: 8,
      slopeDirectionDeg: -90,
      gridResolutionM: 1.5,
      includeSkirt: false,
    })
    const topMesh = trapCad.children.find((c) => c.name === 'site-grade-terrain-top') as Mesh
    const pos = topMesh.geometry.getAttribute('position')
    const uv = topMesh.geometry.getAttribute('uv')
    // Every vertex must stay inside or on the trapezoidal boundary (left edge x >= -6 + 4*(z+20)/46)
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i)
      const vz = pos.getZ(i)
      const minAllowedX = -6 + (4 * (vz + 20)) / 46 - 0.02
      expect(vx).toBeGreaterThanOrEqual(minAllowedX)
    }
    // O4: topcast-driveway UV matches 1.0 world-meter scale
    expect(Math.abs(uv.getX(0) - pos.getX(0))).toBeLessThan(1e-4)

    // B7: sloped siding wall skips flat y=0.015 horizontal drip strip
    const slopedSiding = buildWallSurfaceCad({
      start: [0, 0],
      end: [6, 0],
      heightM: 3.2,
      wallThicknessM: 0.2,
      side: 'exterior',
      exteriorNormalSign: 1,
      jobDomain: 'siding',
      sidingKind: 'fiber-cement-lap',
      gradeProfile: [
        { u: 0, bottomYM: 0.8 },
        { u: 6, bottomYM: 1.6 },
      ],
    })
    const slopedBox = new Box3().setFromObject(slopedSiding)
    expect(slopedBox.min.y).toBeGreaterThan(0.75)
  })
})
