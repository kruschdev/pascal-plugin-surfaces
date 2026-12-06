/**
 * Code & Best-Practice Compliance Auditor (`src/surfaces/audit.ts`).
 *
 * Enforces IRC, GA-214, IECC, TCNA, NWFA, NSI Dimension Stone, SSPC, AWI, ASTM C635, and Rough-In cross-trade
 * guardrails across all 15 surface domains, backed by `@kruschdev/pascal-mep-kernel/rules`.
 *
 * Pure framework-free TypeScript: zero `three`, `react`, `@pascal-app/*`, `next`, or `node:*`.
 */

import { type DeclarativeRule, validateRuleTable } from '@kruschdev/pascal-mep-kernel/rules'
import { detectRoomPlumbingFixtures, isPowderOrHalfBathName } from './blueprint-resolver'
import {
  belongsToLevel,
  extractBuildingSurfaceAnatomy,
  resolveBuildingId,
  resolveNodeLevelId,
} from './geometry'
import {
  checkUndergroundUtilityClearance,
  computeSiteGradeMetrics,
  evaluateUndergroundPipeCover,
  pointInOrOnSimplePolygon2D,
  sampleSiteGradeElevation,
  sampleWallGradeProfile,
  type SiteGradeSpec,
  type UndergroundUtilityRun,
} from './site-grade'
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
  type Vec2,
  WET_TILE_AREAS,
  type WallGradeProfilePoint,
  riseOver12FromDeg,
  round2,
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

const WARM_HUMID_DRY_ZONES: ReadonlySet<ClimateZone> = new Set(['1A', '2A', '2B', '3A', '3B', '3C'])

