import { describe, expect, test } from 'bun:test'
import { auditSceneSurfaces } from '../surfaces/audit'
import { planSurfacesAutoPopulate } from '../surfaces/autopopulate'
import { extractBuildingSurfaceAnatomy } from '../surfaces/geometry'
import { buildSurfacesBom } from '../surfaces/pricing'
import { buildSurfacesSchedule } from '../surfaces/schedule'
import type { SceneNodeLike } from '../surfaces/tables'

function makeSampleHouseScene(): Record<string, SceneNodeLike> {
  return {
    lvl_1: { id: 'lvl_1', type: 'level', name: 'Ground Floor', level: 0, baseElevation: 0 },
    // 10m x 8m exterior perimeter walls with openings
    w_north: { id: 'w_north', type: 'wall', parentId: 'lvl_1', start: [0, 0], end: [10, 0], height: 2.74, thickness: 0.16 },
    w_east: { id: 'w_east', type: 'wall', parentId: 'lvl_1', start: [10, 0], end: [10, 8], height: 2.74, thickness: 0.16 },
    w_south: { id: 'w_south', type: 'wall', parentId: 'lvl_1', start: [10, 8], end: [0, 8], height: 2.74, thickness: 0.16 },
    w_west: { id: 'w_west', type: 'wall', parentId: 'lvl_1', start: [0, 8], end: [0, 0], height: 2.74, thickness: 0.16 },
    // Interior partitions separating Kitchen, Bath, Bedroom, Garage
    w_mid_v: { id: 'w_mid_v', type: 'wall', parentId: 'lvl_1', start: [5, 0], end: [5, 8], height: 2.74, thickness: 0.12 },
    w_mid_h: { id: 'w_mid_h', type: 'wall', parentId: 'lvl_1', start: [5, 4], end: [10, 4], height: 2.74, thickness: 0.12 },
    // Front door & window on south/north walls
    door_1: { id: 'door_1', type: 'door', parentId: 'w_south', position: [2.5, 0, 8], width: 0.91, height: 2.13 },
    win_1: { id: 'win_1', type: 'window', parentId: 'w_north', position: [2.5, 0.9, 0], width: 1.5, height: 1.2 },
    // Rooms (zones)
    z_living: { id: 'z_living', type: 'zone', parentId: 'lvl_1', name: 'Living Kitchen', polygon: [[0, 0], [5, 0], [5, 8], [0, 8]] },
    z_bath: { id: 'z_bath', type: 'zone', parentId: 'lvl_1', name: 'Master Bathroom', polygon: [[5, 0], [10, 0], [10, 4], [5, 4]] },
    z_garage: { id: 'z_garage', type: 'zone', parentId: 'lvl_1', name: 'Attached Garage', polygon: [[5, 4], [10, 4], [10, 8], [5, 8]] },
    // Gable roof (6:12)
    roof_1: { id: 'roof_1', type: 'roof', parentId: 'lvl_1', position: [5, 2.74, 4], width: 10.6, depth: 8.6, pitch: 26.57, roofType: 'gable' },
    // Cross-trade Structural & Plumbing nodes
    str_asm: { id: 'str_asm', type: 'structural:assembly', parentId: 'lvl_1', studSpacingIn: 16, studSize: '2x6' },
    plb_vent: { id: 'plb_vent', type: 'plumbing:pipe-run', parentId: 'lvl_1', system: 'vent', path: [[6, 0, 2], [6, 3.5, 2]] },
    elec_1: { id: 'elec_1', type: 'electrical:device', parentId: 'lvl_1', deviceKind: 'duplex-receptacle', position: [1, 0.4, 0] },
  }
}

