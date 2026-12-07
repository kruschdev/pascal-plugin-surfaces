/**
 * `surfaces:site-grade` — Editable sloped site grading, hillside terrain, drainage swale,
 * and sloped driveway surface node.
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
import { buildSiteGradeCad } from '../cad/surfaces-geometry'
import { sampleSiteGradeElevation } from '../surfaces/site-grade'
import { SITE_GRADE_SURFACE_KINDS, type SiteGradeSurfaceKind } from '../surfaces/tables'

export const SiteGradeSurfaceKindEnum = z.enum(SITE_GRADE_SURFACE_KINDS)

export const GradeSlopeProfilePointSchema = z.object({
  axisCoord: z.number(),
  elevationY: z.number(),
})

export const GradeElevationPointSchema = z.object({
  x: z.number(),
  z: z.number(),
  elevationY: z.number(),
})

export const SiteGradeFlatPadSchema = z.object({
  minX: z.number(),
  maxX: z.number(),
  minZ: z.number(),
  maxZ: z.number(),
  elevationY: z.number(),
  blendM: z.number().min(0.05).max(10).default(0.75),
})

export const SiteGradeDtmGridSchema = z
  .object({
    source: z.string().optional(),
    minX: z.number().finite(),
    minZ: z.number().finite(),
    stepXM: z.number().finite().positive().optional(),
    stepZM: z.number().finite().positive().optional(),
    stepM: z.number().finite().positive(),
    nx: z.number().int().min(2).max(256),
    nz: z.number().int().min(2).max(256),
    datumElevM: z.number().finite().optional(),
    minRelM: z.number().finite().optional(),
    maxRelM: z.number().finite().optional(),
    elevationsRelM: z.array(z.number().finite()).min(4).max(256 * 256),
  })
  .refine((g) => g.elevationsRelM.length >= g.nx * g.nz, {
    message: 'elevationsRelM length must be at least nx * nz',
  })

function hashDtmGridKey(grid: z.infer<typeof SiteGradeDtmGridSchema> | undefined): string | null {
  if (!grid) return null
  let h = 2166136261 >>> 0
  const vals = grid.elevationsRelM
  for (let i = 0; i < vals.length; i += 1) {
    const q = Math.round((vals[i] ?? 0) * 1000) | 0
    h ^= q & 0xff
    h = Math.imul(h, 16777619) >>> 0
    h ^= (q >>> 8) & 0xff
    h = Math.imul(h, 16777619) >>> 0
    h ^= (q >>> 16) & 0xff
    h = Math.imul(h, 16777619) >>> 0
    h ^= (q >>> 24) & 0xff
    h = Math.imul(h, 16777619) >>> 0
  }
  return `${grid.source ?? ''}:${grid.minX}:${grid.minZ}:${grid.stepXM ?? grid.stepM}:${grid.stepZM ?? grid.stepM}:${grid.nx}x${grid.nz}:${vals.length}:${h.toString(16)}`
}

export const SurfacesSiteGradeNode = BaseNode.extend({
  id: objectId('srfgrd'),
  type: nodeType('surfaces:site-grade'),
  polygon: z
    .array(z.tuple([z.number(), z.number()]))
    .min(3)
    .default([
      [0, 0],
      [12, 0],
      [12, 12],
      [0, 12],
    ]),
  surfaceKind: SiteGradeSurfaceKindEnum.default('native-hillside'),
  colorHex: z.string().optional(),
  dtmGrid: SiteGradeDtmGridSchema.optional(),
  slopeAxis: z.enum(['z', 'x']).default('z'),
  slopeProfile: z.array(GradeSlopeProfilePointSchema).optional(),
  slopePct: z.number().min(-100).max(100).default(5),
  slopeDirectionDeg: z.number().min(-180).max(360).default(-90),
  originElevationY: z.number().default(0),
  elevationPoints: z.array(GradeElevationPointSchema).optional(),
  flatPads: z.array(SiteGradeFlatPadSchema).optional(),
  baseDatumY: z.number().default(-1.0),
  gridResolutionM: z.number().min(0.35).max(3.0).default(0.85),
  includeSkirt: z.boolean().default(true),
  showContours: z.boolean().default(false),
  contourIntervalM: z.number().min(0.15).max(5.0).default(0.6096),
  drainageAwayFromFoundation: z.boolean().default(true),
  hasApprovedSwale: z.boolean().default(false),
  hasRetainingWall: z.boolean().default(false),
})

export type SurfacesSiteGradeNode = z.infer<typeof SurfacesSiteGradeNode>

export function getSurfacesSiteGradePorts(node: SurfacesSiteGradeNode): NodePort[] {
  const poly = node.polygon
  if (!poly.length) return []
  let cx = 0
  let cz = 0
  for (const [x, z] of poly) {
    cx += x
    cz += z
  }
  cx /= poly.length
  cz /= poly.length
  const cy = sampleSiteGradeElevation(node, cx, cz)
  return [{ id: 'grade-center', position: [cx, cy, cz], direction: [0, 1, 0], diameter: 0.08, system: 'surfaces' }]
}

export function buildSurfacesSiteGradeGeometry(
  node: SurfacesSiteGradeNode,
  _ctx: GeometryContext,
): Group {
  return buildSiteGradeCad({
    polygon: node.polygon,
    surfaceKind: node.surfaceKind as SiteGradeSurfaceKind,
    colorHex: node.colorHex,
    dtmGrid: node.dtmGrid,
    slopeAxis: node.slopeAxis,
    slopeProfile: node.slopeProfile,
    slopePct: node.slopePct,
    slopeDirectionDeg: node.slopeDirectionDeg,
    originElevationY: node.originElevationY,
    elevationPoints: node.elevationPoints,
    flatPads: node.flatPads,
    baseDatumY: node.baseDatumY,
    gridResolutionM: node.gridResolutionM,
    includeSkirt: node.includeSkirt,
    showContours: node.showContours,
    contourIntervalM: node.contourIntervalM,
  })
}

export function buildSurfacesSiteGradeFloorplan(node: SurfacesSiteGradeNode): FloorplanGeometry {
  const poly = node.polygon
  if (poly.length < 3) return { kind: 'group', children: [] }
  const stroke =
    node.surfaceKind === 'concrete-swale' || node.surfaceKind === 'topcast-driveway' ? '#64748b' : '#4d7c0f'
  const children: FloorplanGeometry[] = []
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!
    const b = poly[(i + 1) % poly.length]!
    children.push({ kind: 'line', x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke, strokeWidth: 0.04 })
  }
  return { kind: 'group', children }
}

export const surfacesSiteGradeRenderDefinition: NodeDefinition<typeof SurfacesSiteGradeNode> = {
  kind: 'surfaces:site-grade',
  schemaVersion: 1,
  schema: SurfacesSiteGradeNode,
  category: 'structure',
  defaults: () => ({
    object: 'node',
    name: 'Sloped Site Grade',
    parentId: null,
    visible: true,
    metadata: {},
    polygon: [
      [0, 0],
      [12, 0],
      [12, 12],
      [0, 12],
    ],
    surfaceKind: 'native-hillside',
    slopeAxis: 'z',
    slopePct: 5,
    slopeDirectionDeg: -90,
    originElevationY: 0,
    baseDatumY: -1.0,
    gridResolutionM: 0.85,
    includeSkirt: true,
    showContours: false,
    contourIntervalM: 0.6096,
    drainageAwayFromFoundation: true,
    hasApprovedSwale: false,
    hasRetainingWall: false,
  }),
  capabilities: {
    selectable: { hitVolume: 'bbox' },
    duplicable: true,
    deletable: true,
    snappable: {},
  },
  geometry: buildSurfacesSiteGradeGeometry,
  geometryKey: (n) =>
    JSON.stringify([
      n.polygon,
      n.surfaceKind,
      n.colorHex,
      hashDtmGridKey(n.dtmGrid),
      n.slopeAxis,
      n.slopeProfile,
      n.slopePct,
      n.slopeDirectionDeg,
      n.originElevationY,
      n.elevationPoints,
      n.flatPads,
      n.baseDatumY,
      n.gridResolutionM,
      n.includeSkirt,
      n.showContours,
      n.contourIntervalM,
    ]),
  ports: getSurfacesSiteGradePorts,
  floorplan: buildSurfacesSiteGradeFloorplan,
  presentation: {
    label: 'Site Grade & Sloped Terrain',
    description:
      'Contoured hillside terrain, sloped yard grading, concrete drainage swales, and sloped driveways with IRC R401.3 drainage checks.',
    icon: { kind: 'iconify', name: 'lucide:mountain' },
    paletteSection: 'structure',
  },
  mcp: {
    description:
      'Sloped site grade, contoured hillside terrain, drainage swale, or sloped driveway node with IRC R401.3 compliance checks.',
  },
}
