import { describe, expect, test } from 'bun:test'
import {
  compileContractorPaintMap,
  computeHexLrv,
  computePaintPackBreakdown,
  normalizeHexColor,
} from '../surfaces/paint-map'
import type { SceneNodeLike } from '../surfaces/tables'

function buildMultiRoomScene(): Record<string, SceneNodeLike> {
  // Layout in meters:
  // Total footprint: x in [0, 12], z in [0, 6]
  // - Vaulted Great Room: x in [0, 6], z in [0, 6] (6m x 6m = 36 sqm ~ 387.5 sqft)
  // - Bath 1: x in [6, 9], z in [0, 6] (3m x 6m = 18 sqm ~ 193.75 sqft)
  // - Garage: x in [9, 12], z in [0, 6] (3m x 6m = 18 sqm ~ 193.75 sqft)
  return {
    bldg_1: { id: 'bldg_1', type: 'building', name: 'Main Residence' },
    lvl_1: { id: 'lvl_1', type: 'level', parentId: 'bldg_1', name: 'Level 1', level: 0 },

    // Exterior perimeter walls (CCW loop around [0..12] x [0..6])
    w_south_gr: {
      id: 'w_south_gr',
      type: 'wall',
      parentId: 'lvl_1',
      start: [0, 0],
      end: [6, 0],
      height: 3.0,
      thickness: 0.15,
    },
    w_south_bath: {
      id: 'w_south_bath',
      type: 'wall',
      parentId: 'lvl_1',
      start: [6, 0],
      end: [9, 0],
      height: 3.0,
      thickness: 0.15,
    },
    w_south_gar: {
      id: 'w_south_gar',
      type: 'wall',
      parentId: 'lvl_1',
      start: [9, 0],
      end: [12, 0],
      height: 3.0,
      thickness: 0.15,
    },
    w_east_gar: {
      id: 'w_east_gar',
      type: 'wall',
      parentId: 'lvl_1',
      start: [12, 0],
      end: [12, 6],
      height: 3.0,
      thickness: 0.15,
    },
    w_north_gar: {
      id: 'w_north_gar',
      type: 'wall',
      parentId: 'lvl_1',
      start: [12, 6],
      end: [9, 6],
      height: 3.0,
      thickness: 0.15,
    },
    w_north_bath: {
      id: 'w_north_bath',
      type: 'wall',
      parentId: 'lvl_1',
      start: [9, 6],
      end: [6, 6],
      height: 3.0,
      thickness: 0.15,
    },
    w_north_gr: {
      id: 'w_north_gr',
      type: 'wall',
      parentId: 'lvl_1',
      start: [6, 6],
      end: [0, 6],
      height: 3.0,
      thickness: 0.15,
    },
    w_west_gr: {
      id: 'w_west_gr',
      type: 'wall',
      parentId: 'lvl_1',
      start: [0, 6],
      end: [0, 0],
      height: 3.0,
      thickness: 0.15,
    },

    // Interior partitions
    w_part_gr_bath: {
      id: 'w_part_gr_bath',
      type: 'wall',
      parentId: 'lvl_1',
      start: [6, 0],
      end: [6, 6],
      height: 3.0,
      thickness: 0.12,
    },
    w_part_bath_gar: {
      id: 'w_part_bath_gar',
      type: 'wall',
      parentId: 'lvl_1',
      start: [9, 0],
      end: [9, 6],
      height: 3.0,
      thickness: 0.15,
    },

    // Openings (doors & windows)
    win_gr_south: {
      id: 'win_gr_south',
      type: 'window',
      parentId: 'w_south_gr',
      wallId: 'w_south_gr',
      width: 1.8,
      height: 1.5,
      position: [3, 1.2, 0],
    },
    door_gr_bath: {
      id: 'door_gr_bath',
      type: 'door',
      parentId: 'w_part_gr_bath',
      wallId: 'w_part_gr_bath',
      width: 0.9,
      height: 2.1,
      position: [6, 0, 3],
    },
    win_bath_north: {
      id: 'win_bath_north',
      type: 'window',
      parentId: 'w_north_bath',
      wallId: 'w_north_bath',
      width: 0.9,
      height: 0.9,
      position: [7.5, 1.5, 6],
    },

    // Rooms / Zones
    rm_great: {
      id: 'rm_great',
      type: 'zone',
      parentId: 'lvl_1',
      name: 'Vaulted Great Room',
      roomKind: 'living',
      polygon: [
        [0, 0],
        [6, 0],
        [6, 6],
        [0, 6],
      ],
    },
    rm_bath: {
      id: 'rm_bath',
      type: 'zone',
      parentId: 'lvl_1',
      name: 'Bath 1',
      roomKind: 'bathroom',
      polygon: [
        [6, 0],
        [9, 0],
        [9, 6],
        [6, 6],
      ],
    },
    rm_garage: {
      id: 'rm_garage',
      type: 'zone',
      parentId: 'lvl_1',
      name: 'Garage',
      roomKind: 'garage',
      polygon: [
        [9, 0],
        [12, 0],
        [12, 6],
        [9, 6],
      ],
    },
  }
}

