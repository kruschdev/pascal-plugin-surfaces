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

  test('clamps counter-slab inside L-shaped room scanline polygon instead of punching through alcove walls (SRF-1)', () => {
    const scene = makeSampleHouseScene()
    // L-shaped bathroom: north wall spans X=[10,12] (2.0m), south leg widens to X=[10,14] at Z=[1.0,2.5]
    scene.z_lbath = {
      id: 'z_lbath',
      type: 'zone',
      parentId: 'lvl_1',
      name: 'Alcove Bath',
      polygon: [
        [10.0, 0.0],
        [12.0, 0.0],
        [12.0, 1.0],
        [14.0, 1.0],
        [14.0, 2.5],
        [10.0, 2.5],
      ],
    }
    // Missing interior step wall at X=12, Z=[0,1] intentionally omitted so only polygon scanline bounds it
    scene.w_lnorth = {
      id: 'w_lnorth',
      type: 'wall',
      parentId: 'lvl_1',
      start: [10.0, 0.0],
      end: [12.0, 0.0],
      thickness: 0.14,
      height: 2.74,
    }
    scene.plb_llav = {
      id: 'plb_llav',
      type: 'plumbing:fixture',
      parentId: 'lvl_1',
      name: 'Alcove Bath Lavatory',
      fixtureKind: 'lavatory',
      position: [11.0, 0, 0.34],
      rotation: [0, 0, 0],
    }

    const plan = planSurfacesAutoPopulate(scene, {
      climateZone: '5A',
      includeCountertops: true,
    })
    const vanity = plan.create
      .map((item) => item.node as SceneNodeLike)
      .find((n) => n.type === 'surfaces:counter-slab' && String(n.name ?? '').includes('Alcove Bath'))
    expect(vanity).toBeDefined()
    const pos = vanity!.position as [number, number, number]
    const lenM = Number(vanity!.lengthM)
    expect(lenM).toBeGreaterThanOrEqual(0.4)
    // Must stay inside the [10, 12] north alcove — never extending across X > 12 into outside space
    expect(pos[0] + lenM / 2).toBeLessThanOrEqual(12.02)
    expect(pos[0] - lenM / 2).toBeGreaterThanOrEqual(9.98)
  })

  test('isolates numbered sibling bathroom fixtures and prevents multi-counter overlap across split vanities (SRF-2, SRF-3)', () => {
    const scene = makeSampleHouseScene()
    scene.z_b1 = {
      id: 'z_b1',
      type: 'zone',
      parentId: 'lvl_1',
      name: 'Bath',
      polygon: [
        [20.0, 0.0],
        [23.2, 0.0],
        [23.2, 2.0],
        [20.0, 2.0],
      ],
      metadata: {
        surfacePlan: {
          countertops: [
            { name: 'Bath Vanity West', application: 'vanity', lengthM: 1.07, depthM: 0.56 },
            { name: 'Bath Vanity East', application: 'vanity', lengthM: 1.07, depthM: 0.56 },
          ],
        },
      },
    }
    scene.z_b2 = {
      id: 'z_b2',
      type: 'zone',
      parentId: 'lvl_1',
      name: 'Bath 2',
      polygon: [
        [23.4, 0.0],
        [25.8, 0.0],
        [25.8, 2.0],
        [23.4, 2.0],
      ],
    }
    scene.w_bn = {
      id: 'w_bn',
      type: 'wall',
      parentId: 'lvl_1',
      start: [20.0, 0.0],
      end: [25.8, 0.0],
      thickness: 0.14,
      height: 2.74,
    }
    scene.plb_b1_w = {
      id: 'plb_b1_w',
      type: 'plumbing:fixture',
      parentId: 'lvl_1',
      name: 'Bath Lavatory West',
      fixtureKind: 'lavatory',
      position: [20.75, 0, 0.34],
      rotation: [0, 0, 0],
    }
    scene.plb_b1_e = {
      id: 'plb_b1_e',
      type: 'plumbing:fixture',
      parentId: 'lvl_1',
      name: 'Bath Lavatory East',
      fixtureKind: 'lavatory',
      position: [22.45, 0, 0.34],
      rotation: [0, 0, 0],
    }
    // Placed inside Bath 2; must NOT be adopted by "Bath" via prefix matching
    scene.plb_b2 = {
      id: 'plb_b2',
      type: 'plumbing:fixture',
      parentId: 'lvl_1',
      name: 'Bath 2 Lavatory',
      fixtureKind: 'lavatory',
      position: [24.2, 0, 0.34],
      rotation: [0, 0, 0],
    }

    const plan = planSurfacesAutoPopulate(scene, {
      climateZone: '5A',
      includeCountertops: true,
    })
    const b1Slabs = plan.create
      .map((item) => item.node as SceneNodeLike)
      .filter((n) => n.type === 'surfaces:counter-slab' && n.roomName === 'Bath')
    expect(b1Slabs.length).toBe(2)
    const s0 = b1Slabs[0]!
    const s1 = b1Slabs[1]!
    const p0 = s0.position as [number, number, number]
    const p1 = s1.position as [number, number, number]
    const l0 = Number(s0.lengthM)
    const l1 = Number(s1.lengthM)
    // Both slabs stay strictly inside Bath [20.0, 23.2] and do NOT overlap each other
    expect(p0[0] + l0 / 2).toBeLessThanOrEqual(23.22)
    expect(p1[0] + l1 / 2).toBeLessThanOrEqual(23.22)
    const loA = Math.min(p0[0] - l0 / 2, p1[0] - l1 / 2)
    const hiA = p0[0] < p1[0] ? p0[0] + l0 / 2 : p1[0] + l1 / 2
    const loB = p0[0] < p1[0] ? p1[0] - l1 / 2 : p0[0] - l0 / 2
    expect(loA).toBeGreaterThanOrEqual(19.98)
    expect(hiA).toBeLessThanOrEqual(loB + 0.02)
    // Each split vanity covers 1 sink -> cutoutCount === 1
    expect(s0.cutoutCount).toBe(1)
    expect(s1.cutoutCount).toBe(1)
  })

  test('excludes clothes-washer from sink cutouts and ignores low-sill windows as door swing keepouts (SRF-4, SRF-5, SRF-6)', () => {
    const scene = makeSampleHouseScene()
    scene.z_laun = {
      id: 'z_laun',
      type: 'zone',
      parentId: 'lvl_1',
      name: 'Laundry Room',
      polygon: [
        [30.0, 0.0],
        [32.6, 0.0],
        [32.6, 2.0],
        [30.0, 2.0],
      ],
      metadata: {
        surfacePlan: {
          countertops: [
            { name: 'Laundry Folding Counter', application: 'vanity', lengthM: 1.22, depthM: 0.64 },
          ],
        },
      },
    }
    scene.w_ln = {
      id: 'w_ln',
      type: 'wall',
      parentId: 'lvl_1',
      start: [30.0, 0.0],
      end: [32.6, 0.0],
      thickness: 0.14,
      height: 2.74,
      children: ['win_low'],
    }
    // Low-sill window on north wall (sillHeight: 0.2m) must NOT emit a door-swing keepout box
    scene.win_low = {
      id: 'win_low',
      type: 'window',
      parentId: 'w_ln',
      position: [1.3, 1.0, 0],
      width: 1.0,
      height: 1.4,
      sillHeight: 0.2,
    }
    scene.plb_washer = {
      id: 'plb_washer',
      type: 'plumbing:fixture',
      parentId: 'lvl_1',
      name: 'Laundry Clothes Washer',
      fixtureKind: 'clothes-washer',
      position: [30.8, 0, 0.42],
      rotation: [0, 0, 0],
    }

    const plan = planSurfacesAutoPopulate(scene, {
      climateZone: '5A',
      includeCountertops: true,
    })
    const laundrySlab = plan.create
      .map((item) => item.node as SceneNodeLike)
      .find((n) => n.type === 'surfaces:counter-slab' && n.roomName === 'Laundry Room')
    expect(laundrySlab).toBeDefined()
    // Clothes washer is NOT a sink cutout (cutoutCount === 0) and lengthM >= 0.4m Zod schema bound
    expect(laundrySlab!.cutoutCount).toBe(0)
    expect(Number(laundrySlab!.lengthM)).toBeGreaterThanOrEqual(0.4)
  })
})
