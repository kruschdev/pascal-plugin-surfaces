/**
 * Blueprint & Finish-Schedule Resolver (`src/surfaces/blueprint-resolver.ts`).
 *
 * Bridges `@kruschdev/pascal-plugin-blueprints` (`zone.metadata.finishSpec`, `site.metadata.surfacePlan`,
 * `wall.metadata.surfacePlan`, `roof.metadata.surfacePlan`, and material hex colors on base Pascal nodes)
 * directly into `@kruschdev/pascal-plugin-surfaces` so whole-building surface autopopulation, finish
 * schedules, and BOMs faithfully match the architectural blueprints and interior design deck rather than
 * falling back to generic room guesses.
 *
 * Pure framework-free TypeScript: zero `three`, `react`, `@pascal-app/*`, `next`, or `node:*`.
 */

import { belongsToLevel } from '@kruschdev/pascal-mep-kernel/anatomy'
import type { SurfaceRoofPlaneAnalysis, SurfaceRoomAnalysis, SurfaceWallAnalysis } from './geometry'
import { pointInOrOnSimplePolygon2D } from './site-grade'
import {
  CLIMATE_ZONE_SPECS,
  type CeilingSystemKind,
  type ClimateZone,
  type CounterApplication,
  type CounterEdgeProfile,
  type DeckingKind,
  type DrywallFinishLevel,
  FEET_TO_METERS,
  type FlooringInstallMethod,
  type FlooringKind,
  type FlooringPattern,
  type GroutKind,
  type PaintFinish,
  type PaintQualityTier,
  type PlasterKind,
  type RoomKind,
  type RoofingKind,
  type SceneNodeLike,
  type SidingKind,
  type SoffitFasciaKind,
  type StoneSlabKind,
  type StoneVeneerKind,
  type TileAreaKind,
  type TileMaterialKind,
  type TilePattern,
  type TileSizeKind,
  type WallPanelingKind,
  round2,
} from './tables'

/**
 * Matches `@kruschdev/pascal-plugin-blueprints` `BlueprintRoomFinishSpec` as well as
 * interior design deck room finish metadata objects attached to `zone.metadata.finishSpec`.
 */
export type BlueprintRoomFinishSpecLike = {
  readonly wallPaint?: string
  readonly wallFinish?: string
  readonly floorMaterial?: string
  readonly floorFinish?: string
  readonly countertopOrAccent?: string
  readonly ceilingFinish?: string
  readonly plumbingFinish?: string
  readonly deckRef?: string
  readonly deckPages?: string
}

export type BlueprintCounterSpec = {
  readonly name?: string
  readonly application?: CounterApplication
  readonly slabKind?: StoneSlabKind
  readonly edgeProfile?: CounterEdgeProfile
  readonly lengthM?: number
  readonly depthM?: number
  readonly position?: readonly [number, number, number]
  readonly rotation?: number
  readonly cutoutCount?: number
  readonly overhangIn?: number
  readonly includeBacksplash?: boolean
  readonly colorHex?: string
}

export type BlueprintRoomSurfacePlan = {
  readonly wallColorHex?: string
  readonly wallPaintFinish?: PaintFinish
  readonly wallPaintLabel?: string
  readonly wallJobDomain?: 'drywall' | 'tiling' | 'wall-paneling' | 'plaster'
  readonly wallTileMaterial?: TileMaterialKind
  readonly wallTileSize?: TileSizeKind
  readonly wallTileAreaKind?: TileAreaKind
  readonly wallPanelingKind?: WallPanelingKind
  readonly wallPlasterKind?: PlasterKind
  readonly floorJobDomain?: 'flooring' | 'tiling' | 'decking'
  readonly flooringKind?: FlooringKind
  readonly floorInstallMethod?: FlooringInstallMethod
  readonly floorPattern?: FlooringPattern
  readonly floorTileMaterial?: TileMaterialKind
  readonly floorTileSize?: TileSizeKind
  readonly floorTilePattern?: TilePattern
  readonly floorColorHex?: string
  readonly floorLabel?: string
  readonly deckingKind?: DeckingKind
  readonly hasShower?: boolean
  readonly hasTub?: boolean
  readonly wetSurroundAreaKind?: 'shower-surround' | 'tub-surround' | 'none'
  readonly wetSurroundTileMaterial?: TileMaterialKind
  readonly wetSurroundTileSize?: TileSizeKind
  readonly wetSurroundAreaSqft?: number
  readonly ceilingSystem?: CeilingSystemKind
  readonly includeCeilingDrywall?: boolean
  readonly countertops?: readonly BlueprintCounterSpec[]
  readonly skipCountertop?: boolean
  readonly sourceRef?: string
}

export type BlueprintWallSurfacePlan = {
  readonly exteriorSiding?: SidingKind
  /** Explicit wall-level exterior color override from `wall.metadata.surfacePlan` */
  readonly exteriorColorHex?: string
  /** Fallback exterior color read from `wall.exteriorMaterial.properties.color` */
  readonly materialExteriorColorHex?: string
  readonly stoneVeneerKind?: StoneVeneerKind | 'none'
  /** Explicit wall-level interior color override from `wall.metadata.surfacePlan` */
  readonly interiorColorHex?: string
  /** Fallback interior color read from `wall.interiorMaterial.properties.color` */
  readonly materialInteriorColorHex?: string
  readonly interiorJobDomain?: 'drywall' | 'tiling' | 'wall-paneling' | 'plaster'
  readonly tileMaterial?: TileMaterialKind
  readonly tileSize?: TileSizeKind
  readonly tileAreaKind?: TileAreaKind
  readonly panelingKind?: WallPanelingKind
  readonly plasterKind?: PlasterKind
  readonly sourceRef?: string
}

