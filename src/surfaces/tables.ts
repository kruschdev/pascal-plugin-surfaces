/**
 * Canonical types, enums, Rough-In constants, and IECC / IRC / GA-214 / TCNA / NWFA / SSPC
 * reference tables for `@kruschdev/pascal-plugin-surfaces`.
 *
 * Pure framework-free TypeScript: zero `three`, `react`, `@pascal-app/*`, `next`, or `node:*` imports.
 */

import {
  FEET_TO_METERS,
  INCHES_TO_METERS,
  METERS_TO_FEET,
  SQM_TO_SQFT,
  type SceneNodeLike,
  type Vec2,
  type Vec3,
  round2,
  round3,
  round4,
} from '@kruschdev/pascal-mep-kernel/types'

export {
  FEET_TO_METERS,
  INCHES_TO_METERS,
  METERS_TO_FEET,
  SQM_TO_SQFT,
  round2,
  round3,
  round4,
}
export type { SceneNodeLike, Vec2, Vec3 }

export type SurfaceDomain =
  | 'drywall'
  | 'paint'
  | 'insulation'
  | 'sheathing'
  | 'siding'
  | 'stone-veneer'
  | 'stone-slab'
  | 'flooring'
  | 'tiling'
  | 'roofing'
  | 'wall-paneling'
  | 'plaster'
  | 'ceiling'
  | 'decking'
  | 'trim'

export type SurfaceSubstrate =
  | 'wall-interior'
  | 'wall-exterior'
  | 'wall-cavity'
  | 'ceiling'
  | 'attic'
  | 'floor'
  | 'subfloor'
  | 'roof'
  | 'countertop'
  | 'backsplash'
  | 'wet-wall'
  | 'hearth'
  | 'rim-joist'
  | 'crawlspace'
  | 'deck'
  | 'soffit-fascia'
  | 'trim'

export type ClimateZone =
  | '1A'
  | '2A'
  | '2B'
  | '3A'
  | '3B'
  | '3C'
  | '4A'
  | '4B'
  | '4C'
  | '5A'
  | '5B'
  | '6A'
  | '6B'
  | '7'

export type ClimateZoneSpec = {
  readonly zone: ClimateZone
  readonly ieccWallR: number
  readonly ieccContinuousR: number
  readonly ieccAtticR: number
  readonly ieccFloorR: number
  readonly requiresIceShield: boolean
  readonly vaporRetarderWarmSide: boolean
}

export const CLIMATE_ZONE_SPECS: Readonly<Record<ClimateZone, ClimateZoneSpec>> = {
  '1A': { zone: '1A', ieccWallR: 13, ieccContinuousR: 0, ieccAtticR: 30, ieccFloorR: 13, requiresIceShield: false, vaporRetarderWarmSide: false },
  '2A': { zone: '2A', ieccWallR: 13, ieccContinuousR: 0, ieccAtticR: 38, ieccFloorR: 13, requiresIceShield: false, vaporRetarderWarmSide: false },
  '2B': { zone: '2B', ieccWallR: 13, ieccContinuousR: 0, ieccAtticR: 38, ieccFloorR: 13, requiresIceShield: false, vaporRetarderWarmSide: false },
  '3A': { zone: '3A', ieccWallR: 20, ieccContinuousR: 0, ieccAtticR: 38, ieccFloorR: 19, requiresIceShield: false, vaporRetarderWarmSide: false },
  '3B': { zone: '3B', ieccWallR: 20, ieccContinuousR: 0, ieccAtticR: 38, ieccFloorR: 19, requiresIceShield: false, vaporRetarderWarmSide: false },
  '3C': { zone: '3C', ieccWallR: 20, ieccContinuousR: 0, ieccAtticR: 38, ieccFloorR: 19, requiresIceShield: false, vaporRetarderWarmSide: false },
  '4A': { zone: '4A', ieccWallR: 20, ieccContinuousR: 5, ieccAtticR: 49, ieccFloorR: 19, requiresIceShield: false, vaporRetarderWarmSide: false },
  '4B': { zone: '4B', ieccWallR: 20, ieccContinuousR: 5, ieccAtticR: 49, ieccFloorR: 19, requiresIceShield: false, vaporRetarderWarmSide: false },
  '4C': { zone: '4C', ieccWallR: 20, ieccContinuousR: 5, ieccAtticR: 49, ieccFloorR: 30, requiresIceShield: false, vaporRetarderWarmSide: true },
  '5A': { zone: '5A', ieccWallR: 20, ieccContinuousR: 5, ieccAtticR: 49, ieccFloorR: 30, requiresIceShield: true, vaporRetarderWarmSide: true },
  '5B': { zone: '5B', ieccWallR: 20, ieccContinuousR: 5, ieccAtticR: 49, ieccFloorR: 30, requiresIceShield: true, vaporRetarderWarmSide: true },
  '6A': { zone: '6A', ieccWallR: 20, ieccContinuousR: 10, ieccAtticR: 60, ieccFloorR: 30, requiresIceShield: true, vaporRetarderWarmSide: true },
  '6B': { zone: '6B', ieccWallR: 20, ieccContinuousR: 10, ieccAtticR: 60, ieccFloorR: 30, requiresIceShield: true, vaporRetarderWarmSide: true },
  '7': { zone: '7', ieccWallR: 20, ieccContinuousR: 10, ieccAtticR: 60, ieccFloorR: 38, requiresIceShield: true, vaporRetarderWarmSide: true },
}

