/**
 * `surfaces:assembly` — Per-level building surface, envelope & insulation package node.
 * Holds building-wide defaults (climate zone, GA-214 drywall finish level, paint tier,
 * exterior sheathing/siding/roofing, IECC wall & attic insulation, vapor barrier,
 * layer-peel visibility toggles, and user/MCP custom `SurfaceJobRecipe` definitions).
 *
 * Render-safe module: zero `@pascal-app/editor` imports.
 */

import {
  BaseNode,
  type FloorplanGeometry,
  type GeometryContext,
  type NodeDefinition,
  type NodePort,
  nodeType,
  objectId,
} from '@pascal-app/core'
import { Group } from 'three'
import { z } from 'zod'
import { buildAssemblyCutawayCad } from '../cad/surfaces-geometry'
import type { DrywallFinishLevel, InsulationKind, RoofingKind, SheathingKind, SidingKind } from '../surfaces/tables'

export const ClimateZoneEnum = z.enum([
  '1A', '2A', '2B', '3A', '3B', '3C', '4A', '4B', '4C', '5A', '5B', '6A', '6B', '7',
])

export const InsulationKindEnum = z.enum([
  'fiberglass-batt-r13',
  'fiberglass-batt-r19',
  'fiberglass-batt-r21',
  'fiberglass-batt-r30',
  'rockwool-thermal-r15',
  'rockwool-thermal-r23',
  'rockwool-acoustic',
  'blown-cellulose-r38',
  'blown-cellulose-r49',
  'blown-cellulose-r60',
  'blown-fiberglass-r49',
  'spray-foam-closed-cell',
  'spray-foam-open-cell',
  'rigid-foam-xps-r10',
  'rigid-foam-polyiso-r13',
])

export const VaporBarrierEnum = z.enum(['none', 'kraft-faced', 'poly-6mil', 'smart-membrane'])

export const SheathingKindEnum = z.enum([
  'osb-7/16',
  'osb-1/2',
  'osb-5/8',
  'osb-23/32-tg',
  'cdx-plywood-1/2',
  'cdx-plywood-5/8',
  'cdx-plywood-3/4-tg',
  'zip-system-7/16',
  'zip-system-r-sheathing',
  'densglass-exterior',
])

export const SidingKindEnum = z.enum([
  'fiber-cement-lap',
  'vinyl-lap',
  'cedar-wood-lap',
  'board-and-batten',
  'engineered-wood-smartside',
  'stucco-3coat',
  'metal-standing-seam-wall',
  'brick-veneer',
])

export const RoofingKindEnum = z.enum([
  'asphalt-3tab',
  'asphalt-architectural',
  'asphalt-designer',
  'standing-seam-metal',
  'corrugated-metal',
  'clay-tile',
  'concrete-tile',
  'natural-slate',
  'tpo-flat-membrane',
  'epdm-flat-membrane',
  'cedar-shake',
])

export const VisibleSurfaceLayersSchema = z.object({
  sheathing: z.boolean().default(true),
  wrb: z.boolean().default(true),
  insulation: z.boolean().default(true),
  siding: z.boolean().default(true),
  stoneVeneer: z.boolean().default(true),
  drywall: z.boolean().default(true),
  paint: z.boolean().default(true),
  flooring: z.boolean().default(true),
  tiling: z.boolean().default(true),
  roofing: z.boolean().default(true),
  countertops: z.boolean().default(true),
})

export const DEFAULT_VISIBLE_SURFACE_LAYERS = {
  sheathing: true,
  wrb: true,
  insulation: true,
  siding: true,
  stoneVeneer: true,
  drywall: true,
  paint: true,
  flooring: true,
  tiling: true,
  roofing: true,
  countertops: true,
}

export const SurfacesAssemblyNode = BaseNode.extend({
  id: objectId('srfasm'),
  type: nodeType('surfaces:assembly'),
  position: z.tuple([z.number(), z.number(), z.number()]).default([0, 0, 0]),
  rotation: z.number().default(0),
  climateZone: ClimateZoneEnum.default('4A'),
  drywallFinishLevel: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]).default(4),
  paintTier: z.enum(['builder', 'mid-tier', 'premium-pro']).default('mid-tier'),
  exteriorSheathing: SheathingKindEnum.default('osb-7/16'),
  exteriorSiding: SidingKindEnum.default('fiber-cement-lap'),
  roofMaterial: RoofingKindEnum.default('asphalt-architectural'),
  wallInsulationKind: InsulationKindEnum.default('fiberglass-batt-r21'),
  atticInsulationKind: InsulationKindEnum.default('blown-cellulose-r49'),
  includeInsulation: z.boolean().default(true),
  includeAirSealing: z.boolean().default(true),
  vaporBarrier: VaporBarrierEnum.default('kraft-faced'),
  visibleLayers: VisibleSurfaceLayersSchema.default(DEFAULT_VISIBLE_SURFACE_LAYERS),
  /** Custom user/MCP `SurfaceJobRecipe` definitions persisted right on the assembly node. */
  customRecipes: z.record(z.string(), z.unknown()).default({}),
})

