/**
 * Clean-Room MIT Procedural 3D Surfaces CAD Catalog (`src/cad/catalog.ts`).
 * 60 standalone procedural surface, stone slab, flooring, tiling, roofing, wall paneling,
 * plaster, architectural ceiling, exterior decking, and multi-layer cutaway assemblies
 * exportable to binary `.glb` via `bun run export:cad`.
 *
 * Editor-free and React-free: zero React, `@pascal-app/editor`, `@pascal-app/viewer`, or `next`.
 */

import type { Group } from 'three'
import type { SurfaceDomain } from '../surfaces/tables'
import {
  buildAssemblyCutawayCad,
  buildCounterSlabCad,
  buildFloorSurfaceCad,
  buildRoofSurfaceCad,
  buildWallSurfaceCad,
} from './surfaces-geometry'

export type SurfacesCadCatalogItem = {
  readonly id: string
  readonly domain: SurfaceDomain | 'cutaway'
  readonly label: string
  readonly build: () => Group
}

const RECT_FLOOR = [
  [-1.2, -1.2],
  [1.2, -1.2],
  [1.2, 1.2],
  [-1.2, 1.2],
] as const

export const SURFACES_CAD_CATALOG: readonly SurfacesCadCatalogItem[] = [
  // 1. Drywall & Painted Walls (6)
  { id: 'drywall-regular-half-wall', domain: 'drywall', label: '1/2" Regular Drywall Wall w/ Window Opening', build: () => buildWallSurfaceCad({ start: [-1.5, 0], end: [1.5, 0], heightM: 2.44, side: 'interior', jobDomain: 'drywall', drywallBoard: 'standard-1/2', openings: [{ startU: 0.9, endU: 2.1, sillYM: 0.9, headYM: 2.0 }] }) },
  { id: 'drywall-mold-resistant-wall', domain: 'drywall', label: '1/2" Mold-Resistant Greenboard Wall', build: () => buildWallSurfaceCad({ start: [-1.5, 0], end: [1.5, 0], heightM: 2.44, side: 'interior', jobDomain: 'drywall', drywallBoard: 'mold-resistant-1/2' }) },
  { id: 'drywall-typex-fire-wall', domain: 'drywall', label: '5/8" Type X Fire-Rated Wall', build: () => buildWallSurfaceCad({ start: [-1.5, 0], end: [1.5, 0], heightM: 2.44, side: 'interior', jobDomain: 'drywall', drywallBoard: 'fire-rated-type-x-5/8' }) },
  { id: 'paint-eggshell-interior', domain: 'paint', label: 'Interior Painted Wall (Eggshell Sheen)', build: () => buildWallSurfaceCad({ start: [-1.5, 0], end: [1.5, 0], heightM: 2.44, side: 'interior', jobDomain: 'paint', paintFinish: 'eggshell', colorHex: '#e7e2d5' }) },
  { id: 'paint-satin-bath-wall', domain: 'paint', label: 'High-Moisture Painted Wall (Satin Sheen)', build: () => buildWallSurfaceCad({ start: [-1.5, 0], end: [1.5, 0], heightM: 2.44, side: 'interior', jobDomain: 'paint', paintFinish: 'satin', colorHex: '#dbeafe' }) },
  { id: 'paint-high-gloss-accent', domain: 'paint', label: 'High-Gloss Architectural Accent Wall', build: () => buildWallSurfaceCad({ start: [-1.5, 0], end: [1.5, 0], heightM: 2.44, side: 'interior', jobDomain: 'paint', paintFinish: 'high-gloss', colorHex: '#1e3a5f' }) },

  // 2. Sheathing & Insulation (4)
  { id: 'sheathing-osb-wall', domain: 'sheathing', label: '7/16" OSB Structural Wall Sheathing', build: () => buildWallSurfaceCad({ start: [-1.5, 0], end: [1.5, 0], heightM: 2.44, side: 'exterior', jobDomain: 'sheathing', sheathingKind: 'osb-7/16' }) },
  { id: 'sheathing-zip-system', domain: 'sheathing', label: 'ZIP System Integrated WRB Sheathing', build: () => buildWallSurfaceCad({ start: [-1.5, 0], end: [1.5, 0], heightM: 2.44, side: 'exterior', jobDomain: 'sheathing', sheathingKind: 'zip-system-7/16' }) },
  { id: 'sheathing-cdx-plywood', domain: 'sheathing', label: '1/2" CDX Structural Plywood Sheathing', build: () => buildWallSurfaceCad({ start: [-1.5, 0], end: [1.5, 0], heightM: 2.44, side: 'exterior', jobDomain: 'sheathing', sheathingKind: 'cdx-plywood-1/2' }) },
  { id: 'insulation-exterior-wall-stack', domain: 'insulation', label: 'IECC R-21 Fiberglass + Insulated Wall Cutaway', build: () => buildAssemblyCutawayCad({ preset: 'exterior-wall', insulationKind: 'fiberglass-batt-r21', sheathingKind: 'zip-system-r-sheathing' }) },

  // 3. Exterior Siding (5)
  { id: 'siding-fiber-cement-lap', domain: 'siding', label: 'HardiePlank Fiber-Cement Lap Siding', build: () => buildWallSurfaceCad({ start: [-1.5, 0], end: [1.5, 0], heightM: 2.44, side: 'exterior', jobDomain: 'siding', sidingKind: 'fiber-cement-lap' }) },
  { id: 'siding-vinyl-lap', domain: 'siding', label: 'Double 4.5" Vinyl Lap Siding', build: () => buildWallSurfaceCad({ start: [-1.5, 0], end: [1.5, 0], heightM: 2.44, side: 'exterior', jobDomain: 'siding', sidingKind: 'vinyl-lap' }) },
  { id: 'siding-cedar-bevel', domain: 'siding', label: 'Western Red Cedar Bevel Lap Siding', build: () => buildWallSurfaceCad({ start: [-1.5, 0], end: [1.5, 0], heightM: 2.44, side: 'exterior', jobDomain: 'siding', sidingKind: 'cedar-wood-lap' }) },
  { id: 'siding-board-and-batten', domain: 'siding', label: 'Vertical Board & Batten Exterior Siding', build: () => buildWallSurfaceCad({ start: [-1.5, 0], end: [1.5, 0], heightM: 2.44, side: 'exterior', jobDomain: 'siding', sidingKind: 'board-and-batten' }) },
  { id: 'siding-standing-seam-metal', domain: 'siding', label: '24-Ga Standing Seam Architectural Metal Wall', build: () => buildWallSurfaceCad({ start: [-1.5, 0], end: [1.5, 0], heightM: 2.44, side: 'exterior', jobDomain: 'siding', sidingKind: 'metal-standing-seam-wall' }) },

  // 4. Stone Veneer & Masonry (4)
  { id: 'stone-veneer-msv', domain: 'stone-veneer', label: 'Manufactured Stone Veneer (MSV) + Weep Screed', build: () => buildWallSurfaceCad({ start: [-1.5, 0], end: [1.5, 0], heightM: 2.44, side: 'exterior', jobDomain: 'stone-veneer', stoneVeneerKind: 'manufactured-stone-veneer' }) },
  { id: 'stone-veneer-natural-thin', domain: 'stone-veneer', label: 'Natural Cut Thin Stone Veneer', build: () => buildWallSurfaceCad({ start: [-1.5, 0], end: [1.5, 0], heightM: 2.44, side: 'exterior', jobDomain: 'stone-veneer', stoneVeneerKind: 'natural-thin-stone-veneer' }) },
  { id: 'stone-veneer-clay-brick', domain: 'stone-veneer', label: 'Modular Clay Brick Veneer Wall', build: () => buildWallSurfaceCad({ start: [-1.5, 0], end: [1.5, 0], heightM: 2.44, side: 'exterior', jobDomain: 'stone-veneer', stoneVeneerKind: 'clay-brick-veneer' }) },
  { id: 'stone-veneer-cmu-split', domain: 'stone-veneer', label: 'Split-Face Architectural CMU Wall', build: () => buildWallSurfaceCad({ start: [-1.5, 0], end: [1.5, 0], heightM: 2.44, side: 'exterior', jobDomain: 'stone-veneer', stoneVeneerKind: 'cmu-split-face' }) },

  // 5. Granite, Marble & Stone Slabs (7)
  { id: 'slab-granite-polished', domain: 'stone-slab', label: '3cm Polished Granite Kitchen Countertop + Backsplash', build: () => buildCounterSlabCad({ lengthM: 2.4, depthM: 0.65, thicknessCm: 3, slabKind: 'granite-polished', edgeProfile: 'eased', includeBacksplash: true }) },
  { id: 'slab-granite-honed-island', domain: 'stone-slab', label: '3cm Honed Granite Island w/ Steel Overhang Corbels', build: () => buildCounterSlabCad({ lengthM: 2.6, depthM: 0.95, thicknessCm: 3, slabKind: 'granite-honed', edgeProfile: 'bevel', overhangIn: 12, hasSupportBrackets: true }) },
  { id: 'slab-granite-leathered', domain: 'stone-slab', label: '3cm Leathered Granite Bar Top', build: () => buildCounterSlabCad({ lengthM: 2.2, depthM: 0.65, thicknessCm: 3, slabKind: 'granite-leathered', edgeProfile: 'bullnose' }) },
  { id: 'slab-marble-carrara-vanity', domain: 'stone-slab', label: '3cm Polished Carrara Marble Vanity Top', build: () => buildCounterSlabCad({ lengthM: 1.52, depthM: 0.56, thicknessCm: 3, slabKind: 'marble-carrara-polished', edgeProfile: 'eased', includeBacksplash: true }) },
  { id: 'slab-marble-calacatta-waterfall', domain: 'stone-slab', label: '3cm Honed Calacatta Gold Marble Mitered Waterfall Island', build: () => buildCounterSlabCad({ lengthM: 2.8, depthM: 1.0, thicknessCm: 3, slabKind: 'marble-calacatta-honed', edgeProfile: 'mitered-waterfall', overhangIn: 10, hasSupportBrackets: true }) },
  { id: 'slab-marble-emperador', domain: 'stone-slab', label: '3cm Dark Emperador Marble Hearth Slab', build: () => buildCounterSlabCad({ lengthM: 1.8, depthM: 0.60, thicknessCm: 3, slabKind: 'marble-emperador', edgeProfile: 'ogee' }) },
  { id: 'slab-quartz-engineered', domain: 'stone-slab', label: '3cm Engineered Quartz Countertop', build: () => buildCounterSlabCad({ lengthM: 2.4, depthM: 0.65, thicknessCm: 3, slabKind: 'quartz-engineered', edgeProfile: 'eased', includeBacksplash: true }) },

  // 6. Flooring (5)
  { id: 'floor-solid-hardwood', domain: 'flooring', label: '3/4" Solid Oak Hardwood Floor Panel', build: () => buildFloorSurfaceCad({ polygon: RECT_FLOOR, elevationY: 0, jobDomain: 'flooring', flooringKind: 'solid-hardwood' }) },
  { id: 'floor-lvp-click-lock', domain: 'flooring', label: '20-Mil Rigid Core LVP Click-Lock Floor', build: () => buildFloorSurfaceCad({ polygon: RECT_FLOOR, elevationY: 0, jobDomain: 'flooring', flooringKind: 'lvp-click-lock' }) },
  { id: 'floor-carpet-plush', domain: 'flooring', label: 'Residential Plush Carpet Floor', build: () => buildFloorSurfaceCad({ polygon: RECT_FLOOR, elevationY: 0, jobDomain: 'flooring', flooringKind: 'carpet' }) },
  { id: 'floor-natural-stone', domain: 'flooring', label: 'Honed Natural Travertine Stone Floor', build: () => buildFloorSurfaceCad({ polygon: RECT_FLOOR, elevationY: 0, jobDomain: 'flooring', flooringKind: 'natural-stone-floor' }) },
  { id: 'floor-epoxy-garage', domain: 'flooring', label: '2-Part Industrial Epoxy Garage Floor', build: () => buildFloorSurfaceCad({ polygon: RECT_FLOOR, elevationY: 0, jobDomain: 'flooring', flooringKind: 'epoxy-garage-floor' }) },

  // 7. Tiling (4)
  { id: 'tile-porcelain-12x24', domain: 'tiling', label: 'Rectified Porcelain 12x24 Floor Tile', build: () => buildFloorSurfaceCad({ polygon: RECT_FLOOR, elevationY: 0, jobDomain: 'tiling', tileMaterial: 'porcelain' }) },
  { id: 'tile-marble-carrara', domain: 'tiling', label: 'Carrara Natural Marble Floor Tile', build: () => buildFloorSurfaceCad({ polygon: RECT_FLOOR, elevationY: 0, jobDomain: 'tiling', tileMaterial: 'marble-tile' }) },
  { id: 'tile-slate-cleft', domain: 'tiling', label: 'Natural Cleft Gauged Slate Floor Tile', build: () => buildFloorSurfaceCad({ polygon: RECT_FLOOR, elevationY: 0, jobDomain: 'tiling', tileMaterial: 'slate' }) },
  { id: 'tile-glass-mosaic-wall', domain: 'tiling', label: 'Glass Mosaic Wet-Area Accent Tile Wall', build: () => buildWallSurfaceCad({ start: [-1.2, 0], end: [1.2, 0], heightM: 2.13, side: 'interior', jobDomain: 'tiling', tileMaterial: 'glass-mosaic' }) },

  // 8. Roofing (5)
  { id: 'roof-architectural-gable', domain: 'roofing', label: 'Architectural Asphalt Shingle Gable Roof (6:12)', build: () => buildRoofSurfaceCad({ roofType: 'gable', widthM: 6, depthM: 5, pitchDeg: 26.57, roofingKind: 'asphalt-architectural' }) },
  { id: 'roof-standing-seam-metal', domain: 'roofing', label: '24-Ga Standing Seam Metal Gable Roof', build: () => buildRoofSurfaceCad({ roofType: 'gable', widthM: 6, depthM: 5, pitchDeg: 26.57, roofingKind: 'standing-seam-metal' }) },
  { id: 'roof-clay-tile-hip', domain: 'roofing', label: 'Terracotta Barrel Clay Tile Roof', build: () => buildRoofSurfaceCad({ roofType: 'hip', widthM: 6, depthM: 5, pitchDeg: 22, roofingKind: 'clay-tile' }) },
  { id: 'roof-natural-slate-shed', domain: 'roofing', label: 'Natural Quarried Slate Shed Roof', build: () => buildRoofSurfaceCad({ roofType: 'shed', widthM: 6, depthM: 4, pitchDeg: 18, roofingKind: 'natural-slate' }) },
  { id: 'roof-tpo-flat-membrane', domain: 'roofing', label: '60-Mil TPO Commercial/Modern Flat Roof', build: () => buildRoofSurfaceCad({ roofType: 'flat', widthM: 6, depthM: 5, pitchDeg: 0, roofingKind: 'tpo-flat-membrane' }) },

  // 9. Wall Paneling, Plasters, Architectural Ceilings & Decking (13)
  { id: 'paneling-shiplap-mdf', domain: 'wall-paneling', label: 'Primed MDF Nickel-Gap Shiplap Wall', build: () => buildWallSurfaceCad({ start: [-1.5, 0], end: [1.5, 0], heightM: 2.44, side: 'interior', jobDomain: 'wall-paneling', panelingKind: 'shiplap-mdf' }) },
  { id: 'paneling-acoustic-wood-slat', domain: 'wall-paneling', label: 'Felt-Backed Oak Acoustic Wood Slat Wall', build: () => buildWallSurfaceCad({ start: [-1.5, 0], end: [1.5, 0], heightM: 2.44, side: 'interior', jobDomain: 'wall-paneling', panelingKind: 'acoustic-wood-slat' }) },
  { id: 'paneling-frp-wet-wall', domain: 'wall-paneling', label: '0.090" Sanitary FRP Fiberglass Wet Wall', build: () => buildWallSurfaceCad({ start: [-1.5, 0], end: [1.5, 0], heightM: 2.44, side: 'interior', jobDomain: 'wall-paneling', panelingKind: 'frp-wet-wall' }) },
  { id: 'paneling-wallpaper-grasscloth', domain: 'wall-paneling', label: 'Natural Woven Sisal Grasscloth Wallcovering', build: () => buildWallSurfaceCad({ start: [-1.5, 0], end: [1.5, 0], heightM: 2.44, side: 'interior', jobDomain: 'wall-paneling', panelingKind: 'wallpaper-grasscloth' }) },
  { id: 'plaster-venetian-lime', domain: 'plaster', label: 'Hand-Troweled Venetian Lime Plaster Wall', build: () => buildWallSurfaceCad({ start: [-1.5, 0], end: [1.5, 0], heightM: 2.44, side: 'interior', jobDomain: 'plaster', plasterKind: 'venetian-lime-plaster' }) },
  { id: 'plaster-tadelakt-waterproof', domain: 'plaster', label: 'Moroccan Tadelakt Waterproof Shower Plaster', build: () => buildWallSurfaceCad({ start: [-1.5, 0], end: [1.5, 0], heightM: 2.44, side: 'interior', jobDomain: 'plaster', plasterKind: 'tadelakt-waterproof' }) },
  { id: 'plaster-microcement-seamless', domain: 'plaster', label: '2-Part Seamless Architectural Microcement Wall', build: () => buildWallSurfaceCad({ start: [-1.5, 0], end: [1.5, 0], heightM: 2.44, side: 'interior', jobDomain: 'plaster', plasterKind: 'microcement-seamless' }) },
  { id: 'ceiling-act-drop-2x2', domain: 'ceiling', label: '2x2 Mineral-Fiber ACT Drop Ceiling Panel', build: () => buildFloorSurfaceCad({ polygon: RECT_FLOOR, elevationY: 0, ceilingHeightM: 2.4, jobDomain: 'ceiling', ceilingSystem: 'act-drop-2x2' }) },
  { id: 'ceiling-tg-cedar-plank', domain: 'ceiling', label: '1x6 Clear Western Red Cedar T&G Ceiling', build: () => buildFloorSurfaceCad({ polygon: RECT_FLOOR, elevationY: 0, ceilingHeightM: 2.4, jobDomain: 'ceiling', ceilingSystem: 'tg-cedar-plank' }) },
  { id: 'ceiling-pressed-tin-tile', domain: 'ceiling', label: '2x2 Embossed Pressed-Tin Steel Ceiling', build: () => buildFloorSurfaceCad({ polygon: RECT_FLOOR, elevationY: 0, ceilingHeightM: 2.4, jobDomain: 'ceiling', ceilingSystem: 'pressed-tin-tile' }) },
  { id: 'deck-composite-trex', domain: 'decking', label: 'Capped Composite Grooved Exterior Deck Panel', build: () => buildFloorSurfaceCad({ polygon: RECT_FLOOR, elevationY: 0, jobDomain: 'decking', deckingKind: 'composite-trex' }) },
  { id: 'deck-ipe-hardwood', domain: 'decking', label: 'Brazilian Ipe Ironwood Exterior Deck Panel', build: () => buildFloorSurfaceCad({ polygon: RECT_FLOOR, elevationY: 0, jobDomain: 'decking', deckingKind: 'ipe-hardwood-deck' }) },
  { id: 'deck-porcelain-paver-patio', domain: 'decking', label: '2cm Exterior Porcelain Patio Paver Module', build: () => buildFloorSurfaceCad({ polygon: RECT_FLOOR, elevationY: 0, jobDomain: 'decking', deckingKind: 'porcelain-exterior-paver' }) },

  // 10. Stepped Multi-Layer Assembly Cutaways (7)
  { id: 'cutaway-exterior-wall', domain: 'cutaway', label: '6-Layer Exterior Wall Assembly Cutaway', build: () => buildAssemblyCutawayCad({ preset: 'exterior-wall' }) },
  { id: 'cutaway-stone-veneer-wall', domain: 'cutaway', label: '8-Layer Adhered Stone Veneer Wall Cutaway', build: () => buildAssemblyCutawayCad({ preset: 'stone-veneer-wall' }) },
  { id: 'cutaway-wet-shower-wall', domain: 'cutaway', label: '6-Layer TCNA Waterproofed Shower Wall Cutaway', build: () => buildAssemblyCutawayCad({ preset: 'wet-shower-wall' }) },
  { id: 'cutaway-floor-tile-stack', domain: 'cutaway', label: '4-Layer Subfloor + Backer + Finish Floor Cutaway', build: () => buildAssemblyCutawayCad({ preset: 'floor-tile-stack' }) },
  { id: 'cutaway-roof-attic-stack', domain: 'cutaway', label: '5-Layer Ceiling + Blown-In Attic + Roof Stack Cutaway', build: () => buildAssemblyCutawayCad({ preset: 'roof-attic-stack' }) },
  { id: 'cutaway-act-ceiling-plenum', domain: 'cutaway', label: '4-Layer ACT Suspended Ceiling + Plenum Cutaway', build: () => buildAssemblyCutawayCad({ preset: 'act-ceiling-plenum' }) },
  { id: 'cutaway-exterior-deck-stack', domain: 'cutaway', label: '4-Layer Joist + Tape + Composite Deck Cutaway', build: () => buildAssemblyCutawayCad({ preset: 'exterior-deck-stack' }) },
]