export type BlueprintRoofSurfacePlan = {
  readonly roofingKind?: RoofingKind
  readonly soffitFasciaKind?: SoffitFasciaKind
  readonly includeSoffitFascia?: boolean
  readonly colorHex?: string
  readonly sourceRef?: string
}

export type BlueprintEnvelopeSurfacePlan = {
  readonly climateZone?: ClimateZone
  readonly drywallFinishLevel?: DrywallFinishLevel
  readonly paintTier?: PaintQualityTier
  readonly exteriorSiding?: SidingKind
  readonly exteriorColorHex?: string
  readonly includeStoneVeneerAccent?: boolean
  readonly stoneVeneerKind?: StoneVeneerKind
  readonly interiorWallColorHex?: string
  readonly interiorWallLabel?: string
  readonly roofMaterial?: RoofingKind
  readonly flatRoofMaterial?: RoofingKind
  readonly counterMaterial?: StoneSlabKind
  readonly defaultFlooringKind?: FlooringKind
  readonly defaultFloorInstallMethod?: FlooringInstallMethod
  readonly defaultFloorColorHex?: string
  readonly sourceRef?: string
}

export type RoomPlumbingFixtureEvidence = {
  readonly hasShower: boolean
  readonly hasTub: boolean
  readonly hasLavatory: boolean
  readonly hasWaterCloset: boolean
  readonly hasKitchenSink: boolean
  readonly hasLaundryFixture: boolean
  readonly totalFixtures: number
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val && typeof val === 'object' && !Array.isArray(val) ? (val as Record<string, unknown>) : null
}

function extractMaterialColorHex(node: SceneNodeLike | undefined, prop: 'exteriorMaterial' | 'interiorMaterial' | 'topMaterial' | 'material'): string | undefined {
  const rec = asRecord(node?.[prop])
  const props = asRecord(rec?.properties)
  const hex = typeof props?.color === 'string' ? props.color.trim() : typeof rec?.color === 'string' ? rec.color.trim() : ''
  return /^#[0-9a-fA-F]{3,8}$/.test(hex) ? hex : undefined
}

