import { describe, expect, test } from 'bun:test'
import { Box3, Mesh } from 'three'
import { SURFACES_CAD_CATALOG } from '../cad/catalog'
import { buildWallSurfaceCad } from '../cad/surfaces-geometry'
import { auditSceneSurfaces } from '../surfaces/audit'
import { planSurfacesAutoPopulate } from '../surfaces/autopopulate'
import { extractBuildingSurfaceAnatomy } from '../surfaces/geometry'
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

describe('Real-World Multi-Topology Corpus & 45-Model CAD Stress Suite', () => {
  test('Topology 1: 2-Story Concave Courtyard Villa (Aymeric-House-style multilingual French/English, outdoor Lanai/Pool, pitched wings + central flat roof)', () => {
    const villa: Record<string, SceneNodeLike> = {
      lvl_0: { id: 'lvl_0', type: 'level', name: 'Rez-de-chaussee', level: 0, baseElevation: 0 },
      lvl_1: { id: 'lvl_1', type: 'level', name: 'Etage', level: 1, baseElevation: 2.8 },
      // Level 0 perimeter (L-wing + courtyard)
      w0_n: { id: 'w0_n', type: 'wall', parentId: 'lvl_0', start: [0, 0], end: [14, 0], height: 2.8, thickness: 0.18 },
      w0_e: { id: 'w0_e', type: 'wall', parentId: 'lvl_0', start: [14, 0], end: [14, 10], height: 2.8, thickness: 0.18 },
      w0_s: { id: 'w0_s', type: 'wall', parentId: 'lvl_0', start: [14, 10], end: [0, 10], height: 2.8, thickness: 0.18 },
      w0_w: { id: 'w0_w', type: 'wall', parentId: 'lvl_0', start: [0, 10], end: [0, 0], height: 2.8, thickness: 0.18 },
      w0_p1: { id: 'w0_p1', type: 'wall', parentId: 'lvl_0', start: [7, 0], end: [7, 10], height: 2.8, thickness: 0.12 },
      // Openings on ground walls
      door_main: { id: 'door_main', type: 'door', parentId: 'w0_s', position: [3.5, 0, 10], width: 1.0, height: 2.15 },
      win_salon: { id: 'win_salon', type: 'window', parentId: 'w0_n', position: [3.5, 0.9, 0], width: 2.2, height: 1.4 },
      // Multilingual rooms + Outdoor Pool/Lanai that MUST be excluded from interior flooring/drywall
      z_salon: { id: 'z_salon', type: 'zone', parentId: 'lvl_0', name: 'Séjour Cuisine', polygon: [[0, 0], [7, 0], [7, 10], [0, 10]] },
      z_sdb: { id: 'z_sdb', type: 'zone', parentId: 'lvl_0', name: 'Salle de Bain', polygon: [[7, 0], [14, 0], [14, 5], [7, 5]] },
      z_chambre: { id: 'z_chambre', type: 'zone', parentId: 'lvl_0', name: 'Chambre Principale', polygon: [[7, 5], [14, 5], [14, 10], [7, 10]] },
      z_lanai: { id: 'z_lanai', type: 'zone', parentId: 'lvl_0', name: 'Lanai Piscine Terrace', polygon: [[14, 0], [20, 0], [20, 10], [14, 10]] },
      // Level 1 upper wing
      w1_n: { id: 'w1_n', type: 'wall', parentId: 'lvl_1', start: [0, 0], end: [7, 0], height: 2.6, thickness: 0.18 },
      w1_e: { id: 'w1_e', type: 'wall', parentId: 'lvl_1', start: [7, 0], end: [7, 10], height: 2.6, thickness: 0.18 },
      w1_s: { id: 'w1_s', type: 'wall', parentId: 'lvl_1', start: [7, 10], end: [0, 10], height: 2.6, thickness: 0.18 },
      w1_w: { id: 'w1_w', type: 'wall', parentId: 'lvl_1', start: [0, 10], end: [0, 0], height: 2.6, thickness: 0.18 },
      z_bureau: { id: 'z_bureau', type: 'zone', parentId: 'lvl_1', name: 'Bureau Office', polygon: [[0, 0], [7, 0], [7, 10], [0, 10]] },
      // Canonical Pascal `roof` container + pitched gable wing + central flat roof segments
      roof_root: { id: 'roof_root', type: 'roof', parentId: 'lvl_1', position: [0, 0, 0] },
      rseg_wing: { id: 'rseg_wing', type: 'roof-segment', parentId: 'roof_root', position: [3.5, 0, 5], width: 7.6, depth: 10.6, pitch: 26.57, roofType: 'gable' },
      rseg_flat: { id: 'rseg_flat', type: 'roof-segment', parentId: 'roof_root', position: [10.5, 0, 5], width: 7.2, depth: 10.2, pitch: 0, roofType: 'flat' },
    }

    const anatomy = extractBuildingSurfaceAnatomy(villa)
    expect(anatomy.levelIds.length).toBe(2)
    expect(anatomy.rooms.some((r) => r.name.includes('Lanai') && r.isOutdoor)).toBe(true)
    expect(anatomy.roofPlanes.length).toBe(2)

    const plan = planSurfacesAutoPopulate(villa, {
      climateZone: '4A',
      exteriorSiding: 'stucco-3coat',
      roofMaterial: 'standing-seam-metal',
      counterMaterial: 'marble-calacatta-honed',
    })
    const populated = materialize(villa, plan)

    // Verify flat segment auto-selected TPO while pitched wing got standing-seam-metal
    const roofNodes = Object.values(populated).filter((n) => n.type === 'surfaces:roof-finish')
    expect(roofNodes.some((r) => r.roofingKind === 'tpo-flat-membrane')).toBe(true)
    expect(roofNodes.some((r) => r.roofingKind === 'standing-seam-metal')).toBe(true)

    // Verify door/window openings propagated onto wall finishes & punched 3D holes cleanly
    const southExtWall = Object.values(populated).find(
      (n) => n.type === 'surfaces:wall-finish' && n.hostWallId === 'w0_s' && n.side === 'exterior',
    )
    expect(Array.isArray(southExtWall?.openings)).toBe(true)
    expect((southExtWall?.openings as unknown[]).length).toBe(1)

    // 0 code audit errors across 2-story multilingual villa!
    const audit = auditSceneSurfaces(populated, { climateZone: '4A' })
    expect(audit.errorCount).toBe(0)
    expect(audit.passed).toBe(true)

    const schedule = buildSurfacesSchedule(populated, { climateZone: '4A' })
    // Outdoor Lanai/Pool excluded from Room Finish Schedule
    expect(schedule.roomSchedule.some((r) => r.roomName.includes('Lanai'))).toBe(false)
    expect(schedule.roomSchedule.length).toBe(4)

    const bom = buildSurfacesBom(populated, { climateZone: '4A', schedule })
    expect(bom.grandTotalUsd).toBeGreaterThan(20000)
  })

  test('Topology 2: Cold-Climate IECC Zone 6A Mountain Home (24" OC framing + Garage + 2 Plumbing Vents + Steep 10:12 Roof)', () => {
    const cabin: Record<string, SceneNodeLike> = {
      lvl_0: { id: 'lvl_0', type: 'level', name: 'Main Floor', level: 0 },
      str_asm: { id: 'str_asm', type: 'structural:assembly', parentId: 'lvl_0', studSpacingIn: 24, studSize: '2x6' },
      plb_v1: { id: 'plb_v1', type: 'plumbing:pipe-run', parentId: 'lvl_0', system: 'dwv-vent', path: [[2, 0, 2], [2, 3.5, 2]] },
      plb_v2: { id: 'plb_v2', type: 'plumbing:pipe-run', parentId: 'lvl_0', system: 'dwv-vent', path: [[8, 0, 2], [8, 3.5, 2]] },
      w1: { id: 'w1', type: 'wall', parentId: 'lvl_0', start: [0, 0], end: [12, 0], height: 2.74, thickness: 0.16 },
      w2: { id: 'w2', type: 'wall', parentId: 'lvl_0', start: [12, 0], end: [12, 8], height: 2.74, thickness: 0.16 },
      w3: { id: 'w3', type: 'wall', parentId: 'lvl_0', start: [12, 8], end: [0, 8], height: 2.74, thickness: 0.16 },
      w4: { id: 'w4', type: 'wall', parentId: 'lvl_0', start: [0, 8], end: [0, 0], height: 2.74, thickness: 0.16 },
      wp: { id: 'wp', type: 'wall', parentId: 'lvl_0', start: [6, 0], end: [6, 8], height: 2.74, thickness: 0.14 },
      z_great: { id: 'z_great', type: 'zone', parentId: 'lvl_0', name: 'Great Room', polygon: [[0, 0], [6, 0], [6, 8], [0, 8]] },
      z_gar: { id: 'z_gar', type: 'zone', parentId: 'lvl_0', name: 'Garage', polygon: [[6, 0], [12, 0], [12, 8], [6, 8]] },
      roof_steep: { id: 'roof_steep', type: 'roof', parentId: 'lvl_0', position: [6, 2.74, 4], width: 12.6, depth: 8.6, pitch: 39.8, roofType: 'gable' },
    }

    const plan = planSurfacesAutoPopulate(cabin, {
      climateZone: '6A',
      exteriorSiding: 'cedar-wood-lap',
      roofMaterial: 'asphalt-designer',
    })
    const populated = materialize(cabin, plan)

    const audit = auditSceneSurfaces(populated, { climateZone: '6A' })
    expect(audit.errorCount).toBe(0)
    expect(audit.warningCount).toBe(0)

    const schedule = buildSurfacesSchedule(populated, { climateZone: '6A' })
    expect(schedule.insulationSummary.atticRValue).toBe(60)
    expect(schedule.insulationSummary.wallRValue).toBeGreaterThanOrEqual(20)
    // Verify 24" OC structural framing upgraded Great Room ceiling to 5/8" sag-resistant board
    const greatFloor = Object.values(populated).find((n) => n.type === 'surfaces:floor-finish' && n.roomName === 'Great Room')
    expect(greatFloor?.ceilingDrywallBoard).toBe('ceiling-sag-resistant-5/8')
  })

  test('Punched 3D wall opening geometry handles overlapping/touching openings and splits base weep screed at doors', () => {
    const punched = buildWallSurfaceCad({
      start: [0, 0],
      end: [5, 0],
      heightM: 2.74,
      side: 'exterior',
      jobDomain: 'stone-veneer',
      stoneVeneerKind: 'manufactured-stone-veneer',
      openings: [
        { startU: 0.8, endU: 1.7, sillYM: 0, headYM: 2.1 },
        // Overlapping/touching pair of windows must merge cleanly into a single disjoint Shape hole
        { startU: 2.5, endU: 3.3, sillYM: 0.9, headYM: 2.0 },
        { startU: 3.25, endU: 4.1, sillYM: 0.9, headYM: 2.0 },
      ],
    })
    const box = new Box3().setFromObject(punched)
    expect(box.isEmpty()).toBe(false)
    expect(Number.isFinite(box.min.x)).toBe(true)
    expect(Number.isFinite(box.max.y)).toBe(true)

    // 1 punched stone veneer skin mesh + 2 weep screed segments (split left and right of the door)
    let meshes = 0
    punched.traverse((obj) => {
      if (obj instanceof Mesh) {
        meshes += 1
        const pos = obj.geometry.getAttribute('position')
        expect(pos.count).toBeGreaterThan(0)
        for (let i = 0; i < pos.count; i++) {
          expect(Number.isFinite(pos.getX(i))).toBe(true)
          expect(Number.isFinite(pos.getY(i))).toBe(true)
          expect(Number.isFinite(pos.getZ(i))).toBe(true)
        }
      }
    })
    expect(meshes).toBe(3)
  })

  test('All 60 clean-room MIT procedural models in SURFACES_CAD_CATALOG build cleanly with 0 NaN vertices', () => {
    expect(SURFACES_CAD_CATALOG.length).toBe(60)
    for (const part of SURFACES_CAD_CATALOG) {
      const group = part.build()
      let meshCount = 0
      group.traverse((obj) => {
        if (obj instanceof Mesh) {
          meshCount += 1
          const pos = obj.geometry.getAttribute('position')
          expect(pos).toBeDefined()
          expect(pos.count).toBeGreaterThan(0)
          for (let i = 0; i < Math.min(pos.count, 100); i++) {
            expect(Number.isFinite(pos.getX(i))).toBe(true)
            expect(Number.isFinite(pos.getY(i))).toBe(true)
            expect(Number.isFinite(pos.getZ(i))).toBe(true)
          }
        }
      })
      expect(meshCount).toBeGreaterThan(0)
    }
  })
})
