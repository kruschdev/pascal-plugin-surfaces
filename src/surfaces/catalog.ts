/**
 * Canonical Material SKU Catalog (`src/surfaces/catalog.ts`) — 120+ purchasable SKUs
 * calibrated from Rough-In (`boardwise`, `brushwise`, `climacore`, `frameup`, `stoneset`,
 * `floorwise`, `tileset`, `ridgeline`, `roughin/cabinet-counter-calculator`).
 *
 * Pure framework-free TypeScript: zero `three`, `react`, `@pascal-app/*`, `next`, or `node:*`.
 */

import type { SurfaceDomain } from './tables'

export type MaterialUnit =
  | 'sheet'
  | 'bundle'
  | 'gal'
  | 'qt'
  | 'bucket'
  | 'bag'
  | 'roll'
  | 'box'
  | 'lb'
  | 'pc'
  | 'sqft'
  | 'sqyd'
  | 'lf'
  | 'tube'
  | 'can'
  | 'kit'
  | 'slab'
  | 'ea'
  | 'cutout'
  | 'square'

export type MaterialPbrSpec = {
  readonly colorHex: string
  readonly roughness: number
  readonly metalness: number
  readonly opacity?: number
  readonly thicknessMm?: number
}

export type MaterialSku = {
  readonly id: string
  readonly domain: SurfaceDomain
  readonly category: string
  readonly label: string
  readonly unit: MaterialUnit
  /** Standard coverage per unit in base measurement (sqft, lf, count, board-ft, etc.). */
  readonly coveragePerUnit: number
  readonly unitMaterialUsd: number
  readonly laborHrsPerUnit: number
  readonly pbr?: MaterialPbrSpec
  readonly notes?: string
}

