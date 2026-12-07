# Pascal Plugin Surfaces (`@kruschdev/pascal-plugin-surfaces`)

[![License: MIT](https://img.shields.io/badge/License-MIT-sky.svg)](./LICENSE)
[![Pascal Plugin API v1](https://img.shields.io/badge/Pascal_Plugin_API-v1-38bdf8.svg)](https://github.com/pascalorg/editor)
[![Kernel](https://img.shields.io/badge/Kernel-%40kruschdev%2Fpascal--mep--kernel-a78bfa.svg)](https://github.com/kruschdev/pascal-mep-kernel)
[![3D CAD Models](https://img.shields.io/badge/MIT_3D_CAD_Models-60_.glb-10b981.svg)](./docs/CAD-CATALOG.md)
[![Tests](https://img.shields.io/badge/Tests-137%2F137_Passing-22c55e.svg)](./src/__tests__)

An open-source, MIT-licensed **Architectural Surfaces, Finishes, Automated Contractor Paint Maps, IECC Insulation, Sloped Site Grading, and Declarative Job-Material Recipe** plugin for [Pascal Editor](https://github.com/pascalorg/editor).

I built `@kruschdev/pascal-plugin-surfaces` (`pluginId: 'krusch:surfaces'`) on top of [`@kruschdev/pascal-mep-kernel`](https://github.com/kruschdev/pascal-mep-kernel) by porting the deterministic estimating formulas, material catalogs, and building-code guardrails from Rough-In (`boardwise`, `brushwise`, `climacore`, `floorwise`, `frameup`, `ridgeline`, `stoneset`, `tileset`, and `roughin`). Every surface job automatically resolves exact material quantities, waste factors, fasteners, primers, sealers, flashing, labor hours, and IRC / GA-214 / IECC / TCNA / NWFA / NSI / SSPC / AWI / ASTM C635 code compliance directly from the live 3D scene with zero cloud dependencies and strict runtime boundary isolation across all 6 subpath exports.

> [!NOTE]
> **Verification Status (`v0.6.0`):** Verified with `137 / 137` deterministic tests (`21,412` assertions across `21` suites), `5 / 5` entry boundary purity gates, `60 / 60` procedural binary `.glb` CAD models + `7` stepped multi-layer cutaway assemblies with `0` NaN vertices (plus `28` parametric SolidCraft B-Rep `.glb` + `.step` relief swatches), `0` TypeScript errors, `0` hand-rolled boilerplate findings, live verification inside Pascal Editor on Aymeric House (`258` evaluated jobs, `0` errors) plus open-source Pascal Community Homes (`0` errors / `0` warnings), and clean adversarial convergence audits.

## Walkthrough Video & Visual Showcase (Recorded Live in Pascal Editor)

![Pascal Plugin Surfaces v0.2.0 Social Preview: Live Pascal Editor Auto-Populate & Exterior Swaps, Clickable 3D Walls & Sloped Topcast Concrete Driveways, and Interactive Stepped 6-Layer Cutaway](https://github.com/kruschdev/pascal-plugin-surfaces/releases/download/v0.2.0/social-preview.png)

![Live Walkthrough Highlight Loop: 1-Click Auto-Populate, Clickable Drywall/Stucco/Concrete Layers & Prices, Live Exterior Swaps, Layer-Peel Toggles, Sloped Topcast Concrete Driveways, 7 Stepped 3D Cutaways, and SolidCraft B-Rep CAD Export](https://github.com/kruschdev/pascal-plugin-surfaces/releases/download/v0.2.0/demo-walkthrough.gif)

**[Watch Full 720p HD Narrated X Launch Walkthrough (`v0.2.0` Release Asset, 1m 50s)](https://github.com/kruschdev/pascal-plugin-surfaces/releases/download/v0.2.0/pascal-surfaces-x-launch.mp4)**

## What Is New in `v0.6.0`

- **Automated Contractor Paint Maps & Commercial Pack Optimization (`./surfaces`):** Added pure framework-free `compileContractorPaintMap`, `computePaintPackBreakdown`, `normalizeHexColor`, `computeHexLrv`, and `DEFAULT_CONTRACTOR_PAINT_SWATCHES` (`PT-01..PT-07`). Automatically deducts door and window openings per wall face, isolates wet rooms (`PT-03` mildew-resistant satin + stain-blocking primer), upgrades vaulted ceilings (`GA-214 Level 5` skim + slope area multiplier + focal `PT-02` feature wall), disambiguates custom room `surfaces:wall-finish` hex overrides by sheen and wet/dry substrate, and rounds exact gallons into cost-optimal commercial `5-gal` pails and `1-gal` cans.

## What Was Added in `v0.2.0` - `v0.5.0`

- **Sloped Site Grading & Topcast Concrete Driveways (`surfaces:site-grade`):** Model contoured hillside parcels, `topcast-driveway` slabs (`$16/sqft` with procedural 6-ft saw-cut paving joints), `concrete-swale`, `turf-lawn`, `decomposed-granite`, and `flatPads` with automatic earthwork cut/fill `cu yd` volume, IRC R401.3 5% drainage audits, BOM rollup, and sloped exterior wall `gradeProfile` bottom-trimming via the 9th MCP tool (`surfaces_place_site_grade`).
- **Architectural Poured Concrete & Procedural Formwork Textures:** Added `'architectural-concrete'` siding (`sd-arch-concrete` recipe) with 128x128 world-meter procedural formwork seam/tie-cone albedo + bump maps and concrete retaining-wall IRC cladding exemptions.
- **Blueprint Finish-Schedule Resolver (`blueprint-resolver.ts`):** Resolves room finish specs, fixture-aware wet surrounds, and per-building envelopes directly from `@kruschdev/pascal-plugin-blueprints` metadata.
- **Persistent Layer-Peel Toggles & Clickable Per-Layer Inspection:** Peel any of the 15 surface domains plus `Site Grade` directly off the 3D scene with persistent state, and click any wall, floor, roof, or sloped driveway node to inspect opening-deducted square footage, code compliance, and exact per-layer material + installed costs.

![Live Pascal Editor: Aymeric House Auto-Populated with 1:1 Textured HardiePlank Siding, Punched Door & Window Cutouts, and Open Swimming Pool Framed by Bullnose Travertine Coping & Glass Mosaic Waterline Tile ($200,623.15 / 258 Jobs)](https://github.com/kruschdev/pascal-plugin-surfaces/releases/download/v0.1.0/live-pascal-hardieplank-pool.png)

![Live Pascal Editor Split-Screen: Instant Exterior Swap from HardiePlank to Clay Brick Veneer Recalculating Live Priced BOM to $227,352.50 (+$26,729) Beside the 3D House](https://github.com/kruschdev/pascal-plugin-surfaces/releases/download/v0.1.0/live-pascal-brick-bom-swap.png)

![Live Pascal Editor Split-Screen: Interactive 6-Layer Exterior Wall 3D Assembly Cutaway Rendered Beside the 3D House](https://github.com/kruschdev/pascal-plugin-surfaces/releases/download/v0.1.0/live-pascal-3d-cutaway.png)

![7 Stepped Multi-Layer 3D Architectural Cutaway Assemblies: Exterior Wall, Stone Veneer Wall, TCNA Wet Shower, Floor Stack, Attic Roof Stack, ACT Ceiling Plenum, and Composite Deck Stack](https://github.com/kruschdev/pascal-plugin-surfaces/releases/download/v0.1.0/demo-surfaces-cutaway.png)

![60 Clean-Room MIT Procedural Architectural Surface CAD Models (.glb) Across All 15 Surface Domains](https://github.com/kruschdev/pascal-plugin-surfaces/releases/download/v0.1.0/cad-material-catalog.png)

![28 Watertight Parametric SolidCraft B-Rep Surface Relief Swatches Mapped 1:1 to Real Manufacturer SKUs](https://github.com/kruschdev/pascal-plugin-surfaces/releases/download/v0.1.0/cad-brep-contact-sheet.png)

## All 15 Covered Surface & Envelope Domains

| # | Domain | Supported Materials, Finishes & Variants | Auto-Computed Job Materials |
|---|---|---|---|
| 1 | **Drywall & GA-214 Finishes (`0-5`)** | 1/2" regular, mold-resistant green/purple board (IRC R702.3.7), 5/8" Type X fire-rated double-layer (IRC R302.6), 5/8" ceiling sag-resistant (24" OC), QuietRock soundproof, abuse-resistant; 6 textures (`smooth`, `orange-peel`, `knockdown`, `skip-trowel`, `popcorn`, `level-5-skim`) | 4x8 / 4x10 / 4x12 sheets, screws scaled by stud spacing (`16" OC` / `24" OC`), paper/mesh joint tape, GA-214 finish-level-scaled joint compound (`0.16 lbs/sqft` @ L4), 8 ft corner bead, acoustic sealant |
| 2 | **Paint & Coatings** | 10 types (interior latex, exterior acrylic, trim enamel, PVA/stain-block/masonry primers, 2-part epoxy, wood stain, elastomeric stucco, mineral limewash); 6 sheens (`flat`, `matte`, `eggshell`, `satin`, `semi-gloss`, `high-gloss`); 3 quality tiers | Primer gallons, sheen-calibrated topcoat gallons x coats, trim enamel, door paint, caulk, tape, drop cloths, nap-matched rollers, brushes, sandpaper |
| 3 | **Insulation & Air Sealing (IECC)** | Fiberglass batts (`R-13`/`R-19`/`R-21`/`R-30`, 15" & 23" widths auto-matched to `structural:assembly`), Rockwool thermal & interior Safe'n'Sound acoustic batts, blown-in attic cellulose/fiberglass (`R-38`/`R-49`/`R-60`), closed/open-cell spray foam, continuous exterior XPS/Polyiso foam | Cavity batts/bundles, blown-in bags, eave rafter baffles, spray foam board-feet kits, sill sealer, window/door low-expansion foam, exterior electrical box gaskets, vapor barrier rot-trap audits |
| 4 | **Sheathing & WRB** | OSB (`7/16"`, `1/2"`, `5/8"` roof, `23/32"` T&G subfloor), CDX plywood, ZIP System integrated WRB & ZIP-R insulated sheathing, DensGlass exterior | 4x8 sheets, 8d ring-shank nails, subfloor adhesive & screws, roof H-clips, Tyvek HomeWrap rolls, seam tape, cap nails, window/door flashing tape |
| 5 | **Exterior Siding & Cladding** | Fiber-cement lap (HardiePlank), vinyl lap, Western Red Cedar bevel lap, vertical board and batten, LP SmartSide engineered wood, 3-coat stucco, 24-ga standing seam metal wall, clay brick veneer, architectural poured concrete formwork | Boards/squares/panels/bricks/concrete + waste, starter strips, J-channel or exterior casing trim, corner posts, frieze board, Z-flashing, roof-to-wall kick-out flashing, siding nails, exterior caulk |
| 6 | **Stone Veneer & Masonry** | Manufactured stone veneer (MSV), natural thin stone, full-bed stone, thin brick, modular clay brick, split-face architectural CMU | Stone flats + wall-height-scaled corners, 2-layer Grade D building paper (IRC R703.8.2), 2.5 lb self-furring metal lath + fasteners, Type S / polymer-modified mortar, base weep screed, penetrating sealer |
| 7 | **Granite, Marble & Stone Slabs** | Polished/honed/leathered granite, Carrara/Calacatta/Emperador marble, engineered quartz, natural quartzite, soapstone, butcher block, architectural concrete, sintered porcelain | Net & gross slab sqft (15% waste, 20% marble book-match), raw slab yield (`~55 sf/slab`), CNC edge profiles (`eased`, `bullnose`, `bevel`, `ogee`, `mitered-waterfall`), cutouts, 2cm substrate plywood, concealed steel overhang corbels (`>6"` marble / `>10"` granite), food-safe sealer |
| 8 | **Flooring** | Solid & engineered hardwood, 20-mil rigid-core LVP click-lock, laminate, carpet + 8 lb pad, natural stone floor, polished concrete, 2-part epoxy garage floor, cork, bamboo | Pattern-scaled boxes/sqyd (`straight` 1.0x, `diagonal` 1.5x, `chevron` 1.8x, `herringbone` 2.0x), underlayment/vapor barrier, cleats/adhesive, self-leveler, doorway transitions, baseboard & shoe molding |
| 9 | **Tiling, Waterproofing & Pool Surfaces** | 9 tile materials (porcelain, ceramic, marble, granite, travertine, slate, glass mosaic, zellige, terrazzo) across 13 tile formats (`12x12` through `24x24`, planks, subway, hex, penny, mosaics), plus hollow swimming pool travertine coping, glass mosaic waterline tile, and quartz/pebble basin plaster (`tiling:pool-surfaces`) | Size-calibrated thinset mortar, sanded/unsanded/epoxy grout, cement backer board + screws (wood subfloor), wet-area waterproofing membrane (TCNA B412 / P601), pool plaster & coping stones, leveling spacers, Schluter metal edge trim, silicone, stone sealer |
| 10 | **Roofing** | 3-tab, architectural, and designer asphalt shingles, 24-ga standing-seam & corrugated metal, clay/concrete tile, natural slate, 60-mil TPO/EPDM flat membranes, cedar shake | 7-type canonical pitched roof area, squares & bundles, synthetic/felt underlayment, Zone 5+ ice & water shield, drip edge, ridge/hip cap, balanced IRC R806 ridge vent (horizontal ridges only), step/valley flashing, plumbing pipe boots, coil nails |
| 11 | **Wall Paneling & Wallcoverings** | Primed MDF & knotty pine shiplap, beadboard wainscoting, felt-backed acoustic oak wood slat panels, 0.090" sanitary FRP fiberglass panels, Type II commercial vinyl & natural grasscloth wallpaper | Panel packs/sheets/rolls + pattern/cut waste, 18-ga brad nails, FRP trowel adhesive & PVC divider/corner moldings, wallcovering primer & paste, cap trim |
| 12 | **Specialty Plasters & Microcement** | Hand-troweled Venetian lime plaster, waterproof Moroccan hydraulic-lime Tadelakt, 2-part seamless microcement, mineral Roman clay, 2-coat gypsum veneer plaster | Quartz-grit bonding primer, alkali-resistant fiberglass mesh, base & finish plaster/microcement coats, 2K matte polyurethane / olive-soap waterproof sealers |
| 13 | **Architectural Ceilings** | 2x2 & 2x4 mineral-fiber ACT suspended drop ceilings (NRC 0.55-0.70), 1x6 T&G Western Red Cedar & knotty pine wood plank ceilings, 2x2 embossed pressed-tin steel tiles, exposed-deck dryfall spray | Acoustic tiles, 15/16" T-bar main runners & cross tees (ASTM C635), perimeter wall angle, 12-ga hanger wire, wood planks/tin tiles, crown/cornice molding, dryfall coating |
| 14 | **Decking, Patio, Site Grade & Soffit/Fascia** | Capped composite grooved decking (Trex-class), pressure-treated pine, cedar & Brazilian Ipe decking, 2cm exterior porcelain & concrete patio pavers, 60-mil walkable PVC deck membrane, vented vinyl/aluminum/HardieSoffit & fascia, sloped `surfaces:site-grade` Topcast concrete driveways, concrete swales & contoured hillside grading | Deck boards/pavers + waste, stainless hidden clips / 316 screws, butyl joist flashing tape, polymeric joint sand, continuous vented eave soffit (IRC R806.2), 6" fascia wrap & F/J-channel, sloped driveway sqft & earthwork `cu yd` + IRC R401.3 5% drainage checks |
| 15 | **Interior Trim & Molding** | Builder colonial, Craftsman square, modern minimal, and luxury crown/wainscot interior trim packages | 5-1/4" baseboard, 3-1/2" door/window casing, 5-1/4" crown molding, 3" chair rail & picture-frame trim, 16-ga finish nails, wood filler, urethane trim enamel |

## Declarative Job-Driven Material Recipe Engine

Every surface job defines its required materials declaratively through [`SurfaceJobRecipe`](./src/surfaces/recipes.ts):

1. **Material SKU Catalog (`src/surfaces/catalog.ts`)**: 237 purchasable SKUs across 45 built-in recipes with coverage rates, packaging units, unit material prices, labor production rates, and PBR render metadata.
2. **Parametric `MaterialRule` Drivers**: Each rule maps a SKU to a geometric driver (`net-area-sqft`, `pitched-roof-sqft`, `perimeter-lf`, `opening-count`, `opening-perimeter-lf`, `corner-count`, `edge-lf`, `cutout-count`, `eave-lf`, `rake-lf`, `ridge-lf`, `ridge-hip-lf`, `valley-lf`, `wall-flashing-lf`, `eave-bay-count`, `exterior-box-count`, `overhang-edge-lf`, `parent-rule-qty`, `fixed`) with conditional predicates (`when`) and waste/layer/pattern modifiers.
3. **Custom Recipes & Per-Node Overrides**: Attach a `recipeOverride` on any surface node to swap SKUs, adjust coverage or waste, disable optional items, or append extra materials. Author new recipes live in the **Job Material Recipes** tab (with the interactive **Live Recipe Sandbox**) or via the `surfaces_define_recipe` MCP tool, and bind them with `customRecipeId` on any wall, floor, roof, or countertop node.

## Cross-Trade Coordination (5-Plugin Ecosystem)

- **Structural (`@kruschdev/pascal-plugin-structural`)**: Reads `structural:assembly` (`studSpacingIn`, `studSize`) to auto-match 15" vs 23" insulation batts, enforce 5/8" sag-resistant ceiling drywall on 24" OC framing (`IRC Table R702.3.5`), and verify IECC wall R-values.
- **Plumbing (`@kruschdev/pascal-plugin-plumbing`)**: Counts `plumbing:pipe-run` DWV vent stacks across the building to size and audit total roof pipe boot flashings (`IRC R903.2`).
- **HVAC (`@kruschdev/pascal-plugin-hvac`)**: `@kruschdev/pascal-plugin-surfaces` is the authoritative owner of whole-building IECC insulation & vapor control, while `pascal-plugin-hvac` defaults `includeInsulation: false` so combined BOMs never double-count insulation.
- **Electrical (`@kruschdev/pascal-plugin-electrical`)**: Reads exterior wall `electrical:device` boxes to include foam air-sealing box gaskets in the thermal envelope takeoff.

## 3D CAD Catalog, Punched Openings & Cutaway Viewer

- **Punched 3D Wall Openings & Trim Geometry**: Door and window cutouts are punched directly through drywall, paint, sheathing, siding, paneling, plaster, and stone veneer 3D skins using disjoint clockwise Three.js `Shape` holes (`resolveDisjointWallHoles`), exterior base drip edges / stone veneer weep screeds split automatically around doorways (`computeBaseTrimSpans`), and `jobDomain: 'trim'` generates dedicated baseboard, crown, chair rail, and opening casing geometry.
- **7 Stepped Multi-Layer Cutaway Assemblies**: Interactive WebGL cutaway viewer inside `SurfacesScheduleView` (`exterior-wall`, `stone-veneer-wall`, `wet-shower-wall`, `floor-tile-stack`, `roof-attic-stack`, `act-ceiling-plenum`, `exterior-deck-stack`) with dynamic horizontal/vertical camera framing, drag orbit, `ResizeObserver`, and full GPU disposal.
- **60 Clean-Room MIT 3D CAD Models**: Exportable to binary `.glb` via `bun run export:cad` into `assets/cad/*.glb` (plus 28 watertight parametric SolidCraft B-rep swatches in `assets/cad/brep/`).

| Category | Count | Included Highlights |
|---|---|---|
| **Drywall & Paint** | 6 | 1/2" Regular w/ Punched Window Opening, Mold-Resistant Greenboard, 5/8" Type X Fire-Rated, Eggshell, Satin, High-Gloss Accent |
| **Sheathing & Insulation** | 4 | 7/16" OSB, ZIP System Integrated WRB, 1/2" CDX Plywood, IECC R-21 + Continuous XPS Foam Cutaway |
| **Exterior Siding** | 5 | HardiePlank Fiber-Cement Lap, Vinyl Lap, Cedar Bevel Lap, Board and Batten, 24-Ga Standing Seam Metal Wall |
| **Stone Veneer & Masonry** | 4 | Manufactured Stone Veneer + Weep Screed, Natural Thin Stone, Clay Brick Veneer, Split-Face CMU |
| **Granite, Marble & Stone Slabs** | 7 | Polished/Honed/Leathered Granite, Carrara Vanity, Calacatta Gold Mitered Waterfall Island, Dark Emperador Hearth, Quartz |
| **Flooring & Tiling** | 9 | Solid Oak Hardwood, LVP, Carpet, Travertine, Epoxy Garage, 12x24 Porcelain, Carrara Marble Tile, Slate, Glass Mosaic |
| **Roofing** | 5 | Architectural Asphalt Gable, 24-Ga Standing Seam Metal, Clay Tile Hip, Natural Slate Shed, 60-Mil TPO Flat |
| **Wall Paneling & Wallcoverings** | 4 | Primed MDF Nickel-Gap Shiplap, Felt-Backed Acoustic Oak Wood Slat, 0.090" Sanitary FRP Wet Wall, Natural Grasscloth |
| **Specialty Plasters & Microcement** | 3 | Venetian Lime Plaster, Waterproof Moroccan Tadelakt, 2-Part Seamless Architectural Microcement |
| **Architectural Ceilings** | 3 | 2x2 Mineral-Fiber ACT Drop Grid, 1x6 Western Red Cedar T&G Plank, 2x2 Embossed Pressed-Tin Steel |
| **Exterior Decking & Hardscape** | 3 | Capped Composite Grooved Decking, Brazilian Ipe Hardwood Decking, 2cm Exterior Porcelain Patio Paver |
| **Multi-Layer Cutaways** | 7 | Exterior Wall, Stone Veneer Wall, Wet Shower Tile, Floor Stack, Roof & Attic Stack, ACT Ceiling Plenum, Exterior Deck Stack |

## Installation & Subpath Exports

```bash
bun add @kruschdev/pascal-plugin-surfaces
```

| Subpath | Purpose | Runtime Constraints |
|---|---|---|
| `@kruschdev/pascal-plugin-surfaces` | Full Pascal Editor plugin (6 `surfaces:*` node kinds), left-rail panel, 7-tab schedule/recipe/cutaway view, inspector card, chat cards | Browser + `@pascal-app/editor` |
| `@kruschdev/pascal-plugin-surfaces/render` | Read-only 3D/2D node renderer manifest (`surfacesRenderPlugin`, 6 node kinds) | Zero `@pascal-app/editor` or `next` |
| `@kruschdev/pascal-plugin-surfaces/surfaces` | Pure 15-domain recipe engine (45 recipes, 237 SKUs), automated contractor paint maps (`compileContractorPaintMap`, `computePaintPackBreakdown`), Rough-In calculators, anatomy adapter, civil/site-grade earthwork, audit, schedule, and BOM + CSV | Zero React, Three.js, `@pascal-app/*`, or `node:*` |
| `@kruschdev/pascal-plugin-surfaces/cad` | 60 procedural MIT Three.js CAD builders + 7 stepped cutaway models + fresh-per-build PBR pool | Zero React or `@pascal-app/*` |
| `@kruschdev/pascal-plugin-surfaces/agent-tools` | 9 Zod tool declarations for Pascal AI Chat & MCP | Zero React, Three.js, `@pascal-app/editor`, or `node:*` |
| `@kruschdev/pascal-plugin-surfaces/agent-operations` | Pure headless scene operations returning `{ result, changes }` | Zero React, Three.js, `@pascal-app/editor`, or `node:*` |

## Host Registration Example

```ts
import { extendPluginDiscovery } from '@pascal-app/core'
import {
  registerEditorHostPanel,
  registerEditorHostView,
  registerPluginChatExtension,
} from '@pascal-app/editor'
import {
  surfacesChatExtension,
  surfacesHostPanel,
  surfacesPlugin,
  surfacesScheduleView,
} from '@kruschdev/pascal-plugin-surfaces'

extendPluginDiscovery([surfacesPlugin])
registerEditorHostPanel(surfacesHostPanel)
registerEditorHostView(surfacesScheduleView)
registerPluginChatExtension(surfacesChatExtension)
```

## Reference Documentation

- [Architecture & Entrypoint Purity](docs/ARCHITECTURE.md)
- [Declarative Job Material Recipe Reference](docs/RECIPES-REFERENCE.md)
- [Building Code & Trade Standards Reference](docs/CODES-REFERENCE.md)
- [MCP Agent Tools Reference](docs/AGENT-TOOLS.md)
- [60-Model MIT 3D CAD + 28 B-Rep Swatch Catalog](docs/CAD-CATALOG.md)

## Verification

```bash
bun install
bun run check       # tsc --noEmit && bun test src && bun run check:render && bun run build
bun run export:cad  # exports 60 binary .glb models into assets/cad/
```

> **Estimating and drafting aid, not stamped engineering.** Always verify insulation R-values, vapor retarder classes, structural sheathing schedules, fire separations, and local AHJ amendments with a licensed design professional or building official before construction.

## License

MIT. Created by [@kruschdev](https://github.com/kruschdev).
