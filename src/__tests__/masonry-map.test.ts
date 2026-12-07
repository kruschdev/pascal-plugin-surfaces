import { describe, expect, test } from 'bun:test'
import {
  DEFAULT_CONTRACTOR_MASONRY_SWATCHES,
  compareMasonryZoneSwap,
  compileContractorMasonryMap,
  computeMasonryPackBreakdown,
  type MasonrySwatchSpec,
  type MasonryZoneInput,
} from '../surfaces/masonry-map'
import type { SceneNodeLike } from '../surfaces/tables'

function getSwatch(tag: string): MasonrySwatchSpec {
  const sw = DEFAULT_CONTRACTOR_MASONRY_SWATCHES.find((s) => s.tag === tag)
  if (!sw) throw new Error(`Missing default masonry swatch ${tag}`)
  return sw
}

function buildMasonryTestScene(): Record<string, SceneNodeLike> {
  return {
    bldg_1: { id: 'bldg_1', type: 'building', name: 'Mountain Residence' },
    lvl_1: { id: 'lvl_1', type: 'level', parentId: 'bldg_1', name: 'Main Level', level: 0 },

    // Exterior perimeter walls (6m x 6m = 36 sqm footprint)
    w_south: {
      id: 'w_south',
      type: 'wall',
      parentId: 'lvl_1',
      start: [0, 0],
      end: [6, 0],
      height: 3.0,
      thickness: 0.15,
    },
    w_east: {
      id: 'w_east',
      type: 'wall',
      parentId: 'lvl_1',
      start: [6, 0],
      end: [6, 6],
      height: 3.0,
      thickness: 0.15,
    },
    w_north: {
      id: 'w_north',
      type: 'wall',
      parentId: 'lvl_1',
      start: [6, 6],
      end: [0, 6],
      height: 3.0,
      thickness: 0.15,
    },
    w_west: {
      id: 'w_west',
      type: 'wall',
      parentId: 'lvl_1',
      start: [0, 6],
      end: [0, 0],
      height: 3.0,
      thickness: 0.15,
    },

    rm_great: {
      id: 'rm_great',
      type: 'zone',
      parentId: 'lvl_1',
      name: 'Great Room',
      roomKind: 'living',
      polygon: [
        [0, 0],
        [6, 0],
        [6, 6],
        [0, 6],
      ],
    },

    // 1. Exterior stone veneer wall finish linked to w_south
    wf_ext_stone: {
      id: 'wf_ext_stone',
      type: 'surfaces:wall-finish',
      parentId: 'lvl_1',
      wallId: 'w_south',
      domain: 'stone-veneer',
      veneerKind: 'natural-thin-stone-veneer',
      name: 'South Facade Fieldstone Wainscot',
      isExterior: true,
    },

    // 2. Interior thin-brick accent wall finish
    wf_int_brick: {
      id: 'wf_int_brick',
      type: 'surfaces:stone-veneer',
      parentId: 'lvl_1',
      roomId: 'rm_great',
      roomName: 'Great Room',
      name: 'Great Room Whitewashed Thin Brick German Smear',
      isExterior: false,
      netAreaSqft: 120,
      outsideCornerLf: 10,
    },

    // 3. Explicit hearth counter-slab node
    slab_hearth_custom: {
      id: 'slab_hearth_custom',
      type: 'surfaces:counter-slab',
      parentId: 'lvl_1',
      roomId: 'rm_great',
      application: 'hearth',
      name: 'Library Hearth Cap',
      width: 1.8,
      depth: 0.6,
      height: 0.06,
      hearthFrontExtensionIn: 20,
      hearthSideExtensionIn: 12,
      hearthThicknessIn: 2.25,
    },

    // 4. Generic 3D fireplace node (auto-generates surround + paired hearth cap)
    fp_great: {
      id: 'fp_great',
      type: 'item',
      kind: 'fireplace',
      parentId: 'lvl_1',
      roomId: 'rm_great',
      roomName: 'Great Room',
      name: 'Great Room Cultured Ledgestone Fireplace',
      width: 1.8,
      height: 2.8,
      depth: 0.5,
      hearthFrontExtensionIn: 20,
      hearthSideExtensionIn: 12,
      mantelClearanceAboveOpeningIn: 14,
      mantelProjectionIn: 8,
    },

    // 5. Exterior chimney chase node
    chim_north: {
      id: 'chim_north',
      type: 'item',
      kind: 'chimney-chase',
      parentId: 'lvl_1',
      name: 'North Ashlar Chimney Chase',
      width: 1.5,
      height: 4.5,
      depth: 0.9,
    },
  }
}

