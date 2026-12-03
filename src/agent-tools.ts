/**
 * Pure Zod-only Agent Tool Contracts (`@kruschdev/pascal-plugin-surfaces/agent-tools`).
 * Conforms to Pascal DECISIONS.md E-016: zero Three.js, React, viewer, or editor imports.
 */

import type { PluginAgentTools } from '@pascal-app/core/agent-tools'
import { z } from 'zod'

const Vec2 = z.tuple([z.number(), z.number()])
const Vec3 = z.tuple([z.number(), z.number(), z.number()])

const ClimateZone = z.enum(['1A', '2A', '2B', '3A', '3B', '3C', '4A', '4B', '4C', '5A', '5B', '6A', '6B', '7'])
const DrywallBoard = z.enum([
  'standard-1/2',
  'mold-resistant-1/2',
  'fire-rated-type-x-5/8',
  'ceiling-sag-resistant-5/8',
  'soundproof-5/8',
  'abuse-resistant-1/2',
])
const PaintType = z.enum([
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
const PaintFinish = z.enum(['flat', 'matte', 'eggshell', 'satin', 'semi-gloss', 'high-gloss'])
const SheathingKind = z.enum([
  'osb-7/16', 'osb-1/2', 'osb-5/8', 'osb-23/32-tg',
  'cdx-plywood-1/2', 'cdx-plywood-5/8', 'cdx-plywood-3/4-tg',
  'zip-system-7/16', 'zip-system-r-sheathing', 'densglass-exterior',
])
const SidingKind = z.enum([
  'fiber-cement-lap', 'vinyl-lap', 'cedar-wood-lap', 'board-and-batten',
  'engineered-wood-smartside', 'stucco-3coat', 'metal-standing-seam-wall', 'brick-veneer',
  'architectural-concrete',
])
const StoneVeneerKind = z.enum([
  'manufactured-stone-veneer', 'natural-thin-stone-veneer', 'full-bed-natural-stone',
  'thin-brick-veneer', 'clay-brick-veneer', 'cmu-split-face',
])
const StoneSlabKind = z.enum([
  'granite-polished', 'granite-honed', 'granite-leathered',
  'marble-carrara-polished', 'marble-calacatta-honed', 'marble-emperador',
  'quartz-engineered', 'quartzite-natural', 'soapstone',
  'butcher-block', 'concrete-architectural', 'porcelain-slab-sintered',
])
const FlooringKind = z.enum([
  'solid-hardwood', 'engineered-hardwood', 'lvp-click-lock', 'laminate', 'carpet',
  'natural-stone-floor', 'polished-concrete', 'epoxy-garage-floor', 'cork', 'bamboo',
])
const TileMaterial = z.enum([
  'porcelain', 'ceramic', 'marble-tile', 'granite-tile', 'travertine',
  'slate', 'glass-mosaic', 'zellige', 'terrazzo',
])
const RoofingKind = z.enum([
  'asphalt-3tab', 'asphalt-architectural', 'asphalt-designer',
  'standing-seam-metal', 'corrugated-metal', 'clay-tile', 'concrete-tile',
  'natural-slate', 'tpo-flat-membrane', 'epdm-flat-membrane', 'cedar-shake',
])
const WallPanelingKind = z.enum([
  'shiplap-mdf', 'shiplap-pine', 'beadboard-wainscoting',
  'acoustic-wood-slat', 'frp-wet-wall', 'wallpaper-vinyl', 'wallpaper-grasscloth',
])
const PlasterKind = z.enum([
  'venetian-lime-plaster', 'tadelakt-waterproof', 'microcement-seamless',
  'roman-clay', 'gypsum-veneer-plaster',
])
const CeilingSystemKind = z.enum([
  'drywall-flat', 'act-drop-2x2', 'act-drop-2x4',
  'tg-cedar-plank', 'tg-pine-plank', 'pressed-tin-tile', 'exposed-painted-deck',
])
const DeckingKind = z.enum([
  'composite-trex', 'pressure-treated-pine', 'western-red-cedar-deck',
  'ipe-hardwood-deck', 'porcelain-exterior-paver', 'concrete-paver-patio', 'waterproof-deck-membrane',
])
const SoffitFasciaKind = z.enum([
  'vinyl-vented-soffit', 'aluminum-vented-soffit', 'fiber-cement-vented-soffit', 'cedar-tg-soffit',
])
const TrimPackageKind = z.enum([
  'builder-colonial', 'craftsman-square', 'modern-minimal', 'luxury-crown-wainscot',
])

const RoomKind = z.enum([
  'living', 'dining', 'kitchen', 'bathroom', 'bedroom', 'hallway', 'office',
  'laundry', 'mudroom', 'utility', 'garage', 'closet', 'pantry', 'exterior', 'other',
])

const RESERVED_RECIPE_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

const SafeRecipeIdentifier = z
  .string()
  .trim()
  .min(1)
  .refine((id) => !RESERVED_RECIPE_KEYS.has(id), {
    message: 'Identifier must not be __proto__, constructor, or prototype.',
  })

const MaterialRuleConditionInput = z
  .object({
    wetArea: z.boolean().optional(),
    fireRated: z.boolean().optional(),
    includePrimer: z.boolean().optional(),
    needsLeveling: z.boolean().optional(),
    requiresIceShield: z.boolean().optional(),
    minFinishLevel: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]).optional(),
    minOverhangIn: z.number().min(0).optional(),
    installMethods: z
      .array(z.enum(['nail-down', 'glue-down', 'float', 'click-lock', 'stretch', 'thinset', 'coat']))
      .optional(),
    substrateWood: z.boolean().optional(),
    substrateConcrete: z.boolean().optional(),
    isTwoCmSlab: z.boolean().optional(),
    hasCrawlspace: z.boolean().optional(),
    needsVaporBarrier: z.boolean().optional(),
    needsSealer: z.boolean().optional(),
    hasTexture: z.boolean().optional(),
  })
  .strict()