function extractInlineHex(text: string | undefined): string | undefined {
  if (!text) return undefined
  const m = text.match(/#[0-9a-fA-F]{6}\b/)
  return m ? m[0] : undefined
}

/**
 * Returns `true` when the room name identifies a half-bath / powder room (WC + lavatory, no shower or tub).
 */
export function isPowderOrHalfBathName(roomName: string): boolean {
  return /\b(powder(?:\s*room)?|half[\s-]*bath|guest\s*wc|water\s*closet|\bwc\b|1\/2\s*bath)\b/i.test(roomName)
}

/**
 * Default installation method paired with a canonical `FlooringKind`.
 */
export function defaultInstallMethodForFlooring(kind: FlooringKind): FlooringInstallMethod {
  switch (kind) {
    case 'solid-hardwood':
    case 'bamboo':
      return 'nail-down'
    case 'engineered-hardwood':
      return 'glue-down'
    case 'lvp-click-lock':
    case 'laminate':
    case 'cork':
      return 'click-lock'
    case 'carpet':
      return 'stretch'
    case 'natural-stone-floor':
      return 'thinset'
    case 'polished-concrete':
    case 'epoxy-garage-floor':
      return 'coat'
  }
}

/**
 * Default non-scratch grout kind for a canonical `TileMaterialKind`.
 */
export function defaultGroutForTileMaterial(mat: TileMaterialKind, isWallOrWet: boolean): GroutKind {
  if (mat === 'glass-mosaic') return 'epoxy'
  if (mat === 'marble-tile' || mat === 'granite-tile' || mat === 'travertine' || mat === 'zellige' || isWallOrWet) {
    return 'unsanded'
  }
  return 'sanded'
}

/**
 * Parse a feet-and-inches dimension pair like `4'-0" x 10'-9"` into `{ widthM, lengthM }` (meters).
 */
function parseImperialFootDimPair(text: string): { shortM: number; longM: number } | null {
  const m = text.match(
    /(\d+(?:\.\d+)?)\s*'\s*(?:-?\s*(\d+(?:\.\d+)?)\s*"?)?\s*[x×]\s*(\d+(?:\.\d+)?)\s*'\s*(?:-?\s*(\d+(?:\.\d+)?)\s*"?)?/i,
  )
  if (!m) return null
  const aFt = Number(m[1]) + (m[2] ? Number(m[2]) / 12 : 0)
  const bFt = Number(m[3]) + (m[4] ? Number(m[4]) / 12 : 0)
  if (!Number.isFinite(aFt) || !Number.isFinite(bFt) || aFt <= 0 || bFt <= 0) return null
  const aM = round2(aFt * FEET_TO_METERS)
  const bM = round2(bFt * FEET_TO_METERS)
  return { shortM: Math.min(aM, bM), longM: Math.max(aM, bM) }
}

/**
 * Parse natural-language stone / countertop material descriptions into canonical `StoneSlabKind`.
 */
export function parseStoneSlabKindFromText(text: string): StoneSlabKind | undefined {
  const t = text.toLowerCase()
  if (/\b(sintered|dekton|neolith|porcelain\s*slab)\b/.test(t)) return 'porcelain-slab-sintered'
  if (/\b(quartzite|taj\s*mahal|dolce\s*vita)\b/.test(t)) return 'quartzite-natural'
  if (/\b(engineered\s*quartz|caesarstone|silestone|cambria|quartz)\b/.test(t)) return 'quartz-engineered'
  if (/\bcalacatta\b/.test(t)) return 'marble-calacatta-honed'
  if (/\bcarrara\b/.test(t)) return 'marble-carrara-polished'
  if (/\bemperador\b/.test(t)) return 'marble-emperador'
  if (/\bmarble\b/.test(t)) return /\bhoned\b/.test(t) ? 'marble-calacatta-honed' : 'marble-carrara-polished'
  if (/\bsoapstone\b/.test(t)) return 'soapstone'
  if (/\bbutcher[\s-]*block\b/.test(t)) return 'butcher-block'
  if (/\bconcrete\b/.test(t) && /\b(counter|vanity|slab|island|hearth|top)\b/.test(t)) return 'concrete-architectural'
  if (/\bgranite\b/.test(t)) {
    if (/\bleathered\b/.test(t)) return 'granite-leathered'
    if (/\bhoned\b/.test(t)) return 'granite-honed'
    return 'granite-polished'
  }
  return undefined
}

/**
 * Parse natural-language siding / exterior cladding text into canonical `SidingKind`.
 */
export function parseSidingKindFromText(text: string): SidingKind | undefined {
  const t = text.toLowerCase()
  if (/\b(architectural\s*concrete|poured\s*concrete|board[\s-]*formed\s*concrete|exposed\s*concrete|cast[\s-]*in[\s-]*place)\b/.test(t)) return 'architectural-concrete'
  if (/\b(stucco|cement\s*plaster|omega\s*7\/8|three[\s-]*coat|3[\s-]*coat)\b/.test(t)) return 'stucco-3coat'
  if (/\b(board[\s-]*and[\s-]*batten|vertical\s*siding)\b/.test(t)) return 'board-and-batten'
  if (/\b(hardie|fiber[\s-]*cement)\b/.test(t)) return 'fiber-cement-lap'
  if (/\b(cedar|redwood|wood\s*lap|wood\s*siding|clapboard)\b/.test(t)) return 'cedar-wood-lap'
  if (/\b(smartside|lp\s*smart|engineered\s*wood)\b/.test(t)) return 'engineered-wood-smartside'
  if (/\b(standing[\s-]*seam|metal\s*cladding|metal\s*wall)\b/.test(t)) return 'metal-standing-seam-wall'
  if (/\bbrick\b/.test(t)) return 'brick-veneer'
  if (/\bvinyl\b/.test(t)) return 'vinyl-lap'
  return undefined
}

/**
 * Parse natural-language roofing text into canonical `RoofingKind`.
 */
export function parseRoofingKindFromText(text: string): RoofingKind | undefined {
  const t = text.toLowerCase()
  if (/\bepdm\b/.test(t)) return 'epdm-flat-membrane'
  if (/\b(tpo|built[\s-]*up|torch[\s-]*down|everguard|flat\s*cricket|flat\s*roof)\b/.test(t)) return 'tpo-flat-membrane'
  if (/\bstanding[\s-]*seam\b/.test(t)) return 'standing-seam-metal'
  if (/\bcorrugated\b/.test(t)) return 'corrugated-metal'
  if (/\b(clay\s*tile|spanish\s*tile|mission\s*tile|terracotta)\b/.test(t)) return 'clay-tile'
  if (/\bconcrete\s*tile\b/.test(t)) return 'concrete-tile'
  if (/\b(cedar\s*shake|wood\s*shake)\b/.test(t)) return 'cedar-shake'
  if (/\b(designer\s*shingle|grand\s*manor|camelot)\b/.test(t)) return 'asphalt-designer'
  if (/\b3[\s-]*tab\b/.test(t)) return 'asphalt-3tab'
  // Check asphalt/shingle/brand BEFORE `slate` so color names like "Timberline Charcoal Slate" stay asphalt
  if (/\b(asphalt|shingle|timberline|cool\s*series|comp(?:osition)?\s*roof)\b/.test(t)) return 'asphalt-architectural'
  if (/\bslate\b/.test(t)) return 'natural-slate'
  return undefined
}

/**
 * Parse natural-language tile material & format into canonical `TileMaterialKind` & `TileSizeKind`.
 */
function parseTileSpecFromText(
  text: string,
  options: { readonly defaultGenericTile?: TileMaterialKind } = {},
): { material?: TileMaterialKind; size?: TileSizeKind } {
  const t = text.toLowerCase()
  let material: TileMaterialKind | undefined
  if (/\b(glass\s*mosaic|glass\s*tile)\b/.test(t)) material = 'glass-mosaic'
  else if (
    /\b(porcelain|trevi\s*crema|graphic\s*tile)\b/.test(t) ||
    (/\blarge[\s-]*format\b/.test(t) && !/\b(travertine|limestone|calacatta|carrara|marble|granite|slate)\b/.test(t))
  ) {
    material = 'porcelain'
  } else if (/\b(ceramic|subway)\b/.test(t)) material = 'ceramic'
  else if (/\bterrazzo\b/.test(t)) material = 'terrazzo'
  else if (/\bzellige\b/.test(t)) material = 'zellige'
  else if (/\b(travertine|limestone)\b/.test(t)) material = 'travertine'
  else if (/\b(calacatta|carrara|marble)\b/.test(t)) material = 'marble-tile'
  else if (/\bgranite\b/.test(t)) material = 'granite-tile'
  else if (/\bslate\b/.test(t)) material = 'slate'
  else if (/\btile\b/.test(t)) material = options.defaultGenericTile ?? 'ceramic'

  let size: TileSizeKind | undefined
  if (/\b24\s*"?\s*[x×]\s*24\s*"?(?:\b|(?=\s|$|[^0-9]))/.test(t)) size = '24x24'
  else if (/\b12\s*"?\s*[x×]\s*24\s*"?(?:\b|(?=\s|$|[^0-9]))/.test(t)) size = '12x24'
  else if (/\b18\s*"?\s*[x×]\s*18\s*"?(?:\b|(?=\s|$|[^0-9]))/.test(t)) size = '18x18'
  else if (/\b12\s*"?\s*[x×]\s*12\s*"?(?:\b|(?=\s|$|[^0-9]))/.test(t)) size = '12x12'
  else if (/\b6\s*"?\s*[x×]\s*24\s*"?(?:\b|(?=\s|$|[^0-9]))/.test(t)) size = '6x24-plank'
  else if (/\b8\s*"?\s*[x×]\s*48\s*"?(?:\b|(?=\s|$|[^0-9]))/.test(t)) size = '8x48-plank'
  else if (/\b4\s*"?\s*[x×]\s*12\s*"?(?:\b|(?=\s|$|[^0-9]))/.test(t)) size = 'subway-4x12'
  else if (/\b(3\s*"?\s*[x×]\s*6\s*"?|subway)\b/.test(t)) size = 'subway-3x6'
  else if (/\bpenny\b/.test(t)) size = 'penny'
  else if (/\bhex\b/.test(t)) size = 'hex-2'
  else if (/\b2\s*"?\s*[x×]\s*2\s*"?(?:\b|(?=\s|$|[^0-9]))/.test(t)) size = 'mosaic-2x2'
  else if (/\b1\s*"?\s*[x×]\s*1\s*"?(?:\b|(?=\s|$|[^0-9]))/.test(t)) size = 'mosaic-1x1'
  else if (/\blarge[\s-]*format\b/.test(t)) size = material === 'travertine' ? '24x24' : '12x24'

  return { material, size }
}

/**
 * Parse natural-language `@kruschdev/pascal-plugin-blueprints` `finishSpec` prose into a structured
 * `BlueprintRoomSurfacePlan`. Explicit fields on `zone.metadata.surfacePlan` always take precedence.
 */
export function parseBlueprintFinishSpec(
  roomName: string,
  roomKind: RoomKind,
  spec: BlueprintRoomFinishSpecLike,
): BlueprintRoomSurfacePlan {
  const wallText = [spec.wallPaint, spec.wallFinish].filter(Boolean).join(' ')
  const floorText = [spec.floorMaterial, spec.floorFinish].filter(Boolean).join(' ')
  const counterText = spec.countertopOrAccent ?? ''
  const ceilingText = spec.ceilingFinish ?? ''
  const sourceRef = spec.deckRef ?? spec.deckPages

  const plan: {
    wallColorHex?: string
    wallPaintFinish?: PaintFinish
    wallPaintLabel?: string
    wallJobDomain?: 'drywall' | 'tiling' | 'wall-paneling' | 'plaster'
    wallTileMaterial?: TileMaterialKind
    wallTileSize?: TileSizeKind
    wallTileAreaKind?: TileAreaKind
    wallPanelingKind?: WallPanelingKind
    wallPlasterKind?: PlasterKind
    floorJobDomain?: 'flooring' | 'tiling' | 'decking'
    flooringKind?: FlooringKind
    floorInstallMethod?: FlooringInstallMethod
    floorPattern?: FlooringPattern
    floorTileMaterial?: TileMaterialKind
    floorTileSize?: TileSizeKind
    floorTilePattern?: TilePattern
    floorColorHex?: string
    floorLabel?: string
    deckingKind?: DeckingKind
    wetSurroundAreaKind?: 'shower-surround' | 'tub-surround' | 'none'
    wetSurroundTileMaterial?: TileMaterialKind
    wetSurroundTileSize?: TileSizeKind
    ceilingSystem?: CeilingSystemKind
    countertops?: BlueprintCounterSpec[]
    sourceRef?: string
  } = {
    ...(sourceRef ? { sourceRef } : {}),
  }

  // 1. Floor finish parsing
  if (floorText) {
    plan.floorLabel = floorText
    const ft = floorText.toLowerCase()
    if (roomKind === 'exterior') {
      plan.floorJobDomain = 'decking'
      if (/\bwaterproof/.test(ft)) plan.deckingKind = 'waterproof-deck-membrane'
      else if (/\bporcelain\b/.test(ft)) plan.deckingKind = 'porcelain-exterior-paver'
      else if (/\b(concrete\s*paver|permeable|paver)\b/.test(ft)) plan.deckingKind = 'concrete-paver-patio'
      else if (/\bipe\b/.test(ft)) plan.deckingKind = 'ipe-hardwood-deck'
      else if (/\bcedar\b/.test(ft)) plan.deckingKind = 'western-red-cedar-deck'
      else if (/\b(trex|composite)\b/.test(ft)) plan.deckingKind = 'composite-trex'
    } else if (/\b(lvp|luxury\s*vinyl|vinyl\s*plank)\b/.test(ft)) {
      plan.floorJobDomain = 'flooring'
      plan.flooringKind = 'lvp-click-lock'
      plan.floorInstallMethod = 'click-lock'
    } else if (/\blaminate\b/.test(ft)) {
      plan.floorJobDomain = 'flooring'
      plan.flooringKind = 'laminate'
      plan.floorInstallMethod = 'click-lock'
    } else if (
      !/\b(tile|porcelain|ceramic|travertine|marble|slate|terrazzo)\b/.test(ft) &&
      /\b((?:solid|engineered)\s+(?:oak|walnut|maple|hickory|ash|wood)|white\s*oak|red\s*oak|(?:oak|walnut|maple|hickory|wood)\s*(?:floor|plank)|wide[\s-]*plank|hardwood|parquet)\b/.test(
        ft,
      )
    ) {
      plan.floorJobDomain = 'flooring'
      plan.flooringKind = /\bsolid\b/.test(ft) && !/\bengineered\b/.test(ft) ? 'solid-hardwood' : 'engineered-hardwood'
      plan.floorInstallMethod = defaultInstallMethodForFlooring(plan.flooringKind)
      if (/\bherringbone\b/.test(ft)) plan.floorPattern = 'herringbone'
      else if (/\bchevron\b/.test(ft)) plan.floorPattern = 'chevron'
      else if (/\bdiagonal\b/.test(ft)) plan.floorPattern = 'diagonal'
      plan.floorColorHex = /\bwhite\s*oak\b/.test(ft) ? '#CBBAA2' : /\bwalnut\b/.test(ft) ? '#7A5B43' : '#BFA382'
    } else if (/\b(carpet|broadloom)\b/.test(ft)) {
      plan.floorJobDomain = 'flooring'
      plan.flooringKind = 'carpet'
      plan.floorInstallMethod = 'stretch'
    } else if (/\b(epoxy)\b/.test(ft)) {
      plan.floorJobDomain = 'flooring'
      plan.flooringKind = 'epoxy-garage-floor'
      plan.floorInstallMethod = 'coat'
    } else if (/\b(polished\s*concrete|stained\s*concrete|sealed\s*concrete)\b/.test(ft)) {
      plan.floorJobDomain = 'flooring'
      plan.flooringKind = 'polished-concrete'
      plan.floorInstallMethod = 'coat'
    } else if (/\bbamboo\b/.test(ft)) {
      plan.floorJobDomain = 'flooring'
      plan.flooringKind = 'bamboo'
      plan.floorInstallMethod = 'nail-down'
    } else if (/\bcork\b/.test(ft)) {
      plan.floorJobDomain = 'flooring'
      plan.flooringKind = 'cork'
      plan.floorInstallMethod = 'click-lock'
    } else {
      const parsedTile = parseTileSpecFromText(floorText)
      if (parsedTile.material) {
        plan.floorJobDomain = 'tiling'
        plan.floorTileMaterial = parsedTile.material
        plan.floorTileSize = parsedTile.size ?? (parsedTile.material === 'travertine' ? '24x24' : '12x24')
        if (/\bherringbone\b/.test(ft)) plan.floorTilePattern = 'herringbone'
        else if (/\bstraight[\s-]*stack\b/.test(ft)) plan.floorTilePattern = 'straight-stack'
        else if (/\bversailles\b/.test(ft)) plan.floorTilePattern = 'versailles'
        if (/\btrevi\s*crema\b/.test(ft)) plan.floorColorHex = '#DDD3C4'
        else if (parsedTile.material === 'travertine') plan.floorColorHex = '#D5CBBF'
        else if (parsedTile.material === 'marble-tile') plan.floorColorHex = '#EDEAE4'
      }
    }
  }

  // 2. Wall finish / paint / statement tile / paneling / plaster parsing
  if (wallText) {
    plan.wallPaintLabel = wallText
    const inlineHex = extractInlineHex(wallText)
    if (inlineHex) {
      plan.wallColorHex = inlineHex
    } else if (/\b(ppg1006-2|shark|greige)\b/i.test(wallText)) {
      plan.wallColorHex = '#E2DFD8'
    }
    const wt = wallText.toLowerCase()
    if (/\b(full[\s-]*height\s*statement\s*wall\s*tile|statement\s*wall\s*tile)\b/.test(wt)) {
      plan.wallJobDomain = 'tiling'
      const parsed = parseTileSpecFromText(wallText, { defaultGenericTile: 'porcelain' })
      plan.wallTileMaterial = parsed.material ?? 'porcelain'
      plan.wallTileSize = parsed.size ?? '12x24'
      plan.wallTileAreaKind = 'accent-wall'
    } else if (/\b(venetian\s*plaster|lime\s*plaster)\b/.test(wt)) {
      plan.wallJobDomain = 'plaster'
      plan.wallPlasterKind = 'venetian-lime-plaster'
    } else if (/\btadelakt\b/.test(wt)) {
      plan.wallJobDomain = 'plaster'
      plan.wallPlasterKind = 'tadelakt-waterproof'
    } else if (/\bmicrocement\b/.test(wt)) {
      plan.wallJobDomain = 'plaster'
      plan.wallPlasterKind = 'microcement-seamless'
    } else if (/\broman\s*clay\b/.test(wt)) {
      plan.wallJobDomain = 'plaster'
      plan.wallPlasterKind = 'roman-clay'
    } else if (/\b(acoustic\s*wood\s*slat|wood\s*slat\s*wall)\b/.test(wt)) {
      plan.wallJobDomain = 'wall-paneling'
      plan.wallPanelingKind = 'acoustic-wood-slat'
    } else if (/\bshiplap\b/.test(wt)) {
      plan.wallJobDomain = 'wall-paneling'
      plan.wallPanelingKind = /\bpine\b/.test(wt) ? 'shiplap-pine' : 'shiplap-mdf'
    } else if (/\b(beadboard|wainscot)\b/.test(wt)) {
      plan.wallJobDomain = 'wall-paneling'
      plan.wallPanelingKind = 'beadboard-wainscoting'
    } else if (/\bgrasscloth\b/.test(wt)) {
      plan.wallJobDomain = 'wall-paneling'
      plan.wallPanelingKind = 'wallpaper-grasscloth'
    } else if (/\bwallpaper\b/.test(wt)) {
      plan.wallJobDomain = 'wall-paneling'
      plan.wallPanelingKind = 'wallpaper-vinyl'
    }
  }

  // 3. Bathroom wet surround parsing (shower vs tub vs powder room none)
  if (roomKind === 'bathroom') {
    const combinedBath = `${wallText} ${counterText}`.toLowerCase()
    if (isPowderOrHalfBathName(roomName) && !/\b(shower|tub)\b/.test(combinedBath)) {
      plan.wetSurroundAreaKind = 'none'
    } else if (/\b(alcove\s*tub|tub\/shower|tub\s*surround|bathtub\s*surround)\b/.test(combinedBath)) {
      plan.wetSurroundAreaKind = 'tub-surround'
    } else if (/\b(walk[\s-]*in.*shower|shower\s*walls?|shower\s*surround|glass\s*shower)\b/.test(combinedBath)) {
      plan.wetSurroundAreaKind = 'shower-surround'
    }
    const parsedWallWet = parseTileSpecFromText(wallText)
    const parsedFloorWet = parseTileSpecFromText(floorText)
    const wetMat = parsedWallWet.material ?? parsedFloorWet.material
    if (wetMat) {
      plan.wetSurroundTileMaterial = wetMat
      plan.wetSurroundTileSize = parsedWallWet.size ?? '12x24'
    }
  }

  // 4. Ceiling parsing
  if (ceilingText) {
    const ct = ceilingText.toLowerCase()
    if (/\bcedar\b/.test(ct)) plan.ceilingSystem = 'tg-cedar-plank'
    else if (/\bpine\b/.test(ct)) plan.ceilingSystem = 'tg-pine-plank'
    else if (/\b(drop\s*ceiling|acoustic\s*tile|act\s*2x2)\b/.test(ct)) plan.ceilingSystem = 'act-drop-2x2'
    else if (/\bact\s*2x4\b/.test(ct)) plan.ceilingSystem = 'act-drop-2x4'
    else if (/\btin\b/.test(ct)) plan.ceilingSystem = 'pressed-tin-tile'
    else if (/\bexposed\b/.test(ct)) plan.ceilingSystem = 'exposed-painted-deck'
  }

  // 5. Countertops, islands, vanities & hearths from `countertopOrAccent`
  if (counterText) {
    const ct = counterText.toLowerCase()
    const slabKind = parseStoneSlabKindFromText(counterText)
    const isWaterfall = /\bwaterfall\b/.test(ct)
    const edgeProfile: CounterEdgeProfile = isWaterfall ? 'mitered-waterfall' : 'eased'
    const parsedDims = parseImperialFootDimPair(counterText)
    const slabs: BlueprintCounterSpec[] = []

    if (/\bhearth\b/.test(ct) && slabKind) {
      slabs.push({
        name: `${roomName} Fireplace Hearth`,
        application: 'hearth',
        slabKind,
        edgeProfile: 'eased',
        lengthM: parsedDims?.longM ?? 1.98,
        depthM: parsedDims?.shortM ?? 0.56,
        cutoutCount: 0,
        overhangIn: 0,
        includeBacksplash: false,
      })
    } else if (roomKind === 'kitchen') {
      const effectiveSlab = slabKind ?? 'quartzite-natural'
      if (/\bisland\b/.test(ct)) {
        slabs.push({
          name: `${roomName} ${isWaterfall ? 'Waterfall ' : ''}Island`,
          application: 'island',
          slabKind: effectiveSlab,
          edgeProfile,
          lengthM: parsedDims?.longM ?? 3.05,
          depthM: parsedDims?.shortM ?? 1.12,
          cutoutCount: 1,
          overhangIn: 10,
          includeBacksplash: false,
        })
        slabs.push({
          name: `${roomName} Perimeter Countertop & Backsplash`,
          application: 'kitchen-counter',
          slabKind: effectiveSlab,
          edgeProfile: 'eased',
          lengthM: 3.35,
          depthM: 0.65,
          cutoutCount: 1,
          overhangIn: 1.5,
          includeBacksplash: !/\bno\s+backsplash\b/.test(ct),
        })
      } else if (slabKind) {
        slabs.push({
          name: `${roomName} Countertop`,
          application: 'kitchen-counter',
          slabKind: effectiveSlab,
          edgeProfile,
          lengthM: parsedDims?.longM,
          depthM: parsedDims?.shortM ?? 0.65,
          cutoutCount: 1,
          overhangIn: 1.5,
          includeBacksplash: !/\bno\s+backsplash\b/.test(ct),
        })
      }
    } else if (roomKind === 'bathroom') {
      const isDouble = /\bdouble\s*vanity\b/.test(ct)
      const is24 = /\b24"\s*vanity\b/.test(ct)
      const effectiveSlab =
        slabKind ?? (/\bstone\s*vessel\b/.test(ct) ? 'quartzite-natural' : undefined)
      if (effectiveSlab || isDouble || is24) {
        slabs.push({
          name: isDouble ? `${roomName} Double Vanity Top` : `${roomName} Vanity Top`,
          application: 'vanity',
          slabKind: effectiveSlab,
          edgeProfile,
          lengthM: isDouble ? 2.13 : is24 ? 0.65 : undefined,
          depthM: 0.56,
          cutoutCount: isDouble ? 2 : 1,
          overhangIn: 1.0,
          includeBacksplash: false,
        })
      }
    } else if ((roomKind === 'laundry' || /\b(countertop|slab|bar[\s-]*top)\b/.test(ct)) && slabKind) {
      slabs.push({
        name: `${roomName} Countertop Slab`,
        application: roomKind === 'laundry' ? 'vanity' : 'bar-top',
        slabKind,
        edgeProfile,
        lengthM: parsedDims?.longM ?? 1.83,
        depthM: parsedDims?.shortM ?? 0.64,
        cutoutCount: /\bsink\b/.test(ct) ? 1 : 0,
        overhangIn: 1.0,
        includeBacksplash: true,
      })
    }

    if (slabs.length > 0) {
      plan.countertops = slabs
    }
  }

  return plan
}

/**
 * Detect whether the scene carries blueprint / finish-deck provenance metadata on its site,
 * buildings, walls, roofs, or room zones.
 */
export function hasBlueprintSurfaceContext(nodes: Readonly<Record<string, SceneNodeLike>>): boolean {
  for (const n of Object.values(nodes)) {
    const meta = asRecord(n.metadata)
    if (!meta) continue
    if (meta.surfacePlan || meta.finishSpec) return true
    if (n.type === 'site' && typeof meta.sourceKind === 'string' && meta.sourceKind.length > 0) return true
  }
  return false
}

/**
 * Walk `level -> building -> site` ancestry for a given level (if supplied) so multi-building sites
 * keep distinct building envelope overrides isolated instead of overwriting each other.
 */
export function resolveBlueprintEnvelopePlan(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  levelId?: string | null,
): BlueprintEnvelopeSurfacePlan {
  const merged: Record<string, unknown> = {}
  const sites = Object.values(nodes).filter((n) => n.type === 'site')
  const buildings: SceneNodeLike[] = []
  if (levelId && nodes[levelId]) {
    let cur: SceneNodeLike | undefined = nodes[levelId]
    const visited = new Set<string>()
    while (cur && !visited.has(cur.id)) {
      visited.add(cur.id)
      if (cur.type === 'building') {
        buildings.push(cur)
        break
      }
      cur = typeof cur.parentId === 'string' ? nodes[cur.parentId] : undefined
    }
  } else {
    const allBldgs = Object.values(nodes).filter((n) => n.type === 'building')
    if (allBldgs.length === 1) buildings.push(allBldgs[0]!)
  }

  const levelNode = levelId ? nodes[levelId] : undefined
  const ancestors = [
    ...sites,
    ...buildings,
    ...(levelNode && !sites.includes(levelNode) && !buildings.includes(levelNode) ? [levelNode] : []),
  ]

  for (const n of ancestors) {
    const meta = asRecord(n.metadata)
    if (!meta) continue
    const sp = asRecord(meta.surfacePlan)
    if (sp) {
      for (const [k, v] of Object.entries(sp)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue
        merged[k] = v
      }
    }
    const fs = asRecord(meta.finishSpec)
    if (fs) {
      const extFinishText =
        typeof fs.exteriorFinish === 'string'
          ? fs.exteriorFinish
          : typeof fs.exteriorSiding === 'string'
            ? fs.exteriorSiding
            : undefined
      if (extFinishText && !sp?.exteriorSiding) {
        const parsed = parseSidingKindFromText(extFinishText)
        if (parsed) merged.exteriorSiding = parsed
      }
      const roofFinishText =
        typeof fs.roofFinish === 'string'
          ? fs.roofFinish
          : typeof fs.roofMaterial === 'string'
            ? fs.roofMaterial
            : undefined
      if (roofFinishText && !sp?.roofMaterial) {
        const parsed = parseRoofingKindFromText(roofFinishText)
        if (parsed) merged.roofMaterial = parsed
      }
    }
  }

  // Runtime-validate enum/table keys so malformed JSON blueprints never crash CLIMATE_ZONE_SPECS lookups
  if (typeof merged.climateZone !== 'string' || !Object.hasOwn(CLIMATE_ZONE_SPECS, merged.climateZone)) {
    delete merged.climateZone
  }
  if (
    typeof merged.drywallFinishLevel !== 'number' ||
    !Number.isInteger(merged.drywallFinishLevel) ||
    merged.drywallFinishLevel < 0 ||
    merged.drywallFinishLevel > 5
  ) {
    delete merged.drywallFinishLevel
  }
  return merged as BlueprintEnvelopeSurfacePlan
}

/**
 * Extract per-wall blueprint surface overrides + base node material hex colors.
 * Keeps explicit `wall.metadata.surfacePlan` colors separate from default wall material fallbacks
 * so default wall materials never shadow room-specific `zone.metadata.surfacePlan.wallColorHex`.
 */
export function resolveBlueprintWallPlan(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  wall: SurfaceWallAnalysis,
): BlueprintWallSurfacePlan {
  const raw = nodes[wall.id]
  const meta = asRecord(raw?.metadata)
  const explicit = asRecord(meta?.surfacePlan) as BlueprintWallSurfacePlan | null
  const matExtHex = extractMaterialColorHex(raw, 'exteriorMaterial')
  const matIntHex = extractMaterialColorHex(raw, 'interiorMaterial')
  return {
    ...(explicit ?? {}),
    ...(matExtHex ? { materialExteriorColorHex: matExtHex } : {}),
    ...(matIntHex ? { materialInteriorColorHex: matIntHex } : {}),
  }
}

/**
 * Extract per-roof-segment blueprint surface overrides from `roof-segment.metadata.surfacePlan`,
 * parent `roof.metadata.surfacePlan`, and segment name keywords (`TPO`, `Standing Seam`, `Shingle`, etc.).
 * Checks segment name BEFORE parent roof container name so a parent name cannot override a specific child segment.
 */
export function resolveBlueprintRoofPlan(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  rp: SurfaceRoofPlaneAnalysis,
): BlueprintRoofSurfacePlan {
  const raw = nodes[rp.id]
  const parent = typeof raw?.parentId === 'string' ? nodes[raw.parentId] : undefined
  const parentMeta = asRecord(parent?.metadata)
  const rawMeta = asRecord(raw?.metadata)
  const parentSp = asRecord(parentMeta?.surfacePlan) as BlueprintRoofSurfacePlan | null
  const segSp = asRecord(rawMeta?.surfacePlan) as BlueprintRoofSurfacePlan | null
  const segParsed = typeof raw?.name === 'string' ? parseRoofingKindFromText(raw.name) : undefined
  const parentParsed = typeof parent?.name === 'string' ? parseRoofingKindFromText(parent.name) : undefined
  const parsedFromName = segParsed ?? parentParsed
  const colorHex = segSp?.colorHex ?? parentSp?.colorHex ?? extractMaterialColorHex(raw, 'topMaterial')

  return {
    ...(parentSp ?? {}),
    ...(segSp ?? {}),
    ...(!segSp?.roofingKind && !parentSp?.roofingKind && parsedFromName ? { roofingKind: parsedFromName } : {}),
    ...(colorHex ? { colorHex } : {}),
  }
}

/**
 * Inspect live `plumbing:fixture` nodes inside a room polygon (or tagged with the room's name)
 * so surface autopopulation knows whether a bathroom actually has a shower, tub, or neither (powder room).
 */
export function detectRoomPlumbingFixtures(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  room: SurfaceRoomAnalysis,
): RoomPlumbingFixtureEvidence {
  let hasShower = false
  let hasTub = false
  let hasLavatory = false
  let hasWaterCloset = false
  let hasKitchenSink = false
  let hasLaundryFixture = false
  let totalFixtures = 0
  const normRoomName = room.name.trim().toLowerCase()

  for (const n of Object.values(nodes)) {
    if (n.type !== 'plumbing:fixture' || n.visible === false) continue
    if (room.levelId && !belongsToLevel(nodes, n, room.levelId)) continue

    let inside = false
    if (Array.isArray(n.position) && n.position.length >= 3) {
      const px = Number(n.position[0])
      const pz = Number(n.position[2])
      if (Number.isFinite(px) && Number.isFinite(pz) && room.polygon.length >= 3) {
        inside = pointInOrOnSimplePolygon2D(px, pz, room.polygon, 0.08)
      }
    }
    if (!inside && typeof n.roomName === 'string' && n.roomName.trim().toLowerCase() === normRoomName) {
      inside = true
    }
    if (!inside) continue

    totalFixtures += 1
    const fk = String(n.fixtureKind ?? '').toLowerCase()
    if (fk === 'shower') hasShower = true
    else if (fk === 'bathtub' || fk === 'tub-shower-combo') hasTub = true
    else if (fk === 'lavatory') hasLavatory = true
    else if (fk === 'water-closet') hasWaterCloset = true
    else if (fk === 'kitchen-sink' || fk === 'dishwasher' || fk === 'garbage-disposal') hasKitchenSink = true
    else if (fk === 'clothes-washer' || fk === 'laundry-sink') hasLaundryFixture = true
  }

  return {
    hasShower,
    hasTub,
    hasLavatory,
    hasWaterCloset,
    hasKitchenSink,
    hasLaundryFixture,
    totalFixtures,
  }
}

/**
 * Resolve a room's merged blueprint surface plan by combining:
 *   1. `zone.metadata.finishSpec` natural-language parsing (`@kruschdev/pascal-plugin-blueprints`)
 *   2. Explicit `zone.metadata.surfacePlan` overrides (highest priority, incl. `hasShower`/`hasTub`)
 *   3. Live cross-trade `plumbing:fixture` evidence (prevents phantom showers in powder rooms & picks tub vs shower surround)
 */
export function resolveBlueprintRoomPlan(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  room: SurfaceRoomAnalysis,
  envelope: BlueprintEnvelopeSurfacePlan,
): { plan: BlueprintRoomSurfacePlan; hasBlueprintSpec: boolean; fixtures: RoomPlumbingFixtureEvidence } {
  const raw = nodes[room.id]
  const meta = asRecord(raw?.metadata)
  const rawFinishSpec = asRecord(meta?.finishSpec) as BlueprintRoomFinishSpecLike | null
  const explicitPlan = asRecord(meta?.surfacePlan) as BlueprintRoomSurfacePlan | null
  const fixtures = detectRoomPlumbingFixtures(nodes, room)

  const parsedFromFinish = rawFinishSpec ? parseBlueprintFinishSpec(room.name, room.roomKind, rawFinishSpec) : {}
  const merged: BlueprintRoomSurfacePlan = {
    ...parsedFromFinish,
    ...(explicitPlan ?? {}),
    // Preserve parsed countertops if explicit plan did not override them
    countertops: explicitPlan?.countertops ?? parsedFromFinish.countertops,
  }

  // Resolve wet surround area kind deterministically for bathrooms.
  // Explicit `surfacePlan.wetSurroundAreaKind` wins first, followed by explicit `hasShower`/`hasTub`,
  // then prose-inferred `parsedFromFinish.wetSurroundAreaKind`, then live plumbing fixture evidence.
  let wetSurroundAreaKind = explicitPlan?.wetSurroundAreaKind
  if (room.roomKind === 'bathroom' && !wetSurroundAreaKind) {
    if (explicitPlan?.hasShower === true) {
      wetSurroundAreaKind = 'shower-surround'
    } else if (explicitPlan?.hasTub === true) {
      wetSurroundAreaKind = 'tub-surround'
    } else if (explicitPlan?.hasShower === false && explicitPlan?.hasTub === false) {
      wetSurroundAreaKind = 'none'
    } else if (
      parsedFromFinish.wetSurroundAreaKind === 'shower-surround' ||
      parsedFromFinish.wetSurroundAreaKind === 'tub-surround'
    ) {
      wetSurroundAreaKind = parsedFromFinish.wetSurroundAreaKind
    } else if (fixtures.hasShower || fixtures.hasTub) {
      wetSurroundAreaKind = fixtures.hasShower ? 'shower-surround' : 'tub-surround'
    } else if (parsedFromFinish.wetSurroundAreaKind === 'none' || isPowderOrHalfBathName(room.name)) {
      wetSurroundAreaKind = 'none'
    } else if (fixtures.totalFixtures > 0) {
      wetSurroundAreaKind = 'none'
    } else {
      wetSurroundAreaKind = 'shower-surround'
    }
  }

  // Apply envelope default interior wall color / default flooring if room didn't specify one
  const wallColorHex = merged.wallColorHex ?? envelope.interiorWallColorHex
  const hasBlueprintSpec = Boolean(rawFinishSpec || explicitPlan)

  return {
    plan: {
      ...merged,
      ...(wallColorHex ? { wallColorHex } : {}),
      ...(wetSurroundAreaKind ? { wetSurroundAreaKind } : {}),
    },
    hasBlueprintSpec,
    fixtures,
  }
}