describe('DEFAULT_CONTRACTOR_MASONRY_SWATCHES & computeMasonryPackBreakdown', () => {
  test('validates MS-01..MS-08 default contractor swatch catalog invariants', () => {
    expect(DEFAULT_CONTRACTOR_MASONRY_SWATCHES.length).toBe(8)
    const tags = DEFAULT_CONTRACTOR_MASONRY_SWATCHES.map((s) => s.tag)
    expect(tags).toEqual(['MS-01', 'MS-02', 'MS-03', 'MS-04', 'MS-05', 'MS-06', 'MS-07', 'MS-08'])

    for (const sw of DEFAULT_CONTRACTOR_MASONRY_SWATCHES) {
      expect(sw.hex).toMatch(/^#[0-9A-F]{6}$/)
      expect(sw.accentHex).toMatch(/^#[0-9A-F]{6}$/)
      expect(sw.mortarHex).toMatch(/^#[0-9A-F]{6}$/)
      expect(sw.depthMm).toBeGreaterThanOrEqual(8)
      expect(sw.deadLoadPsf).toBeGreaterThan(0)
      expect(sw.flatBoxSqft).toBeGreaterThanOrEqual(1)
      expect(sw.mortarSqftPer80LbBag).toBeGreaterThanOrEqual(5)

      if (sw.installationClass === 'adhered') {
        expect(sw.deadLoadPsf).toBeLessThanOrEqual(15)
        expect(sw.requiresLath).toBe(true)
        expect(sw.requiresStructuralLedger).toBe(false)
      } else if (sw.installationClass === 'full-bed') {
        expect(sw.deadLoadPsf).toBeGreaterThan(30)
        expect(sw.requiresLath).toBe(false)
        expect(sw.requiresStructuralLedger).toBe(true)
      } else if (sw.installationClass === 'slab-cap') {
        expect(sw.cornerBoxLf).toBe(0)
        expect(sw.catalogCornerSkuId).toBeNull()
        expect(sw.requiresLath).toBe(false)
      }
    }
  })

  test('returns zeroed pack breakdown for zero, negative, or NaN areas and corner LF', () => {
    const ms01 = getSwatch('MS-01')
    for (const bad of [0, -0, -25, Number.NaN, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY]) {
      const pack = computeMasonryPackBreakdown({
        swatch: ms01,
        netAreaSqft: bad,
        outsideCornerLf: bad,
        baseWeepLf: bad,
        isExterior: true,
      })
      expect(pack).toEqual({
        flatSqftWithWaste: 0,
        flatBoxes: 0,
        flatPurchasedSqft: 0,
        cornerLfWithWaste: 0,
        cornerBoxes: 0,
        cornerPurchasedLf: 0,
        mortar80LbBags: 0,
        metalLathSheets: 0,
        wrbGradeDRolls: 0,
        weepScreed10FtLengths: 0,
        weepVentsEach: 0,
        sealerGallons: 0,
        slabCapSqft: 0,
        materialUsd: 0,
      })
    }
  })

  test('computes adhered veneer packs (MS-01): corner return deduction, lath, exterior WRB & weep screed vs interior', () => {
    const ms01 = getSwatch('MS-01') // adhered, 10% waste, 12 sqft/box, 8 LF/corner box, 22 sqft/bag, lath=true, sealer=true

    // Exterior adhered: 100 sqft net, 16 LF corners, 20 LF base
    // Effective flat net = 100 - 16 * 0.75 = 88 sqft -> +10% waste = 96.8 sqft -> ceil(96.8 / 12) = 9 boxes (108 sqft)
    // Corners = 16 * 1.08 = 17.28 LF -> ceil(17.28 / 8) = 3 boxes (24 LF)
    // Mortar coverage = 96.8 + 17.28 = 114.08 -> ceil(114.08 / 22) = 6 bags
    // Lath = ceil((100 * 1.1) / 18) = ceil(110 / 18) = 7 sheets
    // WRB = ceil((100 * 2.15) / 324) = 1 roll
    // Weep screed = ceil((20 * 1.08) / 10) = ceil(21.6 / 10) = 3 lengths; weep vents = 0
    const extPack = computeMasonryPackBreakdown({
      swatch: ms01,
      netAreaSqft: 100,
      outsideCornerLf: 16,
      baseWeepLf: 20,
      isExterior: true,
      applySealer: true,
    })
    expect(extPack.flatSqftWithWaste).toBe(96.8)
    expect(extPack.flatBoxes).toBe(9)
    expect(extPack.flatPurchasedSqft).toBe(108)
    expect(extPack.cornerLfWithWaste).toBe(17.28)
    expect(extPack.cornerBoxes).toBe(3)
    expect(extPack.cornerPurchasedLf).toBe(24)
    expect(extPack.mortar80LbBags).toBe(6)
    expect(extPack.metalLathSheets).toBe(7)
    expect(extPack.wrbGradeDRolls).toBe(1)
    expect(extPack.weepScreed10FtLengths).toBe(3)
    expect(extPack.weepVentsEach).toBe(0)
    expect(extPack.sealerGallons).toBe(1)
    expect(extPack.slabCapSqft).toBe(0)
    expect(extPack.materialUsd).toBeGreaterThan(0)

    // Interior adhered: zero WRB rolls and zero weep screed, still requires metal lath on framing
    const intPack = computeMasonryPackBreakdown({
      swatch: ms01,
      netAreaSqft: 100,
      outsideCornerLf: 16,
      baseWeepLf: 20,
      isExterior: false,
      applySealer: false,
    })
    expect(intPack.metalLathSheets).toBe(7)
    expect(intPack.wrbGradeDRolls).toBe(0)
    expect(intPack.weepScreed10FtLengths).toBe(0)
    expect(intPack.weepVentsEach).toBe(0)
    expect(intPack.sealerGallons).toBe(0)
    expect(intPack.materialUsd).toBeLessThan(extPack.materialUsd)
  })

  test('computes full-bed packs (MS-04) with weep vents @ 24" OC and no lath/screed, plus slab-cap packs (MS-03)', () => {
    const ms04 = getSwatch('MS-04') // full-bed brick, requiresSealer=false, requiresLath=false
    const fullBedExt = computeMasonryPackBreakdown({
      swatch: ms04,
      netAreaSqft: 120,
      outsideCornerLf: 10,
      baseWeepLf: 24,
      isExterior: true,
      applySealer: true,
    })
    expect(fullBedExt.metalLathSheets).toBe(0)
    expect(fullBedExt.wrbGradeDRolls).toBe(1)
    expect(fullBedExt.weepScreed10FtLengths).toBe(0)
    expect(fullBedExt.weepVentsEach).toBe(12) // 24 LF / 2 ft OC = 12 vents
    expect(fullBedExt.sealerGallons).toBe(0) // MS-04 clay brick requiresSealer === false
    expect(fullBedExt.slabCapSqft).toBe(0)

    const ms03 = getSwatch('MS-03') // slab-cap limestone, 8% waste
    const slabPack = computeMasonryPackBreakdown({
      swatch: ms03,
      netAreaSqft: 20,
      outsideCornerLf: 12, // corners ignored on slab-cap
      baseWeepLf: 10,
      isExterior: true,
      applySealer: true,
    })
    expect(slabPack.flatSqftWithWaste).toBe(21.6) // 20 * 1.08 (no corner deduction)
    expect(slabPack.slabCapSqft).toBe(21.6)
    expect(slabPack.flatPurchasedSqft).toBe(21.6)
    expect(slabPack.cornerBoxes).toBe(0)
    expect(slabPack.cornerLfWithWaste).toBe(0)
    expect(slabPack.metalLathSheets).toBe(0)
    expect(slabPack.wrbGradeDRolls).toBe(0)
    expect(slabPack.weepScreed10FtLengths).toBe(0)
    expect(slabPack.weepVentsEach).toBe(0)
    expect(slabPack.sealerGallons).toBe(1)
  })
})

describe('compileContractorMasonryMap — empty scene, auto-extraction & explicit merge', () => {
  test('returns zeroed totals, empty schedule/advisories, and no NaN on empty {} scene', () => {
    const emptyMap = compileContractorMasonryMap({})
    expect(emptyMap.zones).toEqual([])
    expect(emptyMap.schedule).toEqual([])
    expect(emptyMap.accessoryLines).toEqual([])
    expect(emptyMap.advisories).toEqual([])
    expect(emptyMap.swatches.length).toBe(8)
    expect(emptyMap.totals).toEqual({
      zoneCount: 0,
      netFlatAreaSqft: 0,
      netInteriorAreaSqft: 0,
      netExteriorAreaSqft: 0,
      netSlabCapSqft: 0,
      totalOutsideCornerLf: 0,
      totalBaseWeepLf: 0,
      totalDeadLoadLbs: 0,
      totalFlatBoxes: 0,
      totalCornerBoxes: 0,
      totalMortar80LbBags: 0,
      totalMetalLathSheets: 0,
      totalWrbGradeDRolls: 0,
      totalWeepScreedLengths: 0,
      totalWeepVents: 0,
      totalSealerGallons: 0,
      materialUsd: 0,
      laborHours: 0,
      laborUsd: 0,
      totalUsd: 0,
      warningCount: 0,
      errorCount: 0,
    })
  })

  test('auto-extracts wall-finish stone-veneer, counter-slab hearth, fireplace (+ paired hearth), and chimney nodes', () => {
    const scene = buildMasonryTestScene()
    const map = compileContractorMasonryMap(scene)

    const zoneIds = map.zones.map((z) => z.zoneId)
    expect(zoneIds).toContain('mz-wf_ext_stone')
    expect(zoneIds).toContain('mz-wf_int_brick')
    expect(zoneIds).toContain('mz-slab_hearth_custom')
    expect(zoneIds).toContain('mz-fp_great')
    expect(zoneIds).not.toContain('mz-fp_great-hearth')
    expect(zoneIds).toContain('mz-chim_north')

    const extStone = map.zones.find((z) => z.zoneId === 'mz-wf_ext_stone')!
    expect(extStone.isExterior).toBe(true)
    expect(extStone.tag).toBe('MS-02') // inferred from "Fieldstone"
    expect(extStone.wallIds).toEqual(['w_south'])
    expect(extStone.netAreaSqft).toBeGreaterThan(150)

    const intBrick = map.zones.find((z) => z.zoneId === 'mz-wf_int_brick')!
    expect(intBrick.isExterior).toBe(false)
    expect(intBrick.tag).toBe('MS-05') // inferred from "Whitewashed Thin Brick German Smear"
    expect(intBrick.netAreaSqft).toBe(120)

    const customHearth = map.zones.find((z) => z.zoneId === 'mz-slab_hearth_custom')!
    expect(customHearth.zoneRole).toBe('fireplace-hearth')
    expect(customHearth.tag).toBe('MS-03')
    expect(customHearth.installationClass).toBe('slab-cap')

    const fpSurround = map.zones.find((z) => z.zoneId === 'mz-fp_great')!
    expect(fpSurround.zoneRole).toBe('fireplace-surround')
    expect(fpSurround.tag).toBe('MS-01')

    const chimney = map.zones.find((z) => z.zoneId === 'mz-chim_north')!
    expect(chimney.zoneRole).toBe('fireplace-chimney-chase')
    expect(chimney.tag).toBe('MS-07') // inferred from "Ashlar"
    expect(chimney.isExterior).toBe(true)

    // Explicit hearth node prevents duplicate auto-paired hearth
    const ms03Schedule = map.schedule.find((s) => s.tag === 'MS-03')!
    expect(ms03Schedule.zoneIds).toEqual(['mz-slab_hearth_custom'])
    expect(map.accessoryLines.length).toBeGreaterThan(0)
    expect(map.totals.totalUsd).toBeGreaterThan(0)
  })

  test('merges explicit options.zones with precedence over auto-extracted duplicate zoneIds and supports exterior skirt fallback', () => {
    const scene = buildMasonryTestScene()
    const explicitOverrideZone: MasonryZoneInput = {
      zoneId: 'mz-fp_great',
      label: 'Explicit Custom Fireplace Surround',
      zoneRole: 'fireplace-surround',
      tag: 'MS-07',
      netAreaSqft: 95,
      outsideCornerLf: 18,
    }
    const extraPierZone: MasonryZoneInput = {
      zoneId: 'mz-entry-pier-1',
      label: 'Front Porch Entry Pier',
      zoneRole: 'porch-pier',
      tag: 'MS-02',
      isExterior: true,
      netAreaSqft: 42,
      outsideCornerLf: 16,
      baseWeepLf: 12,
    }

    const mergedMap = compileContractorMasonryMap(scene, {
      zones: [explicitOverrideZone, extraPierZone],
    })
    const fpMatches = mergedMap.zones.filter((z) => z.zoneId === 'mz-fp_great')
    expect(fpMatches.length).toBe(1)
    expect(fpMatches[0]!.label).toBe('Explicit Custom Fireplace Surround')
    expect(fpMatches[0]!.tag).toBe('MS-07')
    expect(fpMatches[0]!.netAreaSqft).toBe(95)
    expect(mergedMap.zones.some((z) => z.zoneId === 'mz-entry-pier-1')).toBe(true)

    // disabling autoExtractSceneZones keeps only explicit zones
    const explicitOnlyMap = compileContractorMasonryMap(scene, {
      zones: [extraPierZone],
      autoExtractSceneZones: false,
    })
    expect(explicitOnlyMap.zones.map((z) => z.zoneId)).toEqual(['mz-entry-pier-1'])

    // includeExteriorWainscotFallback synthesizes foundation skirt when scene has walls but zero masonry nodes
    const bareWallsScene: Record<string, SceneNodeLike> = {
      lvl_1: scene.lvl_1!,
      w_south: scene.w_south!,
      w_east: scene.w_east!,
      w_north: scene.w_north!,
      w_west: scene.w_west!,
      rm_great: scene.rm_great!,
    }
    const fallbackMap = compileContractorMasonryMap(bareWallsScene, {
      includeExteriorWainscotFallback: true,
    })
    expect(fallbackMap.zones.length).toBe(1)
    expect(fallbackMap.zones[0]!.zoneId).toBe('mz-ext-foundation-skirt')
    expect(fallbackMap.zones[0]!.zoneRole).toBe('foundation-skirt')
    expect(fallbackMap.zones[0]!.isExterior).toBe(true)
    expect(fallbackMap.zones[0]!.netAreaSqft).toBeGreaterThan(100)
  })
})

describe('zoneOverrides & compareMasonryZoneSwap live delta engine', () => {
  test('applies zoneOverrides and computes exact swap deltas when upgrading adhered MS-01 to full-bed MS-04 / MS-08', () => {
    const baseZones: MasonryZoneInput[] = [
      {
        zoneId: 'fp-main',
        label: 'Great Room Fireplace Surround',
        zoneRole: 'fireplace-surround',
        tag: 'MS-01',
        isExterior: false,
        netAreaSqft: 100,
        outsideCornerLf: 16,
        hasStructuralLedger: false,
      },
    ]

    const baseline = compileContractorMasonryMap({}, { zones: baseZones, autoExtractSceneZones: false })
    expect(baseline.zones[0]!.tag).toBe('MS-01')
    expect(baseline.advisories.length).toBe(0)

    // Verify zoneOverrides directly mutate tag, area, and flags
    const overridden = compileContractorMasonryMap(
      {},
      {
        zones: baseZones,
        autoExtractSceneZones: false,
        zoneOverrides: {
          'fp-main': {
            tag: '  ms-05 ',
            label: 'Whitewashed Brick Fireplace',
            netAreaSqft: 120,
          },
        },
      },
    )
    expect(overridden.zones[0]!.tag).toBe('MS-05')
    expect(overridden.zones[0]!.label).toBe('Whitewashed Brick Fireplace')
    expect(overridden.zones[0]!.netAreaSqft).toBe(120)

    // Swap adhered MS-01 (10.5 psf, no ledger needed) -> full-bed MS-04 (39.0 psf, structural ledger required)
    const swapToBrick = compareMasonryZoneSwap({}, 'fp-main', 'ms-04', {
      zones: baseZones,
      autoExtractSceneZones: false,
    })
    expect(swapToBrick.fromTag).toBe('MS-01')
    expect(swapToBrick.toTag).toBe('MS-04')
    expect(swapToBrick.deltaDeadLoadPsf).toBe(28.5) // 39.0 - 10.5
    expect(swapToBrick.deltaDeadLoadLbs).toBeGreaterThan(2500)
    expect(swapToBrick.requiresStructuralLedgerChange).toBe(true)
    expect(swapToBrick.deltaMaterialUsd).toBeCloseTo(
      swapToBrick.updatedMap.totals.materialUsd - baseline.totals.materialUsd,
      2,
    )
    expect(swapToBrick.deltaLaborUsd).toBeCloseTo(
      swapToBrick.updatedMap.totals.laborUsd - baseline.totals.laborUsd,
      2,
    )
    expect(swapToBrick.deltaTotalUsd).toBeCloseTo(
      swapToBrick.updatedMap.totals.totalUsd - baseline.totals.totalUsd,
      2,
    )
    expect(swapToBrick.addedAdvisories.some((a) => a.id === 'fp-main:R703.8.2:structural-ledger-required')).toBe(true)
    expect(swapToBrick.resolvedAdvisories).toEqual([])

    // Swap full-bed MS-08 -> adhered MS-01 resolves the IRC R703.8.2 structural ledger advisory
    const swapBackToAdhered = compareMasonryZoneSwap({}, 'fp-main', 'MS-01', {
      zones: [{ ...baseZones[0]!, tag: 'MS-08' }],
      autoExtractSceneZones: false,
    })
    expect(swapBackToAdhered.fromTag).toBe('MS-08')
    expect(swapBackToAdhered.toTag).toBe('MS-01')
    expect(swapBackToAdhered.deltaDeadLoadPsf).toBe(-35.5) // 10.5 - 46.0
    expect(swapBackToAdhered.requiresStructuralLedgerChange).toBe(true)
    expect(
      swapBackToAdhered.resolvedAdvisories.some((a) => a.id === 'fp-main:R703.8.2:structural-ledger-required'),
    ).toBe(true)
    expect(swapBackToAdhered.addedAdvisories).toEqual([])
  })
})

describe('IRC Building Code Advisories (R703.8.2, R703.8.6, R1001.11, R1003.10)', () => {
  test('enforces IRC R1001.11 hearth extensions (< 6 sqft vs >= 6 sqft opening) and thickness', () => {
    // Case A: Small firebox (< 6 sqft: 28" x 24" = 4.67 sqft) -> requires >= 16" front, >= 8" side, >= 2" thick
    const smallCompliantAndFailing = compileContractorMasonryMap(
      {},
      {
        autoExtractSceneZones: false,
        zones: [
          {
            zoneId: 'hearth-small-ok',
            label: 'Small Firebox Compliant Hearth',
            zoneRole: 'fireplace-hearth',
            netAreaSqft: 12,
            fireboxOpeningWidthIn: 28,
            fireboxOpeningHeightIn: 24, // 4.67 sqft
            hearthFrontExtensionIn: 16,
            hearthSideExtensionIn: 8,
            hearthThicknessIn: 2.0,
          },
          {
            zoneId: 'hearth-small-fail',
            label: 'Small Firebox Undersized Hearth',
            zoneRole: 'fireplace-hearth',
            netAreaSqft: 10,
            fireboxOpeningSqft: 5.5,
            hearthFrontExtensionIn: 15.5, // < 16"
            hearthSideExtensionIn: 7.5, // < 8"
            hearthThicknessIn: 1.5, // < 2.0"
          },
        ],
      },
    )

    expect(smallCompliantAndFailing.advisories.filter((a) => a.zoneId === 'hearth-small-ok')).toEqual([])
    const smallFailIds = smallCompliantAndFailing.advisories
      .filter((a) => a.zoneId === 'hearth-small-fail')
      .map((a) => a.id)
    expect(smallFailIds).toContain('hearth-small-fail:R1001.11:hearth-front-short')
    expect(smallFailIds).toContain('hearth-small-fail:R1001.11:hearth-side-short')
    expect(smallFailIds).toContain('hearth-small-fail:R1001.11:hearth-thin')

    // Case B: Large firebox (>= 6 sqft: 36" x 24" = 6.00 sqft exact boundary) -> requires >= 20" front, >= 12" side
    const largeBoundaryMap = compileContractorMasonryMap(
      {},
      {
        autoExtractSceneZones: false,
        zones: [
          {
            zoneId: 'hearth-large-short',
            label: '6 sqft Firebox With 18x10 Hearth',
            zoneRole: 'fireplace-hearth',
            netAreaSqft: 14,
            fireboxOpeningWidthIn: 36,
            fireboxOpeningHeightIn: 24, // 6.00 sqft -> triggers 20"/12" rule
            hearthFrontExtensionIn: 18,
            hearthSideExtensionIn: 10,
            hearthThicknessIn: 2.25,
          },
          {
            zoneId: 'hearth-large-ok',
            label: '6 sqft Firebox With 20x12 Hearth',
            zoneRole: 'fireplace-hearth',
            netAreaSqft: 16,
            fireboxOpeningSqft: 6.0,
            hearthFrontExtensionIn: 20,
            hearthSideExtensionIn: 12,
            hearthThicknessIn: 2.25,
          },
        ],
      },
    )

    const largeShortIds = largeBoundaryMap.advisories
      .filter((a) => a.zoneId === 'hearth-large-short')
      .map((a) => a.id)
    expect(largeShortIds).toContain('hearth-large-short:R1001.11:hearth-front-short')
    expect(largeShortIds).toContain('hearth-large-short:R1001.11:hearth-side-short')
    expect(largeBoundaryMap.advisories.filter((a) => a.zoneId === 'hearth-large-ok')).toEqual([])
  })

  test('enforces IRC R1003.10 combustible mantel clearances, R703.8.2 >15 psf adhered limit, and R703.8.6 exterior weeps', () => {
    const map = compileContractorMasonryMap(
      {},
      {
        autoExtractSceneZones: false,
        swatches: [
          {
            tag: 'MS-HEAVY-ADH',
            installationClass: 'adhered',
            deadLoadPsf: 18.5, // violates <= 15 psf adhered limit
          },
        ],
        zones: [
          {
            // Projection <= 1.5" requires >= 6" clearance (5" fails)
            zoneId: 'fp-trim-low',
            label: 'Shallow Trim Surround',
            zoneRole: 'fireplace-surround',
            netAreaSqft: 60,
            mantelProjectionIn: 1.25,
            mantelClearanceAboveOpeningIn: 5,
          },
          {
            // Projection <= 1.5" with 8" clearance passes
            zoneId: 'fp-trim-ok',
            label: 'Shallow Trim Compliant',
            zoneRole: 'fireplace-surround',
            netAreaSqft: 60,
            mantelProjectionIn: 1.5,
            mantelClearanceAboveOpeningIn: 8,
          },
          {
            // Projection > 1.5" requires >= 12" clearance (10" fails)
            zoneId: 'fp-mantel-low',
            label: 'Deep Timber Mantel Surround',
            zoneRole: 'fireplace-surround',
            netAreaSqft: 60,
            mantelProjectionIn: 6,
            mantelClearanceAboveOpeningIn: 10,
          },
          {
            // Overweight adhered veneer + missing exterior weep screed
            zoneId: 'ext-heavy-adh',
            label: 'Overweight Exterior Adhered Wall',
            zoneRole: 'exterior-wainscot',
            tag: 'MS-HEAVY-ADH',
            isExterior: true,
            netAreaSqft: 80,
            hasWeepScreed: false,
          },
          {
            // Full-bed exterior brick missing weep vents & structural ledger
            zoneId: 'ext-brick-noweeps',
            label: 'Exterior Brick Veneer Without Weeps',
            zoneRole: 'exterior-wainscot',
            tag: 'MS-04',
            isExterior: true,
            netAreaSqft: 100,
            hasStructuralLedger: false,
            hasWeepVents: false,
          },
        ],
      },
    )

    const advIds = map.advisories.map((a) => a.id)
    expect(advIds).toContain('fp-trim-low:R1003.10:mantel-clearance')
    expect(advIds).not.toContain('fp-trim-ok:R1003.10:mantel-clearance')
    expect(advIds).toContain('fp-mantel-low:R1003.10:mantel-clearance')
    expect(advIds).toContain('ext-heavy-adh:R703.8.2:adhered-overweight')
    expect(advIds).toContain('ext-heavy-adh:R703.8.6:missing-weep-screed')
    expect(advIds).toContain('ext-brick-noweeps:R703.8.2:structural-ledger-required')
    expect(advIds).toContain('ext-brick-noweeps:R703.8.6:missing-weep-vents')
    expect(map.totals.errorCount).toBe(3)
    expect(map.totals.warningCount).toBe(3)
  })
})

describe('Prototype pollution & malformed / NaN / Infinity input sanitization', () => {
  test('blocks __proto__, constructor, and prototype keys and sanitizes NaN/Infinity/negative inputs without mutating Object.prototype', () => {
    const poisonedNodes = JSON.parse(
      '{"__proto__":{"polluted":true,"type":"surfaces:stone-veneer","netAreaSqft":500},"constructor":{"type":"surfaces:stone-veneer","netAreaSqft":500},"prototype":{"type":"surfaces:stone-veneer","netAreaSqft":500}}',
    ) as Record<string, SceneNodeLike>
    poisonedNodes.arrNode = [] as unknown as SceneNodeLike
    poisonedNodes.nullNode = null as unknown as SceneNodeLike

    const poisonedOverrides = JSON.parse(
      '{"__proto__":{"tag":"MS-08","netAreaSqft":9999},"constructor":{"tag":"MS-08"},"valid-zone":{"netAreaSqft":-50,"outsideCornerLf":null}}',
    )

    const map = compileContractorMasonryMap(poisonedNodes, {
      laborRateUsd: Number.NaN,
      swatches: [
        null as unknown as Partial<MasonrySwatchSpec>,
        { tag: '__proto__', productName: 'Polluted' },
        { tag: 'constructor', productName: 'Polluted' },
        { tag: 'prototype', productName: 'Polluted' },
        {
          tag: 'ms-sanitized',
          hex: 'not-a-hex',
          depthMm: -20,
          deadLoadPsf: Number.NaN,
          wastePct: 999,
          flatBoxSqft: 0,
          cornerBoxLf: Number.NEGATIVE_INFINITY,
          mortarSqftPer80LbBag: -5,
          veneerKind: 'invalid-kind' as never,
          pattern: 'invalid-pattern' as never,
          mortarJoint: 'invalid-joint' as never,
          installationClass: 'invalid-class' as never,
        },
      ],
      zones: [
        {
          zoneId: '__proto__',
          label: 'Poison Zone 1',
          zoneRole: 'accent-wall',
          netAreaSqft: 100,
        },
        {
          zoneId: 'constructor',
          label: 'Poison Zone 2',
          zoneRole: 'accent-wall',
          netAreaSqft: 100,
        },
        {
          zoneId: 'prototype',
          label: 'Poison Zone 3',
          zoneRole: 'accent-wall',
          netAreaSqft: 100,
        },
        {
          zoneId: 'valid-zone',
          label: '   ',
          zoneRole: 'bogus-role' as never,
          tag: 'ms-sanitized',
          netAreaSqft: Number.POSITIVE_INFINITY,
          outsideCornerLf: Number.NaN,
          baseWeepLf: -100,
          wallIds: ['', '  ', 123 as unknown as string, 'w_1'],
        },
      ],
      zoneOverrides: poisonedOverrides,
    })

    // Object.prototype must remain completely untouched
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect(map.zones.map((z) => z.zoneId)).toEqual(['valid-zone'])
    expect(map.swatches.some((s) => s.tag === '__PROTO__' || s.tag === 'CONSTRUCTOR')).toBe(false)

    const sanitizedSwatch = map.swatches.find((s) => s.tag === 'MS-SANITIZED')!
    expect(sanitizedSwatch).toBeDefined()
    expect(sanitizedSwatch.depthMm).toBeGreaterThanOrEqual(8)
    expect(sanitizedSwatch.wastePct).toBeLessThanOrEqual(35)
    expect(sanitizedSwatch.flatBoxSqft).toBeGreaterThanOrEqual(1)
    expect(sanitizedSwatch.mortarSqftPer80LbBag).toBeGreaterThanOrEqual(5)

    const validZone = map.zones[0]!
    expect(validZone.label).toBe('valid-zone')
    expect(validZone.zoneRole).toBe('accent-wall')
    expect(validZone.netAreaSqft).toBe(0)
    expect(validZone.outsideCornerLf).toBe(0)
    expect(validZone.wallIds).toEqual(['w_1'])
    expect(Number.isFinite(map.totals.totalUsd)).toBe(true)

    // compareMasonryZoneSwap also guards unsafe zoneIds and null root nodes
    const unsafeSwap = compareMasonryZoneSwap(
      null as unknown as Record<string, SceneNodeLike>,
      '__proto__',
      '   ',
      { zoneOverrides: poisonedOverrides },
    )
    expect(({} as Record<string, unknown>).tag).toBeUndefined()
    expect(unsafeSwap.deltaTotalUsd).toBe(0)
    expect(Number.isFinite(unsafeSwap.deltaDeadLoadLbs)).toBe(true)
  })
})

describe('Phase 3 /audit-fix Regressions (S-B1..S-B3, S-O1)', () => {
  test('S-B1: mixed interior + exterior zones sharing MS-01 only bill exterior WRB and weep screed for exterior area', () => {
    const map = compileContractorMasonryMap(
      {},
      {
        zones: [
          {
            zoneId: 'int-fp',
            label: 'Indoor Fireplace',
            zoneRole: 'fireplace-surround',
            tag: 'MS-01',
            isExterior: false,
            netAreaSqft: 300,
          },
          {
            zoneId: 'ext-wainscot',
            label: 'Exterior Wainscot',
            zoneRole: 'exterior-wainscot',
            tag: 'MS-01',
            isExterior: true,
            netAreaSqft: 50,
            baseWeepLf: 10,
          },
        ],
      },
    )
    const line = map.schedule.find((s) => s.tag === 'MS-01')!
    expect(line).toBeDefined()
    // 50 sqft * 2.15 = 107.5 sqft -> 1 Grade-D roll (324 sqft/roll), NOT 3 rolls from 350 sqft
    expect(line.packs.wrbGradeDRolls).toBe(1)
    expect(line.packs.weepScreed10FtLengths).toBe(2) // 10 LF * 1.08 = 10.8 -> 2x 10ft
  })

  test('S-B2: cornerless swatch (MS-06 CMU) does not deduct 0.75 sqft/LF from flats or add phantom corner dead load', () => {
    const ms06 = getSwatch('MS-06')
    const packs = computeMasonryPackBreakdown({
      swatch: ms06,
      netAreaSqft: 30,
      outsideCornerLf: 40,
      isExterior: false,
    })
    expect(packs.flatBoxes).toBeGreaterThan(0)
    expect(packs.mortar80LbBags).toBeGreaterThan(0)
    expect(packs.cornerBoxes).toBe(0)

    const map = compileContractorMasonryMap(
      {},
      {
        zones: [
          {
            zoneId: 'cmu-pier',
            label: 'CMU Pier',
            zoneRole: 'porch-pier',
            tag: 'MS-06',
            isExterior: false,
            netAreaSqft: 30,
            outsideCornerLf: 40,
            hasStructuralLedger: true,
          },
        ],
      },
    )
    expect(map.zones[0]!.totalDeadLoadLbs).toBeCloseTo(30 * ms06.deadLoadPsf, 2)
  })

  test('S-B3 & S-O1: default auto-extracted fireplace is IRC-compliant and never duplicates an explicit hearth node; zero-height node does not synthesize horizontal slab', () => {
    const singleFp = compileContractorMasonryMap({
      fp1: { id: 'fp1', type: 'item', kind: 'fireplace', name: 'Living Fireplace' },
    })
    expect(singleFp.totals.errorCount).toBe(0)
    expect(singleFp.zones.filter((z) => z.zoneRole === 'fireplace-hearth').length).toBe(1)

    const fpWithExplicitHearth = compileContractorMasonryMap({
      fp1: { id: 'fp1', type: 'item', kind: 'fireplace', name: 'Living Fireplace' },
      h1: { id: 'h1', type: 'surfaces:counter-slab', application: 'hearth', name: 'Living Hearth', width: 1.8, depth: 0.6, height: 0.06 },
    })
    expect(fpWithExplicitHearth.zones.filter((z) => z.zoneRole === 'fireplace-hearth').length).toBe(1)
    expect(fpWithExplicitHearth.totals.errorCount).toBe(0)

    const zeroHeight = compileContractorMasonryMap({
      zw: { id: 'zw', type: 'surfaces:stone-veneer', name: 'Zero Height Stone', width: 2, height: 0, depth: 1 },
    })
    // Falls back to default zone area (85 sqft) instead of misclassifying height=0 as a 21.53 sqft horizontal slab
    expect(zeroHeight.zones[0]!.netAreaSqft).toBe(85)
  })
})

describe('Phase 4 Delta Convergence Regressions (D4-B1, D4-O1, D4-C1)', () => {
  test('D4-B1: exterior zones mixing explicit and omitted baseWeepLf accumulate effective base LF without short-circuiting', () => {
    const map = compileContractorMasonryMap(
      {},
      {
        zones: [
          { zoneId: 'ext-a', label: 'Ext A', zoneRole: 'exterior-wainscot', tag: 'MS-01', isExterior: true, netAreaSqft: 60, baseWeepLf: 10 },
          { zoneId: 'ext-b', label: 'Ext B', zoneRole: 'exterior-wainscot', tag: 'MS-01', isExterior: true, netAreaSqft: 300 },
        ],
      },
    )
    const ms01 = map.schedule.find((s) => s.tag === 'MS-01')!
    // Zone A (10 LF) + Zone B fallback (~25.98 LF) = ~35.98 LF -> 4x 10ft J-weep screed lengths (not 2!)
    expect(ms01.baseWeepLf).toBeGreaterThan(30)
    expect(ms01.packs.weepScreed10FtLengths).toBeGreaterThanOrEqual(4)
  })
})

describe('Spatial Graph & OpenCypher Ontology Compiler (compileMasonrySpatialGraph / diff / Cypher)', () => {
  test('compiles typed spatial graph nodes/edges, emits cross-trade REQUIRES_STRUCTURAL_LEDGER on full-bed swap, and exports injection-safe OpenCypher', async () => {
    const {
      compileMasonrySpatialGraph,
      diffMasonrySpatialGraphs,
      exportMasonryGraphCypher,
    } = await import('../surfaces/masonry-map')

    const zones: readonly MasonryZoneInput[] = [
      {
        zoneId: 'fp-surround',
        label: "Family Room Fireplace 'East'\nWall",
        zoneRole: 'fireplace-surround',
        tag: 'MS-02',
        isExterior: false,
        roomId: 'rm_family',
        roomName: 'Family Room',
        wallIds: ['wall_east_fp'],
        netAreaSqft: 44,
        outsideCornerLf: 15.2,
      },
      {
        zoneId: 'fp-hearth-cap',
        label: 'Honed Hearth Cap',
        zoneRole: 'fireplace-hearth',
        tag: 'MS-03',
        isExterior: false,
        roomId: 'rm_family',
        roomName: 'Family Room',
        wallIds: ['wall_east_fp'],
        netAreaSqft: 13.5,
      },
    ]

    const gAdhered = compileMasonrySpatialGraph({}, { zones })
    expect(gAdhered.summary.nodeCount).toBeGreaterThanOrEqual(6)
    expect(gAdhered.summary.edgeCount).toBeGreaterThanOrEqual(6)
    expect(gAdhered.edges.some((e) => e.kind === 'HOSTED_ON' && e.to === 'wall:wall_east_fp')).toBe(true)
    expect(gAdhered.edges.some((e) => e.kind === 'CLAD_WITH' && e.to === 'swatch:MS-02')).toBe(true)
    expect(gAdhered.edges.some((e) => e.kind === 'REQUIRES_PACK')).toBe(true)

    const gFullBed = compileMasonrySpatialGraph({}, {
      zones,
      zoneOverrides: { 'fp-surround': { tag: 'MS-04' } },
    })
    const diff = diffMasonrySpatialGraphs(gAdhered, gFullBed)
    expect(diff.deltaDeadLoadLbs).toBeGreaterThan(0)
    expect(diff.deltaStructuralLedgerEdges).toBe(1)
    expect(diff.addedEdges.some((e) => e.kind === 'REQUIRES_STRUCTURAL_LEDGER' && e.to === 'wall:wall_east_fp')).toBe(true)
    expect(diff.addedEdges.some((e) => e.kind === 'VIOLATES_CODE')).toBe(true)

    const cypher = exportMasonryGraphCypher(gFullBed)
    expect(cypher).toContain('MERGE (')
    expect(cypher).toContain(':MasonryZone')
    expect(cypher).toContain(':MasonrySwatch')
    expect(cypher).toContain(':HostWall')
    expect(cypher).toContain(':REQUIRES_STRUCTURAL_LEDGER')
    expect(cypher).toContain("\\'East\\'\\nWall")
    expect(cypher).not.toContain('\nWall')
  })
})

describe('Spatial Graph /audit-fix Regressions (SG-B1..SG-B3, SG-O1..SG-O2)', () => {
  test('SG-B1 & SG-B2: OpenCypher MERGE keys only on {id}, label-scopes MATCH, and diffMasonrySpatialGraphs captures pack-quantity changes on surviving edges', async () => {
    const {
      compileMasonrySpatialGraph,
      diffMasonrySpatialGraphs,
      exportMasonryGraphCypher,
    } = await import('../surfaces/masonry-map')

    const baseZones: readonly MasonryZoneInput[] = [
      { zoneId: 'fp', label: 'Fireplace', zoneRole: 'fireplace-surround', tag: 'MS-02', isExterior: false, wallIds: ['w1'], netAreaSqft: 40 },
    ]
    const largerZones: readonly MasonryZoneInput[] = [
      { zoneId: 'fp', label: 'Fireplace', zoneRole: 'fireplace-surround', tag: 'MS-02', isExterior: false, wallIds: ['w1'], netAreaSqft: 120 },
    ]
    const g1 = compileMasonrySpatialGraph({}, { zones: baseZones })
    const g2 = compileMasonrySpatialGraph({}, { zones: largerZones })
    const diff = diffMasonrySpatialGraphs(g1, g2)
    // Surviving mortar pack edge changed quantity -> must appear in both removedEdges and addedEdges
    expect(diff.addedEdges.some((e) => e.id.includes('mortar80LbBags'))).toBe(true)
    expect(diff.removedEdges.some((e) => e.id.includes('mortar80LbBags'))).toBe(true)

    const cypher = exportMasonryGraphCypher(g1)
    // MERGE keyed strictly on {id: '...'} without mutable label in match pattern
    expect(cypher).toMatch(/MERGE \([a-zA-Z0-9_]+:MasonryZone \{id: 'masonry-zone:fp'\}\) SET /)
    // MATCH is label-scoped on both endpoints
    expect(cypher).toMatch(/MATCH \(src_\d+:MasonryZone \{id: 'masonry-zone:fp'\}\), \(dst_\d+:HostWall \{id: 'wall:w1'\}\)/)
  })

  test('SG-B3 & SG-O1: word-bounded regexes prevent "Purchased Fireplace" -> chimney misclassification and keep foundation-ledger zone-agnostic', async () => {
    const { compileMasonrySpatialGraph } = await import('../surfaces/masonry-map')
    const map = compileContractorMasonryMap({
      fp1: { id: 'fp1', type: 'item', name: 'Purchased Fireplace' },
      fp2: { id: 'fp2', type: 'item', name: 'Pierced Fireplace Screen' },
      ps1: { id: 'ps1', type: 'item', name: 'Patio Stone Walk' },
    })
    expect(map.zones.find((z) => z.zoneId === 'mz-fp1')?.zoneRole).toBe('fireplace-surround')
    expect(map.zones.find((z) => z.zoneId === 'mz-fp2')?.zoneRole).toBe('fireplace-surround')
    expect(map.zones.find((z) => z.zoneId === 'mz-ps1')?.zoneRole).toBe('site-hardscape')

    const g = compileMasonrySpatialGraph({}, {
      zones: [
        { zoneId: 'int-brick', label: 'Indoor Brick', zoneRole: 'accent-wall', tag: 'MS-04', isExterior: false, netAreaSqft: 30, hasStructuralLedger: true },
        { zoneId: 'ext-brick', label: 'Ext Brick', zoneRole: 'foundation-skirt', tag: 'MS-04', isExterior: true, netAreaSqft: 80, hasStructuralLedger: true },
      ],
    })
    const ledger = g.nodes.find((n) => n.id === 'structural:foundation-ledger')!
    expect(ledger).toBeDefined()
    expect(ledger.props.synthetic).toBe(true)
    expect(ledger.props.isExterior).toBeUndefined()
  })
})
