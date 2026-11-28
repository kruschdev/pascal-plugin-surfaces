import { describe, expect, test } from 'bun:test'
import type { AnyNode } from '@pascal-app/core'
import { Box3, Mesh } from 'three'
import { z } from 'zod'
import { surfacesAgentOperations } from '../agent-operations'
import { surfacesAgentTools } from '../agent-tools'
import { buildFloorSurfaceCad, buildRoofSurfaceCad, buildWallSurfaceCad, getCutawayLegend } from '../cad/surfaces-geometry'
import { buildSurfacesCounterSlabGeometry, SurfacesCounterSlabNode } from '../nodes/counter-slab'
import { surfacesFloorFinishRenderDefinition } from '../nodes/floor-finish'
import { surfacesFloorFinishParametrics, surfacesWallFinishParametrics } from '../nodes/parametrics'
import { buildSurfacesRoofFinishGeometry, SurfacesRoofFinishNode } from '../nodes/roof-finish'
import { surfacesWallFinishRenderDefinition } from '../nodes/wall-finish'
import { auditSceneSurfaces } from '../surfaces/audit'
import { planSurfacesAutoPopulate } from '../surfaces/autopopulate'
import {
  calcCeilingJob,
  calcDeckingJob,
  calcPlasterJob,
  calcSoffitFasciaJob,
  calcTilingJob,
  calcTrimMoldingJob,
  calcWallPanelingJob,
} from '../surfaces/calculators'
import { BUILTIN_SURFACE_RECIPES, evaluateSurfaceJob } from '../surfaces/recipes'
import { buildSurfacesSchedule } from '../surfaces/schedule'
import { DOMAIN_COLORS } from '../surfaces/tables'

function baseScene(): Record<string, AnyNode> {
  return {
    lvl_1: { object: 'node', id: 'lvl_1', type: 'level', parentId: null, visible: true, metadata: {}, name: 'Level 1' },
  } as unknown as Record<string, AnyNode>
}

