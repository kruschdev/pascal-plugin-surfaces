/**
 * Code & Best-Practice Compliance Auditor (`src/surfaces/audit.ts`).
 *
 * Enforces IRC, GA-214, IECC, TCNA, NWFA, NSI Dimension Stone, SSPC, AWI, ASTM C635, and Rough-In cross-trade
 * guardrails across all 15 surface domains, backed by `@kruschdev/pascal-mep-kernel/rules`.
 *
 * Pure framework-free TypeScript: zero `three`, `react`, `@pascal-app/*`, `next`, or `node:*`.
 */

import { type DeclarativeRule, validateRuleTable } from '@kruschdev/pascal-mep-kernel/rules'
import { isPowderOrHalfBathName } from './blueprint-resolver'
import { extractBuildingSurfaceAnatomy } from './geometry'
import { computeSiteGradeMetrics, type SiteGradeSpec } from './site-grade'
import {
  CLIMATE_ZONE_SPECS,
  type ClimateZone,
  type DrywallFinishLevel,
  FIRE_RATED_ROOMS,
  HIGH_MOISTURE_ROOMS,
  INSULATION_R_VALUE,
  type InsulationKind,
  type PaintFinish,
  type RoomKind,
  SITE_GRADE_IS_IMPERVIOUS,
  type SceneNodeLike,
  type SiteGradeSurfaceKind,
  type TileAreaKind,
  WET_TILE_AREAS,
  riseOver12FromDeg,
} from './tables'

export type SurfaceAuditSeverity = 'error' | 'warning' | 'info'

export type SurfaceAuditFinding = {
  readonly id: string
  readonly ruleId: string
  readonly severity: SurfaceAuditSeverity
  readonly codeRef: string
  readonly title: string
  readonly message: string
  readonly nodeIds: readonly string[]
}

export type SurfaceAuditResult = {
  readonly climateZone: ClimateZone
  readonly passed: boolean
  readonly errorCount: number
  readonly warningCount: number
  readonly infoCount: number
  readonly findings: readonly SurfaceAuditFinding[]
}

/**
 * Declarative material policy rules verified via `@kruschdev/pascal-mep-kernel/rules`.
 */
export const SURFACES_DECLARATIVE_RULES: readonly DeclarativeRule[] = [
  {
    id: 'SRF-IRC-R302-6-GARAGE-TYPEX',
    trade: 'structural',
    kind: 'material-policy',
    codeRef: 'IRC R302.6',
    severity: 'error',
    category: 'Fire Separation',
    title: 'Garage separation requires 5/8" Type X fire-rated drywall',
    suggestedFix: 'Upgrade garage-to-living walls and ceilings to double-layer 5/8" Type X gypsum board.',
    params: {
      targetSystems: ['garage-drywall'],
      requiredMaterials: ['fire-rated-type-x-5/8'],
    },
  },
  {
    id: 'SRF-IRC-R702-3-7-MOISTURE-BOARD',
    trade: 'structural',
    kind: 'material-policy',
    codeRef: 'IRC R702.3.7',
    severity: 'error',
    category: 'Moisture Control',
    title: 'Wet rooms prohibit standard 1/2" drywall',
    suggestedFix: 'Specify 1/2" mold-resistant green/purple board or cement backer board.',
    params: {
      targetSystems: ['wet-room-drywall'],
      forbiddenMaterials: ['standard-1/2'],
    },
  },
  {
    id: 'SRF-IRC-R703-8-2-GRADE-D',
    trade: 'structural',
    kind: 'material-policy',
    codeRef: 'IRC R703.8.2',
    severity: 'error',
    category: 'Exterior Envelope',
    title: 'Wood-framed adhered stone veneer requires 2-layer Grade D building paper WRB',
    suggestedFix: 'Specify 2 layers of Grade D 60-minute building paper and 2.5 lb self-furring metal lath.',
    params: {
      targetSystems: ['stone-veneer-wrb'],
      requiredMaterials: ['grade-d-2layer'],
    },
  },
]

validateRuleTable(SURFACES_DECLARATIVE_RULES)

