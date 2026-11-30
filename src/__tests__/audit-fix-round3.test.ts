import { describe, expect, test } from 'bun:test'
import { surfacesAgentOperations } from '../agent-operations'
import { surfacesAgentTools } from '../agent-tools'
import { calcSheathingJob, calcTilingJob } from '../surfaces/calculators'
import { buildSurfacesBom, formatSurfacesBomCsv } from '../surfaces/pricing'
import { buildSurfacesSchedule, formatSurfacesScheduleCsv } from '../surfaces/schedule'
import type { SceneNodeLike } from '../surfaces/tables'

describe('Round 3 /audit-fix Regression Suite (BUG-A1..BUG-A9)', () => {
  test('BUG-A1: 2-story building caps atticAreaSqft to roof footprint / single-level area instead of doubling stacked stories', () => {
    const twoStory: Record<string, SceneNodeLike> = {
      lvl_0: { id: 'lvl_0', type: 'level', name: 'Ground', level: 0 },
      lvl_1: { id: 'lvl_1', type: 'level', name: 'Upper', level: 1 },
      z0: { id: 'z0', type: 'zone', parentId: 'lvl_0', name: 'Living Room', polygon: [[0, 0], [10, 0], [10, 10], [0, 10]] },
      z1: { id: 'z1', type: 'zone', parentId: 'lvl_1', name: 'Bedroom', polygon: [[0, 0], [10, 0], [10, 10], [0, 10]] },
      asm: { id: 'asm', type: 'surfaces:assembly', parentId: 'lvl_0', includeInsulation: true, climateZone: '4A' },
    }
    const schedule = buildSurfacesSchedule(twoStory)
    // Each floor is 100 m^2 (~1076.39 sqft); total conditioned is ~2152.78 sqft,
    // so attic area MUST be ~1076.39 sqft (1 story footprint), NOT ~2152.78 sqft!
    expect(schedule.insulationSummary.atticAreaSqft).toBeGreaterThan(1000)
    expect(schedule.insulationSummary.atticAreaSqft).toBeLessThan(1150)
  })

  test('BUG-A2: exterior jobDomain="sheathing" does not double-bill siding, and interior jobDomain="paint" does not bill new drywall', () => {
    const scene: Record<string, SceneNodeLike> = {
      lvl_0: { id: 'lvl_0', type: 'level', name: 'Main', level: 0 },
      w_sheath: {
        id: 'w_sheath',
        type: 'surfaces:wall-finish',
        parentId: 'lvl_0',
        side: 'exterior',
        jobDomain: 'sheathing',
        start: [0, 0],
        end: [5, 0],
        heightM: 2.74,
        includeSheathing: true,
        sheathingKind: 'osb-7/16',
        wrbKind: 'tyvek-housewrap',
      },
      w_repaint: {
        id: 'w_repaint',
        type: 'surfaces:wall-finish',
        parentId: 'lvl_0',
        side: 'interior',
        jobDomain: 'paint',
        start: [0, 2],
        end: [5, 2],
        heightM: 2.74,
        paintType: 'interior-latex',
        paintFinish: 'eggshell',
      },
    }
    const schedule = buildSurfacesSchedule(scene)
    const sheathJobs = schedule.evaluatedJobs.filter((j) => j.nodeId === 'w_sheath')
    expect(sheathJobs.length).toBe(1)
    expect(sheathJobs[0]?.job.domain).toBe('sheathing')

    const repaintJobs = schedule.evaluatedJobs.filter((j) => j.nodeId === 'w_repaint')
    expect(repaintJobs.length).toBe(1)
    expect(repaintJobs[0]?.job.domain).toBe('paint')
  })

  test('BUG-A3: calcSheathingJob disables Tyvek WRB + cap-nails when wrbKind="grade-d-2layer" (no WRB double-count on stone veneer walls)', () => {
    const sheathing = calcSheathingJob({
      netAreaSqft: 300,
      sheathingKind: 'osb-7/16',
      wrbKind: 'grade-d-2layer',
      application: 'wall',
    })
    expect(sheathing.lines.some((l) => l.ruleId === 'wrb')).toBe(false)
    expect(sheathing.lines.some((l) => l.ruleId === 'cap-nails')).toBe(false)
    expect(sheathing.lines.some((l) => l.ruleId === 'sheets')).toBe(true)
  })

  test('BUG-A4: customRecipeId bound on surfaces:counter-slab and surfaces:roof-finish executes end-to-end in buildSurfacesSchedule', () => {
    const scene: Record<string, SceneNodeLike> = {
      lvl_0: { id: 'lvl_0', type: 'level', name: 'Main', level: 0 },
      asm: {
        id: 'asm',
        type: 'surfaces:assembly',
        parentId: 'lvl_0',
        customRecipes: {
          'custom:soapstone-artisan': {
            id: 'custom:soapstone-artisan',
            domain: 'stone-slab',
            substrate: 'countertop',
            label: 'Artisan Soapstone Recipe',
            description: 'Custom slab recipe',
            defaultWastePct: 12,
            layers: [],
            rules: [
              { id: 'soapstone', skuId: 'sl-soapstone', role: 'primary', driver: 'net-area-sqft', applyWaste: true },
            ],
          },
          'custom:copper-roof': {
            id: 'custom:copper-roof',
            domain: 'roofing',
            substrate: 'roof',
            label: 'Custom Copper Roof Recipe',
            description: 'Custom metal roof recipe',
            defaultWastePct: 10,
            layers: [],
            rules: [
              { id: 'metal', skuId: 'rf-metal-standing', role: 'primary', driver: 'pitched-roof-sqft', applyWaste: true },
            ],
          },
        },
      },
      slab_1: {
        id: 'slab_1',
        type: 'surfaces:counter-slab',
        parentId: 'lvl_0',
        name: 'Custom Counter',
        lengthM: 3.0,
        depthM: 0.7,
        customRecipeId: 'custom:soapstone-artisan',
      },
      roof_1: {
        id: 'roof_1',
        type: 'surfaces:roof-finish',
        parentId: 'lvl_0',
        name: 'Custom Roof',
        widthM: 8,
        depthM: 6,
        pitchDeg: 26.57,
        includeRoofSheathing: false,
        customRecipeId: 'custom:copper-roof',
      },
    }
    const schedule = buildSurfacesSchedule(scene)
    const slabEval = schedule.evaluatedJobs.find((j) => j.nodeId === 'slab_1' && j.job.recipeId === 'custom:soapstone-artisan')
    const roofEval = schedule.evaluatedJobs.find((j) => j.nodeId === 'roof_1' && j.job.recipeId === 'custom:copper-roof')
    expect(slabEval).toBeDefined()
    expect(slabEval!.job.lines.length).toBeGreaterThan(0)
    expect(slabEval!.job.totalUsd).toBeGreaterThan(0)
    expect(roofEval).toBeDefined()
    expect(roofEval!.job.lines.length).toBeGreaterThan(0)
    expect(roofEval!.job.totalUsd).toBeGreaterThan(0)
    expect(schedule.counterSchedule.length).toBe(1)
    expect(schedule.roofSchedule.length).toBe(1)
  })

  test('BUG-A5: MCP tools & operations accept/forward customRecipeId, recipeOverride, tile props, and inherit hostWallId geometry', () => {
    for (const toolName of [
      'surfaces_apply_wall_finish',
      'surfaces_apply_floor_finish',
      'surfaces_apply_roof_finish',
      'surfaces_place_counter_slab',
    ]) {
      const tool = surfacesAgentTools.tools.find((t) => t.name === toolName)
      expect(tool).toBeDefined()
      expect('customRecipeId' in (tool?.input ?? {})).toBe(true)
      expect('recipeOverride' in (tool?.input ?? {})).toBe(true)
    }

    const baseNodes = {
      lvl_0: { id: 'lvl_0', type: 'level', name: 'Main', level: 0 },
      w_host: { id: 'w_host', type: 'wall', parentId: 'lvl_0', start: [1, 2], end: [7, 2], height: 3.0, thickness: 0.2 },
      door_1: { id: 'door_1', type: 'door', parentId: 'w_host', position: [3, 0, 2], width: 1.0, height: 2.1 },
    } as never

    const wallRes = surfacesAgentOperations.surfaces_apply_wall_finish(
      baseNodes,
      {
        hostWallId: 'w_host',
        jobDomain: 'tiling',
        tileMaterial: 'marble-tile',
        customRecipeId: 'custom:my-wall',
        recipeOverride: { wastePct: 18 },
      },
      { activeLevelId: 'lvl_0' },
    )
    const createdWall = wallRes.changes.create?.[0]?.node as unknown as Record<string, unknown>
    expect(createdWall.start).toEqual([1, 2])
    expect(createdWall.end).toEqual([7, 2])
    expect(createdWall.heightM).toBe(3.0)
    expect(Array.isArray(createdWall.openings)).toBe(true)
    expect((createdWall.openings as unknown[]).length).toBe(1)
    expect(createdWall.tileMaterial).toBe('marble-tile')
    expect(createdWall.customRecipeId).toBe('custom:my-wall')
    expect(createdWall.recipeOverride).toEqual({ wastePct: 18 })
  })

  test('BUG-A6: standalone flat roof fallback has 0 rake/ridge LF and standalone hip roof includes diagonal hip LF', () => {
    const scene: Record<string, SceneNodeLike> = {
      lvl_0: { id: 'lvl_0', type: 'level', name: 'Main', level: 0 },
      rf_flat: {
        id: 'rf_flat',
        type: 'surfaces:roof-finish',
        parentId: 'lvl_0',
        roofType: 'flat',
        roofingKind: 'tpo-flat-membrane',
        widthM: 10,
        depthM: 8,
        pitchDeg: 0,
        includeRoofSheathing: false,
      },
      rf_hip: {
        id: 'rf_hip',
        type: 'surfaces:roof-finish',
        parentId: 'lvl_0',
        roofType: 'hip',
        roofingKind: 'asphalt-architectural',
        widthM: 10,
        depthM: 10,
        pitchDeg: 26.57,
        includeRoofSheathing: false,
      },
    }
    const schedule = buildSurfacesSchedule(scene)
    const flatJob = schedule.evaluatedJobs.find((j) => j.nodeId === 'rf_flat')?.job
    // Flat TPO should have drip edge perimeter ~2*(32.8+26.2)=118 LF and zero ridge cap/vent
    expect(flatJob?.lines.some((l) => l.ruleId === 'ridge-vent')).toBe(false)

    const hipJob = schedule.evaluatedJobs.find((j) => j.nodeId === 'rf_hip')?.job
    // Square 10m x 10m hip roof has ridgeLf = 0 (so no ridge vent) but 4 diagonal hips > 90 LF (so >= 4 ridge-cap bundles!)
    expect(hipJob?.lines.some((l) => l.ruleId === 'ridge-vent')).toBe(false)
    const ridgeCap = hipJob?.lines.find((l) => l.ruleId === 'ridge-cap')
    expect(ridgeCap?.quantity ?? 0).toBeGreaterThanOrEqual(4)
  })

  test('BUG-A7: CSV exports neutralize formula injection (=, +, -, @) and reconcile markup & sales tax rows', () => {
    const scene: Record<string, SceneNodeLike> = {
      lvl_0: { id: 'lvl_0', type: 'level', name: 'Main', level: 0 },
      z_evil: { id: 'z_evil', type: 'zone', parentId: 'lvl_0', name: '=CMD("calc")', polygon: [[0, 0], [4, 0], [4, 4], [0, 4]] },
      fl_1: { id: 'fl_1', type: 'surfaces:floor-finish', parentId: 'lvl_0', roomName: '=CMD("calc")', polygon: [[0, 0], [4, 0], [4, 4], [0, 4]], jobDomain: 'flooring', flooringKind: 'lvp-click-lock' },
    }
    const schedule = buildSurfacesSchedule(scene)
    const schedCsv = formatSurfacesScheduleCsv(schedule)
    expect(schedCsv).toContain(`"'=CMD(""calc"")"`)

    const bom = buildSurfacesBom(scene, { schedule, materialMarkupPct: 15, salesTaxPct: 8.25 })
    const bomCsv = formatSurfacesBomCsv(bom)
    expect(bomCsv).toContain('"MATERIAL MARKUP"')
    expect(bomCsv).toContain('"SALES TAX"')
    expect(bomCsv).toContain(bom.markupUsd.toFixed(2))
    expect(bomCsv).toContain(bom.taxUsd.toFixed(2))
  })

  test('BUG-A9: calcTilingJob and buildSurfacesSchedule respect includeWaterproofing and includeBackerBoard toggles', () => {
    const noWpNoBacker = calcTilingJob({
      netAreaSqft: 100,
      areaKind: 'shower-surround',
      substrateWood: true,
      includeWaterproofing: false,
      includeBackerBoard: false,
    })
    expect(noWpNoBacker.lines.some((l) => l.ruleId === 'waterproofing')).toBe(false)
    expect(noWpNoBacker.lines.some((l) => l.ruleId === 'cement-board')).toBe(false)

    const forceWpFloor = calcTilingJob({
      netAreaSqft: 100,
      areaKind: 'floor',
      substrateWood: true,
      includeWaterproofing: true,
      includeBackerBoard: true,
    })
    expect(forceWpFloor.lines.some((l) => l.ruleId === 'waterproofing')).toBe(true)
    expect(forceWpFloor.lines.some((l) => l.ruleId === 'cement-board')).toBe(true)
  })
})
