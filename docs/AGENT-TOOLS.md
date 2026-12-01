# MCP Agent Tools Reference (`@kruschdev/pascal-plugin-surfaces/agent-tools`)

All 9 tools are pure Zod contracts (`src/agent-tools.ts`) backed by headless operations (`src/agent-operations.ts`) that execute identically in Pascal's MCP server, detached scene runtime, or live editor tab in a single undo step across all 15 surface and envelope domains and 6 `surfaces:*` node kinds.

| Tool | Mutating | Purpose |
|---|---|---|
| `surfaces_autopopulate` | Yes | Scan rooms, walls, outdoor deck/patio zones, 7-type roofs (with vented soffit/fascia), and cross-trade MEP nodes to generate a complete 0-error 15-domain surfaces and insulation package. |
| `surfaces_apply_wall_finish` | Yes | Place or attach an interior (drywall + GA-214 + paint, wall paneling, specialty plaster/microcement, interior trim/molding, or tile) or exterior (sheathing + WRB + siding / stone veneer / sloped grade-profile cladding) wall surface job. |
| `surfaces_apply_floor_finish` | Yes | Place a flooring (hardwood/LVP/laminate/carpet/epoxy), tiling (porcelain/marble/ceramic + waterproofing + backer), exterior decking/patio (`decking`), or dedicated architectural ceiling (`ceiling`: ACT 2x2/2x4, T&G wood plank, pressed tin, dryfall) job, with optional interior trim package. |
| `surfaces_apply_roof_finish` | Yes | Place a roofing, roof-deck sheathing, and vented soffit/fascia job with pitch multiplier, underlayment, ice shield, drip edge, ridge vent, and pipe boots. |
| `surfaces_place_counter_slab` | Yes | Place a 3D granite, marble, quartz, quartzite, soapstone, or butcher-block countertop/island/vanity/hearth with raw slab yield, punched sink/cooktop cutouts, and corbels. |
| `surfaces_place_site_grade` | Yes | Place a 3D contoured `surfaces:site-grade` hillside terrain, drainage swale, or sloped driveway mesh with earth-cut volume (cu yd) and IRC R401.3 drainage verification. |
| `surfaces_define_recipe` | Yes | Register or update a custom declarative `SurfaceJobRecipe` (ordered layers + parametric `MaterialRule[]`) on `surfaces:assembly` across any of the 15 domains and 17 substrates. |
| `surfaces_generate_schedule` | Read-only | Compute the Room Finish Schedule, IECC Insulation Envelope, Roof/Soffit, Stone Slab, and Site Grade takeoffs, and consolidated Priced BOM + CSV exports. |
| `surfaces_audit_code` | Read-only | Audit all scene surface nodes against IRC, GA-214, IECC, TCNA, NWFA, NSI, SSPC, AWI, and ASTM C635 rules. |
