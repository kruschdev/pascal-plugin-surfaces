# Clean-Room MIT 3D CAD Catalog (`@kruschdev/pascal-plugin-surfaces/cad`)

`SURFACES_CAD_CATALOG` (`src/cad/catalog.ts`) ships **60 procedural MIT Three.js models** across all 15 architectural surface domains, exportable to binary `.glb` via `bun run export:cad` and verified via studio WebGL thumbnails (`bun run render:cad-thumbs` -> `assets/cad-material-catalog.png`) and the 7-panel stepped cutaway showcase (`bun run render:cutaway` -> `assets/demo-surfaces-cutaway.png`):

- **Drywall & Paint (6)**: Regular 1/2" with punched window cutout, Mold-Resistant Greenboard, 5/8" Type X Fire-Rated, Eggshell Interior, Satin Wet-Room, High-Gloss Accent.
- **Sheathing & Insulation (4)**: 7/16" OSB, ZIP System Integrated WRB, 1/2" CDX Plywood, IECC R-21 + Continuous XPS Foam Wall Stack.
- **Exterior Siding (5)**: Fiber-Cement HardiePlank Lap, Vinyl Lap, Cedar Bevel Lap, Board and Batten, 24-Ga Standing Seam Metal Wall.
- **Stone Veneer & Masonry (4)**: Manufactured Stone Veneer + Weep Screed, Natural Thin Stone, Modular Clay Brick Veneer, Split-Face CMU.
- **Granite, Marble & Stone Slabs (7)**: Polished Granite + Backsplash, Honed Granite Island + Steel Corbels, Leathered Granite Bar Top, Carrara Marble Vanity, Calacatta Gold Mitered Waterfall Island, Dark Emperador Hearth, Engineered Quartz.
- **Flooring (5)**: 3/4" Solid Oak Hardwood, 20-Mil LVP Click-Lock, Plush Carpet, Honed Travertine Stone Floor, 2-Part Epoxy Garage Floor.
- **Tiling (4)**: Porcelain 12x24, Carrara Marble Tile, Cleft Slate Tile, Glass Mosaic Wet-Area Accent Wall.
- **Roofing (5)**: Architectural Asphalt Gable, 24-Ga Standing Seam Metal Gable, Clay Tile Hip, Natural Slate Shed, 60-Mil TPO Flat Membrane.
- **Wall Paneling & Wallcoverings (4)**: Primed MDF Nickel-Gap Shiplap, Felt-Backed Oak Acoustic Wood Slat, 0.090" Sanitary FRP Wet Wall, Natural Woven Sisal Grasscloth.
- **Specialty Plasters & Microcement (3)**: Hand-Troweled Venetian Lime Plaster, Moroccan Tadelakt Waterproof Shower Plaster, 2-Part Seamless Architectural Microcement.
- **Architectural Ceilings (3)**: 2x2 Mineral-Fiber ACT Drop Ceiling + T-Bar Grid, 1x6 Clear Western Red Cedar T&G Ceiling, 2x2 Embossed Pressed-Tin Steel Ceiling.
- **Exterior Decking & Hardscape (3)**: Capped Composite Grooved Deck Panel, Brazilian Ipe Ironwood Deck Panel, 2cm Exterior Porcelain Patio Paver Module.
- **Stepped Multi-Layer Assembly Cutaways (7)**: 6-Layer Exterior Wall, 8-Layer Adhered Stone Veneer Wall, 6-Layer TCNA Waterproofed Shower Wall, 4-Layer Subfloor + Finish Floor Stack, 5-Layer Ceiling + Blown-In Attic + Roof Stack, 4-Layer ACT Suspended Ceiling + Plenum Stack, 4-Layer Exterior Deck Joist + Tape + Composite Stack.

## Parametric SolidCraft B-Rep Physical-Relief & Insulation Catalog (`assets/cad/brep/`)

In addition to the 60 procedural Three.js models above, `assets/cad/brep/` ships **28 watertight parametric B-rep `.glb` + `.step` architectural surface and thermal-envelope swatches** (`607.1 KB` total across all 28 GLBs, verified via Three.js `GLTFLoader` + studio WebGL thumbnails in `assets/cad/brep/thumbnails/` and `assets/cad-brep-contact-sheet.png`), forged via `projects/solidcraft-glb-forge` (which also maps 38 real-world manufacturer SKUs 1:1 via `pascalSkuId` to `BUILTIN_SKU_LIST` in `src/surfaces/catalog.ts`):

- **Insulation & Thermal Envelope (4)**: `insulation-fiberglass-r19-bay-600`, `insulation-continuous-xps-r10-wall-600`, `insulation-closed-cell-spray-foam-600`, `insulation-attic-blown-cellulose-r49-600`.
- **Drywall & Interior Finishes (1)**: `drywall-ga214-l4-taped-seam-600`.
- **Exterior Siding (5)**: `siding-fiber-cement-lap-600`, `siding-board-and-batten-600`, `siding-cedar-shingle-shake-600`, `siding-corrugated-metal-600` (24-ga Galvalume R-Panel), `siding-wood-slat-rainscreen-600` (open-joint clear-cedar vertical slat rainscreen).
- **Stone Veneer & Masonry (5)**: `stone-veneer-stacked-ledge-600`, `stone-masonry-ashlar-600`, `stone-veneer-clay-brick-600`, `stone-masonry-cmu-splitface-600` (8" split-face architectural CMU block wall), `stone-masonry-river-cobble-600` (multi-depth river-rock cobble veneer).
- **Flooring & Tiling (6)**: `flooring-hardwood-tg-plank-600`, `flooring-herringbone-oak-600`, `flooring-chevron-walnut-600` (45-degree American walnut chevron parquet), `flooring-porcelain-tile-grid-600`, `flooring-terrazzo-hex-tile-600` (hexagonal Carrara marble mosaic + brushed brass trim), `tile-ceramic-subway-600`.
- **Roofing (4)**: `roof-standing-seam-metal-600`, `roof-architectural-shingle-600`, `roof-spanish-clay-barrel-tile-600` (terracotta Spanish Mission barrel arches over battens), `roof-natural-slate-shingle-600` (quarried cleft natural slate + copper eave drip).
- **Countertops (2)**: `slab-granite-bullnose-900`, `slab-calacatta-waterfall-island-900`.
- **Stepped Wall Cutaway (1)**: `cutaway-2x6-insulated-wall-600`.
