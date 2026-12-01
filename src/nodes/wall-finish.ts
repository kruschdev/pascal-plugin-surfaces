/**
 * `surfaces:wall-finish` — Editable interior or exterior wall surface job node
 * (Drywall + GA-214 Finish + Paint, Sheathing + WRB + Siding, Stone Veneer, or Wall Tile).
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
import { buildWallSurfaceCad } from '../cad/surfaces-geometry'
import type {
  DrywallBoardKind,
  PaintFinish,
  PlasterKind,
  SheathingKind,
  SidingKind,
  StoneVeneerKind,
  TileMaterialKind,
  TrimPackageKind,
  WallPanelingKind,
} from '../surfaces/tables'
import { InsulationKindEnum, SheathingKindEnum, SidingKindEnum } from './assembly'

export const DrywallBoardEnum = z.enum([
  'standard-1/2',
  'mold-resistant-1/2',
  'fire-rated-type-x-5/8',
  'ceiling-sag-resistant-5/8',
  'soundproof-5/8',
  'abuse-resistant-1/2',
])

export const DrywallTextureEnum = z.enum([
  'smooth',
  'orange-peel',
  'knockdown',
  'skip-trowel',
  'popcorn',
  'level-5-skim',
])

export const PaintTypeEnum = z.enum([
  'interior-latex',
  'exterior-acrylic',
  'enamel-alkyd-urethane',
  'primer-pva',
  'primer-stain-blocking',
  'primer-masonry-bonding',
  'epoxy-2part',
  'wood-stain-poly',
  'elastomeric-stucco',
  'limewash-mineral',
])

export const PaintFinishEnum = z.enum(['flat', 'matte', 'eggshell', 'satin', 'semi-gloss', 'high-gloss'])

export const StoneVeneerKindEnum = z.enum([
  'manufactured-stone-veneer',
  'natural-thin-stone-veneer',
  'full-bed-natural-stone',
  'thin-brick-veneer',
  'clay-brick-veneer',
  'cmu-split-face',
])

export const WrbKindEnum = z.enum(['none', 'tyvek-housewrap', 'grade-d-2layer', 'zip-integrated-tape'])

export const WallPanelingKindEnum = z.enum([
  'shiplap-mdf',
  'shiplap-pine',
  'beadboard-wainscoting',
  'acoustic-wood-slat',
  'frp-wet-wall',
  'wallpaper-vinyl',
  'wallpaper-grasscloth',
])

export const PlasterKindEnum = z.enum([
  'venetian-lime-plaster',
  'tadelakt-waterproof',
  'microcement-seamless',
  'roman-clay',
  'gypsum-veneer-plaster',
])

export const TrimPackageKindEnum = z.enum([
  'builder-colonial',
  'craftsman-square',
  'modern-minimal',
  'luxury-crown-wainscot',
])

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

export const SurfacesWallFinishNode = BaseNode.extend({
  id: objectId('srfwl'),
  type: nodeType('surfaces:wall-finish'),
  hostWallId: z.string().optional(),
  start: z.tuple([z.number(), z.number()]).default([0, 0]),
  end: z.tuple([z.number(), z.number()]).default([4, 0]),
  heightM: z.number().min(0.3).max(12).default(2.7432),
  wallThicknessM: z.number().min(0.05).max(0.6).default(0.15),
  openings: z
    .array(
      z.object({
        startU: z.number(),
        endU: z.number(),
        sillYM: z.number(),
        headYM: z.number(),
      }),
    )
    .default([]),
  side: z.enum(['interior', 'exterior', 'both']).default('interior'),
  exteriorNormalSign: z.union([z.literal(-1), z.literal(0), z.literal(1)]).default(0),
  jobDomain: z
    .enum(['drywall', 'paint', 'sheathing', 'siding', 'stone-veneer', 'tiling', 'wall-paneling', 'plaster', 'trim'])
    .default('drywall'),
  roomName: z.string().default('Living Room'),
  roomKind: z.string().default('living'),
  // Drywall & GA-214
  drywallBoard: DrywallBoardEnum.default('standard-1/2'),
  drywallSheetSize: z.enum(['4x8', '4x10', '4x12']).default('4x8'),
  drywallFinishLevel: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]).default(4),
  drywallTexture: DrywallTextureEnum.default('smooth'),
  drywallLayers: z.number().int().min(1).max(3).default(1),
  studSpacing: z.enum(['16oc', '24oc']).default('16oc'),
  // Paint
  includePaint: z.boolean().default(true),
  paintType: PaintTypeEnum.default('interior-latex'),
  paintFinish: PaintFinishEnum.default('eggshell'),
  paintTier: z.enum(['builder', 'mid-tier', 'premium-pro']).default('mid-tier'),
  paintCoats: z.number().int().min(1).max(4).default(2),
  includePrimer: z.boolean().default(true),
  colorHex: z.string().optional(),
  // Exterior Sheathing / WRB / Siding / Stone Veneer / Insulation
  includeSheathing: z.boolean().default(true),
  sheathingKind: SheathingKindEnum.default('osb-7/16'),
  wrbKind: WrbKindEnum.default('tyvek-housewrap'),
  sidingKind: SidingKindEnum.default('fiber-cement-lap'),
  stoneVeneerKind: StoneVeneerKindEnum.optional(),
  insulationKind: InsulationKindEnum.optional(),
  includeWeepScreed: z.boolean().default(true),
  gradeClearanceIn: z.number().min(0).max(24).default(6),
  /** Optional sloped/stepped bottom grade contour along wall length `u` (meters). */
  gradeProfile: z.array(z.object({ u: z.number(), bottomYM: z.number() })).optional(),
  /** True when the wall base is an engineered concrete retaining wall (exempt from earth-clearance siding rule). */
  isRetainingWall: z.boolean().optional(),
  // Wall Tile Accent, Paneling, Plaster & Trim
  tileMaterial: TileMaterialEnum.optional(),
  tileSize: TileSizeEnum.optional(),
  tileAreaKind: TileAreaEnum.optional(),
  tilePattern: TilePatternEnum.optional(),
  groutKind: z.enum(['sanded', 'unsanded', 'epoxy']).optional(),
  includeBackerBoard: z.boolean().optional(),
  includeWaterproofing: z.boolean().optional(),
  panelingKind: WallPanelingKindEnum.optional(),
  plasterKind: PlasterKindEnum.optional(),
  trimPackage: TrimPackageKindEnum.optional(),
  /** Optional custom `SurfaceJobRecipe` ID bound to this node. */
  customRecipeId: z.string().optional(),
  /** Optional per-node declarative `RecipeOverride` JSON. */
  recipeOverride: z.record(z.string(), z.unknown()).optional(),
})

