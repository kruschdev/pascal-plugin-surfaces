import { describe, expect, test } from 'bun:test'
import { BUILTIN_MATERIAL_CATALOG, getMaterialSku, listMaterialSkus } from '../surfaces/catalog'
import {
  BUILTIN_SURFACE_RECIPES,
  type SurfaceJobRecipe,
  evaluateSurfaceJob,
  listSurfaceRecipes,
} from '../surfaces/recipes'
import type { SurfaceDomain } from '../surfaces/tables'

describe('Material SKU Catalog & Declarative Job Recipe Engine', () => {
  test('catalog covers all 10 surface domains with valid positive pricing and coverage', () => {
    const allDomains: SurfaceDomain[] = [
      'drywall',
      'paint',
      'insulation',
      'sheathing',
      'siding',
      'stone-veneer',
      'stone-slab',
      'flooring',
      'tiling',
      'roofing',
    ]
    const all = listMaterialSkus()
    expect(all.length).toBeGreaterThanOrEqual(115)

    for (const domain of allDomains) {
      const skus = listMaterialSkus(domain)
      expect(skus.length).toBeGreaterThanOrEqual(5)
      for (const s of skus) {
        expect(s.coveragePerUnit).toBeGreaterThan(0)
        expect(s.unitMaterialUsd).toBeGreaterThan(0)
        expect(s.laborHrsPerUnit).toBeGreaterThanOrEqual(0)
      }
    }
    expect(getMaterialSku('sl-granite-polished')?.domain).toBe('stone-slab')
    expect(getMaterialSku('sl-marble-carrara')?.domain).toBe('stone-slab')
    expect(Object.keys(BUILTIN_MATERIAL_CATALOG).length).toBe(all.length)
  })

  test('built-in recipes cover all 15 domains and resolve parent-rule dependencies', () => {
    const recipes = listSurfaceRecipes()
    expect(recipes.length).toBeGreaterThanOrEqual(30)
    const domains = new Set(recipes.map((r) => r.domain))
    expect(domains.size).toBe(15)

    const drywall = BUILTIN_SURFACE_RECIPES['drywall:standard-interior']!
    const evalRes = evaluateSurfaceJob({
      recipe: drywall,
      metrics: { netAreaSqft: 320, cornerCount: 4, perimeterLf: 40 },
      ctx: { finishLevel: 4, finishCompoundMult: 1, finishTapeMult: 1, layers: 1 },
    })

    const sheets = evalRes.lines.find((l) => l.ruleId === 'sheets')
    const screws = evalRes.lines.find((l) => l.ruleId === 'screws')
    const tape = evalRes.lines.find((l) => l.ruleId === 'tape')
    const bead = evalRes.lines.find((l) => l.ruleId === 'corner-bead')

    // 320 / 32 * 1.1 = 11 sheets
    expect(sheets?.quantity).toBe(11)
    // 11 * 32 = 352 screws -> ceil(352 / 200) = 2 lbs
    expect(screws?.quantity).toBe(2)
    // 11 * 6 = 66 lf -> 1 roll
    expect(tape?.quantity).toBe(1)
    // 4 corners * 8 ft / 8 ft = 4 pcs
    expect(bead?.quantity).toBe(4)
    expect(evalRes.totalMaterialUsd).toBeGreaterThan(0)
    expect(evalRes.totalUsd).toBeGreaterThan(evalRes.totalMaterialUsd)
  })

  test('per-node RecipeOverride supports SKU swaps, waste overrides, disabling rules, and extra custom rules', () => {
    const recipe = BUILTIN_SURFACE_RECIPES['drywall:standard-interior']!
    const evalRes = evaluateSurfaceJob({
      recipe,
      metrics: { netAreaSqft: 320, cornerCount: 4 },
      ctx: { finishLevel: 4, finishCompoundMult: 1, finishTapeMult: 1, layers: 1 },
      override: {
        wastePct: 20,
        rulePatches: [
          { ruleId: 'sheets', skuId: 'dw-sheet-mold-4x8', unitMaterialUsdOverride: 20 },
          { ruleId: 'corner-bead', disabled: true },
        ],
        extraRules: [
          {
            id: 'custom-sealant',
            skuId: 'dw-acoustic-sealant',
            role: 'sealer',
            driver: 'net-area-sqft',
            coverageOverride: 100,
          },
        ],
      },
    })

    const sheets = evalRes.lines.find((l) => l.ruleId === 'sheets')
    expect(sheets?.skuId).toBe('dw-sheet-mold-4x8')
    expect(sheets?.quantity).toBe(12) // ceil(320/32 * 1.2) = 12
    expect(sheets?.unitMaterialUsd).toBe(20)
    expect(evalRes.lines.find((l) => l.ruleId === 'corner-bead')).toBeUndefined()
    expect(evalRes.lines.find((l) => l.ruleId === 'custom-sealant')?.quantity).toBe(4)
  })

  test('custom user-defined SurfaceJobRecipe evaluates cleanly with custom SKUs', () => {
    const customRecipe: SurfaceJobRecipe = {
      id: 'custom:venetian-plaster',
      domain: 'paint',
      substrate: 'wall-interior',
      label: '3-Coat Italian Venetian Lime Plaster',
      description: 'Custom artisanal plaster assembly',
      defaultWastePct: 5,
      layers: [],
      rules: [
        { id: 'plaster', skuId: 'custom-lime-plaster', role: 'primary', driver: 'net-area-sqft', applyWaste: true, scaleBy: 'coats' },
        { id: 'wax', skuId: 'custom-beeswax', role: 'sealer', driver: 'net-area-sqft' },
      ],
    }

    const customSkus = {
      'custom-lime-plaster': {
        id: 'custom-lime-plaster',
        domain: 'paint' as const,
        category: 'Artisan Plaster',
        label: 'Slaked Lime Venetian Plaster (bucket)',
        unit: 'bucket' as const,
        coveragePerUnit: 120,
        unitMaterialUsd: 115,
        laborHrsPerUnit: 2.5,
      },
      'custom-beeswax': {
        id: 'custom-beeswax',
        domain: 'paint' as const,
        category: 'Artisan Plaster',
        label: 'Natural Beeswax Burnishing Sealer (qt)',
        unit: 'qt' as const,
        coveragePerUnit: 200,
        unitMaterialUsd: 42,
        laborHrsPerUnit: 0.8,
      },
    }

    const res = evaluateSurfaceJob({
      recipe: customRecipe,
      metrics: { netAreaSqft: 240 },
      ctx: { coats: 3 },
      customSkus,
    })

    // ceil((240 / 120) * 1.05 * 3) = ceil(6.3) = 7 buckets
    expect(res.lines.find((l) => l.ruleId === 'plaster')?.quantity).toBe(7)
    expect(res.lines.find((l) => l.ruleId === 'wax')?.quantity).toBe(2)
  })
})