export type RoomKind =
  | 'living'
  | 'dining'
  | 'kitchen'
  | 'bathroom'
  | 'bedroom'
  | 'hallway'
  | 'office'
  | 'laundry'
  | 'mudroom'
  | 'utility'
  | 'garage'
  | 'closet'
  | 'pantry'
  | 'exterior'
  | 'other'

export const HIGH_MOISTURE_ROOMS: ReadonlySet<RoomKind> = new Set([
  'bathroom',
  'kitchen',
  'laundry',
  'utility',
  'mudroom',
])

export const FIRE_RATED_ROOMS: ReadonlySet<RoomKind> = new Set([
  'garage',
])

export const WET_TILE_ROOMS: ReadonlySet<RoomKind> = new Set([
  'bathroom',
  'laundry',
  'mudroom',
])

// ─── 1. Drywall & GA-214 Finish Levels ────────────────────────

export type DrywallBoardKind =
  | 'standard-1/2'
  | 'mold-resistant-1/2'
  | 'fire-rated-type-x-5/8'
  | 'ceiling-sag-resistant-5/8'
  | 'soundproof-5/8'
  | 'abuse-resistant-1/2'

export type DrywallSheetSize = '4x8' | '4x10' | '4x12'
export type DrywallFinishLevel = 0 | 1 | 2 | 3 | 4 | 5
export type DrywallTexture =
  | 'smooth'
  | 'orange-peel'
  | 'knockdown'
  | 'skip-trowel'
  | 'popcorn'
  | 'level-5-skim'

export const DRYWALL_SHEET_SQFT: Readonly<Record<DrywallSheetSize, number>> = {
  '4x8': 32,
  '4x10': 40,
  '4x12': 48,
}

export const DRYWALL_SHEET_LENGTH_FT: Readonly<Record<DrywallSheetSize, number>> = {
  '4x8': 8,
  '4x10': 10,
  '4x12': 12,
}

export const DRYWALL_SCREWS_PER_SHEET: Readonly<Record<'16oc' | '24oc', number>> = {
  '16oc': 32,
  '24oc': 24,
}

/**
 * GA-214 Drywall Finish Level multipliers for joint compound & finish labor.
 * Baseline 1.0 = Level 4 (3 coats: tape + fill + finish, USG Sheetrock standard 0.16 lbs/sqft ≈ 385 sqft per 61.7 lb bucket).
 */
export const GA214_FINISH_SPECS: Readonly<
  Record<
    DrywallFinishLevel,
    {
      readonly label: string
      readonly compoundMultiplier: number
      readonly tapeMultiplier: number
      readonly finishLaborMultiplier: number
      readonly recommendedMaxSheen: PaintFinish
    }
  >