describe('Building Surface Anatomy & Auto-Populate Integration', () => {
  test('extracts exterior vs interior walls, opening deductions, rooms, pitched roof & cross-trade context', () => {
    const scene = makeSampleHouseScene()
    const anatomy = extractBuildingSurfaceAnatomy(scene)

    expect(anatomy.walls.length).toBe(6)
    const extWalls = anatomy.walls.filter((w) => w.isExterior)
    const intWalls = anatomy.walls.filter((w) => !w.isExterior)
    expect(extWalls.length).toBe(4)
    expect(intWalls.length).toBe(2)
    expect(anatomy.rooms.length).toBe(3)
    expect(anatomy.roofPlanes.length).toBe(1)
    expect(anatomy.roofPlanes[0]!.pitchedAreaSqft).toBeGreaterThan(anatomy.roofPlanes[0]!.flatAreaSqft)
    expect(anatomy.crossTrade.plumbingVentStackCount).toBe(1)
    expect(anatomy.crossTrade.studSpacingIn).toBe(16)
    expect(anatomy.totalExteriorWallNetSqft).toBeGreaterThan(500)
  })

  test('one-click autopopulate produces a 0-error code-compliant full 10-domain package & priced BOM', () => {
    const scene = makeSampleHouseScene()
    const plan = planSurfacesAutoPopulate(scene, {
      climateZone: '5A',
      drywallFinishLevel: 4,
      exteriorSiding: 'fiber-cement-lap',
      roofMaterial: 'asphalt-architectural',
      counterMaterial: 'granite-polished',
      includeInsulation: true,
      includeStoneVeneerAccent: true,
      includeCountertops: true,
    })

    expect(plan.counts.assemblies).toBe(1)
    expect(plan.counts.wallFinishes).toBeGreaterThanOrEqual(8)
    expect(plan.counts.floorFinishes).toBeGreaterThanOrEqual(4) // 3 rooms + bath shower surround
    expect(plan.counts.roofFinishes).toBe(1)
    expect(plan.counts.counterSlabs).toBeGreaterThanOrEqual(2) // kitchen granite + master bath marble vanity

    const populated: Record<string, SceneNodeLike> = { ...scene }
    for (const item of plan.create) {
      const n = item.node as SceneNodeLike
      populated[n.id] = n
    }

    const audit = auditSceneSurfaces(populated, { climateZone: '5A' })
    expect(audit.errorCount).toBe(0)
    expect(audit.passed).toBe(true)

    const schedule = buildSurfacesSchedule(populated, { climateZone: '5A' })
    expect(schedule.roomSchedule.length).toBe(3)
    expect(schedule.roofSchedule.length).toBe(1)
    expect(schedule.counterSchedule.length).toBeGreaterThanOrEqual(2)
    expect(schedule.insulationSummary.enabled).toBe(true)
    expect(schedule.insulationSummary.wallRValue).toBeGreaterThanOrEqual(20)
    expect(schedule.insulationSummary.atticRValue).toBeGreaterThanOrEqual(49)

    const bom = buildSurfacesBom(populated, { climateZone: '5A', materialMarkupPct: 15, salesTaxPct: 8 })
    expect(bom.lines.length).toBeGreaterThan(25)
    expect(bom.byDomain.length).toBeGreaterThanOrEqual(9)
    expect(bom.grandTotalUsd).toBeGreaterThan(10000)
    expect(bom.markupUsd).toBeGreaterThan(0)
    expect(bom.taxUsd).toBeGreaterThan(0)
  })

  test('anchors bathroom vanity counter-slab over placed lavatory and subtracts tub/toilet/door keepouts instead of room centroid', () => {
    const scene = makeSampleHouseScene()
    // Compact 2.4m x 1.8m Hall Bath where room centroid [6.2, 0.9] overlaps a bathtub along the east wall
    scene.z_bath = {
      id: 'z_bath',
      type: 'zone',
      parentId: 'lvl_1',
      name: 'Hall Bathroom',
      polygon: [
        [5.0, 0.0],
        [7.4, 0.0],
        [7.4, 1.8],
        [5.0, 1.8],
      ],
    }
    scene.plb_lav = {
      id: 'plb_lav',
      type: 'plumbing:fixture',
      parentId: 'lvl_1',
      name: 'Hall Bathroom Lavatory',
      fixtureKind: 'lavatory',
      position: [5.55, 0, 0.34],
      rotation: [0, 0, 0],
    }
    scene.plb_wc = {
      id: 'plb_wc',
      type: 'plumbing:fixture',
      parentId: 'lvl_1',
      name: 'Hall Bathroom Water Closet',
      fixtureKind: 'water-closet',
      position: [6.35, 0, 0.36],
      rotation: [0, 0, 0],
    }
    scene.plb_tub = {
      id: 'plb_tub',
      type: 'plumbing:fixture',
      parentId: 'lvl_1',
      name: 'Hall Bathroom Bathtub',
      fixtureKind: 'bathtub',
      position: [7.0, 0, 0.9],
      rotation: [0, -Math.PI / 2, 0],
    }

    const plan = planSurfacesAutoPopulate(scene, {
      climateZone: '5A',
      includeCountertops: true,
    })
    const vanity = plan.create
      .map((item) => item.node as SceneNodeLike)
      .find((n) => n.type === 'surfaces:counter-slab' && String(n.name ?? '').includes('Hall Bathroom'))
    expect(vanity).toBeDefined()
    const pos = vanity!.position as [number, number, number]
    const lenM = Number(vanity!.lengthM)
    // Must stay anchored along the north wall over the lavatory (Z ~ 0.34), NOT dumped at centroid Z = 0.90 over the tub
    expect(Math.abs(pos[2] - 0.34)).toBeLessThan(0.05)
    // Right edge of vanity slab must clear the water-closet keepout prism (6.35 - 0.46/2 - 0.05 = 6.07)
    expect(pos[0] + lenM / 2).toBeLessThanOrEqual(6.08)
    // Left edge must cover the lavatory bowl center (5.55)
    expect(pos[0] - lenM / 2).toBeLessThanOrEqual(5.55)
    expect(pos[0] + lenM / 2).toBeGreaterThanOrEqual(5.55)
  })
})