export function auditSceneSurfaces(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  options: { readonly climateZone?: ClimateZone } = {},
): SurfaceAuditResult {
  const allNodes = Object.values(nodes)
  const all = allNodes.filter((n) => n.visible !== false)
  const visibleAssemblies = all.filter((n) => n.type === 'surfaces:assembly')
  const candidateAssemblies =
    visibleAssemblies.length > 0 ? visibleAssemblies : allNodes.filter((n) => n.type === 'surfaces:assembly')
  const asmNode = candidateAssemblies[0]
  const assemblyByBuilding = new Map<string, SceneNodeLike>()
  for (const a of candidateAssemblies) {
    const bId = resolveBuildingId(nodes, a.id)
    if (bId && !assemblyByBuilding.has(bId)) {
      assemblyByBuilding.set(bId, a)
    }
  }
  const validOptionZone =
    typeof options.climateZone === 'string' && Object.hasOwn(CLIMATE_ZONE_SPECS, options.climateZone)
      ? (options.climateZone as ClimateZone)
      : undefined
  const rawAsmZone = asmNode?.climateZone
  const climateZone: ClimateZone =
    validOptionZone ??
    (typeof rawAsmZone === 'string' && Object.hasOwn(CLIMATE_ZONE_SPECS, rawAsmZone) ? (rawAsmZone as ClimateZone) : '4A')
  const anatomy = extractBuildingSurfaceAnatomy(nodes)
  const finiteNum = (v: unknown, fallback: number): number =>
    typeof v === 'number' && Number.isFinite(v) ? v : fallback

  const structuralAssemblies = all.filter((n) => n.type === 'structural:assembly')
  const resolveStructuralForNode = (
    targetNode: SceneNodeLike,
  ): { studSpacingIn: 16 | 24; exteriorStudDepth: '2x4' | '2x6' } => {
    if (structuralAssemblies.length === 0) {
      return {
        studSpacingIn: anatomy.crossTrade.studSpacingIn,
        exteriorStudDepth: anatomy.crossTrade.exteriorStudDepth,
      }
    }
    const lvlId = resolveNodeLevelId(nodes, targetNode)
    const bId = resolveBuildingId(nodes, targetNode.id)
    let matched = lvlId ? structuralAssemblies.filter((sa) => belongsToLevel(nodes, sa, lvlId)) : []
    if (matched.length === 0 && bId) {
      matched = structuralAssemblies.filter((sa) => resolveBuildingId(nodes, sa.id) === bId)
    }
    if (matched.length === 0) {
      return {
        studSpacingIn: anatomy.crossTrade.studSpacingIn,
        exteriorStudDepth: anatomy.crossTrade.exteriorStudDepth,
      }
    }
    let studSpacingIn: 16 | 24 = 16
    let exteriorStudDepth: '2x4' | '2x6' = '2x6'
    for (const sa of matched) {
      if (sa.studSpacingIn === 24) studSpacingIn = 24
      else if (sa.studSpacingIn === 16) studSpacingIn = 16
      if (sa.studSize === '2x4') exteriorStudDepth = '2x4'
      else if (sa.studSize === '2x6') exteriorStudDepth = '2x6'
    }
    return { studSpacingIn, exteriorStudDepth }
  }

  const resolveClimateZoneForNode = (targetNode: SceneNodeLike): ClimateZone => {
    if (validOptionZone) return validOptionZone
    const bId = resolveBuildingId(nodes, targetNode.id)
    const bAsm = (bId ? assemblyByBuilding.get(bId) : undefined) ?? asmNode
    const rawZ = bAsm?.climateZone
    return typeof rawZ === 'string' && Object.hasOwn(CLIMATE_ZONE_SPECS, rawZ) ? (rawZ as ClimateZone) : climateZone
  }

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

  const hasZoneWetEvidence = (zone: SceneNodeLike | undefined): boolean => {
    if (!zone?.metadata || typeof zone.metadata !== 'object') return false
    const zMeta = zone.metadata as Record<string, unknown>
    const sp = zMeta.surfacePlan && typeof zMeta.surfacePlan === 'object' ? (zMeta.surfacePlan as Record<string, unknown>) : null
    if (
      sp?.hasShower === true ||
      sp?.hasTub === true ||
      sp?.wetSurroundAreaKind === 'shower-surround' ||
      sp?.wetSurroundAreaKind === 'tub-surround'
    ) {
      return true
    }
    const fs = zMeta.finishSpec && typeof zMeta.finishSpec === 'object' ? (zMeta.finishSpec as Record<string, unknown>) : null
    if (fs) {
      for (const field of [fs.wallFinish, fs.floorFinish, fs.countertopOrAccent]) {
        if (typeof field === 'string' && /\b(shower|tub)\b/i.test(field)) return true
      }
    }
    return false
  }

  const explicitPowderWetOptIn = (n: SceneNodeLike): boolean => {
    const rid = typeof n.roomId === 'string' && n.roomId ? n.roomId : ''
    if (rid && hasZoneWetEvidence(nodes[rid])) return true

    const nodeLvl = resolveNodeLevelId(nodes, n)
    const rawTargetName = String(n.roomName ?? n.name ?? '').trim().toLowerCase()

    const matchingRooms = anatomy.rooms.filter((r) => {
      if (rid && r.id === rid) return true
      if (!rawTargetName) return false
      if (nodeLvl && r.levelId && r.levelId !== nodeLvl) return false
      const rName = r.name.trim().toLowerCase()
      return rName.length > 0 && (rName === rawTargetName || rawTargetName.startsWith(`${rName} `))
    })

    for (const r of matchingRooms) {
      if (hasZoneWetEvidence(nodes[r.id])) return true
      const fixtures = detectRoomPlumbingFixtures(nodes, r)
      if (fixtures.hasShower || fixtures.hasTub) return true
    }

    if (!rid && rawTargetName) {
      for (const cand of allNodes) {
        if (cand.type !== 'zone') continue
        if (nodeLvl && !belongsToLevel(nodes, cand, nodeLvl)) continue
        const cName = String(cand.name ?? '').trim().toLowerCase()
        if (cName && (cName === rawTargetName || rawTargetName.startsWith(`${cName} `)) && hasZoneWetEvidence(cand)) {
          return true
        }
      }
    }

    return false
  }

  // 1. Assembly-level IECC insulation & IRC R702.7 vapor retarder checks
  for (const n of allNodes) {
    if (n.type !== 'surfaces:assembly') continue
    const includeInsul = n.includeInsulation !== false
    if (includeInsul) {
      const nodeZone =
        typeof n.climateZone === 'string' && Object.hasOwn(CLIMATE_ZONE_SPECS, n.climateZone)
          ? (n.climateZone as ClimateZone)
          : undefined
      const asmZone: ClimateZone = validOptionZone ?? nodeZone ?? climateZone
      const asmZoneSpec = CLIMATE_ZONE_SPECS[asmZone]
      const asmStruct = resolveStructuralForNode(n)
      const wallInsul: InsulationKind =
        typeof n.wallInsulationKind === 'string' && Object.hasOwn(INSULATION_R_VALUE, n.wallInsulationKind)
          ? (n.wallInsulationKind as InsulationKind)
          : 'fiberglass-batt-r21'
      const atticInsul: InsulationKind =
        typeof n.atticInsulationKind === 'string' && Object.hasOwn(INSULATION_R_VALUE, n.atticInsulationKind)
          ? (n.atticInsulationKind as InsulationKind)
          : 'blown-cellulose-r49'
      const extSheathing = String(n.exteriorSheathing ?? 'osb-7/16')
      const sheathingBonusR = extSheathing === 'zip-system-r-sheathing' ? 6 : 0
      const wallR = (INSULATION_R_VALUE[wallInsul] ?? 0) + sheathingBonusR
      const atticR = INSULATION_R_VALUE[atticInsul] ?? 0
      const minWallR = asmStruct.exteriorStudDepth === '2x4' ? 13 : asmZoneSpec.ieccWallR
      if (wallR < minWallR) {
        push(
          'SRF-IECC-WALL-R',
          'error',
          'IECC Table R402.1.3',
          `Wall insulation R-${wallR} below Zone ${asmZone} minimum (R-${minWallR})`,
          `Upgrade wall cavity insulation or add continuous exterior rigid foam to meet IECC Zone ${asmZone}.`,
          [n.id],
        )
      }
      if (atticR < asmZoneSpec.ieccAtticR) {
        push(
          'SRF-IECC-ATTIC-R',
          'error',
          'IECC Table R402.1.3',
          `Attic insulation R-${atticR} below Zone ${asmZone} minimum (R-${asmZoneSpec.ieccAtticR})`,
          `Increase blown-in attic insulation depth to at least R-${asmZoneSpec.ieccAtticR} for IECC Zone ${asmZone}.`,
          [n.id],
        )
      }
      // IRC R702.7 vapor barrier / retarder checks
      const vaporBarrier = String(n.vaporBarrier ?? 'kraft-faced')
      if (vaporBarrier === 'poly-6mil' && (extSheathing === 'zip-system-r-sheathing' || wallInsul === 'spray-foam-closed-cell')) {
        push(
          'SRF-DOUBLE-VAPOR-BARRIER',
          'error',
          'IRC R702.7 / Building Science',
          'Double vapor barrier traps moisture inside exterior wall assembly',
          'Never combine interior 6-mil poly with exterior closed-cell spray foam or low-perm insulated sheathing; switch to smart vapor retarder or unfaced batts.',
          [n.id],
        )
      } else if (vaporBarrier === 'poly-6mil' && WARM_HUMID_DRY_ZONES.has(asmZone)) {
        push(
          'SRF-IRC-R702-7-WARM-POLY',
          'error',
          'IRC R702.7',
          `Class I 6-mil poly vapor barrier prohibited in warm Climate Zone ${asmZone}`,
          `IRC R702.7 prohibits interior Class I polyethylene vapor barriers in Climate Zones 1A–3C due to inward solar vapor drive condensation; specify 'none' or a smart membrane.`,
          [n.id],
        )
      } else if (
        asmZoneSpec.vaporRetarderWarmSide &&
        vaporBarrier === 'none' &&
        wallInsul !== 'spray-foam-closed-cell' &&
        extSheathing !== 'zip-system-r-sheathing'
      ) {
        push(
          'SRF-IRC-R702-7-VAPOR-RETARDER',
          'warning',
          'IRC R702.7',
          `Cold Climate Zone ${asmZone} wall assembly missing interior Class I/II vapor retarder`,
          `Provide kraft-faced batts, smart vapor retarder membrane, or sufficient continuous exterior insulation for Climate Zone ${asmZone}.`,
          [n.id],
        )
      }
    }
  }

  const flaggedClearanceWallIds = new Set<string>()

  // 2. Wall Finish checks (Drywall, Paint, Sheathing, Siding, Stone Veneer)
  for (const n of all) {
    if (n.type !== 'surfaces:wall-finish') continue
    const side = String(n.side ?? 'interior')
    const domain = String(n.jobDomain ?? 'drywall')
    const roomKind = String(n.roomKind ?? 'other') as RoomKind

    // Interior drywall, paint, paneling & plaster checks
    if (side === 'interior' || side === 'both') {
      const board = String(n.drywallBoard ?? 'standard-1/2')
      const layers = finiteNum(n.drywallLayers, 1)
      const finishLevel = finiteNum(n.drywallFinishLevel, 4) as DrywallFinishLevel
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

      // Wall paneling & specialty plaster wet-room compliance (blueprint-referenced dry half-baths / powder rooms without shower/tub are exempt)
      const isDryHalfBath =
        Boolean((n.metadata as Record<string, unknown> | undefined)?.blueprintReferenced) &&
        isPowderOrHalfBathName(String(n.roomName ?? n.name ?? '')) &&
        !explicitPowderWetOptIn(n)
      if (domain === 'wall-paneling') {
        const pKind = String(n.panelingKind ?? 'shiplap-mdf')
        if (HIGH_MOISTURE_ROOMS.has(roomKind) && !isDryHalfBath && pKind === 'shiplap-mdf') {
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
          !isDryHalfBath &&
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
        if (
          HIGH_MOISTURE_ROOMS.has(roomKind) &&
          !isDryHalfBath &&
          plKind !== 'tadelakt-waterproof' &&
          plKind !== 'microcement-seamless'
        ) {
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
      const clearanceIn = finiteNum(n.gradeClearanceIn, 6)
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
        const minClearance = n.sidingKind === 'brick-veneer' || n.sidingKind === 'stucco-3coat' ? 4 : 6
        if (clearanceIn < minClearance) {
          flaggedClearanceWallIds.add(n.id)
          push(
            'SRF-IRC-R703-1-SIDING-CLEARANCE',
            'error',
            minClearance === 4 ? 'IRC R703.7.2.1 / R703.8.2.1' : 'IRC R703.1',
            `Exterior siding grade clearance (${clearanceIn}") below ${minClearance}" minimum`,
            minClearance === 4
              ? 'Maintain at least 4" clearance between anchored brick veneer / stucco weep screed and finished earth grade.'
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
        if (n.isRetainingWall !== true && clearanceIn < 4) {
          flaggedClearanceWallIds.add(n.id)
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

  // Pre-collect dedicated garage ceiling nodes by both roomId and roomName so garage floor nodes with
  // `includeCeilingDrywall === false` defer to the separate ceiling node instead of emitting duplicate findings.
  const separateGarageCeilingKeys = new Set<string>()
  for (const n of all) {
    if (n.type !== 'surfaces:floor-finish') continue
    if (String(n.jobDomain ?? 'flooring') !== 'ceiling') continue
    const rk = String(n.roomKind ?? 'other') as RoomKind
    if (!FIRE_RATED_ROOMS.has(rk)) continue
    const pid = String(n.parentId ?? '')
    if (typeof n.roomId === 'string' && n.roomId) {
      separateGarageCeilingKeys.add(`${pid}::id:${n.roomId.toLowerCase()}`)
    }
    if (typeof n.roomName === 'string' && n.roomName) {
      separateGarageCeilingKeys.add(`${pid}::name:${n.roomName.toLowerCase()}`)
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
    const nodeStruct = resolveStructuralForNode(n)
    if (hasActiveCeiling && ceilSys === 'drywall-flat' && nodeStruct.studSpacingIn === 24) {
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
      const deferredToSeparateCeiling =
        isRoomFloor &&
        !hasActiveCeiling &&
        Boolean((idKey && separateGarageCeilingKeys.has(idKey)) || (nameKey && separateGarageCeilingKeys.has(nameKey)))
      if (!deferredToSeparateCeiling && (!hasActiveCeiling || ceilSys !== 'drywall-flat' || ceilBoard !== 'fire-rated-type-x-5/8')) {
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
    const ceilHM = finiteNum(n.ceilingHeightM, 2.7432)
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
    const overhangIn = finiteNum(n.overhangIn, 1.5)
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
    const roofTypeStr = String(n.roofType ?? '')
    const pitchDeg =
      roofTypeStr === 'flat'
        ? 0
        : typeof n.pitchDeg === 'number' && Number.isFinite(n.pitchDeg)
          ? n.pitchDeg
          : 26.57
    const rise = riseOver12FromDeg(pitchDeg)
    const isShingle = kind.startsWith('asphalt-')
    const isFlat = kind === 'tpo-flat-membrane' || kind === 'epdm-flat-membrane'
    const roofZone = resolveClimateZoneForNode(n)
    const roofZoneSpec = CLIMATE_ZONE_SPECS[roofZone]
    totalPipeBoots += Math.max(0, finiteNum(n.pipeBoots, 0))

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
    if (!isFlat && roofZoneSpec.requiresIceShield && n.includeIceShield === false) {
      push(
        'SRF-IRC-R905-1-2-ICE-SHIELD',
        'error',
        'IRC R905.1.2',
        `Climate Zone ${roofZone} roof missing Ice & Water Shield`,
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
    const effectiveRoofType = roofTypeStr || 'gable'
    const hasRidgeGeometry = effectiveRoofType !== 'flat' && effectiveRoofType !== 'conical'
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
    const rawSurfaceKind = String(n.surfaceKind ?? 'native-hillside')
    const surfaceKind = (
      Object.hasOwn(SITE_GRADE_IS_IMPERVIOUS, rawSurfaceKind) ? rawSurfaceKind : 'native-hillside'
    ) as SiteGradeSurfaceKind
    const isImpervious = SITE_GRADE_IS_IMPERVIOUS[surfaceKind]
    const minReqPct = isImpervious ? 2 : 5
    const gradeSpec: SiteGradeSpec = {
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
    }
    const metrics = computeSiteGradeMetrics(gradeSpec)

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

    // 6b. Underground utility burial cover (< 3'-0" concrete blanket rule) & cross-trade crossing clashes
    const rawRuns = Array.isArray(n.undergroundUtilities) ? (n.undergroundUtilities as readonly Record<string, unknown>[]) : []
    const validRuns: Array<{ run: UndergroundUtilityRun; hasConcreteBlanket: boolean; label: string }> = []
    const minCoverM =
      typeof n.minPipeCoverM === 'number' && Number.isFinite(n.minPipeCoverM) && n.minPipeCoverM >= 0
        ? n.minPipeCoverM
        : 0.9144
    const minCrossingM =
      typeof n.minUtilityCrossingClearanceM === 'number' &&
      Number.isFinite(n.minUtilityCrossingClearanceM) &&
      n.minUtilityCrossingClearanceM >= 0
        ? n.minUtilityCrossingClearanceM
        : 0.3048

    const validUtilityTrades = new Set<UndergroundUtilityRun['trade']>([
      'SD',
      'SS',
      'W',
      'FW',
      'E',
      'G',
      'RW',
      'IRR',
    ])

    for (let idx = 0; idx < rawRuns.length; idx += 1) {
      const r = rawRuns[idx]
      if (
        !r ||
        typeof r !== 'object' ||
        !Array.isArray(r.startXZ) ||
        r.startXZ.length < 2 ||
        !Array.isArray(r.endXZ) ||
        r.endXZ.length < 2
      ) {
        continue
      }
      const sx = r.startXZ[0]
      const sz = r.startXZ[1]
      const ex = r.endXZ[0]
      const ez = r.endXZ[1]
      const sy = r.startInvertY
      const ey = r.endInvertY
      if (
        typeof sx !== 'number' ||
        !Number.isFinite(sx) ||
        typeof sz !== 'number' ||
        !Number.isFinite(sz) ||
        typeof ex !== 'number' ||
        !Number.isFinite(ex) ||
        typeof ez !== 'number' ||
        !Number.isFinite(ez) ||
        typeof sy !== 'number' ||
        !Number.isFinite(sy) ||
        typeof ey !== 'number' ||
        !Number.isFinite(ey)
      ) {
        continue
      }
      const trade: UndergroundUtilityRun['trade'] =
        typeof r.trade === 'string' && validUtilityTrades.has(r.trade as UndergroundUtilityRun['trade'])
          ? (r.trade as UndergroundUtilityRun['trade'])
          : 'SD'
      const run: UndergroundUtilityRun = {
        id: typeof r.id === 'string' && r.id.trim() ? r.id.trim() : `${n.id}-util-${idx + 1}`,
        trade,
        startXZ: [sx, sz],
        endXZ: [ex, ez],
        startInvertY: sy,
        endInvertY: ey,
        outerDiameterM:
          typeof r.outerDiameterM === 'number' && Number.isFinite(r.outerDiameterM) && r.outerDiameterM > 0
            ? r.outerDiameterM
            : 0.3048,
      }
      const hasConcreteBlanket = r.hasConcreteBlanket === true
      const label = run.id ?? `${trade}-${idx + 1}`
      validRuns.push({ run, hasConcreteBlanket, label })

      const cover = evaluateUndergroundPipeCover(gradeSpec, run, minCoverM)
      if (cover.needsConcreteBlanket && !hasConcreteBlanket) {
        push(
          'SRF-CIVIL-MIN-COVER',
          'warning',
          'APWA / LAWA Std Plan S-305',
          `Underground ${run.trade} run "${label}" has ${cover.minObservedCoverM}m cover (< ${cover.requiredMinCoverM}m min)`,
          `Provide concrete blanket / encasement over ~${cover.blanketLengthM}m (worst cover at (${cover.worstPointXZ[0]}, ${cover.worstPointXZ[1]})), or lower pipe invert.`,
          [n.id],
        )
      }
    }

    const maxCrossingFindings = 64
    let crossingFindingsEmitted = 0
    for (let i = 0; i < validRuns.length && crossingFindingsEmitted < maxCrossingFindings; i += 1) {
      const a = validRuns[i]!
      const aMinX = Math.min(a.run.startXZ[0], a.run.endXZ[0])
      const aMaxX = Math.max(a.run.startXZ[0], a.run.endXZ[0])
      const aMinZ = Math.min(a.run.startXZ[1], a.run.endXZ[1])
      const aMaxZ = Math.max(a.run.startXZ[1], a.run.endXZ[1])
      for (let j = i + 1; j < validRuns.length && crossingFindingsEmitted < maxCrossingFindings; j += 1) {
        const b = validRuns[j]!
        const pad = 0.5 * (a.run.outerDiameterM + b.run.outerDiameterM) + 1e-4
        if (
          aMaxX + pad < Math.min(b.run.startXZ[0], b.run.endXZ[0]) ||
          Math.max(b.run.startXZ[0], b.run.endXZ[0]) + pad < aMinX ||
          aMaxZ + pad < Math.min(b.run.startXZ[1], b.run.endXZ[1]) ||
          Math.max(b.run.startXZ[1], b.run.endXZ[1]) + pad < aMinZ
        ) {
          continue
        }
        const clash = checkUndergroundUtilityClearance(a.run, b.run, minCrossingM)
        if (!clash.hasConflict) continue
        crossingFindingsEmitted += 1
        const isPhysicalOverlap = clash.verticalClearanceM !== null && clash.verticalClearanceM < 0
        push(
          'SRF-CIVIL-UTILITY-CROSSING',
          isPhysicalOverlap ? 'error' : 'warning',
          'AWWA / NEC / APWA Crossing Clearance',
          `Underground utility crossing conflict: "${a.label}" (${a.run.trade}) vs "${b.label}" (${b.run.trade})`,
          clash.reason,
          [n.id],
        )
      }
    }
  }

  // 7. Exterior Wall Sloped Grade Profile clearance check (IRC R703.7.2.1)
  const wallById = new Map(anatomy.walls.map((w) => [w.id, w]))
  for (const n of all) {
    if (n.type !== 'surfaces:wall-finish' || (n.side !== 'exterior' && n.side !== 'both')) continue
    if (!Array.isArray(n.gradeProfile) || n.gradeProfile.length < 2) continue
    const domain = String(n.jobDomain ?? 'siding')
    if (domain !== 'siding' && domain !== 'stone-veneer') continue
    const siding = String(n.sidingKind ?? 'fiber-cement-lap')
    if (n.isRetainingWall === true || (domain === 'siding' && siding === 'architectural-concrete')) continue
    if (flaggedClearanceWallIds.has(n.id)) continue

    const validProfile = (n.gradeProfile as readonly WallGradeProfilePoint[]).filter(
      (pt) => pt && Number.isFinite(pt.u) && Number.isFinite(pt.bottomYM),
    )
    if (validProfile.length < 2) continue

    const clearanceIn = finiteNum(n.gradeClearanceIn, 6)
    const minIn = domain === 'stone-veneer' || siding === 'brick-veneer' || siding === 'stucco-3coat' ? 4 : 6
    const minClearanceM = minIn * 0.0254

    const hostWall = typeof n.hostWallId === 'string' ? wallById.get(n.hostWallId) : undefined
    const hasExplicitCoords =
      Array.isArray(n.start) &&
      Array.isArray(n.end) &&
      typeof (n.start as readonly unknown[])[0] === 'number' &&
      typeof (n.start as readonly unknown[])[1] === 'number' &&
      typeof (n.end as readonly unknown[])[0] === 'number' &&
      typeof (n.end as readonly unknown[])[1] === 'number'
    const startPt: Vec2 | null = hostWall
      ? hostWall.start
      : hasExplicitCoords
        ? [Number((n.start as readonly number[])[0]), Number((n.start as readonly number[])[1])]
        : null
    const endPt: Vec2 | null = hostWall
      ? hostWall.end
      : hasExplicitCoords
        ? [Number((n.end as readonly number[])[0]), Number((n.end as readonly number[])[1])]
        : null
    const maxProfileU = Math.max(0, ...validProfile.map((pt) => pt.u))
    const lenM =
      hostWall && hostWall.lengthM > 0.05
        ? hostWall.lengthM
        : startPt && endPt
          ? Math.max(0.05, Math.hypot(endPt[0] - startPt[0], endPt[1] - startPt[1]))
          : Math.max(0.05, maxProfileU)
    const hM =
      typeof n.heightM === 'number' && Number.isFinite(n.heightM) && n.heightM > 0.2
        ? n.heightM
        : hostWall && hostWall.heightM > 0.2
          ? hostWall.heightM
          : 2.7432

    let minEffectiveClearanceIn = clearanceIn

    // (a) Check if gradeProfile maxGradeY intrudes into the top-clamped cladding band (`hM - 0.15`)
    const maxGradeY = Math.max(...validProfile.map((pt) => pt.bottomYM))
    const clampedTopBottomM = hM - 0.15
    if (maxGradeY > clampedTopBottomM - minClearanceM) {
      const topClearanceIn = Math.max(0, round2((clampedTopBottomM - maxGradeY) / 0.0254))
      minEffectiveClearanceIn = Math.min(minEffectiveClearanceIn, topClearanceIn)
    }

    // (b) Check if sloped gradeProfile encroaches within `< minIn` of any wall opening sill
    const rawOpenings: ReadonlyArray<{ startU: number; endU: number; sillYM: number; headYM: number }> = hostWall
      ? hostWall.openings
      : Array.isArray(n.openings)
        ? (n.openings as ReadonlyArray<Record<string, unknown>>)
            .filter(
              (op) =>
                op &&
                typeof op.startU === 'number' &&
                Number.isFinite(op.startU) &&
                typeof op.endU === 'number' &&
                Number.isFinite(op.endU) &&
                typeof op.sillYM === 'number' &&
                Number.isFinite(op.sillYM) &&
                typeof op.headYM === 'number' &&
                Number.isFinite(op.headYM),
            )
            .map((op) => ({
              startU: op.startU as number,
              endU: op.endU as number,
              sillYM: op.sillYM as number,
              headYM: op.headYM as number,
            }))
        : []
    for (const op of rawOpenings) {
      const u0 = Math.max(0, Math.min(lenM, Math.min(op.startU, op.endU)))
      const u1 = Math.max(0, Math.min(lenM, Math.max(op.startU, op.endU)))
      if (u1 - u0 <= 0.05) continue
      const sillY = Math.min(op.sillYM, op.headYM)
      let localMaxGradeY = Math.max(
        sampleWallGradeProfile(lenM, validProfile, u0),
        sampleWallGradeProfile(lenM, validProfile, (u0 + u1) * 0.5),
        sampleWallGradeProfile(lenM, validProfile, u1),
      )
      for (const pt of validProfile) {
        if (pt.u > u0 && pt.u < u1) {
          localMaxGradeY = Math.max(localMaxGradeY, pt.bottomYM, sampleWallGradeProfile(lenM, validProfile, pt.u))
        }
      }
      if (sillY <= 0.08 && localMaxGradeY <= 0.30) continue
      if (localMaxGradeY > 0.01 && sillY - localMaxGradeY < minClearanceM - 0.005) {
        const sillClearanceIn = Math.max(0, round2((sillY - localMaxGradeY) / 0.0254))
        minEffectiveClearanceIn = Math.min(minEffectiveClearanceIn, sillClearanceIn)
      }
    }

    // (c) Check actual `surfaces:site-grade` terrain elevation vs cladding `gradeProfile` bottom along stations
    if (startPt && endPt && siteGradeNodes.length > 0) {
      const wallLvl = typeof n.parentId === 'string' ? nodes[n.parentId] : undefined
      const wallElevM = typeof wallLvl?.elevation === 'number' && Number.isFinite(wallLvl.elevation) ? wallLvl.elevation : 0
      const sampleUs = new Set<number>([0, lenM * 0.25, lenM * 0.5, lenM * 0.75, lenM])
      for (const pt of validProfile) {
        if (pt.u >= 0 && pt.u <= lenM) sampleUs.add(pt.u)
      }
      for (const sg of siteGradeNodes) {
        if (!Array.isArray(sg.polygon) || sg.polygon.length < 3) continue
        const sgPoly = (sg.polygon as ReadonlyArray<readonly [number, number]>).filter(
          (p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]),
        ) as readonly Vec2[]
        if (sgPoly.length < 3) continue
        const sgLvl = typeof sg.parentId === 'string' ? nodes[sg.parentId] : undefined
        const sgElevM = typeof sgLvl?.elevation === 'number' && Number.isFinite(sgLvl.elevation) ? sgLvl.elevation : 0
        const sgSpec: SiteGradeSpec = {
          polygon: sgPoly,
          surfaceKind: String(sg.surfaceKind ?? 'native-hillside') as SiteGradeSurfaceKind,
          slopeAxis: sg.slopeAxis === 'x' ? 'x' : 'z',
          slopeProfile: Array.isArray(sg.slopeProfile) ? (sg.slopeProfile as SiteGradeSpec['slopeProfile']) : undefined,
          slopePct: typeof sg.slopePct === 'number' ? sg.slopePct : undefined,
          slopeDirectionDeg: typeof sg.slopeDirectionDeg === 'number' ? sg.slopeDirectionDeg : undefined,
          originElevationY: typeof sg.originElevationY === 'number' ? sg.originElevationY : 0,
          elevationPoints: Array.isArray(sg.elevationPoints) ? (sg.elevationPoints as SiteGradeSpec['elevationPoints']) : undefined,
          flatPads: Array.isArray(sg.flatPads) ? (sg.flatPads as SiteGradeSpec['flatPads']) : undefined,
          baseDatumY: typeof sg.baseDatumY === 'number' ? sg.baseDatumY : -1.0,
        }
        for (const u of sampleUs) {
          const t = lenM > 1e-6 ? Math.max(0, Math.min(1, u / lenM)) : 0
          const wx = startPt[0] + (endPt[0] - startPt[0]) * t
          const wz = startPt[1] + (endPt[1] - startPt[1]) * t
          if (!pointInOrOnSimplePolygon2D(wx, wz, sgPoly, 0.25)) continue
          const localTerrainY = sampleSiteGradeElevation(sgSpec, wx, wz) + sgElevM - wallElevM
          const claddingBottomY = Math.max(-4.0, Math.min(hM - 0.15, sampleWallGradeProfile(lenM, validProfile, u)))
          const stationClearanceIn = round2((claddingBottomY - localTerrainY) / 0.0254)
          if (stationClearanceIn < minIn - 0.05) {
            minEffectiveClearanceIn = Math.min(minEffectiveClearanceIn, Math.max(0, stationClearanceIn))
          }
        }
      }
    }

    if (minEffectiveClearanceIn < minIn - 0.05) {
      push(
        'SRF-IRC-R703-SLOPED-GRADE-CLEARANCE',
        'warning',
        'IRC R703.7.2.1',
        `Sloped exterior wall finish "${String(n.name ?? n.id)}" has ${round2(minEffectiveClearanceIn)}" effective grade clearance (< ${minIn}" minimum)`,
        `Maintain at least ${minIn}" clearance between exterior cladding/openings and sloped earth grade along all gradeProfile stations (or mark concrete base as retaining wall).`,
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
