/**
 * `surfaces:counter-slab` — Editable 3D Granite, Marble, Quartz, Quartzite, Soapstone,
 * Butcher Block, Architectural Concrete, or Sintered Porcelain slab surface node.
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
import { buildCounterSlabCad } from '../cad/surfaces-geometry'
import type { CounterEdgeProfile, StoneSlabKind } from '../surfaces/tables'

export const StoneSlabKindEnum = z.enum([
  'granite-polished',
  'granite-honed',
  'granite-leathered',
  'marble-carrara-polished',
  'marble-calacatta-honed',
  'marble-emperador',
  'quartz-engineered',
  'quartzite-natural',
  'soapstone',
  'butcher-block',
  'concrete-architectural',
  'porcelain-slab-sintered',
])

export const CounterEdgeProfileEnum = z.enum([
  'eased',
  'bullnose',
  'bevel',
  'ogee',
  'mitered-waterfall',
])

export const CounterApplicationEnum = z.enum([
  'kitchen-counter',
  'island',
  'vanity',
  'full-backsplash',
  'hearth',
  'bar-top',
])

export const SurfacesCounterSlabNode = BaseNode.extend({
  id: objectId('srfsl'),
  type: nodeType('surfaces:counter-slab'),
  position: z.tuple([z.number(), z.number(), z.number()]).default([0, 0.914, 0]),
  rotation: z.number().default(0),
  roomName: z.string().default('Kitchen'),
  application: CounterApplicationEnum.default('kitchen-counter'),
  slabKind: StoneSlabKindEnum.default('granite-polished'),
  thicknessCm: z.union([z.literal(2), z.literal(3)]).default(3),
  lengthM: z.number().min(0.4).max(12).default(2.44),
  depthM: z.number().min(0.3).max(3).default(0.65),
  edgeProfile: CounterEdgeProfileEnum.default('eased'),
  cutoutCount: z.number().int().min(0).max(6).default(1),
  overhangIn: z.number().min(0).max(24).default(1.5),
  hasSupportBrackets: z.boolean().default(true),
  sealed: z.boolean().default(true),
  includeBacksplash: z.boolean().default(true),
  colorHex: z.string().optional(),
  customRecipeId: z.string().optional(),
  recipeOverride: z.record(z.string(), z.unknown()).optional(),
})

export type SurfacesCounterSlabNode = z.infer<typeof SurfacesCounterSlabNode>

function resolveCounterSlabColorHex(node: SurfacesCounterSlabNode): string | undefined {
  if (typeof node.colorHex === 'string' && node.colorHex.trim()) return node.colorHex.trim()
  const meta = node.metadata as Record<string, unknown> | undefined
  const mColor = meta?.colorHex
  return typeof mColor === 'string' && mColor.trim() ? mColor.trim() : undefined
}

export function getSurfacesCounterSlabPorts(node: SurfacesCounterSlabNode): NodePort[] {
  const [x, y, zPos] = node.position
  return [
    { id: 'slab-center', position: [x, y, zPos], direction: [0, 1, 0], diameter: 0.08, system: 'surfaces' },
  ]
}

export function buildSurfacesCounterSlabGeometry(
  node: SurfacesCounterSlabNode,
  _ctx: GeometryContext,
): Group {
  const group = new Group()
  group.name = `surfaces-counter-slab-${node.id}`
  const cad = buildCounterSlabCad({
    lengthM: node.lengthM,
    depthM: node.depthM,
    thicknessCm: node.thicknessCm,
    slabKind: node.slabKind as StoneSlabKind,
    edgeProfile: node.edgeProfile as CounterEdgeProfile,
    cutoutCount: node.cutoutCount,
    includeBacksplash: node.includeBacksplash && node.application !== 'full-backsplash',
    overhangIn: node.overhangIn,
    hasSupportBrackets: node.hasSupportBrackets,
    colorHex: resolveCounterSlabColorHex(node),
  })
  // Pascal's ParametricNodeRenderer applies `node.position` and `node.rotation` on the host group;
  // geometry builders must emit local-space children so transforms are never double-applied.
  group.add(cad)
  return group
}

export function buildSurfacesCounterSlabFloorplan(
  node: SurfacesCounterSlabNode,
  _ctx: GeometryContext,
): FloorplanGeometry {
  const [cx, , cz] = node.position
  const hl = node.lengthM / 2
  const hd = node.depthM / 2
  const yaw = typeof node.rotation === 'number' && Number.isFinite(node.rotation) ? node.rotation : 0
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  const localCorners: ReadonlyArray<readonly [number, number]> = [
    [-hl, -hd],
    [hl, -hd],
    [hl, hd],
    [-hl, hd],
  ]
  const corners: Array<[number, number]> = localCorners.map(([lx, lz]) => [
    cx + lx * cos + lz * sin,
    cz - lx * sin + lz * cos,
  ])
  const stroke = node.slabKind.startsWith('marble-') ? '#c084fc' : '#64748b'
  return {
    kind: 'group',
    children: corners.map((a, i) => {
      const b = corners[(i + 1) % corners.length]!
      return { kind: 'line', x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke, strokeWidth: 0.03 }
    }),
  }
}

export const surfacesCounterSlabRenderDefinition: NodeDefinition<typeof SurfacesCounterSlabNode> = {
  kind: 'surfaces:counter-slab',
  schemaVersion: 1,
  schema: SurfacesCounterSlabNode,
  category: 'furnish',
  defaults: () => ({
    object: 'node',
    parentId: null,
    visible: true,
    metadata: {},
    name: '3cm Granite Countertop Slab',
    position: [0, 0.914, 0],
    rotation: 0,
    roomName: 'Kitchen',
    application: 'kitchen-counter',
    slabKind: 'granite-polished',
    thicknessCm: 3,
    lengthM: 2.44,
    depthM: 0.65,
    edgeProfile: 'eased',
    cutoutCount: 1,
    overhangIn: 1.5,
    hasSupportBrackets: true,
    sealed: true,
    includeBacksplash: true,
  }),
  capabilities: {
    selectable: { hitVolume: 'bbox' },
    movable: { axes: ['x', 'y', 'z'], gridSnap: true },
    rotatable: { axes: ['y'], snapAngles: [Math.PI / 2] },
    duplicable: true,
    deletable: true,
    snappable: {},
  },
  geometry: buildSurfacesCounterSlabGeometry,
  geometryKey: (n) =>
    JSON.stringify([
      n.application,
      n.lengthM,
      n.depthM,
      n.thicknessCm,
      n.slabKind,
      n.edgeProfile,
      n.cutoutCount,
      n.includeBacksplash,
      n.overhangIn,
      n.hasSupportBrackets,
      resolveCounterSlabColorHex(n),
    ]),
  ports: getSurfacesCounterSlabPorts,
  floorplan: buildSurfacesCounterSlabFloorplan,
  presentation: {
    label: 'Granite / Marble Stone Slab',
    description: '3D natural granite, Carrara/Calacatta marble, quartz, quartzite, or butcher block countertop/vanity/hearth.',
    icon: { kind: 'iconify', name: 'lucide:gem' },
    paletteSection: 'furnish',
  },
  mcp: {
    description: 'Granite, marble, quartz, or natural stone slab countertop/vanity/hearth node with edge profile, cutouts, and corbel sizing.',
  },
}
