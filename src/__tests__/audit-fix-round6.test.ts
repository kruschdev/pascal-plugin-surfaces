import { describe, expect, test } from 'bun:test'
import { z } from 'zod'
import { surfacesAgentOperations } from '../agent-operations'
import { surfacesAgentTools } from '../agent-tools'
import {
  surfacesCounterSlabParametrics,
  surfacesFloorFinishParametrics,
  surfacesRoofFinishParametrics,
  surfacesWallFinishParametrics,
} from '../nodes/parametrics'
import { auditSceneSurfaces } from '../surfaces/audit'
import { planSurfacesAutoPopulate } from '../surfaces/autopopulate'
import {
  calcFlooringJob,
  calcInsulationJob,
  calcRoofingJob,
  calcSheathingJob,
  calcSidingJob,
  calcStoneVeneerJob,
} from '../surfaces/calculators'
import { extractBuildingSurfaceAnatomy } from '../surfaces/geometry'
import { buildSurfacesBom } from '../surfaces/pricing'
import { buildSurfacesSchedule } from '../surfaces/schedule'
import type { SceneNodeLike } from '../surfaces/tables'

describe('Round 6 /audit-fix Regression Suite (BUG-R6-01..CON-R6-04)', () => {
  test('BUG-R6-01 & BUG-R6-02: Zod-parsed MCP defaults resolve exterior-acrylic & act-drop-2x2; exterior paint skips OSB sheathing & standalone sheathing forwards recipeOverride', () => {
    const baseScene = {
      lvl1: { id: 'lvl1', type: 'level', name: 'Main', parentId: null, elevation: 0, height: 2.74 },
    } as never

    const wallTool = surfacesAgentTools.tools.find((t) => t.name === 'surfaces_apply_wall_finish')!
    const parsedExtPaint = z.object(wallTool.input).parse({ side: 'exterior', jobDomain: 'paint' })
    const extPaintOp = surfacesAgentOperations.surfaces_apply_wall_finish(baseScene, parsedExtPaint, { activeLevelId: 'lvl1' })
    const extPaintNode = extPaintOp.changes.create![0]!.node as unknown as SceneNodeLike
    expect(extPaintNode.paintType).toBe('exterior-acrylic')
    expect(extPaintNode.includeSheathing).toBe(false)

    const extPaintSched = buildSurfacesSchedule({ ...(baseScene as Record<string, SceneNodeLike>), [extPaintNode.id]: extPaintNode })
    expect(extPaintSched.evaluatedJobs.map((j) => j.job.recipeId)).toEqual(['paint:exterior-acrylic-system'])

    const floorTool = surfacesAgentTools.tools.find((t) => t.name === 'surfaces_apply_floor_finish')!
    const parsedOfficeCeil = z.object(floorTool.input).parse({
      jobDomain: 'ceiling',
      roomName: 'Office',
      roomKind: 'office',
      substrateConcrete: true,
      needsLeveling: true,
    })
    const officeCeilOp = surfacesAgentOperations.surfaces_apply_floor_finish(baseScene, parsedOfficeCeil, { activeLevelId: 'lvl1' })
    const officeCeilNode = officeCeilOp.changes.create![0]!.node as unknown as SceneNodeLike
    expect(officeCeilNode.ceilingSystem).toBe('act-drop-2x2')
    expect(officeCeilNode.substrateConcrete).toBe(true)
    expect(officeCeilNode.needsLeveling).toBe(true)

    const parsedGarageCeil = z.object(floorTool.input).parse({
      jobDomain: 'ceiling',
      roomName: 'Garage',
      roomKind: 'garage',
    })
    const garageCeilOp = surfacesAgentOperations.surfaces_apply_floor_finish(baseScene, parsedGarageCeil, { activeLevelId: 'lvl1' })
    const garageCeilNode = garageCeilOp.changes.create![0]!.node as unknown as SceneNodeLike
    expect(garageCeilNode.ceilingSystem).toBe('drywall-flat')
    expect(garageCeilNode.ceilingDrywallBoard).toBe('fire-rated-type-x-5/8')

    // Standalone exterior sheathing forwards recipeOverride
    const sheathSched = buildSurfacesSchedule({
      lvl1: { id: 'lvl1', type: 'level', name: 'Main', parentId: null },
      w1: {
        id: 'w1',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        start: [0, 0],
        end: [4, 0],
        heightM: 2.74,
        side: 'exterior',
        jobDomain: 'sheathing',
        includeSheathing: true,
        sheathingKind: 'osb-7/16',
        wrbKind: 'tyvek-housewrap',
        recipeOverride: { wastePct: 25, rulePatches: [{ ruleId: 'sheets', unitMaterialUsdOverride: 99 }] },
      },
    })
    expect(sheathSched.evaluatedJobs.length).toBe(1)
    expect(sheathSched.evaluatedJobs[0]!.job.lines.find((l) => l.ruleId === 'sheets')?.unitMaterialUsd).toBe(99)
  })

  test('BUG-R6-03: Hip roof with depthFt > widthFt computes non-zero ridgeLf and accurate hipLf in both anatomy & standalone schedule', () => {
    const widthM = 6.096 // 20 ft
    const depthM = 12.192 // 40 ft
    const anatomy = extractBuildingSurfaceAnatomy({
      lvl1: { id: 'lvl1', type: 'level', parentId: null, height: 2.74 },
      r1: { id: 'r1', type: 'roof', parentId: 'lvl1', visible: true, roofType: 'hip', width: widthM, depth: depthM, pitch: 26.57, position: [0, 2.8, 0] },
    })
    const rp = anatomy.roofPlanes[0]!
    expect(rp.ridgeLf).toBeCloseTo(20, 0)
    expect(rp.hipLf).toBeGreaterThan(55)
    expect(rp.hipLf).toBeLessThan(70)

    const standalone = buildSurfacesSchedule({
      lvl1: { id: 'lvl1', type: 'level', parentId: null, height: 2.74 },
      rf1: {
        id: 'rf1',
        type: 'surfaces:roof-finish',
        parentId: 'lvl1',
        visible: true,
        roofType: 'hip',
        widthM,
        depthM,
        pitchDeg: 26.57,
        roofingKind: 'asphalt-architectural',
        includeRoofSheathing: false,
        includeSoffitFascia: false,
      },
    })
    const roofJob = standalone.evaluatedJobs[0]!.job
    expect(roofJob.lines.find((l) => l.ruleId === 'ridge-vent')?.quantity).toBe(5) // ceil(20 / 4)
    expect(roofJob.lines.find((l) => l.ruleId === 'ridge-cap')?.quantity).toBe(4) // ceil((20 + ~60) / 25) = 4
  })

  test('BUG-R6-07 & OPT-R6-02: brick/CMU veneer includes Grade D WRB + sealer without double-counting under sidingKind="brick-veneer"; wrbKind="none" omits seam-tape', () => {
    const cmu = calcStoneVeneerJob({ netAreaSqft: 200, veneerKind: 'cmu-split-face', substrateWood: true })
    expect(cmu.lines.some((l) => l.ruleId === 'grade-d-wrb')).toBe(true)
    expect(cmu.lines.some((l) => l.ruleId === 'sealer')).toBe(true)

    // Delegated brick siding with Tyvek sheathing does NOT double-count Grade D WRB
    const brickSiding = calcSidingJob({ netAreaSqft: 200, sidingKind: 'brick-veneer', perimeterLf: 40 })
    expect(brickSiding.lines.some((l) => l.ruleId === 'grade-d-wrb')).toBe(false)

    // Exterior stone-veneer wall with grade-d-2layer gets Grade D WRB exactly once (not Tyvek, not seam-tape)
    const noWrb = calcSheathingJob({ netAreaSqft: 200, sheathingKind: 'osb-7/16', wrbKind: 'none', perimeterLf: 40 })
    expect(noWrb.lines.some((l) => l.ruleId === 'seam-tape')).toBe(false)
    const gradeDSheath = calcSheathingJob({ netAreaSqft: 200, sheathingKind: 'osb-7/16', wrbKind: 'grade-d-2layer', perimeterLf: 40 })
    expect(gradeDSheath.lines.some((l) => l.ruleId === 'seam-tape')).toBe(false)
    const zipSheath = calcSheathingJob({ netAreaSqft: 200, sheathingKind: 'zip-system-7/16', wrbKind: 'zip-integrated-tape', perimeterLf: 40 })
    expect(zipSheath.lines.some((l) => l.ruleId === 'seam-tape')).toBe(true)
  })

  test('BUG-R6-08: vaporBarrier="poly-6mil" attaches to exterior wall cavity batt insulation, never rim-joist closed-cell spray foam', () => {
    const sched = buildSurfacesSchedule({
      lvl1: { id: 'lvl1', type: 'level', parentId: null, height: 2.74 },
      w1: { id: 'w1', type: 'wall', parentId: 'lvl1', start: [0, 0], end: [10, 0], height: 2.74 },
      asm: {
        id: 'asm',
        type: 'surfaces:assembly',
        parentId: 'lvl1',
        visible: true,
        includeInsulation: true,
        vaporBarrier: 'poly-6mil',
        wallInsulationKind: 'fiberglass-batt-r21',
        atticInsulationKind: 'blown-cellulose-r49',
      },
    })
    const wallJob = sched.evaluatedJobs.find((j) => j.nodeName.includes('Exterior Wall Cavity'))!.job
    const rimJob = sched.evaluatedJobs.find((j) => j.nodeName.includes('Rim Joist'))!.job
    expect(wallJob.lines.some((l) => l.ruleId === 'vapor-barrier')).toBe(true)
    expect(rimJob.lines.some((l) => l.ruleId === 'vapor-barrier')).toBe(false)

    // Direct spray-foam job only emits crawlspace poly when hasCrawlspace is explicitly true
    const crawl = calcInsulationJob({ netAreaSqft: 400, insulationKind: 'spray-foam-closed-cell', hasCrawlspace: true })
    expect(crawl.lines.some((l) => l.ruleId === 'vapor-barrier')).toBe(true)
  })

  test('BUG-R6-09, BUG-R6-10 & OPT-R6-04: natural-stone-floor emits thinset; includeTrimPackage avoids baseboard double-count; roomSchedule honors non-drywall walls; side="both" scales opening trim', () => {
    const stone = calcFlooringJob({ netAreaSqft: 200, flooringKind: 'natural-stone-floor' })
    expect(stone.lines.some((l) => l.ruleId === 'thinset' && l.skuId === 'tl-thinset-50lb')).toBe(true)

    const bom = buildSurfacesBom({
      lvl1: { id: 'lvl1', type: 'level', parentId: null, height: 2.74 },
      fl1: {
        id: 'fl1',
        type: 'surfaces:floor-finish',
        parentId: 'lvl1',
        visible: true,
        roomName: 'Living Room',
        roomKind: 'living',
        polygon: [[0, 0], [4, 0], [4, 4], [0, 4]],
        jobDomain: 'flooring',
        flooringKind: 'solid-hardwood',
        includeTrimPackage: true,
        trimPackage: 'craftsman-square',
        includeCeilingDrywall: false,
      },
    })
    const baseboardLines = bom.lines.filter((l) => l.item.toLowerCase().includes('baseboard'))
    expect(baseboardLines.length).toBe(1)
    expect(baseboardLines[0]!.skuId).toBe('tr-baseboard-525')

    const schedPanel = buildSurfacesSchedule({
      lvl1: { id: 'lvl1', type: 'level', parentId: null, height: 2.74 },
      z1: { id: 'z1', type: 'zone', parentId: 'lvl1', name: 'Office', polygon: [[0, 0], [4, 0], [4, 4], [0, 4]] },
      w1: {
        id: 'w1',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        start: [0, 0],
        end: [4, 0],
        heightM: 2.74,
        side: 'interior',
        jobDomain: 'wall-paneling',
        panelingKind: 'acoustic-wood-slat',
        roomName: 'Office',
        roomKind: 'office',
        includePaint: false,
      },
    })
    expect(schedPanel.roomSchedule[0]!.drywallSpec).toBe('Paneling: acoustic-wood-slat')
    expect(schedPanel.roomSchedule[0]!.paintSpec).toBe('None')

    // Interior side='both' drywall+paint wall scales opening trim by faceCount (matching standalone paint)
    const bothWallBase = {
      lvl1: { id: 'lvl1', type: 'level', parentId: null, height: 2.74 },
      w_dw: {
        id: 'w_dw',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        start: [0, 0],
        end: [6, 0],
        heightM: 2.74,
        openings: [{ startU: 2, endU: 3, sillYM: 0, headYM: 2.1 }],
        side: 'both',
        jobDomain: 'drywall',
        includePaint: true,
      },
      w_pt: {
        id: 'w_pt',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        start: [0, 0],
        end: [6, 0],
        heightM: 2.74,
        openings: [{ startU: 2, endU: 3, sillYM: 0, headYM: 2.1 }],
        side: 'both',
        jobDomain: 'paint',
      },
    } as Record<string, SceneNodeLike>
    const bothSched = buildSurfacesSchedule(bothWallBase)
    const dwPaint = bothSched.evaluatedJobs.find((j) => j.nodeId === 'w_dw' && j.job.domain === 'paint')!.job
    const standalonePaint = bothSched.evaluatedJobs.find((j) => j.nodeId === 'w_pt')!.job
    expect(dwPaint.lines.find((l) => l.ruleId === 'trim-enamel')?.driverValue).toBe(
      standalonePaint.lines.find((l) => l.ruleId === 'trim-enamel')?.driverValue,
    )
  })

  test('OPT-R6-01, OPT-R6-03, OPT-R6-06, CON-R6-01 & CON-R6-03: finite BOM pricing, single multi-story assembly, quartzite overhang & conical roof audit, parametrics & slab labels', () => {
    const simple: Record<string, SceneNodeLike> = {
      lvl1: { id: 'lvl1', type: 'level', parentId: null, height: 2.74 },
      w1: { id: 'w1', type: 'surfaces:wall-finish', parentId: 'lvl1', visible: true, start: [0, 0], end: [4, 0], heightM: 2.74, side: 'interior', jobDomain: 'drywall' },
    }
    const bomNan = buildSurfacesBom(simple, { laborRateUsd: Number.NaN, materialMarkupPct: -15, salesTaxPct: Number.NaN })
    expect(Number.isFinite(bomNan.grandTotalUsd)).toBe(true)
    expect(bomNan.markupUsd).toBe(0)
    expect(bomNan.taxUsd).toBe(0)

    // Multi-story autopopulate emits exactly 1 assembly and accurate non-granite countertop label
    const twoStory: Record<string, SceneNodeLike> = {
      lvl1: { id: 'lvl1', type: 'level', name: 'L1', parentId: null, elevation: 0, height: 2.74 },
      lvl2: { id: 'lvl2', type: 'level', name: 'L2', parentId: null, elevation: 2.74, height: 2.74 },
      z1: { id: 'z1', type: 'zone', parentId: 'lvl1', name: 'Kitchen', polygon: [[0, 0], [5, 0], [5, 4], [0, 4]] },
      z2: { id: 'z2', type: 'zone', parentId: 'lvl2', name: 'Bedroom', polygon: [[0, 0], [5, 0], [5, 4], [0, 4]] },
    }
    const plan = planSurfacesAutoPopulate(twoStory, { counterMaterial: 'quartz-engineered' })
    expect(plan.counts.assemblies).toBe(1)
    const counter = plan.create.find((c) => c.node.type === 'surfaces:counter-slab')
    expect(String(counter?.node.name)).toContain('Quartz Countertop')

    // Quartzite overhang audit + ridge-less conical roof vent balance
    const audit = auditSceneSurfaces({
      lvl1: { id: 'lvl1', type: 'level', parentId: null },
      q1: {
        id: 'q1',
        type: 'surfaces:counter-slab',
        parentId: 'lvl1',
        visible: true,
        slabKind: 'quartzite-natural',
        overhangIn: 14,
        hasSupportBrackets: false,
        sealed: true,
      },
      rf_conical: {
        id: 'rf_conical',
        type: 'surfaces:roof-finish',
        parentId: 'lvl1',
        visible: true,
        roofType: 'conical',
        pitchDeg: 18,
        roofingKind: 'asphalt-architectural',
        includeRidgeVent: true,
        includeSoffitFascia: false,
        hasSoffitIntake: false,
        includeDripEdge: true,
      },
    })
    expect(audit.findings.some((f) => f.ruleId === 'SRF-NSI-SLAB-OVERHANG' && f.nodeIds.includes('q1'))).toBe(true)
    expect(audit.findings.some((f) => f.ruleId === 'SRF-IRC-R806-VENT-BALANCE' && f.nodeIds.includes('rf_conical'))).toBe(false)

    // Parametrics expose newly wired audit/schedule fields
    const wallKeys = surfacesWallFinishParametrics.groups.flatMap((g) => g.fields.map((f) => String(f.key)))
    expect(wallKeys).toEqual(expect.arrayContaining(['drywallFinishLevel', 'colorHex', 'groutKind', 'includeWaterproofing']))
    const floorKeys = surfacesFloorFinishParametrics.groups.flatMap((g) => g.fields.map((f) => String(f.key)))
    expect(floorKeys).toEqual(expect.arrayContaining(['groutKind', 'includeVaporBarrier', 'substrateWood', 'substrateConcrete']))
    const roofKeys = surfacesRoofFinishParametrics.groups.flatMap((g) => g.fields.map((f) => String(f.key)))
    expect(roofKeys).toEqual(expect.arrayContaining(['underlaymentKind', 'nailPattern']))
    const slabKeys = surfacesCounterSlabParametrics.groups.flatMap((g) => g.fields.map((f) => String(f.key)))
    expect(slabKeys).toContain('thicknessCm')
  })

  test('Phase 4 Re-Audit: WRB single-count parity, concrete floor substrate/poly, open-cell vapor barrier, metal/high-temp underlayment, conical fallback & per-level assembly dedup', () => {
    // 1. Stone veneer omitted wrbKind emits Grade D once & zero Tyvek; wrbKind="none" emits zero WRB;
    //    siding/stucco & standalone sheathing with wrbKind="grade-d-2layer" emit Grade D once.
    const wrbSched = buildSurfacesSchedule({
      lvl1: { id: 'lvl1', type: 'level', parentId: null, height: 2.74 },
      sv_default: {
        id: 'sv_default',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        start: [0, 0],
        end: [5, 0],
        heightM: 2.74,
        side: 'exterior',
        jobDomain: 'stone-veneer',
        stoneVeneerKind: 'clay-brick-veneer',
        includeSheathing: true,
      },
      sv_none: {
        id: 'sv_none',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        start: [0, 3],
        end: [5, 3],
        heightM: 2.74,
        side: 'exterior',
        jobDomain: 'stone-veneer',
        stoneVeneerKind: 'clay-brick-veneer',
        includeSheathing: false,
        wrbKind: 'none',
      },
      sd_stucco_gd: {
        id: 'sd_stucco_gd',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        start: [0, 6],
        end: [5, 6],
        heightM: 2.74,
        side: 'exterior',
        jobDomain: 'siding',
        sidingKind: 'stucco-3coat',
        wrbKind: 'grade-d-2layer',
        includeSheathing: true,
      },
      sh_gd: {
        id: 'sh_gd',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        start: [0, 9],
        end: [5, 9],
        heightM: 2.74,
        side: 'exterior',
        jobDomain: 'sheathing',
        wrbKind: 'grade-d-2layer',
      },
    })
    const wrbFor = (id: string) =>
      wrbSched.evaluatedJobs
        .filter((j) => j.nodeId === id)
        .flatMap((j) => j.job.lines)
        .filter((l) => l.skuId === 'wrb-tyvek-roll' || l.skuId === 'sv-grade-d-paper')
    expect(wrbFor('sv_default').map((l) => l.skuId)).toEqual(['sv-grade-d-paper'])
    expect(wrbFor('sv_none')).toEqual([])
    expect(wrbFor('sd_stucco_gd').map((l) => l.skuId)).toEqual(['sv-grade-d-paper'])
    expect(wrbFor('sh_gd').map((l) => l.skuId)).toEqual(['sv-grade-d-paper'])

    // 2. surfaces_apply_floor_finish with substrateConcrete=true defaults substrateWood=false (no false TCNA error)
    const floorTool = surfacesAgentTools.tools.find((t) => t.name === 'surfaces_apply_floor_finish')!
    const floorRes = surfacesAgentOperations.surfaces_apply_floor_finish(
      { lvl1: { id: 'lvl1', type: 'level', parentId: null } } as never,
      z.object(floorTool.input).parse({
        jobDomain: 'tiling',
        tileAreaKind: 'floor',
        substrateConcrete: true,
        includeBackerBoard: false,
      }),
      { activeLevelId: 'lvl1' },
    )
    const tileNode = floorRes.changes.create![0]!.node as unknown as Record<string, unknown>
    expect(tileNode.substrateConcrete).toBe(true)
    expect(tileNode.substrateWood).toBe(false)
    const tileAudit = auditSceneSurfaces({
      lvl1: { id: 'lvl1', type: 'level', parentId: null },
      [String(tileNode.id)]: tileNode as unknown as SceneNodeLike,
    })
    expect(tileAudit.findings.some((f) => f.ruleId === 'SRF-TCNA-TILE-BACKER')).toBe(false)

    // 3. Open-cell spray foam + vaporBarrier="poly-6mil" emits ins-vapor-poly-6mil
    const openCell = calcInsulationJob({
      netAreaSqft: 800,
      insulationKind: 'spray-foam-open-cell',
      vaporBarrier: 'poly-6mil',
    })
    expect(openCell.lines.some((l) => l.skuId === 'ins-vapor-poly-6mil')).toBe(true)

    // 4. Roofing underlaymentKind honors high-temp-ice-water on shingles and synthetic on standing-seam metal
    const shingleHighTemp = calcRoofingJob({
      pitchedAreaSqft: 1000,
      roofingKind: 'asphalt-architectural',
      underlaymentKind: 'high-temp-ice-water',
    })
    expect(shingleHighTemp.lines.find((l) => l.ruleId === 'underlayment')?.skuId).toBe('rf-ice-shield')
    const metalSynth = calcRoofingJob({
      pitchedAreaSqft: 1000,
      roofingKind: 'standing-seam-metal',
      underlaymentKind: 'synthetic',
    })
    expect(metalSynth.lines.find((l) => l.ruleId === 'underlayment')?.skuId).toBe('rf-underlay-synth')

    // 5. Concrete-bonded floors omit 6-mil poly vapor barrier
    for (const kind of ['epoxy-garage-floor', 'polished-concrete', 'natural-stone-floor'] as const) {
      const fl = calcFlooringJob({
        netAreaSqft: 400,
        flooringKind: kind,
        substrateConcrete: true,
        includeVaporBarrier: true,
      })
      expect(fl.lines.some((l) => l.ruleId === 'vapor-barrier')).toBe(false)
    }

    // 6. Standalone conical roof fallback emits zero rake drip edge & matches circular eave
    const coneSched = buildSurfacesSchedule({
      lvl1: { id: 'lvl1', type: 'level', parentId: null },
      rf_cone: {
        id: 'rf_cone',
        type: 'surfaces:roof-finish',
        parentId: 'lvl1',
        visible: true,
        roofType: 'conical',
        widthM: 6,
        depthM: 6,
        pitchDeg: 30,
        roofingKind: 'asphalt-architectural',
      },
    })
    const coneJob = coneSched.evaluatedJobs.find((j) => j.nodeId === 'rf_cone' && j.job.domain === 'roofing')!.job
    expect(coneJob.lines.some((l) => l.ruleId === 'drip-edge-rake')).toBe(false)
    expect(coneJob.lines.find((l) => l.ruleId === 'drip-edge-eave')?.driverValue).toBeCloseTo(2 * Math.PI * (6 * 3.28084 / 2), 0)

    // 7. Sequential per-level autopopulate does not duplicate surfaces:assembly
    const twoStory: Record<string, SceneNodeLike> = {
      lvl1: { id: 'lvl1', type: 'level', name: 'L1', parentId: null, elevation: 0, height: 2.74 },
      lvl2: { id: 'lvl2', type: 'level', name: 'L2', parentId: null, elevation: 2.74, height: 2.74 },
      z1: { id: 'z1', type: 'zone', parentId: 'lvl1', name: 'Living', polygon: [[0, 0], [5, 0], [5, 4], [0, 4]] },
      z2: { id: 'z2', type: 'zone', parentId: 'lvl2', name: 'Bedroom', polygon: [[0, 0], [5, 0], [5, 4], [0, 4]] },
    }
    const p1 = planSurfacesAutoPopulate(twoStory, { levelId: 'lvl1' })
    expect(p1.counts.assemblies).toBe(1)
    const afterL1: Record<string, SceneNodeLike> = { ...twoStory }
    for (const c of p1.create) afterL1[String(c.node.id)] = c.node as unknown as SceneNodeLike
    const p2 = planSurfacesAutoPopulate(afterL1, { levelId: 'lvl2' })
    expect(p2.counts.assemblies).toBe(0)

    // 8. roomSchedule prefers specialty wall finish over repaint-only wall & counter-slab audit defaults hasSupportBrackets=true
    const mixRoom = buildSurfacesSchedule({
      lvl1: { id: 'lvl1', type: 'level', parentId: null },
      z1: { id: 'z1', type: 'zone', parentId: 'lvl1', name: 'Study', polygon: [[0, 0], [4, 0], [4, 4], [0, 4]] },
      w_paint: { id: 'w_paint', type: 'surfaces:wall-finish', parentId: 'lvl1', visible: true, start: [0, 0], end: [4, 0], heightM: 2.74, side: 'interior', jobDomain: 'paint', roomName: 'Study' },
      w_panel: { id: 'w_panel', type: 'surfaces:wall-finish', parentId: 'lvl1', visible: true, start: [4, 0], end: [4, 4], heightM: 2.74, side: 'interior', jobDomain: 'wall-paneling', panelingKind: 'shiplap-mdf', roomName: 'Study' },
    })
    expect(mixRoom.roomSchedule[0]!.drywallSpec).toBe('Paneling: shiplap-mdf')
    const defaultBracketAudit = auditSceneSurfaces({
      lvl1: { id: 'lvl1', type: 'level', parentId: null },
      sl1: { id: 'sl1', type: 'surfaces:counter-slab', parentId: 'lvl1', visible: true, slabKind: 'granite-polished', overhangIn: 14 },
    })
    expect(defaultBracketAudit.findings.some((f) => f.ruleId === 'SRF-NSI-SLAB-OVERHANG')).toBe(false)
  })
})
