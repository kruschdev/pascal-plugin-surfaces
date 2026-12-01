# Job-Driven Material Recipe Reference

Every surface job in `@kruschdev/pascal-plugin-surfaces` defines its required materials declaratively through a **`SurfaceJobRecipe`** (`src/surfaces/recipes.ts`). The built-in engine ships **45 recipes** and **237 Material SKUs** covering all **15 architectural surface domains** (including architectural board-formed concrete walls, swimming pool plaster, glass mosaic waterline tile, and bullnose travertine coping).

## Structure of a `SurfaceJobRecipe`

```ts
type SurfaceJobRecipe = {
  id: string                  // e.g. 'drywall:standard-interior' or 'custom:venetian-plaster'
  domain: SurfaceDomain       // drywall | paint | insulation | sheathing | siding | stone-veneer | stone-slab | flooring | tiling | roofing | wall-paneling | plaster | ceiling | decking | trim
  substrate: SurfaceSubstrate // wall-interior | wall-exterior | wall-cavity | ceiling | attic | floor | roof | countertop | wet-wall | deck | soffit-fascia | trim | ...
  label: string
  defaultWastePct: number
  layers: SurfaceAssemblyLayer[]
  rules: MaterialRule[]
}
```

## Built-In Recipe Coverage (45 Recipes Across 15 Domains)

- **1–10 Core Envelope & Finishes (29)**: Drywall (4), Paint (2), IECC Insulation (4), Sheathing & WRB (3), Exterior Siding (4, including `siding:architectural-concrete`), Stone Veneer & Masonry (2), Stone Slabs & Countertops (2), Flooring (3), Tiling, Waterproofing & Pool Surfaces (2: `tiling:porcelain-floor-wet`, `tiling:pool-surfaces`), Roofing (3).
- **11. Wall Paneling & Wallcoverings (4)**: `paneling:shiplap-wainscot`, `paneling:acoustic-wood-slat`, `paneling:frp-wet-wall`, `paneling:wallpaper-system`.
- **12. Specialty Plasters & Microcement (2)**: `plaster:venetian-lime`, `plaster:microcement-seamless`.
- **13. Architectural Ceilings (4)**: `ceiling:act-drop-grid` (2x2 & 2x4 ASTM C635), `ceiling:tg-wood-plank`, `ceiling:pressed-tin-tile`, `ceiling:exposed-painted-deck`.
- **14. Exterior Decking, Patio Hardscape & Soffit/Fascia (5)**: `decking:composite-deck`, `decking:wood-deck`, `decking:exterior-paver-patio`, `decking:waterproof-membrane`, `decking:soffit-fascia-envelope`.
- **15. Interior Finish Trim & Molding (1)**: `trim:interior-molding-package` (`builder-colonial`, `craftsman-square`, `modern-minimal`, `luxury-crown-wainscot`).

## Supported Geometric Drivers (`MaterialDriver`)

- Area drivers: `net-area-sqft`, `gross-area-sqft`, `pitched-roof-sqft`
- Linear drivers: `perimeter-lf`, `opening-perimeter-lf`, `edge-lf`, `eave-lf`, `rake-lf`, `ridge-lf` (horizontal ridges only), `ridge-hip-lf` (ridges + hips), `valley-lf`, `wall-flashing-lf`, `overhang-edge-lf`
- Count drivers: `opening-count`, `door-count`, `corner-count`, `cutout-count`, `roof-penetration-count`, `eave-bay-count`, `exterior-box-count`
- Chained & constant drivers: `parent-rule-qty` (e.g. screws per drywall sheet, H-clips per roof sheathing sheet, adhesive tubes per 4 subfloor sheets), `fixed`

## Customizing Materials for Any Job

1. **Per-Node Override (`recipeOverride`)**: Set `wastePct`, `rulePatches` (swap `skuId`, change `factor`, `coverageOverride`, `unitMaterialUsdOverride`, or `disabled: true`), or `extraRules` on any `surfaces:wall-finish`, `surfaces:floor-finish`, `surfaces:roof-finish`, or `surfaces:counter-slab` node.
2. **Custom Recipe Authoring**: Register a new recipe via the **Job Material Recipes** tab in `SurfacesScheduleView` or via the `surfaces_define_recipe` MCP tool, then bind `customRecipeId` on any surface node to evaluate it automatically in schedules, inspector cards, and the consolidated priced BOM.
