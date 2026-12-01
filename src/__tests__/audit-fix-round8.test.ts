import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'bun:test'
import { useScene } from '@pascal-app/editor'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ExtrudeGeometry, type Mesh, type MeshStandardMaterial } from 'three'
import { z } from 'zod'
import { surfacesAgentOperations } from '../agent-operations'
import { surfacesAgentTools } from '../agent-tools'
import { buildCounterSlabCad, buildSiteGradeCad, buildWallSurfaceCad } from '../cad/surfaces-geometry'
import {
  SurfacesCounterSlabNode,
  SurfacesFloorFinishNode,
  SurfacesRoofFinishNode,
  SurfacesSiteGradeNode,
  buildSurfacesCounterSlabGeometry,
  buildSurfacesFloorFinishGeometry,
  buildSurfacesRoofFinishGeometry,
  surfacesCounterSlabRenderDefinition,
  surfacesFloorFinishRenderDefinition,
  surfacesRoofFinishRenderDefinition,
} from '../render'
import { surfacesWallFinishParametrics } from '../nodes/parametrics'
import { auditSceneSurfaces } from '../surfaces/audit'
import { planSurfacesAutoPopulate } from '../surfaces/autopopulate'
import { calcDrywallJob, calcTilingJob } from '../surfaces/calculators'
import { extractBuildingSurfaceAnatomy } from '../surfaces/geometry'
import { BUILTIN_SURFACE_RECIPES, evaluateSurfaceJob } from '../surfaces/recipes'
import { buildSurfacesSchedule } from '../surfaces/schedule'
import { computeSiteGradeMetrics, pointInOrOnSimplePolygon2D } from '../surfaces/site-grade'
import type { SceneNodeLike } from '../surfaces/tables'
import SurfacesInspectorCard from '../ui/inspector-card'
import { useSurfacesUi } from '../ui/store'

function materialize(
  base: Record<string, SceneNodeLike>,
  plan: ReturnType<typeof planSurfacesAutoPopulate>,
): Record<string, SceneNodeLike> {
  const out: Record<string, SceneNodeLike> = { ...base }
  for (const id of plan.deleteIds) delete out[id]
  for (const item of plan.create) {
    const n = item.node as SceneNodeLike
    out[n.id] = n
  }
  return out
}

