import { describe, expect, test } from 'bun:test'
import { auditSceneSurfaces } from '../surfaces/audit'
import { planSurfacesAutoPopulate } from '../surfaces/autopopulate'
import { parseBlueprintFinishSpec } from '../surfaces/blueprint-resolver'
import { buildSurfacesBom } from '../surfaces/pricing'
import { buildSurfacesSchedule } from '../surfaces/schedule'
import type { SceneNodeLike } from '../surfaces/tables'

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

describe('Blueprint-Referenced Surfaces Engine', () => {
  test('parses @kruschdev/pascal-plugin-blueprints finishSpec prose into canonical flooring, tile, wall & slab specs', () => {
    const bed = parseBlueprintFinishSpec('Master Bedroom', 'bedroom', {
      wallPaint: 'PPG1006-2 "Shark" Greige Smooth Gypsum',
      floorMaterial: 'Light White Oak Wide-Plank Wood Floors',
      deckRef: 'P38',
    })
    expect(bed.floorJobDomain).toBe('flooring')
    expect(bed.flooringKind).toBe('engineered-hardwood')
    expect(bed.wallColorHex).toBe('#E2DFD8')
    expect(bed.sourceRef).toBe('P38')

    const masterBath = parseBlueprintFinishSpec('Master Bathroom', 'bathroom', {
      wallFinish: 'Travertine Shower Walls + Gunmetal Cabinets',
      floorFinish: 'Large-Format Travertine / Limestone Tile',
      countertopOrAccent: 'Creamy White Floating Double Vanity w/ Calacatta Countertop',
      deckPages: 'P39-P40',
    })
    expect(masterBath.floorJobDomain).toBe('tiling')
    expect(masterBath.floorTileMaterial).toBe('travertine')
    expect(masterBath.floorTileSize).toBe('24x24')
    expect(masterBath.wetSurroundAreaKind).toBe('shower-surround')
    expect(masterBath.wetSurroundTileMaterial).toBe('travertine')
    expect(masterBath.countertops?.[0]?.slabKind).toBe('marble-calacatta-honed')
    expect(masterBath.countertops?.[0]?.cutoutCount).toBe(2)

    const powder = parseBlueprintFinishSpec('Powder Room', 'bathroom', {
      wallFinish: 'Full-Height Statement Wall Tile + Floor-to-Ceiling Mirror',
      floorFinish: 'Matching Graphic Tile Floor',
      countertopOrAccent: 'Graphic Stone Vessel Basin on Statement Color Vanity',
    })
    expect(powder.wetSurroundAreaKind).toBe('none')
    expect(powder.wallJobDomain).toBe('tiling')
    expect(powder.wallTileAreaKind).toBe('accent-wall')
    expect(powder.floorJobDomain).toBe('tiling')
    expect(powder.floorTileMaterial).toBe('porcelain')

    const laundry = parseBlueprintFinishSpec('Laundry', 'laundry', {
      wallFinish: 'PPG1006-2 "Shark" Greige + White Oak Cabinets',
      floorFinish: 'Light White Oak Wood Floors',
      countertopOrAccent: 'Taj Mahal Quartzite Countertop Slab w/ Utility Sink',
    })
    expect(laundry.floorJobDomain).toBe('flooring')
    expect(laundry.flooringKind).toBe('engineered-hardwood')
    expect(laundry.countertops?.[0]?.slabKind).toBe('quartzite-natural')
  })

  test('autopopulate honors site/zone/roof blueprint metadata, avoids phantom stone veneer & powder showers, and passes 0-error audit', () => {
    const scene: Record<string, SceneNodeLike> = {
      site_1: {
        id: 'site_1',
        type: 'site',
        name: 'Blueprint Residence',
        metadata: {
          sourceKind: 'hybrid',
          surfacePlan: {
            climateZone: '3B',
            drywallFinishLevel: 5,
            paintTier: 'premium-pro',
            exteriorSiding: 'stucco-3coat',
            exteriorColorHex: '#D8CEC2',
            includeStoneVeneerAccent: false,
            interiorWallColorHex: '#E2DFD8',
            roofMaterial: 'asphalt-architectural',
            flatRoofMaterial: 'tpo-flat-membrane',
            sourceRef: 'SCALA A4.1 + AXK Design Deck',
          },
        },
      },
      lvl_1: { id: 'lvl_1', type: 'level', name: '1st Floor', level: 0, baseElevation: 0 },
      // 12m x 10m footprint
      w_n: { id: 'w_n', type: 'wall', parentId: 'lvl_1', start: [0, 0], end: [12, 0], height: 3.0, thickness: 0.18 },
      w_e: { id: 'w_e', type: 'wall', parentId: 'lvl_1', start: [12, 0], end: [12, 10], height: 3.0, thickness: 0.18 },
      w_s: { id: 'w_s', type: 'wall', parentId: 'lvl_1', start: [12, 10], end: [0, 10], height: 3.0, thickness: 0.18 },
      w_w: { id: 'w_w', type: 'wall', parentId: 'lvl_1', start: [0, 10], end: [0, 0], height: 3.0, thickness: 0.18 },
      // Interior partitions
      w_p1: { id: 'w_p1', type: 'wall', parentId: 'lvl_1', start: [6, 0], end: [6, 10], height: 3.0, thickness: 0.12 },
      w_p2: { id: 'w_p2', type: 'wall', parentId: 'lvl_1', start: [6, 5], end: [12, 5], height: 3.0, thickness: 0.12 },
      w_p3: { id: 'w_p3', type: 'wall', parentId: 'lvl_1', start: [9, 5], end: [9, 10], height: 3.0, thickness: 0.12 },
      w_p4: { id: 'w_p4', type: 'wall', parentId: 'lvl_1', start: [0, 5], end: [6, 5], height: 3.0, thickness: 0.12 },

      z_kit: {
        id: 'z_kit',
        type: 'zone',
        parentId: 'lvl_1',
        name: 'Kitchen',
        polygon: [[0, 0], [6, 0], [6, 5], [0, 5]],
        metadata: {
          finishSpec: {
            wallFinish: 'PPG1006-2 "Shark" Greige',
            floorFinish: 'Light White Oak Wide-Plank Wood Floors',
            countertopOrAccent: 'Veined Grey Quartzite Waterfall Island (4\'-0" x 10\'-9") & Backsplash',
            deckRef: 'P29-P32',
          },
        },
      },
      z_bed1: {
        id: 'z_bed1',
        type: 'zone',
        parentId: 'lvl_1',
        name: 'Bedroom 1',
        polygon: [[0, 5], [6, 5], [6, 10], [0, 10]],
        metadata: {
          finishSpec: {
            wallPaint: 'PPG1006-2 "Shark" Greige',
            floorMaterial: 'Light White Oak Wood Floors',
            deckRef: 'P24',
          },
        },
      },
      z_mbath: {
        id: 'z_mbath',
        type: 'zone',
        parentId: 'lvl_1',
        name: 'Master Bathroom',
        polygon: [[6, 0], [12, 0], [12, 5], [6, 5]],
        metadata: {
          finishSpec: {
            wallFinish: 'Travertine Shower Walls',
            floorFinish: 'Large-Format Travertine / Limestone Tile',
            countertopOrAccent: 'Floating Double Vanity w/ Calacatta Countertop',
            deckRef: 'P39-P40',
          },
        },
      },
      z_powder: {
        id: 'z_powder',
        type: 'zone',
        parentId: 'lvl_1',
        name: 'Powder Room',
        polygon: [[6, 5], [9, 5], [9, 10], [6, 10]],
        metadata: {
          finishSpec: {
            wallFinish: 'Full-Height Statement Wall Tile + Mirror',
            floorFinish: 'Matching Graphic Tile Floor',
            countertopOrAccent: 'Graphic Stone Vessel Basin Vanity',
            deckRef: 'P27-P28',
          },
        },
      },
      z_laundry: {
        id: 'z_laundry',
        type: 'zone',
        parentId: 'lvl_1',
        name: 'Laundry',
        polygon: [[9, 5], [12, 5], [12, 10], [9, 10]],
        metadata: {
          finishSpec: {
            wallFinish: 'PPG1006-2 "Shark" Greige',
            floorFinish: 'Light White Oak Wood Floors',
            countertopOrAccent: 'Taj Mahal Quartzite Countertop Slab w/ Utility Sink',
            deckRef: 'P41-P42',
          },
        },
      },
      roof_root: { id: 'roof_root', type: 'roof', parentId: 'lvl_1', position: [0, 0, 0] },
      rseg_gable: {
        id: 'rseg_gable',
        type: 'roof-segment',
        parentId: 'roof_root',
        name: 'South 6.5:12 Standing Seam Metal Accent Roof',
        position: [6, 3.0, 5],
        width: 12.2,
        depth: 10.2,
        pitch: 28.4,
        roofType: 'gable',
      },
    }

    const plan = planSurfacesAutoPopulate(scene)
    const populated = materialize(scene, plan)

    // 1. Blueprint envelope respected: Zone 3B, stucco-3coat, ZERO phantom exterior stone veneer!
    const extWalls = Object.values(populated).filter((n) => n.type === 'surfaces:wall-finish' && n.side === 'exterior')
    expect(extWalls.length).toBe(4)
    expect(extWalls.every((w) => w.jobDomain === 'siding' && w.sidingKind === 'stucco-3coat')).toBe(true)
    expect(extWalls.every((w) => w.colorHex === '#D8CEC2')).toBe(true)

    // 2. Bedroom 1, Kitchen, AND Laundry all received engineered-hardwood (NOT carpet/LVP/tile)!
    const bed1Floor = Object.values(populated).find((n) => n.type === 'surfaces:floor-finish' && n.roomName === 'Bedroom 1')
    expect(bed1Floor?.jobDomain).toBe('flooring')
    expect(bed1Floor?.flooringKind).toBe('engineered-hardwood')

    const kitFloor = Object.values(populated).find((n) => n.type === 'surfaces:floor-finish' && n.roomName === 'Kitchen')
    expect(kitFloor?.jobDomain).toBe('flooring')
    expect(kitFloor?.flooringKind).toBe('engineered-hardwood')

    const laundryFloor = Object.values(populated).find((n) => n.type === 'surfaces:floor-finish' && n.roomName === 'Laundry')
    expect(laundryFloor?.jobDomain).toBe('flooring')
    expect(laundryFloor?.flooringKind).toBe('engineered-hardwood')

    // 3. Powder Room has NO phantom shower surround AND gets Statement Wall Tile!
    const powderShower = Object.values(populated).find(
      (n) => n.type === 'surfaces:floor-finish' && String(n.roomName ?? '').includes('Powder') && n.tileAreaKind === 'shower-surround',
    )
    expect(powderShower).toBeUndefined()
    const powderStatementTile = Object.values(populated).find(
      (n) => n.type === 'surfaces:wall-finish' && n.jobDomain === 'tiling' && n.roomName === 'Powder Room',
    )
    expect(powderStatementTile).toBeDefined()

    // 4. Master Bathroom gets 24x24 travertine floor, travertine shower walls, and Calacatta double vanity!
    const mbFloor = Object.values(populated).find((n) => n.type === 'surfaces:floor-finish' && n.roomName === 'Master Bathroom')
    expect(mbFloor?.tileMaterial).toBe('travertine')
    expect(mbFloor?.tileSize).toBe('24x24')
    const mbShower = Object.values(populated).find((n) => n.type === 'surfaces:floor-finish' && n.roomName === 'Master Bathroom Shower')
    expect(mbShower?.tileMaterial).toBe('travertine')
    expect(mbShower?.tileSize).toBe('12x24')
    const mbVanity = Object.values(populated).find((n) => n.type === 'surfaces:counter-slab' && n.roomName === 'Master Bathroom')
    expect(mbVanity?.slabKind).toBe('marble-calacatta-honed')
    expect(mbVanity?.cutoutCount).toBe(2)

    // 5. Kitchen gets Waterfall Island + Perimeter Quartzite; Laundry gets Taj Mahal Quartzite slab!
    const kitIsland = Object.values(populated).find((n) => n.type === 'surfaces:counter-slab' && n.roomName === 'Kitchen' && n.application === 'island')
    expect(kitIsland?.slabKind).toBe('quartzite-natural')
    expect(kitIsland?.edgeProfile).toBe('mitered-waterfall')
    const laundrySlab = Object.values(populated).find((n) => n.type === 'surfaces:counter-slab' && n.roomName === 'Laundry')
    expect(laundrySlab?.slabKind).toBe('quartzite-natural')

    // 6. Roof segment name keyword resolved to standing-seam-metal
    const roofNode = Object.values(populated).find((n) => n.type === 'surfaces:roof-finish')
    expect(roofNode?.roofingKind).toBe('standing-seam-metal')

    // 7. Zero audit errors & warnings + complete schedule & BOM
    const audit = auditSceneSurfaces(populated, { climateZone: '3B' })
    expect(audit.errorCount).toBe(0)
    expect(audit.warningCount).toBe(0)

    const schedule = buildSurfacesSchedule(populated, { climateZone: '3B' })
    expect(schedule.roomSchedule.length).toBe(5)
    const bom = buildSurfacesBom(populated, { climateZone: '3B', schedule })
    expect(bom.grandTotalUsd).toBeGreaterThan(15000)
  })

  test('audit flags a manually placed phantom shower surround inside a Powder Room', () => {
    const badScene: Record<string, SceneNodeLike> = {
      lvl_1: { id: 'lvl_1', type: 'level', name: '1F', level: 0 },
      srffl_bad: {
        id: 'srffl_bad',
        type: 'surfaces:floor-finish',
        parentId: 'lvl_1',
        name: 'Powder Room Shower Surround Tile',
        roomName: 'Powder Room Shower',
        roomKind: 'bathroom',
        jobDomain: 'tiling',
        tileMaterial: 'ceramic',
        tileSize: 'subway-3x6',
        tileAreaKind: 'shower-surround',
        includeBackerBoard: true,
        includeWaterproofing: true,
        includeCeilingDrywall: false,
      },
    }
    const audit = auditSceneSurfaces(badScene)
    expect(audit.findings.some((f) => f.ruleId === 'SRF-BP-POWDER-SURROUND')).toBe(true)
  })
})
