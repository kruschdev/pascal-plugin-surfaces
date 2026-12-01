import { describe, expect, test } from 'bun:test'
import { Mesh } from 'three'
import { z } from 'zod'
import { surfacesAgentOperations } from '../agent-operations'
import { surfacesAgentTools } from '../agent-tools'
import { SURFACES_CAD_CATALOG } from '../cad/catalog'
import { createSurfacesMaterialPool } from '../cad/materials'
import { buildCounterSlabCad, buildFloorSurfaceCad, buildWallSurfaceCad } from '../cad/surfaces-geometry'
import { surfacesAssemblyRenderDefinition } from '../nodes/assembly'
import { SurfacesFloorFinishNode, surfacesFloorFinishRenderDefinition } from '../nodes/floor-finish'
import {
  surfacesAssemblyParametrics,
  surfacesRoofFinishParametrics,
  surfacesWallFinishParametrics,
} from '../nodes/parametrics'
import { SurfacesWallFinishNode, surfacesWallFinishRenderDefinition } from '../nodes/wall-finish'
import { auditSceneSurfaces } from '../surfaces/audit'
import { planSurfacesAutoPopulate } from '../surfaces/autopopulate'
import {
  calcDrywallJob,
  calcFlooringJob,
  calcPaintJob,
  calcRoofingJob,
  calcStoneVeneerJob,
} from '../surfaces/calculators'
import { extractBuildingSurfaceAnatomy } from '../surfaces/geometry'
import { buildSurfacesBom } from '../surfaces/pricing'
import { buildSurfacesSchedule } from '../surfaces/schedule'
import type { SceneNodeLike } from '../surfaces/tables'