export type SurfacesAssemblyNode = z.infer<typeof SurfacesAssemblyNode>

export function getSurfacesAssemblyPorts(node: SurfacesAssemblyNode): NodePort[] {
  const [x, y, zPos] = node.position
  return [
    { id: 'envelope-anchor', position: [x, y, zPos], direction: [0, 1, 0], diameter: 0.1, system: 'surfaces' },
  ]
}

export function buildSurfacesAssemblyGeometry(
  node: SurfacesAssemblyNode,
  _ctx: GeometryContext,
): Group {
  const group = new Group()
  group.name = `surfaces-assembly-${node.id}`
  const cutaway = buildAssemblyCutawayCad({
    preset: 'exterior-wall',
    sidingKind: node.exteriorSiding as SidingKind,
    sheathingKind: node.exteriorSheathing as SheathingKind,
    insulationKind: node.wallInsulationKind as InsulationKind,
    roofingKind: node.roofMaterial as RoofingKind,
  })
  // Pascal's ParametricNodeRenderer applies `node.position` and `node.rotation` on the host group;
  // emit local-space cutaway geometry so transforms are never double-applied.
  cutaway.scale.setScalar(0.5)
  group.add(cutaway)
  return group
}

export function buildSurfacesAssemblyFloorplan(
  node: SurfacesAssemblyNode,
  _ctx: GeometryContext,
): FloorplanGeometry {
  const [x, , zPos] = node.position
  return {
    kind: 'group',
    children: [
      { kind: 'circle', cx: x, cy: zPos, r: 0.22, stroke: '#38bdf8', strokeWidth: 0.03, fill: 'rgba(56,189,248,0.2)' },
    ],
  }
}

export const surfacesAssemblyRenderDefinition: NodeDefinition<typeof SurfacesAssemblyNode> = {
  kind: 'surfaces:assembly',
  schemaVersion: 1,
  schema: SurfacesAssemblyNode,
  category: 'structure',
  defaults: () => ({
    object: 'node',
    parentId: null,
    visible: true,
    metadata: {},
    name: 'Building Surface & Insulation Package',
    position: [0, 0, 0],
    rotation: 0,
    climateZone: '4A',
    drywallFinishLevel: 4 as DrywallFinishLevel,
    paintTier: 'mid-tier',
    exteriorSheathing: 'osb-7/16',
    exteriorSiding: 'fiber-cement-lap',
    roofMaterial: 'asphalt-architectural',
    wallInsulationKind: 'fiberglass-batt-r21',
    atticInsulationKind: 'blown-cellulose-r49',
    includeInsulation: true,
    includeAirSealing: true,
    vaporBarrier: 'kraft-faced',
    visibleLayers: { ...DEFAULT_VISIBLE_SURFACE_LAYERS },
    customRecipes: {},
  }),
  capabilities: {
    selectable: { hitVolume: 'bbox' },
    movable: { axes: ['x', 'y', 'z'], gridSnap: true },
    rotatable: { axes: ['y'], snapAngles: [Math.PI / 2] },
    duplicable: true,
    deletable: true,
    snappable: {},
  },
  geometry: buildSurfacesAssemblyGeometry,
  geometryKey: (n) =>
    JSON.stringify([
      n.exteriorSiding,
      n.exteriorSheathing,
      n.wallInsulationKind,
      n.roofMaterial,
      n.visibleLayers,
    ]),
  ports: getSurfacesAssemblyPorts,
  floorplan: buildSurfacesAssemblyFloorplan,
  presentation: {
    label: 'Building Surface Package',
    description: 'Whole-building architectural surface, insulation, envelope, and custom job-recipe assembly.',
    icon: { kind: 'iconify', name: 'lucide:layers' },
    paletteSection: 'structure',
  },
  mcp: {
    description: 'Per-level building surface, insulation, and custom job-material recipe orchestrator.',
  },
}
