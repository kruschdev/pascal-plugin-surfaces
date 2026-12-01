/**
 * Main browser entry (`@kruschdev/pascal-plugin-surfaces`).
 *
 * Exports the full Pascal Plugin API v1 surface:
 * - `surfacesPlugin`: Core `Plugin` manifest (`apiVersion: 1`, 5 `surfaces:*` node kinds + InspectorExtension)
 * - `surfacesHostPanel`: Left-rail `EditorHostPanel`
 * - `surfacesScheduleView`: Full-pane `EditorHostView`
 * - `surfacesChatExtension`: `PluginChatExtension` (`/` actions + lazy tool result cards)
 */

import type { AnyNodeDefinition, InspectorExtension, Plugin } from '@pascal-app/core'
import type { EditorHostPanel, EditorHostView, PluginChatExtension } from '@pascal-app/editor'
import { surfacesAssemblyRenderDefinition } from './nodes/assembly'
import { surfacesCounterSlabRenderDefinition } from './nodes/counter-slab'
import { surfacesFloorFinishRenderDefinition } from './nodes/floor-finish'
import {
  surfacesAssemblyParametrics,
  surfacesCounterSlabParametrics,
  surfacesFloorFinishParametrics,
  surfacesRoofFinishParametrics,
  surfacesSiteGradeParametrics,
  surfacesWallFinishParametrics,
} from './nodes/parametrics'
import { surfacesRoofFinishRenderDefinition } from './nodes/roof-finish'
import { surfacesSiteGradeRenderDefinition } from './nodes/site-grade'
import { surfacesWallFinishRenderDefinition } from './nodes/wall-finish'
import { SURFACES_PLUGIN_ID, SURFACES_SCHEDULE_VIEW_ID, surfacesRenderPlugin } from './render'

export const surfacesInspectorExtensions: InspectorExtension[] = [
  {
    id: `${SURFACES_PLUGIN_ID}:materials-audit`,
    pluginId: SURFACES_PLUGIN_ID,
    kinds: [
      'surfaces:assembly',
      'surfaces:wall-finish',
      'surfaces:floor-finish',
      'surfaces:roof-finish',
      'surfaces:counter-slab',
      'surfaces:site-grade',
    ],
    icon: { kind: 'iconify', name: 'lucide:layers' },
    title: 'Surface Materials & Code',
    component: () => import('./ui/inspector-card'),
  },
]

export const surfacesAssemblyDefinition: AnyNodeDefinition = {
  ...surfacesAssemblyRenderDefinition,
  snapProfile: 'item' as const,
  parametrics: surfacesAssemblyParametrics,
} as unknown as AnyNodeDefinition

export const surfacesWallFinishDefinition: AnyNodeDefinition = {
  ...surfacesWallFinishRenderDefinition,
  snapProfile: 'structural' as const,
  parametrics: surfacesWallFinishParametrics,
} as unknown as AnyNodeDefinition

export const surfacesFloorFinishDefinition: AnyNodeDefinition = {
  ...surfacesFloorFinishRenderDefinition,
  snapProfile: 'item' as const,
  parametrics: surfacesFloorFinishParametrics,
} as unknown as AnyNodeDefinition

export const surfacesRoofFinishDefinition: AnyNodeDefinition = {
  ...surfacesRoofFinishRenderDefinition,
  snapProfile: 'structural' as const,
  parametrics: surfacesRoofFinishParametrics,
} as unknown as AnyNodeDefinition

export const surfacesCounterSlabDefinition: AnyNodeDefinition = {
  ...surfacesCounterSlabRenderDefinition,
  snapProfile: 'item' as const,
  parametrics: surfacesCounterSlabParametrics,
} as unknown as AnyNodeDefinition

export const surfacesSiteGradeDefinition: AnyNodeDefinition = {
  ...surfacesSiteGradeRenderDefinition,
  snapProfile: 'item' as const,
  parametrics: surfacesSiteGradeParametrics,
} as unknown as AnyNodeDefinition

export const surfacesPlugin: Plugin = {
  ...surfacesRenderPlugin,
  nodes: [
    surfacesAssemblyDefinition,
    surfacesWallFinishDefinition,
    surfacesFloorFinishDefinition,
    surfacesRoofFinishDefinition,
    surfacesCounterSlabDefinition,
    surfacesSiteGradeDefinition,
  ],
  inspectorExtensions: surfacesInspectorExtensions,
}

