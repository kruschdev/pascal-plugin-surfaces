import { describe, expect, test } from 'bun:test'
import { Mesh, MeshStandardMaterial } from 'three'
import { z } from 'zod'
import { surfacesAgentOperations } from '../agent-operations'
import { surfacesAgentTools } from '../agent-tools'
import { createSurfacesMaterialPool } from '../cad/materials'
import {
  buildAssemblyCutawayCad,
  buildCounterSlabCad,
  buildFloorSurfaceCad,
  buildWallSurfaceCad,
} from '../cad/surfaces-geometry'
import {
  SurfacesAssemblyNode,
  buildSurfacesAssemblyGeometry,
  surfacesAssemblyRenderDefinition,
} from '../nodes/assembly'
import {
  SurfacesCounterSlabNode,
  buildSurfacesCounterSlabFloorplan,
  surfacesCounterSlabRenderDefinition,
} from '../nodes/counter-slab'
import { surfacesWallFinishParametrics } from '../nodes/parametrics'
import {
  SurfacesRoofFinishNode,
  buildSurfacesRoofFinishFloorplan,
  surfacesRoofFinishRenderDefinition,
} from '../nodes/roof-finish'
import { SurfacesWallFinishNode, buildSurfacesWallFinishGeometry, surfacesWallFinishRenderDefinition } from '../nodes/wall-finish'
import { auditSceneSurfaces } from '../surfaces/audit'
import { planSurfacesAutoPopulate } from '../surfaces/autopopulate'
import {
  calcCeilingJob,
  calcDrywallJob,
  calcFlooringJob,
  calcInsulationJob,
  calcRoofingJob,
  calcSheathingJob,
  calcSidingJob,
  calcStoneSlabJob,
  calcStoneVeneerJob,
  calcTilingJob,
} from '../surfaces/calculators'
import { extractBuildingSurfaceAnatomy } from '../surfaces/geometry'
import { buildSurfacesBom, formatSurfacesBomCsv } from '../surfaces/pricing'
import { buildSurfacesSchedule } from '../surfaces/schedule'
import type { SceneNodeLike } from '../surfaces/tables'

