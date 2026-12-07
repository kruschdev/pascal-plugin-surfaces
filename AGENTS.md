# Pascal Plugin Surfaces (`AGENTS.md`)

> Standalone MIT Architectural Surfaces, Finishes, Automated Contractor Paint Maps, IECC Insulation, Civil Site Grading & Declarative Job-Material Recipe Plugin for Pascal Editor (`@kruschdev/pascal-plugin-surfaces`, `pluginId: krusch:surfaces`).

## Hazards and Non-Negotiable Invariants

1. **Zero Kernel or Sibling Mutations**: Consume `@kruschdev/pascal-mep-kernel` (`^0.3.0`) as-is. Never mutate the kernel or sibling MEP plugins (`structural`, `plumbing`, `hvac`, `electrical`).
2. **Authoritative Insulation Ownership (No Double-Counting)**: `krusch:surfaces` owns whole-building IECC wall/attic/rim-joist insulation, air sealing, and vapor barrier checks (`surfaces:assembly.includeInsulation: true`). `@kruschdev/pascal-plugin-hvac` defaults `includeInsulation: false`, ensuring zero BOM double-counting when both plugins run side by side.
3. **Entry Boundary Gates (`bun run check:render`)**:
   - `./render` (`src/render.ts`) MUST remain 100% free of `@pascal-app/editor` and `next` imports.
   - `./cad` (`src/cad/index.ts`) MUST remain 100% free of React and `@pascal-app/editor` imports.
   - `./agent-tools` (`src/agent-tools.ts`) MUST remain pure Zod-only (`E-016` contract purity).
   - `./agent-operations` (`src/agent-operations.ts`) MUST remain headless-pure (zero React/Three/viewer/editor).
   - `./surfaces` (`src/surfaces/index.ts`, including `src/surfaces/paint-map.ts` and `src/surfaces/site-grade.ts`) MUST remain pure framework-free TypeScript (zero React, Three.js, `@pascal-app/*`, `node:*`, or `bun:*` imports).
4. **Plugin Store Isolation**: Keep all plugin UI state inside `src/ui/store.ts`; never extend Pascal's `useScene`, `useEditor`, or `useViewer` stores.
5. **Geometry Resource Safety**: Always allocate fresh PBR material pools via `createSurfacesMaterialPool()` per CAD build call so Pascal `<GeometrySystem>` disposal never breaks sibling meshes. Keep all `Shape.holes` disjoint via `resolveDisjointWallHoles`.
6. **CSV Formula Safety**: Always pass user-editable strings in BOM and schedule CSV exports through `csvCell()` (`src/surfaces/tables.ts`).
7. **Contractor Paint-Map Commercial Pack & Override Purity (`src/surfaces/paint-map.ts`)**: `compileContractorPaintMap` must reject foreign `wallIds` outside the building anatomy, validate custom `primerSkuId` overrides against `SURFACE_SKU_BY_ID`, disambiguate custom hex tags by sheen (`SATI` vs `SEMI`) and wet/dry substrate, and compute cost-optimal `5-gal` pail + `1-gal` can packs deterministically via `computePaintPackBreakdown`.
8. **Estimating Disclaimer**: Deterministic Rough-In material formulas, IECC thermal R-value checks, IRC/GA-214/TCNA/NWFA/NSI/SSPC rules, and BOM pricing are drafting and estimating aids and never substitute for local AHJ approval or licensed engineering review.

## Quick Start

```bash
bun install
bun run check          # tsc --noEmit + bun test src + 5/5 entry boundary gates + dist/ build
bun run export:cad     # Regenerate all 60 clean-room binary .glb CAD models across 15 domains in assets/cad/
```