describe('normalizeHexColor & computeHexLrv', () => {
  test('normalizes 6-char, 3-char, whitespace-padded, invalid, and non-string inputs', () => {
    expect(normalizeHexColor('#3b5998')).toBe('#3B5998')
    expect(normalizeHexColor('  f2efe9 ')).toBe('#F2EFE9')
    expect(normalizeHexColor('#abc')).toBe('#AABBCC')
    expect(normalizeHexColor('0f8')).toBe('#00FF88')
    expect(normalizeHexColor('#GGGGGG', '#123456')).toBe('#123456')
    expect(normalizeHexColor('#12345', '#123456')).toBe('#123456')
    expect(normalizeHexColor('', '#ABCDEF')).toBe('#ABCDEF')
    expect(normalizeHexColor(null)).toBe('#F2EFE9')
    expect(normalizeHexColor(undefined)).toBe('#F2EFE9')
    expect(normalizeHexColor(42, '#000000')).toBe('#000000')
    expect(normalizeHexColor({ hex: '#fff' }, '#112233')).toBe('#112233')
  })

  test('computes IEC 61966-2-1 relative luminance LRV in 0..100 monotonically across grays', () => {
    expect(computeHexLrv('#000000')).toBe(0)
    expect(computeHexLrv('#FFFFFF')).toBe(100)
    expect(computeHexLrv('#fff')).toBe(100)
    expect(computeHexLrv('#000')).toBe(0)

    const grays = ['#111111', '#333333', '#666666', '#808080', '#B0B0B0', '#E0E0E0']
    const lrvs = grays.map((g) => computeHexLrv(g))
    for (let i = 1; i < lrvs.length; i++) {
      expect(lrvs[i]!).toBeGreaterThan(lrvs[i - 1]!)
      expect(lrvs[i]!).toBeGreaterThan(0)
      expect(lrvs[i]!).toBeLessThan(100)
    }

    // Mid-gray #808080 in sRGB linearizes to ~21.59 LRV
    expect(computeHexLrv('#808080')).toBeCloseTo(21.59, 1)
  })
})

describe('computePaintPackBreakdown', () => {
  test('returns zeroed pack breakdown for <= 0, negative, and NaN gallons', () => {
    for (const bad of [0, -0, -5, Number.NaN, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY]) {
      const pack = computePaintPackBreakdown(bad)
      expect(pack.gallonsExact).toBe(0)
      expect(pack.totalWholeGallons).toBe(0)
      expect(pack.fiveGalPails).toBe(0)
      expect(pack.oneGalCans).toBe(0)
      expect(pack.purchasedGallons).toBe(0)
      expect(pack.overageGallons).toBe(0)
      expect(pack.materialUsd).toBe(0)
    }
  })

  test('packs 1.0 gal as 0 five-gal pails and 1 one-gal can', () => {
    const pack = computePaintPackBreakdown(1.0, { unitOneGalUsd: 54, fiveGalBulkDiscount: 0.12 })
    expect(pack.gallonsExact).toBe(1)
    expect(pack.totalWholeGallons).toBe(1)
    expect(pack.fiveGalPails).toBe(0)
    expect(pack.oneGalCans).toBe(1)
    expect(pack.purchasedGallons).toBe(1)
    expect(pack.overageGallons).toBe(0)
    expect(pack.materialUsd).toBe(54)
  })

  test('upgrades 4.2 gal (5 whole gal) to 1 five-gal pail ($237.60 vs $270.00)', () => {
    const pack = computePaintPackBreakdown(4.2, { unitOneGalUsd: 54, fiveGalBulkDiscount: 0.12 })
    expect(pack.unitOneGalUsd).toBe(54)
    expect(pack.unitFiveGalPailUsd).toBe(237.6)
    expect(pack.totalWholeGallons).toBe(5)
    expect(pack.fiveGalPails).toBe(1)
    expect(pack.oneGalCans).toBe(0)
    expect(pack.purchasedGallons).toBe(5)
    expect(pack.overageGallons).toBe(0.8)
    expect(pack.materialUsd).toBe(237.6)
  })

  test('keeps 3.1 gal (4 whole gal) as 4 one-gal cans ($216.00 < $237.60 pail)', () => {
    const pack = computePaintPackBreakdown(3.1, { unitOneGalUsd: 54, fiveGalBulkDiscount: 0.12 })
    expect(pack.totalWholeGallons).toBe(4)
    expect(pack.fiveGalPails).toBe(0)
    expect(pack.oneGalCans).toBe(4)
    expect(pack.purchasedGallons).toBe(4)
    expect(pack.overageGallons).toBe(0.9)
    expect(pack.materialUsd).toBe(216)
  })

  test('packs 6.1 gal into 1 five-gal pail + 2 one-gal cans (7 purchased gallons)', () => {
    const pack = computePaintPackBreakdown(6.1, { unitOneGalUsd: 54, fiveGalBulkDiscount: 0.12 })
    expect(pack.totalWholeGallons).toBe(7)
    expect(pack.fiveGalPails).toBe(1)
    expect(pack.oneGalCans).toBe(2)
    expect(pack.purchasedGallons).toBe(7)
    expect(pack.overageGallons).toBe(0.9)
    expect(pack.materialUsd).toBe(345.6) // 237.60 + 2 * 54
  })
})