const MaterialRuleInput = z.object({
  id: SafeRecipeIdentifier,
  skuId: z.string().min(1),
  role: z.enum([
    'primary', 'substrate', 'underlayment', 'waterproofing', 'wrb', 'primer',
    'finish', 'adhesive', 'fastener', 'flashing', 'trim', 'sealer', 'consumable',
  ]),
  driver: z.enum([
    'net-area-sqft', 'gross-area-sqft', 'pitched-roof-sqft', 'perimeter-lf',
    'opening-count', 'opening-perimeter-lf', 'door-count', 'corner-count',
    'edge-lf', 'cutout-count', 'eave-lf', 'rake-lf', 'ridge-lf', 'ridge-hip-lf',
    'valley-lf', 'wall-flashing-lf', 'roof-penetration-count', 'eave-bay-count',
    'exterior-box-count', 'overhang-edge-lf', 'parent-rule-qty', 'fixed',
  ]),
  parentRuleId: z.string().min(1).optional(),
  factor: z.number().min(0).optional(),
  coverageOverride: z.number().positive().optional(),
  applyWaste: z.boolean().optional(),
  wastePctOverride: z.number().min(0).max(100).optional(),
  scaleBy: z.enum(['coats', 'layers', 'finish-compound', 'finish-tape', 'pattern-waste', 'thickness-in']).optional(),
  rounding: z.enum(['ceil', 'tenth', 'exact']).optional(),
  minQuantity: z.number().min(0).optional(),
  when: MaterialRuleConditionInput.optional(),
  formulaNote: z.string().optional(),
})