> = {
  0: { label: 'Level 0 (No Tape/Mud — Temp)', compoundMultiplier: 0, tapeMultiplier: 0, finishLaborMultiplier: 0, recommendedMaxSheen: 'flat' },
  1: { label: 'Level 1 (Fire-Tape / Plenum)', compoundMultiplier: 0.35, tapeMultiplier: 1.0, finishLaborMultiplier: 0.35, recommendedMaxSheen: 'flat' },
  2: { label: 'Level 2 (Skim for Tile / Garage)', compoundMultiplier: 0.55, tapeMultiplier: 1.0, finishLaborMultiplier: 0.55, recommendedMaxSheen: 'flat' },
  3: { label: 'Level 3 (Heavy Texture Base)', compoundMultiplier: 0.80, tapeMultiplier: 1.0, finishLaborMultiplier: 0.80, recommendedMaxSheen: 'eggshell' },
  4: { label: 'Level 4 (Standard Flat/Eggshell/Satin)', compoundMultiplier: 1.0, tapeMultiplier: 1.0, finishLaborMultiplier: 1.0, recommendedMaxSheen: 'satin' },
  5: { label: 'Level 5 (Full Skim Coat / Critical Light / Gloss)', compoundMultiplier: 1.38, tapeMultiplier: 1.0, finishLaborMultiplier: 1.45, recommendedMaxSheen: 'high-gloss' },
}

// ─── 2. Paint Types & Finishes (BrushWise) ────────────────────

export type PaintType =
  | 'interior-latex'
  | 'exterior-acrylic'
  | 'enamel-alkyd-urethane'
  | 'primer-pva'
  | 'primer-stain-blocking'
  | 'primer-masonry-bonding'
  | 'epoxy-2part'
  | 'wood-stain-poly'
  | 'elastomeric-stucco'
  | 'limewash-mineral'

export type PaintFinish = 'flat' | 'matte' | 'eggshell' | 'satin' | 'semi-gloss' | 'high-gloss'
export type PaintQualityTier = 'builder' | 'mid-tier' | 'premium-pro'

export const PAINT_COVERAGE_SQFT_PER_GAL: Readonly<Record<PaintFinish, number>> = {
  flat: 400,
  matte: 385,
  eggshell: 375,
  satin: 375,
  'semi-gloss': 350,
  'high-gloss': 350,
}

export const PAINT_FINISH_ROUGHNESS: Readonly<Record<PaintFinish, number>> = {
  flat: 0.90,
  matte: 0.84,
  eggshell: 0.75,
  satin: 0.55,
  'semi-gloss': 0.35,
  'high-gloss': 0.15,
}

export const PAINT_TIER_PRICE_MULTIPLIER: Readonly<Record<PaintQualityTier, number>> = {
  builder: 0.72,
  'mid-tier': 1.0,
  'premium-pro': 1.48,
}

// ─── 3. Insulation & Air Sealing (ClimaCore) ──────────────────

export type InsulationKind =
  | 'fiberglass-batt-r13'
  | 'fiberglass-batt-r19'
  | 'fiberglass-batt-r21'
  | 'fiberglass-batt-r30'
  | 'rockwool-thermal-r15'
  | 'rockwool-thermal-r23'
  | 'rockwool-acoustic'
  | 'blown-cellulose-r38'
  | 'blown-cellulose-r49'
  | 'blown-cellulose-r60'
  | 'blown-fiberglass-r49'
  | 'spray-foam-closed-cell'
  | 'spray-foam-open-cell'
  | 'rigid-foam-xps-r10'
  | 'rigid-foam-polyiso-r13'

export type VaporBarrierKind = 'none' | 'kraft-faced' | 'poly-6mil' | 'smart-membrane'

export const INSULATION_R_VALUE: Readonly<Record<InsulationKind, number>> = {
  'fiberglass-batt-r13': 13,
  'fiberglass-batt-r19': 19,
  'fiberglass-batt-r21': 21,
  'fiberglass-batt-r30': 30,
  'rockwool-thermal-r15': 15,
  'rockwool-thermal-r23': 23,
  'rockwool-acoustic': 15,
  'blown-cellulose-r38': 38,
  'blown-cellulose-r49': 49,
  'blown-cellulose-r60': 60,
  'blown-fiberglass-r49': 49,
  'spray-foam-closed-cell': 21,
  'spray-foam-open-cell': 13,
  'rigid-foam-xps-r10': 10,
  'rigid-foam-polyiso-r13': 13,
}