describe('compileContractorPaintMap', () => {
  test('compiles multi-room scene with garage exclusion, wet-area bath, vaulted great room, and accent wall', () => {
    const scene = buildMultiRoomScene()
    const map = compileContractorPaintMap(scene)

    // 1. Garage is excluded from interior conditioned room assignments
    const roomIds = map.rooms.map((r) => r.roomId)
    expect(roomIds).toContain('rm_great')
    expect(roomIds).toContain('rm_bath')
    expect(roomIds).not.toContain('rm_garage')
    expect(map.rooms.some((r) => r.roomKind === 'garage')).toBe(false)

    // 2. Bath 1 receives wet-area PT-03 (satin sheen) and stain-blocking primer PRM-*
    const bath = map.rooms.find((r) => r.roomId === 'rm_bath')!
    expect(bath).toBeDefined()
    expect(bath.isWetArea).toBe(true)
    expect(bath.wallFieldTag).toBe('PT-03')

    const pt03Line = map.schedule.find((l) => l.tag === 'PT-03')!
    expect(pt03Line).toBeDefined()
    expect(pt03Line.sheen).toBe('satin')
    expect(pt03Line.rooms).toContain('Bath 1')

    const stainPrimer = map.primerSchedule.find(
      (p) => p.paintType === 'primer-stain-blocking' && p.tag.startsWith('PRM-'),
    )!
    expect(stainPrimer).toBeDefined()
    expect(stainPrimer.rooms).toContain('Bath 1')

    // 3. Vaulted Great Room gets GA-214 Level 5, sloped ceiling multiplier > 1.0x, and auto focal accent PT-02
    const great = map.rooms.find((r) => r.roomId === 'rm_great')!
    expect(great).toBeDefined()
    expect(great.isVaulted).toBe(true)
    expect(great.ga214Level).toBe(5)
    expect(great.accentWallTag).toBe('PT-02')
    expect(great.accentWallIds.length).toBe(1)
    expect(great.netAccentWallSqft).toBeGreaterThan(40)

    // Compare vaulted ceiling sqft against flat override (`isVaulted: false`)
    const flatMap = compileContractorPaintMap(scene, {
      roomOverrides: {
        rm_great: { isVaulted: false },
      },
    })
    const greatFlat = flatMap.rooms.find((r) => r.roomId === 'rm_great')!
    expect(greatFlat.isVaulted).toBe(false)
    expect(greatFlat.ga214Level).toBe(4)
    expect(great.netCeilingSqft).toBeGreaterThan(greatFlat.netCeilingSqft)
    expect(great.netCeilingSqft / greatFlat.netCeilingSqft).toBeCloseTo(1.35, 2)

    // Also verify vaultedRoomIds triggers vaulting even when room name has no "Vaulted"/"Great Room" keywords
    const plainLivingScene: Record<string, SceneNodeLike> = {
      ...scene,
      rm_great: {
        ...(scene.rm_great as SceneNodeLike),
        name: 'Bedroom 2',
        roomKind: 'bedroom',
      },
    }
    const vaultedByIdMap = compileContractorPaintMap(plainLivingScene, {
      vaultedRoomIds: ['rm_great'],
      defaultVaultCeilingMultiplier: 1.414,
    })
    const vaultedBedroom = vaultedByIdMap.rooms.find((r) => r.roomId === 'rm_great')!
    expect(vaultedBedroom.isVaulted).toBe(true)
    expect(vaultedBedroom.ga214Level).toBe(5)
    expect(vaultedBedroom.accentWallTag).toBe('PT-02')
    expect(vaultedBedroom.netCeilingSqft / greatFlat.netCeilingSqft).toBeCloseTo(1.414, 2)

    // Totals & sundries sanity checks
    expect(map.sundries.length).toBeGreaterThan(0)
    expect(map.totals.totalPurchasedPaintGallons).toBeGreaterThanOrEqual(map.totals.totalPaintGallonsExact)
    expect(map.totals.totalPurchasedPrimerGallons).toBeGreaterThanOrEqual(map.totals.totalPrimerGallonsExact)
    expect(map.totals.totalUsd).toBeGreaterThan(0)
  })

  test('synthesizes custom PT-RM-* swatch from surfaces:wall-finish node with paintColorHex', () => {
    const scene: Record<string, SceneNodeLike> = {
      ...buildMultiRoomScene(),
      wf_custom_bath: {
        id: 'wf_custom_bath',
        type: 'surfaces:wall-finish',
        parentId: 'lvl_1',
        roomId: 'rm_bath',
        paintColorHex: '  3b5998 ',
        paintFinish: 'semi-gloss',
        finishLevel: 5,
      },
    }

    const map = compileContractorPaintMap(scene)
    const bath = map.rooms.find((r) => r.roomId === 'rm_bath')!
    expect(bath.wallFieldTag).toMatch(/^PT-RM-/)
    expect(bath.ga214Level).toBe(5)

    const customSwatch = map.swatches.find((s) => s.tag === bath.wallFieldTag)!
    expect(customSwatch).toBeDefined()
    expect(customSwatch.hex).toBe('#3B5998')
    expect(customSwatch.sheen).toBe('semi-gloss')
    expect(customSwatch.lrv).toBeCloseTo(computeHexLrv('#3B5998'), 2)

    const customScheduleLine = map.schedule.find((l) => l.tag === bath.wallFieldTag)!
    expect(customScheduleLine).toBeDefined()
    expect(customScheduleLine.hex).toBe('#3B5998')
    expect(customScheduleLine.netAreaSqft).toBeGreaterThan(0)
  })

  test('includeExterior: false strips PT-06 and PT-07 from schedule and zeroes netExteriorBodySqft', () => {
    const scene = buildMultiRoomScene()

    const withExt = compileContractorPaintMap(scene, { includeExterior: true })
    expect(withExt.totals.netExteriorBodySqft).toBeGreaterThan(0)
    expect(withExt.schedule.some((l) => l.tag === 'PT-06')).toBe(true)
    expect(withExt.schedule.some((l) => l.tag === 'PT-07')).toBe(true)
    expect(withExt.wallFaces.some((f) => f.isExterior)).toBe(true)

    const noExt = compileContractorPaintMap(scene, { includeExterior: false })
    expect(noExt.totals.netExteriorBodySqft).toBe(0)
    expect(noExt.schedule.some((l) => l.tag === 'PT-06')).toBe(false)
    expect(noExt.schedule.some((l) => l.tag === 'PT-07')).toBe(false)
    expect(noExt.wallFaces.some((f) => f.isExterior)).toBe(false)
  })

  test('handles empty {} and malformed inputs deterministically without throwing', () => {
    const emptyMap = compileContractorPaintMap({})
    expect(emptyMap.rooms).toEqual([])
    expect(emptyMap.wallFaces).toEqual([])
    expect(emptyMap.schedule).toEqual([])
    expect(emptyMap.primerSchedule).toEqual([])
    expect(emptyMap.sundries).toEqual([])
    expect(emptyMap.totals.totalUsd).toBe(0)
    expect(emptyMap.totals.netInteriorWallSqft).toBe(0)
    expect(emptyMap.totals.netExteriorBodySqft).toBe(0)

    const malformedNodes = {
      nullNode: null,
      primNode: 'not-an-object',
      badWall: { id: 'badWall', type: 'wall', start: 'invalid', end: null, height: Number.NaN },
      badFinish: {
        id: 'badFinish',
        type: 'surfaces:wall-finish',
        roomId: '   ',
        paintColorHex: 12345,
        paintFinish: 'not-a-sheen',
        finishLevel: 99,
      },
    } as unknown as Record<string, SceneNodeLike>

    const malformedMap = compileContractorPaintMap(malformedNodes, {
      swatches: [
        null as unknown as Partial<never>,
        { tag: '   ' },
        { tag: 'pt-99', hex: 'bad-hex', coats: 99, lrv: -50, sheen: 'bogus' as never },
      ],
      laborRateUsd: -100,
      fiveGalBulkDiscount: Number.NaN,
      defaultVaultCeilingMultiplier: -2,
      qualityTier: 'unknown-tier' as never,
    })

    expect(malformedMap.swatches.some((s) => s.tag === 'PT-99')).toBe(true)
    const pt99 = malformedMap.swatches.find((s) => s.tag === 'PT-99')!
    expect(pt99.coats).toBe(4)
    expect(pt99.lrv).toBe(0)
    expect(Number.isFinite(malformedMap.totals.totalUsd)).toBe(true)

    // Also guard null/undefined root scene object
    const nullSceneMap = compileContractorPaintMap(null as unknown as Record<string, SceneNodeLike>)
    expect(nullSceneMap.totals.totalUsd).toBe(0)
  })

  test('audit-fix regressions: lowercase roomOverrides tags, shared 6-char room ID prefixes, and vaulted Level 5 preservation', () => {
    const base = buildMultiRoomScene()
    const scene: Record<string, SceneNodeLike> = {
      ...base,
      room_101: {
        id: 'room_101',
        type: 'zone',
        parentId: 'lvl_1',
        name: 'Vaulted Studio A',
        roomKind: 'living',
        polygon: [
          [0, 0],
          [3, 0],
          [3, 6],
          [0, 6],
        ],
      },
      room_102: {
        id: 'room_102',
        type: 'zone',
        parentId: 'lvl_1',
        name: 'Bedroom B',
        roomKind: 'bedroom',
        polygon: [
          [3, 0],
          [6, 0],
          [6, 6],
          [3, 6],
        ],
      },
      wf_101: {
        id: 'wf_101',
        type: 'surfaces:wall-finish',
        parentId: 'lvl_1',
        roomId: 'room_101',
        paintColorHex: '#AA1122',
      },
      wf_102: {
        id: 'wf_102',
        type: 'surfaces:wall-finish',
        parentId: 'lvl_1',
        roomId: 'room_102',
        paintColorHex: '#22AA44',
      },
    }
    delete scene.rm_great

    const map = compileContractorPaintMap(scene, {
      swatches: [{ tag: 'pt-custom', hex: '#112233', colorCode: 'SW 9999', colorName: 'Midnight Navy' }],
      roomOverrides: {
        rm_bath: { wallFieldTag: '  pt-custom ' },
      },
    })

    const bath = map.rooms.find((r) => r.roomId === 'rm_bath')!
    expect(bath.wallFieldTag).toBe('PT-CUSTOM')

    const r101 = map.rooms.find((r) => r.roomId === 'room_101')!
    const r102 = map.rooms.find((r) => r.roomId === 'room_102')!
    expect(r101.wallFieldTag).not.toBe(r102.wallFieldTag)
    expect(r101.ga214Level).toBe(5) // Vaulted room keeps Level 5 when finishLevel omitted on node
    expect(r102.ga214Level).toBe(4)
  })

  test('Phase 3 /audit-fix regressions: satin vs semi-gloss custom tags, ga214Level prep labor, cross-room accentWallIds, malformed primerSkuId, and freestanding/garage exterior isolation', () => {
    const base = buildMultiRoomScene()
    const scene: Record<string, SceneNodeLike> = {
      ...base,
      rm_bed2: {
        id: 'rm_bed2',
        type: 'zone',
        parentId: 'lvl_1',
        name: 'Guest Suite',
        roomKind: 'bedroom',
        polygon: [
          [0, 6],
          [6, 6],
          [6, 10],
          [0, 10],
        ],
      },
      wf_satin: {
        id: 'wf_satin',
        type: 'surfaces:wall-finish',
        parentId: 'lvl_1',
        roomId: 'rm_great',
        paintColorHex: '#3B5998',
        paintFinish: 'satin',
      },
      wf_semigloss: {
        id: 'wf_semigloss',
        type: 'surfaces:wall-finish',
        parentId: 'lvl_1',
        roomId: 'rm_bed2',
        paintColorHex: '#3B5998',
        paintFinish: 'semi-gloss',
      },
      // Freestanding exterior wing wall outside all room polygons
      w_wing: {
        id: 'w_wing',
        type: 'wall',
        parentId: 'lvl_1',
        start: [14, 0],
        end: [18, 0],
        height: 2.74,
        thickness: 0.15,
      },
    }

    // 1. Satin vs Semi-Gloss with identical hex never collide, and roomOverrides.ga214Level=5 drives custom swatch L5 labor prep
    const mapNoExt = compileContractorPaintMap(scene, {
      includeExterior: false,
      swatches: [
        { tag: 'PT-01', primerSkuId: 123 as unknown as string },
        { tag: 'PT-03', primerSkuId: '   ' },
      ],
      roomOverrides: {
        rm_bed2: {
          ga214Level: 5,
          accentWallTag: 'PT-02',
          accentWallIds: ['w_wing', 999 as unknown as string], // foreign/invalid IDs must not match rm_bed2
        },
        rm_great: {
          accentWallIds: 123 as unknown as string[],
        },
      },
    })

    const great = mapNoExt.rooms.find((r) => r.roomId === 'rm_great')!
    const bed2 = mapNoExt.rooms.find((r) => r.roomId === 'rm_bed2')!
    expect(great.wallFieldTag).not.toBe(bed2.wallFieldTag)
    expect(great.wallFieldTag).toContain('SATI')
    expect(bed2.wallFieldTag).toContain('SEMI')
    expect(bed2.wallFieldTag).toContain('L5')
    const bed2Line = mapNoExt.schedule.find((l) => l.tag === bed2.wallFieldTag)!
    expect(bed2Line.sheen).toBe('semi-gloss')
    expect(bed2Line.ga214Level).toBe(5)

    // Foreign wall ID w_wing is rejected on rm_bed2 (which has no host walls in base scene -> accentTag cleared cleanly)
    expect(bed2.accentWallIds).not.toContain('w_wing')
    expect(bed2.accentWallTag).toBeNull()

    // Freestanding exterior wing wall never leaks into Unassigned Interior when includeExterior: false
    expect(mapNoExt.wallFaces.some((wf) => wf.roomName === 'Unassigned Interior')).toBe(false)
    expect(mapNoExt.schedule.some((l) => l.rooms.includes('Unassigned Interior'))).toBe(false)

    // 2. Garage-only scene with exterior walls: zero interior rooms, yet exterior paint + sundries still compute cleanly
    const garageOnlyScene: Record<string, SceneNodeLike> = {
      lvl_g: { id: 'lvl_g', type: 'level', name: 'Detached Garage', level: 0, height: 2.74 },
      wg1: { id: 'wg1', type: 'wall', parentId: 'lvl_g', start: [0, 0], end: [6, 0], height: 2.74, thickness: 0.15 },
      wg2: { id: 'wg2', type: 'wall', parentId: 'lvl_g', start: [6, 0], end: [6, 6], height: 2.74, thickness: 0.15 },
      wg3: { id: 'wg3', type: 'wall', parentId: 'lvl_g', start: [6, 6], end: [0, 6], height: 2.74, thickness: 0.15 },
      wg4: { id: 'wg4', type: 'wall', parentId: 'lvl_g', start: [0, 6], end: [0, 0], height: 2.74, thickness: 0.15 },
      rm_gar: {
        id: 'rm_gar',
        type: 'zone',
        parentId: 'lvl_g',
        name: 'Garage',
        roomKind: 'garage',
        polygon: [
          [0, 0],
          [6, 0],
          [6, 6],
          [0, 6],
        ],
      },
    }
    const garageMap = compileContractorPaintMap(garageOnlyScene, { includeExterior: true })
    expect(garageMap.rooms.length).toBe(0)
    expect(garageMap.wallFaces.some((wf) => wf.roomName === 'Unassigned Interior')).toBe(false)
    expect(garageMap.totals.netExteriorBodySqft).toBeGreaterThan(0)
    expect(garageMap.sundries.length).toBeGreaterThan(0)
  })
})