export type SurfacesWallFinishNode = z.infer<typeof SurfacesWallFinishNode>

export function getSurfacesWallFinishPorts(node: SurfacesWallFinishNode): NodePort[] {
  const [sx, sz] = node.start
  const [ex, ez] = node.end
  return [
    { id: 'wall-start', position: [sx, node.heightM / 2, sz], direction: [0, 1, 0], diameter: 0.05, system: 'surfaces' },
    { id: 'wall-end', position: [ex, node.heightM / 2, ez], direction: [0, 1, 0], diameter: 0.05, system: 'surfaces' },
  ]
}

export function buildSurfacesWallFinishGeometry(
  node: SurfacesWallFinishNode,
  _ctx: GeometryContext,
): Group {
  const rawColor = node.colorHex?.trim() || undefined
  return buildWallSurfaceCad({
    start: node.start,
    end: node.end,
    heightM: node.heightM,
    wallThicknessM: node.wallThicknessM,
    openings: node.openings,
    side: node.side,
    exteriorNormalSign: node.exteriorNormalSign,
    jobDomain: node.jobDomain,
    drywallBoard: node.drywallBoard as DrywallBoardKind,
    paintFinish: node.paintFinish as PaintFinish,
    colorHex:
      node.jobDomain === 'paint' || (node.jobDomain === 'drywall' && node.includePaint)
        ? (rawColor ?? '#f1efe8')
        : rawColor,
    sheathingKind: node.sheathingKind as SheathingKind,
    sidingKind: node.sidingKind as SidingKind,
    stoneVeneerKind: node.stoneVeneerKind as StoneVeneerKind | undefined,
    includeWeepScreed: node.includeWeepScreed,
    tileMaterial: node.tileMaterial as TileMaterialKind | undefined,
    panelingKind: node.panelingKind as WallPanelingKind | undefined,
    plasterKind: node.plasterKind as PlasterKind | undefined,
    trimPackage: node.trimPackage as TrimPackageKind | undefined,
    gradeProfile: node.side !== 'interior' ? node.gradeProfile : undefined,
  })
}