export const surfacesAgentTools: PluginAgentTools = {
  pluginId: 'krusch:surfaces',
  apiVersion: 1,
  version: '0.2.0',
  instructions:
    'Architectural Surfaces & Insulation plugin covering all 15 finish/envelope domains (Drywall GA-214 L0-L5, Paint & Sheens, IECC Insulation & Air Sealing, Sheathing & WRB, Exterior Siding, Stone Veneer, Granite/Marble/Quartz Stone Slabs, Flooring, Tiling & Waterproofing, Roofing, Wall Paneling & Wallcoverings, Specialty Plasters & Microcement, Architectural Ceilings, Exterior Decking/Patio & Vented Soffit/Fascia, and Interior Trim & Molding). Every job resolves materials deterministically via the Declarative Job-Driven Material Recipe Engine.',
  skills: [
    {
      name: 'surfaces-envelope-finishes',
      summary: 'End-to-end architectural surface takeoff, custom job-material recipe authoring, IRC/GA-214/TCNA/NWFA/IECC code audit, and priced BOM',
      body: [
        '1. Run `surfaces_autopopulate` to scan rooms, walls, 7-type roofs, and structural/plumbing interop to generate a code-compliant whole-building surfaces & insulation package.',
        '2. Customize individual walls (`surfaces_apply_wall_finish`), rooms/floors/tile (`surfaces_apply_floor_finish`), roofs (`surfaces_apply_roof_finish`), or granite/marble countertops (`surfaces_place_counter_slab`).',
        '3. Use `surfaces_define_recipe` to register or override custom job material formulas and SKUs.',
        '4. Run `surfaces_generate_schedule` and `surfaces_audit_code` to inspect the room finish schedule, thermal R-value envelope, 0-error code compliance, and consolidated priced BOM CSV.',
      ].join('\n'),
    },
  ],
  tools: [
    {
      name: 'surfaces_autopopulate',
      title: 'Auto-populate whole-building surfaces & insulation package',
      description:
        'Scan building rooms, interior/exterior walls, roofs, and structural/plumbing interop to generate drywall, paint, IECC insulation, sheathing, siding, stone veneer accent, flooring, wet-area tile, roofing, and granite/marble countertops.',
      runsIn: 'operation',
      input: {
        levelId: z.string().optional(),
        climateZone: ClimateZone.optional().describe('IECC climate zone (inherits blueprint envelope plan when omitted, else defaults to 4A).'),
        drywallFinishLevel: z
          .union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)])
          .optional()
          .describe('GA-214 drywall finish level 0-5 (inherits blueprint envelope plan when omitted, else defaults to 4).'),
        paintTier: z
          .enum(['builder', 'mid-tier', 'premium-pro'])
          .optional()
          .describe('Paint quality tier (inherits blueprint envelope plan when omitted, else defaults to mid-tier).'),
        exteriorSiding: SidingKind.optional().describe('Exterior cladding material (inherits blueprint envelope plan when omitted, else defaults to fiber-cement-lap).'),
        exteriorSheathing: SheathingKind.default('osb-7/16'),
        roofMaterial: RoofingKind.optional().describe('Pitched roof material (inherits blueprint envelope plan when omitted, else defaults to asphalt-architectural).'),
        counterMaterial: StoneSlabKind.optional().describe('Default kitchen countertop stone slab (inherits blueprint envelope plan when omitted, else defaults to granite-polished).'),
        includeStoneVeneerAccent: z
          .boolean()
          .optional()
          .describe('Include architectural stone veneer accent wall (inherits blueprint envelope plan when omitted, defaults to false when blueprint context exists, else true).'),
        stoneVeneerKind: StoneVeneerKind.optional(),
        includeInsulation: z.boolean().default(true),
        includeCountertops: z.boolean().default(true),
        clearExisting: z.boolean().default(true),
      },
      annotations: { destructiveHint: true, idempotentHint: false },
    },
    {
      name: 'surfaces_apply_wall_finish',
      title: 'Apply wall surface finish job (drywall, paint, sheathing, siding, stone veneer, or wall tile)',
      description: 'Place or attach an interior or exterior wall surface job node with exact drywall/paint/siding/stone veneer material rules.',
      runsIn: 'operation',
      input: {
        levelId: z.string().optional(),
        hostWallId: z.string().optional(),
        name: z.string().optional(),
        start: Vec2.optional().describe('Wall start [x, z] in meters (inherits hostWallId start when omitted, else [0, 0]).'),
        end: Vec2.optional().describe('Wall end [x, z] in meters (inherits hostWallId end when omitted, else [4, 0]).'),
        heightM: z.number().min(0.3).max(12).optional().describe('Wall height in meters (inherits hostWallId height when omitted, else 2.7432).'),
        wallThicknessM: z.number().min(0.05).max(0.6).optional(),
        openings: z
          .array(
            z.object({
              startU: z.number(),
              endU: z.number(),
              sillYM: z.number(),
              headYM: z.number(),
            }),
          )
          .optional(),
        side: z.enum(['interior', 'exterior', 'both']).default('interior'),
        jobDomain: z.enum(['drywall', 'paint', 'sheathing', 'siding', 'stone-veneer', 'tiling', 'wall-paneling', 'plaster', 'trim']).default('drywall'),
        roomName: z.string().default('Living Room'),
        roomKind: RoomKind.default('living'),
        drywallBoard: DrywallBoard.optional().describe('Gypsum board type (auto-selects Type X for garages, mold-resistant for wet rooms, or 5/8" sag-resistant for 24" OC when omitted).'),
        drywallSheetSize: z.enum(['4x8', '4x10', '4x12']).optional(),
        drywallFinishLevel: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]).default(4),
        drywallTexture: z.enum(['smooth', 'orange-peel', 'knockdown', 'skip-trowel', 'popcorn', 'level-5-skim']).optional(),
        drywallLayers: z.number().int().min(1).max(3).optional(),
        studSpacing: z.enum(['16oc', '24oc']).optional(),
        includePaint: z.boolean().optional(),
        paintType: PaintType.optional().describe('Paint system type (defaults to exterior-acrylic for exterior walls, interior-latex for interior).'),
        paintFinish: PaintFinish.optional().describe('Paint sheen (auto-selects satin/semi-gloss for wet/trim rooms or eggshell for living spaces when omitted).'),
        paintTier: z.enum(['builder', 'mid-tier', 'premium-pro']).optional(),
        paintCoats: z.number().int().min(1).max(4).default(2),
        includePrimer: z.boolean().default(true),
        colorHex: z.string().optional().describe('Optional hex color override (defaults to #f1efe8 for interior paint, natural material color for siding).'),
        includeSheathing: z.boolean().optional(),
        sheathingKind: SheathingKind.default('osb-7/16'),
        wrbKind: z.enum(['none', 'tyvek-housewrap', 'grade-d-2layer', 'zip-integrated-tape']).optional(),
        sidingKind: SidingKind.default('fiber-cement-lap'),
        stoneVeneerKind: StoneVeneerKind.optional(),
        insulationKind: z
          .enum([
            'fiberglass-batt-r13', 'fiberglass-batt-r19', 'fiberglass-batt-r21', 'fiberglass-batt-r30',
            'rockwool-thermal-r15', 'rockwool-thermal-r23', 'rockwool-acoustic',
            'blown-cellulose-r38', 'blown-cellulose-r49', 'blown-cellulose-r60', 'blown-fiberglass-r49',
            'spray-foam-closed-cell', 'spray-foam-open-cell', 'rigid-foam-xps-r10', 'rigid-foam-polyiso-r13',
          ])
          .optional(),
        includeWeepScreed: z.boolean().optional(),
        gradeClearanceIn: z.number().min(0).max(24).optional(),
        gradeProfile: z.array(z.object({ u: z.number(), bottomYM: z.number() })).optional(),
        isRetainingWall: z.boolean().optional(),
        tileMaterial: TileMaterial.optional(),
        tileSize: z.enum(['12x12', '12x24', '18x18', '24x24', '6x24-plank', '8x48-plank', 'subway-3x6', 'subway-4x12', 'hex-1', 'hex-2', 'penny', 'mosaic-1x1', 'mosaic-2x2']).optional(),
        tileAreaKind: z.enum(['floor', 'shower-surround', 'tub-surround', 'shower-floor', 'backsplash', 'niche', 'accent-wall', 'hearth', 'pool-waterline']).optional(),
        tilePattern: z.enum(['straight-stack', 'brick-offset', 'diagonal', 'herringbone', 'chevron', 'versailles']).optional(),
        groutKind: z.enum(['sanded', 'unsanded', 'epoxy']).optional(),
        includeBackerBoard: z.boolean().optional(),
        includeWaterproofing: z.boolean().optional(),
        panelingKind: WallPanelingKind.optional(),
        plasterKind: PlasterKind.optional(),
        trimPackage: TrimPackageKind.optional(),
        customRecipeId: z.string().optional(),
        recipeOverride: z.record(z.string(), z.unknown()).optional(),
      },
      annotations: { destructiveHint: false, idempotentHint: false },
    },
    {
      name: 'surfaces_apply_floor_finish',
      title: 'Apply floor, tiling, decking, or architectural ceiling job to a room',
      description: 'Create a flooring, tiling, exterior decking/patio, or architectural ceiling (ACT drop grid, wood plank, tin tile) finish job for a room polygon, with optional interior trim package via includeTrimPackage.',
      runsIn: 'operation',
      input: {
        levelId: z.string().optional(),
        roomId: z.string().optional(),
        name: z.string().optional(),
        roomName: z.string().default('Living Room'),
        roomKind: RoomKind.default('living'),
        polygon: z.array(Vec2).min(3).default([[0, 0], [4, 0], [4, 4], [0, 4]]),
        elevationY: z.number().min(-5).max(20).optional(),
        ceilingHeightM: z.number().min(1.5).max(8).optional(),
        explicitAreaSqft: z.number().min(0).optional(),
        colorHex: z.string().optional(),
        jobDomain: z.enum(['flooring', 'tiling', 'decking', 'ceiling']).default('flooring'),
        flooringKind: FlooringKind.default('solid-hardwood'),
        installMethod: z.enum(['nail-down', 'glue-down', 'float', 'click-lock', 'stretch', 'thinset', 'coat']).optional(),
        flooringPattern: z.enum(['straight', 'diagonal', 'chevron', 'herringbone']).default('straight'),
        needsLeveling: z.boolean().optional(),
        substrateWood: z.boolean().optional(),
        substrateConcrete: z.boolean().optional(),
        tileMaterial: TileMaterial.default('porcelain'),
        tileSize: z.enum(['12x12', '12x24', '18x18', '24x24', '6x24-plank', '8x48-plank', 'subway-3x6', 'subway-4x12', 'hex-1', 'hex-2', 'penny', 'mosaic-1x1', 'mosaic-2x2']).default('12x24'),
        tileAreaKind: z.enum(['floor', 'shower-surround', 'tub-surround', 'shower-floor', 'backsplash', 'niche', 'accent-wall', 'hearth', 'pool-waterline']).default('floor'),
        tilePattern: z.enum(['straight-stack', 'brick-offset', 'diagonal', 'herringbone', 'chevron', 'versailles']).default('brick-offset'),
        groutKind: z.enum(['sanded', 'unsanded', 'epoxy']).default('sanded'),
        deckingKind: DeckingKind.default('composite-trex'),
        includeBackerBoard: z
          .boolean()
          .optional()
          .describe('Include cement backer board / uncoupling substrate (defaults to false for pool-waterline, true otherwise).'),
        includeWaterproofing: z
          .boolean()
          .optional()
          .describe('Include wet-area waterproofing membrane (defaults to true for wet tile areas/pools, false otherwise).'),
        includeVaporBarrier: z.boolean().optional(),
        includeCeilingDrywall: z
          .boolean()
          .optional()
          .describe('Include ceiling surface (defaults to false for exterior decking, true for interior rooms/ceilings).'),
        ceilingSystem: CeilingSystemKind.optional().describe('Ceiling system (defaults to act-drop-2x2 for non-garage ceiling jobs, drywall-flat otherwise).'),
        ceilingDrywallBoard: DrywallBoard.optional(),
        ceilingPaintFinish: PaintFinish.optional(),
        includeTrimPackage: z.boolean().default(false),
        trimPackage: TrimPackageKind.default('craftsman-square'),
        customRecipeId: z.string().optional(),
        recipeOverride: z.record(z.string(), z.unknown()).optional(),
      },
      annotations: { destructiveHint: false, idempotentHint: false },
    },
    {
      name: 'surfaces_apply_roof_finish',
      title: 'Apply roof surface, soffit/fascia & decking job',
      description: 'Place a roofing surface job (asphalt shingles, standing seam metal, clay/concrete tile, slate, TPO/EPDM flat, cedar shake) with pitch multiplier, underlayment, ice shield, vented soffit/fascia, and ridge vent.',
      runsIn: 'operation',
      input: {
        levelId: z.string().optional(),
        hostRoofId: z.string().optional(),
        name: z.string().optional(),
        position: Vec3.optional().describe('Roof anchor [x, y, z] in meters (inherits hostRoofId position when omitted).'),
        rotation: z.number().optional().describe('Roof yaw rotation in radians (inherits hostRoofId yaw when omitted).'),
        roofType: z.enum(['flat', 'shed', 'gable', 'hip', 'dutch', 'mansard', 'conical']).optional(),
        widthM: z.number().min(0.5).max(80).optional(),
        depthM: z.number().min(0.5).max(80).optional(),
        pitchDeg: z.number().min(0).max(60).optional(),
        roofingKind: RoofingKind.default('asphalt-architectural'),
        underlaymentKind: z.enum(['synthetic', 'felt-15', 'felt-30', 'high-temp-ice-water']).optional(),
        nailPattern: z.enum(['standard-4', 'high-wind-6']).optional(),
        includeRoofSheathing: z.boolean().default(true),
        roofSheathingKind: SheathingKind.optional(),
        includeSoffitFascia: z
          .boolean()
          .optional()
          .describe('Include vented soffit & fascia perimeter system (defaults to false for flat roofs, true for pitched roofs).'),
        soffitFasciaKind: SoffitFasciaKind.default('vinyl-vented-soffit'),
        includeIceShield: z.boolean().default(true),
        includeDripEdge: z.boolean().optional(),
        includeRidgeVent: z.boolean().optional(),
        hasSoffitIntake: z.boolean().optional(),
        pipeBoots: z.number().int().min(0).max(30).default(2),
        colorHex: z.string().optional(),
        customRecipeId: z.string().optional(),
        recipeOverride: z.record(z.string(), z.unknown()).optional(),
      },
      annotations: { destructiveHint: false, idempotentHint: false },
    },
    {
      name: 'surfaces_place_counter_slab',
      title: 'Place 3D granite, marble, quartz, or stone slab countertop',
      description: 'Place a 3D granite, Carrara/Calacatta marble, quartz, quartzite, soapstone, or butcher-block countertop/island/vanity/hearth with raw slab yield, edge profile, cutouts, corbels, and sealer.',
      runsIn: 'operation',
      input: {
        levelId: z.string().optional(),
        name: z.string().optional(),
        position: Vec3.default([0, 0.914, 0]),
        rotation: z.number().default(0),
        roomName: z.string().default('Kitchen'),
        application: z.enum(['kitchen-counter', 'island', 'vanity', 'full-backsplash', 'hearth', 'bar-top']).default('kitchen-counter'),
        slabKind: StoneSlabKind.default('granite-polished'),
        thicknessCm: z.union([z.literal(2), z.literal(3)]).default(3),
        lengthM: z.number().min(0.4).max(12).default(2.44),
        depthM: z.number().min(0.3).max(3).default(0.65),
        edgeProfile: z.enum(['eased', 'bullnose', 'bevel', 'ogee', 'mitered-waterfall']).default('eased'),
        cutoutCount: z.number().int().min(0).max(6).optional(),
        overhangIn: z.number().min(0).max(24).default(1.5),
        hasSupportBrackets: z.boolean().default(true),
        sealed: z.boolean().default(true),
        includeBacksplash: z.boolean().optional(),
        colorHex: z.string().optional(),
        customRecipeId: z.string().optional(),
        recipeOverride: z.record(z.string(), z.unknown()).optional(),
      },
      annotations: { destructiveHint: false, idempotentHint: false },
    },
    {
      name: 'surfaces_define_recipe',
      title: 'Define or customize a declarative surface job material recipe',
      description:
        'Register or update a custom `SurfaceJobRecipe` (ordered layers + parametric material formula rules) on the scene `surfaces:assembly` node so custom jobs compute exact material takeoffs automatically.',
      runsIn: 'operation',
      input: {
        levelId: z.string().optional(),
        recipeId: SafeRecipeIdentifier,
        domain: z.enum(['drywall', 'paint', 'insulation', 'sheathing', 'siding', 'stone-veneer', 'stone-slab', 'flooring', 'tiling', 'roofing', 'wall-paneling', 'plaster', 'ceiling', 'decking', 'trim']),
        substrate: z.enum(['wall-interior', 'wall-exterior', 'wall-cavity', 'ceiling', 'attic', 'floor', 'subfloor', 'roof', 'countertop', 'backsplash', 'wet-wall', 'hearth', 'rim-joist', 'crawlspace', 'deck', 'soffit-fascia', 'trim']).default('wall-interior'),
        label: z.string().trim().min(1),
        description: z.string().default('Custom surface job recipe'),
        defaultWastePct: z.number().min(0).max(50).default(10),
        rules: z.array(MaterialRuleInput).min(1),
      },
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    {
      name: 'surfaces_place_site_grade',
      title: 'Place sloped site grade, contoured hillside terrain, drainage swale, or sloped driveway',
      description:
        'Create a 3D contoured surfaces:site-grade mesh from a lot/region polygon and either elevation contour stations (slopeProfile along slopeAxis), uniform slopePct + slopeDirectionDeg, local spot elevations, and/or flat building pad cutouts. Evaluates sloped area, earth volume (cu yd), and IRC R401.3 drainage compliance.',
      runsIn: 'operation',
      input: {
        levelId: z.string().optional(),
        name: z.string().optional(),
        polygon: z.array(Vec2).min(3),
        surfaceKind: z
          .enum([
            'native-hillside',
            'turf-lawn',
            'decomposed-granite',
            'gravel-drainage',
            'concrete-swale',
            'topcast-driveway',
            'mulch-planter',
            'exposed-earth-cut',
          ])
          .default('native-hillside'),
        colorHex: z.string().optional(),
        slopeAxis: z.enum(['z', 'x']).default('z'),
        slopeProfile: z.array(z.object({ axisCoord: z.number(), elevationY: z.number() })).optional(),
        slopePct: z.number().min(-100).max(100).default(5),
        slopeDirectionDeg: z.number().min(-180).max(360).default(-90),
        originElevationY: z.number().default(0),
        elevationPoints: z.array(z.object({ x: z.number(), z: z.number(), elevationY: z.number() })).optional(),
        flatPads: z
          .array(
            z.object({
              minX: z.number(),
              maxX: z.number(),
              minZ: z.number(),
              maxZ: z.number(),
              elevationY: z.number(),
              blendM: z.number().min(0.05).max(10).default(0.75),
            }),
          )
          .optional(),
        baseDatumY: z.number().default(-1.0),
        gridResolutionM: z.number().min(0.35).max(3.0).default(0.85),
        includeSkirt: z.boolean().default(true),
        showContours: z.boolean().default(false),
        contourIntervalM: z.number().min(0.15).max(5.0).default(0.6096),
        drainageAwayFromFoundation: z.boolean().default(true),
        hasApprovedSwale: z.boolean().default(false),
        hasRetainingWall: z.boolean().default(false),
      },
      annotations: { destructiveHint: false, idempotentHint: false },
    },
    {
      name: 'surfaces_generate_schedule',
      title: 'Generate finish schedule, insulation envelope & consolidated priced BOM',
      description: 'Compute room-by-room finish schedule, insulation R-values, roof & countertop takeoffs, and full 15-domain priced BOM + CSV export.',
      runsIn: 'operation',
      input: {
        climateZone: ClimateZone.optional(),
        laborRateUsd: z.number().min(20).max(300).default(65),
        materialMarkupPct: z.number().min(0).max(100).default(0),
        salesTaxPct: z.number().min(0).max(25).default(0),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    },
    {
      name: 'surfaces_audit_code',
      title: 'Audit scene surfaces for IRC, GA-214, IECC, TCNA, NWFA, NSI & SSPC compliance',
      description:
        'Check drywall fire/moisture ratings, paint sheens, IECC insulation & vapor barriers, sheathing/WRB/weep screeds, tile waterproofing & backer boards, granite/marble overhang corbels & sealers, and roof pitch/ice shield/ventilation.',
      runsIn: 'operation',
      input: {
        climateZone: ClimateZone.optional(),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    },
  ],
}
