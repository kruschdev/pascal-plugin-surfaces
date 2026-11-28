# Audit Fix Tasks — `@kruschdev/pascal-plugin-surfaces` (Neon Audit)

## 🔴 Bugs (must fix)
- [x] **BUG-01**: `classifyRoomKind` regex word-boundary truncation (`\bbath\b`, `\bbed\b`, `\bhall\b` miss `"Bathroom"`, `"Bedroom"`, `"Hallway"`) — `src/surfaces/tables.ts:479`
- [x] **BUG-02**: `createSurfacesMaterialPool` passes explicit `side: undefined` to `MeshStandardMaterial`, triggering Three.js console warnings — `src/cad/materials.ts:58`
- [x] **BUG-03**: Drywall joint compound formula (`factor: 1.8 / 61.7`) over-estimates buckets 10x (BoardWise decimal bug `1.8` vs `0.16 lbs/sqft` = ~385 sqft per 4.5-gal bucket at GA-214 Level 4) + `dw-compound-allpurpose.coveragePerUnit` mismatch (`34` vs `385`) — `src/surfaces/catalog.ts:73`, `src/surfaces/recipes.ts:442`
- [x] **BUG-04**: Custom `customRecipeId` binding on surface job nodes (`wall-finish`, `floor-finish`, `roof-finish`, `counter-slab`) now executes end-to-end in `buildSurfacesSchedule` — `src/surfaces/schedule.ts`, `src/nodes/*.ts`
- [x] **BUG-05**: `extractBuildingSurfaceAnatomy` adds fallback for standalone childless `roof` nodes and separates horizontal `ridgeLf` (ridge vent) from sloped `hipLf` (ridge cap) — `src/surfaces/geometry.ts`, `src/surfaces/recipes.ts`, `src/surfaces/calculators.ts`
- [x] **BUG-06**: `planSurfacesAutoPopulate` exterior wall interior-face room classification preserves `leftRoomKind` when `rightRoomName` is exterior — `src/surfaces/autopopulate.ts:235`
- [x] **BUG-07**: `buildWallSurfaceCad`, `buildRoofSurfaceCad`, and `buildCounterSlabCad` guarded with `safeNum` (`Number.isFinite`) against `NaN`/`Infinity` scene geometry — `src/cad/surfaces-geometry.ts`

## 🟠 Optimizations & Edge Cases (should fix)
- [x] **OPT-08**: `siding:fiber-cement-lap` kick-out flashing driven by `wall-flashing-lf` (roof-to-wall intersections only); stone veneer corner LF scaled by actual wall height — `src/surfaces/recipes.ts`, `src/surfaces/schedule.ts`
- [x] **OPT-09**: `auditSceneSurfaces` sums roof pipe boots across all roof planes and warns on low-slope flat membranes (`tpo`/`epdm`) placed on steep `> 4:12` roofs — `src/surfaces/audit.ts`
- [x] **OPT-10**: `SurfacesScheduleView` Recipe tab merges custom recipes registered on `surfaces:assembly.customRecipes` — `src/ui/schedule-view.tsx:36`

## 🟢 Round 2 Neon Audit & `/goal` Milestones 1–5
- [x] **BUG-N2-01**: Fixed `activeLevelId` nullability (`selectedLevelId ?? null`) and sanitized draft rule IDs/factors in `SurfacesScheduleView` custom recipe builder — `src/ui/schedule-view.tsx`
- [x] **BUG-N2-02**: Guaranteed disjoint clockwise `Shape.holes` via `resolveDisjointWallHoles` so overlapping/touching door & window cutouts never corrupt Three.js Earcut triangulation — `src/cad/surfaces-geometry.ts`
- [x] **BUG-N2-03**: Split exterior siding base drip & stone veneer weep screed spans around doorway openings (`computeBaseTrimSpans`) — `src/cad/surfaces-geometry.ts`
- [x] **BUG-N2-04**: Added `resetHiddenDomains()` on `useSurfacesUi` and wired it into `runAutoPopulate` / `clearSurfaces` so Layer-Peel visibility toggles stay synchronized with scene nodes — `src/ui/store.ts`, `src/ui/surfaces-panel.tsx`
- [x] **M1–M5 Deliverables**: Punched 3D openings, 5 stepped cutaway presets, 45-model MIT CAD catalog + `.glb` exporter (`45/45` verified), interactive 3D Cutaway Viewer & Recipe Builder/Sandbox UI, real-world multi-topology corpus tests (`31/31` pass, `11,857` assertions), and full `docs/` suite.