describe('Round 7 /audit-fix Regression Suite (BUG-R7-01..CON-R7-04)', () => {
  test('BUG-R7-01, BUG-R7-02 & BUG-R7-03: mergeOverride preserves base patches; drywall uses SKU coverage; ceiling paint honors finish', () => {
    // BUG-R7-01: partial user rulePatch merges with calculator base patch instead of clobbering skuId/factor
    const thinBrick = calcStoneVeneerJob({
      netAreaSqft: 100,
      veneerKind: 'thin-brick-veneer',
      override: { rulePatches: [{ ruleId: 'stone-flats', unitMaterialUsdOverride: 1.5 }] },
    })
    const flatLine = thinBrick.lines.find((l) => l.ruleId === 'stone-flats')
    expect(flatLine?.skuId).toBe('sv-thin-brick')
    expect(flatLine?.unitMaterialUsd).toBe(1.5)
    expect(flatLine?.quantity).toBeGreaterThanOrEqual(700) // 100 sqft * 7 bricks/sqft + waste

    // BUG-R7-02: ceiling-sag-resistant-5/8 resolves to 48-sqft 4x12 sheet without dividing by 32-sqft default 4x8
    const sag = calcDrywallJob({ netAreaSqft: 320, boardKind: 'ceiling-sag-resistant-5/8' })
    expect(sag.lines.find((l) => l.ruleId === 'sheets')?.skuId).toBe('dw-sheet-sag-4x12')
    expect(sag.sheets).toBe(8) // ceil(320 * 1.1 / 48) = 8 (was 11)
    const sound412 = calcDrywallJob({ netAreaSqft: 320, boardKind: 'soundproof-5/8', sheetSize: '4x12' })
    expect(sound412.lines.find((l) => l.ruleId === 'sheets')?.skuId).toBe('dw-sheet-sound-4x8')
    expect(sound412.sheets).toBe(11) // ceil(320 * 1.1 / 32) = 11 (was 8 undercount)

    // BUG-R7-03 + OPT-R7-02: satin ceiling paint uses interior-latex & 375 sqft/gal; primer-only doesn't double-prime; limewash uses 300 sqft/gal
    const satinCeil = calcPaintJob({ netAreaSqft: 375, isCeiling: true, finish: 'satin', coats: 1 })
    expect(satinCeil.coverageSqftPerGal).toBe(375)
    expect(satinCeil.lines.find((l) => l.ruleId === 'topcoat')?.skuId).toBe('pt-interior-latex')
    const flatCeil = calcPaintJob({ netAreaSqft: 400, isCeiling: true })
    expect(flatCeil.lines.find((l) => l.ruleId === 'topcoat')?.skuId).toBe('pt-ceiling-flat')
    const primerOnly = calcPaintJob({ netAreaSqft: 400, paintType: 'primer-pva' })
    expect(primerOnly.lines.some((l) => l.ruleId === 'primer')).toBe(false)
    const limewash = calcPaintJob({ netAreaSqft: 300, paintType: 'limewash-mineral' })
    expect(limewash.coverageSqftPerGal).toBe(300)
  })

  test('BUG-R7-04, BUG-R7-05 & OPT-R7-02: roofing ice-shield/felt-30/waste override & flooring installMethod coercion', () => {
    // High-temp full-deck ice-shield disables redundant eave/valley strips
    const fullIce = calcRoofingJob({
      pitchedAreaSqft: 1000,
      roofingKind: 'asphalt-architectural',
      underlaymentKind: 'high-temp-ice-water',
      eaveLf: 80,
      valleyLf: 30,
      includeIceShield: true,
    })
    expect(fullIce.lines.filter((l) => l.skuId === 'rf-ice-shield').length).toBe(1)

    // Standing-seam metal with synthetic underlayment injects eave/valley ice-shield in Zone 6A
    const metalSynth = calcRoofingJob({
      pitchedAreaSqft: 1000,
      roofingKind: 'standing-seam-metal',
      underlaymentKind: 'synthetic',
      climateZone: '6A',
      eaveLf: 80,
      includeIceShield: true,
    })
    expect(metalSynth.lines.some((l) => l.ruleId === 'underlayment' && l.skuId === 'rf-underlay-synth')).toBe(true)
    expect(metalSynth.lines.some((l) => l.ruleId === 'ice-shield-eave' && l.skuId === 'rf-ice-shield')).toBe(true)

    // felt-30 uses 200 sqft/roll (2x #15 felt) and override.wastePct flows to squares
    const felt30 = calcRoofingJob({
      pitchedAreaSqft: 1000,
      roofingKind: 'asphalt-architectural',
      underlaymentKind: 'felt-30',
      override: { wastePct: 20 },
    })
    expect(felt30.lines.find((l) => l.ruleId === 'underlayment')?.quantity).toBe(5)
    expect(felt30.squares).toBe(12)

    // BUG-R7-05: default installMethod='nail-down' coerced for epoxy/concrete/natural-stone-floor
    const epoxy = calcFlooringJob({ netAreaSqft: 400, flooringKind: 'epoxy-garage-floor', installMethod: 'nail-down' })
    expect(epoxy.lines.some((l) => l.skuId === 'fl-cleats-box')).toBe(false)
    const stone = calcFlooringJob({ netAreaSqft: 400, flooringKind: 'natural-stone-floor', installMethod: 'nail-down' })
    expect(stone.lines.some((l) => l.skuId === 'fl-cleats-box')).toBe(false)
    expect(stone.lines.some((l) => l.skuId === 'tl-thinset-50lb')).toBe(true)

    // OPT-R7-02: carpet ignores patternMult and flooring effectiveWastePct honors override.wastePct
    const carpetDiag = calcFlooringJob({ netAreaSqft: 200, flooringKind: 'carpet', pattern: 'diagonal', override: { wastePct: 15 } })
    expect(carpetDiag.effectiveWastePct).toBe(15)
  })

  test('BUG-R7-06, BUG-R7-07, BUG-R7-08, OPT-R7-03 & OPT-R7-09: air sealing toggle, hosted roof/wall overrides, exterior tiling, ceiling override dedup & multi-story room isolation', () => {
    const scene: Record<string, SceneNodeLike> = {
      lvl1: { id: 'lvl1', type: 'level', name: 'L1', parentId: null, elevation: 0, height: 2.74 },
      lvl2: { id: 'lvl2', type: 'level', name: 'L2', parentId: null, elevation: 2.74, height: 2.74 },
      w1: { id: 'w1', type: 'wall', parentId: 'lvl1', start: [0, 0], end: [6, 0], height: 2.74 },
      r1: { id: 'r1', type: 'roof', parentId: 'lvl2', width: 10, depth: 8, pitch: 26.57, roofType: 'gable', position: [5, 5.48, 4] },
      z1: { id: 'z1', type: 'zone', parentId: 'lvl1', name: 'Bedroom', polygon: [[0, 0], [4, 0], [4, 4], [0, 4]] },
      z2: { id: 'z2', type: 'zone', parentId: 'lvl2', name: 'Bedroom', polygon: [[0, 0], [4, 0], [4, 4], [0, 4]] },
      asm: {
        id: 'asm',
        type: 'surfaces:assembly',
        parentId: 'lvl1',
        visible: true,
        includeInsulation: true,
        includeAirSealing: false,
        wallInsulationKind: 'fiberglass-batt-r21',
        atticInsulationKind: 'blown-cellulose-r49',
      },
      // Hosted wainscot wall (half height of w1)
      wf_wainscot: {
        id: 'wf_wainscot',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        hostWallId: 'w1',
        start: [0, 0],
        end: [6, 0],
        heightM: 1.2,
        side: 'interior',
        jobDomain: 'drywall',
      },
      // Exterior tiling wall (should NOT fall through to HardiePlank siding)
      wf_ext_tile: {
        id: 'wf_ext_tile',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        start: [0, 2],
        end: [4, 2],
        heightM: 2.4,
        side: 'exterior',
        jobDomain: 'tiling',
        tileMaterial: 'porcelain',
      },
      // Hosted roof with overridden steep 45° pitch
      rf_steep: {
        id: 'rf_steep',
        type: 'surfaces:roof-finish',
        parentId: 'lvl2',
        visible: true,
        hostRoofId: 'r1',
        roofType: 'gable',
        widthM: 10,
        depthM: 8,
        pitchDeg: 45,
        roofingKind: 'asphalt-architectural',
      },
      // Level 1 Bedroom floor (must NOT leak to unassigned Level 2 Bedroom)
      fl_l1: {
        id: 'fl_l1',
        type: 'surfaces:floor-finish',
        parentId: 'lvl1',
        visible: true,
        roomName: 'Bedroom',
        polygon: [[0, 0], [4, 0], [4, 4], [0, 4]],
        jobDomain: 'flooring',
        flooringKind: 'carpet',
      },
      // Ceiling drywall-flat with extraRule must NOT double-bill extraRule on companion paint
      ceil_extra: {
        id: 'ceil_extra',
        type: 'surfaces:floor-finish',
        parentId: 'lvl1',
        visible: true,
        polygon: [[0, 0], [4, 0], [4, 4], [0, 4]],
        jobDomain: 'ceiling',
        ceilingSystem: 'drywall-flat',
        recipeOverride: {
          extraRules: [{ id: 'extra-caulk', skuId: 'pt-caulk-acrylic', role: 'consumable', driver: 'fixed', factor: 2 }],
        },
      },
    }

    const sched = buildSurfacesSchedule(scene)
    // BUG-R7-06: air sealing disabled -> zero acoustic sealant / foam cans / box gaskets
    const wallInsul = sched.evaluatedJobs.find((j) => j.nodeId === 'asm' && j.nodeName.includes('Exterior Wall'))!.job
    expect(wallInsul.lines.some((l) => l.ruleId === 'caulk' || l.ruleId === 'foam-cans' || l.ruleId === 'box-gaskets')).toBe(false)

    // BUG-R7-07: hosted wainscot bills ~1.2m height (~77.5 sqft), not full 2.74m (~177 sqft)
    const wainscotJob = sched.evaluatedJobs.find((j) => j.nodeId === 'wf_wainscot' && j.job.domain === 'drywall')!.job
    expect(wainscotJob.lines.find((l) => l.ruleId === 'sheets')!.driverValue).toBeLessThan(90)
    // Hosted roof with 45° pitch computes sqrt(2) multiplier (~1217 sqft) vs 6:12 (~963 sqft)
    expect(sched.roofSchedule[0]!.pitchedAreaSqft).toBeGreaterThan(1150)

    // BUG-R7-08: exterior tiling emits tiling job (not siding) & ceiling extraRules billed once
    const extTileJob = sched.evaluatedJobs.find((j) => j.nodeId === 'wf_ext_tile')!.job
    expect(extTileJob.domain).toBe('tiling')
    const extraCount = sched.evaluatedJobs
      .filter((j) => j.nodeId === 'ceil_extra')
      .flatMap((j) => j.job.lines)
      .filter((l) => l.ruleId === 'extra-caulk').length
    expect(extraCount).toBe(1)

    // OPT-R7-09: Level 2 unassigned Bedroom does NOT inherit Level 1 Bedroom carpet
    const l2Bed = sched.roomSchedule.find((r) => r.roomId === 'z2')!
    expect(l2Bed.floorSpec).toBe('Unassigned')
  })

  test('BUG-R7-09, BUG-R7-10, BUG-R7-11, BUG-R7-16, OPT-R7-01, OPT-R7-04 & OPT-R7-08: audit side="both", anchored brick, BOM laborRateUsd override, level-scoped clearExisting, multi-story corners & strict MCP IDs', () => {
    // BUG-R7-09 + OPT-R7-04: side='both' siding wall is audited; anchored clay-brick-veneer skips adhered Grade D/weep screed
    const audit = auditSceneSurfaces({
      lvl1: { id: 'lvl1', type: 'level', parentId: null },
      w_both_bad: {
        id: 'w_both_bad',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        side: 'both',
        jobDomain: 'siding',
        includeSheathing: false,
        wrbKind: 'none',
        gradeClearanceIn: 2,
      },
      w_anchored_brick: {
        id: 'w_anchored_brick',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        side: 'exterior',
        jobDomain: 'stone-veneer',
        stoneVeneerKind: 'clay-brick-veneer',
        includeSheathing: true,
        wrbKind: 'tyvek-housewrap',
        includeWeepScreed: false,
        gradeClearanceIn: 4,
      },
    })
    expect(audit.findings.some((f) => f.ruleId === 'SRF-IRC-R602-10-SHEATHING' && f.nodeIds.includes('w_both_bad'))).toBe(true)
    expect(audit.findings.some((f) => f.ruleId === 'SRF-IRC-R703-2-WRB' && f.nodeIds.includes('w_both_bad'))).toBe(true)
    expect(audit.findings.some((f) => f.ruleId === 'SRF-IRC-R703-8-2-GRADE-D' && f.nodeIds.includes('w_anchored_brick'))).toBe(false)
    expect(audit.findings.some((f) => f.ruleId === 'SRF-IRC-R703-8-WEEP-SCREED' && f.nodeIds.includes('w_anchored_brick'))).toBe(false)

    // BUG-R7-10: buildSurfacesBom honors options.laborRateUsd even when pre-built options.schedule is supplied
    const simpleScene: Record<string, SceneNodeLike> = {
      lvl1: { id: 'lvl1', type: 'level', parentId: null },
      w1: { id: 'w1', type: 'surfaces:wall-finish', parentId: 'lvl1', visible: true, start: [0, 0], end: [5, 0], heightM: 2.74, side: 'interior', jobDomain: 'drywall' },
    }
    const sched65 = buildSurfacesSchedule(simpleScene, { laborRateUsd: 65 })
    const bom65 = buildSurfacesBom(simpleScene, { schedule: sched65, laborRateUsd: 65 })
    const bom130 = buildSurfacesBom(simpleScene, { schedule: sched65, laborRateUsd: 130 })
    expect(bom130.subtotalLaborUsd).toBeCloseTo(bom65.subtotalLaborUsd * 2, 1)

    // BUG-R7-11: level-scoped clearExisting preserves root parentId:null surface nodes
    const rootScene: Record<string, SceneNodeLike> = {
      lvl1: { id: 'lvl1', type: 'level', name: 'L1', parentId: null, elevation: 0, height: 2.74 },
      lvl2: { id: 'lvl2', type: 'level', name: 'L2', parentId: null, elevation: 2.74, height: 2.74 },
      z2: { id: 'z2', type: 'zone', parentId: 'lvl2', name: 'Office', polygon: [[0, 0], [4, 0], [4, 4], [0, 4]] },
      root_asm: { id: 'root_asm', type: 'surfaces:assembly', parentId: null, visible: true },
    }
    const lvl2Plan = planSurfacesAutoPopulate(rootScene, { levelId: 'lvl2', clearExisting: true })
    expect(lvl2Plan.deleteIds).not.toContain('root_asm')

    // BUG-R7-16: invalid levelId / hostWallId / hostRoofId refuse instead of silent fallback
    const oneLevel = { lvl1: { id: 'lvl1', type: 'level', name: 'L1', parentId: null } } as never
    expect(() =>
      surfacesAgentOperations.surfaces_autopopulate(oneLevel, { levelId: 'lvl_typo' }, { activeLevelId: 'lvl1' }),
    ).toThrow()
    expect(() =>
      surfacesAgentOperations.surfaces_apply_wall_finish(oneLevel, { hostWallId: 'missing_wall' }, { activeLevelId: 'lvl1' }),
    ).toThrow()
    expect(() =>
      surfacesAgentOperations.surfaces_apply_roof_finish(oneLevel, { hostRoofId: 'missing_roof' }, { activeLevelId: 'lvl1' }),
    ).toThrow()

    // OPT-R7-01: multi-story countWallCorners counts corners per floor (8 on 2-story box) & conical roof uses pi*r^2
    const twoStoryBox: Record<string, SceneNodeLike> = {
      lvl1: { id: 'lvl1', type: 'level', name: 'L1', parentId: null, elevation: 0, height: 2.74 },
      lvl2: { id: 'lvl2', type: 'level', name: 'L2', parentId: null, elevation: 2.74, height: 2.74 },
      w1a: { id: 'w1a', type: 'wall', parentId: 'lvl1', start: [0, 0], end: [6, 0], height: 2.74 },
      w1b: { id: 'w1b', type: 'wall', parentId: 'lvl1', start: [6, 0], end: [6, 6], height: 2.74 },
      w1c: { id: 'w1c', type: 'wall', parentId: 'lvl1', start: [6, 6], end: [0, 6], height: 2.74 },
      w1d: { id: 'w1d', type: 'wall', parentId: 'lvl1', start: [0, 6], end: [0, 0], height: 2.74 },
      w2a: { id: 'w2a', type: 'wall', parentId: 'lvl2', start: [0, 0], end: [6, 0], height: 2.74 },
      w2b: { id: 'w2b', type: 'wall', parentId: 'lvl2', start: [6, 0], end: [6, 6], height: 2.74 },
      w2c: { id: 'w2c', type: 'wall', parentId: 'lvl2', start: [6, 6], end: [0, 6], height: 2.74 },
      w2d: { id: 'w2d', type: 'wall', parentId: 'lvl2', start: [0, 6], end: [0, 0], height: 2.74 },
      r_cone: { id: 'r_cone', type: 'roof', parentId: 'lvl2', width: 6, depth: 6, pitch: 30, roofType: 'conical', position: [3, 5.48, 3] },
    }
    const anat = extractBuildingSurfaceAnatomy(twoStoryBox)
    expect(anat.totalExteriorCorners).toBe(8)
    const cone = anat.roofPlanes.find((r) => r.id === 'r_cone')!
    const expectedConeFlat = Math.PI * (6 * 3.28084 / 2) ** 2
    expect(cone.flatAreaSqft).toBeCloseTo(expectedConeFlat, 0)

    // OPT-R7-08: MaterialRuleInput rejects coverageOverride <= 0
    const defineTool = surfacesAgentTools.tools.find((t) => t.name === 'surfaces_define_recipe')!
    expect(() =>
      z.object(defineTool.input).parse({
        recipeId: 'custom:bad',
        domain: 'paint',
        label: 'Bad',
        rules: [{ id: 'r1', skuId: 'pt-limewash', role: 'primary', driver: 'net-area-sqft', coverageOverride: 0 }],
      }),
    ).toThrow()
  })

  test('BUG-R7-12, BUG-R7-13, BUG-R7-14, OPT-R7-05, OPT-R7-06, CON-R7-01 & CON-R7-02: CAD Z-fighting/sharing, material fallbacks/trim, node schemas & parametrics', () => {
    // BUG-R7-12 + OPT-R7-05: no movable on wall/floor finishes; wall tile enums enforced; floor polygon min(3); assembly geometryKey omits visibleLayers
    expect(surfacesWallFinishRenderDefinition.capabilities?.movable).toBeUndefined()
    expect(surfacesFloorFinishRenderDefinition.capabilities?.movable).toBeUndefined()
    expect(() => SurfacesWallFinishNode.parse({ id: 'srfwl_1', tileMaterial: 'not-a-real-tile' })).toThrow()
    expect(() => SurfacesFloorFinishNode.parse({ id: 'srffl_1', polygon: [[0, 0], [1, 1]] })).toThrow()
    const baseAsm = surfacesAssemblyRenderDefinition.defaults()
    const key1 = surfacesAssemblyRenderDefinition.geometryKey!(baseAsm as never)
    const key2 = surfacesAssemblyRenderDefinition.geometryKey!({
      ...baseAsm,
      visibleLayers: { ...baseAsm.visibleLayers, drywall: false },
    } as never)
    expect(key1).toBe(key2)

    // BUG-R7-13 + OPT-R7-06: mitered-waterfall drop apron sits strictly below y=0; side='both' shares skin BufferGeometry; ceiling tracks elevationY
    const waterfall = buildCounterSlabCad({
      lengthM: 2.4,
      depthM: 0.65,
      thicknessCm: 3,
      slabKind: 'marble-calacatta-honed',
      edgeProfile: 'mitered-waterfall',
    })
    const wfMeshes = waterfall.children.filter((c): c is Mesh => c instanceof Mesh)
    expect(wfMeshes.length).toBe(2)
    expect(wfMeshes[1]!.position.y).toBeLessThan(0)

    const bothWall = buildWallSurfaceCad({
      start: [0, 0],
      end: [4, 0],
      heightM: 2.74,
      side: 'both',
      jobDomain: 'drywall',
      openings: [{ startU: Number.NaN, endU: 1.5, sillYM: Number.NaN, headYM: 2.1 }],
    })
    const wallMeshes: Mesh[] = []
    bothWall.traverse((o) => {
      if (o instanceof Mesh) wallMeshes.push(o)
    })
    expect(wallMeshes.length).toBe(2)
    expect(wallMeshes[0]!.geometry).toBe(wallMeshes[1]!.geometry)

    const raisedCeil = buildFloorSurfaceCad({
      polygon: [[0, 0], [4, 0], [4, 4], [0, 4]],
      elevationY: 0.5,
      ceilingHeightM: 2.7,
      jobDomain: 'ceiling',
      ceilingSystem: 'act-drop-2x2',
    })
    const ceilMesh = raisedCeil.children.find((c): c is Mesh => c instanceof Mesh)!
    expect(ceilMesh.position.y).toBeCloseTo(0.5 + 2.7 - 0.02, 3)

    // BUG-R7-14 + OPT-R7-06: stoneSlabFor/flooringFor fallback safely; paintFor/sidingFor trim whitespace
    const pool = createSurfacesMaterialPool()
    try {
      expect(pool.stoneSlabFor('unknown-stone' as never)).toBeDefined()
      expect(pool.flooringFor('unknown-floor' as never)).toBeDefined()
      const trimmedPaint = pool.paintFor('  #1e3a5f  ', 'satin')
      expect(trimmedPaint.color.getHexString()).toBe('1e3a5f')
    } finally {
      pool.dispose()
    }

    // CON-R7-01: ceiling-act-drop-2x2 builds a single panel distinct from 4-layer cutaway-act-ceiling-plenum
    const actPanel = SURFACES_CAD_CATALOG.find((m) => m.id === 'ceiling-act-drop-2x2')!.build()
    const actCutaway = SURFACES_CAD_CATALOG.find((m) => m.id === 'cutaway-act-ceiling-plenum')!.build()
    expect(actPanel.children.length).toBe(1)
    expect(actCutaway.children.length).toBe(4)

    // CON-R7-02: expanded parametrics expose assembly, wall, and roof fields
    const asmKeys = surfacesAssemblyParametrics.groups.flatMap((g) => g.fields.map((f) => String(f.key)))
    expect(asmKeys).toEqual(expect.arrayContaining(['drywallFinishLevel', 'paintTier']))
    const wallKeys = surfacesWallFinishParametrics.groups.flatMap((g) => g.fields.map((f) => String(f.key)))
    expect(wallKeys).toEqual(expect.arrayContaining(['side', 'drywallSheetSize', 'studSpacing', 'paintTier', 'tileSize']))
    const roofKeys = surfacesRoofFinishParametrics.groups.flatMap((g) => g.fields.map((f) => String(f.key)))
    expect(roofKeys).toEqual(expect.arrayContaining(['roofType', 'widthM', 'depthM']))
  })

  test('Phase 4 Re-Audit (R7-P4-01..07): custom floor recipe keeps ceiling/trim, wall tiling honors includeBackerBoard/faceCount, metal ice-shield respects disabled patch & pool-waterline wall skips backer error', () => {
    // R7-P4-01: custom floor recipe still emits ceiling drywall/paint and trim package
    const customFloorScene: Record<string, SceneNodeLike> = {
      lvl1: { id: 'lvl1', type: 'level', name: 'L1', parentId: null, elevation: 0, height: 2.74 },
      asm: {
        id: 'asm',
        type: 'surfaces:assembly',
        parentId: 'lvl1',
        visible: true,
        customRecipes: {
          'custom:terrazzo-floor': {
            id: 'custom:terrazzo-floor',
            domain: 'flooring',
            substrate: 'floor',
            label: 'Artisan Terrazzo',
            description: 'Custom terrazzo floor',
            defaultWastePct: 10,
            layers: [],
            rules: [{ id: 'tile', skuId: 'tl-terrazzo', role: 'primary', driver: 'net-area-sqft', applyWaste: true }],
          },
        },
      },
      fl_custom: {
        id: 'fl_custom',
        type: 'surfaces:floor-finish',
        parentId: 'lvl1',
        visible: true,
        roomName: 'Foyer',
        polygon: [[0, 0], [4, 0], [4, 4], [0, 4]],
        jobDomain: 'flooring',
        customRecipeId: 'custom:terrazzo-floor',
        includeCeilingDrywall: true,
        includeTrimPackage: true,
      },
      // R7-P4-02: exterior wall tiling honors includeBackerBoard=false
      w_ext_tile_nobacker: {
        id: 'w_ext_tile_nobacker',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        start: [0, 0],
        end: [4, 0],
        heightM: 2.4,
        side: 'exterior',
        jobDomain: 'tiling',
        tileMaterial: 'porcelain',
        includeBackerBoard: false,
      },
    }
    const sched = buildSurfacesSchedule(customFloorScene)
    const flJobs = sched.evaluatedJobs.filter((j) => j.nodeId === 'fl_custom')
    expect(flJobs.some((j) => j.job.recipeId === 'custom:terrazzo-floor')).toBe(true)
    expect(flJobs.some((j) => j.nodeName.includes('Ceiling Drywall'))).toBe(true)
    expect(flJobs.some((j) => j.nodeName.includes('Interior Trim'))).toBe(true)
    const tileJob = sched.evaluatedJobs.find((j) => j.nodeId === 'w_ext_tile_nobacker')!.job
    expect(tileJob.lines.some((l) => l.ruleId === 'cement-board')).toBe(false)

    // R7-P4-03: metal roof synthetic underlayment skips injected ice-shield-eave when user disables it
    const metalDisabled = calcRoofingJob({
      pitchedAreaSqft: 1000,
      roofingKind: 'standing-seam-metal',
      underlaymentKind: 'synthetic',
      climateZone: '6A',
      eaveLf: 80,
      includeIceShield: true,
      override: { rulePatches: [{ ruleId: 'ice-shield-eave', disabled: true }] },
    })
    expect(metalDisabled.lines.some((l) => l.ruleId === 'ice-shield-eave')).toBe(false)

    // R7-P4-04: pool-waterline wall-finish skips SRF-TCNA-TILE-BACKER
    const poolWallAudit = auditSceneSurfaces({
      lvl1: { id: 'lvl1', type: 'level', parentId: null },
      w_pool: {
        id: 'w_pool',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        side: 'interior',
        jobDomain: 'tiling',
        tileAreaKind: 'pool-waterline',
        tileMaterial: 'glass-mosaic',
        groutKind: 'epoxy',
        includeWaterproofing: true,
        includeBackerBoard: false,
      },
    })
    expect(poolWallAudit.findings.some((f) => f.ruleId === 'SRF-TCNA-TILE-BACKER')).toBe(false)
  })
})
