# Architecture (`@kruschdev/pascal-plugin-surfaces`)

`@kruschdev/pascal-plugin-surfaces` (`krusch:surfaces`) follows the Pascal Plugin API v1 entry-boundary contract (6 `surfaces:*` node kinds and 9 MCP agent tools) and layers on top of `@kruschdev/pascal-mep-kernel` (`^0.3.0`) without modifying the kernel or any sibling MEP plugin.

## Entrypoint Boundary Isolation (5/5 Purity Gates)

| Subpath | Module | Allowed Dependencies | Enforced Gate |
|---|---|---|---|
| `.` | `src/index.ts` | Core + Editor + React + Three + Kernel | Full Pascal Plugin API v1 (`surfacesPlugin`, `surfacesHostPanel`, `surfacesScheduleView`, `surfacesChatExtension`) |
| `./render` | `src/render.ts` | Core + Three + Zod | Zero `@pascal-app/editor` or `next` |
| `./surfaces` | `src/surfaces/index.ts` | `@kruschdev/pascal-mep-kernel` only | Zero `three`, `react`, `@pascal-app/*`, `next`, `node:*`, `bun:*` |
| `./cad` | `src/cad/index.ts` | `three` + `./surfaces/tables` + `./surfaces/site-grade` | Zero `react`, `@pascal-app/editor`, `next` |
| `./agent-tools` | `src/agent-tools.ts` | `zod` + `@pascal-app/core/agent-tools` | Zero `three`, `react`, viewer, editor, `node:*`, `bun:*` |
| `./agent-operations` | `src/agent-operations.ts` | `@pascal-app/core` + `./surfaces` | Zero `three`, `react`, viewer, editor, `node:*`, `bun:*` |

## 4-Layer Surfaces Engine (All 15 Architectural Domains)

1. **Spatial Anatomy Adapter & Civil Site-Grade Engine (`src/surfaces/geometry.ts` + `src/surfaces/site-grade.ts`)**: Consumes `compileBuildingAnatomy(nodes)` from `@kruschdev/pascal-mep-kernel/anatomy` to classify interior vs exterior wall faces via normal probing, extract exact opening cutouts (`WallOpeningCutout`), separate conditioned interior rooms from outdoor deck/patio zones (`Deck`, `Patio`, `Lanai`, `Porch`, `Balcony`, `Terrace`), compute 7-type pitched roof planes (adopting wall-less roof levels onto their supporting walled stories and separating horizontal `ridgeLf` from sloped `hipLf` and eave/rake soffit lengths), evaluate sloped `surfaces:site-grade` earthwork cut/fill `cu yd`, CLSM trench remediation, and IRC R401.3 drainage checks, and read cross-trade context from `structural:assembly`, `plumbing:pipe-run`, and `electrical:device`.
2. **Declarative Job-Driven Material Recipe Engine (`src/surfaces/recipes.ts` + `catalog.ts`)**: Evaluates 45 built-in ordered multi-layer `SurfaceJobRecipe` definitions across all 15 surface domains against 237 `MaterialSku` entries and 22 geometric drivers, supporting per-node `recipeOverride` and runtime `customRecipeId` authoring.
3. **Automated Contractor Paint-Map & Commercial Pack Compiler (`src/surfaces/paint-map.ts`)**: Compiles deterministic per-room and per-wall-face paint plans (`compileContractorPaintMap`), normalized sRGB hex & WCAG relative luminance LRV (`normalizeHexColor`, `computeHexLrv`), built-in contractor swatches (`DEFAULT_CONTRACTOR_PAINT_SWATCHES`, `PT-01..PT-07`), wet-room mildew-resistant satin + stain-blocking primer upgrades, vaulted ceiling slope multipliers (`GA-214 Level 5` skim + focal `PT-02` feature wall), and cost-optimal commercial `5-gal` pail + `1-gal` can order quantities (`computePaintPackBreakdown`).
4. **3D Procedural CAD & Cutaway Engine (`src/cad/`)**: Fresh-per-build PBR material pool (zero global singletons so Pascal `<GeometrySystem>` disposal never breaks sibling meshes), exact `Path`-punched door/window openings on wall finishes, dedicated door-split baseboard/crown/casing trim geometry, elevated ceiling planes, 7 stepped multi-layer cutaway assemblies, and 60 `.glb`-exportable procedural CAD models (complemented by 28 parametric SolidCraft B-rep swatches in `assets/cad/brep/`).
