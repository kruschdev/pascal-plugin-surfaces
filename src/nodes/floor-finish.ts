/**
 * `surfaces:floor-finish` — Editable room floor, tile/wet-area, and ceiling finish job node.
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
import { buildFloorSurfaceCad } from '../cad/surfaces-geometry'
import type { CeilingSystemKind, DeckingKind, FlooringKind, TileAreaKind, TileMaterialKind } from '../surfaces/tables'
import { DrywallBoardEnum, PaintFinishEnum, TrimPackageKindEnum } from './wall-finish'

export const FlooringKindEnum = z.enum([
  'solid-hardwood',
  'engineered-hardwood',
  'lvp-click-lock',
  'laminate',
  'carpet',
  'natural-stone-floor',
  'polished-concrete',
  'epoxy-garage-floor',
  'cork',
  'bamboo',
])

export const FlooringInstallMethodEnum = z.enum([
  'nail-down',
  'glue-down',
  'float',
  'click-lock',
  'stretch',
  'thinset',
  'coat',
])

export const FlooringPatternEnum = z.enum(['straight', 'diagonal', 'chevron', 'herringbone'])

export const TileMaterialEnum = z.enum([
  'porcelain',
  'ceramic',
  'marble-tile',
  'granite-tile',
  'travertine',
  'slate',
  'glass-mosaic',
  'zellige',
  'terrazzo',
])

export const TileSizeEnum = z.enum([
  '12x12',
  '12x24',
  '18x18',
  '24x24',
  '6x24-plank',
  '8x48-plank',
  'subway-3x6',
  'subway-4x12',
  'hex-1',
  'hex-2',
  'penny',
  'mosaic-1x1',
  'mosaic-2x2',
])

export const TileAreaEnum = z.enum([
  'floor',
  'shower-surround',
  'tub-surround',
  'shower-floor',
  'backsplash',
  'niche',
  'accent-wall',
  'hearth',
  'pool-waterline',
])

export const TilePatternEnum = z.enum([
  'straight-stack',
  'brick-offset',
  'diagonal',
  'herringbone',
  'chevron',
  'versailles',
])

export const CeilingSystemEnum = z.enum([
  'drywall-flat',
  'act-drop-2x2',
  'act-drop-2x4',
  'tg-cedar-plank',
  'tg-pine-plank',
  'pressed-tin-tile',
  'exposed-painted-deck',
])

export const DeckingKindEnum = z.enum([
  'composite-trex',
  'pressure-treated-pine',
  'western-red-cedar-deck',
  'ipe-hardwood-deck',
  'porcelain-exterior-paver',
  'concrete-paver-patio',
  'waterproof-deck-membrane',
])

export const SurfacesFloorFinishNode = BaseNode.extend({
  id: objectId('srffl'),
  type: nodeType('surfaces:floor-finish'),
  roomId: z.string().optional(),
  roomName: z.string().default('Living Room'),
  roomKind: z.string().default('living'),
  polygon: z.array(z.tuple([z.number(), z.number()])).default([
    [0, 0],
    [4, 0],
    [4, 4],
    [0, 4],
  ]),
  elevationY: z.number().default(0.015),
  ceilingHeightM: z.number().min(1.5).max(8).default(2.7432),
  jobDomain: z.enum(['flooring', 'tiling', 'decking', 'ceiling']).default('flooring'),
  // Flooring
  flooringKind: FlooringKindEnum.default('solid-hardwood'),
  installMethod: FlooringInstallMethodEnum.default('nail-down'),
  flooringPattern: FlooringPatternEnum.default('straight'),
  needsLeveling: z.boolean().default(false),
  substrateWood: z.boolean().default(true),
  substrateConcrete: z.boolean().default(false),
  includeVaporBarrier: z.boolean().default(true),
  // Tiling
  tileMaterial: TileMaterialEnum.default('porcelain'),
  tileSize: TileSizeEnum.default('12x24'),
  tileAreaKind: TileAreaEnum.default('floor'),
  tilePattern: TilePatternEnum.default('brick-offset'),
  groutKind: z.enum(['sanded', 'unsanded', 'epoxy']).default('sanded'),
  includeBackerBoard: z.boolean().default(true),
  includeWaterproofing: z.boolean().default(false),
  explicitAreaSqft: z.number().min(0).optional(),
  // Exterior Decking / Patio Hardscape
  deckingKind: DeckingKindEnum.default('composite-trex'),
  // Ceiling Finish & Interior Trim Package
  includeCeilingDrywall: z.boolean().default(true),
  ceilingSystem: CeilingSystemEnum.default('drywall-flat'),
  ceilingDrywallBoard: DrywallBoardEnum.default('standard-1/2'),
  ceilingPaintFinish: PaintFinishEnum.default('flat'),
  includeTrimPackage: z.boolean().default(false),
  trimPackage: TrimPackageKindEnum.default('craftsman-square'),
  customRecipeId: z.string().optional(),
  recipeOverride: z.record(z.string(), z.unknown()).optional(),
})

export type SurfacesFloorFinishNode = z.infer<typeof SurfacesFloorFinishNode>

export function getSurfacesFloorFinishPorts(node: SurfacesFloorFinishNode): NodePort[] {
  const p = node.polygon[0] ?? [0, 0]
  return [
    { id: 'floor-origin', position: [p[0], node.elevationY, p[1]], direction: [0, 1, 0], diameter: 0.05, system: 'surfaces' },
  ]
}

export function buildSurfacesFloorFinishGeometry(
  node: SurfacesFloorFinishNode,
  _ctx: GeometryContext,
): Group {
  return buildFloorSurfaceCad({
    polygon: node.polygon,
    elevationY: node.elevationY,
    ceilingHeightM: node.ceilingHeightM,
    jobDomain: node.jobDomain,
    flooringKind: node.flooringKind as FlooringKind,
    tileMaterial: node.tileMaterial as TileMaterialKind,
    tileAreaKind: node.tileAreaKind as TileAreaKind,
    deckingKind: node.deckingKind as DeckingKind,
    ceilingSystem: node.ceilingSystem as CeilingSystemKind,
  })
}

export function buildSurfacesFloorFinishFloorplan(
  node: SurfacesFloorFinishNode,
  _ctx: GeometryContext,
): FloorplanGeometry {
  const poly = node.polygon
  if (poly.length < 3) return { kind: 'group', children: [] }
  const stroke =
    node.jobDomain === 'tiling'
      ? '#14b8a6'
      : node.jobDomain === 'decking'
        ? '#92400e'
        : node.jobDomain === 'ceiling'
          ? '#64748b'
          : '#b45309'
  const children: FloorplanGeometry[] = []
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!
    const b = poly[(i + 1) % poly.length]!
    children.push({ kind: 'line', x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke, strokeWidth: 0.03 })
  }
  return { kind: 'group', children }
}

export const surfacesFloorFinishRenderDefinition: NodeDefinition<typeof SurfacesFloorFinishNode> = {
  kind: 'surfaces:floor-finish',
  schemaVersion: 1,
  schema: SurfacesFloorFinishNode,
  category: 'structure',
  defaults: () => ({
    object: 'node',
    parentId: null,
    visible: true,
    metadata: {},
    name: 'Floor / Tile & Ceiling Finish',
    roomName: 'Living Room',
    roomKind: 'living',
    polygon: [
      [0, 0],
      [4, 0],
      [4, 4],
      [0, 4],
    ],
    elevationY: 0.015,
    ceilingHeightM: 2.7432,
    jobDomain: 'flooring',
    flooringKind: 'solid-hardwood',
    installMethod: 'nail-down',
    flooringPattern: 'straight',
    needsLeveling: false,
    substrateWood: true,
    substrateConcrete: false,
    includeVaporBarrier: true,
    tileMaterial: 'porcelain',
    tileSize: '12x24',
    tileAreaKind: 'floor',
    tilePattern: 'brick-offset',
    groutKind: 'sanded',
    includeBackerBoard: true,
    includeWaterproofing: false,
    deckingKind: 'composite-trex',
    includeCeilingDrywall: true,
    ceilingSystem: 'drywall-flat',
    ceilingDrywallBoard: 'standard-1/2',
    ceilingPaintFinish: 'flat',
    includeTrimPackage: false,
    trimPackage: 'craftsman-square',
  }),
  capabilities: {
    selectable: { hitVolume: 'bbox' },
    movable: { axes: ['x', 'y', 'z'], gridSnap: true },
    duplicable: true,
    deletable: true,
    snappable: {},
  },
  geometry: buildSurfacesFloorFinishGeometry,
  geometryKey: (n) =>
    JSON.stringify([
      n.polygon,
      n.elevationY,
      n.ceilingHeightM,
      n.jobDomain,
      n.flooringKind,
      n.tileMaterial,
      n.tileAreaKind,
      n.deckingKind,
      n.ceilingSystem,
    ]),
  ports: getSurfacesFloorFinishPorts,
  floorplan: buildSurfacesFloorFinishFloorplan,
  presentation: {
    label: 'Floor / Tile / Decking / Ceiling Finish',
    description:
      'Room flooring, tiling & wet-area waterproofing, exterior decking/patio pavers, architectural ceilings, and interior trim.',
    icon: { kind: 'iconify', name: 'lucide:grid-3x3' },
    paletteSection: 'structure',
  },
  mcp: {
    description:
      'Flooring, tiling, waterproofing, exterior decking/patio, architectural ceiling, and trim job node.',
  },
}