const BUILTIN_SKU_LIST: readonly MaterialSku[] = [
  // ═══════════════════════════════════════════════════════════
  // 1. DRYWALL & GA-214 FINISHES (BoardWise + FrameUp)
  // ═══════════════════════════════════════════════════════════
  { id: 'dw-sheet-half-4x8', domain: 'drywall', category: 'Gypsum Board', label: '1/2" Regular Drywall Sheet (4x8)', unit: 'sheet', coveragePerUnit: 32, unitMaterialUsd: 12.5, laborHrsPerUnit: 0.42, pbr: { colorHex: '#eceae4', roughness: 0.88, metalness: 0, thicknessMm: 12.7 } },
  { id: 'dw-sheet-half-4x10', domain: 'drywall', category: 'Gypsum Board', label: '1/2" Regular Drywall Sheet (4x10)', unit: 'sheet', coveragePerUnit: 40, unitMaterialUsd: 15.0, laborHrsPerUnit: 0.50, pbr: { colorHex: '#eceae4', roughness: 0.88, metalness: 0, thicknessMm: 12.7 } },
  { id: 'dw-sheet-half-4x12', domain: 'drywall', category: 'Gypsum Board', label: '1/2" Regular Drywall Sheet (4x12)', unit: 'sheet', coveragePerUnit: 48, unitMaterialUsd: 17.5, laborHrsPerUnit: 0.58, pbr: { colorHex: '#eceae4', roughness: 0.88, metalness: 0, thicknessMm: 12.7 } },
  { id: 'dw-sheet-mold-4x8', domain: 'drywall', category: 'Gypsum Board', label: '1/2" Mold-Resistant Green/Purple Drywall (4x8)', unit: 'sheet', coveragePerUnit: 32, unitMaterialUsd: 16.5, laborHrsPerUnit: 0.45, pbr: { colorHex: '#8ab89d', roughness: 0.86, metalness: 0, thicknessMm: 12.7 } },
  { id: 'dw-sheet-mold-4x12', domain: 'drywall', category: 'Gypsum Board', label: '1/2" Mold-Resistant Green/Purple Drywall (4x12)', unit: 'sheet', coveragePerUnit: 48, unitMaterialUsd: 24.0, laborHrsPerUnit: 0.62, pbr: { colorHex: '#8ab89d', roughness: 0.86, metalness: 0, thicknessMm: 12.7 } },
  { id: 'dw-sheet-typex-4x8', domain: 'drywall', category: 'Gypsum Board', label: '5/8" Type X Fire-Rated Drywall (4x8)', unit: 'sheet', coveragePerUnit: 32, unitMaterialUsd: 15.5, laborHrsPerUnit: 0.52, pbr: { colorHex: '#dfd8cc', roughness: 0.88, metalness: 0, thicknessMm: 15.9 } },
  { id: 'dw-sheet-typex-4x12', domain: 'drywall', category: 'Gypsum Board', label: '5/8" Type X Fire-Rated Drywall (4x12)', unit: 'sheet', coveragePerUnit: 48, unitMaterialUsd: 22.5, laborHrsPerUnit: 0.68, pbr: { colorHex: '#dfd8cc', roughness: 0.88, metalness: 0, thicknessMm: 15.9 } },
  { id: 'dw-sheet-sag-4x12', domain: 'drywall', category: 'Gypsum Board', label: '5/8" Ceiling Sag-Resistant Drywall (4x12)', unit: 'sheet', coveragePerUnit: 48, unitMaterialUsd: 20.5, laborHrsPerUnit: 0.65, pbr: { colorHex: '#e9e7e0', roughness: 0.88, metalness: 0, thicknessMm: 15.9 } },
  { id: 'dw-sheet-sound-4x8', domain: 'drywall', category: 'Gypsum Board', label: '5/8" Acoustic Soundproof Drywall (QuietRock 4x8)', unit: 'sheet', coveragePerUnit: 32, unitMaterialUsd: 54.0, laborHrsPerUnit: 0.58, pbr: { colorHex: '#cdd5df', roughness: 0.85, metalness: 0, thicknessMm: 15.9 } },
  { id: 'dw-sheet-abuse-4x8', domain: 'drywall', category: 'Gypsum Board', label: '1/2" Abuse/Impact-Resistant Drywall (4x8)', unit: 'sheet', coveragePerUnit: 32, unitMaterialUsd: 28.0, laborHrsPerUnit: 0.50, pbr: { colorHex: '#d8dee6', roughness: 0.84, metalness: 0, thicknessMm: 12.7 } },
  { id: 'dw-screws-125-lb', domain: 'drywall', category: 'Drywall Fasteners', label: '#6 x 1-1/4" Coarse Drywall Screws (1 lb, ~200ct)', unit: 'lb', coveragePerUnit: 200, unitMaterialUsd: 8.0, laborHrsPerUnit: 0.0 },
  { id: 'dw-screws-162-lb', domain: 'drywall', category: 'Drywall Fasteners', label: '#6 x 1-5/8" Coarse Drywall Screws (1 lb, ~160ct)', unit: 'lb', coveragePerUnit: 160, unitMaterialUsd: 8.5, laborHrsPerUnit: 0.0 },
  { id: 'dw-tape-paper-500', domain: 'drywall', category: 'Drywall Finishing', label: 'Paper Joint Tape (500 ft roll)', unit: 'roll', coveragePerUnit: 500, unitMaterialUsd: 5.5, laborHrsPerUnit: 0.6 },
  { id: 'dw-tape-mesh-300', domain: 'drywall', category: 'Drywall Finishing', label: 'Fiberglass Mesh Joint Tape (300 ft roll)', unit: 'roll', coveragePerUnit: 300, unitMaterialUsd: 8.0, laborHrsPerUnit: 0.5 },
  { id: 'dw-compound-allpurpose', domain: 'drywall', category: 'Drywall Finishing', label: 'All-Purpose Joint Compound (4.5 gal / 61.7 lb bucket)', unit: 'bucket', coveragePerUnit: 385, unitMaterialUsd: 18.0, laborHrsPerUnit: 1.4, notes: 'USG Sheetrock standard: ~0.16 lbs/sqft (~385 sqft per 4.5-gal 61.7 lb bucket at GA-214 Level 4, 3 coats)' },
  { id: 'dw-compound-lightweight', domain: 'drywall', category: 'Drywall Finishing', label: 'Lightweight Topping Compound (4.5 gal bucket)', unit: 'bucket', coveragePerUnit: 385, unitMaterialUsd: 22.0, laborHrsPerUnit: 1.5 },
  { id: 'dw-texture-mud', domain: 'drywall', category: 'Drywall Finishing', label: 'Wall/Ceiling Texture Compound (50 lb bag)', unit: 'bag', coveragePerUnit: 400, unitMaterialUsd: 24.0, laborHrsPerUnit: 1.2 },
  { id: 'dw-corner-bead-8ft', domain: 'drywall', category: 'Drywall Finishing', label: 'Paper-Faced / Vinyl Corner Bead (8 ft)', unit: 'pc', coveragePerUnit: 8, unitMaterialUsd: 4.5, laborHrsPerUnit: 0.15 },
  { id: 'dw-acoustic-sealant', domain: 'drywall', category: 'Drywall Finishing', label: 'Acoustic Soundproofing Sealant (28 oz tube)', unit: 'tube', coveragePerUnit: 30, unitMaterialUsd: 11.5, laborHrsPerUnit: 0.1 },

  // ═══════════════════════════════════════════════════════════
  // 2. PAINT & COATINGS (BrushWise)
  // ═══════════════════════════════════════════════════════════
  { id: 'pt-primer-pva', domain: 'paint', category: 'Primers', label: 'PVA Drywall Sealer Primer (gal)', unit: 'gal', coveragePerUnit: 350, unitMaterialUsd: 22.0, laborHrsPerUnit: 1.1, pbr: { colorHex: '#f8fafc', roughness: 0.92, metalness: 0 } },
  { id: 'pt-primer-stainblock', domain: 'paint', category: 'Primers', label: 'Stain-Blocking Adhesion Primer (Kilz/Zinsser gal)', unit: 'gal', coveragePerUnit: 300, unitMaterialUsd: 32.0, laborHrsPerUnit: 1.2, pbr: { colorHex: '#f8fafc', roughness: 0.90, metalness: 0 } },
  { id: 'pt-primer-masonry', domain: 'paint', category: 'Primers', label: 'Alkali-Resistant Masonry Bonding Primer (gal)', unit: 'gal', coveragePerUnit: 300, unitMaterialUsd: 38.0, laborHrsPerUnit: 1.3 },
  { id: 'pt-interior-latex', domain: 'paint', category: 'Interior Paint', label: 'Interior Acrylic-Latex Paint (gal)', unit: 'gal', coveragePerUnit: 375, unitMaterialUsd: 54.0, laborHrsPerUnit: 1.4, pbr: { colorHex: '#f1efe8', roughness: 0.75, metalness: 0 } },
  { id: 'pt-ceiling-flat', domain: 'paint', category: 'Interior Paint', label: 'Dead-Flat Ceiling White Paint (gal)', unit: 'gal', coveragePerUnit: 400, unitMaterialUsd: 42.0, laborHrsPerUnit: 1.5, pbr: { colorHex: '#fafafa', roughness: 0.92, metalness: 0 } },
  { id: 'pt-exterior-acrylic', domain: 'paint', category: 'Exterior Paint', label: '100% Acrylic Exterior Weather-Shield Paint (gal)', unit: 'gal', coveragePerUnit: 375, unitMaterialUsd: 64.0, laborHrsPerUnit: 1.6, pbr: { colorHex: '#dce3ea', roughness: 0.58, metalness: 0 } },
  { id: 'pt-trim-enamel', domain: 'paint', category: 'Specialty Coatings', label: 'Urethane Alkyd Trim & Door Enamel (gal)', unit: 'gal', coveragePerUnit: 150, unitMaterialUsd: 68.0, laborHrsPerUnit: 2.2, pbr: { colorHex: '#ffffff', roughness: 0.35, metalness: 0.04 } },
  { id: 'pt-epoxy-2part', domain: 'paint', category: 'Specialty Coatings', label: '2-Part Industrial Epoxy Floor Coating Kit (gal)', unit: 'gal', coveragePerUnit: 250, unitMaterialUsd: 95.0, laborHrsPerUnit: 1.8, pbr: { colorHex: '#94a3b8', roughness: 0.16, metalness: 0.06 } },
  { id: 'pt-wood-stain', domain: 'paint', category: 'Specialty Coatings', label: 'Penetrating Oil/Water Wood Stain + Poly (gal)', unit: 'gal', coveragePerUnit: 350, unitMaterialUsd: 48.0, laborHrsPerUnit: 1.7, pbr: { colorHex: '#8b5a2b', roughness: 0.42, metalness: 0 } },
  { id: 'pt-elastomeric', domain: 'paint', category: 'Exterior Paint', label: 'Elastomeric High-Build Stucco Coating (gal)', unit: 'gal', coveragePerUnit: 120, unitMaterialUsd: 58.0, laborHrsPerUnit: 1.9, pbr: { colorHex: '#e7e2d5', roughness: 0.80, metalness: 0 } },
  { id: 'pt-limewash', domain: 'paint', category: 'Specialty Coatings', label: 'Mineral Limewash Coating (gal)', unit: 'gal', coveragePerUnit: 300, unitMaterialUsd: 62.0, laborHrsPerUnit: 1.6, pbr: { colorHex: '#ebe6dc', roughness: 0.94, metalness: 0 } },
  { id: 'pt-caulk-acrylic', domain: 'paint', category: 'Paint Supplies', label: 'Paintable Acrylic Siliconized Caulk (10.1 oz tube)', unit: 'tube', coveragePerUnit: 50, unitMaterialUsd: 5.0, laborHrsPerUnit: 0.15 },
  { id: 'pt-tape-blue', domain: 'paint', category: 'Paint Supplies', label: '1.5" Blue Painter Masking Tape (60 yd roll)', unit: 'roll', coveragePerUnit: 500, unitMaterialUsd: 7.0, laborHrsPerUnit: 0.25 },
  { id: 'pt-drop-cloth', domain: 'paint', category: 'Paint Supplies', label: 'Protective Drop Cloth (9x12)', unit: 'ea', coveragePerUnit: 200, unitMaterialUsd: 12.0, laborHrsPerUnit: 0.05 },
  { id: 'pt-roller-cover', domain: 'paint', category: 'Paint Supplies', label: '9" Microfiber Roller Cover (nap-matched)', unit: 'ea', coveragePerUnit: 200, unitMaterialUsd: 6.0, laborHrsPerUnit: 0.0 },
  { id: 'pt-sash-brush', domain: 'paint', category: 'Paint Supplies', label: '2.5" Angled Sash Cut-In Brush', unit: 'ea', coveragePerUnit: 600, unitMaterialUsd: 14.0, laborHrsPerUnit: 0.0 },
  { id: 'pt-sandpaper-pack', domain: 'paint', category: 'Paint Supplies', label: '120/220-Grit Prep Sandpaper Pack', unit: 'ea', coveragePerUnit: 300, unitMaterialUsd: 6.0, laborHrsPerUnit: 0.2 },

  // ═══════════════════════════════════════════════════════════
  // 3. INSULATION & AIR SEALING (ClimaCore)
  // ═══════════════════════════════════════════════════════════
  { id: 'ins-batt-r13-15', domain: 'insulation', category: 'Cavity Batts', label: 'R-13 Fiberglass Batt 15" (2x4 16" OC, 40 sqft roll)', unit: 'roll', coveragePerUnit: 40, unitMaterialUsd: 26.0, laborHrsPerUnit: 0.35, pbr: { colorHex: '#f5a3b7', roughness: 0.96, metalness: 0, thicknessMm: 89 } },
  { id: 'ins-batt-r13-23', domain: 'insulation', category: 'Cavity Batts', label: 'R-13 Fiberglass Batt 23" (2x4 24" OC, 56 sqft roll)', unit: 'roll', coveragePerUnit: 56, unitMaterialUsd: 35.0, laborHrsPerUnit: 0.42, pbr: { colorHex: '#f5a3b7', roughness: 0.96, metalness: 0, thicknessMm: 89 } },
  { id: 'ins-batt-r19-15', domain: 'insulation', category: 'Cavity Batts', label: 'R-19 Fiberglass Batt 15" (2x6 16" OC, 49 sqft roll)', unit: 'roll', coveragePerUnit: 49, unitMaterialUsd: 42.0, laborHrsPerUnit: 0.42, pbr: { colorHex: '#f5a3b7', roughness: 0.96, metalness: 0, thicknessMm: 140 } },
  { id: 'ins-batt-r19-23', domain: 'insulation', category: 'Cavity Batts', label: 'R-19 Fiberglass Batt 23" (2x6 24" OC, 75 sqft roll)', unit: 'roll', coveragePerUnit: 75.07, unitMaterialUsd: 62.0, laborHrsPerUnit: 0.52, pbr: { colorHex: '#f5a3b7', roughness: 0.96, metalness: 0, thicknessMm: 140 } },
  { id: 'ins-batt-r21-15', domain: 'insulation', category: 'Cavity Batts', label: 'R-21 High-Density Fiberglass Batt 15" (40 sqft roll)', unit: 'roll', coveragePerUnit: 40, unitMaterialUsd: 46.0, laborHrsPerUnit: 0.42, pbr: { colorHex: '#f5a3b7', roughness: 0.96, metalness: 0, thicknessMm: 140 } },
  { id: 'ins-batt-r21-23', domain: 'insulation', category: 'Cavity Batts', label: 'R-21 High-Density Fiberglass Batt 23" (56 sqft roll)', unit: 'roll', coveragePerUnit: 56, unitMaterialUsd: 64.0, laborHrsPerUnit: 0.50, pbr: { colorHex: '#f5a3b7', roughness: 0.96, metalness: 0, thicknessMm: 140 } },
  { id: 'ins-batt-r30-15', domain: 'insulation', category: 'Cavity Batts', label: 'R-30 Unfaced Floor/Attic Batt 15" (31 sqft roll)', unit: 'roll', coveragePerUnit: 31, unitMaterialUsd: 44.0, laborHrsPerUnit: 0.45, pbr: { colorHex: '#f5a3b7', roughness: 0.96, metalness: 0, thicknessMm: 241 } },
  { id: 'ins-rockwool-r15', domain: 'insulation', category: 'Mineral Wool', label: 'Rockwool Comfortbatt R-15 (2x4, 59.7 sqft bag)', unit: 'bag', coveragePerUnit: 59.7, unitMaterialUsd: 68.0, laborHrsPerUnit: 0.50, pbr: { colorHex: '#8d8663', roughness: 0.97, metalness: 0, thicknessMm: 89 } },
  { id: 'ins-rockwool-r23', domain: 'insulation', category: 'Mineral Wool', label: 'Rockwool Comfortbatt R-23 (2x6, 39.8 sqft bag)', unit: 'bag', coveragePerUnit: 39.8, unitMaterialUsd: 72.0, laborHrsPerUnit: 0.45, pbr: { colorHex: '#8d8663', roughness: 0.97, metalness: 0, thicknessMm: 140 } },
  { id: 'ins-rockwool-acoustic', domain: 'insulation', category: 'Acoustic Insulation', label: 'Rockwool Safe-n-Sound Acoustic Batt (59.7 sqft bag)', unit: 'bag', coveragePerUnit: 59.7, unitMaterialUsd: 66.0, laborHrsPerUnit: 0.48, pbr: { colorHex: '#7d7758', roughness: 0.97, metalness: 0, thicknessMm: 89 } },
  { id: 'ins-blown-cellulose', domain: 'insulation', category: 'Attic Blown-In', label: 'Blown-In Cellulose Insulation (25 lb bag)', unit: 'bag', coveragePerUnit: 40, unitMaterialUsd: 16.5, laborHrsPerUnit: 0.22, pbr: { colorHex: '#b5afa2', roughness: 0.98, metalness: 0, thicknessMm: 340 } },
  { id: 'ins-blown-fiberglass', domain: 'insulation', category: 'Attic Blown-In', label: 'Blown-In Fiberglass Loose-Fill (bag)', unit: 'bag', coveragePerUnit: 42, unitMaterialUsd: 48.0, laborHrsPerUnit: 0.22, pbr: { colorHex: '#f9d5df', roughness: 0.98, metalness: 0, thicknessMm: 380 } },
  { id: 'ins-spray-closed-600bf', domain: 'insulation', category: 'Spray Foam', label: 'Closed-Cell Spray Foam Kit (600 board-ft, R-6.5/in)', unit: 'kit', coveragePerUnit: 600, unitMaterialUsd: 680.0, laborHrsPerUnit: 3.0, pbr: { colorHex: '#e6c580', roughness: 0.82, metalness: 0, thicknessMm: 51 } },
  { id: 'ins-spray-open-1000bf', domain: 'insulation', category: 'Spray Foam', label: 'Open-Cell Spray Foam Kit (1000 board-ft, R-3.7/in)', unit: 'kit', coveragePerUnit: 1000, unitMaterialUsd: 540.0, laborHrsPerUnit: 2.8, pbr: { colorHex: '#f1e4c6', roughness: 0.90, metalness: 0, thicknessMm: 89 } },
  { id: 'ins-rigid-xps-2in', domain: 'insulation', category: 'Continuous Exterior Foam', label: '2" Rigid XPS Continuous Foam Board R-10 (4x8)', unit: 'sheet', coveragePerUnit: 32, unitMaterialUsd: 44.0, laborHrsPerUnit: 0.35, pbr: { colorHex: '#38bdf8', roughness: 0.62, metalness: 0, thicknessMm: 51 } },
  { id: 'ins-rigid-polyiso-2in', domain: 'insulation', category: 'Continuous Exterior Foam', label: '2" Foil-Faced Polyiso Continuous Foam R-13 (4x8)', unit: 'sheet', coveragePerUnit: 32, unitMaterialUsd: 48.0, laborHrsPerUnit: 0.35, pbr: { colorHex: '#cbd5e1', roughness: 0.35, metalness: 0.55, thicknessMm: 51 } },
  { id: 'ins-rafter-baffle', domain: 'insulation', category: 'Attic Accessories', label: 'Attic Rafter Soffit Vent Baffle (22"x48")', unit: 'pc', coveragePerUnit: 1, unitMaterialUsd: 3.25, laborHrsPerUnit: 0.08 },
  { id: 'ins-vapor-poly-6mil', domain: 'insulation', category: 'Vapor Barrier', label: '6-Mil Poly Vapor Retarder (10x100 = 1,000 sqft roll)', unit: 'roll', coveragePerUnit: 1000, unitMaterialUsd: 68.0, laborHrsPerUnit: 1.5, pbr: { colorHex: '#dbeafe', roughness: 0.30, metalness: 0, opacity: 0.45 } },
  { id: 'ins-foam-can', domain: 'insulation', category: 'Air Sealing', label: 'Great Stuff Fireblock Expanding Foam Sealant (12 oz can)', unit: 'can', coveragePerUnit: 15, unitMaterialUsd: 8.5, laborHrsPerUnit: 0.2 },
  { id: 'ins-box-gasket', domain: 'insulation', category: 'Air Sealing', label: 'Exterior Wall Electrical Box Foam Gasket', unit: 'ea', coveragePerUnit: 1, unitMaterialUsd: 0.85, laborHrsPerUnit: 0.03 },
  { id: 'ins-staples-t50', domain: 'insulation', category: 'Insulation Fasteners', label: 'T50 3/8" Insulation Staples (1,250ct box)', unit: 'box', coveragePerUnit: 15, unitMaterialUsd: 6.5, laborHrsPerUnit: 0.0 },
  { id: 'ins-attic-hatch-cover', domain: 'insulation', category: 'Air Sealing', label: 'Insulated Attic Access Hatch Cover + Weatherstrip', unit: 'ea', coveragePerUnit: 1, unitMaterialUsd: 78.0, laborHrsPerUnit: 0.5 },

  // ═══════════════════════════════════════════════════════════
  // 4. SHEATHING & WRB (FrameUp)
  // ═══════════════════════════════════════════════════════════
  { id: 'sh-osb-716', domain: 'sheathing', category: 'Wall Sheathing', label: '7/16" OSB Structural Wall Sheathing (4x8)', unit: 'sheet', coveragePerUnit: 32, unitMaterialUsd: 14.5, laborHrsPerUnit: 0.38, pbr: { colorHex: '#c8a265', roughness: 0.86, metalness: 0, thicknessMm: 11.1 } },
  { id: 'sh-osb-12', domain: 'sheathing', category: 'Wall Sheathing', label: '1/2" OSB Structural Sheathing (4x8)', unit: 'sheet', coveragePerUnit: 32, unitMaterialUsd: 16.5, laborHrsPerUnit: 0.40, pbr: { colorHex: '#c59d5e', roughness: 0.86, metalness: 0, thicknessMm: 12.7 } },
  { id: 'sh-osb-58', domain: 'sheathing', category: 'Roof Sheathing', label: '5/8" OSB Structural Roof Decking (4x8)', unit: 'sheet', coveragePerUnit: 32, unitMaterialUsd: 21.0, laborHrsPerUnit: 0.45, pbr: { colorHex: '#be9554', roughness: 0.86, metalness: 0, thicknessMm: 15.9 } },
  { id: 'sh-osb-2332-tg', domain: 'sheathing', category: 'Subfloor Sheathing', label: '23/32" T&G Advantech/OSB Subfloor (4x8)', unit: 'sheet', coveragePerUnit: 32, unitMaterialUsd: 38.0, laborHrsPerUnit: 0.50, pbr: { colorHex: '#c29958', roughness: 0.82, metalness: 0, thicknessMm: 18.3 } },
  { id: 'sh-cdx-12', domain: 'sheathing', category: 'Wall Sheathing', label: '1/2" CDX Structural Plywood (4x8)', unit: 'sheet', coveragePerUnit: 32, unitMaterialUsd: 28.0, laborHrsPerUnit: 0.40, pbr: { colorHex: '#d4b27c', roughness: 0.78, metalness: 0, thicknessMm: 12.7 } },
  { id: 'sh-cdx-58', domain: 'sheathing', category: 'Roof Sheathing', label: '5/8" CDX Roof Plywood (4x8)', unit: 'sheet', coveragePerUnit: 32, unitMaterialUsd: 34.0, laborHrsPerUnit: 0.45, pbr: { colorHex: '#cfa970', roughness: 0.78, metalness: 0, thicknessMm: 15.9 } },
  { id: 'sh-cdx-34-tg', domain: 'sheathing', category: 'Subfloor Sheathing', label: '3/4" T&G CDX Plywood Subfloor (4x8)', unit: 'sheet', coveragePerUnit: 32, unitMaterialUsd: 46.0, laborHrsPerUnit: 0.52, pbr: { colorHex: '#cba468', roughness: 0.76, metalness: 0, thicknessMm: 19.0 } },
  { id: 'sh-zip-716', domain: 'sheathing', category: 'Integrated WRB Sheathing', label: '7/16" ZIP System Integrated WRB Sheathing (4x8)', unit: 'sheet', coveragePerUnit: 32, unitMaterialUsd: 29.0, laborHrsPerUnit: 0.36, pbr: { colorHex: '#4b7b4e', roughness: 0.70, metalness: 0, thicknessMm: 11.1 } },
  { id: 'sh-zip-r6', domain: 'sheathing', category: 'Integrated WRB Sheathing', label: 'ZIP System R-6 Insulated Sheathing (4x8)', unit: 'sheet', coveragePerUnit: 32, unitMaterialUsd: 52.0, laborHrsPerUnit: 0.42, pbr: { colorHex: '#3e6c44', roughness: 0.70, metalness: 0, thicknessMm: 38.1 } },
  { id: 'sh-densglass', domain: 'sheathing', category: 'Exterior Gypsum Sheathing', label: '5/8" DensGlass Fiberglass-Mat Exterior Sheathing (4x8)', unit: 'sheet', coveragePerUnit: 32, unitMaterialUsd: 26.0, laborHrsPerUnit: 0.44, pbr: { colorHex: '#d9b543', roughness: 0.84, metalness: 0, thicknessMm: 15.9 } },
  { id: 'sh-nails-8d-box', domain: 'sheathing', category: 'Sheathing Fasteners', label: '8d Ring-Shank Sheathing Nails (5 lb box, ~500ct)', unit: 'box', coveragePerUnit: 500, unitMaterialUsd: 16.0, laborHrsPerUnit: 0.0 },
  { id: 'sh-subfloor-adhesive', domain: 'sheathing', category: 'Subfloor Accessories', label: 'PL400 Subfloor Construction Adhesive (28 oz tube)', unit: 'tube', coveragePerUnit: 4, unitMaterialUsd: 9.5, laborHrsPerUnit: 0.05 },
  { id: 'sh-h-clips', domain: 'sheathing', category: 'Roof Sheathing Accessories', label: '5/8" Plywood H-Clip Panel Edge Support', unit: 'pc', coveragePerUnit: 1, unitMaterialUsd: 0.18, laborHrsPerUnit: 0.01 },
  { id: 'wrb-tyvek-roll', domain: 'sheathing', category: 'Weather Barrier (WRB)', label: 'DuPont Tyvek HomeWrap (9ft x 150ft = 1,350 sqft roll)', unit: 'roll', coveragePerUnit: 1350, unitMaterialUsd: 195.0, laborHrsPerUnit: 2.5, pbr: { colorHex: '#f1f5f9', roughness: 0.65, metalness: 0 } },
  { id: 'wrb-seam-tape', domain: 'sheathing', category: 'Weather Barrier (WRB)', label: 'WRB / ZIP Acrylic Seam Tape (165 ft roll)', unit: 'roll', coveragePerUnit: 165, unitMaterialUsd: 22.0, laborHrsPerUnit: 0.35 },
  { id: 'wrb-cap-nails-box', domain: 'sheathing', category: 'Weather Barrier (WRB)', label: '1" Plastic Cap WRB Nails (3,000ct box)', unit: 'box', coveragePerUnit: 3000, unitMaterialUsd: 38.0, laborHrsPerUnit: 0.0 },
  { id: 'wrb-flashing-tape', domain: 'sheathing', category: 'Window/Door Flashing', label: 'Self-Adhesive Window/Door Flashing Tape (75 ft roll)', unit: 'roll', coveragePerUnit: 6, unitMaterialUsd: 34.0, laborHrsPerUnit: 0.6 },

  // ═══════════════════════════════════════════════════════════
  // 5. EXTERIOR SIDING & CLADDING (FrameUp / Rough-In)
  // ═══════════════════════════════════════════════════════════
  { id: 'sd-hardie-plank', domain: 'siding', category: 'Exterior Siding', label: 'Fiber-Cement Lap Siding (HardiePlank 8.25"x12ft, 4.25 sqft)', unit: 'pc', coveragePerUnit: 4.25, unitMaterialUsd: 14.5, laborHrsPerUnit: 0.18, pbr: { colorHex: '#6c7c8c', roughness: 0.70, metalness: 0, thicknessMm: 8 } },
  { id: 'sd-vinyl-sq', domain: 'siding', category: 'Exterior Siding', label: 'Double 4.5" Vinyl Lap Siding (100 sqft square)', unit: 'square', coveragePerUnit: 100, unitMaterialUsd: 145.0, laborHrsPerUnit: 2.8, pbr: { colorHex: '#cbd5e1', roughness: 0.55, metalness: 0, thicknessMm: 12 } },
  { id: 'sd-cedar-lap', domain: 'siding', category: 'Exterior Siding', label: '1x8 Western Red Cedar Bevel Lap Siding (12ft, 6 sqft)', unit: 'pc', coveragePerUnit: 6, unitMaterialUsd: 24.0, laborHrsPerUnit: 0.22, pbr: { colorHex: '#a36437', roughness: 0.76, metalness: 0, thicknessMm: 19 } },
  { id: 'sd-board-batten', domain: 'siding', category: 'Exterior Siding', label: 'Vertical Board & Batten Panel + Battens (4x8, 32 sqft)', unit: 'sheet', coveragePerUnit: 32, unitMaterialUsd: 62.0, laborHrsPerUnit: 0.75, pbr: { colorHex: '#e5e7eb', roughness: 0.68, metalness: 0, thicknessMm: 14 } },
  { id: 'sd-smartside', domain: 'siding', category: 'Exterior Siding', label: 'LP SmartSide Engineered Wood Lap (16ft, 9.3 sqft)', unit: 'pc', coveragePerUnit: 9.3, unitMaterialUsd: 22.0, laborHrsPerUnit: 0.24, pbr: { colorHex: '#8d7b68', roughness: 0.72, metalness: 0, thicknessMm: 11 } },
  { id: 'sd-stucco-3coat', domain: 'siding', category: 'Stucco Cladding', label: '3-Coat Portland Cement Stucco System (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 4.25, laborHrsPerUnit: 0.08, pbr: { colorHex: '#e6decb', roughness: 0.88, metalness: 0, thicknessMm: 22 } },
  { id: 'sd-metal-wall', domain: 'siding', category: 'Metal Cladding', label: '24-Ga Standing Seam Architectural Metal Wall Panel (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 6.75, laborHrsPerUnit: 0.07, pbr: { colorHex: '#334155', roughness: 0.36, metalness: 0.72, thicknessMm: 25 } },
  { id: 'sd-arch-concrete', domain: 'siding', category: 'Architectural Concrete', label: 'Smooth Board-Formed Architectural Poured Concrete Finish w/ Formwork Reveals (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 8.5, laborHrsPerUnit: 0.11, pbr: { colorHex: '#a8a6a1', roughness: 0.84, metalness: 0.02, thicknessMm: 25 } },
  { id: 'sd-starter-12ft', domain: 'siding', category: 'Siding Trim & Flashing', label: 'Siding Starter Strip (12 ft)', unit: 'pc', coveragePerUnit: 12, unitMaterialUsd: 8.5, laborHrsPerUnit: 0.12 },
  { id: 'sd-j-channel', domain: 'siding', category: 'Siding Trim & Flashing', label: 'Vinyl J-Channel Trim (12.5 ft)', unit: 'pc', coveragePerUnit: 12.5, unitMaterialUsd: 9.0, laborHrsPerUnit: 0.15 },
  { id: 'sd-corner-post', domain: 'siding', category: 'Siding Trim & Flashing', label: 'Exterior Corner Post / Trim Board (10 ft)', unit: 'pc', coveragePerUnit: 1, unitMaterialUsd: 24.0, laborHrsPerUnit: 0.35 },
  { id: 'sd-ext-trim-16ft', domain: 'siding', category: 'Siding Trim & Flashing', label: '5/4x4 Exterior PVC / Fiber-Cement Casing Trim (16 ft)', unit: 'pc', coveragePerUnit: 16, unitMaterialUsd: 32.0, laborHrsPerUnit: 0.35 },
  { id: 'sd-frieze-12ft', domain: 'siding', category: 'Siding Trim & Flashing', label: '1x8 Exterior Frieze Board (12 ft)', unit: 'pc', coveragePerUnit: 12, unitMaterialUsd: 22.0, laborHrsPerUnit: 0.25 },
  { id: 'sd-z-flashing-10ft', domain: 'siding', category: 'Siding Trim & Flashing', label: 'Galvanized Drip Cap / Z-Flashing (10 ft)', unit: 'pc', coveragePerUnit: 10, unitMaterialUsd: 9.5, laborHrsPerUnit: 0.15 },
  { id: 'sd-kickout-flashing', domain: 'siding', category: 'Siding Trim & Flashing', label: 'Roof-to-Wall Kick-Out Diverter Flashing', unit: 'ea', coveragePerUnit: 1, unitMaterialUsd: 16.0, laborHrsPerUnit: 0.25 },
  { id: 'sd-nails-lb', domain: 'siding', category: 'Siding Fasteners', label: 'Stainless/Hot-Dip Ring-Shank Siding Nails (1 lb, ~200ct)', unit: 'lb', coveragePerUnit: 200, unitMaterialUsd: 9.5, laborHrsPerUnit: 0.0 },
  { id: 'sd-ext-caulk', domain: 'siding', category: 'Siding Sealants', label: 'Exterior Polyurethane Weatherproof Caulk (10.1 oz tube)', unit: 'tube', coveragePerUnit: 1, unitMaterialUsd: 7.5, laborHrsPerUnit: 0.10 },

  // ═══════════════════════════════════════════════════════════
  // 6. STONE VENEER & MASONRY (StoneSet)
  // ═══════════════════════════════════════════════════════════
  { id: 'sv-msv-flats', domain: 'stone-veneer', category: 'Stone Veneer', label: 'Manufactured Stone Veneer Flats (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 9.5, laborHrsPerUnit: 0.16, pbr: { colorHex: '#8c8378', roughness: 0.82, metalness: 0, thicknessMm: 38 } },
  { id: 'sv-natural-thin', domain: 'stone-veneer', category: 'Stone Veneer', label: 'Natural Cut Thin Stone Veneer Flats (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 16.5, laborHrsPerUnit: 0.20, pbr: { colorHex: '#78716c', roughness: 0.78, metalness: 0, thicknessMm: 32 } },
  { id: 'sv-full-bed-stone', domain: 'stone-veneer', category: 'Full-Bed Masonry', label: 'Full-Bed Natural Ledge/Fieldstone (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 24.0, laborHrsPerUnit: 0.28, pbr: { colorHex: '#6b655e', roughness: 0.84, metalness: 0, thicknessMm: 100 } },
  { id: 'sv-thin-brick', domain: 'stone-veneer', category: 'Brick Veneer', label: 'Modular Thin Clay Brick Veneer (pc, 7/sqft)', unit: 'pc', coveragePerUnit: 1, unitMaterialUsd: 1.15, laborHrsPerUnit: 0.025, pbr: { colorHex: '#9a4635', roughness: 0.80, metalness: 0, thicknessMm: 19 } },
  { id: 'sv-clay-brick', domain: 'stone-veneer', category: 'Brick Veneer', label: 'Modular Full Clay Face Brick (pc, 7/sqft)', unit: 'pc', coveragePerUnit: 1, unitMaterialUsd: 0.95, laborHrsPerUnit: 0.032, pbr: { colorHex: '#923d2d', roughness: 0.82, metalness: 0, thicknessMm: 92 } },
  { id: 'sv-cmu-split', domain: 'stone-veneer', category: 'Masonry Block', label: '8x8x16 Split-Face Architectural CMU Block (1.125/sqft)', unit: 'pc', coveragePerUnit: 1, unitMaterialUsd: 4.5, laborHrsPerUnit: 0.14, pbr: { colorHex: '#9ca3af', roughness: 0.88, metalness: 0, thicknessMm: 194 } },
  { id: 'sv-corner-lf', domain: 'stone-veneer', category: 'Stone Veneer', label: 'Stone Veneer Outside Corner Returns (lf)', unit: 'lf', coveragePerUnit: 1, unitMaterialUsd: 14.0, laborHrsPerUnit: 0.18 },
  { id: 'sv-grade-d-paper', domain: 'stone-veneer', category: 'Masonry Substrate', label: 'Grade D 60-Min Building Paper (2-Layer WRB, 324 sqft roll)', unit: 'roll', coveragePerUnit: 162, unitMaterialUsd: 36.0, laborHrsPerUnit: 0.6 },
  { id: 'sv-metal-lath', domain: 'stone-veneer', category: 'Masonry Substrate', label: '2.5 lb/sqyd Self-Furring Galvanized Metal Lath (27"x96", 18 sqft)', unit: 'sheet', coveragePerUnit: 18, unitMaterialUsd: 11.5, laborHrsPerUnit: 0.18 },
  { id: 'sv-mortar-80lb', domain: 'stone-veneer', category: 'Masonry Mortar', label: 'Polymer-Modified Veneer / Type S Mortar (80 lb bag)', unit: 'bag', coveragePerUnit: 25, unitMaterialUsd: 19.5, laborHrsPerUnit: 0.15 },
  { id: 'sv-weep-screed', domain: 'stone-veneer', category: 'Masonry Flashing', label: 'Galvanized J-Weep Screed Base Track (10 ft)', unit: 'pc', coveragePerUnit: 10, unitMaterialUsd: 12.0, laborHrsPerUnit: 0.2 },
  { id: 'sv-weep-vent', domain: 'stone-veneer', category: 'Masonry Flashing', label: 'Masonry Cavity Weep Vent (24" OC)', unit: 'ea', coveragePerUnit: 2, unitMaterialUsd: 1.5, laborHrsPerUnit: 0.03 },
  { id: 'sv-stone-sealer', domain: 'stone-veneer', category: 'Stone Sealers', label: 'Breathable Siloxane Penetrating Stone Sealer (gal)', unit: 'gal', coveragePerUnit: 200, unitMaterialUsd: 54.0, laborHrsPerUnit: 0.7 },

  // ═══════════════════════════════════════════════════════════
  // 7. GRANITE, MARBLE & STONE SLABS (Countertops / Surfaces)
  // ═══════════════════════════════════════════════════════════
  { id: 'sl-granite-polished', domain: 'stone-slab', category: 'Granite Slabs', label: '3cm Polished Natural Granite Slab (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 58.0, laborHrsPerUnit: 0.32, pbr: { colorHex: '#4b5563', roughness: 0.14, metalness: 0.08, thicknessMm: 30 } },
  { id: 'sl-granite-honed', domain: 'stone-slab', category: 'Granite Slabs', label: '3cm Honed Matte Granite Slab (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 62.0, laborHrsPerUnit: 0.34, pbr: { colorHex: '#52525b', roughness: 0.42, metalness: 0.04, thicknessMm: 30 } },
  { id: 'sl-granite-leathered', domain: 'stone-slab', category: 'Granite Slabs', label: '3cm Leathered Textured Granite Slab (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 66.0, laborHrsPerUnit: 0.34, pbr: { colorHex: '#3f3f46', roughness: 0.56, metalness: 0.04, thicknessMm: 30 } },
  { id: 'sl-marble-carrara', domain: 'stone-slab', category: 'Marble Slabs', label: '3cm Polished Carrara White Marble Slab (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 78.0, laborHrsPerUnit: 0.38, pbr: { colorHex: '#eceef0', roughness: 0.12, metalness: 0.06, thicknessMm: 30 } },
  { id: 'sl-marble-calacatta', domain: 'stone-slab', category: 'Marble Slabs', label: '3cm Honed Calacatta Gold Marble Slab (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 125.0, laborHrsPerUnit: 0.42, pbr: { colorHex: '#f5f2ea', roughness: 0.34, metalness: 0.04, thicknessMm: 30 } },
  { id: 'sl-marble-emperador', domain: 'stone-slab', category: 'Marble Slabs', label: '3cm Dark Emperador Polished Marble Slab (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 88.0, laborHrsPerUnit: 0.38, pbr: { colorHex: '#5c4638', roughness: 0.14, metalness: 0.06, thicknessMm: 30 } },
  { id: 'sl-quartz', domain: 'stone-slab', category: 'Engineered Stone', label: '3cm Engineered Quartz Slab (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 68.0, laborHrsPerUnit: 0.30, pbr: { colorHex: '#f3f4f6', roughness: 0.16, metalness: 0.04, thicknessMm: 30 } },
  { id: 'sl-quartzite', domain: 'stone-slab', category: 'Natural Stone Slabs', label: '3cm Taj Mahal Natural Quartzite Slab (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 105.0, laborHrsPerUnit: 0.42, pbr: { colorHex: '#e7dfd3', roughness: 0.18, metalness: 0.05, thicknessMm: 30 } },
  { id: 'sl-soapstone', domain: 'stone-slab', category: 'Natural Stone Slabs', label: '3cm Architectural Soapstone Slab (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 82.0, laborHrsPerUnit: 0.35, pbr: { colorHex: '#3b4046', roughness: 0.52, metalness: 0.02, thicknessMm: 30 } },
  { id: 'sl-butcher-block', domain: 'stone-slab', category: 'Wood Countertops', label: '1-1/2" Solid Walnut/Maple Butcher Block Counter (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 42.0, laborHrsPerUnit: 0.25, pbr: { colorHex: '#9a6539', roughness: 0.46, metalness: 0, thicknessMm: 38 } },
  { id: 'sl-concrete', domain: 'stone-slab', category: 'Architectural Slabs', label: 'GFRC Architectural Concrete Counter Slab (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 72.0, laborHrsPerUnit: 0.38, pbr: { colorHex: '#9ca3af', roughness: 0.48, metalness: 0.02, thicknessMm: 38 } },
  { id: 'sl-porcelain-sintered', domain: 'stone-slab', category: 'Sintered Porcelain', label: '12mm Sintered Porcelain Large-Format Slab (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 64.0, laborHrsPerUnit: 0.36, pbr: { colorHex: '#e5e7eb', roughness: 0.22, metalness: 0.05, thicknessMm: 12 } },
  { id: 'sl-edge-fab-lf', domain: 'stone-slab', category: 'Stone Fabrication', label: 'CNC Polished Edge Profile Fabrication (lf)', unit: 'lf', coveragePerUnit: 1, unitMaterialUsd: 18.0, laborHrsPerUnit: 0.14 },
  { id: 'sl-cutout-sink', domain: 'stone-slab', category: 'Stone Fabrication', label: 'Undermount Sink / Cooktop Polished Cutout', unit: 'cutout', coveragePerUnit: 1, unitMaterialUsd: 165.0, laborHrsPerUnit: 1.0 },
  { id: 'sl-corbel-steel', domain: 'stone-slab', category: 'Stone Support Hardware', label: 'Hidden Heavy-Duty Steel Overhang Support Bracket (24" OC)', unit: 'ea', coveragePerUnit: 2, unitMaterialUsd: 38.0, laborHrsPerUnit: 0.35 },
  { id: 'sl-epoxy-seam-kit', domain: 'stone-slab', category: 'Stone Installation', label: 'Color-Matched Polyester Stone Seam Epoxy + Silicone Kit', unit: 'kit', coveragePerUnit: 40, unitMaterialUsd: 45.0, laborHrsPerUnit: 0.4 },
  { id: 'sl-impregnating-sealer', domain: 'stone-slab', category: 'Stone Sealers', label: 'Food-Safe Fluoropolymer Penetrating Stone Sealer (qt)', unit: 'qt', coveragePerUnit: 125, unitMaterialUsd: 38.0, laborHrsPerUnit: 0.35 },

  // ═══════════════════════════════════════════════════════════
  // 8. FLOORING (FloorWise)
  // ═══════════════════════════════════════════════════════════
  { id: 'fl-hardwood-box', domain: 'flooring', category: 'Hardwood Flooring', label: '3/4" Solid Oak/Maple Hardwood Flooring (20 sqft box)', unit: 'box', coveragePerUnit: 20, unitMaterialUsd: 110.0, laborHrsPerUnit: 1.15, pbr: { colorHex: '#a97442', roughness: 0.45, metalness: 0, thicknessMm: 19 } },
  { id: 'fl-engineered-box', domain: 'flooring', category: 'Hardwood Flooring', label: 'Engineered White Oak Hardwood Plank (20 sqft box)', unit: 'box', coveragePerUnit: 20, unitMaterialUsd: 85.0, laborHrsPerUnit: 0.95, pbr: { colorHex: '#bc8a58', roughness: 0.48, metalness: 0, thicknessMm: 14 } },
  { id: 'fl-lvp-box', domain: 'flooring', category: 'Resilient Flooring', label: '20-Mil Rigid Core LVP Click-Lock Plank (23.6 sqft box)', unit: 'box', coveragePerUnit: 23.6, unitMaterialUsd: 52.0, laborHrsPerUnit: 0.72, pbr: { colorHex: '#9c7c5c', roughness: 0.50, metalness: 0, thicknessMm: 7 } },
  { id: 'fl-laminate-box', domain: 'flooring', category: 'Laminate Flooring', label: '12mm AC4 Water-Resistant Laminate Plank (23.6 sqft box)', unit: 'box', coveragePerUnit: 23.6, unitMaterialUsd: 36.0, laborHrsPerUnit: 0.72, pbr: { colorHex: '#b38b61', roughness: 0.46, metalness: 0, thicknessMm: 12 } },
  { id: 'fl-carpet-sqyd', domain: 'flooring', category: 'Carpet', label: 'Plush Stain-Resistant Residential Carpet (sqyd)', unit: 'sqyd', coveragePerUnit: 9, unitMaterialUsd: 32.0, laborHrsPerUnit: 0.38, pbr: { colorHex: '#cfc7bc', roughness: 0.96, metalness: 0, thicknessMm: 14 } },
  { id: 'fl-carpet-pad-roll', domain: 'flooring', category: 'Flooring Underlayment', label: '8-lb Rebond Carpet Pad (180 sqft roll)', unit: 'roll', coveragePerUnit: 180, unitMaterialUsd: 65.0, laborHrsPerUnit: 0.8 },
  { id: 'fl-stone-floor-box', domain: 'flooring', category: 'Natural Stone Flooring', label: 'Honed Natural Travertine/Marble Floor Tile (15 sqft box)', unit: 'box', coveragePerUnit: 15, unitMaterialUsd: 115.0, laborHrsPerUnit: 1.4, pbr: { colorHex: '#ded5c5', roughness: 0.32, metalness: 0.04, thicknessMm: 12 } },
  { id: 'fl-concrete-polish', domain: 'flooring', category: 'Concrete Flooring', label: 'Diamond-Polished + Densified Concrete Finish (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 3.5, laborHrsPerUnit: 0.08, pbr: { colorHex: '#94a3b8', roughness: 0.24, metalness: 0.05, thicknessMm: 2 } },
  { id: 'fl-cork-box', domain: 'flooring', category: 'Specialty Flooring', label: 'Click-Lock Natural Cork Flooring (22 sqft box)', unit: 'box', coveragePerUnit: 22, unitMaterialUsd: 78.0, laborHrsPerUnit: 0.78, pbr: { colorHex: '#b6895b', roughness: 0.72, metalness: 0, thicknessMm: 11 } },
  { id: 'fl-bamboo-box', domain: 'flooring', category: 'Specialty Flooring', label: 'Strand-Woven Solid Bamboo Flooring (20 sqft box)', unit: 'box', coveragePerUnit: 20, unitMaterialUsd: 88.0, laborHrsPerUnit: 1.0, pbr: { colorHex: '#c69c65', roughness: 0.44, metalness: 0, thicknessMm: 14 } },
  { id: 'fl-underlay-foam', domain: 'flooring', category: 'Flooring Underlayment', label: '2mm Acoustic Foam Underlayment w/ Vapor Film (200 sqft roll)', unit: 'roll', coveragePerUnit: 200, unitMaterialUsd: 35.0, laborHrsPerUnit: 0.45 },
  { id: 'fl-adhesive-gal', domain: 'flooring', category: 'Flooring Adhesives', label: 'Urethane Wood/LVP Flooring Adhesive (gal, 50 sqft)', unit: 'gal', coveragePerUnit: 50, unitMaterialUsd: 34.0, laborHrsPerUnit: 0.25 },
  { id: 'fl-cleats-box', domain: 'flooring', category: 'Flooring Fasteners', label: '16-Ga 2" Hardwood Flooring Cleats (500ct box)', unit: 'box', coveragePerUnit: 500, unitMaterialUsd: 28.0, laborHrsPerUnit: 0.0 },
  { id: 'fl-leveler-bag', domain: 'flooring', category: 'Subfloor Prep', label: 'Self-Leveling Underlayment Compound (50 lb bag, 50 sqft)', unit: 'bag', coveragePerUnit: 50, unitMaterialUsd: 35.0, laborHrsPerUnit: 0.6 },
  { id: 'fl-transition-strip', domain: 'flooring', category: 'Flooring Trim', label: 'T-Molding / Reducer Doorway Transition Strip', unit: 'ea', coveragePerUnit: 1, unitMaterialUsd: 18.0, laborHrsPerUnit: 0.25 },
  { id: 'fl-baseboard-lf', domain: 'flooring', category: 'Flooring Trim', label: 'Primed 5-1/4" Baseboard + Quarter-Round Shoe Molding (lf)', unit: 'lf', coveragePerUnit: 1, unitMaterialUsd: 3.25, laborHrsPerUnit: 0.08 },

  // ═══════════════════════════════════════════════════════════
  // 9. TILING & WATERPROOFING (TileSet)
  // ═══════════════════════════════════════════════════════════
  { id: 'tl-porcelain-sqft', domain: 'tiling', category: 'Tile', label: 'Rectified Porcelain Tile (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 4.5, laborHrsPerUnit: 0.14, pbr: { colorHex: '#d6d3d1', roughness: 0.30, metalness: 0.05, thicknessMm: 10 } },
  { id: 'tl-ceramic-sqft', domain: 'tiling', category: 'Tile', label: 'Glazed Ceramic Wall/Subway Tile (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 3.25, laborHrsPerUnit: 0.15, pbr: { colorHex: '#f1f5f9', roughness: 0.28, metalness: 0.04, thicknessMm: 8 } },
  { id: 'tl-marble-sqft', domain: 'tiling', category: 'Natural Stone Tile', label: 'Carrara / Calacatta Natural Marble Tile (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 12.5, laborHrsPerUnit: 0.20, pbr: { colorHex: '#eef0f2', roughness: 0.16, metalness: 0.06, thicknessMm: 10 } },
  { id: 'tl-granite-sqft', domain: 'tiling', category: 'Natural Stone Tile', label: 'Polished Natural Granite Tile (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 9.5, laborHrsPerUnit: 0.19, pbr: { colorHex: '#475569', roughness: 0.15, metalness: 0.08, thicknessMm: 10 } },
  { id: 'tl-travertine-sqft', domain: 'tiling', category: 'Natural Stone Tile', label: 'Honed & Filled Natural Travertine Tile (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 7.5, laborHrsPerUnit: 0.18, pbr: { colorHex: '#d8c9b0', roughness: 0.44, metalness: 0, thicknessMm: 12 } },
  { id: 'tl-slate-sqft', domain: 'tiling', category: 'Natural Stone Tile', label: 'Natural Cleft Gauged Slate Tile (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 6.75, laborHrsPerUnit: 0.18, pbr: { colorHex: '#475569', roughness: 0.68, metalness: 0.02, thicknessMm: 10 } },
  { id: 'tl-glass-mosaic-sqft', domain: 'tiling', category: 'Mosaic Tile', label: 'Mesh-Mounted Glass Mosaic Tile Sheet (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 14.0, laborHrsPerUnit: 0.24, pbr: { colorHex: '#67e8f9', roughness: 0.10, metalness: 0.12, thicknessMm: 6 } },
  { id: 'tl-zellige-sqft', domain: 'tiling', category: 'Artisan Tile', label: 'Handmade Moroccan Zellige Glazed Tile (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 18.0, laborHrsPerUnit: 0.26, pbr: { colorHex: '#e2e8f0', roughness: 0.22, metalness: 0.05, thicknessMm: 12 } },
  { id: 'tl-terrazzo-sqft', domain: 'tiling', category: 'Tile', label: 'Cement/Marble Aggregate Terrazzo Tile (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 15.0, laborHrsPerUnit: 0.22, pbr: { colorHex: '#d4d4d8', roughness: 0.26, metalness: 0.03, thicknessMm: 16 } },
  { id: 'tl-thinset-50lb', domain: 'tiling', category: 'Tile Setting Materials', label: 'Polymer-Modified LFT Thinset Mortar (50 lb bag)', unit: 'bag', coveragePerUnit: 50, unitMaterialUsd: 22.0, laborHrsPerUnit: 0.2 },
  { id: 'tl-grout-sanded', domain: 'tiling', category: 'Tile Grout', label: 'High-Performance Sanded Grout (25 lb bag)', unit: 'bag', coveragePerUnit: 100, unitMaterialUsd: 24.0, laborHrsPerUnit: 0.45 },
  { id: 'tl-grout-unsanded', domain: 'tiling', category: 'Tile Grout', label: 'Non-Scratch Unsanded Grout (25 lb bag)', unit: 'bag', coveragePerUnit: 125, unitMaterialUsd: 26.0, laborHrsPerUnit: 0.45 },
  { id: 'tl-grout-epoxy', domain: 'tiling', category: 'Tile Grout', label: 'Stainproof 2-Part Epoxy Grout Kit (25 lb equiv)', unit: 'bag', coveragePerUnit: 80, unitMaterialUsd: 68.0, laborHrsPerUnit: 0.75 },
  { id: 'tl-cement-board', domain: 'tiling', category: 'Tile Substrate', label: 'Cement Backer Board (HardieBacker 3x5 = 15 sqft)', unit: 'sheet', coveragePerUnit: 15, unitMaterialUsd: 14.5, laborHrsPerUnit: 0.22 },
  { id: 'tl-backer-screws-box', domain: 'tiling', category: 'Tile Substrate', label: 'Alkali-Resistant Backer Board Screws (200ct box)', unit: 'box', coveragePerUnit: 200, unitMaterialUsd: 16.0, laborHrsPerUnit: 0.0 },
  { id: 'tl-waterproofing-gal', domain: 'tiling', category: 'Wet-Area Waterproofing', label: 'Liquid Waterproofing Membrane (RedGard/HydroBan gal, 55 sqft)', unit: 'gal', coveragePerUnit: 55, unitMaterialUsd: 62.0, laborHrsPerUnit: 0.65 },
  { id: 'tl-spacers-bag', domain: 'tiling', category: 'Tile Accessories', label: 'Tile Leveling Clips & Spacers (100ct bag, 50 sqft)', unit: 'bag', coveragePerUnit: 50, unitMaterialUsd: 12.0, laborHrsPerUnit: 0.0 },
  { id: 'tl-schluter-trim', domain: 'tiling', category: 'Tile Trim', label: 'Schluter-Jolly Brushed Metal Tile Edge Trim (8 ft)', unit: 'pc', coveragePerUnit: 8, unitMaterialUsd: 22.0, laborHrsPerUnit: 0.2 },
  { id: 'tl-silicone-caulk', domain: 'tiling', category: 'Tile Accessories', label: '100% Color-Matched Silicone Change-of-Plane Sealant', unit: 'tube', coveragePerUnit: 25, unitMaterialUsd: 14.0, laborHrsPerUnit: 0.15 },
  { id: 'tl-pool-plaster-pebble', domain: 'tiling', category: 'Pool Surfaces', label: 'Exposed Quartz / Pebble Aggregate Pool Basin Plaster (80 lb bag, 22 sqft)', unit: 'bag', coveragePerUnit: 22, unitMaterialUsd: 46.0, laborHrsPerUnit: 0.95, pbr: { colorHex: '#38bdf8', roughness: 0.35, metalness: 0.04, thicknessMm: 12 } },
  { id: 'tl-pool-waterline-glass', domain: 'tiling', category: 'Pool Surfaces', label: '6"x6" Frost-Proof Submerged Glass Mosaic Pool Waterline Tile (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 18.5, laborHrsPerUnit: 0.32, pbr: { colorHex: '#0ea5e9', roughness: 0.08, metalness: 0.14, thicknessMm: 8 } },
  { id: 'tl-pool-coping-travertine', domain: 'tiling', category: 'Pool Surfaces', label: '12"x24" Bullnose Natural Travertine Pool Coping Stone (2 lf/pc)', unit: 'pc', coveragePerUnit: 2, unitMaterialUsd: 26.0, laborHrsPerUnit: 0.35, pbr: { colorHex: '#dfd3be', roughness: 0.46, metalness: 0, thicknessMm: 35 } },

  // ═══════════════════════════════════════════════════════════
  // 10. ROOFING (RidgeLine)
  // ═══════════════════════════════════════════════════════════
  { id: 'rf-shingle-3tab', domain: 'roofing', category: 'Roofing Material', label: '3-Tab Asphalt Shingles (bundle, 33.3 sqft)', unit: 'bundle', coveragePerUnit: 33.33, unitMaterialUsd: 29.0, laborHrsPerUnit: 0.75, pbr: { colorHex: '#4b5563', roughness: 0.84, metalness: 0, thicknessMm: 6 } },
  { id: 'rf-shingle-arch', domain: 'roofing', category: 'Roofing Material', label: 'Architectural Dimensional Asphalt Shingles (bundle, 33.3 sqft)', unit: 'bundle', coveragePerUnit: 33.33, unitMaterialUsd: 39.0, laborHrsPerUnit: 0.82, pbr: { colorHex: '#3f444c', roughness: 0.80, metalness: 0, thicknessMm: 8 } },
  { id: 'rf-shingle-designer', domain: 'roofing', category: 'Roofing Material', label: 'Luxury Designer Asphalt Shingles (bundle, 33.3 sqft)', unit: 'bundle', coveragePerUnit: 33.33, unitMaterialUsd: 56.0, laborHrsPerUnit: 0.95, pbr: { colorHex: '#2f353d', roughness: 0.78, metalness: 0, thicknessMm: 10 } },
  { id: 'rf-metal-standing', domain: 'roofing', category: 'Metal Roofing', label: '24-Ga Kynar Standing Seam Metal Roof Panel (100 sqft square)', unit: 'square', coveragePerUnit: 100, unitMaterialUsd: 365.0, laborHrsPerUnit: 4.5, pbr: { colorHex: '#334155', roughness: 0.34, metalness: 0.75, thicknessMm: 38 } },
  { id: 'rf-metal-corrugated', domain: 'roofing', category: 'Metal Roofing', label: '26-Ga Ribbed Exposed-Fastener Metal Roof (100 sqft square)', unit: 'square', coveragePerUnit: 100, unitMaterialUsd: 195.0, laborHrsPerUnit: 3.0, pbr: { colorHex: '#64748b', roughness: 0.38, metalness: 0.72, thicknessMm: 22 } },
  { id: 'rf-clay-tile', domain: 'roofing', category: 'Tile & Slate Roofing', label: 'Terracotta Barrel Clay Roof Tile (100 sqft square)', unit: 'square', coveragePerUnit: 100, unitMaterialUsd: 520.0, laborHrsPerUnit: 6.5, pbr: { colorHex: '#b45334', roughness: 0.74, metalness: 0, thicknessMm: 32 } },
  { id: 'rf-concrete-tile', domain: 'roofing', category: 'Tile & Slate Roofing', label: 'Interlocking Concrete Roof Tile (100 sqft square)', unit: 'square', coveragePerUnit: 100, unitMaterialUsd: 340.0, laborHrsPerUnit: 5.5, pbr: { colorHex: '#78716c', roughness: 0.80, metalness: 0, thicknessMm: 28 } },
  { id: 'rf-natural-slate', domain: 'roofing', category: 'Tile & Slate Roofing', label: 'Natural Quarried Roofing Slate (100 sqft square)', unit: 'square', coveragePerUnit: 100, unitMaterialUsd: 890.0, laborHrsPerUnit: 8.0, pbr: { colorHex: '#374151', roughness: 0.62, metalness: 0.04, thicknessMm: 10 } },
  { id: 'rf-tpo-membrane', domain: 'roofing', category: 'Flat Roofing', label: '60-Mil Reinforced TPO Flat Roof Membrane (100 sqft square)', unit: 'square', coveragePerUnit: 100, unitMaterialUsd: 245.0, laborHrsPerUnit: 3.2, pbr: { colorHex: '#e2e8f0', roughness: 0.60, metalness: 0, thicknessMm: 2 } },
  { id: 'rf-epdm-membrane', domain: 'roofing', category: 'Flat Roofing', label: '60-Mil EPDM Rubber Flat Roof Membrane (100 sqft square)', unit: 'square', coveragePerUnit: 100, unitMaterialUsd: 225.0, laborHrsPerUnit: 3.0, pbr: { colorHex: '#1f2937', roughness: 0.78, metalness: 0, thicknessMm: 2 } },
  { id: 'rf-cedar-shake', domain: 'roofing', category: 'Wood Roofing', label: 'Hand-Split Western Red Cedar Roof Shake (100 sqft square)', unit: 'square', coveragePerUnit: 100, unitMaterialUsd: 460.0, laborHrsPerUnit: 5.5, pbr: { colorHex: '#8d5b34', roughness: 0.86, metalness: 0, thicknessMm: 20 } },
  { id: 'rf-underlay-synth', domain: 'roofing', category: 'Roof Underlayment', label: 'Synthetic Roof Underlayment (1,000 sqft roll)', unit: 'roll', coveragePerUnit: 1000, unitMaterialUsd: 68.0, laborHrsPerUnit: 1.0 },
  { id: 'rf-underlay-felt15', domain: 'roofing', category: 'Roof Underlayment', label: '#15 Asphalt Saturated Roofing Felt (400 sqft roll)', unit: 'roll', coveragePerUnit: 400, unitMaterialUsd: 24.0, laborHrsPerUnit: 0.6 },
  { id: 'rf-ice-shield', domain: 'roofing', category: 'Roof Underlayment', label: 'Self-Adhering Ice & Water Shield (200 sqft roll)', unit: 'roll', coveragePerUnit: 200, unitMaterialUsd: 98.0, laborHrsPerUnit: 0.75 },
  { id: 'rf-drip-edge', domain: 'roofing', category: 'Roof Flashing & Trim', label: 'Aluminum Drip Edge Flashing (10 ft section)', unit: 'pc', coveragePerUnit: 10, unitMaterialUsd: 8.5, laborHrsPerUnit: 0.12 },
  { id: 'rf-step-flashing', domain: 'roofing', category: 'Roof Flashing & Trim', label: 'Aluminum Step Flashing (5"x7" piece)', unit: 'pc', coveragePerUnit: 0.4167, unitMaterialUsd: 1.25, laborHrsPerUnit: 0.03 },
  { id: 'rf-valley-flashing', domain: 'roofing', category: 'Roof Flashing & Trim', label: 'W-Profile Aluminum Valley Flashing (10 ft roll)', unit: 'roll', coveragePerUnit: 10, unitMaterialUsd: 45.0, laborHrsPerUnit: 0.45 },
  { id: 'rf-ridge-cap', domain: 'roofing', category: 'Roof Flashing & Trim', label: 'Hip & Ridge Cap Shingles (25 lf bundle)', unit: 'bundle', coveragePerUnit: 25, unitMaterialUsd: 54.0, laborHrsPerUnit: 0.5 },
  { id: 'rf-ridge-vent', domain: 'roofing', category: 'Roof Ventilation', label: 'Continuous Baffled Ridge Vent (4 ft section, IRC R806)', unit: 'pc', coveragePerUnit: 4, unitMaterialUsd: 12.5, laborHrsPerUnit: 0.18 },
  { id: 'rf-coil-nails', domain: 'roofing', category: 'Roofing Fasteners', label: '1-1/4" Galvanized Roofing Coil Nails (7,200ct box)', unit: 'box', coveragePerUnit: 7200, unitMaterialUsd: 38.0, laborHrsPerUnit: 0.0 },
  { id: 'rf-pipe-boot', domain: 'roofing', category: 'Roof Penetrations', label: 'EPDM / Lead Plumbing Vent Pipe Boot Flashing', unit: 'ea', coveragePerUnit: 1, unitMaterialUsd: 14.0, laborHrsPerUnit: 0.25 },

  // ═══════════════════════════════════════════════════════════
  // 11. WALL PANELING & WALLCOVERINGS
  // ═══════════════════════════════════════════════════════════
  { id: 'wp-shiplap-mdf', domain: 'wall-paneling', category: 'Wall Paneling', label: 'Primed MDF Shiplap Nickel-Gap Planks (1x6x8, 22 sqft/pack)', unit: 'box', coveragePerUnit: 22, unitMaterialUsd: 48.0, laborHrsPerUnit: 0.85, pbr: { colorHex: '#f1f5f9', roughness: 0.52, metalness: 0, thicknessMm: 14 } },
  { id: 'wp-shiplap-pine', domain: 'wall-paneling', category: 'Wall Paneling', label: 'Kiln-Dried Knotty Pine T&G Shiplap (20 sqft/pack)', unit: 'box', coveragePerUnit: 20, unitMaterialUsd: 62.0, laborHrsPerUnit: 0.90, pbr: { colorHex: '#d4a373', roughness: 0.64, metalness: 0, thicknessMm: 18 } },
  { id: 'wp-beadboard-panel', domain: 'wall-paneling', category: 'Wainscoting', label: 'Primed Beadboard Wainscoting Panel (4x8 = 32 sqft)', unit: 'sheet', coveragePerUnit: 32, unitMaterialUsd: 38.0, laborHrsPerUnit: 0.75, pbr: { colorHex: '#f8fafc', roughness: 0.48, metalness: 0, thicknessMm: 9 } },
  { id: 'wp-acoustic-slat', domain: 'wall-paneling', category: 'Acoustic Paneling', label: 'Felt-Backed Oak Acoustic Wood Slat Panel (2x8 = 16 sqft)', unit: 'sheet', coveragePerUnit: 16, unitMaterialUsd: 128.0, laborHrsPerUnit: 0.65, pbr: { colorHex: '#a47148', roughness: 0.58, metalness: 0, thicknessMm: 21 } },
  { id: 'wp-frp-panel', domain: 'wall-paneling', category: 'Sanitary Wet Wall', label: '0.090" Pebbled White FRP Fiberglass Panel (4x8 = 32 sqft)', unit: 'sheet', coveragePerUnit: 32, unitMaterialUsd: 46.0, laborHrsPerUnit: 0.70, pbr: { colorHex: '#f8fafc', roughness: 0.35, metalness: 0, thicknessMm: 2.3 } },
  { id: 'wp-frp-adhesive', domain: 'wall-paneling', category: 'Paneling Adhesives', label: 'VOC-Compliant FRP Trowel-On Panel Adhesive (3.5 gal, 180 sqft)', unit: 'bucket', coveragePerUnit: 180, unitMaterialUsd: 78.0, laborHrsPerUnit: 0.4 },
  { id: 'wp-frp-trim', domain: 'wall-paneling', category: 'Paneling Trim', label: 'PVC FRP Divider Bar / Inside-Outside Corner Molding (8 ft)', unit: 'pc', coveragePerUnit: 8, unitMaterialUsd: 7.5, laborHrsPerUnit: 0.12 },
  { id: 'wp-wallpaper-vinyl', domain: 'wall-paneling', category: 'Wallcoverings', label: 'Commercial Type II Scrubbable Vinyl Wallpaper (56 sqft roll)', unit: 'roll', coveragePerUnit: 56, unitMaterialUsd: 74.0, laborHrsPerUnit: 1.1, pbr: { colorHex: '#e2e8f0', roughness: 0.50, metalness: 0.02, thicknessMm: 1 } },
  { id: 'wp-wallpaper-grasscloth', domain: 'wall-paneling', category: 'Wallcoverings', label: 'Natural Woven Sisal Grasscloth Wallcovering (72 sqft double roll)', unit: 'roll', coveragePerUnit: 72, unitMaterialUsd: 145.0, laborHrsPerUnit: 1.5, pbr: { colorHex: '#cbb89d', roughness: 0.84, metalness: 0, thicknessMm: 1.5 } },
  { id: 'wp-wallpaper-paste', domain: 'wall-paneling', category: 'Wallcoverings', label: 'Heavy-Duty Clear Strippable Wallcovering Paste (gal, 280 sqft)', unit: 'gal', coveragePerUnit: 280, unitMaterialUsd: 26.0, laborHrsPerUnit: 0.25 },
  { id: 'wp-brad-nails', domain: 'wall-paneling', category: 'Paneling Fasteners', label: '18-Ga 2" Galvanized Brad Nails (1,000ct box)', unit: 'box', coveragePerUnit: 1000, unitMaterialUsd: 11.0, laborHrsPerUnit: 0.0 },
  { id: 'wp-slat-screws', domain: 'wall-paneling', category: 'Paneling Fasteners', label: 'Black-Head Acoustic Slat Finish Screws #8 x 1-5/8" (200ct box)', unit: 'box', coveragePerUnit: 200, unitMaterialUsd: 18.0, laborHrsPerUnit: 0.0 },

  // ═══════════════════════════════════════════════════════════
  // 12. SPECIALTY PLASTERS & MICROCEMENT
  // ═══════════════════════════════════════════════════════════
  { id: 'pl-venetian-lime', domain: 'plaster', category: 'Architectural Plaster', label: 'Authentic Slaked-Lime & Marble-Dust Venetian Plaster (gal, 75 sqft)', unit: 'gal', coveragePerUnit: 75, unitMaterialUsd: 92.0, laborHrsPerUnit: 2.2, pbr: { colorHex: '#e7e2d9', roughness: 0.24, metalness: 0.04, thicknessMm: 3 } },
  { id: 'pl-tadelakt-lime', domain: 'plaster', category: 'Waterproof Plaster', label: 'Moroccan Hydraulic Lime Tadelakt Waterproof Plaster (25 kg bag, 80 sqft)', unit: 'bag', coveragePerUnit: 80, unitMaterialUsd: 118.0, laborHrsPerUnit: 3.0, pbr: { colorHex: '#d6cdc0', roughness: 0.20, metalness: 0.03, thicknessMm: 5 } },
  { id: 'pl-microcement-kit', domain: 'plaster', category: 'Microcement', label: '2-Part Seamless Microcement Base & Finish Kit (100 sqft)', unit: 'box', coveragePerUnit: 100, unitMaterialUsd: 265.0, laborHrsPerUnit: 3.4, pbr: { colorHex: '#a8a29e', roughness: 0.36, metalness: 0.02, thicknessMm: 3 } },
  { id: 'pl-roman-clay', domain: 'plaster', category: 'Architectural Plaster', label: 'Portola-Style Mineral Roman Clay Wall Finish (gal, 100 sqft)', unit: 'gal', coveragePerUnit: 100, unitMaterialUsd: 76.0, laborHrsPerUnit: 1.6, pbr: { colorHex: '#d8cfc4', roughness: 0.62, metalness: 0, thicknessMm: 2 } },
  { id: 'pl-gypsum-veneer', domain: 'plaster', category: 'Veneer Plaster', label: 'Diamond / Imperial 2-Coat Gypsum Veneer Plaster (50 lb bag, 110 sqft)', unit: 'bag', coveragePerUnit: 110, unitMaterialUsd: 24.0, laborHrsPerUnit: 1.5, pbr: { colorHex: '#f1efe8', roughness: 0.42, metalness: 0, thicknessMm: 3 } },
  { id: 'pl-alkali-mesh', domain: 'plaster', category: 'Plaster Reinforcement', label: 'Alkali-Resistant Fiberglass Reinforcing Mesh (38"x150 ft = 475 sqft)', unit: 'roll', coveragePerUnit: 475, unitMaterialUsd: 54.0, laborHrsPerUnit: 0.7 },
  { id: 'pl-quartz-primer', domain: 'plaster', category: 'Plaster Primer', label: 'Quartz-Grit Bonding Primer for Plaster & Microcement (gal, 250 sqft)', unit: 'gal', coveragePerUnit: 250, unitMaterialUsd: 52.0, laborHrsPerUnit: 0.6 },
  { id: 'pl-sealer-wax', domain: 'plaster', category: 'Plaster Sealer', label: 'Beeswax & Olive Soap Architectural Lime Plaster Sealer (qt, 140 sqft)', unit: 'qt', coveragePerUnit: 140, unitMaterialUsd: 48.0, laborHrsPerUnit: 0.65 },
  { id: 'pl-sealer-poly-2k', domain: 'plaster', category: 'Plaster Sealer', label: '2K Waterproof Matte Polyurethane Microcement Topcoat (qt, 140 sqft)', unit: 'qt', coveragePerUnit: 140, unitMaterialUsd: 68.0, laborHrsPerUnit: 0.75 },

  // ═══════════════════════════════════════════════════════════
  // 13. ARCHITECTURAL CEILINGS
  // ═══════════════════════════════════════════════════════════
  { id: 'cl-act-tile-2x2', domain: 'ceiling', category: 'Acoustic Drop Ceiling', label: '2x2 Tegular Mineral-Fiber Acoustic Ceiling Tiles (64 sqft carton, NRC 0.70)', unit: 'box', coveragePerUnit: 64, unitMaterialUsd: 112.0, laborHrsPerUnit: 0.9, pbr: { colorHex: '#f1f5f9', roughness: 0.88, metalness: 0, thicknessMm: 16 } },
  { id: 'cl-act-tile-2x4', domain: 'ceiling', category: 'Acoustic Drop Ceiling', label: '2x4 Lay-In Mineral-Fiber Acoustic Ceiling Tiles (64 sqft carton, NRC 0.55)', unit: 'box', coveragePerUnit: 64, unitMaterialUsd: 78.0, laborHrsPerUnit: 0.75, pbr: { colorHex: '#f1f5f9', roughness: 0.90, metalness: 0, thicknessMm: 16 } },
  { id: 'cl-grid-main-runner', domain: 'ceiling', category: 'Suspension Grid', label: '15/16" Heavy-Duty T-Bar Main Runner (12 ft, ASTM C635)', unit: 'pc', coveragePerUnit: 12, unitMaterialUsd: 11.5, laborHrsPerUnit: 0.25 },
  { id: 'cl-grid-cross-tee', domain: 'ceiling', category: 'Suspension Grid', label: '15/16" Snap-Lock Cross Tee (4 ft)', unit: 'pc', coveragePerUnit: 4, unitMaterialUsd: 3.6, laborHrsPerUnit: 0.08 },
  { id: 'cl-grid-wall-angle', domain: 'ceiling', category: 'Suspension Grid', label: 'Perimeter Steel Wall Molding Angle (12 ft)', unit: 'pc', coveragePerUnit: 12, unitMaterialUsd: 6.5, laborHrsPerUnit: 0.18 },
  { id: 'cl-hanger-wire', domain: 'ceiling', category: 'Suspension Grid', label: '12-Ga Galvanized Ceiling Hanger Wire (500 ft coil)', unit: 'roll', coveragePerUnit: 500, unitMaterialUsd: 42.0, laborHrsPerUnit: 0.5 },
  { id: 'cl-tg-cedar-plank', domain: 'ceiling', category: 'Wood Plank Ceiling', label: '1x6 Clear Western Red Cedar T&G Ceiling Planks (24 sqft bundle)', unit: 'bundle', coveragePerUnit: 24, unitMaterialUsd: 118.0, laborHrsPerUnit: 1.15, pbr: { colorHex: '#b47442', roughness: 0.62, metalness: 0, thicknessMm: 18 } },
  { id: 'cl-tg-pine-plank', domain: 'ceiling', category: 'Wood Plank Ceiling', label: '1x6 Knotty Pine V-Groove T&G Ceiling Planks (24 sqft bundle)', unit: 'bundle', coveragePerUnit: 24, unitMaterialUsd: 54.0, laborHrsPerUnit: 1.0, pbr: { colorHex: '#d8b482', roughness: 0.66, metalness: 0, thicknessMm: 18 } },
  { id: 'cl-pressed-tin-tile', domain: 'ceiling', category: 'Metal Ceiling', label: '2x2 Embossed Tin-Plated Steel Ceiling Tiles (24 sqft pack)', unit: 'box', coveragePerUnit: 24, unitMaterialUsd: 148.0, laborHrsPerUnit: 1.35, pbr: { colorHex: '#cbd5e1', roughness: 0.26, metalness: 0.85, thicknessMm: 1 } },
  { id: 'cl-dryfall-paint', domain: 'ceiling', category: 'Exposed Deck Coating', label: 'Commercial Flat Dryfall Exposed-Ceiling Spray Coating (5 gal, 1,250 sqft)', unit: 'bucket', coveragePerUnit: 1250, unitMaterialUsd: 155.0, laborHrsPerUnit: 3.5, pbr: { colorHex: '#1e293b', roughness: 0.90, metalness: 0, thicknessMm: 0.3 } },

  // ═══════════════════════════════════════════════════════════
  // 14. EXTERIOR DECKING, PATIO HARDSCAPE & SOFFIT/FASCIA
  // ═══════════════════════════════════════════════════════════
  { id: 'dk-composite-board', domain: 'decking', category: 'Composite Decking', label: 'Capped Composite Grooved Decking Board (1x6x16 = 7.33 sqft)', unit: 'pc', coveragePerUnit: 7.33, unitMaterialUsd: 62.0, laborHrsPerUnit: 0.45, pbr: { colorHex: '#7c5c43', roughness: 0.64, metalness: 0, thicknessMm: 25 } },
  { id: 'dk-pt-pine-board', domain: 'decking', category: 'Wood Decking', label: '5/4x6x12 Pressure-Treated Ground-Contact Decking (5.5 sqft)', unit: 'pc', coveragePerUnit: 5.5, unitMaterialUsd: 17.5, laborHrsPerUnit: 0.32, pbr: { colorHex: '#9c7a4c', roughness: 0.76, metalness: 0, thicknessMm: 26 } },
  { id: 'dk-cedar-board', domain: 'decking', category: 'Wood Decking', label: '5/4x6x12 Western Red Cedar Decking Board (5.5 sqft)', unit: 'pc', coveragePerUnit: 5.5, unitMaterialUsd: 38.0, laborHrsPerUnit: 0.36, pbr: { colorHex: '#a56338', roughness: 0.72, metalness: 0, thicknessMm: 26 } },
  { id: 'dk-ipe-board', domain: 'decking', category: 'Exotic Hardwood Decking', label: '5/4x6x12 Brazilian Ipe Ironwood Decking Board (5.5 sqft)', unit: 'pc', coveragePerUnit: 5.5, unitMaterialUsd: 78.0, laborHrsPerUnit: 0.55, pbr: { colorHex: '#5c3a21', roughness: 0.52, metalness: 0, thicknessMm: 26 } },
  { id: 'dk-hidden-clips', domain: 'decking', category: 'Deck Fasteners', label: 'Stainless Hidden Deck Fastener Clips (90ct box, 50 sqft)', unit: 'box', coveragePerUnit: 50, unitMaterialUsd: 54.0, laborHrsPerUnit: 0.1 },
  { id: 'dk-stainless-screws', domain: 'decking', category: 'Deck Fasteners', label: '316 Stainless Deck Screws 2-1/2" (350ct box, 100 sqft)', unit: 'box', coveragePerUnit: 100, unitMaterialUsd: 48.0, laborHrsPerUnit: 0.0 },
  { id: 'dk-joist-tape', domain: 'decking', category: 'Deck Protection', label: 'Butyl Waterproof Deck Joist Flashing Tape (50 ft roll)', unit: 'roll', coveragePerUnit: 50, unitMaterialUsd: 24.0, laborHrsPerUnit: 0.2 },
  { id: 'dk-porcelain-paver', domain: 'decking', category: 'Exterior Hardscape', label: '2cm Structural Exterior Porcelain Paver (24x24 = 4 sqft)', unit: 'pc', coveragePerUnit: 4, unitMaterialUsd: 29.0, laborHrsPerUnit: 0.35, pbr: { colorHex: '#94a3b8', roughness: 0.62, metalness: 0.02, thicknessMm: 20 } },
  { id: 'dk-concrete-paver', domain: 'decking', category: 'Exterior Hardscape', label: 'Interlocking Architectural Concrete Patio Pavers (sqft)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 5.5, laborHrsPerUnit: 0.14, pbr: { colorHex: '#a8a29e', roughness: 0.82, metalness: 0, thicknessMm: 60 } },
  { id: 'dk-paver-sand', domain: 'decking', category: 'Exterior Hardscape', label: 'Polymeric Joint Stabilizing Sand (50 lb bag, 75 sqft)', unit: 'bag', coveragePerUnit: 75, unitMaterialUsd: 32.0, laborHrsPerUnit: 0.3 },
  { id: 'dk-waterproof-membrane', domain: 'decking', category: 'Deck Waterproofing', label: '60-Mil Walkable PVC Waterproof Deck Membrane (sqft, Duradek-class)', unit: 'sqft', coveragePerUnit: 1, unitMaterialUsd: 8.75, laborHrsPerUnit: 0.18, pbr: { colorHex: '#cbd5e1', roughness: 0.56, metalness: 0, thicknessMm: 1.5 } },
  { id: 'dk-membrane-adhesive', domain: 'decking', category: 'Deck Waterproofing', label: 'Solvent-Free PVC Deck Membrane Contact Adhesive (gal, 100 sqft)', unit: 'gal', coveragePerUnit: 100, unitMaterialUsd: 64.0, laborHrsPerUnit: 0.45 },
  { id: 'sf-vented-vinyl', domain: 'decking', category: 'Soffit & Fascia', label: 'Triple-4 Vented Vinyl Soffit Panel (12"x12 ft = 12 sqft, IRC R806)', unit: 'pc', coveragePerUnit: 12, unitMaterialUsd: 16.5, laborHrsPerUnit: 0.28, pbr: { colorHex: '#f1f5f9', roughness: 0.44, metalness: 0, thicknessMm: 12 } },
  { id: 'sf-vented-aluminum', domain: 'decking', category: 'Soffit & Fascia', label: 'Vented Painted Aluminum Soffit Panel (16"x12 ft = 16 sqft)', unit: 'pc', coveragePerUnit: 16, unitMaterialUsd: 29.0, laborHrsPerUnit: 0.32, pbr: { colorHex: '#e2e8f0', roughness: 0.36, metalness: 0.65, thicknessMm: 12 } },
  { id: 'sf-vented-hardie', domain: 'decking', category: 'Soffit & Fascia', label: 'Vented Fiber-Cement HardieSoffit Panel (16"x12 ft = 16 sqft)', unit: 'pc', coveragePerUnit: 16, unitMaterialUsd: 34.0, laborHrsPerUnit: 0.42, pbr: { colorHex: '#e2e8f0', roughness: 0.66, metalness: 0, thicknessMm: 6.4 } },
  { id: 'sf-vented-cedar', domain: 'decking', category: 'Soffit & Fascia', label: 'Vented Western Red Cedar T&G Soffit + Continuous Vent Strip (16 sqft bundle, IRC R806)', unit: 'bundle', coveragePerUnit: 16, unitMaterialUsd: 96.0, laborHrsPerUnit: 0.85, pbr: { colorHex: '#b47442', roughness: 0.62, metalness: 0, thicknessMm: 18 } },
  { id: 'sf-fascia-wrap', domain: 'decking', category: 'Soffit & Fascia', label: '6" Coated Aluminum / Fiber-Cement Fascia Trim (12 ft)', unit: 'pc', coveragePerUnit: 12, unitMaterialUsd: 22.0, laborHrsPerUnit: 0.30 },
  { id: 'sf-j-channel', domain: 'decking', category: 'Soffit & Fascia', label: 'Soffit F-Channel / J-Channel Receiver (12 ft)', unit: 'pc', coveragePerUnit: 12, unitMaterialUsd: 9.5, laborHrsPerUnit: 0.15 },

  // ═══════════════════════════════════════════════════════════
  // 15. INTERIOR FINISH TRIM & MOLDING
  // ═══════════════════════════════════════════════════════════
  { id: 'tr-baseboard-525', domain: 'trim', category: 'Interior Baseboard', label: 'Primed 5-1/4" Craftsman / Colonial Baseboard (16 ft stick)', unit: 'pc', coveragePerUnit: 16, unitMaterialUsd: 28.0, laborHrsPerUnit: 0.65, pbr: { colorHex: '#f8fafc', roughness: 0.32, metalness: 0, thicknessMm: 16 } },
  { id: 'tr-baseboard-modern', domain: 'trim', category: 'Interior Baseboard', label: 'Primed 1x4 Modern Flat-Stock Square Baseboard (16 ft stick)', unit: 'pc', coveragePerUnit: 16, unitMaterialUsd: 21.0, laborHrsPerUnit: 0.55, pbr: { colorHex: '#f8fafc', roughness: 0.32, metalness: 0, thicknessMm: 19 } },
  { id: 'tr-casing-350', domain: 'trim', category: 'Door & Window Casing', label: 'Primed 3-1/2" Interior Door & Window Casing (14 ft stick)', unit: 'pc', coveragePerUnit: 14, unitMaterialUsd: 24.0, laborHrsPerUnit: 0.60, pbr: { colorHex: '#f8fafc', roughness: 0.32, metalness: 0, thicknessMm: 18 } },
  { id: 'tr-crown-525', domain: 'trim', category: 'Crown Molding', label: 'Primed 5-1/4" Cove / Dentil Crown Molding (16 ft stick)', unit: 'pc', coveragePerUnit: 16, unitMaterialUsd: 39.0, laborHrsPerUnit: 1.05, pbr: { colorHex: '#f8fafc', roughness: 0.32, metalness: 0, thicknessMm: 18 } },
  { id: 'tr-chair-rail', domain: 'trim', category: 'Wainscot Trim', label: 'Primed 3" Chair Rail & Picture-Frame Trim Molding (16 ft stick)', unit: 'pc', coveragePerUnit: 16, unitMaterialUsd: 24.0, laborHrsPerUnit: 0.65 },
  { id: 'tr-finish-nails', domain: 'trim', category: 'Trim Fasteners', label: '16-Ga 2" Angled Finish Nails (1,000ct box)', unit: 'box', coveragePerUnit: 1000, unitMaterialUsd: 16.0, laborHrsPerUnit: 0.0 },
  { id: 'tr-wood-filler', domain: 'trim', category: 'Trim Consumables', label: 'Sandable Wood Filler + Acrylic Miter Caulk Pack', unit: 'ea', coveragePerUnit: 120, unitMaterialUsd: 14.0, laborHrsPerUnit: 0.25 },
]

export const BUILTIN_MATERIAL_CATALOG: Readonly<Record<string, MaterialSku>> = Object.fromEntries(
  BUILTIN_SKU_LIST.map((sku) => [sku.id, sku]),
)

function isValidMaterialSku(sku: unknown): sku is MaterialSku {
  return Boolean(sku) && typeof sku === 'object' && typeof (sku as MaterialSku).unitMaterialUsd === 'number'
}

export function getMaterialSku(
  skuId: string,
  customSkus?: Readonly<Record<string, MaterialSku>>,
): MaterialSku | undefined {
  if (typeof skuId !== 'string' || !skuId) return undefined
  if (customSkus && typeof customSkus === 'object' && Object.hasOwn(customSkus, skuId)) {
    const custom = customSkus[skuId]
    if (isValidMaterialSku(custom)) return custom
  }
  if (Object.hasOwn(BUILTIN_MATERIAL_CATALOG, skuId)) {
    const builtin = BUILTIN_MATERIAL_CATALOG[skuId]
    if (isValidMaterialSku(builtin)) return builtin
  }
  return undefined
}

export function listMaterialSkus(
  domain?: SurfaceDomain,
  customSkus?: Readonly<Record<string, MaterialSku>>,
): MaterialSku[] {
  const byId = new Map<string, MaterialSku>()
  for (const [k, s] of Object.entries(BUILTIN_MATERIAL_CATALOG)) {
    if (Object.hasOwn(BUILTIN_MATERIAL_CATALOG, k) && isValidMaterialSku(s)) {
      byId.set(k, s)
    }
  }
  if (customSkus && typeof customSkus === 'object') {
    for (const [k, s] of Object.entries(customSkus)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue
      if (Object.hasOwn(customSkus, k) && isValidMaterialSku(s)) {
        byId.set(k, s)
      }
    }
  }
  const all = [...byId.values()]
  return domain ? all.filter((s) => s.domain === domain) : all
}