describe('Gemini 4 Carbon Round 4 Audit Fixes (15-Domain Expansion)', () => {
  test('BUG-C1 & OPT-C2: trim molding emits pt-trim-enamel, handles casing-only jobs, scales luxury consumables, and differentiates modern-minimal', () => {
    const craftsman = calcTrimMoldingJob({ perimeterLf: 60, openingPerimeterLf: 40, trimPackage: 'craftsman-square' })
    const enamel = craftsman.lines.find((l) => l.skuId === 'pt-trim-enamel')
    expect(enamel).toBeDefined()
    expect(enamel!.quantity).toBeGreaterThanOrEqual(1)

    const casingOnly = calcTrimMoldingJob({ perimeterLf: 0, openingPerimeterLf: 42, trimPackage: 'builder-colonial' })
    expect(casingOnly.lines.some((l) => l.skuId === 'tr-casing-350')).toBe(true)
    expect(casingOnly.lines.some((l) => l.skuId === 'tr-finish-nails')).toBe(true)
    expect(casingOnly.lines.some((l) => l.skuId === 'tr-wood-filler')).toBe(true)
    expect(casingOnly.lines.some((l) => l.skuId === 'pt-trim-enamel')).toBe(true)

    const builder = calcTrimMoldingJob({ perimeterLf: 60, openingPerimeterLf: 20, trimPackage: 'builder-colonial' })
    const modern = calcTrimMoldingJob({ perimeterLf: 60, openingPerimeterLf: 20, trimPackage: 'modern-minimal' })
    expect(modern.lines.some((l) => l.skuId === 'tr-baseboard-modern')).toBe(true)
    expect(builder.lines.some((l) => l.skuId === 'tr-baseboard-525')).toBe(true)
    expect(modern.totalUsd).not.toBe(builder.totalUsd)

    const luxury = calcTrimMoldingJob({ perimeterLf: 100, openingPerimeterLf: 40, trimPackage: 'luxury-crown-wainscot' })
    const builderNails = builder.lines.find((l) => l.skuId === 'tr-finish-nails')!
    const luxuryNails = luxury.lines.find((l) => l.skuId === 'tr-finish-nails')!
    expect(luxuryNails.driverValue).toBeGreaterThan(builderNails.driverValue)
  })

  test('BUG-C2 & OPT-C6: shiplap/slat adhesive uses 1 tube per 40/33 sqft (not 4x under-count), shiplap omits chair rail, acoustic slats use screws, wallpaper uses stainblock sizing', () => {
    const shiplap = calcWallPanelingJob({ netAreaSqft: 200, panelingKind: 'shiplap-mdf' })
    const adh = shiplap.lines.find((l) => l.skuId === 'sh-subfloor-adhesive')!
    expect(adh.quantity).toBe(5) // 200 * 0.025 / 1 = 5 tubes (not 2)
    expect(shiplap.lines.some((l) => l.skuId === 'tr-chair-rail')).toBe(false)

    const beadboard = calcWallPanelingJob({ netAreaSqft: 200, panelingKind: 'beadboard-wainscoting' })
    expect(beadboard.lines.some((l) => l.skuId === 'tr-chair-rail')).toBe(true)

    const slat = calcWallPanelingJob({ netAreaSqft: 200, panelingKind: 'acoustic-wood-slat' })
    expect(slat.lines.find((l) => l.skuId === 'sh-subfloor-adhesive')!.quantity).toBe(6)
    expect(slat.lines.some((l) => l.skuId === 'wp-slat-screws')).toBe(true)
    expect(slat.lines.some((l) => l.skuId === 'wp-brad-nails')).toBe(false)

    const wallpaper = calcWallPanelingJob({ netAreaSqft: 200, panelingKind: 'wallpaper-vinyl' })
    expect(wallpaper.lines.some((l) => l.skuId === 'pt-primer-stainblock')).toBe(true)
  })

  test('BUG-C3 & BUG-C4: act-drop-2x4 uses half the cross-tee density of 2x2; drywall-flat routes to ceiling gypsum board instead of ACT grid', () => {
    const act2x2 = calcCeilingJob({ netAreaSqft: 400, ceilingSystem: 'act-drop-2x2', perimeterLf: 80 })
    const act2x4 = calcCeilingJob({ netAreaSqft: 400, ceilingSystem: 'act-drop-2x4', perimeterLf: 80 })
    const tees2x2 = act2x2.lines.find((l) => l.ruleId === 'cross-tees')!.quantity
    const tees2x4 = act2x4.lines.find((l) => l.ruleId === 'cross-tees')!.quantity
    expect(tees2x4).toBeLessThan(tees2x2)
    expect(tees2x4).toBeCloseTo(tees2x2 / 2, 0)

    const flat = calcCeilingJob({ netAreaSqft: 300, ceilingSystem: 'drywall-flat', perimeterLf: 70 })
    expect(flat.domain).toBe('ceiling')
    expect(flat.lines.some((l) => l.skuId === 'cl-act-tile-2x2')).toBe(false)
    expect(flat.lines.some((l) => l.skuId === 'dw-sheet-sag-4x12')).toBe(true)
  })

  test('BUG-C5: zero, negative, and NaN area inputs produce zero phantom BOM lines and finite totals', () => {
    for (const badArea of [0, -50, Number.NaN]) {
      const p = calcWallPanelingJob({ netAreaSqft: badArea, panelingKind: 'frp-wet-wall' })
      expect(p.lines).toHaveLength(0)
      expect(p.totalUsd).toBe(0)
      expect(p.netAreaSqft).toBe(0)

      const c = calcCeilingJob({ netAreaSqft: badArea, ceilingSystem: 'act-drop-2x2' })
      expect(c.lines).toHaveLength(0)
      expect(c.totalUsd).toBe(0)

      const d = calcDeckingJob({ netAreaSqft: badArea, deckingKind: 'waterproof-deck-membrane' })
      expect(d.lines).toHaveLength(0)
      expect(d.totalUsd).toBe(0)
    }

    const nanEval = evaluateSurfaceJob({
      recipe: BUILTIN_SURFACE_RECIPES['plaster:venetian-lime']!,
      metrics: { netAreaSqft: Number.NaN },
    })
    expect(Number.isFinite(nanEval.totalUsd)).toBe(true)
    expect(nanEval.totalUsd).toBe(0)
  })

  test('OPT-C3, OPT-C4, OPT-C5 & CON-C5: gypsum veneer omits lime wax; waterproof deck membrane includes adhesive/drip/sealant; cedar soffit is vented decking SKU & clamps negatives', () => {
    const gypsum = calcPlasterJob({ netAreaSqft: 200, plasterKind: 'gypsum-veneer-plaster' })
    expect(gypsum.lines.some((l) => l.ruleId === 'sealer')).toBe(false)

    const lime = calcPlasterJob({ netAreaSqft: 200, plasterKind: 'venetian-lime-plaster' })
    expect(lime.lines.some((l) => l.skuId === 'pl-sealer-wax')).toBe(true)

    const micro = calcPlasterJob({ netAreaSqft: 200, plasterKind: 'microcement-seamless' })
    expect(micro.lines.some((l) => l.skuId === 'pl-sealer-poly-2k')).toBe(true)

    const memb = calcDeckingJob({ netAreaSqft: 250, deckingKind: 'waterproof-deck-membrane', perimeterLf: 64 })
    expect(memb.lines.some((l) => l.skuId === 'dk-waterproof-membrane')).toBe(true)
    expect(memb.lines.some((l) => l.skuId === 'dk-membrane-adhesive')).toBe(true)
    expect(memb.lines.some((l) => l.skuId === 'rf-drip-edge')).toBe(true)
    expect(memb.lines.some((l) => l.skuId === 'tl-silicone-caulk')).toBe(true)

    const cedarSoffit = calcSoffitFasciaJob({ eaveLf: 80, rakeLf: 40, soffitFasciaKind: 'cedar-tg-soffit' })
    const soffitLine = cedarSoffit.lines.find((l) => l.ruleId === 'soffit')!
    expect(soffitLine.skuId).toBe('sf-vented-cedar')
    expect(soffitLine.domain).toBe('decking')
    expect(cedarSoffit.lines.some((l) => l.ruleId === 'j-channel-rake')).toBe(true)

    const negSoffit = calcSoffitFasciaJob({ eaveLf: -20, overhangFt: -2 })
    expect(negSoffit.netAreaSqft).toBe(0)
    expect(negSoffit.totalUsd).toBe(0)
  })

  test('BUG-C6 & BUG-C7: Zod schemas leave includeCeilingDrywall/includeSoffitFascia optional and support jobDomain="ceiling" without hardwood floor BOM pollution', () => {
    const tools = surfacesAgentTools.tools
    const floorTool = tools.find((t) => t.name === 'surfaces_apply_floor_finish')!
    const roofTool = tools.find((t) => t.name === 'surfaces_apply_roof_finish')!
    const deckParsed = z
      .object(floorTool.input as z.ZodRawShape)
      .parse({ jobDomain: 'decking', roomName: 'Back Deck' }) as Record<string, unknown>
    expect(deckParsed.includeCeilingDrywall).toBeUndefined()

    const deckOp = surfacesAgentOperations.surfaces_apply_floor_finish(baseScene(), deckParsed, { activeLevelId: 'lvl_1' })
    const deckNode = deckOp.changes.create![0]!.node as unknown as Record<string, unknown>
    expect(deckNode.includeCeilingDrywall).toBe(false)

    const flatRoofParsed = z
      .object(roofTool.input as z.ZodRawShape)
      .parse({ roofType: 'flat', roofingKind: 'tpo-flat-membrane' }) as Record<string, unknown>
    expect(flatRoofParsed.includeSoffitFascia).toBeUndefined()
    const roofOp = surfacesAgentOperations.surfaces_apply_roof_finish(baseScene(), flatRoofParsed, { activeLevelId: 'lvl_1' })
    const roofNode = roofOp.changes.create![0]!.node as unknown as Record<string, unknown>
    expect(roofNode.includeSoffitFascia).toBe(false)
    expect(roofNode.hasSoffitIntake).toBe(false)

    const ceilParsed = z
      .object(floorTool.input as z.ZodRawShape)
      .parse({ jobDomain: 'ceiling', roomName: 'Office', ceilingSystem: 'act-drop-2x2' }) as Record<string, unknown>
    const ceilOp = surfacesAgentOperations.surfaces_apply_floor_finish(baseScene(), ceilParsed, { activeLevelId: 'lvl_1' })
    const ceilNode = ceilOp.changes.create![0]!.node as unknown as Record<string, unknown>
    const sched = buildSurfacesSchedule({ lvl_1: baseScene().lvl_1!, [String(ceilNode.id)]: ceilNode } as never)
    expect(sched.summary.totalFloorSqft).toBe(0)
    expect(sched.evaluatedJobs.some((j) => j.job.domain === 'flooring')).toBe(false)
    expect(sched.evaluatedJobs.some((j) => j.job.domain === 'ceiling')).toBe(true)
  })

  test('BUG-C8, BUG-C9, BUG-C10, BUG-C13 & OPT-C1: parametrics expose jobDomain, wall geometryKey tracks paneling/plaster, trim CAD builds moldings (not full wall slab), and floorplan colors new domains', () => {
    const wallFields = surfacesWallFinishParametrics.groups[0]!.fields.map((f) => f.key)
    const floorFields = surfacesFloorFinishParametrics.groups[0]!.fields.map((f) => f.key)
    expect(wallFields).toContain('jobDomain')
    expect(floorFields).toContain('jobDomain')

    const baseWall = surfacesWallFinishRenderDefinition.defaults()
    const k1 = surfacesWallFinishRenderDefinition.geometryKey!({ ...baseWall, jobDomain: 'wall-paneling', panelingKind: 'shiplap-mdf' } as never)
    const k2 = surfacesWallFinishRenderDefinition.geometryKey!({ ...baseWall, jobDomain: 'wall-paneling', panelingKind: 'acoustic-wood-slat' } as never)
    expect(k1).not.toBe(k2)

    const trimGroup = buildWallSurfaceCad({
      start: [0, 0],
      end: [4, 0],
      heightM: 2.7432,
      side: 'interior',
      jobDomain: 'trim',
      trimPackage: 'craftsman-square',
      openings: [{ startU: 1.5, endU: 2.4, sillYM: 0, headYM: 2.05 }],
    })
    const meshes: Mesh[] = []
    trimGroup.traverse((o) => {
      if (o instanceof Mesh) meshes.push(o)
    })
    // Baseboard split into 2 spans + crown + head/left/right door casing = 6 trim meshes, none full-height 2.74m slab
    expect(meshes.length).toBeGreaterThanOrEqual(5)
    for (const m of meshes) {
      const box = new Box3().setFromObject(m)
      expect(box.max.y - box.min.y).toBeLessThan(2.5)
    }

    // Ceiling node builds elevated ceiling slab near ceilingHeightM
    const ceilCad = buildFloorSurfaceCad({
      polygon: [[0, 0], [4, 0], [4, 4], [0, 4]],
      elevationY: 0.015,
      ceilingHeightM: 2.7432,
      jobDomain: 'ceiling',
      ceilingSystem: 'act-drop-2x2',
    })
    const ceilBox = new Box3().setFromObject(ceilCad)
    expect(ceilBox.min.y).toBeGreaterThan(2.5)

    // Shed & conical roof build cleanly
    expect(buildRoofSurfaceCad({ roofType: 'shed', widthM: 4, depthM: 3, pitchDeg: 18, roofingKind: 'natural-slate' }).children.length).toBe(1)
    expect(buildRoofSurfaceCad({ roofType: 'conical', widthM: 4, depthM: 4, pitchDeg: 30, roofingKind: 'standing-seam-metal' }).children.length).toBe(1)

    // 2D floorplan gives decking and ceiling distinct strokes
    const baseFloor = surfacesFloorFinishRenderDefinition.defaults()
    const deckFp = surfacesFloorFinishRenderDefinition.floorplan!({ ...baseFloor, jobDomain: 'decking' } as never, {} as never)
    const ceilFp = surfacesFloorFinishRenderDefinition.floorplan!({ ...baseFloor, jobDomain: 'ceiling' } as never, {} as never)
    expect(JSON.stringify(deckFp)).toContain('#92400e')
    expect(JSON.stringify(ceilFp)).toContain('#64748b')
  })

  test('BUG-C11 & BUG-C12: non-floor tileAreaKind does not duplicate ceilings; FRP/tadelakt wet walls do not false-positive drywall errors; garage ceiling Type X cannot be bypassed; soffit intake ties to includeSoffitFascia', () => {
    const scene = {
      ...baseScene(),
      fl_bath: {
        id: 'fl_bath',
        type: 'surfaces:floor-finish',
        roomName: 'Bath',
        roomKind: 'bathroom',
        jobDomain: 'tiling',
        tileAreaKind: 'floor',
        polygon: [[0, 0], [3, 0], [3, 3], [0, 3]],
        includeCeilingDrywall: true,
        includeWaterproofing: true,
      },
      fl_tub: {
        id: 'fl_tub',
        type: 'surfaces:floor-finish',
        roomName: 'Bath',
        roomKind: 'bathroom',
        jobDomain: 'tiling',
        tileAreaKind: 'tub-surround',
        polygon: [[0, 0], [2, 0], [2, 2], [0, 2]],
        includeCeilingDrywall: true,
        includeTrimPackage: true,
        includeWaterproofing: true,
      },
      wl_frp: {
        id: 'wl_frp',
        type: 'surfaces:wall-finish',
        side: 'interior',
        roomName: 'Bath',
        roomKind: 'bathroom',
        jobDomain: 'wall-paneling',
        panelingKind: 'frp-wet-wall',
        drywallBoard: 'standard-1/2',
        includePaint: true,
        paintFinish: 'flat',
      },
      wl_tadelakt: {
        id: 'wl_tadelakt',
        type: 'surfaces:wall-finish',
        side: 'interior',
        roomName: 'Bath',
        roomKind: 'bathroom',
        jobDomain: 'plaster',
        plasterKind: 'tadelakt-waterproof',
        drywallBoard: 'standard-1/2',
      },
      wl_grass: {
        id: 'wl_grass',
        type: 'surfaces:wall-finish',
        side: 'interior',
        roomName: 'Bath',
        roomKind: 'bathroom',
        jobDomain: 'wall-paneling',
        panelingKind: 'wallpaper-grasscloth',
      },
      fl_garage_bad: {
        id: 'fl_garage_bad',
        type: 'surfaces:floor-finish',
        roomName: 'Garage',
        roomKind: 'garage',
        jobDomain: 'flooring',
        flooringKind: 'epoxy-garage-floor',
        polygon: [[0, 0], [6, 0], [6, 6], [0, 6]],
        includeCeilingDrywall: false,
      },
      rf_no_soffit: {
        id: 'rf_no_soffit',
        type: 'surfaces:roof-finish',
        roofType: 'gable',
        pitchDeg: 26,
        roofingKind: 'asphalt-architectural',
        includeRidgeVent: true,
        hasSoffitIntake: true,
        includeSoffitFascia: false,
      },
    }

    const sched = buildSurfacesSchedule(scene as never)
    // Only fl_bath (3x3m = 96.88 sqft) + fl_garage_bad (6x6m = 387.5 sqft) = 484.38 sqft counted; fl_tub excluded!
    expect(sched.summary.totalFloorSqft).toBeCloseTo(484.38, 0)
    const ceilJobs = sched.evaluatedJobs.filter((j) => j.nodeName.includes('Ceiling Drywall'))
    expect(ceilJobs).toHaveLength(1)

    const audit = auditSceneSurfaces(scene as never)
    expect(audit.findings.some((f) => f.ruleId === 'SRF-IRC-R702-3-7-MOISTURE-BOARD')).toBe(false)
    expect(audit.findings.some((f) => f.ruleId === 'SRF-SSPC-WET-PAINT-SHEEN')).toBe(false)
    expect(audit.findings.some((f) => f.ruleId === 'SRF-AWI-WET-PANELING')).toBe(true)
    expect(audit.findings.some((f) => f.ruleId === 'SRF-IRC-R302-6-GARAGE-CEILING')).toBe(true)
    expect(audit.findings.some((f) => f.ruleId === 'SRF-IRC-R806-VENT-BALANCE')).toBe(true)
  })

  test('CON-C1 & CON-C2: trim domain color is legible mid-tone and cutaway legends match CAD layers', () => {
    expect(DOMAIN_COLORS.trim).not.toBe('#f8fafc')
    expect(getCutawayLegend('act-ceiling-plenum')).toHaveLength(4)
    expect(getCutawayLegend('exterior-deck-stack')).toHaveLength(4)
  })

  test('Live Pascal house fixes: pool surfaces stay hollow with plaster/tile/coping BOM, walls preserve thickness, slabs stay local-space', () => {
    const poolJob = calcTilingJob({
      netAreaSqft: 320,
      perimeterLf: 76,
      tileMaterial: 'glass-mosaic',
      areaKind: 'pool-waterline',
    })
    expect(poolJob.recipeId).toBe('tiling:pool-surfaces')
    expect(poolJob.lines.some((l) => l.skuId === 'tl-pool-plaster-pebble')).toBe(true)
    expect(poolJob.lines.some((l) => l.skuId === 'tl-pool-waterline-glass')).toBe(true)
    expect(poolJob.lines.some((l) => l.skuId === 'tl-pool-coping-travertine')).toBe(true)

    const poolCad = buildFloorSurfaceCad({
      polygon: [[0, 0], [6, 0], [6, 3], [0, 3]],
      elevationY: 0.015,
      jobDomain: 'tiling',
      tileMaterial: 'glass-mosaic',
      tileAreaKind: 'pool-waterline',
    })
    expect(poolCad.name).toBe('surfaces-pool-finish-cad')
    // 4 edges × (1 coping + 1 waterline tile band) = 8 perimeter meshes, zero solid lid mesh
    expect(poolCad.children.length).toBe(8)

    const sceneWithPoolAndThickWall: Record<string, unknown> = {
      lvl_1: { id: 'lvl_1', type: 'level', name: 'Main floor' },
      w1: { id: 'w1', type: 'wall', parentId: 'lvl_1', start: [0, 0], end: [6, 0], height: 2.5, thickness: 0.2 },
      w2: { id: 'w2', type: 'wall', parentId: 'lvl_1', start: [6, 0], end: [6, 5], height: 2.5, thickness: 0.2 },
      w3: { id: 'w3', type: 'wall', parentId: 'lvl_1', start: [6, 5], end: [0, 5], height: 2.5, thickness: 0.2 },
      w4: { id: 'w4', type: 'wall', parentId: 'lvl_1', start: [0, 5], end: [0, 0], height: 2.5, thickness: 0.2 },
      z_pool: {
        id: 'z_pool',
        type: 'zone',
        parentId: 'lvl_1',
        name: 'Pool',
        polygon: [[8, 0], [14, 0], [14, 3], [8, 3]],
      },
    }
    const plan = planSurfacesAutoPopulate(sceneWithPoolAndThickWall as never, {
      levelId: 'lvl_1',
      exteriorSiding: 'brick-veneer',
    })
    const extWallNodes = plan.create.filter(
      (c) => c.node.type === 'surfaces:wall-finish' && c.node.side === 'exterior',
    )
    expect(extWallNodes.length).toBeGreaterThan(0)
    for (const w of extWallNodes) {
      expect(w.node.wallThicknessM).toBeCloseTo(0.2, 4)
      if (w.node.jobDomain === 'siding') {
        expect(w.node.colorHex).toBeUndefined()
      }
    }
    const poolNode = plan.create.find((c) => c.node.roomName === 'Pool')
    expect(poolNode).toBeDefined()
    expect(poolNode?.node.jobDomain).toBe('tiling')
    expect(poolNode?.node.tileAreaKind).toBe('pool-waterline')

    // Local-space check: ParametricNodeRenderer applies node.position/rotation; geometry must not double-offset
    const slabNode = SurfacesCounterSlabNode.parse({ position: [-9.25, 0.914, -5.5], rotation: 1.57 })
    const slabGroup = buildSurfacesCounterSlabGeometry(slabNode, {} as never)
    expect(slabGroup.children[0]!.position.x).toBe(0)
    expect(slabGroup.children[0]!.position.z).toBe(0)

    const roofNode = SurfacesRoofFinishNode.parse({ position: [5, 3, -4], rotation: 0.5 })
    const roofGroup = buildSurfacesRoofFinishGeometry(roofNode, {} as never)
    expect(roofGroup.children[0]!.position.x).toBe(0)
    expect(roofGroup.children[0]!.position.z).toBe(0)
  })
})