describe('Round 5 /audit-fix Regression Suite (BUG-S1..S10, OPT-S1..S7, CON-S1..S2)', () => {
  test('BUG-S1 & BUG-S2: procedural DataTextures encode sRGB without double-gamma darkening and auto-dispose on material.dispose()', () => {
    const prevDoc = (globalThis as Record<string, unknown>).document
    ;(globalThis as Record<string, unknown>).document = {}
    try {
      const pool = createSurfacesMaterialPool()
      const mat = pool.sidingFor('fiber-cement-lap') // #6c7c8c -> sRGB (108, 124, 140)
      expect(mat.map).toBeTruthy()
      expect(mat.bumpMap).toBeTruthy()

      // Sample average RGB across texture bytes; linear-gamma bug produced ~38, 51, 67
      const data = (mat.map!.image as { data: Uint8Array }).data
      let sumR = 0
      let sumG = 0
      let sumB = 0
      const pxCount = data.length / 4
      for (let i = 0; i < data.length; i += 4) {
        sumR += data[i]!
        sumG += data[i + 1]!
        sumB += data[i + 2]!
      }
      const avgR = sumR / pxCount
      const avgG = sumG / pxCount
      const avgB = sumB / pxCount
      expect(avgR).toBeGreaterThan(85)
      expect(avgG).toBeGreaterThan(95)
      expect(avgB).toBeGreaterThan(105)

      // Calling material.dispose() (like Pascal's disposeObject3DResources) must dispose both DataTextures
      let mapDisposed = false
      let bumpDisposed = false
      mat.map!.addEventListener('dispose', () => {
        mapDisposed = true
      })
      mat.bumpMap!.addEventListener('dispose', () => {
        bumpDisposed = true
      })
      mat.dispose()
      expect(mapDisposed).toBe(true)
      expect(bumpDisposed).toBe(true)
    } finally {
      if (prevDoc === undefined) delete (globalThis as Record<string, unknown>).document
      else (globalThis as Record<string, unknown>).document = prevDoc
    }
  })

  test('BUG-S3: exterior siding uses natural per-kind palette by default and preserves roughness/metalness with custom colorHex', () => {
    const cedarNode = SurfacesWallFinishNode.parse({
      id: 'srfwl_cedar',
      type: 'surfaces:wall-finish',
      side: 'exterior',
      jobDomain: 'siding',
      sidingKind: 'cedar-wood-lap',
    })
    expect(cedarNode.colorHex).toBeUndefined()
    const cedarCad = buildSurfacesWallFinishGeometry(cedarNode, {} as never)
    let cedarMat: MeshStandardMaterial | null = null
    cedarCad.traverse((o) => {
      if (o instanceof Mesh && o.material instanceof MeshStandardMaterial && !cedarMat) {
        cedarMat = o.material
      }
    })
    expect(cedarMat).not.toBeNull()
    expect(`#${cedarMat!.color.getHexString()}`).toBe('#a36437')
    expect(cedarMat!.roughness).toBeCloseTo(0.76, 2)

    // Custom color override on cedar preserves cedar roughness 0.76 (not hardcoded 0.68)
    const pool = createSurfacesMaterialPool()
    const customCedar = pool.sidingFor('cedar-wood-lap', '#2e4057')
    expect(`#${customCedar.color.getHexString()}`).toBe('#2e4057')
    expect(customCedar.roughness).toBeCloseTo(0.76, 2)
    pool.dispose()
  })

  test('BUG-S4 & OPT-S6: surfaces:assembly emits local-space CAD, position/rotation omitted from geometryKey, and floorplans rotate with yaw', () => {
    const asmNode = SurfacesAssemblyNode.parse({
      id: 'srfasm_1',
      type: 'surfaces:assembly',
      position: [5, 0, 3],
      rotation: Math.PI / 2,
    })
    const asmCad = buildSurfacesAssemblyGeometry(asmNode, {} as never)
    expect(asmCad.children[0]?.position.toArray()).toEqual([0, 0, 0])
    expect(asmCad.children[0]?.rotation.y).toBe(0)

    const asmMoved = { ...asmNode, position: [9, 2, -4] as [number, number, number], rotation: Math.PI }
    expect(surfacesAssemblyRenderDefinition.geometryKey!(asmNode)).toBe(
      surfacesAssemblyRenderDefinition.geometryKey!(asmMoved),
    )

    const slabA = SurfacesCounterSlabNode.parse({
      id: 'srfsl_1',
      type: 'surfaces:counter-slab',
      position: [1, 0.914, 2],
      rotation: 0,
      lengthM: 2.0,
      depthM: 0.6,
    })
    const slabB = { ...slabA, position: [5, 0.914, 6] as [number, number, number], rotation: Math.PI / 2 }
    expect(surfacesCounterSlabRenderDefinition.geometryKey!(slabA)).toBe(
      surfacesCounterSlabRenderDefinition.geometryKey!(slabB),
    )

    // Rotated 90deg counter slab floorplan must swap X and Z extents
    const fp0 = buildSurfacesCounterSlabFloorplan(slabA, {} as never)
    const fp90 = buildSurfacesCounterSlabFloorplan({ ...slabA, rotation: Math.PI / 2 }, {} as never)
    const spanX = (fp: typeof fp0) => {
      const xs = fp.kind === 'group' ? fp.children.flatMap((c) => (c.kind === 'line' ? [c.x1, c.x2] : [])) : []
      return Math.max(...xs) - Math.min(...xs)
    }
    expect(spanX(fp0)).toBeCloseTo(2.0, 2)
    expect(spanX(fp90)).toBeCloseTo(0.6, 2)

    const roofA = SurfacesRoofFinishNode.parse({
      id: 'srfrf_1',
      type: 'surfaces:roof-finish',
      position: [0, 3, 0],
      rotation: 0,
      widthM: 10,
      depthM: 4,
    })
    const roofB = { ...roofA, position: [4, 3, 2] as [number, number, number], rotation: Math.PI / 2 }
    expect(surfacesRoofFinishRenderDefinition.geometryKey!(roofA)).toBe(
      surfacesRoofFinishRenderDefinition.geometryKey!(roofB),
    )
    const rfp90 = buildSurfacesRoofFinishFloorplan({ ...roofA, rotation: Math.PI / 2 }, {} as never)
    expect(spanX(rfp90)).toBeCloseTo(4.0, 2)
  })

  test('BUG-S5: roof, counter-slab, floor, stone-veneer, and pool-waterline Inspector toggles flow cleanly into BOM', () => {
    const scene: Record<string, SceneNodeLike> = {
      lvl1: { id: 'lvl1', type: 'level', name: 'L1', parentId: null },
      rf1: {
        id: 'rf1',
        type: 'surfaces:roof-finish',
        parentId: 'lvl1',
        roofType: 'gable',
        widthM: 10,
        depthM: 8,
        pitchDeg: 26.57,
        roofingKind: 'asphalt-architectural',
        includeIceShield: true,
        includeDripEdge: false,
        includeRidgeVent: false,
        includeRoofSheathing: false,
        includeSoffitFascia: false,
      },
      sl1: {
        id: 'sl1',
        type: 'surfaces:counter-slab',
        parentId: 'lvl1',
        slabKind: 'granite-polished',
        lengthM: 2.5,
        depthM: 1.0,
        overhangIn: 12,
        sealed: false,
        hasSupportBrackets: false,
        includeBacksplash: false,
      },
      fl1: {
        id: 'fl1',
        type: 'surfaces:floor-finish',
        parentId: 'lvl1',
        roomName: 'Living',
        polygon: [[0, 0], [4, 0], [4, 4], [0, 4]],
        jobDomain: 'flooring',
        flooringKind: 'solid-hardwood',
        substrateConcrete: true,
        includeVaporBarrier: false,
        includeCeilingDrywall: false,
      },
      sv1: {
        id: 'sv1',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        side: 'exterior',
        jobDomain: 'stone-veneer',
        start: [0, 0],
        end: [4, 0],
        heightM: 2.74,
        includeSheathing: false,
        includeWeepScreed: false,
      },
      pool1: {
        id: 'pool1',
        type: 'surfaces:floor-finish',
        parentId: 'lvl1',
        roomName: 'Pool',
        polygon: [[0, 0], [6, 0], [6, 4], [0, 4]],
        jobDomain: 'tiling',
        tileAreaKind: 'pool-waterline',
        tileMaterial: 'porcelain',
        groutKind: 'unsanded',
        includeWaterproofing: false,
        includeCeilingDrywall: false,
      },
    }

    const sched = buildSurfacesSchedule(scene, { climateZone: '4A' })

    const rfLines = sched.evaluatedJobs.find((j) => j.nodeId === 'rf1')!.job.lines.map((l) => l.ruleId)
    expect(rfLines).toContain('ice-shield-eave')
    expect(rfLines).not.toContain('drip-edge-eave')
    expect(rfLines).not.toContain('drip-edge-rake')
    expect(rfLines).not.toContain('ridge-vent')

    const slLines = sched.evaluatedJobs.find((j) => j.nodeId === 'sl1')!.job.lines.map((l) => l.ruleId)
    expect(slLines).not.toContain('sealer')
    expect(slLines).not.toContain('corbels')

    const flLines = sched.evaluatedJobs.find((j) => j.nodeId === 'fl1')!.job.lines.map((l) => l.ruleId)
    expect(flLines).not.toContain('vapor-barrier')

    const svLines = sched.evaluatedJobs.find((j) => j.nodeId === 'sv1')!.job.lines.map((l) => l.ruleId)
    expect(svLines).not.toContain('weep-screed')

    const poolJob = sched.evaluatedJobs.find((j) => j.nodeId === 'pool1')!.job
    expect(poolJob.lines.some((l) => l.ruleId === 'waterproofing')).toBe(false)
    expect(poolJob.lines.find((l) => l.ruleId === 'waterline-tile')?.skuId).toBe('tl-porcelain-sqft')
    expect(poolJob.lines.find((l) => l.ruleId === 'grout')?.skuId).toBe('tl-grout-unsanded')
  })

  test('BUG-S6 & OPT-S4: Zod-parsed MCP tools preserve hostWallId/hostRoofId geometry, ZIP WRB auto-pairing, and floor defaults', () => {
    const scene: Record<string, SceneNodeLike> = {
      lvl1: { id: 'lvl1', type: 'level', name: 'L1', parentId: null, height: 3.5 },
      wall_big: { id: 'wall_big', type: 'wall', parentId: 'lvl1', start: [0, 0], end: [12, 0], height: 3.5, thickness: 0.2 },
      roof_big: { id: 'roof_big', type: 'roof', parentId: 'lvl1', roofType: 'hip', width: 14, depth: 9, pitch: 30, position: [2, 3.5, 4] },
    }

    const wallTool = surfacesAgentTools.tools.find((t) => t.name === 'surfaces_apply_wall_finish')!
    const parsedWall = z
      .object(wallTool.input as z.ZodRawShape)
      .parse({ hostWallId: 'wall_big', side: 'exterior', jobDomain: 'siding', sheathingKind: 'zip-system-7/16' })
    const wallRes = surfacesAgentOperations.surfaces_apply_wall_finish(scene as never, parsedWall, { activeLevelId: 'lvl1' })
    const createdWall = wallRes.changes.create![0]!.node as unknown as Record<string, unknown>
    expect(createdWall.end).toEqual([12, 0])
    expect(createdWall.heightM).toBe(3.5)
    expect(createdWall.wrbKind).toBe('zip-integrated-tape')
    expect(createdWall.colorHex).toBeUndefined()

    const roofTool = surfacesAgentTools.tools.find((t) => t.name === 'surfaces_apply_roof_finish')!
    const parsedRoof = z
      .object(roofTool.input as z.ZodRawShape)
      .parse({ hostRoofId: 'roof_big', roofingKind: 'standing-seam-metal' })
    const roofRes = surfacesAgentOperations.surfaces_apply_roof_finish(scene as never, parsedRoof, { activeLevelId: 'lvl1' })
    const createdRoof = roofRes.changes.create![0]!.node as unknown as Record<string, unknown>
    expect(createdRoof.roofType).toBe('hip')
    expect(createdRoof.widthM).toBe(14)
    expect(createdRoof.depthM).toBe(9)
    expect(createdRoof.pitchDeg).toBe(30)

    const floorRes = surfacesAgentOperations.surfaces_apply_floor_finish(
      scene as never,
      { jobDomain: 'flooring', flooringKind: 'lvp-click-lock' },
      { activeLevelId: 'lvl1' },
    )
    const createdLvp = floorRes.changes.create![0]!.node as unknown as Record<string, unknown>
    expect(createdLvp.installMethod).toBe('click-lock')

    const poolRes = surfacesAgentOperations.surfaces_apply_floor_finish(
      scene as never,
      { jobDomain: 'tiling', tileAreaKind: 'pool-waterline', includeWaterproofing: true },
      { activeLevelId: 'lvl1' },
    )
    const createdPool = poolRes.changes.create![0]!.node as unknown as Record<string, unknown>
    expect(createdPool.substrateWood).toBe(false)
    expect(createdPool.includeCeilingDrywall).toBe(false)
  })

  test('BUG-S7, BUG-S8 & OPT-S6: transitive wall hole merging, NaN-safe floor/pool CAD, split chair rail, and world-meter UVs', () => {
    // 3 chain-overlapping holes in Y must transitively collapse into 1 single disjoint hole
    const chainHoles = [
      { startU: 0.2, endU: 2.0, sillYM: 0.2, headYM: 1.0 },
      { startU: 0.5, endU: 2.5, sillYM: 1.5, headYM: 2.3 },
      { startU: 1.0, endU: 1.5, sillYM: 0.95, headYM: 1.55 },
    ]
    const wallCad = buildWallSurfaceCad({
      start: [0, 0],
      end: [4, 0],
      heightM: 2.8,
      side: 'interior',
      jobDomain: 'drywall',
      openings: chainHoles,
    })
    const posAttr = (wallCad.children[0]!.children[0] as Mesh).geometry.attributes.position!
    for (let i = 0; i < posAttr.count; i++) {
      expect(Number.isFinite(posAttr.getX(i))).toBe(true)
      expect(Number.isFinite(posAttr.getY(i))).toBe(true)
      expect(Number.isFinite(posAttr.getZ(i))).toBe(true)
    }

    // Luxury trim chair rail splits cleanly around doorway intersecting y=0.914m
    const trimCad = buildWallSurfaceCad({
      start: [0, 0],
      end: [5, 0],
      heightM: 2.8,
      side: 'interior',
      jobDomain: 'trim',
      trimPackage: 'luxury-crown-wainscot',
      openings: [{ startU: 2.0, endU: 3.0, sillYM: 0, headYM: 2.1 }],
    })
    const chairRailMeshes = trimCad.children[0]!.children.filter((c) => Math.abs(c.position.y - 0.914) < 0.01)
    expect(chairRailMeshes.length).toBe(2)

    // Pool CAD guards NaN elevationY and staggers alternating coping stone Y to prevent corner Z-fighting
    const poolCad = buildFloorSurfaceCad({
      polygon: [[0, 0], [4, 0], [4, 4], [0, 4]],
      elevationY: Number.NaN,
      jobDomain: 'tiling',
      tileAreaKind: 'pool-waterline',
    })
    expect(poolCad.children.length).toBe(8)
    for (const c of poolCad.children) {
      expect(Number.isFinite(c.position.y)).toBe(true)
    }
    expect(poolCad.children[0]!.position.y).not.toBe(poolCad.children[2]!.position.y)

    // Counter slab & cutaway boxes apply world-meter UVs (max U > 1.0 for 2.4m slab)
    const slabCad = buildCounterSlabCad({
      lengthM: 2.4,
      depthM: 0.65,
      thicknessCm: 3,
      slabKind: 'marble-carrara-polished',
      edgeProfile: 'eased',
    })
    const slabUv = (slabCad.children[0] as Mesh).geometry.attributes.uv!
    let maxU = 0
    for (let i = 0; i < slabUv.count; i++) maxU = Math.max(maxU, slabUv.getX(i))
    expect(maxU).toBeGreaterThan(2.0)

    const cutCad = buildAssemblyCutawayCad({ preset: 'exterior-wall' })
    const cutUv = (cutCad.children[0] as Mesh).geometry.attributes.uv!
    let cutMaxU = 0
    for (let i = 0; i < cutUv.count; i++) cutMaxU = Math.max(cutMaxU, cutUv.getX(i))
    expect(cutMaxU).toBeGreaterThan(1.5)
  })

  test('BUG-S9: wall-finish tiling is audited for waterproofing & grout, and split garage floor + compliant Type X ceiling passes', () => {
    const badWallTile: Record<string, SceneNodeLike> = {
      lvl1: { id: 'lvl1', type: 'level', name: 'L1', parentId: null },
      wt1: {
        id: 'wt1',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        side: 'interior',
        jobDomain: 'tiling',
        roomName: 'Master Bath',
        roomKind: 'bathroom',
        tileMaterial: 'marble-tile',
        tileAreaKind: 'shower-surround',
        groutKind: 'sanded',
      },
    }
    const wtAudit = auditSceneSurfaces(badWallTile)
    expect(wtAudit.findings.some((f) => f.ruleId === 'SRF-TCNA-WET-WATERPROOFING')).toBe(true)
    expect(wtAudit.findings.some((f) => f.ruleId === 'SRF-TCNA-MARBLE-GROUT')).toBe(true)

    const splitGarage: Record<string, SceneNodeLike> = {
      lvl1: { id: 'lvl1', type: 'level', name: 'L1', parentId: null },
      gf1: {
        id: 'gf1',
        type: 'surfaces:floor-finish',
        parentId: 'lvl1',
        roomName: 'Garage',
        roomKind: 'garage',
        jobDomain: 'flooring',
        flooringKind: 'epoxy-garage-floor',
        includeCeilingDrywall: false,
      },
      gc1: {
        id: 'gc1',
        type: 'surfaces:floor-finish',
        parentId: 'lvl1',
        roomName: 'Garage',
        roomKind: 'garage',
        jobDomain: 'ceiling',
        ceilingSystem: 'drywall-flat',
        ceilingDrywallBoard: 'fire-rated-type-x-5/8',
      },
    }
    const gAudit = auditSceneSurfaces(splitGarage)
    expect(gAudit.findings.some((f) => f.ruleId === 'SRF-IRC-R302-6-GARAGE-CEILING')).toBe(false)
    expect(gAudit.passed).toBe(true)
  })

  test('BUG-S10 & CON-S2: childless parentId:null roof preserved on top level without multi-story duplication, and pipe boots assigned to primary wing', () => {
    const twoStory: Record<string, SceneNodeLike> = {
      lvl1: { id: 'lvl1', type: 'level', name: 'Level 1', parentId: null, elevation: 0, height: 2.74 },
      lvl2: { id: 'lvl2', type: 'level', name: 'Level 2', parentId: null, elevation: 2.74, height: 2.74 },
      roof_main: { id: 'roof_main', type: 'roof', name: 'Main Roof', parentId: null, roofType: 'gable', width: 12, depth: 8, pitch: 26.57, position: [0, 5.48, 0] },
      roof_wing: { id: 'roof_wing', type: 'roof', name: 'Garage Wing', parentId: 'lvl1', roofType: 'gable', width: 6, depth: 5, pitch: 26.57, position: [9, 2.74, 0] },
      vent1: { id: 'vent1', type: 'plumbing:pipe-run', parentId: 'lvl1', system: 'vent' },
      vent2: { id: 'vent2', type: 'plumbing:pipe-run', parentId: 'lvl1', system: 'vent' },
    }
    const anatomy = extractBuildingSurfaceAnatomy(twoStory)
    expect(anatomy.roofPlanes.length).toBe(2)

    const plan = planSurfacesAutoPopulate(twoStory)
    expect(plan.counts.roofFinishes).toBe(2)
    const roofCreates = plan.create.filter((c) => c.node.type === 'surfaces:roof-finish')
    const mainRoofFinish = roofCreates.find((c) => c.node.hostRoofId === 'roof_main')!
    const wingRoofFinish = roofCreates.find((c) => c.node.hostRoofId === 'roof_wing')!
    expect(mainRoofFinish.parentId).toBe('lvl2')
    expect(mainRoofFinish.node.pipeBoots).toBe(2)
    expect(wingRoofFinish.node.pipeBoots).toBe(0)
  })

  test('OPT-S1: zero-area inputs emit zero phantom BOM lines across all calculators', () => {
    const zeroJobs = [
      calcDrywallJob({ netAreaSqft: 0 }),
      calcInsulationJob({ netAreaSqft: 0 }),
      calcInsulationJob({ netAreaSqft: 0, insulationKind: 'blown-cellulose-r49' }),
      calcSheathingJob({ netAreaSqft: 0 }),
      calcSidingJob({ netAreaSqft: 0 }),
      calcStoneVeneerJob({ netAreaSqft: 0 }),
      calcStoneSlabJob({ netAreaSqft: 0 }),
      calcFlooringJob({ netAreaSqft: 0 }),
      calcTilingJob({ netAreaSqft: 0 }),
      calcTilingJob({ netAreaSqft: 0, areaKind: 'pool-waterline' }),
      calcRoofingJob({ pitchedAreaSqft: 0 }),
      calcCeilingJob({ netAreaSqft: 0 }),
    ]
    for (const job of zeroJobs) {
      expect(job.lines.length).toBe(0)
      expect(job.totalUsd).toBe(0)
    }
  })

  test('OPT-S2, OPT-S3, OPT-S5 & CON-S1: standalone wall openings, multi-story roomId schedule key, BOM CSV column reconciliation & parametrics', () => {
    const scene: Record<string, SceneNodeLike> = {
      lvl1: { id: 'lvl1', type: 'level', name: 'L1', parentId: null, elevation: 0, height: 2.74 },
      lvl2: { id: 'lvl2', type: 'level', name: 'L2', parentId: null, elevation: 2.74, height: 2.74 },
      z_bath1: { id: 'z_bath1', type: 'zone', parentId: 'lvl1', name: 'Bathroom', polygon: [[0, 0], [3, 0], [3, 3], [0, 3]] },
      z_bath2: { id: 'z_bath2', type: 'zone', parentId: 'lvl2', name: 'Bathroom', polygon: [[0, 0], [3, 0], [3, 3], [0, 3]] },
      fl_bath1: {
        id: 'fl_bath1',
        type: 'surfaces:floor-finish',
        parentId: 'lvl1',
        roomId: 'z_bath1',
        roomName: 'Bathroom',
        roomKind: 'bathroom',
        polygon: [[0, 0], [3, 0], [3, 3], [0, 3]],
        jobDomain: 'tiling',
        tileMaterial: 'ceramic',
        includeWaterproofing: true,
      },
      fl_bath2: {
        id: 'fl_bath2',
        type: 'surfaces:floor-finish',
        parentId: 'lvl2',
        roomId: 'z_bath2',
        roomName: 'Bathroom',
        roomKind: 'bathroom',
        polygon: [[0, 0], [3, 0], [3, 3], [0, 3]],
        jobDomain: 'tiling',
        tileMaterial: 'marble-tile',
        groutKind: 'unsanded',
        includeWaterproofing: true,
      },
      w_trim: {
        id: 'w_trim',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        side: 'interior',
        jobDomain: 'trim',
        start: [0, 0],
        end: [4, 0],
        heightM: 2.74,
        trimPackage: 'craftsman-square',
        openings: [{ startU: 1.0, endU: 2.0, sillYM: 0, headYM: 2.1 }],
      },
    }

    const sched = buildSurfacesSchedule(scene)
    const trimJob = sched.evaluatedJobs.find((j) => j.nodeId === 'w_trim')!.job
    expect(trimJob.lines.some((l) => l.ruleId === 'casing')).toBe(true)

    const bath1Row = sched.roomSchedule.find((r) => r.roomId === 'z_bath1')!
    const bath2Row = sched.roomSchedule.find((r) => r.roomId === 'z_bath2')!
    expect(bath1Row.floorSpec).toContain('ceramic')
    expect(bath2Row.floorSpec).toContain('marble-tile')

    // BOM CSV Material USD column (col 7, 0-indexed) sums strictly to TOTAL col 7 (no markup/tax double-sum)
    const bom = buildSurfacesBom(scene, { schedule: sched, materialMarkupPct: 10, salesTaxPct: 8 })
    const csvLines = formatSurfacesBomCsv(bom).split('\n')
    const dataAndAdj = csvLines.slice(1, -1)
    const totalCols = csvLines[csvLines.length - 1]!.split(',')
    let sumMatCol = 0
    for (const row of dataAndAdj) {
      const cols = row.split(',')
      const matCell = cols[cols.length - 4]?.replace(/"/g, '') ?? ''
      if (matCell) sumMatCol += Number(matCell)
    }
    expect(sumMatCol).toBeCloseTo(Number(totalCols[totalCols.length - 4]), 2)

    // Wall parametrics expose tileMaterial & tileAreaKind
    const wallKeys = surfacesWallFinishParametrics.groups.flatMap((g) => g.fields.map((f) => f.key))
    expect(wallKeys).toContain('tileMaterial')
    expect(wallKeys).toContain('tileAreaKind')
  })

  test('Carbon Phase 4 Re-Audit: editor defaults colorHex, empty string colorHex, odd-polygon 3-color coping, crown split, multi-story host lookup, waterproofing parity & split ceiling schedule', () => {
    // 1. Editor defaults() must not inject colorHex '#f1efe8' onto siding nodes
    const defWall = surfacesWallFinishRenderDefinition.defaults() as Record<string, unknown>
    expect(defWall.colorHex).toBeUndefined()

    // 2. Empty-string colorHex on painted wall still renders paint (not raw greenboard) and trim falls back to #f8fafc
    const emptyColorWall = SurfacesWallFinishNode.parse({
      id: 'srfwl_empty',
      type: 'surfaces:wall-finish',
      side: 'interior',
      jobDomain: 'drywall',
      drywallBoard: 'mold-resistant-1/2',
      includePaint: true,
      colorHex: '',
    })
    const emptyCad = buildSurfacesWallFinishGeometry(emptyColorWall, {} as never)
    let paintedHex = ''
    emptyCad.traverse((o) => {
      if (o instanceof Mesh && o.material instanceof MeshStandardMaterial && !paintedHex) {
        paintedHex = `#${o.material.color.getHexString()}`
      }
    })
    expect(paintedHex).toBe('#f1efe8')

    // 3. Odd 5-vertex pool polygon 3-colors coping Y so edge 0 and edge 4 do not share Y
    const pentPool = buildFloorSurfaceCad({
      polygon: [[0, 0], [4, 0], [5, 2], [2, 4], [-1, 2]],
      elevationY: 0.015,
      jobDomain: 'tiling',
      tileAreaKind: 'pool-waterline',
    })
    const copingYs = pentPool.children.filter((_, idx) => idx % 2 === 0).map((m) => m.position.y)
    expect(copingYs.length).toBe(5)
    for (let i = 0; i < copingYs.length; i++) {
      expect(copingYs[i]).not.toBe(copingYs[(i + 1) % copingYs.length])
    }

    // 4. Crown molding splits around full-height opening
    const crownCad = buildWallSurfaceCad({
      start: [0, 0],
      end: [5, 0],
      heightM: 2.8,
      side: 'interior',
      jobDomain: 'trim',
      trimPackage: 'craftsman-square',
      openings: [{ startU: 2.0, endU: 3.0, sillYM: 0, headYM: 2.8 }],
    })
    const crownMeshes = crownCad.children[0]!.children.filter((c) => Math.abs(c.position.y - (2.8 - 0.055)) < 0.01)
    expect(crownMeshes.length).toBe(2)

    // 5. Multi-story hostWallId/hostRoofId without levelId resolves upper-level host geometry & parents to level 2
    const twoStory: Record<string, SceneNodeLike> = {
      lvl1: { id: 'lvl1', type: 'level', name: 'L1', parentId: null, elevation: 0, height: 2.74 },
      lvl2: { id: 'lvl2', type: 'level', name: 'L2', parentId: null, elevation: 2.74, height: 3.2 },
      wall_u: { id: 'wall_u', type: 'wall', parentId: 'lvl2', start: [0, 0], end: [9, 0], height: 3.2, thickness: 0.2 },
      roof_u: { id: 'roof_u', type: 'roof', parentId: 'lvl2', roofType: 'gable', width: 11, depth: 7, pitch: 28, position: [0, 5.94, 0] },
      roof_null: { id: 'roof_null', type: 'roof', parentId: null, roofType: 'gable', width: 12, depth: 8, pitch: 26, position: [0, 5.94, 0] },
    }
    const uWallOp = surfacesAgentOperations.surfaces_apply_wall_finish(
      twoStory as never,
      { hostWallId: 'wall_u', side: 'exterior', jobDomain: 'siding' },
      { activeLevelId: 'lvl1' },
    )
    const uWallNode = uWallOp.changes.create![0]!.node as unknown as Record<string, unknown>
    expect(uWallOp.result.levelId).toBe('lvl2')
    expect(uWallNode.end).toEqual([9, 0])
    expect(uWallNode.heightM).toBe(3.2)

    const uRoofOp = surfacesAgentOperations.surfaces_apply_roof_finish(
      twoStory as never,
      { hostRoofId: 'roof_u', roofingKind: 'standing-seam-metal' },
      { activeLevelId: 'lvl1' },
    )
    expect(uRoofOp.result.levelId).toBe('lvl2')
    expect((uRoofOp.changes.create![0]!.node as unknown as Record<string, unknown>).widthM).toBe(11)

    // Single-level autopopulate on Level 1 must NOT pull building-level (parentId: null) roof onto Level 1
    const lvl1Plan = planSurfacesAutoPopulate(twoStory, { levelId: 'lvl1' })
    expect(lvl1Plan.counts.roofFinishes).toBe(0)

    // 6. Auto-populated garage floor (with roomId) + MCP ceiling (without roomId) passes audit AND updates roomSchedule ceilingSpec
    const garageSplit: Record<string, SceneNodeLike> = {
      lvl1: { id: 'lvl1', type: 'level', name: 'L1', parentId: null, elevation: 0, height: 2.74 },
      z_gar: { id: 'z_gar', type: 'zone', parentId: 'lvl1', name: 'Garage', polygon: [[0, 0], [6, 0], [6, 6], [0, 6]] },
      fl_gar: {
        id: 'fl_gar',
        type: 'surfaces:floor-finish',
        parentId: 'lvl1',
        roomId: 'z_gar',
        roomName: 'Garage',
        roomKind: 'garage',
        polygon: [[0, 0], [6, 0], [6, 6], [0, 6]],
        jobDomain: 'flooring',
        flooringKind: 'epoxy-garage-floor',
        includeCeilingDrywall: false,
      },
    }
    const mcpGarageCeil = surfacesAgentOperations.surfaces_apply_floor_finish(
      garageSplit as never,
      { levelId: 'lvl1', roomName: 'Garage', roomKind: 'garage', jobDomain: 'ceiling' },
      { activeLevelId: 'lvl1' },
    )
    const ceilNode = mcpGarageCeil.changes.create![0]!.node as unknown as SceneNodeLike
    expect(ceilNode.ceilingSystem).toBe('drywall-flat')
    expect(ceilNode.ceilingDrywallBoard).toBe('fire-rated-type-x-5/8')
    const combinedGarage = { ...garageSplit, [ceilNode.id]: ceilNode }
    expect(auditSceneSurfaces(combinedGarage).passed).toBe(true)
    const garSched = buildSurfacesSchedule(combinedGarage)
    expect(garSched.roomSchedule.find((r) => r.roomId === 'z_gar')?.ceilingSpec).toContain('fire-rated-type-x-5/8')

    // 7. MCP wet-area floor & wall tile default to includeWaterproofing: true, while raw node omitting it matches audit & BOM (both false)
    const mcpPool = surfacesAgentOperations.surfaces_apply_floor_finish(
      garageSplit as never,
      { levelId: 'lvl1', roomName: 'Pool', roomKind: 'exterior', jobDomain: 'tiling', tileAreaKind: 'pool-waterline' },
      { activeLevelId: 'lvl1' },
    )
    expect((mcpPool.changes.create![0]!.node as unknown as Record<string, unknown>).includeWaterproofing).toBe(true)

    const rawUnwaterproofedWall: Record<string, SceneNodeLike> = {
      lvl1: { id: 'lvl1', type: 'level', name: 'L1', parentId: null },
      wt: {
        id: 'wt',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        side: 'interior',
        jobDomain: 'tiling',
        start: [0, 0],
        end: [3, 0],
        heightM: 2.4,
        tileAreaKind: 'shower-surround',
      },
    }
    expect(auditSceneSurfaces(rawUnwaterproofedWall).findings.some((f) => f.ruleId === 'SRF-TCNA-WET-WATERPROOFING')).toBe(true)
    expect(
      buildSurfacesSchedule(rawUnwaterproofedWall).evaluatedJobs[0]!.job.lines.some((l) => l.ruleId === 'waterproofing'),
    ).toBe(false)
  })
})