export const surfacesHostPanel: EditorHostPanel = {
  id: `${SURFACES_PLUGIN_ID}:panel`,
  pluginId: SURFACES_PLUGIN_ID,
  label: 'Surfaces',
  summary:
    'All 15 architectural surface domains: Drywall (GA-214 L0-L5), Paint, IECC Insulation, Sheathing & WRB, Siding, Stone Veneer, Counter Slabs, Flooring, Tiling, Roofing, Wall Paneling, Specialty Plasters, Architectural Ceilings, Exterior Decking/Soffit & Interior Trim.',
  description:
    'Author all interior and exterior architectural surfaces and building envelope insulation on top of @kruschdev/pascal-mep-kernel with Rough-In deterministic calculators, a Declarative Job-Driven Material Recipe Engine, IRC/GA-214/IECC/TCNA/NWFA/NSI code audits, and consolidated priced BOM CSV exports.',
  category: 'Architecture & Finishes',
  creator: {
    name: 'Kevin Ruschman (@kruschdev)',
    url: 'https://github.com/kruschdev',
  },
  pluginUrl: 'https://github.com/kruschdev/pascal-plugin-surfaces',
  icon: { kind: 'iconify', name: 'lucide:layers' },
  component: () => import('./ui/surfaces-panel'),
  defaultInstalled: false,
}

export const surfacesScheduleView: EditorHostView = {
  id: SURFACES_SCHEDULE_VIEW_ID,
  pluginId: SURFACES_PLUGIN_ID,
  label: 'Surfaces Schedule',
  description:
    'Room finish schedule, declarative job material recipes, IECC insulation envelope, roof & countertop slab takeoffs, code audit, and priced BOM CSV.',
  icon: { kind: 'iconify', name: 'lucide:layers' },
  component: () => import('./ui/schedule-view'),
  workspaces: ['edit'],
  defaultPinned: false,
}

export const surfacesChatExtension: PluginChatExtension = {
  pluginId: SURFACES_PLUGIN_ID,
  cards: {
    surfaces_autopopulate: () => import('./ui/chat-card'),
    surfaces_apply_wall_finish: () => import('./ui/chat-card'),
    surfaces_apply_floor_finish: () => import('./ui/chat-card'),
    surfaces_apply_roof_finish: () => import('./ui/chat-card'),
    surfaces_place_counter_slab: () => import('./ui/chat-card'),
    surfaces_place_site_grade: () => import('./ui/chat-card'),
    surfaces_define_recipe: () => import('./ui/chat-card'),
    surfaces_generate_schedule: () => import('./ui/chat-card'),
    surfaces_audit_code: () => import('./ui/chat-card'),
  },
  actions: [
    {
      id: 'surfaces-autopopulate',
      label: 'Auto-Populate Surfaces',
      hint: 'Generate drywall, paint, insulation, sheathing, siding, stone veneer, countertops, flooring, tile & roof',
      prompt: 'Run surfaces_autopopulate on this building and summarize the finish schedule and total material BOM.',
    },
    {
      id: 'surfaces-audit',
      label: 'Audit Surfaces & Insulation',
      hint: 'Check IRC R302.6, GA-214, IECC insulation/vapor barriers, TCNA tile, NSI stone slabs & roof pitch',
      prompt: 'Run surfaces_audit_code on this scene and report any code or material compliance issues.',
    },
    {
      id: 'surfaces-bom',
      label: 'Surfaces Schedule & BOM',
      hint: 'Generate room-by-room finishes, raw granite/marble slab counts, and priced material BOM',
      prompt: 'Run surfaces_generate_schedule and open the Surfaces schedule view.',
    },
  ],
}

export {
  SURFACES_PLUGIN_ID,
  SURFACES_SCHEDULE_VIEW_ID,
  surfacesRenderPlugin,
  SurfacesAssemblyNode,
  SurfacesWallFinishNode,
  SurfacesFloorFinishNode,
  SurfacesRoofFinishNode,
  SurfacesCounterSlabNode,
  SurfacesSiteGradeNode,
} from './render'
export * from './surfaces'
