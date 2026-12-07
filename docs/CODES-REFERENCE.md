# Building Code & Trade Standards Reference (`src/surfaces/audit.ts`)

| Rule ID | Code / Standard | Severity | Enforced Requirement |
|---|---|---|---|
| `SRF-IRC-R302-6-GARAGE-TYPEX` | IRC R302.6 | Error | Attached garage separation drywall walls require 5/8" Type X fire-rated drywall (2 layers). |
| `SRF-IRC-R302-6-GARAGE-CEILING` | IRC R302.6 | Error | Garage ceiling below habitable space requires continuous 5/8" Type X fire-rated gypsum board (cannot be bypassed by disabling ceiling drywall or using combustible wood planks/exposed decks). |
| `SRF-IRC-R702-3-7-MOISTURE-BOARD` | IRC R702.3.7 | Error | High-moisture rooms (bath, kitchen, laundry, mudroom, utility) prohibit standard 1/2" drywall on `drywall` walls. |
| `SRF-IRC-R702-3-5-CEILING-SAG` | IRC Table R702.3.5 | Error | 24" OC ceiling framing (read from `structural:assembly`) requires 5/8" sag-resistant or Type X gypsum board on flat drywall ceilings. |
| `SRF-SSPC-WET-PAINT-SHEEN` | SSPC / BrushWise | Error | Flat/matte wall paint is prohibited in high-moisture rooms; specify satin or semi-gloss. |
| `SRF-GA214-GLOSS-FINISH-LEVEL` | GA-214 | Warning | Semi-gloss and high-gloss paint over GA-214 drywall Level < 4 highlights joint seams. |
| `SRF-AWI-MDF-WET-ROOM` | AWI / Moisture Control | Error | MDF shiplap paneling is prohibited in high-moisture rooms; specify kiln-dried pine, FRP wet-wall panels, or tile. |
| `SRF-AWI-WET-PANELING` | AWI / WA Moisture Control | Warning | Moisture-sensitive natural grasscloth and PET-backed acoustic wood slats in high-moisture rooms should be swapped for Type II vinyl or FRP. |
| `SRF-PLASTER-WET-SEALER` | ASTM C926 / Wet-Area Craft | Warning | Unwaterproofed lime/clay/gypsum plaster in high-moisture rooms should be upgraded to hydraulic-lime Tadelakt or 2K-polyurethane-sealed microcement. |
| `SRF-ASTM-C635-ACT-CLEARANCE` | ASTM C635 / IRC R305.1 | Warning | Suspended ACT drop ceilings (2x2 / 2x4) require 4"-6" plenum clearance and warn when installed in rooms under 8 ft height. |
| `SRF-IECC-WALL-R` / `SRF-IECC-ATTIC-R` | IECC Table R402.1.3 | Error | Wall cavity and attic R-values must meet active climate zone minimums (`1A` through `7`). |
| `SRF-DOUBLE-VAPOR-BARRIER` | IRC R702.7 | Error | Prohibits interior 6-mil poly paired with exterior low-perm ZIP-R or closed-cell spray foam. |
| `SRF-IRC-R702-7-WARM-POLY` | IRC R702.7 | Error | Prohibits interior Class I 6-mil polyethylene vapor barriers in warm Climate Zones `1A` through `3C`. |
| `SRF-IRC-R702-7-VAPOR-RETARDER` | IRC R702.7 | Warning | Warns when cold Climate Zones (`4C` through `7`) omit an interior Class I/II vapor retarder without closed-cell foam or continuous exterior insulated sheathing. |
| `SRF-IRC-R602-10-SHEATHING` | IRC R602.10 / R703 | Error | Exterior siding and stone veneer require structural wall sheathing. |
| `SRF-IRC-R703-2-WRB` | IRC R703.2 | Error | Exterior cladding requires a Water-Resistive Barrier (Tyvek, ZIP, or Grade D). |
| `SRF-IRC-R703-1-SIDING-CLEARANCE` | IRC R703.1 | Error | Wood and fiber-cement siding require at least 6" clearance to grade. |
| `SRF-IRC-R703-8-2-GRADE-D` | IRC R703.8.2 | Error | Wood-framed adhered stone veneer requires 2-layer Grade D building paper + 2.5 lb metal lath. |
| `SRF-IRC-R703-8-WEEP-SCREED` | IRC R703.7.2.1 | Error | Adhered stone veneer requires a base weep screed and min 4" clearance to earth. |
| `SRF-TCNA-TILE-BACKER` | TCNA F144 / ANSI A108 | Error | Floor tile on wood subfloor requires cement backer board or uncoupling membrane. |
| `SRF-TCNA-WET-WATERPROOFING` | TCNA B412 / IRC R702.4 | Error | Shower/tub surrounds, niches, and shower floors require waterproofing membrane. |
| `SRF-TCNA-MARBLE-GROUT` | TCNA / NSI | Warning | Sanded grout can scratch polished marble, granite, or glass tile; specify unsanded or epoxy grout. |
| `SRF-NWFA-HARDWOOD-CONCRETE` | NWFA Ch. 4 | Error | Solid hardwood or bamboo over concrete slab requires a moisture/vapor barrier. |
| `SRF-NSI-SLAB-OVERHANG` | NSI Dimension Stone | Error | Granite overhang > 10" or marble overhang > 6" requires concealed steel support corbels. |
| `SRF-NSI-STONE-SEALER` | NSI Care & Sealing | Error | Natural granite, marble, and quartzite slabs require food-safe penetrating sealer. |
| `SRF-IRC-R905-2-2-MIN-PITCH` | IRC R905.2.2 | Error | Asphalt shingles require at least 2:12 roof slope. |
| `SRF-IRC-R905-1-2-ICE-SHIELD` | IRC R905.1.2 | Error | IECC Climate Zones 5A through 7 require self-adhering ice and water shield along eaves/valleys. |
| `SRF-IRC-R806-VENT-BALANCE` | IRC R806.2 | Error | Continuous ridge vents require balanced vented soffit intake (`hasSoffitIntake` and `includeSoffitFascia` enabled, 1:150 NFA 50/50 split). |
| `SRF-IRC-R903-2-PIPE-BOOTS` | IRC R903.2 | Warning | Total roof pipe boot flashings must cover all `plumbing:pipe-run` vent stacks. |
| `SRF-IRC-R401-3-NEGATIVE-DRAINAGE` / `SRF-IRC-R401-3-MIN-DRAINAGE-SLOPE` | IRC R401.3 | Error / Warning | Site grades must slope positively away from foundations (>= 5% unpaved soil, >= 2% impervious swale/driveway) unless routed to an approved swale. |
| `SRF-IRC-R703-SLOPED-GRADE-CLEARANCE` | IRC R703.7.2.1 | Warning | Sloped exterior siding/veneer walls (`gradeProfile`) require >= 6" earth clearance (4" for stone veneer, brick veneer, or 3-coat stucco), exempting concrete retaining walls. |

## Contractor Paint-Map Code & Substrate Defaults (`src/surfaces/paint-map.ts`)

- **Wet-Area Moisture & Sheen Protection (`SSPC / IRC R702.3.7`)**: Bathrooms, kitchens, laundries, mudrooms, and utility rooms default to mildew-resistant satin acrylic (`PT-03`, `pt-interior-satin`) over stain-blocking acrylic primer (`pt-primer-stain`), preventing flat/matte paint violations in high-moisture zones.
- **Vaulted & Critical-Light Gypsum Prep (`GA-214 Level 5`)**: Vaulted cathedral rooms (`vaultedRoomIds` or `defaultVaultCeilingMultiplier > 1`) upgrade ceiling/wall substrate prep to `GA-214 Level 5` skim coat to eliminate joint telegraphing under raking clerestory or gable light.
- **Attached Garage Fire-Separation Isolation (`IRC R302.6`)**: Attached garage zones isolate `PT-07` (`GA-214 Level 2` / `5/8"` Type X gypsum utility matte) from habitable living-space eggshell (`PT-01`) buckets and keep exterior cladding faces (`PT-06` `100%` acrylic masonry/siding topcoat over `pt-primer-masonry`) strictly separated from interior drywall sundries.