export function auditSceneSurfaces(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  options: { readonly climateZone?: ClimateZone } = {},
): SurfaceAuditResult {
  const all = Object.values(nodes).filter((n) => n.visible !== false)
  const asmNode = all.find((n) => n.type === 'surfaces:assembly')
  const climateZone: ClimateZone =
    options.climateZone ?? ((asmNode?.climateZone as ClimateZone | undefined) ?? '4A')
  const zoneSpec = CLIMATE_ZONE_SPECS[climateZone]
  const anatomy = extractBuildingSurfaceAnatomy(nodes)

  const findings: SurfaceAuditFinding[] = []
  let seq = 1
  const push = (
    ruleId: string,
    severity: SurfaceAuditSeverity,
    codeRef: string,
    title: string,
    message: string,
    nodeIds: string[],
  ) => {
    findings.push({ id: `srf_f_${seq++}`, ruleId, severity, codeRef, title, message, nodeIds })
  }

  const explicitPowderWetOptIn = (n: SceneNodeLike): boolean => {
    const rid = typeof n.roomId === 'string' ? n.roomId : ''
    const zone = rid ? nodes[rid] : undefined
    const zMeta = zone?.metadata && typeof zone.metadata === 'object' ? (zone.metadata as Record<string, unknown>) : null
    const sp = zMeta?.surfacePlan && typeof zMeta.surfacePlan === 'object' ? (zMeta.surfacePlan as Record<string, unknown>) : null
    return sp?.hasShower === true || sp?.hasTub === true || sp?.wetSurroundAreaKind === 'shower-surround' || sp?.wetSurroundAreaKind === 'tub-surround'
  }

  // 1. Assembly-level IECC insulation & vapor barrier checks
  for (const n of all) {
    if (n.type !== 'surfaces:assembly') continue
    const includeInsul = n.includeInsulation !== false
    if (includeInsul) {
      const wallInsul = n.wallInsulationKind as InsulationKind | undefined
      const atticInsul = n.atticInsulationKind as InsulationKind | undefined
      const wallR = wallInsul ? INSULATION_R_VALUE[wallInsul] : 0
      const atticR = atticInsul ? INSULATION_R_VALUE[atticInsul] : 0
      const minWallR = anatomy.crossTrade.exteriorStudDepth === '2x4' ? 13 : zoneSpec.ieccWallR
      if (wallInsul && wallR < minWallR) {
        push(
          'SRF-IECC-WALL-R',
          'error',
          'IECC Table R402.1.3',
          `Wall insulation R-${wallR} below Zone ${climateZone} minimum (R-${minWallR})`,
          `Upgrade wall cavity insulation or add continuous exterior rigid foam to meet IECC Zone ${climateZone}.`,
          [n.id],
        )
      }
      if (atticInsul && atticR < zoneSpec.ieccAtticR) {
        push(
          'SRF-IECC-ATTIC-R',
          'error',
          'IECC Table R402.1.3',
          `Attic insulation R-${atticR} below Zone ${climateZone} minimum (R-${zoneSpec.ieccAtticR})`,
          `Increase blown-in attic insulation depth to at least R-${zoneSpec.ieccAtticR} for IECC Zone ${climateZone}.`,
          [n.id],
        )
      }
      // Double vapor barrier rot trap check
      const vaporBarrier = String(n.vaporBarrier ?? 'none')
      const extSheathing = String(n.exteriorSheathing ?? '')
      if (vaporBarrier === 'poly-6mil' && (extSheathing === 'zip-system-r-sheathing' || wallInsul === 'spray-foam-closed-cell')) {
        push(
          'SRF-DOUBLE-VAPOR-BARRIER',
          'error',
          'IRC R702.7 / Building Science',
          'Double vapor barrier traps moisture inside exterior wall assembly',
          'Never combine interior 6-mil poly with exterior closed-cell spray foam or low-perm insulated sheathing; switch to smart vapor retarder or unfaced batts.',
          [n.id],
        )
      }
    }
  }

  // 2. Wall Finish checks (Drywall, Paint, Sheathing, Siding, Stone Veneer)
  for (const n of all) {
    if (n.type !== 'surfaces:wall-finish') continue
    const side = String(n.side ?? 'interior')
    const domain = String(n.jobDomain ?? 'drywall')
    const roomKind = String(n.roomKind ?? 'other') as RoomKind

    // Interior drywall, paint, paneling & plaster checks
    if (side === 'interior' || side === 'both') {
      const board = String(n.drywallBoard ?? 'standard-1/2')
      const layers = typeof n.drywallLayers === 'number' ? n.drywallLayers : 1
      const finishLevel = (typeof n.drywallFinishLevel === 'number' ? n.drywallFinishLevel : 4) as DrywallFinishLevel
      const includePaint = n.includePaint !== false
      const paintFinish = String(n.paintFinish ?? 'eggshell') as PaintFinish
      const includePrimer = n.includePrimer !== false

      if (domain === 'drywall') {
        if (FIRE_RATED_ROOMS.has(roomKind) && (board !== 'fire-rated-type-x-5/8' || layers < 2)) {
          push(
            'SRF-IRC-R302-6-GARAGE-TYPEX',
            'error',
            'IRC R302.6',
            'Garage wall requires 5/8" Type X fire-rated drywall (2 layers)',
            `Wall finish "${n.name ?? n.id}" in garage uses ${board} (${layers} layer). Upgrade to 5/8" Type X double-layer fire separation.`,
            [n.id],
          )
        }

        if (HIGH_MOISTURE_ROOMS.has(roomKind) && board === 'standard-1/2') {
          push(
            'SRF-IRC-R702-3-7-MOISTURE-BOARD',
            'error',
            'IRC R702.3.7',
            'High-moisture room cannot use standard 1/2" drywall',
            `Room "${n.roomName ?? roomKind}" requires mold-resistant (green/purple) gypsum board or cement backer board.`,
            [n.id],
          )
        }
      }

      if ((domain === 'drywall' && includePaint) || domain === 'paint') {
        if (HIGH_MOISTURE_ROOMS.has(roomKind) && (paintFinish === 'flat' || paintFinish === 'matte')) {
          push(
            'SRF-SSPC-WET-PAINT-SHEEN',
            'error',
            'SSPC / BrushWise',
            'Flat/matte paint prohibited in high-moisture room',
            `Use satin or semi-gloss paint in "${n.roomName ?? roomKind}" to resist humidity and mildew.`,
            [n.id],
          )
        }
        if (!includePrimer && domain === 'drywall') {
          push(
            'SRF-SSPC-NEW-DRYWALL-PRIMER',
            'warning',
            'GA-214 / SSPC',
            'New drywall missing PVA primer coat',
            'Skipping PVA drywall primer causes joint flashing and uneven sheen across mudded seams.',
            [n.id],
          )
        }
        if ((paintFinish === 'semi-gloss' || paintFinish === 'high-gloss') && finishLevel < 4) {
          push(
            'SRF-GA214-GLOSS-FINISH-LEVEL',
            'warning',
            'GA-214',
            `High-sheen ${paintFinish} paint over GA-214 Level ${finishLevel} drywall`,
            'Semi-gloss and high-gloss finishes highlight surface imperfections; specify GA-214 Level 4 (minimum) or Level 5 skim coat.',
            [n.id],
          )
        }
      }

      // Wall paneling & specialty plaster wet-room compliance
      if (domain === 'wall-paneling') {
        const pKind = String(n.panelingKind ?? 'shiplap-mdf')
        if (HIGH_MOISTURE_ROOMS.has(roomKind) && pKind === 'shiplap-mdf') {
          push(
            'SRF-AWI-MDF-WET-ROOM',
            'error',
            'AWI / Moisture Control',
            'MDF shiplap paneling prohibited in high-moisture room',
            `MDF swells and delaminates in "${n.roomName ?? roomKind}"; specify kiln-dried pine, PVC/FRP wet-wall panels, or tile.`,
            [n.id],
          )
        } else if (
          HIGH_MOISTURE_ROOMS.has(roomKind) &&
          (pKind === 'wallpaper-grasscloth' || pKind === 'acoustic-wood-slat')
        ) {
          push(
            'SRF-AWI-WET-PANELING',
            'warning',
            'AWI / WA Moisture Control',
            `Moisture-sensitive ${pKind} specified in high-moisture room`,
            `Natural grasscloth and PET-backed acoustic wood slats stain or trap humidity in "${n.roomName ?? roomKind}"; use Type II vinyl wallcovering or FRP wet-wall panels.`,
            [n.id],
          )
        }
      }
      if (domain === 'plaster') {
        const plKind = String(n.plasterKind ?? 'venetian-lime-plaster')
        if (HIGH_MOISTURE_ROOMS.has(roomKind) && plKind !== 'tadelakt-waterproof' && plKind !== 'microcement-seamless') {
          push(
            'SRF-PLASTER-WET-SEALER',
            'warning',
            'ASTM C926 / Wet-Area Craft',
            `Unwaterproofed ${plKind} specified in high-moisture room`,
            `Use hydraulic-lime Tadelakt or 2K-sealed microcement in "${n.roomName ?? roomKind}" for wet-zone durability.`,
            [n.id],
          )
        }
      }
      if (domain === 'tiling') {
        const areaKind = String(n.tileAreaKind ?? 'accent-wall') as TileAreaKind
        const tileMat = String(n.tileMaterial ?? 'ceramic')
        const groutKind = String(n.groutKind ?? 'unsanded')
        const hasWaterproofing = Boolean(n.includeWaterproofing)
        if (WET_TILE_AREAS.has(areaKind) && !hasWaterproofing) {
          push(
            'SRF-TCNA-WET-WATERPROOFING',
            'error',
            'TCNA B412 / IRC R702.4',
            `Wet wall tile zone (${areaKind}) missing waterproofing membrane`,
            'Shower surrounds, tub surrounds, and niches on wall-finish nodes require liquid or sheet waterproofing membrane.',
            [n.id],
          )
        }
        if (WET_TILE_AREAS.has(areaKind) && areaKind !== 'pool-waterline' && n.includeBackerBoard === false) {
          push(
            'SRF-TCNA-TILE-BACKER',
            'error',
            'TCNA B412 / IRC R702.4.2',
            `Wet wall tile zone (${areaKind}) missing cement backer board`,
            'Wet-area wall tile requires cement backer board or an approved waterproof tile-backer substrate.',
            [n.id],
          )
        }
        if ((tileMat === 'marble-tile' || tileMat === 'granite-tile' || tileMat === 'glass-mosaic') && groutKind === 'sanded') {
          push(
            'SRF-TCNA-MARBLE-GROUT',
            'warning',
            'TCNA / NSI',
            `Sanded grout can scratch polished ${tileMat}`,
            'Use unsanded or fine-aggregate non-scratch epoxy grout for polished marble, granite, or glass tile.',
            [n.id],
          )
        }
        if (
          (areaKind === 'shower-surround' || areaKind === 'tub-surround') &&
          isPowderOrHalfBathName(String(n.roomName ?? n.name ?? '')) &&
          !explicitPowderWetOptIn(n)
        ) {
          push(
            'SRF-BP-POWDER-SURROUND',
            'warning',
            'Blueprint Finish Schedule / IRC R307',
            `Wet ${areaKind} placed inside half-bath / powder room "${n.roomName ?? n.name ?? n.id}"`,
            'Powder rooms typically contain only a water closet and lavatory; remove the phantom shower/tub surround or mark the zone explicitly if a shower is planned.',
            [n.id],
          )
        }
      }
    }

    // Exterior sheathing, siding, and stone veneer checks
    if (side === 'exterior' || side === 'both') {
      const includeSheathing = n.includeSheathing !== false
      const wrbKind = String(n.wrbKind ?? 'tyvek-housewrap')
      const clearanceIn = typeof n.gradeClearanceIn === 'number' ? n.gradeClearanceIn : 6
      const isCastConcreteOrRetaining =
        domain === 'siding' && (n.sidingKind === 'architectural-concrete' || n.isRetainingWall === true)

      if (!isCastConcreteOrRetaining && !includeSheathing && (domain === 'siding' || domain === 'stone-veneer')) {
        push(
          'SRF-IRC-R602-10-SHEATHING',
          'error',
          'IRC R602.10 / R703',
          'Exterior cladding missing structural wall sheathing',
          'Never install siding or stone veneer directly over open framing studs without structural sheathing.',
          [n.id],
        )
      }
      if (!isCastConcreteOrRetaining && wrbKind === 'none' && (domain === 'siding' || domain === 'stone-veneer')) {
        push(
          'SRF-IRC-R703-2-WRB',
          'error',
          'IRC R703.2',
          'Exterior wall missing Water-Resistive Barrier (WRB)',
          'Provide Tyvek housewrap, ZIP integrated WRB, or 2-layer Grade D building paper behind exterior cladding.',
          [n.id],
        )
      }
      if (domain === 'siding' && !isCastConcreteOrRetaining) {
        const minClearance = n.sidingKind === 'brick-veneer' ? 4 : 6
        if (clearanceIn < minClearance) {
          push(
            'SRF-IRC-R703-1-SIDING-CLEARANCE',
            'error',
            minClearance === 4 ? 'IRC R703.8.2.1' : 'IRC R703.1',
            `Exterior siding grade clearance (${clearanceIn}") below ${minClearance}" minimum`,
            minClearance === 4
              ? 'Maintain at least 4" clearance between anchored brick veneer and finished earth grade.'
              : 'Maintain at least 6" clearance between wood/fiber-cement siding and finished grade.',
            [n.id],
          )
        }
      }
      if (domain === 'stone-veneer') {
        const vKind = String(n.stoneVeneerKind ?? 'manufactured-stone-veneer')
        const isAdheredVeneer =
          vKind === 'manufactured-stone-veneer' ||
          vKind === 'natural-thin-stone-veneer' ||
          vKind === 'thin-brick-veneer'
        if (isAdheredVeneer && wrbKind !== 'grade-d-2layer') {
          push(
            'SRF-IRC-R703-8-2-GRADE-D',
            'error',
            'IRC R703.7.3 / R703.8.2',
            'Adhered stone veneer requires 2-layer Grade D building paper WRB',
            'Wood-framed adhered stone veneer requires 2 layers of Grade D building paper + 2.5 lb self-furring metal lath.',
            [n.id],
          )
        }
        if (isAdheredVeneer && n.includeWeepScreed === false) {
          push(
            'SRF-IRC-R703-8-WEEP-SCREED',
            'error',
            'IRC R703.7.2.1',
            'Stone veneer missing base weep screed',
            'Install a corrosion-resistant weep screed at the base of adhered stone veneer to drain moisture.',
            [n.id],
          )
        }
        if (clearanceIn < 4) {
          push(
            'SRF-IRC-R703-8-VENEER-CLEARANCE',
            'error',
            'IRC R703.8.2',
            `Stone veneer grade clearance (${clearanceIn}") below 4" minimum`,
            'Do not bury stone veneer in soil; maintain at least 4" above earth (2" above paved surfaces).',
            [n.id],
          )
        }
      }
    }
  }

  // Pre-collect compliant dedicated garage ceiling nodes by both roomId and roomName so auto-populated floors pair cleanly with manual/MCP ceilings
  const compliantGarageCeilingKeys = new Set<string>()
  for (const n of all) {
    if (n.type !== 'surfaces:floor-finish') continue
    if (String(n.jobDomain ?? 'flooring') !== 'ceiling') continue
    const rk = String(n.roomKind ?? 'other') as RoomKind
    if (!FIRE_RATED_ROOMS.has(rk)) continue
    const cSys = String(n.ceilingSystem ?? 'drywall-flat')
    const cBoard = String(n.ceilingDrywallBoard ?? 'standard-1/2')
    if (cSys === 'drywall-flat' && cBoard === 'fire-rated-type-x-5/8') {
      const pid = String(n.parentId ?? '')
      if (typeof n.roomId === 'string' && n.roomId) {
        compliantGarageCeilingKeys.add(`${pid}::id:${n.roomId.toLowerCase()}`)
      }
      if (typeof n.roomName === 'string' && n.roomName) {
        compliantGarageCeilingKeys.add(`${pid}::name:${n.roomName.toLowerCase()}`)
      }
    }
  }

  // 3. Floor, Tiling & Ceiling checks
  for (const n of all) {
    if (n.type !== 'surfaces:floor-finish') continue
    const domain = String(n.jobDomain ?? 'flooring')
    const roomKind = String(n.roomKind ?? 'other') as RoomKind
    const substrateWood = n.substrateWood !== false
    const substrateConcrete = Boolean(n.substrateConcrete)

    if (domain === 'tiling') {
      const areaKind = String(n.tileAreaKind ?? 'floor') as TileAreaKind
      const tileMat = String(n.tileMaterial ?? 'porcelain')
      const groutKind = String(n.groutKind ?? 'sanded')
      const hasWaterproofing = Boolean(n.includeWaterproofing)
      const hasBacker = n.includeBackerBoard !== false

      if (
        ((substrateWood && (areaKind === 'floor' || areaKind === 'shower-floor')) ||
          (WET_TILE_AREAS.has(areaKind) && areaKind !== 'pool-waterline')) &&
        !hasBacker
      ) {
        push(
          'SRF-TCNA-TILE-BACKER',
          'error',
          'TCNA F144 / B412',
          'Tile over wood subfloor or wet area missing cement backer board or uncoupling membrane',
          'Install cement backer board or approved waterproof tile-backer substrate to prevent deflection cracks and moisture damage.',
          [n.id],
        )
      }
      if (WET_TILE_AREAS.has(areaKind) && !hasWaterproofing) {
        push(
          'SRF-TCNA-WET-WATERPROOFING',
          'error',
          'TCNA B412 / IRC R702.4',
          `Wet tile zone (${areaKind}) missing waterproofing membrane`,
          'Shower surrounds, tub surrounds, niches, and shower floors require liquid or sheet waterproofing membrane.',
          [n.id],
        )
      }
      if ((tileMat === 'marble-tile' || tileMat === 'granite-tile' || tileMat === 'glass-mosaic') && groutKind === 'sanded') {
        push(
          'SRF-TCNA-MARBLE-GROUT',
          'warning',
          'TCNA / NSI',
          `Sanded grout can scratch polished ${tileMat}`,
          'Use unsanded or fine-aggregate non-scratch epoxy grout for polished marble, granite, or glass tile.',
          [n.id],
        )
      }
      if (
        (areaKind === 'shower-surround' || areaKind === 'tub-surround') &&
        isPowderOrHalfBathName(String(n.roomName ?? n.name ?? '')) &&
        !explicitPowderWetOptIn(n)
      ) {
        push(
          'SRF-BP-POWDER-SURROUND',
          'warning',
          'Blueprint Finish Schedule / IRC R307',
          `Wet ${areaKind} placed inside half-bath / powder room "${n.roomName ?? n.name ?? n.id}"`,
          'Powder rooms typically contain only a water closet and lavatory; remove the phantom shower/tub surround or mark the zone explicitly if a shower is planned.',
          [n.id],
        )
      }
    } else if (domain === 'flooring') {
      const flKind = String(n.flooringKind ?? 'lvp-click-lock')
      if ((flKind === 'solid-hardwood' || flKind === 'bamboo') && substrateConcrete && n.includeVaporBarrier === false) {
        push(
          'SRF-NWFA-HARDWOOD-CONCRETE',
          'error',
          'NWFA Ch. 4',
          'Solid hardwood over concrete slab missing moisture/vapor barrier',
          'Install a 6-mil poly vapor barrier or moisture-cure urethane membrane to prevent cupping and buckling.',
          [n.id],
        )
      }
    }

    // Ceiling checks (gated on active room floor or dedicated ceiling node)
    const tileArea = String(n.tileAreaKind ?? 'floor') as TileAreaKind
    const isRoomFloor =
      domain !== 'decking' &&
      domain !== 'ceiling' &&
      (domain !== 'tiling' || tileArea === 'floor' || tileArea === 'shower-floor')
    const hasActiveCeiling = domain === 'ceiling' || (isRoomFloor && n.includeCeilingDrywall !== false)
    const ceilSys = String(n.ceilingSystem ?? 'drywall-flat')
    const ceilBoard = String(n.ceilingDrywallBoard ?? 'standard-1/2')

    // Ceiling 24" OC sag-resistance check (interoperates with `structural:assembly`)
    if (hasActiveCeiling && ceilSys === 'drywall-flat' && anatomy.crossTrade.studSpacingIn === 24) {
      if (ceilBoard === 'standard-1/2') {
        push(
          'SRF-IRC-R702-3-5-CEILING-SAG',
          'error',
          'IRC Table R702.3.5',
          '1/2" regular drywall on 24" OC ceiling framing will sag',
          `Structural framing is 24" OC; upgrade ceiling in "${n.roomName ?? n.id}" to 5/8" sag-resistant or Type X gypsum board.`,
          [n.id],
        )
      }
    }
    if ((isRoomFloor || domain === 'ceiling') && FIRE_RATED_ROOMS.has(roomKind)) {
      const pid = String(n.parentId ?? '')
      const idKey = typeof n.roomId === 'string' && n.roomId ? `${pid}::id:${n.roomId.toLowerCase()}` : null
      const nameKey = typeof n.roomName === 'string' && n.roomName ? `${pid}::name:${n.roomName.toLowerCase()}` : null
      const satisfiedBySeparateCeiling =
        isRoomFloor &&
        !hasActiveCeiling &&
        Boolean((idKey && compliantGarageCeilingKeys.has(idKey)) || (nameKey && compliantGarageCeilingKeys.has(nameKey)))
      if (!satisfiedBySeparateCeiling && (!hasActiveCeiling || ceilSys !== 'drywall-flat' || ceilBoard !== 'fire-rated-type-x-5/8')) {
        push(
          'SRF-IRC-R302-6-GARAGE-CEILING',
          'error',
          'IRC R302.6',
          'Garage ceiling below living space requires 5/8" Type X drywall',
          'Provide continuous 5/8" Type X fire-rated gypsum board on the garage ceiling (non-rated planks/exposed decks do not satisfy IRC R302.6).',
          [n.id],
        )
      }
    }
    const ceilHM = typeof n.ceilingHeightM === 'number' ? n.ceilingHeightM : 2.7432
    if (hasActiveCeiling && (ceilSys === 'act-drop-2x2' || ceilSys === 'act-drop-2x4') && ceilHM < 2.438) {
      push(
        'SRF-ASTM-C635-ACT-CLEARANCE',
        'warning',
        'ASTM C635 / IRC R305.1',
        `Suspended ACT drop ceiling (${ceilSys}) in room under 8 ft (${(ceilHM * 3.28084).toFixed(1)} ft)`,
        'Drop ceiling suspension grids require 4"-6" plenum clearance and may reduce finished headroom below IRC R305.1 7 ft minimum.',
        [n.id],
      )
    }
  }

  // 4. Granite, Marble & Stone Slab checks
  for (const n of all) {
    if (n.type !== 'surfaces:counter-slab') continue
    const slabKind = String(n.slabKind ?? 'granite-polished')
    const overhangIn = typeof n.overhangIn === 'number' ? n.overhangIn : 1.5
    const hasSupportBrackets = n.hasSupportBrackets !== false
    const sealed = n.sealed !== false
    const app = String(n.application ?? 'kitchen-counter')
    const isMarble = slabKind.startsWith('marble-')
    const isGranite = slabKind.startsWith('granite-')
    const isQuartzite = slabKind === 'quartzite-natural'
    const maxUnsupported = isMarble ? 6 : 10

    if ((isMarble || isGranite || isQuartzite) && overhangIn > maxUnsupported && !hasSupportBrackets) {
      const stoneLabel = isMarble ? 'Marble' : isQuartzite ? 'Quartzite' : 'Granite'
      push(
        'SRF-NSI-SLAB-OVERHANG',
        'error',
        'NSI Dimension Stone Design Manual',
        `${stoneLabel} overhang (${overhangIn}") exceeds ${maxUnsupported}" unsupported limit`,
        `Install concealed steel support brackets/corbels at max 24" OC beneath overhangs greater than ${maxUnsupported}".`,
        [n.id],
      )
    }
    if ((isMarble || isGranite || slabKind === 'quartzite-natural') && !sealed) {
      push(
        'SRF-NSI-STONE-SEALER',
        'error',
        'NSI Care & Sealing',
        `Porous natural stone slab (${slabKind}) missing penetrating sealer`,
        'Apply food-safe impregnating stone sealer before use to prevent oil and liquid staining.',
        [n.id],
      )
    }
    if (isMarble && (app === 'kitchen-counter' || app === 'island')) {
      push(
        'SRF-NSI-MARBLE-ETCH-INFO',
        'info',
        'NSI Marble Advisory',
        'Natural marble in kitchen can etch from citrus/vinegar acids',
        'Honed marble finishes hide acid etching better than polished marble in high-use kitchens; maintain penetrating sealer annually.',
        [n.id],
      )
    }
  }

  // 5. Roofing checks (IRC R905 / R806)
  const roofNodes = all.filter((n) => n.type === 'surfaces:roof-finish')
  let totalPipeBoots = 0
  for (const n of roofNodes) {
    const kind = String(n.roofingKind ?? 'asphalt-architectural')
    const pitchDeg = typeof n.pitchDeg === 'number' ? n.pitchDeg : 26.57
    const rise = riseOver12FromDeg(pitchDeg)
    const isShingle = kind.startsWith('asphalt-')
    const isFlat = kind === 'tpo-flat-membrane' || kind === 'epdm-flat-membrane'
    totalPipeBoots += typeof n.pipeBoots === 'number' ? n.pipeBoots : 0

    if (isShingle && rise < 2) {
      push(
        'SRF-IRC-R905-2-2-MIN-PITCH',
        'error',
        'IRC R905.2.2',
        `Asphalt shingles installed on ${rise}:12 slope (< 2:12 minimum)`,
        'Low-slope roofs (< 2:12) require TPO, EPDM, or mechanically seamed low-slope metal membrane.',
        [n.id],
      )
    }
    if (isFlat && rise > 4) {
      push(
        'SRF-IRC-R905-13-STEEP-MEMBRANE',
        'warning',
        'IRC R905.13',
        `Low-slope membrane (${kind}) applied to steep ${rise}:12 roof`,
        'TPO/EPDM membranes are intended for low-slope roofs (<= 4:12); consider shingles, metal, or tile on steep slopes.',
        [n.id],
      )
    }
    if (!isFlat && zoneSpec.requiresIceShield && n.includeIceShield === false) {
      push(
        'SRF-IRC-R905-1-2-ICE-SHIELD',
        'error',
        'IRC R905.1.2',
        `Climate Zone ${climateZone} roof missing Ice & Water Shield`,
        'Install self-adhering ice barrier extending at least 24" inside exterior wall line (3 ft eave strip) and all valleys.',
        [n.id],
      )
    }
    if (n.includeDripEdge === false) {
      push(
        'SRF-IRC-R905-2-8-5-DRIP-EDGE',
        'error',
        'IRC R905.2.8.5',
        'Roof perimeter missing metal drip edge flashing',
        'Install corrosion-resistant drip edge along all eaves and rake edges.',
        [n.id],
      )
    }
    const roofTypeStr = String(n.roofType ?? 'gable')
    const hasRidgeGeometry = roofTypeStr !== 'flat' && roofTypeStr !== 'conical'
    if (!isFlat && hasRidgeGeometry && n.includeRidgeVent !== false && (n.hasSoffitIntake === false || n.includeSoffitFascia === false)) {
      push(
        'SRF-IRC-R806-VENT-BALANCE',
        'error',
        'IRC R806.2',
        'Ridge vent without balanced soffit intake creates negative attic pressure',
        'Pair continuous ridge exhaust vents with balanced vented soffit intake (1:150 NFA 50/50 split) and rafter baffles.',
        [n.id],
      )
    }
  }
  if (roofNodes.length > 0 && anatomy.crossTrade.plumbingVentStackCount > 0 && totalPipeBoots < anatomy.crossTrade.plumbingVentStackCount) {
    push(
      'SRF-IRC-R903-2-PIPE-BOOTS',
      'warning',
      'IRC R903.2',
      'Total roof pipe boots fewer than plumbing vent stacks',
      `Scene has ${anatomy.crossTrade.plumbingVentStackCount} plumbing vent run(s) but only ${totalPipeBoots} roof pipe boot(s).`,
      roofNodes.map((r) => r.id),
    )
  }

  // 6. Site Grading & Sloped Drainage checks (IRC R401.3)
  const siteGradeNodes = all.filter((n) => n.type === 'surfaces:site-grade')
  for (const n of siteGradeNodes) {
    if (!Array.isArray(n.polygon) || n.polygon.length < 3) continue
    const surfaceKind = String(n.surfaceKind ?? 'native-hillside') as SiteGradeSurfaceKind
    const isImpervious = SITE_GRADE_IS_IMPERVIOUS[surfaceKind] ?? false
    const minReqPct = isImpervious ? 2 : 5
    const metrics = computeSiteGradeMetrics({
      polygon: n.polygon as unknown as readonly (readonly [number, number])[],
      surfaceKind,
      slopeAxis: n.slopeAxis === 'x' ? 'x' : 'z',
      slopeProfile: Array.isArray(n.slopeProfile) ? (n.slopeProfile as SiteGradeSpec['slopeProfile']) : undefined,
      slopePct: typeof n.slopePct === 'number' ? n.slopePct : undefined,
      slopeDirectionDeg: typeof n.slopeDirectionDeg === 'number' ? n.slopeDirectionDeg : undefined,
      originElevationY: typeof n.originElevationY === 'number' ? n.originElevationY : 0,
      elevationPoints: Array.isArray(n.elevationPoints) ? (n.elevationPoints as SiteGradeSpec['elevationPoints']) : undefined,
      flatPads: Array.isArray(n.flatPads) ? (n.flatPads as SiteGradeSpec['flatPads']) : undefined,
      baseDatumY: typeof n.baseDatumY === 'number' ? n.baseDatumY : -1.0,
    })

    if (n.drainageAwayFromFoundation === false) {
      push(
        'SRF-IRC-R401-3-NEGATIVE-DRAINAGE',
        'error',
        'IRC R401.3',
        `Site grade "${String(n.name ?? n.id)}" drains toward building foundation`,
        'Surface drainage must fall away from foundation walls or discharge into an approved swale / retaining drain.',
        [n.id],
      )
    } else if (metrics.effectiveSlopePct < minReqPct && n.hasApprovedSwale !== true) {
      push(
        'SRF-IRC-R401-3-MIN-DRAINAGE-SLOPE',
        'warning',
        'IRC R401.3',
        `Site grade "${String(n.name ?? n.id)}" slope ${metrics.effectiveSlopePct}% below IRC R401.3 ${minReqPct}% minimum`,
        isImpervious
          ? 'Impervious concrete swales/driveways require >= 2% (1/4" per ft) minimum positive drainage slope.'
          : 'Unpaved soil/hillside grades require >= 5% (6" fall in first 10 ft) away from foundations unless routed to an approved swale.',
        [n.id],
      )
    }

    if (metrics.maxLocalSlopePct > 50 && n.hasRetainingWall !== true) {
      push(
        'SRF-IRC-R401-3-STEEP-UNRETAINED',
        'warning',
        'IRC R401.3 / IBC 1804',
        `Site grade "${String(n.name ?? n.id)}" reaches ${metrics.maxLocalSlopePct}% (> 2:1) without retaining wall`,
        'Slopes steeper than 2H:1V (50%) require an engineered retaining wall or geotechnical slope stabilization.',
        [n.id],
      )
    }
  }

  // 7. Exterior Wall Sloped Grade Profile clearance check (IRC R703.7.2.1)
  for (const n of all) {
    if (n.type !== 'surfaces:wall-finish' || n.side !== 'exterior') continue
    if (!Array.isArray(n.gradeProfile) || n.gradeProfile.length < 2) continue
    const clearanceIn = typeof n.gradeClearanceIn === 'number' ? n.gradeClearanceIn : 6
    const domain = String(n.jobDomain ?? 'siding')
    const minIn = domain === 'stone-veneer' ? 4 : 6
    if (clearanceIn < minIn && n.isRetainingWall !== true) {
      push(
        'SRF-IRC-R703-SLOPED-GRADE-CLEARANCE',
        'warning',
        'IRC R703.7.2.1',
        `Sloped exterior wall finish "${String(n.name ?? n.id)}" has ${clearanceIn}" grade clearance (< ${minIn}" minimum)`,
        `Maintain at least ${minIn}" clearance between exterior cladding and sloped earth grade (or mark concrete base as retaining wall).`,
        [n.id],
      )
    }
  }

  const errorCount = findings.filter((f) => f.severity === 'error').length
  const warningCount = findings.filter((f) => f.severity === 'warning').length
  const infoCount = findings.filter((f) => f.severity === 'info').length

  return {
    climateZone,
    passed: errorCount === 0,
    errorCount,
    warningCount,
    infoCount,
    findings,
  }
}