describe('Round 8 /audit-fix Regression Suite (SRF-B1..B9, SRF-O1..O7)', () => {
  test('SRF-B1: wet-area surround & explicit wall tile backer board emit cement-board SKU while pool-waterline omits it', () => {
    const surroundJob = calcTilingJob({
      netAreaSqft: 60,
      tileMaterial: 'porcelain',
      tileSize: '12x24',
      areaKind: 'shower-surround',
      substrateWood: false,
      includeBackerBoard: true,
    })
    expect(surroundJob.lines.some((l) => l.ruleId === 'cement-board')).toBe(true)
    expect(surroundJob.lines.some((l) => l.ruleId === 'backer-screws')).toBe(true)

    const surroundDisabled = calcTilingJob({
      netAreaSqft: 60,
      areaKind: 'shower-surround',
      includeBackerBoard: false,
    })
    expect(surroundDisabled.lines.some((l) => l.ruleId === 'cement-board')).toBe(false)

    const poolJob = calcTilingJob({
      netAreaSqft: 80,
      tileMaterial: 'glass-mosaic',
      tileSize: 'mosaic-2x2',
      areaKind: 'pool-waterline',
      includeBackerBoard: true,
    })
    expect(poolJob.lines.some((l) => l.ruleId === 'cement-board')).toBe(false)

    const sched = buildSurfacesSchedule({
      lvl1: { id: 'lvl1', type: 'level', parentId: null },
      w_wet: {
        id: 'w_wet',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        start: [0, 0],
        end: [3, 0],
        heightM: 2.4,
        side: 'interior',
        jobDomain: 'tiling',
        tileAreaKind: 'shower-surround',
        includeWaterproofing: true,
      },
      w_accent_backer: {
        id: 'w_accent_backer',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        start: [0, 2],
        end: [3, 2],
        heightM: 2.4,
        side: 'interior',
        jobDomain: 'tiling',
        tileAreaKind: 'accent-wall',
        includeBackerBoard: true,
      },
      w_accent_dry: {
        id: 'w_accent_dry',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        start: [0, 4],
        end: [3, 4],
        heightM: 2.4,
        side: 'interior',
        jobDomain: 'tiling',
        tileAreaKind: 'accent-wall',
      },
    })
    const wetLines = sched.evaluatedJobs.find((j) => j.nodeId === 'w_wet')!.job.lines
    const backerLines = sched.evaluatedJobs.find((j) => j.nodeId === 'w_accent_backer')!.job.lines
    const dryLines = sched.evaluatedJobs.find((j) => j.nodeId === 'w_accent_dry')!.job.lines
    expect(wetLines.some((l) => l.ruleId === 'cement-board')).toBe(true)
    expect(backerLines.some((l) => l.ruleId === 'cement-board')).toBe(true)
    expect(dryLines.some((l) => l.ruleId === 'cement-board')).toBe(false)
  })

  test('SRF-B2: boundary-inclusive pointInOrOnSimplePolygon2D gives exact 5% slope on default site-grade without false IRC R401.3 warning', () => {
    const sq: Array<[number, number]> = [
      [0, 0],
      [12, 0],
      [12, 12],
      [0, 12],
    ]
    expect(pointInOrOnSimplePolygon2D(12, 12, sq)).toBe(true)
    expect(pointInOrOnSimplePolygon2D(6, 12, sq)).toBe(true)
    expect(pointInOrOnSimplePolygon2D(12, 6, sq)).toBe(true)
    expect(pointInOrOnSimplePolygon2D(12.1, 6, sq)).toBe(false)

    const defaultNode = SurfacesSiteGradeNode.parse({})
    const metrics = computeSiteGradeMetrics({
      polygon: defaultNode.polygon,
      surfaceKind: defaultNode.surfaceKind,
      slopePct: defaultNode.slopePct,
      slopeDirectionDeg: defaultNode.slopeDirectionDeg,
      originElevationY: defaultNode.originElevationY,
      baseDatumY: defaultNode.baseDatumY,
    })
    expect(metrics.effectiveSlopePct).toBe(5)

    const audit = auditSceneSurfaces({
      lvl1: { id: 'lvl1', type: 'level', parentId: null },
      sg1: { ...(defaultNode as unknown as SceneNodeLike), id: 'sg1', parentId: 'lvl1' },
    })
    expect(audit.findings.some((f) => f.ruleId === 'SRF-IRC-R401-3-MIN-DRAINAGE-SLOPE')).toBe(false)
    expect(audit.warningCount).toBe(0)
  })

  test('SRF-B3: schedule trapezoidally integrates sloped exterior wall gradeProfile and clips openings to match 3D CAD', () => {
    const sched = buildSurfacesSchedule({
      lvl1: { id: 'lvl1', type: 'level', parentId: null },
      w_sloped: {
        id: 'w_sloped',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        start: [0, 0],
        end: [10, 0],
        heightM: 3.2,
        side: 'exterior',
        jobDomain: 'siding',
        sidingKind: 'fiber-cement-lap',
        gradeProfile: [
          { u: 0, bottomYM: 0 },
          { u: 10, bottomYM: 2.2 },
        ],
        // Door from u=4..5, sill=0, head=2.1; localBottom at u=4..5 is 0.88..1.10 -> max=1.10 -> exposed opening = 1.0 x (2.1 - 1.1) = 1.0 m2
        openings: [{ startU: 4, endU: 5, sillYM: 0, headYM: 2.1 }],
      },
    })
    // Gross trapezoid = 0.5 * (3.2 + 1.0) * 10 = 21.0 m2; minus 1.0 m2 clipped opening = 20.0 m2 = 215.28 sqft (vs 344.45 sqft unclipped!)
    const sidingJob = sched.evaluatedJobs.find((j) => j.nodeId === 'w_sloped' && j.job.domain === 'siding')!.job
    expect(sidingJob.netAreaSqft).toBeCloseTo(20.0 * 10.7639, 0)
    expect(sidingJob.netAreaSqft).toBeLessThan(240)
  })

  test('SRF-B4: scripts/check-render-entry.ts boundary regexes catch @pascal-app/core, node:*, and bun:* without false-matching prefix collisions', () => {
    const scriptSrc = readFileSync(new URL('../../scripts/check-render-entry.ts', import.meta.url), 'utf8')
    const extractGateRegex = (entryVar: string): RegExp => {
      const match = scriptSrc.match(
        new RegExp(`checkForbidden\\(\\s*${entryVar}\\s*,\\s*\\/(.*)\\/([gimsuy]*)\\s*,?\\s*\\)`),
      )
      expect(match).not.toBeNull()
      return new RegExp(match![1]!, match![2]!)
    }

    const surfacesPattern = extractGateRegex('surfacesEntry')
    const agentToolsPattern = extractGateRegex('agentToolsEntry')
    const agentOpsPattern = extractGateRegex('agentOperationsEntry')
    const cadPattern = extractGateRegex('cadEntry')
    const renderPattern = extractGateRegex('renderEntry')

    expect(surfacesPattern.test('@pascal-app/core')).toBe(true)
    expect(surfacesPattern.test('@pascal-app/editor')).toBe(true)
    expect(surfacesPattern.test('node:fs')).toBe(true)
    expect(surfacesPattern.test('bun:sqlite')).toBe(true)
    expect(surfacesPattern.test('three/addons/loaders/GLTFLoader.js')).toBe(true)
    expect(surfacesPattern.test('threejs-helper')).toBe(false)

    expect(agentToolsPattern.test('node:path')).toBe(true)
    expect(agentToolsPattern.test('bun:test')).toBe(true)
    expect(agentToolsPattern.test('@pascal-app/core/agent-tools')).toBe(false)
    expect(agentToolsPattern.test('@pascal-app/editor')).toBe(true)

    expect(agentOpsPattern.test('node:url')).toBe(true)
    expect(agentOpsPattern.test('bun:ffi')).toBe(true)
    expect(agentOpsPattern.test('@pascal-app/core/agent-operations')).toBe(false)
    expect(agentOpsPattern.test('@pascal-app/viewer')).toBe(true)

    expect(cadPattern.test('react/jsx-runtime')).toBe(true)
    expect(cadPattern.test('@pascal-app/editor')).toBe(true)
    expect(renderPattern.test('@pascal-app/editor')).toBe(true)
    expect(renderPattern.test('nextjs-helper')).toBe(false)
  })

  test('SRF-B5: stepped interior finish skin standoff (zero Z-fighting), shared partition feature normal, and rightRoom blueprint fallback', () => {
    const dwCad = buildWallSurfaceCad({
      start: [0, 0],
      end: [4, 0],
      heightM: 2.74,
      wallThicknessM: 0.15,
      side: 'both',
      exteriorNormalSign: 0,
      jobDomain: 'drywall',
    })
    const tileCad = buildWallSurfaceCad({
      start: [0, 0],
      end: [4, 0],
      heightM: 2.74,
      wallThicknessM: 0.15,
      side: 'interior',
      exteriorNormalSign: -1,
      jobDomain: 'tiling',
      tileMaterial: 'porcelain',
    })
    const dwMesh = dwCad.children[0]!.children[0] as Mesh
    const tileMesh = tileCad.children[0]!.children[0] as Mesh
    // Drywall (+1 side): center = 0.075 + 0.006 + 0.001 = 0.082 -> outer face = 0.088
    // Tile (+1 side via extSign=-1): center = 0.075 + 0.007 + 0.014 = 0.096 -> inner face = 0.089 (> 0.088!)
    expect(dwMesh.position.z).toBeCloseTo(0.082, 4)
    expect(tileMesh.position.z).toBeCloseTo(0.096, 4)

    // Shared interior partition at z=4 between Hallway (z=4..8, +nz = leftRoom, NO blueprint spec)
    // and Primary Bath (z=0..4, -nz = rightRoom, HAS blueprint spec) + Dining (z=4..8, +nz = leftRoom, HAS wall paneling)
    const scene: Record<string, SceneNodeLike> = {
      lvl1: { id: 'lvl1', type: 'level', name: 'L1', parentId: null, elevation: 0, height: 2.74 },
      w_shared: { id: 'w_shared', type: 'wall', parentId: 'lvl1', start: [0, 4], end: [4, 4], height: 2.74, thickness: 0.15 },
      // Enclosing perimeter walls so w_shared is strictly an interior partition (exteriorNormalSign === 0)
      w_n: { id: 'w_n', type: 'wall', parentId: 'lvl1', start: [0, 0], end: [4, 0], height: 2.74 },
      w_e: { id: 'w_e', type: 'wall', parentId: 'lvl1', start: [4, 0], end: [4, 8], height: 2.74 },
      w_s: { id: 'w_s', type: 'wall', parentId: 'lvl1', start: [4, 8], end: [0, 8], height: 2.74 },
      w_w: { id: 'w_w', type: 'wall', parentId: 'lvl1', start: [0, 8], end: [0, 0], height: 2.74 },
      z_hall: {
        id: 'z_hall',
        type: 'zone',
        parentId: 'lvl1',
        name: 'Hallway',
        polygon: [
          [0, 4],
          [4, 4],
          [4, 8],
          [0, 8],
        ],
      },
      z_bath: {
        id: 'z_bath',
        type: 'zone',
        parentId: 'lvl1',
        name: 'Guest Suite',
        polygon: [
          [0, 0],
          [4, 0],
          [4, 4],
          [0, 4],
        ],
        metadata: {
          surfacePlan: {
            wallColorHex: '#dbeafe',
            wallPaintFinish: 'satin',
            wallPaintLabel: 'SW Sea Salt',
            wallJobDomain: 'wall-paneling',
            wallPanelingKind: 'shiplap-pine',
            sourceRef: 'A9.02',
          },
        },
      },
    }
    const anat = extractBuildingSurfaceAnatomy(scene)
    const sharedW = anat.walls.find((w) => w.id === 'w_shared')!
    expect(sharedW.exteriorNormalSign).toBe(0)
    expect(sharedW.leftRoomId).toBeDefined()
    expect(sharedW.rightRoomId).toBeDefined()

    const plan = planSurfacesAutoPopulate(scene)
    const sharedDw = plan.create.find(
      (c) => c.node.type === 'surfaces:wall-finish' && c.node.hostWallId === 'w_shared' && c.node.jobDomain === 'drywall',
    )!.node
    // Empty Hallway plan `{}` must NOT mask Guest Suite's `#dbeafe` / `satin` blueprint spec!
    expect(sharedDw.colorHex).toBe('#dbeafe')
    expect(sharedDw.paintFinish).toBe('satin')

    const sharedPanel = plan.create.find(
      (c) => c.node.type === 'surfaces:wall-finish' && c.node.hostWallId === 'w_shared' && c.node.jobDomain === 'wall-paneling',
    )!.node
    const guestIsLeft = sharedW.leftRoomId === 'z_bath'
    expect(sharedPanel.exteriorNormalSign).toBe(guestIsLeft ? -1 : 1)
  })

  test('SRF-B6: roof adopted from wall-less lvlRoof onto walled lvl1 is neither dropped on level-scoped runs nor floated a story high', () => {
    const scene: Record<string, SceneNodeLike> = {
      bldg1: { id: 'bldg1', type: 'building', parentId: null },
      lvl1: { id: 'lvl1', type: 'level', name: 'Main Floor', parentId: 'bldg1', level: 0, elevation: 0, height: 3.0 },
      lvlRoof: { id: 'lvlRoof', type: 'level', name: 'Roof Level', parentId: 'bldg1', level: 1, elevation: 3.0, height: 2.4 },
      w1: { id: 'w1', type: 'wall', parentId: 'lvl1', start: [0, 0], end: [8, 0], height: 3.0 },
      w2: { id: 'w2', type: 'wall', parentId: 'lvl1', start: [8, 0], end: [8, 6], height: 3.0 },
      w3: { id: 'w3', type: 'wall', parentId: 'lvl1', start: [8, 6], end: [0, 6], height: 3.0 },
      w4: { id: 'w4', type: 'wall', parentId: 'lvl1', start: [0, 6], end: [0, 0], height: 3.0 },
      roof_1: { id: 'roof_1', type: 'roof', parentId: 'lvlRoof', position: [4, 0, 3], rotation: 0 },
      rseg_1: {
        id: 'rseg_1',
        type: 'roof-segment',
        parentId: 'roof_1',
        width: 8,
        depth: 6,
        pitch: 26.57,
        roofType: 'gable',
        position: [0, 0, 0],
      },
    }

    // 1. Whole-building autopopulate: roof-finish belongs to lvl1 (at local eaveY = 3.0), never duplicated on lvlRoof
    const fullPlan = planSurfacesAutoPopulate(scene)
    const roofFinishes = fullPlan.create.filter((c) => c.node.type === 'surfaces:roof-finish')
    expect(roofFinishes.length).toBe(1)
    expect(roofFinishes[0]!.parentId).toBe('lvl1')
    expect((roofFinishes[0]!.node.position as number[])[1]).toBeCloseTo(3.0, 2)

    // 2. Level-scoped autopopulate on lvl1: roof-finish is retained (not dropped!)
    const scopedPlan = planSurfacesAutoPopulate(scene, { levelId: 'lvl1' })
    expect(scopedPlan.counts.roofFinishes).toBe(1)
    expect(scopedPlan.create.some((c) => c.node.type === 'surfaces:roof-finish' && c.parentId === 'lvl1')).toBe(true)
  })

  test('SRF-B7: NaN and Infinity polygon coordinates sanitize cleanly across site-grade metrics, 3D CAD, and schedule', () => {
    const poisonedPoly: Array<[number, number]> = [
      [0, 0],
      [Number.NaN, 0],
      [10, Number.POSITIVE_INFINITY],
      [0, 10],
    ]
    const metrics = computeSiteGradeMetrics({ polygon: poisonedPoly, slopePct: 5 })
    expect(Number.isFinite(metrics.planAreaSqft)).toBe(true)
    expect(Number.isFinite(metrics.slopedAreaSqft)).toBe(true)
    expect(Number.isFinite(metrics.earthVolumeCuYd)).toBe(true)
    expect(Number.isFinite(metrics.estimatedCostUsd)).toBe(true)

    const cad = buildSiteGradeCad({ polygon: poisonedPoly, slopePct: 5, includeSkirt: true, showContours: true })
    cad.traverse((obj) => {
      const m = obj as Mesh
      if (!m.geometry) return
      const pos = m.geometry.getAttribute('position')
      if (!pos) return
      for (let i = 0; i < pos.count; i++) {
        expect(Number.isFinite(pos.getX(i))).toBe(true)
        expect(Number.isFinite(pos.getY(i))).toBe(true)
        expect(Number.isFinite(pos.getZ(i))).toBe(true)
      }
    })

    const sched = buildSurfacesSchedule({
      lvl1: { id: 'lvl1', type: 'level', parentId: null },
      fl_bad: {
        id: 'fl_bad',
        type: 'surfaces:floor-finish',
        parentId: 'lvl1',
        visible: true,
        polygon: poisonedPoly,
        jobDomain: 'flooring',
      },
      sg_bad: {
        id: 'sg_bad',
        type: 'surfaces:site-grade',
        parentId: 'lvl1',
        visible: true,
        polygon: poisonedPoly,
        slopePct: 5,
      },
    })
    expect(Number.isFinite(sched.summary.totalFloorSqft)).toBe(true)
    expect(Number.isFinite(sched.summary.totalSiteGradeSqft)).toBe(true)
    for (const ej of sched.evaluatedJobs) {
      expect(Number.isFinite(ej.job.totalUsd)).toBe(true)
    }
  })

  test('SRF-B8: wall-finish tool backer/pattern, counter-slab application defaults & full-backsplash guard, and site-grade levelId refusal', () => {
    const scene: Record<string, any> = {
      site_1: { id: 'site_1', type: 'site' },
      lvl_1: { id: 'lvl_1', type: 'level', parentId: 'site_1' },
      w_only: { id: 'w_only', type: 'wall', parentId: 'lvl_1', start: [0, 0], end: [4, 0], height: 2.74 },
    }

    const wallTool = surfacesAgentTools.tools.find((t) => t.name === 'surfaces_apply_wall_finish')!
    const parsedWall = z.object(wallTool.input).parse({
      side: 'interior',
      jobDomain: 'tiling',
      tileMaterial: 'marble-tile',
      tileAreaKind: 'accent-wall',
      tilePattern: 'herringbone',
      includeBackerBoard: true,
    })
    const wallRes = surfacesAgentOperations.surfaces_apply_wall_finish(scene as never, parsedWall, { activeLevelId: 'lvl_1' })
    const wallNode = wallRes.changes.create![0]!.node as any
    expect(wallNode.tilePattern).toBe('herringbone')
    expect(wallNode.includeBackerBoard).toBe(true)

    const slabTool = surfacesAgentTools.tools.find((t) => t.name === 'surfaces_place_counter_slab')!
    const parsedIsland = z.object(slabTool.input).parse({ application: 'island', slabKind: 'quartz-engineered' })
    expect(parsedIsland.cutoutCount).toBeUndefined()
    expect(parsedIsland.includeBacksplash).toBeUndefined()
    const islandOp = surfacesAgentOperations.surfaces_place_counter_slab(scene as never, parsedIsland, { activeLevelId: 'lvl_1' })
    const islandNode = islandOp.changes.create![0]!.node as any
    expect(islandNode.cutoutCount).toBe(0)
    expect(islandNode.includeBacksplash).toBe(false)

    const fullBsOp = surfacesAgentOperations.surfaces_place_counter_slab(
      scene as never,
      { application: 'full-backsplash', includeBacksplash: true },
      { activeLevelId: 'lvl_1' },
    )
    const fullBsNode = fullBsOp.changes.create![0]!.node as any
    const bsSched = buildSurfacesSchedule({
      lvl_1: scene.lvl_1,
      [fullBsNode.id]: fullBsNode,
    })
    expect(bsSched.evaluatedJobs.some((j) => j.nodeName.includes('Backsplash Tile'))).toBe(false)

    // Invalid or non-level/non-site levelId on surfaces_place_site_grade refuses
    expect(() =>
      surfacesAgentOperations.surfaces_place_site_grade(
        scene as never,
        { levelId: 'non_existent', polygon: [[0, 0], [5, 0], [5, 5]] },
        { activeLevelId: 'lvl_1' },
      ),
    ).toThrow()
    expect(() =>
      surfacesAgentOperations.surfaces_place_site_grade(
        scene as never,
        { levelId: 'w_only', polygon: [[0, 0], [5, 0], [5, 5]] },
        { activeLevelId: 'lvl_1' },
      ),
    ).toThrow()
  })

  test('SRF-B9: SRF-IRC-R703-SLOPED-GRADE-CLEARANCE exemptions, 4" masonry/stucco threshold, and no duplicate Section 2 warning', () => {
    const gp = [
      { u: 0, bottomYM: 0 },
      { u: 6, bottomYM: 1.2 },
    ]
    const audit = auditSceneSurfaces({
      lvl1: { id: 'lvl1', type: 'level', parentId: null },
      w_paint: {
        id: 'w_paint',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        side: 'exterior',
        jobDomain: 'paint',
        gradeClearanceIn: 0,
        gradeProfile: gp,
      },
      w_conc: {
        id: 'w_conc',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        side: 'exterior',
        jobDomain: 'siding',
        sidingKind: 'architectural-concrete',
        includeSheathing: false,
        wrbKind: 'none',
        gradeClearanceIn: 0,
        gradeProfile: gp,
      },
      w_stucco_4in: {
        id: 'w_stucco_4in',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        side: 'exterior',
        jobDomain: 'siding',
        sidingKind: 'stucco-3coat',
        gradeClearanceIn: 4,
        gradeProfile: gp,
      },
      w_lap_low: {
        id: 'w_lap_low',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        side: 'exterior',
        jobDomain: 'siding',
        sidingKind: 'fiber-cement-lap',
        gradeClearanceIn: 2,
        gradeProfile: gp,
      },
    })

    expect(audit.findings.some((f) => f.nodeIds.includes('w_paint'))).toBe(false)
    expect(audit.findings.some((f) => f.nodeIds.includes('w_conc'))).toBe(false)
    expect(audit.findings.some((f) => f.nodeIds.includes('w_stucco_4in'))).toBe(false)
    // w_lap_low flagged once by Section 2 (`SRF-IRC-R703-1-SIDING-CLEARANCE`), never duplicated by Section 7
    const lapFindings = audit.findings.filter((f) => f.nodeIds.includes('w_lap_low'))
    expect(lapFindings.length).toBe(1)
    expect(lapFindings[0]!.ruleId).toBe('SRF-IRC-R703-1-SIDING-CLEARANCE')
  })

  test('SRF-O1..O7: multi-building attic sum, concave L-lot triangulation, IRC R702.7 warm/cold vapor checks, metadata color + slab cutout CAD & non-array override safety', () => {
    // SRF-O1: Two independent 1-story buildings sum attic insulation instead of capping to maxSingleLevel
    const twoBldgScene: Record<string, SceneNodeLike> = {
      bldg_main: {
        id: 'bldg_main',
        type: 'building',
        parentId: null,
        metadata: { surfacePlan: { climateZone: '5A', drywallFinishLevel: 5, paintTier: 'premium-pro', counterMaterial: 'quartzite-natural' } },
      },
      lvl_main: { id: 'lvl_main', type: 'level', parentId: 'bldg_main', level: 0, elevation: 0, height: 2.74 },
      z_main: { id: 'z_main', type: 'zone', parentId: 'lvl_main', name: 'Kitchen', polygon: [[0, 0], [10, 0], [10, 10], [0, 10]] },
      bldg_adu: {
        id: 'bldg_adu',
        type: 'building',
        parentId: null,
        metadata: { surfacePlan: { climateZone: '2A', drywallFinishLevel: 3, paintTier: 'builder', counterMaterial: 'butcher-block' } },
      },
      lvl_adu: { id: 'lvl_adu', type: 'level', parentId: 'bldg_adu', level: 0, elevation: 0, height: 2.74 },
      z_adu: { id: 'z_adu', type: 'zone', parentId: 'lvl_adu', name: 'Kitchenette', polygon: [[20, 0], [26, 0], [26, 6], [20, 6]] },
    }
    const multiPlan = planSurfacesAutoPopulate(twoBldgScene)
    const populatedMulti = materialize(twoBldgScene, multiPlan)
    const mainSlab = Object.values(populatedMulti).find((n) => n.type === 'surfaces:counter-slab' && n.parentId === 'lvl_main')!
    const aduSlab = Object.values(populatedMulti).find((n) => n.type === 'surfaces:counter-slab' && n.parentId === 'lvl_adu')!
    expect(mainSlab.slabKind).toBe('quartzite-natural')
    expect(aduSlab.slabKind).toBe('butcher-block')

    const multiSched = buildSurfacesSchedule(populatedMulti)
    // 100 m2 (~1076.39 sf) + 36 m2 (~387.50 sf) = ~1463.89 sf total attic across both independent buildings
    expect(multiSched.insulationSummary.atticAreaSqft).toBeGreaterThan(1400)

    // SRF-O2: Concave L-shaped lot polygon triangulates cleanly without overhanging cutout quadrant (x > 5, z > 5)
    const lLot: Array<[number, number]> = [
      [0, 0],
      [10, 0],
      [10, 5],
      [5, 5],
      [5, 10],
      [0, 10],
    ]
    const lCad = buildSiteGradeCad({ polygon: lLot, slopePct: 6, gridResolutionM: 1.0, includeSkirt: false })
    const topMesh = lCad.children.find((c) => c.name === 'site-grade-terrain-top') as Mesh
    const pos = topMesh.geometry.getAttribute('position')
    expect(pos.count).toBeGreaterThan(20)
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i)
      const vz = pos.getZ(i)
      expect(vx > 5.02 && vz > 5.02).toBe(false)
    }

    // SRF-O3: IRC R702.7 warm-zone poly-6mil error & cold-zone missing vapor retarder warning + default R-value check
    const vaporAudit = auditSceneSurfaces({
      lvl1: { id: 'lvl1', type: 'level', parentId: null },
      asm_warm: {
        id: 'asm_warm',
        type: 'surfaces:assembly',
        parentId: 'lvl1',
        visible: true,
        climateZone: '2A',
        vaporBarrier: 'poly-6mil',
      },
      asm_cold: {
        id: 'asm_cold',
        type: 'surfaces:assembly',
        parentId: 'lvl1',
        visible: true,
        climateZone: '6A',
        vaporBarrier: 'none',
        // omits atticInsulationKind -> defaults to R-49 (< Zone 6A R-60!)
      },
    })
    expect(vaporAudit.findings.some((f) => f.ruleId === 'SRF-IRC-R702-7-WARM-POLY' && f.nodeIds.includes('asm_warm'))).toBe(true)
    expect(vaporAudit.findings.some((f) => f.ruleId === 'SRF-IRC-R702-7-VAPOR-RETARDER' && f.nodeIds.includes('asm_cold'))).toBe(true)
    expect(vaporAudit.findings.some((f) => f.ruleId === 'SRF-IECC-ATTIC-R' && f.nodeIds.includes('asm_cold'))).toBe(true)

    // SRF-O4: metadata colorHex threads into floor/roof/counter geometry & geometryKey, and buildCounterSlabCad punches cutout holes
    const flA = SurfacesFloorFinishNode.parse({ metadata: { floorColorHex: '#c8a97e' } })
    const flB = SurfacesFloorFinishNode.parse({ metadata: { floorColorHex: '#475569' } })
    expect(surfacesFloorFinishRenderDefinition.geometryKey!(flA)).not.toBe(surfacesFloorFinishRenderDefinition.geometryKey!(flB))
    const flMesh = buildSurfacesFloorFinishGeometry(flA, {} as never).children[0] as Mesh
    expect(`#${(flMesh.material as MeshStandardMaterial).color.getHexString()}`).toBe('#c8a97e')

    const rfA = SurfacesRoofFinishNode.parse({ metadata: { colorHex: '#2f3e46' } })
    const rfB = SurfacesRoofFinishNode.parse({})
    expect(surfacesRoofFinishRenderDefinition.geometryKey!(rfA)).not.toBe(surfacesRoofFinishRenderDefinition.geometryKey!(rfB))
    const rfGroup = buildSurfacesRoofFinishGeometry(rfA, {} as never).children[0]!
    expect(`#${((rfGroup.children[0] as Mesh).material as MeshStandardMaterial).color.getHexString()}`).toBe('#2f3e46')

    const slPunched = SurfacesCounterSlabNode.parse({ lengthM: 2.4, depthM: 0.65, cutoutCount: 2, metadata: { colorHex: '#e2e8f0' } })
    const slSolid = SurfacesCounterSlabNode.parse({ lengthM: 2.4, depthM: 0.65, cutoutCount: 0 })
    expect(surfacesCounterSlabRenderDefinition.geometryKey!(slPunched)).not.toBe(
      surfacesCounterSlabRenderDefinition.geometryKey!(slSolid),
    )
    const slCad = buildSurfacesCounterSlabGeometry(slPunched, {} as never).children[0]!
    expect((slCad.children[0] as Mesh).geometry instanceof ExtrudeGeometry).toBe(true)
    const slSmall = buildCounterSlabCad({ lengthM: 0.6, depthM: 0.4, thicknessCm: 3, slabKind: 'granite-polished', edgeProfile: 'eased', cutoutCount: 1 })
    expect((slSmall.children[0] as Mesh).geometry instanceof ExtrudeGeometry).toBe(false)

    // SRF-O5..O7: non-array rulePatches/extraRules safety, parametrics keys, Zod tool polish & UI store siteGradeHidden
    expect(() =>
      evaluateSurfaceJob({
        recipe: BUILTIN_SURFACE_RECIPES['drywall:standard-interior']!,
        metrics: { netAreaSqft: 200 },
        override: { rulePatches: { bad: true } as never, extraRules: 'invalid' as never },
      }),
    ).not.toThrow()
    expect(() =>
      calcDrywallJob({
        netAreaSqft: 200,
        override: { rulePatches: { bad: true } as never, extraRules: null as never },
      }),
    ).not.toThrow()

    const wallParamKeys = surfacesWallFinishParametrics.groups.flatMap((g) => g.fields.map((f) => String(f.key)))
    expect(wallParamKeys).toEqual(expect.arrayContaining(['isRetainingWall', 'tilePattern', 'includeBackerBoard']))

    const autoTool = surfacesAgentTools.tools.find((t) => t.name === 'surfaces_autopopulate')!
    expect(z.object(autoTool.input).parse({ stoneVeneerKind: 'natural-thin-stone-veneer' }).stoneVeneerKind).toBe(
      'natural-thin-stone-veneer',
    )
    const defTool = surfacesAgentTools.tools.find((t) => t.name === 'surfaces_define_recipe')!
    expect(() =>
      z.object(defTool.input).parse({
        recipeId: '   ',
        domain: 'paint',
        label: 'Valid',
        rules: [{ id: 'r1', skuId: 'pt-limewash', role: 'primary', driver: 'net-area-sqft' }],
      }),
    ).toThrow()

    useSurfacesUi.getState().resetHiddenDomains()
    expect(useSurfacesUi.getState().siteGradeHidden).toBe(false)
    useSurfacesUi.getState().toggleSiteGradeVisibility()
    expect(useSurfacesUi.getState().siteGradeHidden).toBe(true)
    useSurfacesUi.getState().resetHiddenDomains()
  })

  test('Phase 4 Convergence (D1..D5): explicit dry-wall backer board, adopted roof lvlRoof dedup & elevation, non-peeled assembly, stepped gradeProfile breakpoints, sloped grade encroachment & site-grade inspector card', () => {
    // D1: Explicit `includeBackerBoard: true` enables cement-board & backer-screws on accent-wall / backsplash / hearth when `substrateWood` is omitted
    for (const areaKind of ['accent-wall', 'backsplash', 'hearth'] as const) {
      const explicitBackerJob = calcTilingJob({
        netAreaSqft: 48,
        tileMaterial: 'porcelain',
        tileSize: '12x24',
        areaKind,
        includeBackerBoard: true,
      })
      expect(explicitBackerJob.lines.some((l) => l.ruleId === 'cement-board')).toBe(true)
      expect(explicitBackerJob.lines.some((l) => l.ruleId === 'backer-screws')).toBe(true)

      const omittedBackerJob = calcTilingJob({
        netAreaSqft: 48,
        tileMaterial: 'porcelain',
        tileSize: '12x24',
        areaKind,
      })
      expect(omittedBackerJob.lines.some((l) => l.ruleId === 'cement-board')).toBe(false)
    }
    const concreteSlabFloor = calcTilingJob({
      netAreaSqft: 100,
      areaKind: 'floor',
      substrateWood: false,
      includeBackerBoard: true,
    })
    expect(concreteSlabFloor.lines.some((l) => l.ruleId === 'cement-board')).toBe(false)

    // D2: `extractBuildingSurfaceAnatomy(scene, 'lvlRoof')` suppresses duplicate un-adopted roof planes,
    // and `surfaces_apply_roof_finish` with `levelId: 'lvlRoof'` + `hostRoofId` parents to `lvl1` without double-offsetting eaveY
    const roofScene: Record<string, SceneNodeLike> = {
      bldg1: { id: 'bldg1', type: 'building', parentId: null },
      lvl1: { id: 'lvl1', type: 'level', name: 'Main Floor', parentId: 'bldg1', level: 0, elevation: 0, height: 3.0 },
      lvlRoof: { id: 'lvlRoof', type: 'level', name: 'Roof Level', parentId: 'bldg1', level: 1, elevation: 3.0, height: 2.4 },
      w1: { id: 'w1', type: 'wall', parentId: 'lvl1', start: [0, 0], end: [8, 0], height: 3.0 },
      w2: { id: 'w2', type: 'wall', parentId: 'lvl1', start: [8, 0], end: [8, 6], height: 3.0 },
      w3: { id: 'w3', type: 'wall', parentId: 'lvl1', start: [8, 6], end: [0, 6], height: 3.0 },
      w4: { id: 'w4', type: 'wall', parentId: 'lvl1', start: [0, 6], end: [0, 0], height: 3.0 },
      roof_1: { id: 'roof_1', type: 'roof', parentId: 'lvlRoof', position: [4, 0, 3], rotation: 0 },
      rseg_1: {
        id: 'rseg_1',
        type: 'roof-segment',
        parentId: 'roof_1',
        width: 8,
        depth: 6,
        pitch: 26.57,
        roofType: 'gable',
        position: [0, 0, 0],
      },
    }
    const roofLvlAnat = extractBuildingSurfaceAnatomy(roofScene, 'lvlRoof')
    expect(roofLvlAnat.roofPlanes.length).toBe(0)
    const roofLvlPlan = planSurfacesAutoPopulate(roofScene, { levelId: 'lvlRoof' })
    expect(roofLvlPlan.counts.roofFinishes).toBe(0)

    const rfOp = surfacesAgentOperations.surfaces_apply_roof_finish(
      roofScene as never,
      { levelId: 'lvlRoof', hostRoofId: 'roof_1', roofingKind: 'standing-seam-metal' },
      { activeLevelId: 'lvlRoof' },
    )
    expect(rfOp.result.levelId).toBe('lvl1')
    expect(rfOp.changes.create![0]!.parentId).toBe('lvl1')
    expect(((rfOp.changes.create![0]!.node as unknown as SceneNodeLike).position as number[])[1]).toBeCloseTo(3.0, 2)

    // D3: `surfaces:assembly` is never hidden by the Insulation peel pill and `climateZone`/`customRecipes` still resolve even if `visible: false`
    const panelSrc = readFileSync(new URL('../ui/surfaces-panel.tsx', import.meta.url), 'utf8')
    expect(panelSrc.includes("n.type === 'surfaces:assembly' && n.visible !== false")).toBe(false)
    expect(panelSrc.includes("n.type === 'surfaces:assembly' || n.jobDomain === 'insulation'")).toBe(false)
    const schedViewSrc = readFileSync(new URL('../ui/schedule-view.tsx', import.meta.url), 'utf8')
    expect(schedViewSrc.includes("n.type === 'surfaces:assembly' && n.visible !== false")).toBe(false)

    const hiddenAsmScene: Record<string, SceneNodeLike> = {
      lvl1: { id: 'lvl1', type: 'level', parentId: null },
      asm_hidden: {
        id: 'asm_hidden',
        type: 'surfaces:assembly',
        parentId: 'lvl1',
        visible: false,
        climateZone: '6A',
        vaporBarrier: 'none',
        customRecipes: {
          'custom:hidden-asm-slab': {
            id: 'custom:hidden-asm-slab',
            domain: 'stone-slab',
            substrate: 'countertop',
            label: 'Hidden Assembly Custom Slab',
            description: 'Persisted on hidden assembly',
            defaultWastePct: 10,
            layers: [],
            rules: [{ id: 'slab', skuId: 'sl-soapstone', role: 'primary', driver: 'net-area-sqft', applyWaste: true }],
          },
        },
      },
      sl_1: {
        id: 'sl_1',
        type: 'surfaces:counter-slab',
        parentId: 'lvl1',
        visible: true,
        lengthM: 2.4,
        depthM: 0.65,
        customRecipeId: 'custom:hidden-asm-slab',
      },
    }
    const hiddenAsmSched = buildSurfacesSchedule(hiddenAsmScene)
    expect(hiddenAsmSched.climateZone).toBe('6A')
    expect(hiddenAsmSched.evaluatedJobs.find((j) => j.nodeId === 'sl_1')!.job.recipeId).toBe('custom:hidden-asm-slab')
    const hiddenAsmAudit = auditSceneSurfaces(hiddenAsmScene)
    expect(hiddenAsmAudit.climateZone).toBe('6A')
    expect(hiddenAsmAudit.findings.some((f) => f.nodeIds.includes('asm_hidden'))).toBe(true)

    // D4: Stepped/humped interior `gradeProfile` station inside opening `[u0, u1]` clips hole & schedule opening height cleanly
    const steppedProfile = [
      { u: 0, bottomYM: 0.2 },
      { u: 3, bottomYM: 0.2 },
      { u: 4.5, bottomYM: 1.6 },
      { u: 6, bottomYM: 0.2 },
      { u: 10, bottomYM: 0.2 },
    ]
    // Opening spans u = 3.2..5.8 (endpoints at 3.2 and 5.8 have low grade < 0.5m, midpoint at 4.5 peaks at 1.6m;
    // also add an asymmetric peak at u = 4.9 to prove interior stations beyond midpoint are folded!)
    const asymProfile = [
      { u: 0, bottomYM: 0.1 },
      { u: 3.2, bottomYM: 0.1 },
      { u: 5.4, bottomYM: 1.7 },
      { u: 5.8, bottomYM: 0.1 },
      { u: 10, bottomYM: 0.1 },
    ]
    const asymCad = buildWallSurfaceCad({
      start: [0, 0],
      end: [10, 0],
      heightM: 3.0,
      side: 'exterior',
      jobDomain: 'siding',
      sidingKind: 'fiber-cement-lap',
      gradeProfile: asymProfile,
      openings: [{ startU: 3.2, endU: 5.8, sillYM: 0.2, headYM: 2.4 }],
    })
    const asymMesh = asymCad.children[0]!.children[0] as Mesh
    const asymExtrude = asymMesh.geometry as ExtrudeGeometry
    // ExtrudeGeometry stores the original Shape in parameters.shapes; verify hole bottom >= 1.72m!
    const shapes = Array.isArray(asymExtrude.parameters.shapes)
      ? asymExtrude.parameters.shapes
      : [asymExtrude.parameters.shapes]
    expect(shapes[0]!.holes.length).toBe(1)
    const holePts = shapes[0]!.holes[0]!.getPoints()
    for (const hp of holePts) {
      expect(hp.y).toBeGreaterThanOrEqual(1.719)
    }

    const asymSched = buildSurfacesSchedule({
      lvl1: { id: 'lvl1', type: 'level', parentId: null },
      w_asym: {
        id: 'w_asym',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        start: [0, 0],
        end: [10, 0],
        heightM: 3.0,
        side: 'exterior',
        jobDomain: 'siding',
        sidingKind: 'fiber-cement-lap',
        gradeProfile: asymProfile,
        openings: [{ startU: 3.2, endU: 5.8, sillYM: 0.2, headYM: 2.4 }],
      },
    })
    const unclippedOpeningSched = buildSurfacesSchedule({
      lvl1: { id: 'lvl1', type: 'level', parentId: null },
      w_flat_gp: {
        id: 'w_flat_gp',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        start: [0, 0],
        end: [10, 0],
        heightM: 3.0,
        side: 'exterior',
        jobDomain: 'siding',
        sidingKind: 'fiber-cement-lap',
        gradeProfile: steppedProfile.map((p) => ({ u: p.u, bottomYM: 0.1 })),
        openings: [{ startU: 3.2, endU: 5.8, sillYM: 0.2, headYM: 2.4 }],
      },
    })
    // Asymmetric peak at u = 5.4 (1.7m) clips opening deduction to 2.6 * (2.4 - 1.7) = 1.82 m2 instead of ~5.72 m2
    const asymSidingSqft = asymSched.evaluatedJobs.find((j) => j.nodeId === 'w_asym')!.job.netAreaSqft
    const flatGpSqft = unclippedOpeningSched.evaluatedJobs.find((j) => j.nodeId === 'w_flat_gp')!.job.netAreaSqft
    expect(asymSidingSqft).toBeGreaterThan(flatGpSqft)

    // D5a: `SRF-IRC-R703-SLOPED-GRADE-CLEARANCE` catches sloped-grade encroachment even when static `gradeClearanceIn` is 6"
    const encroachAudit = auditSceneSurfaces({
      lvl1: { id: 'lvl1', type: 'level', parentId: null, elevation: 0 },
      sg_hill: {
        id: 'sg_hill',
        type: 'surfaces:site-grade',
        parentId: 'lvl1',
        visible: true,
        polygon: [
          [-1, -2],
          [10, -2],
          [10, 4],
          [-1, 4],
        ],
        surfaceKind: 'native-hillside',
        slopeAxis: 'x',
        slopeProfile: [
          { axisCoord: 0, elevationY: 0.0 },
          { axisCoord: 8, elevationY: 0.52 },
        ],
      },
      w_encroached: {
        id: 'w_encroached',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        start: [0, 0],
        end: [8, 0],
        heightM: 2.8,
        side: 'exterior',
        jobDomain: 'siding',
        sidingKind: 'fiber-cement-lap',
        gradeClearanceIn: 6,
        gradeProfile: [
          { u: 0, bottomYM: 0.2 },
          { u: 8, bottomYM: 0.55 },
        ],
      },
      w_sill_encroach: {
        id: 'w_sill_encroach',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        start: [0, 10],
        end: [8, 10],
        heightM: 2.8,
        side: 'exterior',
        jobDomain: 'siding',
        sidingKind: 'fiber-cement-lap',
        gradeClearanceIn: 6,
        gradeProfile: [
          { u: 0, bottomYM: 0.2 },
          { u: 8, bottomYM: 1.1 },
        ],
        openings: [{ startU: 5, endU: 6.5, sillYM: 0.85, headYM: 2.1 }],
      },
    })
    expect(
      encroachAudit.findings.some(
        (f) => f.ruleId === 'SRF-IRC-R703-SLOPED-GRADE-CLEARANCE' && f.nodeIds.includes('w_encroached'),
      ),
    ).toBe(true)
    expect(
      encroachAudit.findings.some(
        (f) => f.ruleId === 'SRF-IRC-R703-SLOPED-GRADE-CLEARANCE' && f.nodeIds.includes('w_sill_encroach'),
      ),
    ).toBe(true)

    // D5b: `SurfacesInspectorCard` renders live `siteGradeSchedule` metrics for `surfaces:site-grade` nodes
    const sgInspectNode = SurfacesSiteGradeNode.parse({
      id: 'srfgrd_inspect',
      name: 'Hillside Grade Pad',
      parentId: 'level_1',
      slopePct: 6,
    })
    const prevSceneNodes = useScene.getState().nodes
    try {
      useScene.setState({
        nodes: {
          level_1: { id: 'level_1', type: 'level', object: 'node', parentId: null, visible: true, metadata: {} },
          [sgInspectNode.id]: sgInspectNode,
        } as never,
      })
      const html = renderToStaticMarkup(createElement(SurfacesInspectorCard, { node: sgInspectNode as never }))
      expect(html).toContain('Hillside Grade Pad')
      expect(html).toContain('Sloped Area')
      expect(html).toContain('Earthwork Volume')
      expect(html).toContain('cu yd')
      expect(html).toContain('Slope (Effective / Max)')
      expect(html).toContain('Estimated Cost')
    } finally {
      useScene.setState({ nodes: prevSceneNodes })
    }

    // D5c: `.gitignore` ignores `.agent/`, `GEMINI_INFLIGHT.md`, `*task.md`, `*.db*`
    const gitignore = readFileSync(new URL('../../.gitignore', import.meta.url), 'utf8')
    expect(gitignore).toContain('.agent/')
    expect(gitignore).toContain('GEMINI_INFLIGHT.md')
    expect(gitignore).toContain('*task.md')
    expect(gitignore).toContain('*.db*')
  })
})
