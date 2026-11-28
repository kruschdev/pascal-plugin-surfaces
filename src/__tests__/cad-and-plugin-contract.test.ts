import { describe, expect, test } from 'bun:test'
import { surfacesAgentOperations } from '../agent-operations'
import { surfacesAgentTools } from '../agent-tools'
import {
  buildAssemblyCutawayCad,
  buildCounterSlabCad,
  buildFloorSurfaceCad,
  buildRoofSurfaceCad,
  buildWallSurfaceCad,
  createSurfacesMaterialPool,
} from '../cad'
import {
  SURFACES_PLUGIN_ID,
  surfacesChatExtension,
  surfacesHostPanel,
  surfacesPlugin,
  surfacesRenderPlugin,
  surfacesScheduleView,
} from '../index'
import {
  SurfacesAssemblyNode,
  SurfacesCounterSlabNode,
  SurfacesFloorFinishNode,
  SurfacesRoofFinishNode,
  SurfacesWallFinishNode,
  buildSurfacesCounterSlabGeometry,
  buildSurfacesFloorFinishGeometry,
  buildSurfacesRoofFinishGeometry,
  buildSurfacesWallFinishGeometry,
} from '../render'

describe('3D CAD Builders, Plugin API v1 Contract & MCP Agent Operations', () => {
  test('fresh-per-build PBR material pool returns distinct material instances and disposes cleanly', () => {
    const p1 = createSurfacesMaterialPool()
    const p2 = createSurfacesMaterialPool()
    const m1 = p1.stoneSlabFor('granite-polished')
    const m2 = p2.stoneSlabFor('granite-polished')
    expect(m1).not.toBe(m2)
    expect(m1.roughness).toBeLessThan(0.2)
    p1.dispose()
    p2.dispose()
  })

  test('builds valid Three.js geometry for all 5 surface types & all 3 cutaway presets', () => {
    const wallG = buildWallSurfaceCad({ start: [0, 0], end: [4, 0], heightM: 2.74, side: 'exterior', jobDomain: 'stone-veneer', stoneVeneerKind: 'manufactured-stone-veneer' })
    const floorG = buildFloorSurfaceCad({ polygon: [[0, 0], [4, 0], [4, 3], [0, 3]], elevationY: 0.015, jobDomain: 'flooring', flooringKind: 'solid-hardwood' })
    const roofG = buildRoofSurfaceCad({ roofType: 'gable', widthM: 10, depthM: 8, pitchDeg: 26.57, roofingKind: 'standing-seam-metal' })
    const slabG = buildCounterSlabCad({ lengthM: 2.4, depthM: 0.9, thicknessCm: 3, slabKind: 'marble-calacatta-honed', edgeProfile: 'mitered-waterfall', includeBacksplash: true, overhangIn: 12 })

    expect(wallG.children.length).toBeGreaterThan(0)
    expect(floorG.children.length).toBeGreaterThan(0)
    expect(roofG.children.length).toBeGreaterThan(3) // slopes + ridge + standing seam ribs
    expect(slabG.children.length).toBeGreaterThanOrEqual(4) // slab + waterfall skirt + backsplash + corbels

    for (const preset of ['exterior-wall', 'wet-shower-wall', 'roof-attic-stack'] as const) {
      const cut = buildAssemblyCutawayCad({ preset })
      expect(cut.children.length).toBeGreaterThanOrEqual(5)
    }

    // Node render geometry hooks
    const ctx = {} as never
    expect(buildSurfacesWallFinishGeometry(SurfacesWallFinishNode.parse({}), ctx).children.length).toBeGreaterThan(0)
    expect(buildSurfacesFloorFinishGeometry(SurfacesFloorFinishNode.parse({}), ctx).children.length).toBeGreaterThan(0)
    expect(buildSurfacesRoofFinishGeometry(SurfacesRoofFinishNode.parse({}), ctx).children.length).toBeGreaterThan(0)
    expect(buildSurfacesCounterSlabGeometry(SurfacesCounterSlabNode.parse({}), ctx).children.length).toBeGreaterThan(0)
    expect(SurfacesAssemblyNode.parse({}).type).toBe('surfaces:assembly')
  })

  test('Plugin API v1 manifest, UI extensions & 8 MCP agent tools/operations align 1:1', () => {
    expect(surfacesPlugin.id).toBe(SURFACES_PLUGIN_ID)
    expect(surfacesPlugin.apiVersion).toBe(1)
    expect(surfacesPlugin.nodes?.length).toBe(5)
    expect(surfacesRenderPlugin.nodes?.length).toBe(5)
    expect(surfacesHostPanel.pluginId).toBe(SURFACES_PLUGIN_ID)
    expect(surfacesScheduleView.pluginId).toBe(SURFACES_PLUGIN_ID)
    expect(surfacesAgentTools.tools.length).toBe(8)

    for (const t of surfacesAgentTools.tools) {
      expect(typeof (surfacesAgentOperations as Record<string, unknown>)[t.name]).toBe('function')
      expect(surfacesChatExtension.cards?.[t.name]).toBeDefined()
    }

    // Exercise custom recipe authoring + schedule + audit through headless operations
    const baseNodes = {
      lvl_1: { id: 'lvl_1', type: 'level', name: 'Main Floor', level: 0 },
    } as never
    const defRes = surfacesAgentOperations.surfaces_define_recipe(
      baseNodes,
      {
        recipeId: 'custom:accent-slate',
        domain: 'stone-veneer',
        label: 'Custom Interior Slate Feature Wall',
        rules: [
          { id: 'slate', skuId: 'sv-natural-thin', role: 'primary', driver: 'net-area-sqft', applyWaste: true },
        ],
      },
      { activeLevelId: 'lvl_1' },
    )
    expect(defRes.result.recipeId).toBe('custom:accent-slate')
    expect(defRes.changes.create?.length).toBe(1)

    const slabRes = surfacesAgentOperations.surfaces_place_counter_slab(
      baseNodes,
      { slabKind: 'granite-leathered', roomName: 'Kitchen', lengthM: 3.0, depthM: 0.7 },
      { activeLevelId: 'lvl_1' },
    )
    expect(slabRes.result.slabKind).toBe('granite-leathered')
    expect(slabRes.changes.create?.length).toBe(1)
  })
})