// ─── 4. Sheathing & WRB (FrameUp) ─────────────────────────────

export type SheathingKind =
  | 'osb-7/16'
  | 'osb-1/2'
  | 'osb-5/8'
  | 'osb-23/32-tg'
  | 'cdx-plywood-1/2'
  | 'cdx-plywood-5/8'
  | 'cdx-plywood-3/4-tg'
  | 'zip-system-7/16'
  | 'zip-system-r-sheathing'
  | 'densglass-exterior'

export type WrbKind = 'none' | 'tyvek-housewrap' | 'grade-d-2layer' | 'zip-integrated-tape'

// ─── 5. Exterior Siding & Cladding (FrameUp / Rough-In) ───────

export type SidingKind =
  | 'fiber-cement-lap'
  | 'vinyl-lap'
  | 'cedar-wood-lap'
  | 'board-and-batten'
  | 'engineered-wood-smartside'
  | 'stucco-3coat'
  | 'metal-standing-seam-wall'
  | 'brick-veneer'
  | 'architectural-concrete'

// ─── 6. Stone Veneer & Masonry (StoneSet) ─────────────────────

export type StoneVeneerKind =
  | 'manufactured-stone-veneer'
  | 'natural-thin-stone-veneer'
  | 'full-bed-natural-stone'
  | 'thin-brick-veneer'
  | 'clay-brick-veneer'
  | 'cmu-split-face'

// ─── 7. Granite, Marble & Stone Slabs ─────────────────────────

export type StoneSlabKind =
  | 'granite-polished'
  | 'granite-honed'
  | 'granite-leathered'
  | 'marble-carrara-polished'
  | 'marble-calacatta-honed'
  | 'marble-emperador'
  | 'quartz-engineered'
  | 'quartzite-natural'
  | 'soapstone'
  | 'butcher-block'
  | 'concrete-architectural'
  | 'porcelain-slab-sintered'

export type CounterEdgeProfile = 'eased' | 'bullnose' | 'bevel' | 'ogee' | 'mitered-waterfall'
export type CounterApplication = 'kitchen-counter' | 'island' | 'vanity' | 'full-backsplash' | 'hearth' | 'bar-top'

export const STONE_SLAB_SQFT_PER_RAW_SLAB = 55

// ─── 8. Flooring (FloorWise) ──────────────────────────────────

export type FlooringKind =
  | 'solid-hardwood'
  | 'engineered-hardwood'
  | 'lvp-click-lock'
  | 'laminate'
  | 'carpet'
  | 'natural-stone-floor'
  | 'polished-concrete'
  | 'epoxy-garage-floor'
  | 'cork'
  | 'bamboo'

export type FlooringInstallMethod = 'nail-down' | 'glue-down' | 'float' | 'click-lock' | 'stretch' | 'thinset' | 'coat'
export type FlooringPattern = 'straight' | 'diagonal' | 'chevron' | 'herringbone'

export const FLOORING_PATTERN_WASTE_MULT: Readonly<Record<FlooringPattern, number>> = {
  straight: 1.0,
  diagonal: 1.5,
  chevron: 1.8,
  herringbone: 2.0,
}

// ─── 9. Tiling (TileSet) ──────────────────────────────────────

export type TileMaterialKind =
  | 'porcelain'
  | 'ceramic'
  | 'marble-tile'
  | 'granite-tile'
  | 'travertine'
  | 'slate'
  | 'glass-mosaic'
  | 'zellige'
  | 'terrazzo'

export type TileSizeKind =
  | '12x12'
  | '12x24'
  | '18x18'
  | '24x24'
  | '6x24-plank'
  | '8x48-plank'
  | 'subway-3x6'
  | 'subway-4x12'
  | 'hex-1'
  | 'hex-2'
  | 'penny'
  | 'mosaic-1x1'
  | 'mosaic-2x2'

export type TileAreaKind =
  | 'floor'
  | 'shower-surround'
  | 'tub-surround'
  | 'shower-floor'
  | 'backsplash'
  | 'niche'
  | 'accent-wall'
  | 'hearth'
  | 'pool-waterline'