export function buildSurfacesWallFinishFloorplan(
  node: SurfacesWallFinishNode,
  _ctx: GeometryContext,
): FloorplanGeometry {
  const [sx, sz] = node.start
  const [ex, ez] = node.end
  const stroke =
    node.jobDomain === 'stone-veneer'
      ? '#78716c'
      : node.jobDomain === 'siding'
        ? '#3b82f6'
        : node.jobDomain === 'tiling'
          ? '#14b8a6'
          : node.jobDomain === 'wall-paneling'
            ? '#ca8a04'
            : node.jobDomain === 'plaster'
              ? '#a8a29e'
              : node.jobDomain === 'trim'
                ? '#475569'
                : '#94a3b8'
  const dx = ex - sx
  const dz = ez - sz
  const len = Math.hypot(dx, dz)
  if (len <= 1e-4) {
    return {
      kind: 'group',
      children: [{ kind: 'line', x1: sx, y1: sz, x2: ex, y2: ez, stroke, strokeWidth: 0.04 }],
    }
  }
  const nx = -dz / len
  const nz = dx / len
  const wallThicknessM =
    typeof node.wallThicknessM === 'number' && Number.isFinite(node.wallThicknessM) ? node.wallThicknessM : 0.15
  const offset = wallThicknessM / 2 + 0.02
  const extSign = node.exteriorNormalSign ?? 0
  const signs: number[] =
    node.side === 'both'
      ? [1, -1]
      : node.side === 'exterior'
        ? [extSign !== 0 ? extSign : 1]
        : [extSign !== 0 ? -extSign : -1]
  return {
    kind: 'group',
    children: signs.map((sgn) => ({
      kind: 'line' as const,
      x1: sx + nx * sgn * offset,
      y1: sz + nz * sgn * offset,
      x2: ex + nx * sgn * offset,
      y2: ez + nz * sgn * offset,
      stroke,
      strokeWidth: 0.04,
    })),
  }
}

export const surfacesWallFinishRenderDefinition: NodeDefinition<typeof SurfacesWallFinishNode> = {
  kind: 'surfaces:wall-finish',
  schemaVersion: 1,
  schema: SurfacesWallFinishNode,
  category: 'structure',
  defaults: () => ({
    object: 'node',
    parentId: null,
    visible: true,
    metadata: {},
    name: 'Wall Surface Finish',
    start: [0, 0],
    end: [4, 0],
    heightM: 2.7432,
    wallThicknessM: 0.15,
    openings: [],
    side: 'interior',
    exteriorNormalSign: 0,
    jobDomain: 'drywall',
    roomName: 'Living Room',
    roomKind: 'living',
    drywallBoard: 'standard-1/2',
    drywallSheetSize: '4x8',
    drywallFinishLevel: 4,
    drywallTexture: 'smooth',
    drywallLayers: 1,
    studSpacing: '16oc',
    includePaint: true,
    paintType: 'interior-latex',
    paintFinish: 'eggshell',
    paintTier: 'mid-tier',
    paintCoats: 2,
    includePrimer: true,
    includeSheathing: true,
    sheathingKind: 'osb-7/16',
    wrbKind: 'tyvek-housewrap',
    sidingKind: 'fiber-cement-lap',
    includeWeepScreed: true,
    gradeClearanceIn: 6,
  }),
  capabilities: {
    selectable: { hitVolume: 'bbox' },
    duplicable: true,
    deletable: true,
    snappable: {},
  },
  geometry: buildSurfacesWallFinishGeometry,
  geometryKey: (n) =>
    JSON.stringify([
      n.start,
      n.end,
      n.heightM,
      n.wallThicknessM,
      n.openings,
      n.side,
      n.exteriorNormalSign,
      n.jobDomain,
      n.drywallBoard,
      n.includePaint,
      n.paintFinish,
      n.colorHex,
      n.sheathingKind,
      n.sidingKind,
      n.stoneVeneerKind,
      n.includeWeepScreed,
      n.tileMaterial,
      n.panelingKind,
      n.plasterKind,
      n.trimPackage,
      n.gradeProfile,
    ]),
  ports: getSurfacesWallFinishPorts,
  floorplan: buildSurfacesWallFinishFloorplan,
  presentation: {
    label: 'Wall Surface Finish',
    description:
      'Interior drywall/paint/paneling/plaster/trim/tile or exterior sheathing/WRB/siding/stone veneer job node.',
    icon: { kind: 'iconify', name: 'lucide:paint-roller' },
    paletteSection: 'structure',
  },
  mcp: {
    description:
      'Wall surface job defining drywall, GA-214 finish, paint, wall paneling, specialty plaster, trim, sheathing, WRB, siding, or stone veneer materials.',
  },
}
