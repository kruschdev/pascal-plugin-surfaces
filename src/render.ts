/**
 * Read-only viewer entry (`@kruschdev/pascal-plugin-surfaces/render`).
 * Strictly editor-free: zero `@pascal-app/editor` or `next` imports (verified by `bun run check:render`).
 */

import type { AnyNodeDefinition, Plugin } from '@pascal-app/core'
import { surfacesAssemblyRenderDefinition } from './nodes/assembly'
import { surfacesCounterSlabRenderDefinition } from './nodes/counter-slab'
import { surfacesFloorFinishRenderDefinition } from './nodes/floor-finish'
import { surfacesRoofFinishRenderDefinition } from './nodes/roof-finish'
import { surfacesSiteGradeRenderDefinition } from './nodes/site-grade'
import { surfacesWallFinishRenderDefinition } from './nodes/wall-finish'

export const SURFACES_PLUGIN_ID = 'krusch:surfaces' as const
export const SURFACES_SCHEDULE_VIEW_ID = 'krusch:surfaces:schedule' as const

export const surfacesRenderPlugin: Plugin = {
  id: SURFACES_PLUGIN_ID,
  apiVersion: 1,
  nodes: [
    surfacesAssemblyRenderDefinition as unknown as AnyNodeDefinition,
    surfacesWallFinishRenderDefinition as unknown as AnyNodeDefinition,
    surfacesFloorFinishRenderDefinition as unknown as AnyNodeDefinition,
    surfacesRoofFinishRenderDefinition as unknown as AnyNodeDefinition,
    surfacesCounterSlabRenderDefinition as unknown as AnyNodeDefinition,
    surfacesSiteGradeRenderDefinition as unknown as AnyNodeDefinition,
  ],
}

export default surfacesRenderPlugin
export {
  SurfacesAssemblyNode,
  surfacesAssemblyRenderDefinition,
  buildSurfacesAssemblyGeometry,
  buildSurfacesAssemblyFloorplan,
  getSurfacesAssemblyPorts,
} from './nodes/assembly'
export {
  SurfacesWallFinishNode,
  surfacesWallFinishRenderDefinition,
  buildSurfacesWallFinishGeometry,
  buildSurfacesWallFinishFloorplan,
  getSurfacesWallFinishPorts,
} from './nodes/wall-finish'
export {
  SurfacesFloorFinishNode,
  surfacesFloorFinishRenderDefinition,
  buildSurfacesFloorFinishGeometry,
  buildSurfacesFloorFinishFloorplan,
  getSurfacesFloorFinishPorts,
} from './nodes/floor-finish'
export {
  SurfacesRoofFinishNode,
  surfacesRoofFinishRenderDefinition,
  buildSurfacesRoofFinishGeometry,
  buildSurfacesRoofFinishFloorplan,
  getSurfacesRoofFinishPorts,
} from './nodes/roof-finish'
export {
  SurfacesCounterSlabNode,
  surfacesCounterSlabRenderDefinition,
  buildSurfacesCounterSlabGeometry,
  buildSurfacesCounterSlabFloorplan,
  getSurfacesCounterSlabPorts,
} from './nodes/counter-slab'
export {
  SurfacesSiteGradeNode,
  surfacesSiteGradeRenderDefinition,
  buildSurfacesSiteGradeGeometry,
  buildSurfacesSiteGradeFloorplan,
  getSurfacesSiteGradePorts,
} from './nodes/site-grade'