## 🔵 Round 3 `/audit-fix` Findings (Approved Backlog)
- [x] **BUG-A1**: Cap multi-story `atticAreaSqft` to roof footprint or max single-level conditioned floor area — `src/surfaces/schedule.ts:645`
- [x] **BUG-A2**: Handle standalone exterior `jobDomain: 'sheathing'` (no siding) and interior `jobDomain: 'paint'` (no new drywall) — `src/surfaces/schedule.ts:248-390`
- [x] **BUG-A3**: Disable Tyvek `wrb` + `cap-nails` in `calcSheathingJob` when `wrbKind === 'grade-d-2layer'` to stop stone-veneer WRB double-counting — `src/surfaces/calculators.ts:382-385`
- [x] **BUG-A4**: Evaluate bound `customRecipeId` on `surfaces:counter-slab` and `surfaces:roof-finish` nodes — `src/surfaces/schedule.ts:507-637`
- [x] **BUG-A5**: Expose & forward `customRecipeId`, `recipeOverride`, `openings`, wall tile props, and `hostWallId` geometry in MCP tools & operations — `src/agent-tools.ts`, `src/agent-operations.ts`
- [x] **BUG-A6**: Fix standalone `flat` & `hip` roof fallback geometry (`eaveLf`/`rakeLf`/`ridgeLf`/`ridgeHipLf`) — `src/surfaces/schedule.ts:598-602`
- [x] **BUG-A7**: Add CSV formula-injection sanitizer + `MATERIAL MARKUP` / `SALES TAX` reconciliation rows — `src/surfaces/pricing.ts`, `src/surfaces/schedule.ts`
- [x] **BUG-A8**: Render amber warning badge in `SurfacesInspectorCard` when warnings > 0, and pass bathroom metadata in `placeQuickJob('wet-tile-shower')` — `src/ui/inspector-card.tsx`, `src/ui/surfaces-panel.tsx`
- [x] **BUG-A9**: Wire `includeWaterproofing` and `includeBackerBoard` from `surfaces:floor-finish` into `calcTilingJob` — `src/surfaces/calculators.ts`, `src/surfaces/schedule.ts`

## 🟣 Round 4 Gemini 4 Carbon `/audit-fix` (15-Domain Expansion — 27/27 Resolved)
- [x] **BUG-C1**: Fixed `'pt-enamel-trim'` -> `'pt-trim-enamel'` typo in `trim:interior-molding-package` — `src/surfaces/recipes.ts`
- [x] **BUG-C2**: Added `coverageOverride: 1` on `sh-subfloor-adhesive` in `paneling:shiplap-wainscot` & `paneling:acoustic-wood-slat` — `src/surfaces/recipes.ts`
- [x] **BUG-C3**: Patched `cross-tees` `factor: 0.26` for `act-drop-2x4` in `calcCeilingJob` (ASTM C635 / CISCA) — `src/surfaces/calculators.ts`
- [x] **BUG-C4**: Routed `calcCeilingJob({ ceilingSystem: 'drywall-flat' })` to sag-resistant 5/8" ceiling gypsum board — `src/surfaces/calculators.ts`
- [x] **BUG-C5**: Guarded zero/negative/NaN metrics across `resolveDriverValue`, `evaluateSurfaceJob`, and fallback `perimeterLf` — `src/surfaces/recipes.ts`, `src/surfaces/calculators.ts`
- [x] **BUG-C6**: Changed Zod `includeCeilingDrywall` & `includeSoffitFascia` from `.default(true)` to `.optional()` so domain-aware fallbacks work — `src/agent-tools.ts`, `src/agent-operations.ts`
- [x] **BUG-C7**: Added `'ceiling'` domain across `SurfacesFloorFinishNode`, `agent-tools.ts`, `schedule.ts`, `floor-finish.ts`, and `surfaces-panel.tsx` Quick Job
- [x] **BUG-C8**: Exposed `jobDomain` enum in both `surfacesWallFinishParametrics` and `surfacesFloorFinishParametrics` — `src/nodes/parametrics.ts`
- [x] **BUG-C9**: Added `wallThicknessM`, `includePaint`, `sheathingKind`, `tileMaterial`, `panelingKind`, `plasterKind`, `trimPackage` to `surfacesWallFinishRenderDefinition.geometryKey` — `src/nodes/wall-finish.ts`
- [x] **BUG-C10**: Added dedicated `jobDomain: 'trim'` 3D CAD geometry (door-split baseboard, crown, chair rail, opening casing) in `buildWallSurfaceCad` — `src/cad/surfaces-geometry.ts`
- [x] **BUG-C11**: Extracted `isRoomFloor` guard in `schedule.ts` so non-floor `tileAreaKind` values never clobber room floors or duplicate ceilings/trim
- [x] **BUG-C12**: Gated interior drywall/paint audit rules by `domain`, enforced `SRF-IRC-R302-6-GARAGE-CEILING` on disabled/non-drywall ceilings, gated ceiling sag/ACT checks on `hasActiveCeiling`, and linked `includeSoffitFascia` to `SRF-IRC-R806-VENT-BALANCE` — `src/surfaces/audit.ts`
- [x] **BUG-C13**: Deferred `pool.metalFlashing()` in `buildRoofSurfaceCad` to eliminate orphaned GPU material leaks on `'conical'` and `'shed'` roofs — `src/cad/surfaces-geometry.ts`
- [x] **OPT-C1..C9 & CON-C1..C5**: Distinct 2D floorplan strokes for all new domains; `totalMoldingLf`-scaled trim consumables & `'modern-minimal'` SKU; gypsum veneer sealer disabled; complete `decking:waterproof-membrane` recipe; vented `sf-vented-cedar` & rake J-channel; beadboard-only chair rail, stainblock wallpaper sizing, black slat screws, wet-room paneling warning; X+Z horizontal cutaway stepping + `depthWrite: false` + dynamic `SurfacesCutawayView` camera + `pointercancel`/`blur` drag release; `'ceiling'`/`'trim'` Layer-Peel pills + `+ Place` sync; 7-panel `render-surfaces-cutaway.ts`; legible `DOMAIN_COLORS.trim`; 15-domain / 60-CAD copy parity; split `pl-sealer-wax` vs `pl-sealer-poly-2k`.
