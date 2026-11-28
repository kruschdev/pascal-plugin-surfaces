import { describe, expect, test } from 'bun:test'
import {
  calcDrywallJob,
  calcFlooringJob,
  calcInsulationJob,
  calcPaintJob,
  calcRoofingJob,
  calcSheathingJob,
  calcSidingJob,
  calcStoneSlabJob,
  calcStoneVeneerJob,
  calcTilingJob,
} from '../surfaces/calculators'

describe('All 10 Rough-In-Calibrated Surface Calculators', () => {
  test('1. Drywall: GA-214 Level 0 vs Level 4 vs Level 5 + 2-layer fire-rated Type X', () => {
    const l0 = calcDrywallJob({ netAreaSqft: 1000, finishLevel: 0 })
    const l4 = calcDrywallJob({ netAreaSqft: 1000, finishLevel: 4 })
    const l5 = calcDrywallJob({ netAreaSqft: 1000, finishLevel: 5 })
    const fire = calcDrywallJob({ netAreaSqft: 1000, boardKind: 'fire-rated-type-x-5/8' })

    expect(l0.lines.find((l) => l.ruleId === 'compound')).toBeUndefined()
    const comp4 = l4.lines.find((l) => l.ruleId === 'compound')?.quantity ?? 0
    const comp5 = l5.lines.find((l) => l.ruleId === 'compound')?.quantity ?? 0
    expect(comp5).toBeGreaterThan(comp4)
    expect(fire.layers).toBe(2)
    expect(fire.sheets).toBe(Math.ceil((1000 / 32) * 1.1 * 2))
    expect(fire.lines.find((l) => l.ruleId === 'screws')?.skuId).toBe('dw-screws-162-lb')
  })

  test('2. Paint: sheen coverage rates, quality tier pricing, primer & BrushWise supplies', () => {
    const flat = calcPaintJob({ netAreaSqft: 700, finish: 'flat', coats: 2, includePrimer: true, trimLf: 100 })
    const gloss = calcPaintJob({ netAreaSqft: 700, finish: 'high-gloss', coats: 2, qualityTier: 'premium-pro', includePrimer: true })

    expect(flat.coverageSqftPerGal).toBe(400)
    expect(gloss.coverageSqftPerGal).toBe(350)
    expect(gloss.paintGallons).toBeGreaterThan(flat.paintGallons)
    expect(flat.primerGallons).toBeGreaterThan(0)
    expect(flat.lines.some((l) => l.ruleId === 'rollers')).toBe(true)
    expect(flat.lines.some((l) => l.ruleId === 'caulk')).toBe(true)
    expect(gloss.totalMaterialUsd).toBeGreaterThan(flat.totalMaterialUsd)
  })

  test('3. Insulation: 16oc vs 24oc batts, attic blown-in + baffles, spray foam & acoustic Rockwool', () => {
    const wall16 = calcInsulationJob({ netAreaSqft: 800, insulationKind: 'fiberglass-batt-r19', studSpacing: '16oc', exteriorBoxCount: 10 })
    const wall24 = calcInsulationJob({ netAreaSqft: 800, insulationKind: 'fiberglass-batt-r19', studSpacing: '24oc' })
    const attic = calcInsulationJob({ netAreaSqft: 1600, insulationKind: 'blown-cellulose-r49', eaveBayCount: 24 })
    const foam = calcInsulationJob({ netAreaSqft: 300, insulationKind: 'spray-foam-closed-cell', thicknessIn: 2 })
    const acoustic = calcInsulationJob({ netAreaSqft: 300, insulationKind: 'rockwool-acoustic', perimeterLf: 60 })

    expect(wall16.lines.find((l) => l.ruleId === 'batts')?.skuId).toBe('ins-batt-r19-15')
    expect(wall24.lines.find((l) => l.ruleId === 'batts')?.skuId).toBe('ins-batt-r19-23')
    expect(wall16.lines.find((l) => l.ruleId === 'box-gaskets')?.quantity).toBe(10)
    expect(attic.rValue).toBe(49)
    expect(attic.lines.find((l) => l.ruleId === 'baffles')?.quantity).toBe(24)
    expect(foam.lines.find((l) => l.ruleId === 'foam-kits')?.quantity).toBe(2) // 300*2*1.05/600 = 1.05 -> 2 kits
    expect(acoustic.lines.find((l) => l.ruleId === 'acoustic-batts')?.quantity).toBeGreaterThan(0)
  })

  test('4. Sheathing & WRB: OSB + Tyvek vs ZIP integrated WRB vs Roof deck + H-clips vs Subfloor + adhesive', () => {
    const osb = calcSheathingJob({ netAreaSqft: 960, sheathingKind: 'osb-7/16', application: 'wall', perimeterLf: 120, openingCount: 8 })
    const zip = calcSheathingJob({ netAreaSqft: 960, sheathingKind: 'zip-system-7/16', application: 'wall', perimeterLf: 120, openingCount: 8 })
    const roof = calcSheathingJob({ netAreaSqft: 1200, sheathingKind: 'osb-5/8', application: 'roof' })
    const sub = calcSheathingJob({ netAreaSqft: 1000, sheathingKind: 'osb-23/32-tg', application: 'subfloor' })

    expect(osb.lines.some((l) => l.ruleId === 'wrb')).toBe(true)
    expect(zip.lines.some((l) => l.ruleId === 'wrb')).toBe(false)
    expect(roof.lines.find((l) => l.ruleId === 'h-clips')?.quantity).toBe(roof.sheets)
    expect(sub.lines.find((l) => l.ruleId === 'adhesive')?.quantity).toBe(Math.ceil(sub.sheets / 4))
  })

  test('5. Siding: HardiePlank boards vs Vinyl squares & J-channel vs Brick veneer', () => {
    const hardie = calcSidingJob({ netAreaSqft: 1000, sidingKind: 'fiber-cement-lap', perimeterLf: 140, openingCount: 10 })
    const vinyl = calcSidingJob({ netAreaSqft: 1000, sidingKind: 'vinyl-lap', perimeterLf: 140, openingCount: 10 })
    const brick = calcSidingJob({ netAreaSqft: 500, sidingKind: 'brick-veneer', perimeterLf: 60 })

    expect(hardie.lines.find((l) => l.ruleId === 'siding')?.quantity).toBe(Math.ceil((1000 * 1.1) / 4.25))
    expect(vinyl.lines.find((l) => l.ruleId === 'siding')?.quantity).toBe(11)
    expect(vinyl.lines.some((l) => l.ruleId === 'j-channel')).toBe(true)
    expect(brick.domain).toBe('stone-veneer')
  })

  test('6. Stone Veneer: Grade D 2-layer WRB, 2.5 lb metal lath, mortar, weep screed & sealer', () => {
    const msv = calcStoneVeneerJob({ netAreaSqft: 300, veneerKind: 'manufactured-stone-veneer', perimeterLf: 40, cornerCount: 2 })
    const nat = calcStoneVeneerJob({ netAreaSqft: 300, veneerKind: 'natural-thin-stone-veneer', perimeterLf: 40 })

    expect(msv.lines.some((l) => l.ruleId === 'grade-d-wrb')).toBe(true)
    expect(msv.lines.some((l) => l.ruleId === 'metal-lath')).toBe(true)
    expect(msv.lines.some((l) => l.ruleId === 'weep-screed')).toBe(true)
    expect(nat.lines.some((l) => l.ruleId === 'sealer')).toBe(true)
  })

  test('7. Granite & Marble Stone Slabs: slab yield, 20% marble book-match waste, overhang corbels & 2cm substrate', () => {
    const granite = calcStoneSlabJob({ netAreaSqft: 60, slabKind: 'granite-polished', edgeProfile: 'ogee', cutoutCount: 2, overhangIn: 12, overhangEdgeLf: 8 })
    const marble = calcStoneSlabJob({ netAreaSqft: 60, slabKind: 'marble-calacatta-honed', thicknessCm: 2, overhangIn: 8, overhangEdgeLf: 6 })
    const quartz = calcStoneSlabJob({ netAreaSqft: 60, slabKind: 'quartz-engineered' })

    expect(granite.grossSlabSqft).toBe(69) // 60 * 1.15
    expect(granite.rawSlabsNeeded).toBe(2) // ceil(69 / 55)
    expect(granite.lines.find((l) => l.ruleId === 'corbels')?.quantity).toBe(4) // 8 lf / 2 ft OC
    expect(marble.grossSlabSqft).toBe(72) // 60 * 1.20 book-match waste
    expect(marble.lines.some((l) => l.ruleId === 'plywood-sub')).toBe(true) // 2cm slab
    expect(marble.lines.some((l) => l.ruleId === 'corbels')).toBe(true) // >6" marble overhang
    expect(quartz.lines.some((l) => l.ruleId === 'sealer')).toBe(false) // engineered quartz does not require sealer
  })

  test('8. Flooring: FloorWise pattern waste multipliers, nail cleats, glue, carpet pad & transitions', () => {
    const straight = calcFlooringJob({ netAreaSqft: 400, flooringKind: 'solid-hardwood', pattern: 'straight' })
    const herring = calcFlooringJob({ netAreaSqft: 400, flooringKind: 'solid-hardwood', pattern: 'herringbone' })
    const carpet = calcFlooringJob({ netAreaSqft: 200, flooringKind: 'carpet' })

    expect(straight.effectiveWastePct).toBe(10)
    expect(herring.effectiveWastePct).toBe(20)
    expect(herring.lines.find((l) => l.ruleId === 'flooring')!.quantity).toBeGreaterThan(
      straight.lines.find((l) => l.ruleId === 'flooring')!.quantity,
    )
    expect(straight.lines.some((l) => l.ruleId === 'cleats')).toBe(true)
    expect(carpet.lines.some((l) => l.ruleId === 'pad')).toBe(true)
  })

  test('9. Tiling: TileSet size-calibrated thinset, grout, cement board, wet waterproofing & marble sealer', () => {
    const shower = calcTilingJob({ netAreaSqft: 90, tileMaterial: 'marble-tile', tileSize: 'mosaic-1x1', areaKind: 'shower-surround' })
    const floor = calcTilingJob({ netAreaSqft: 120, tileMaterial: 'porcelain', tileSize: '12x24', areaKind: 'floor', substrateWood: true })

    expect(shower.lines.some((l) => l.ruleId === 'waterproofing')).toBe(true)
    expect(shower.lines.find((l) => l.ruleId === 'grout')?.skuId).toBe('tl-grout-unsanded')
    expect(shower.lines.some((l) => l.ruleId === 'stone-sealer')).toBe(true)
    expect(floor.lines.some((l) => l.ruleId === 'cement-board')).toBe(true)
    expect(floor.lines.some((l) => l.ruleId === 'waterproofing')).toBe(false)
  })

  test('10. Roofing: RidgeLine squares, Zone 5+ ice shield, high-wind nails & standing seam metal', () => {
    const zone3 = calcRoofingJob({ pitchedAreaSqft: 2000, climateZone: '3A', eaveLf: 120, rakeLf: 60, ridgeHipLf: 60, pipeBoots: 3 })
    const zone6 = calcRoofingJob({ pitchedAreaSqft: 2000, climateZone: '6A', nailPattern: 'high-wind-6', eaveLf: 120, rakeLf: 60, ridgeHipLf: 60, pipeBoots: 3 })
    const metal = calcRoofingJob({ pitchedAreaSqft: 2000, roofingKind: 'standing-seam-metal', eaveLf: 120, rakeLf: 60, ridgeHipLf: 60 })

    expect(zone3.squares).toBe(22.4) // 20 * 1.12
    expect(zone3.lines.some((l) => l.ruleId === 'ice-shield-eave')).toBe(false)
    expect(zone6.lines.some((l) => l.ruleId === 'ice-shield-eave')).toBe(true)
    expect(zone6.lines.find((l) => l.ruleId === 'nails')!.quantity).toBeGreaterThanOrEqual(
      zone3.lines.find((l) => l.ruleId === 'nails')!.quantity,
    )
    expect(metal.lines.find((l) => l.ruleId === 'panels')?.skuId).toBe('rf-metal-standing')
  })
})
