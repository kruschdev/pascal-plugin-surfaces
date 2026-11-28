import { describe, expect, test } from 'bun:test'
import { auditSceneSurfaces } from '../surfaces/audit'
import { buildSurfacesBom, formatSurfacesBomCsv } from '../surfaces/pricing'
import { buildSurfacesSchedule, formatSurfacesScheduleCsv } from '../surfaces/schedule'
import type { SceneNodeLike } from '../surfaces/tables'

describe('IRC / GA-214 / IECC / TCNA / NWFA / NSI Code Audit & CSV Export', () => {
  test('catches intentional violations across every surface domain', () => {
    const badScene: Record<string, SceneNodeLike> = {
      lvl_1: { id: 'lvl_1', type: 'level', name: 'Level 1', level: 0 },
      str_24: { id: 'str_24', type: 'structural:assembly', parentId: 'lvl_1', studSpacingIn: 24, studSize: '2x6' },
      asm: {
        id: 'asm',
        type: 'surfaces:assembly',
        parentId: 'lvl_1',
        climateZone: '6A',
        includeInsulation: true,
        wallInsulationKind: 'fiberglass-batt-r13', // too low for 6A 2x6
        atticInsulationKind: 'blown-cellulose-r38', // too low for 6A (R-60)
        exteriorSheathing: 'zip-system-r-sheathing',
        vaporBarrier: 'poly-6mil', // double vapor barrier rot hazard
      },
      w_garage: {
        id: 'w_garage',
        type: 'surfaces:wall-finish',
        parentId: 'lvl_1',
        side: 'interior',
        roomName: 'Garage',
        roomKind: 'garage',
        drywallBoard: 'standard-1/2', // violates IRC R302.6
        drywallLayers: 1,
      },
      w_bath: {
        id: 'w_bath',
        type: 'surfaces:wall-finish',
        parentId: 'lvl_1',
        side: 'interior',
        roomName: 'Bath 1',
        roomKind: 'bathroom',
        drywallBoard: 'standard-1/2', // violates IRC R702.3.7
        includePaint: true,
        paintFinish: 'flat', // violates wet room sheen rule
      },
      w_stone: {
        id: 'w_stone',
        type: 'surfaces:wall-finish',
        parentId: 'lvl_1',
        side: 'exterior',
        jobDomain: 'stone-veneer',
        includeSheathing: false, // violates R602.10
        wrbKind: 'tyvek-housewrap', // stone veneer needs Grade D 2-layer
        includeWeepScreed: false, // violates R703.7.2.1
        gradeClearanceIn: 1, // < 4"
      },
      fl_shower: {
        id: 'fl_shower',
        type: 'surfaces:floor-finish',
        parentId: 'lvl_1',
        roomName: 'Bath 1',
        roomKind: 'bathroom',
        jobDomain: 'tiling',
        tileMaterial: 'marble-tile',
        tileAreaKind: 'shower-floor',
        groutKind: 'sanded', // scratches marble warning
        substrateWood: true,
        includeBackerBoard: false, // violates TCNA
        includeWaterproofing: false, // violates TCNA wet area
        includeCeilingDrywall: true,
        ceilingDrywallBoard: 'standard-1/2', // violates 24" OC sag rule
      },
      sl_marble: {
        id: 'sl_marble',
        type: 'surfaces:counter-slab',
        parentId: 'lvl_1',
        roomName: 'Kitchen',
        application: 'island',
        slabKind: 'marble-calacatta-honed',
        overhangIn: 12, // > 6" marble limit
        hasSupportBrackets: false,
        sealed: false,
      },
      rf_bad: {
        id: 'rf_bad',
        type: 'surfaces:roof-finish',
        parentId: 'lvl_1',
        roofType: 'shed',
        pitchDeg: 4, // ~0.84:12 < 2:12 min for shingles
        roofingKind: 'asphalt-architectural',
        includeIceShield: false, // Zone 6A requires ice shield
        includeDripEdge: false,
        includeRidgeVent: true,
        hasSoffitIntake: false,
      },
    }

    const audit = auditSceneSurfaces(badScene, { climateZone: '6A' })
    const ruleIds = new Set(audit.findings.map((f) => f.ruleId))

    expect(audit.passed).toBe(false)
    expect(ruleIds.has('SRF-IECC-WALL-R')).toBe(true)
    expect(ruleIds.has('SRF-IECC-ATTIC-R')).toBe(true)
    expect(ruleIds.has('SRF-DOUBLE-VAPOR-BARRIER')).toBe(true)
    expect(ruleIds.has('SRF-IRC-R302-6-GARAGE-TYPEX')).toBe(true)
    expect(ruleIds.has('SRF-IRC-R702-3-7-MOISTURE-BOARD')).toBe(true)
    expect(ruleIds.has('SRF-SSPC-WET-PAINT-SHEEN')).toBe(true)
    expect(ruleIds.has('SRF-IRC-R703-8-2-GRADE-D')).toBe(true)
    expect(ruleIds.has('SRF-IRC-R703-8-WEEP-SCREED')).toBe(true)
    expect(ruleIds.has('SRF-TCNA-TILE-BACKER')).toBe(true)
    expect(ruleIds.has('SRF-TCNA-WET-WATERPROOFING')).toBe(true)
    expect(ruleIds.has('SRF-IRC-R702-3-5-CEILING-SAG')).toBe(true)
    expect(ruleIds.has('SRF-NSI-SLAB-OVERHANG')).toBe(true)
    expect(ruleIds.has('SRF-NSI-STONE-SEALER')).toBe(true)
    expect(ruleIds.has('SRF-IRC-R905-2-2-MIN-PITCH')).toBe(true)
    expect(ruleIds.has('SRF-IRC-R905-1-2-ICE-SHIELD')).toBe(true)
    expect(ruleIds.has('SRF-IRC-R806-VENT-BALANCE')).toBe(true)

    const schedule = buildSurfacesSchedule(badScene, { climateZone: '6A' })
    const bom = buildSurfacesBom(badScene, { climateZone: '6A', schedule })
    expect(formatSurfacesBomCsv(bom)).toContain('Domain,Category,SKU,Item')
    expect(formatSurfacesScheduleCsv(schedule)).toContain('Room,Type,Floor SqFt')
  })
})
