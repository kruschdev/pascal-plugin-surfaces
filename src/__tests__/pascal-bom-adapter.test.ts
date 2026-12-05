import { describe, expect, test } from 'bun:test'
import { toSurfacesPascalBom, type SurfacesBomResult } from '../surfaces/pricing'

describe('pascal-plugin-surfaces BOM adapter regressions', () => {
  test('classifies sg-* site-grade lines as outdoor/site-grade instead of decking and sanitizes laborRateUsd', () => {
    const bom: SurfacesBomResult = {
      lines: [
        {
          domain: 'decking',
          domainLabel: 'Site Grading & Hardscape',
          category: 'Site Grading & Hardscape',
          skuId: 'sg-gravel',
          item: 'Crushed Gravel Drive & Walk',
          unit: 'sqft',
          quantity: 100,
          unitMaterialUsd: 2.5,
          materialUsd: 250,
          laborHours: 2,
          laborUsd: 130,
          totalUsd: 380,
        },
      ],
      byDomain: [],
      subtotalMaterialUsd: 250,
      markupUsd: 0,
      taxUsd: 0,
      subtotalLaborUsd: 130,
      totalLaborHours: 2,
      grandTotalUsd: 380,
    }

    const fragDefault = toSurfacesPascalBom(bom)
    expect(fragDefault.lines[0]?.classification.trade).toBe('outdoor')
    expect(fragDefault.lines[0]?.classification.category).toBe('site-grade')
    expect(fragDefault.lines[0]?.cost.laborRateUsd).toBe(65)

    const fragNeg = toSurfacesPascalBom(
      { ...bom, lines: [{ ...bom.lines[0]!, laborUsd: 0, totalUsd: 250 }] },
      { laborRateUsd: -50 },
    )
    expect(fragNeg.lines[0]?.cost.laborRateUsd).toBe(0)
  })
})
