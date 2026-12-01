/**
 * `surfaces:roof-finish` — Editable roofing & roof-deck sheathing job node.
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
import { buildRoofSurfaceCad } from '../cad/surfaces-geometry'
import type { RoofingKind } from '../surfaces/tables'
import { RoofingKindEnum, SheathingKindEnum } from './assembly'

export const SoffitFasciaKindEnum = z.enum([
  'vinyl-vented-soffit',
  'aluminum-vented-soffit',
  'fiber-cement-vented-soffit',
  'cedar-tg-soffit',
])

export const SurfacesRoofFinishNode = BaseNode.extend({
  id: objectId('srfrf'),
  type: nodeType('surfaces:roof-finish'),
  hostRoofId: z.string().optional(),
  position: z.tuple([z.number(), z.number(), z.number()]).default([0, 2.8, 0]),
  rotation: z.number().default(0),
  roofType: z.enum(['flat', 'shed', 'gable', 'hip', 'dutch', 'mansard', 'conical']).default('gable'),
  widthM: z.number().min(0.5).max(80).default(10),
  depthM: z.number().min(0.5).max(80).default(8),
  pitchDeg: z.number().min(0).max(60).default(26.57),
  roofingKind: RoofingKindEnum.default('asphalt-architectural'),
  underlaymentKind: z.enum(['synthetic', 'felt-15', 'felt-30', 'high-temp-ice-water']).default('synthetic'),
  nailPattern: z.enum(['standard-4', 'high-wind-6']).default('standard-4'),
  includeRoofSheathing: z.boolean().default(true),
  roofSheathingKind: SheathingKindEnum.default('osb-5/8'),
  includeIceShield: z.boolean().default(true),
  includeDripEdge: z.boolean().default(true),
  includeRidgeVent: z.boolean().default(true),
  hasSoffitIntake: z.boolean().default(true),
  includeSoffitFascia: z.boolean().default(true),
  soffitFasciaKind: SoffitFasciaKindEnum.default('vinyl-vented-soffit'),
  pipeBoots: z.number().int().min(0).max(30).default(2),
  colorHex: z.string().optional(),
  customRecipeId: z.string().optional(),
  recipeOverride: z.record(z.string(), z.unknown()).optional(),
})

export type SurfacesRoofFinishNode = z.infer<typeof SurfacesRoofFinishNode>

function resolveRoofColorHex(node: SurfacesRoofFinishNode): string | undefined {
  if (typeof node.colorHex === 'string' && node.colorHex.trim()) return node.colorHex.trim()
  const meta = node.metadata as Record<string, unknown> | undefined
  const mColor = meta?.colorHex
  return typeof mColor === 'string' && mColor.trim() ? mColor.trim() : undefined
}

export function getSurfacesRoofFinishPorts(node: SurfacesRoofFinishNode): NodePort[] {
  const [x, y, zPos] = node.position
  return [
    { id: 'roof-peak', position: [x, y, zPos], direction: [0, 1, 0], diameter: 0.1, system: 'surfaces' },
  ]
}

export function buildSurfacesRoofFinishGeometry(
  node: SurfacesRoofFinishNode,
  _ctx: GeometryContext,
): Group {
  const group = new Group()
  group.name = `surfaces-roof-${node.id}`
  const cad = buildRoofSurfaceCad({
    roofType: node.roofType,
    widthM: node.widthM,
    depthM: node.depthM,
    pitchDeg: node.pitchDeg,
    roofingKind: node.roofingKind as RoofingKind,
    colorHex: resolveRoofColorHex(node),
  })
  // Pascal's ParametricNodeRenderer applies `node.position` and `node.rotation` on the host group;
  // geometry builders must emit local-space children so transforms are never double-applied.
  group.add(cad)
  return group
}

export function buildSurfacesRoofFinishFloorplan(
  node: SurfacesRoofFinishNode,
  _ctx: GeometryContext,
): FloorplanGeometry {
  const [cx, , cz] = node.position
  const stroke = '#64748b'
  if (node.roofType === 'conical') {
    return {
      kind: 'group',
      children: [
        {
          kind: 'circle',
          cx,
          cy: cz,
          r: Math.max(node.widthM, node.depthM) / 2,
          stroke,
          strokeWidth: 0.04,
        },
      ],
    }
  }
  const hw = node.widthM / 2
  const hd = node.depthM / 2
  const yaw = typeof node.rotation === 'number' && Number.isFinite(node.rotation) ? node.rotation : 0
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  const localCorners: ReadonlyArray<readonly [number, number]> = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ]
  const corners: Array<[number, number]> = localCorners.map(([lx, lz]) => [
    cx + lx * cos + lz * sin,
    cz - lx * sin + lz * cos,
  ])
  return {
    kind: 'group',
    children: corners.map((a, i) => {
      const b = corners[(i + 1) % corners.length]!
      return { kind: 'line', x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke, strokeWidth: 0.04 }
    }),
  }
}

export const surfacesRoofFinishRenderDefinition: NodeDefinition<typeof SurfacesRoofFinishNode> = {
  kind: 'surfaces:roof-finish',
  schemaVersion: 1,
  schema: SurfacesRoofFinishNode,
  category: 'structure',
  defaults: () => ({
    object: 'node',
    parentId: null,
    visible: true,
    metadata: {},
    name: 'Roof Finish System',
    position: [0, 2.8, 0],
    rotation: 0,
    roofType: 'gable',
    widthM: 10,
    depthM: 8,
    pitchDeg: 26.57,
    roofingKind: 'asphalt-architectural',
    underlaymentKind: 'synthetic',
    nailPattern: 'standard-4',
    includeRoofSheathing: true,
    roofSheathingKind: 'osb-5/8',
    includeIceShield: true,
    includeDripEdge: true,
    includeRidgeVent: true,
    hasSoffitIntake: true,
    includeSoffitFascia: true,
    soffitFasciaKind: 'vinyl-vented-soffit',
    pipeBoots: 2,
  }),
  capabilities: {
    selectable: { hitVolume: 'bbox' },
    movable: { axes: ['x', 'y', 'z'], gridSnap: true },
    rotatable: { axes: ['y'], snapAngles: [Math.PI / 2] },
    duplicable: true,
    deletable: true,
    snappable: {},
  },
  geometry: buildSurfacesRoofFinishGeometry,
  geometryKey: (n) =>
    JSON.stringify([n.roofType, n.widthM, n.depthM, n.pitchDeg, n.roofingKind, resolveRoofColorHex(n)]),
  ports: getSurfacesRoofFinishPorts,
  floorplan: buildSurfacesRoofFinishFloorplan,
  presentation: {
    label: 'Roof Finish System',
    description: 'Shingles, standing seam metal, clay/concrete tile, slate, or TPO/EPDM flat roof + decking & flashing.',
    icon: { kind: 'iconify', name: 'lucide:home' },
    paletteSection: 'structure',
  },
  mcp: {
    description: 'Roofing and roof-deck sheathing job node with pitch multipliers, underlayment, ice shield, and ridge ventilation.',
  },
}