export type GroutKind = 'sanded' | 'unsanded' | 'epoxy'
export type TilePattern = 'straight-stack' | 'brick-offset' | 'diagonal' | 'herringbone' | 'chevron' | 'versailles'

export const THINSET_SQFT_PER_50LB_BAG: Readonly<Record<TileSizeKind, number>> = {
  '12x12': 50,
  '12x24': 50,
  '18x18': 50,
  '24x24': 45,
  '6x24-plank': 50,
  '8x48-plank': 45,
  'subway-3x6': 60,
  'subway-4x12': 55,
  'hex-1': 40,
  'hex-2': 45,
  penny: 35,
  'mosaic-1x1': 35,
  'mosaic-2x2': 40,
}

export const GROUT_SQFT_PER_25LB_BAG: Readonly<Record<GroutKind, number>> = {
  sanded: 100,
  unsanded: 125,
  epoxy: 80,
}

export const WET_TILE_AREAS: ReadonlySet<TileAreaKind> = new Set([
  'shower-surround',
  'tub-surround',
  'shower-floor',
  'niche',
  'pool-waterline',
])

// ─── 10. Roofing (RidgeLine) ──────────────────────────────────

export type RoofingKind =
  | 'asphalt-3tab'
  | 'asphalt-architectural'
  | 'asphalt-designer'
  | 'standing-seam-metal'
  | 'corrugated-metal'
  | 'clay-tile'
  | 'concrete-tile'
  | 'natural-slate'
  | 'tpo-flat-membrane'
  | 'epdm-flat-membrane'
  | 'cedar-shake'

export type RoofUnderlaymentKind = 'synthetic' | 'felt-15' | 'felt-30' | 'high-temp-ice-water'
export type RoofNailPattern = 'standard-4' | 'high-wind-6'

// ─── 11. Wall Paneling & Wallcoverings ───────────────────────

export type WallPanelingKind =
  | 'shiplap-mdf'
  | 'shiplap-pine'
  | 'beadboard-wainscoting'
  | 'acoustic-wood-slat'
  | 'frp-wet-wall'
  | 'wallpaper-vinyl'
  | 'wallpaper-grasscloth'

// ─── 12. Specialty Plasters & Microcement ────────────────────

export type PlasterKind =
  | 'venetian-lime-plaster'
  | 'tadelakt-waterproof'
  | 'microcement-seamless'
  | 'roman-clay'
  | 'gypsum-veneer-plaster'

// ─── 13. Architectural Ceilings ──────────────────────────────

export type CeilingSystemKind =
  | 'drywall-flat'
  | 'act-drop-2x2'
  | 'act-drop-2x4'
  | 'tg-cedar-plank'
  | 'tg-pine-plank'
  | 'pressed-tin-tile'
  | 'exposed-painted-deck'

// ─── 14. Exterior Decking, Patio Hardscape & Soffit/Fascia ───

export type DeckingKind =
  | 'composite-trex'
  | 'pressure-treated-pine'
  | 'western-red-cedar-deck'
  | 'ipe-hardwood-deck'
  | 'porcelain-exterior-paver'
  | 'concrete-paver-patio'
  | 'waterproof-deck-membrane'

export type SoffitFasciaKind =
  | 'vinyl-vented-soffit'
  | 'aluminum-vented-soffit'
  | 'fiber-cement-vented-soffit'
  | 'cedar-tg-soffit'

// ─── 15. Interior Finish Trim & Molding ──────────────────────

export type TrimPackageKind =
  | 'builder-colonial'
  | 'craftsman-square'
  | 'modern-minimal'
  | 'luxury-crown-wainscot'

export const ROOF_PITCH_MULTIPLIERS: Readonly<Record<string, number>> = {
  flat: 1.003,
  '0/12': 1.0,
  '1/12': 1.003,
  '2/12': 1.014,
  '3/12': 1.031,
  '4/12': 1.054,
  '5/12': 1.083,
  '6/12': 1.118,
  '7/12': 1.158,
  '8/12': 1.202,
  '9/12': 1.25,
  '10/12': 1.302,
  '11/12': 1.357,
  '12/12': 1.414,
}

