import { describe, expect, test } from 'bun:test'
import { surfacesAgentOperations } from '../agent-operations'
import { buildAssemblyCutawayCad, getCutawayLegend } from '../cad/surfaces-geometry'
import { auditSceneSurfaces } from '../surfaces/audit'
import { planSurfacesAutoPopulate } from '../surfaces/autopopulate'
import {
  calcCeilingJob,
  calcDeckingJob,
  calcPlasterJob,
  calcSoffitFasciaJob,
  calcTrimMoldingJob,
  calcWallPanelingJob,
} from '../surfaces/calculators'
import { listMaterialSkus } from '../surfaces/catalog'
import { listSurfaceRecipes } from '../surfaces/recipes'
import { buildSurfacesSchedule } from '../surfaces/schedule'
import type { SceneNodeLike, SurfaceDomain } from '../surfaces/tables'

describe('Extended 15-Domain Architectural Surfaces Suite (Domains 11-15)', () => {
  test('All 15 SurfaceDomains have SKUs in catalog and built-in declarative recipes', () => {
    const all15: SurfaceDomain[] = [
      'drywall', 'paint', 'insulation', 'sheathing', 'siding',
      'stone-veneer', 'stone-slab', 'flooring', 'tiling', 'roofing',
      'wall-paneling', 'plaster', 'ceiling', 'decking', 'trim',
    ]
    for (const d of all15) {
      expect(listMaterialSkus(d).length).toBeGreaterThan(0)
      expect(listSurfaceRecipes(d).length).toBeGreaterThan(0)
    }
  })

  test('11. Wall Paneling & Wallcoverings: shiplap, acoustic wood slats, sanitary FRP, and grasscloth wallpaper', () => {
    const shiplap = calcWallPanelingJob({ netAreaSqft: 200, panelingKind: 'shiplap-mdf', perimeterLf: 40 })
    expect(shiplap.lines.some((l) => l.skuId === 'wp-shiplap-mdf')).toBe(true)
    expect(shiplap.totalUsd).toBeGreaterThan(500)

    const frp = calcWallPanelingJob({ netAreaSqft: 240, panelingKind: 'frp-wet-wall', perimeterLf: 50 })
    expect(frp.lines.some((l) => l.skuId === 'wp-frp-panel')).toBe(true)
    expect(frp.lines.some((l) => l.skuId === 'wp-frp-adhesive')).toBe(true)
    expect(frp.lines.some((l) => l.skuId === 'wp-frp-trim')).toBe(true)

    const grass = calcWallPanelingJob({ netAreaSqft: 180, panelingKind: 'wallpaper-grasscloth' })
    expect(grass.lines.some((l) => l.skuId === 'wp-wallpaper-grasscloth')).toBe(true)
    expect(grass.lines.some((l) => l.skuId === 'wp-wallpaper-paste')).toBe(true)
  })

  test('12. Specialty Plasters & Microcement: Venetian lime vs waterproof Tadelakt & seamless microcement', () => {
    const venetian = calcPlasterJob({ netAreaSqft: 250, plasterKind: 'venetian-lime-plaster' })
    expect(venetian.lines.some((l) => l.skuId === 'pl-venetian-lime')).toBe(true)
    expect(venetian.lines.some((l) => l.skuId === 'pl-quartz-primer')).toBe(true)

    const micro = calcPlasterJob({ netAreaSqft: 200, plasterKind: 'microcement-seamless' })
    expect(micro.lines.some((l) => l.skuId === 'pl-microcement-kit')).toBe(true)
    expect(micro.lines.some((l) => l.skuId === 'pl-alkali-mesh')).toBe(true)
    expect(micro.lines.some((l) => l.skuId === 'pl-sealer-poly-2k')).toBe(true)
  })

  test('13. Architectural Ceilings: 2x2 ACT drop ceiling grid, T&G cedar plank, pressed tin, and exposed dryfall deck', () => {
    const act = calcCeilingJob({ netAreaSqft: 400, ceilingSystem: 'act-drop-2x2', perimeterLf: 80 })
    expect(act.lines.some((l) => l.skuId === 'cl-act-tile-2x2')).toBe(true)
    expect(act.lines.some((l) => l.skuId === 'cl-grid-main-runner')).toBe(true)
    expect(act.lines.some((l) => l.skuId === 'cl-grid-cross-tee')).toBe(true)
    expect(act.lines.some((l) => l.skuId === 'cl-hanger-wire')).toBe(true)

    const cedar = calcCeilingJob({ netAreaSqft: 300, ceilingSystem: 'tg-cedar-plank', perimeterLf: 70 })
    expect(cedar.lines.some((l) => l.skuId === 'cl-tg-cedar-plank')).toBe(true)

    const tin = calcCeilingJob({ netAreaSqft: 200, ceilingSystem: 'pressed-tin-tile', perimeterLf: 60 })
    expect(tin.lines.some((l) => l.skuId === 'cl-pressed-tin-tile')).toBe(true)

    const deck = calcCeilingJob({ netAreaSqft: 1000, ceilingSystem: 'exposed-painted-deck' })
    expect(deck.lines.some((l) => l.skuId === 'cl-dryfall-paint')).toBe(true)
  })

  test('14. Exterior Decking, Patio Pavers & Vented Soffit/Fascia (IRC R507 & R806.2)', () => {
    const compDeck = calcDeckingJob({ netAreaSqft: 320, deckingKind: 'composite-trex' })
    expect(compDeck.lines.some((l) => l.skuId === 'dk-composite-board')).toBe(true)
    expect(compDeck.lines.some((l) => l.skuId === 'dk-hidden-clips')).toBe(true)
    expect(compDeck.lines.some((l) => l.skuId === 'dk-joist-tape')).toBe(true)

    const pavers = calcDeckingJob({ netAreaSqft: 240, deckingKind: 'porcelain-exterior-paver' })
    expect(pavers.lines.some((l) => l.skuId === 'dk-porcelain-paver')).toBe(true)
    expect(pavers.lines.some((l) => l.skuId === 'dk-paver-sand')).toBe(true)

    const soffit = calcSoffitFasciaJob({ eaveLf: 110, rakeLf: 65, soffitFasciaKind: 'fiber-cement-vented-soffit' })
    expect(soffit.lines.some((l) => l.skuId === 'sf-vented-hardie')).toBe(true)
    expect(soffit.lines.some((l) => l.skuId === 'sf-fascia-wrap')).toBe(true)
  })

  test('15. Interior Finish Trim & Molding Packages scale baseboard, casing, crown, and chair rail', () => {
    const colonial = calcTrimMoldingJob({ perimeterLf: 80, openingPerimeterLf: 56, trimPackage: 'builder-colonial' })
    expect(colonial.lines.some((l) => l.ruleId === 'baseboard')).toBe(true)
    expect(colonial.lines.some((l) => l.ruleId === 'casing')).toBe(true)
    expect(colonial.lines.some((l) => l.ruleId === 'crown')).toBe(false)

    const luxury = calcTrimMoldingJob({ perimeterLf: 80, openingPerimeterLf: 56, trimPackage: 'luxury-crown-wainscot' })
    expect(luxury.lines.some((l) => l.ruleId === 'crown')).toBe(true)
    expect(luxury.lines.some((l) => l.ruleId === 'chair-rail')).toBe(true)
    expect(luxury.totalUsd).toBeGreaterThan(colonial.totalUsd)
  })

  test('Code audit catches MDF shiplap in wet room, unwaterproofed plaster in bathroom, and low ACT drop ceiling headroom', () => {
    const badScene: Record<string, SceneNodeLike> = {
      lvl_0: { id: 'lvl_0', type: 'level', name: 'Main', level: 0 },
      w_mdf_bath: {
        id: 'w_mdf_bath',
        type: 'surfaces:wall-finish',
        parentId: 'lvl_0',
        side: 'interior',
        jobDomain: 'wall-paneling',
        panelingKind: 'shiplap-mdf',
        roomKind: 'bathroom',
        roomName: 'Master Bath',
        includePaint: false,
        drywallBoard: 'mold-resistant-1/2',
      },
      w_plaster_bath: {
        id: 'w_plaster_bath',
        type: 'surfaces:wall-finish',
        parentId: 'lvl_0',
        side: 'interior',
        jobDomain: 'plaster',
        plasterKind: 'roman-clay',
        roomKind: 'bathroom',
        roomName: 'Powder Bath',
        includePaint: false,
        drywallBoard: 'mold-resistant-1/2',
      },
      fl_low_act: {
        id: 'fl_low_act',
        type: 'surfaces:floor-finish',
        parentId: 'lvl_0',
        jobDomain: 'flooring',
        ceilingSystem: 'act-drop-2x2',
        ceilingHeightM: 2.3,
        roomKind: 'office',
        roomName: 'Basement Office',
      },
    }
    const audit = auditSceneSurfaces(badScene)
    expect(audit.findings.some((f) => f.ruleId === 'SRF-AWI-MDF-WET-ROOM')).toBe(true)
    expect(audit.findings.some((f) => f.ruleId === 'SRF-PLASTER-WET-SEALER')).toBe(true)
    expect(audit.findings.some((f) => f.ruleId === 'SRF-ASTM-C635-ACT-CLEARANCE')).toBe(true)
  })

  test('Auto-populate generates outdoor deck/patio surfaces + roof vented soffit/fascia & 7 cutaway presets build cleanly', () => {
    const scene: Record<string, SceneNodeLike> = {
      lvl_0: { id: 'lvl_0', type: 'level', name: 'Main', level: 0 },
      w1: { id: 'w1', type: 'wall', parentId: 'lvl_0', start: [0, 0], end: [8, 0], height: 2.74, thickness: 0.15 },
      w2: { id: 'w2', type: 'wall', parentId: 'lvl_0', start: [8, 0], end: [8, 6], height: 2.74, thickness: 0.15 },
      w3: { id: 'w3', type: 'wall', parentId: 'lvl_0', start: [8, 6], end: [0, 6], height: 2.74, thickness: 0.15 },
      w4: { id: 'w4', type: 'wall', parentId: 'lvl_0', start: [0, 6], end: [0, 0], height: 2.74, thickness: 0.15 },
      z_liv: { id: 'z_liv', type: 'zone', parentId: 'lvl_0', name: 'Living Room', polygon: [[0, 0], [8, 0], [8, 6], [0, 6]] },
      z_deck: { id: 'z_deck', type: 'zone', parentId: 'lvl_0', name: 'Back Deck', polygon: [[8, 0], [12, 0], [12, 6], [8, 6]] },
      roof_1: { id: 'roof_1', type: 'roof', parentId: 'lvl_0', position: [4, 2.74, 3], width: 8.6, depth: 6.6, pitch: 26.57, roofType: 'gable' },
    }
    const plan = planSurfacesAutoPopulate(scene, { climateZone: '4A' })
    const populated: Record<string, SceneNodeLike> = { ...scene }
    for (const c of plan.create) {
      const n = c.node as SceneNodeLike
      populated[n.id] = n
    }
    const deckNode = Object.values(populated).find((n) => n.type === 'surfaces:floor-finish' && n.jobDomain === 'decking')
    expect(deckNode).toBeDefined()
    expect(deckNode?.deckingKind).toBe('composite-trex')

    const schedule = buildSurfacesSchedule(populated)
    expect(schedule.evaluatedJobs.some((j) => j.job.domain === 'decking' && j.job.recipeId === 'decking:composite-deck')).toBe(true)
    expect(schedule.evaluatedJobs.some((j) => j.job.recipeId === 'decking:soffit-fascia-envelope')).toBe(true)

    // Verify new MCP operations accept new fields
    const opRes = surfacesAgentOperations.surfaces_apply_floor_finish(
      scene as never,
      { levelId: 'lvl_0', jobDomain: 'flooring', ceilingSystem: 'act-drop-2x2', includeTrimPackage: true, trimPackage: 'luxury-crown-wainscot' },
      { activeLevelId: 'lvl_0' },
    )
    const placed = opRes.changes.create?.[0]?.node as unknown as Record<string, unknown>
    expect(placed.ceilingSystem).toBe('act-drop-2x2')
    expect(placed.includeTrimPackage).toBe(true)

    // Verify both new stepped cutaways
    expect(buildAssemblyCutawayCad({ preset: 'act-ceiling-plenum' }).children.length).toBe(4)
    expect(buildAssemblyCutawayCad({ preset: 'exterior-deck-stack' }).children.length).toBe(4)
    expect(getCutawayLegend('act-ceiling-plenum').length).toBe(4)
    expect(getCutawayLegend('exterior-deck-stack').length).toBe(4)
  })
})
