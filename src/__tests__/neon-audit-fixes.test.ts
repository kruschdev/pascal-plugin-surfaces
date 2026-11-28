import { describe, expect, test } from 'bun:test'
import { buildCounterSlabCad, buildRoofSurfaceCad, buildWallSurfaceCad } from '../cad/surfaces-geometry'
import { auditSceneSurfaces } from '../surfaces/audit'
import { planSurfacesAutoPopulate } from '../surfaces/autopopulate'
import { calcDrywallJob, calcRoofingJob, calcSidingJob } from '../surfaces/calculators'
import { BUILTIN_MATERIAL_CATALOG } from '../surfaces/catalog'
import { extractBuildingSurfaceAnatomy } from '../surfaces/geometry'
import { buildSurfacesSchedule } from '../surfaces/schedule'
import { type SceneNodeLike, classifyRoomKind } from '../surfaces/tables'

describe('Neon Audit-Fix Regression Suite (BUG-01..OPT-10)', () => {
  test('BUG-01: classifyRoomKind recognizes Bathroom, Bedroom, Hallway, Laundry Room, Dining Room, Living Room', () => {
    expect(classifyRoomKind('Master Bathroom')).toBe('bathroom')
    expect(classifyRoomKind('Full Bathroom')).toBe('bathroom')
    expect(classifyRoomKind('Primary Bedroom')).toBe('bedroom')
    expect(classifyRoomKind('Upstairs Hallway')).toBe('hallway')
    expect(classifyRoomKind('Laundry Room')).toBe('laundry')
    expect(classifyRoomKind('Mud Room')).toBe('mudroom')
    expect(classifyRoomKind('Living Room')).toBe('living')
    expect(classifyRoomKind('Dining Room')).toBe('dining')
  })

  test('BUG-03: drywall joint compound matches real USG Sheetrock coverage (~385 sqft/bucket @ L4, not 10x)', () => {
    expect(BUILTIN_MATERIAL_CATALOG['dw-compound-allpurpose']?.coveragePerUnit).toBe(385)
    const l4 = calcDrywallJob({ netAreaSqft: 1000, finishLevel: 4 })
    const l5 = calcDrywallJob({ netAreaSqft: 1000, finishLevel: 5 })
    const comp4 = l4.lines.find((l) => l.ruleId === 'compound')?.quantity ?? 0
    const comp5 = l5.lines.find((l) => l.ruleId === 'compound')?.quantity ?? 0
    // 1000 * 0.16 / 61.7 = 2.59 -> 3 buckets @ L4; * 1.38 = 3.58 -> 4 buckets @ L5
    expect(comp4).toBe(3)
    expect(comp5).toBe(4)
  })

  test('BUG-04: customRecipeId bound on a surface node executes end-to-end in buildSurfacesSchedule', () => {
    const scene: Record<string, SceneNodeLike> = {
      lvl_1: { id: 'lvl_1', type: 'level', name: 'Main', level: 0 },
      asm: {
        id: 'asm',
        type: 'surfaces:assembly',
        parentId: 'lvl_1',
        includeInsulation: false,
        customRecipes: {
          'custom:limewash-feature': {
            id: 'custom:limewash-feature',
            domain: 'paint',
            substrate: 'wall-interior',
            label: 'Custom Limewash Feature Wall',
            description: '2-coat mineral limewash',
            defaultWastePct: 5,
            layers: [],
            rules: [
              { id: 'limewash', skuId: 'pt-limewash', role: 'primary', driver: 'net-area-sqft', applyWaste: true },
            ],
          },
        },
      },
      w_custom: {
        id: 'w_custom',
        type: 'surfaces:wall-finish',
        parentId: 'lvl_1',
        name: 'Feature Wall',
        start: [0, 0],
        end: [5, 0],
        heightM: 3,
        side: 'interior',
        customRecipeId: 'custom:limewash-feature',
      },
    }
    const schedule = buildSurfacesSchedule(scene)
    const entry = schedule.evaluatedJobs.find((j) => j.nodeId === 'w_custom')
    expect(entry?.job.recipeId).toBe('custom:limewash-feature')
    expect(entry?.job.lines.find((l) => l.ruleId === 'limewash')?.skuId).toBe('pt-limewash')
  })

  test('BUG-05: hip roof separates horizontal ridgeLf (ridge vent) from sloped hipLf (ridge cap) & fallback supports childless roof nodes', () => {
    const scene: Record<string, SceneNodeLike> = {
      lvl_1: { id: 'lvl_1', type: 'level', name: 'Main', level: 0 },
      roof_hip: { id: 'roof_hip', type: 'roof', parentId: 'lvl_1', position: [5, 2.74, 4], width: 12, depth: 8, pitch: 26.57, roofType: 'hip' },
    }
    const anatomy = extractBuildingSurfaceAnatomy(scene)
    expect(anatomy.roofPlanes.length).toBe(1)
    const rp = anatomy.roofPlanes[0]!
    expect(rp.ridgeLf).toBeGreaterThan(0)
    expect(rp.hipLf).toBeGreaterThan(0)
    expect(rp.ridgeHipLf).toBeGreaterThan(rp.ridgeLf)

    const rfJob = calcRoofingJob({
      pitchedAreaSqft: rp.pitchedAreaSqft,
      eaveLf: rp.eaveLf,
      rakeLf: rp.rakeLf,
      ridgeLf: rp.ridgeLf,
      ridgeHipLf: rp.ridgeHipLf,
    })
    const ventPcs = rfJob.lines.find((l) => l.ruleId === 'ridge-vent')?.quantity ?? 0
    // Ridge vent only spans horizontal ridgeLf (~13.1 ft -> 4 pcs), NOT full ridgeHipLf (~90 ft -> 23 pcs)
    expect(ventPcs).toBe(Math.ceil(rp.ridgeLf / 4))
    expect(ventPcs).toBeLessThan(Math.ceil(rp.ridgeHipLf / 4))
  })

  test('BUG-06: autopopulate assigns living roomKind (not other) to interior face of exterior living-room wall', () => {
    const scene: Record<string, SceneNodeLike> = {
      lvl_1: { id: 'lvl_1', type: 'level', name: 'Main', level: 0 },
      w1: { id: 'w1', type: 'wall', parentId: 'lvl_1', start: [0, 0], end: [6, 0], height: 2.74, thickness: 0.16 },
      w2: { id: 'w2', type: 'wall', parentId: 'lvl_1', start: [6, 0], end: [6, 6], height: 2.74, thickness: 0.16 },
      w3: { id: 'w3', type: 'wall', parentId: 'lvl_1', start: [6, 6], end: [0, 6], height: 2.74, thickness: 0.16 },
      w4: { id: 'w4', type: 'wall', parentId: 'lvl_1', start: [0, 6], end: [0, 0], height: 2.74, thickness: 0.16 },
      z1: { id: 'z1', type: 'zone', parentId: 'lvl_1', name: 'Living Room', polygon: [[0, 0], [6, 0], [6, 6], [0, 6]] },
    }
    const plan = planSurfacesAutoPopulate(scene)
    const interiorWalls = plan.create.filter(
      (c) => c.node.type === 'surfaces:wall-finish' && c.node.side === 'interior',
    )
    expect(interiorWalls.length).toBe(4)
    for (const iw of interiorWalls) {
      expect(iw.node.roomKind).toBe('living')
    }
  })

  test('BUG-07: CAD builders resist NaN/Infinity inputs without generating NaN positions', () => {
    const w = buildWallSurfaceCad({ start: [Number.NaN, 0], end: [4, Number.POSITIVE_INFINITY], heightM: Number.NaN, side: 'interior', jobDomain: 'drywall' })
    const r = buildRoofSurfaceCad({ roofType: 'gable', widthM: Number.NaN, depthM: -5, pitchDeg: Number.NaN, roofingKind: 'asphalt-architectural' })
    const s = buildCounterSlabCad({ lengthM: Number.NaN, depthM: Number.NaN, thicknessCm: 3, slabKind: 'granite-polished', edgeProfile: 'eased' })

    for (const g of [w, r, s]) {
      g.traverse((obj) => {
        expect(Number.isFinite(obj.position.x)).toBe(true)
        expect(Number.isFinite(obj.position.y)).toBe(true)
        expect(Number.isFinite(obj.position.z)).toBe(true)
      })
    }
  })

  test('OPT-08 & OPT-09: siding kickout only triggers with roof-to-wall flashing; audit sums roof pipe boots across multiple wings & warns on steep flat membrane', () => {
    const siding1Story = calcSidingJob({ netAreaSqft: 600, sidingKind: 'fiber-cement-lap', perimeterLf: 80, wallFlashingLf: 0 })
    const siding2Story = calcSidingJob({ netAreaSqft: 600, sidingKind: 'fiber-cement-lap', perimeterLf: 80, wallFlashingLf: 24 })
    expect(siding1Story.lines.some((l) => l.ruleId === 'kickout')).toBe(false)
    expect(siding2Story.lines.find((l) => l.ruleId === 'kickout')?.quantity).toBe(2)

    const multiWingScene: Record<string, SceneNodeLike> = {
      lvl_1: { id: 'lvl_1', type: 'level', name: 'Main', level: 0 },
      plb_1: { id: 'plb_1', type: 'plumbing:pipe-run', parentId: 'lvl_1', system: 'vent', path: [[1, 0, 1], [1, 3, 1]] },
      plb_2: { id: 'plb_2', type: 'plumbing:pipe-run', parentId: 'lvl_1', system: 'vent', path: [[8, 0, 1], [8, 3, 1]] },
      rf_a: { id: 'rf_a', type: 'surfaces:roof-finish', parentId: 'lvl_1', roofType: 'gable', pitchDeg: 26.57, roofingKind: 'asphalt-architectural', pipeBoots: 1 },
      rf_b: { id: 'rf_b', type: 'surfaces:roof-finish', parentId: 'lvl_1', roofType: 'gable', pitchDeg: 26.57, roofingKind: 'tpo-flat-membrane', pipeBoots: 1 },
    }
    const audit = auditSceneSurfaces(multiWingScene, { climateZone: '4A' })
    const ids = new Set(audit.findings.map((f) => f.ruleId))
    // 1 + 1 = 2 pipe boots matches 2 plumbing vent stacks -> no false warning!
    expect(ids.has('SRF-IRC-R903-2-PIPE-BOOTS')).toBe(false)
    // Steep 6:12 TPO membrane gets warning
    expect(ids.has('SRF-IRC-R905-13-STEEP-MEMBRANE')).toBe(true)
  })
})