export function pitchMultiplierFromDeg(pitchDeg: number): number {
  const safe = Number.isFinite(pitchDeg) ? pitchDeg : 0
  const clamped = Math.max(0, Math.min(65, safe))
  const rad = (clamped * Math.PI) / 180
  const cos = Math.cos(rad)
  return cos > 0.1 ? round3(1 / cos) : 2.0
}

export function riseOver12FromDeg(pitchDeg: number): number {
  const safe = Number.isFinite(pitchDeg) ? pitchDeg : 0
  const clamped = Math.max(0, Math.min(65, safe))
  return round2(Math.tan((clamped * Math.PI) / 180) * 12)
}

export function classifyRoomKind(name: string, rawCategory = ''): RoomKind {
  const text = `${name} ${rawCategory}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
  if (/\b(pool|piscine|patio|deck|porch|terrace|terrasse|balcony|yard|garden|jardin|lanai|veranda|courtyard|exterior|outdoor)\b/.test(text)) {
    return 'exterior'
  }
  if (/\b(bath(?:room)?|bain|salle\s*de\s*bain|bano|powder(?:\s*room)?|wc|toilet|restroom|shower|ensuite|lavatory)\b/.test(text)) {
    return 'bathroom'
  }
  if (/\b(kitchen|kicthen|cuisine|cocina|kitchenette)\b/.test(text)) return 'kitchen'
  if (/\b(garage|carport|workshop)\b/.test(text)) return 'garage'
  if (/\b(laundry(?:\s*room)?|buanderie|lavanderia)\b/.test(text)) return 'laundry'
  if (/\b(mud\s*room|mudroom)\b/.test(text)) return 'mudroom'
  if (/\b(utility(?:\s*room)?|mech(?:anical)?|boiler|furnace|hvac|water\s*heater)\b/.test(text)) return 'utility'
  if (/\b(bed(?:room)?|chambre|dormitorio|master\s*suite|primary\s*suite|nursery|guest\s*room)\b/.test(text)) return 'bedroom'
  if (/\b(closet|dressing|wardrobe|wic)\b/.test(text)) return 'closet'
  if (/\b(pantry|cellier)\b/.test(text)) return 'pantry'
  if (/\b(office|study|den|bureau|library)\b/.test(text)) return 'office'
  if (/\b(dining(?:\s*room)?|salle\s*a\s*manger|comedor)\b/.test(text)) return 'dining'
  if (/\b(living(?:\s*room)?|sejour|salon|great\s*room|family(?:\s*room)?|lounge)\b/.test(text)) return 'living'
  if (/\b(hall(?:way)?|foyer|entry(?:way)?|corridor|couloir|vestibule)\b/.test(text)) return 'hallway'
  return 'other'
}

export function defaultDrywallBoardForRoom(roomKind: RoomKind, isCeiling = false, studSpacingIn: 16 | 24 = 16): DrywallBoardKind {
  if (FIRE_RATED_ROOMS.has(roomKind)) return 'fire-rated-type-x-5/8'
  if (HIGH_MOISTURE_ROOMS.has(roomKind)) return 'mold-resistant-1/2'
  if (isCeiling && studSpacingIn === 24) return 'ceiling-sag-resistant-5/8'
  return 'standard-1/2'
}

export function defaultPaintFinishForRoom(roomKind: RoomKind, isCeiling = false): PaintFinish {
  if (isCeiling) return 'flat'
  if (HIGH_MOISTURE_ROOMS.has(roomKind)) return 'satin'
  if (roomKind === 'garage') return 'flat'
  return 'eggshell'
}

export function defaultFlooringForRoom(roomKind: RoomKind): { kind: FlooringKind; method: FlooringInstallMethod } {
  switch (roomKind) {
    case 'kitchen':
    case 'laundry':
    case 'mudroom':
    case 'utility':
      return { kind: 'lvp-click-lock', method: 'click-lock' }
    case 'garage':
      return { kind: 'epoxy-garage-floor', method: 'coat' }
    case 'bedroom':
    case 'closet':
      return { kind: 'carpet', method: 'stretch' }
    case 'living':
    case 'dining':
    case 'hallway':
    case 'office':
      return { kind: 'solid-hardwood', method: 'nail-down' }
    default:
      return { kind: 'lvp-click-lock', method: 'click-lock' }
  }
}

export const DOMAIN_LABELS: Readonly<Record<SurfaceDomain, string>> = {
  drywall: 'Drywall & Finishes',
  paint: 'Paint & Coatings',
  insulation: 'Insulation & Air Sealing',
  sheathing: 'Sheathing & WRB',
  siding: 'Exterior Siding',
  'stone-veneer': 'Stone Veneer & Masonry',
  'stone-slab': 'Granite, Marble & Stone Slabs',
  flooring: 'Flooring',
  tiling: 'Tiling & Waterproofing',
  roofing: 'Roofing',
  'wall-paneling': 'Wall Paneling & Wallcoverings',
  plaster: 'Specialty Plasters & Microcement',
  ceiling: 'Architectural Ceilings',
  decking: 'Decking, Patio & Soffit/Fascia',
  trim: 'Interior Trim & Molding',
}

export const DOMAIN_COLORS: Readonly<Record<SurfaceDomain, string>> = {
  drywall: '#e2e8f0',
  paint: '#38bdf8',
  insulation: '#f472b6',
  sheathing: '#d97706',
  siding: '#60a5fa',
  'stone-veneer': '#a8a29e',
  'stone-slab': '#c084fc',
  flooring: '#b45309',
  tiling: '#14b8a6',
  roofing: '#64748b',
  'wall-paneling': '#ca8a04',
  plaster: '#d6d3d1',
  ceiling: '#94a3b8',
  decking: '#92400e',
  trim: '#475569',
}

export const SITE_GRADE_SURFACE_KINDS = [
  'native-hillside',
  'turf-lawn',
  'decomposed-granite',
  'gravel-drainage',
  'concrete-swale',
  'topcast-driveway',
  'mulch-planter',
  'exposed-earth-cut',
] as const

export type SiteGradeSurfaceKind = (typeof SITE_GRADE_SURFACE_KINDS)[number]

export type GradeSlopeProfilePoint = {
  readonly axisCoord: number
  readonly elevationY: number
}

export type GradeElevationPoint = {
  readonly x: number
  readonly z: number
  readonly elevationY: number
}

export type SiteGradeFlatPad = {
  readonly minX: number
  readonly maxX: number
  readonly minZ: number
  readonly maxZ: number
  readonly elevationY: number
  readonly blendM?: number
}

export type SiteGradeDtmGrid = {
  readonly source?: string
  readonly minX: number
  readonly minZ: number
  readonly stepXM?: number
  readonly stepZM?: number
  readonly stepM: number
  readonly nx: number
  readonly nz: number
  readonly datumElevM?: number
  readonly minRelM?: number
  readonly maxRelM?: number
  readonly elevationsRelM: readonly number[]
}

export type WallGradeProfilePoint = {
  readonly u: number
  readonly bottomYM: number
}

export const SITE_GRADE_UNIT_COST_USD_PER_SQFT: Readonly<Record<SiteGradeSurfaceKind, number>> = {
  'native-hillside': 3.5,
  'turf-lawn': 2.75,
  'decomposed-granite': 4.5,
  'gravel-drainage': 4.25,
  'concrete-swale': 14.5,
  'topcast-driveway': 16.0,
  'mulch-planter': 2.25,
  'exposed-earth-cut': 1.75,
}

export const SITE_GRADE_IS_IMPERVIOUS: Readonly<Record<SiteGradeSurfaceKind, boolean>> = {
  'native-hillside': false,
  'turf-lawn': false,
  'decomposed-granite': false,
  'gravel-drainage': false,
  'concrete-swale': true,
  'topcast-driveway': true,
  'mulch-planter': false,
  'exposed-earth-cut': false,
}

/**
 * RFC-4180 CSV string cell escaper with Excel/Sheets formula-injection protection.
 * Neutralizes leading `\t`, `\r`, `\n`, and leading whitespace before `=`, `+`, `-`, `@`, `|` characters.
 */
export function csvCell(value: string): string {
  const str = String(value ?? '')
  const safe = /^[\t\r\n]|^\s*[=+\-@|]/.test(str) ? `'${str}` : str
  return `"${safe.replace(/"/g, '""')}"`
}
