import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'bun:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ExtrudeGeometry, type LineSegments, type Mesh, type MeshStandardMaterial } from 'three'
import { z } from 'zod'
import { surfacesAgentOperations } from '../agent-operations'
import { surfacesAgentTools } from '../agent-tools'
import { createSurfacesMaterialPool } from '../cad/materials'
import {
  buildCounterSlabCad,
  buildFloorSurfaceCad,
  buildSiteGradeCad,
  buildWallSurfaceCad,
  getCutawayLegend,
} from '../cad/surfaces-geometry'
import {
  surfacesCounterSlabParametrics,
  surfacesFloorFinishParametrics,
  surfacesRoofFinishParametrics,
  surfacesSiteGradeParametrics,
  surfacesWallFinishParametrics,
} from '../nodes/parametrics'
import {
  SURFACES_SCHEDULE_VIEW_ID,
  SurfacesRoofFinishNode,
  SurfacesWallFinishNode,
  buildSurfacesRoofFinishFloorplan,
  buildSurfacesWallFinishFloorplan,
  buildSurfacesWallFinishGeometry,
} from '../render'
import { auditSceneSurfaces } from '../surfaces/audit'
import { planSurfacesAutoPopulate } from '../surfaces/autopopulate'
import {
  parseBlueprintFinishSpec,
  parseStoneSlabKindFromText,
  resolveBlueprintEnvelopePlan,
  resolveBlueprintRoomPlan,
} from '../surfaces/blueprint-resolver'
import { calcDrywallJob, calcInsulationJob, calcPaintJob, calcTilingJob } from '../surfaces/calculators'
import { getMaterialSku, listMaterialSkus } from '../surfaces/catalog'
import { extractBuildingSurfaceAnatomy } from '../surfaces/geometry'
import { buildSurfacesBom } from '../surfaces/pricing'
import { BUILTIN_SURFACE_RECIPES, evaluateSurfaceJob, getSurfaceRecipe, listSurfaceRecipes } from '../surfaces/recipes'
import { buildSurfacesSchedule } from '../surfaces/schedule'
import { computeSiteGradeMetrics, pointInOrOnSimplePolygon2D, pointInSimplePolygon2D } from '../surfaces/site-grade'
import { type SceneNodeLike, csvCell } from '../surfaces/tables'
import SurfacesChatCard from '../ui/chat-card'
import { useSurfacesUi } from '../ui/store'
import { SURFACES_SCHEDULE_VIEW_ID as PANEL_VIEW_ID } from '../ui/surfaces-panel'

function materialize(
  base: Record<string, SceneNodeLike>,
  plan: ReturnType<typeof planSurfacesAutoPopulate>,
): Record<string, SceneNodeLike> {
  const out: Record<string, SceneNodeLike> = { ...base }
  for (const id of plan.deleteIds) delete out[id]
  for (const item of plan.create) {
    const n = item.node as SceneNodeLike
    out[n.id] = n
  }
  return out
}

describe('Round 9 /audit-fix Regression Suite (RF-B01..B12, RF-O01..O05, RF-C01..C04)', () => {
  test('RF-B01 & RF-B02: Zod-parsed surfaces_autopopulate honors blueprint metadata, preserves site-grade & customRecipes, and configures architectural-concrete walls cleanly', () => {
    const autoTool = surfacesAgentTools.tools.find((t) => t.name === 'surfaces_autopopulate')!
    const parsedInput = z.object(autoTool.input).parse({})
    expect(parsedInput.climateZone).toBeUndefined()
    expect(parsedInput.exteriorSiding).toBeUndefined()
    expect(parsedInput.roofMaterial).toBeUndefined()
    expect(parsedInput.counterMaterial).toBeUndefined()
    expect(parsedInput.includeStoneVeneerAccent).toBeUndefined()

    const bpScene: Record<string, SceneNodeLike> = {
      site_1: {
        id: 'site_1',
        type: 'site',
        parentId: null,
        metadata: {
          surfacePlan: {
            climateZone: '3B',
            drywallFinishLevel: 5,
            paintTier: 'premium-pro',
            exteriorSiding: 'architectural-concrete',
            roofMaterial: 'standing-seam-metal',
            counterMaterial: 'quartz-engineered',
            includeStoneVeneerAccent: false,
          },
        },
      },
      bldg_1: { id: 'bldg_1', type: 'building', parentId: 'site_1' },
      lvl_1: { id: 'lvl_1', type: 'level', parentId: 'bldg_1', level: 0, elevation: 0, height: 3.0 },
      w1: { id: 'w1', type: 'wall', parentId: 'lvl_1', start: [0, 0], end: [6, 0], height: 3.0 },
      w2: { id: 'w2', type: 'wall', parentId: 'lvl_1', start: [6, 0], end: [6, 5], height: 3.0 },
      w3: { id: 'w3', type: 'wall', parentId: 'lvl_1', start: [6, 5], end: [0, 5], height: 3.0 },
      w4: { id: 'w4', type: 'wall', parentId: 'lvl_1', start: [0, 5], end: [0, 0], height: 3.0 },
      z_k: {
        id: 'z_k',
        type: 'zone',
        parentId: 'lvl_1',
        name: 'Kitchen',
        polygon: [
          [0, 0],
          [6, 0],
          [6, 5],
          [0, 5],
        ],
      },
      sg_keep: {
        id: 'sg_keep',
        type: 'surfaces:site-grade',
        parentId: 'site_1',
        visible: true,
        polygon: [
          [-2, -2],
          [8, -2],
          [8, 8],
          [-2, 8],
        ],
        slopePct: 5,
      },
      asm_old: {
        id: 'asm_old',
        type: 'surfaces:assembly',
        parentId: 'lvl_1',
        visible: true,
        customRecipes: {
          'custom:saved-plaster': {
            id: 'custom:saved-plaster',
            domain: 'plaster',
            substrate: 'wall-interior',
            label: 'Saved Custom Plaster',
            description: 'Must survive autopopulate',
            defaultWastePct: 8,
            layers: [],
            rules: [{ id: 'r1', skuId: 'pl-venetian', role: 'primary', driver: 'net-area-sqft' }],
          },
        },
      },
    }

    const opRes = surfacesAgentOperations.surfaces_autopopulate(bpScene as never, parsedInput, { activeLevelId: 'lvl_1' })
    expect(opRes.result.audit.climateZone).toBe('3B')
    expect(opRes.result.audit.passed).toBe(true)
    expect((opRes.changes.delete ?? []).includes('sg_keep')).toBe(false)

    const createdNodes = (opRes.changes.create ?? []).map((c) => c.node as unknown as SceneNodeLike)
    const newAsm = createdNodes.find((n) => n.type === 'surfaces:assembly')!
    expect(newAsm.climateZone).toBe('3B')
    expect((newAsm.customRecipes as Record<string, unknown>)['custom:saved-plaster']).toBeDefined()

    const extWalls = createdNodes.filter((n) => n.type === 'surfaces:wall-finish' && n.side === 'exterior')
    expect(extWalls.length).toBe(4)
    expect(extWalls.every((w) => w.jobDomain === 'siding' && w.sidingKind === 'architectural-concrete')).toBe(true)
    expect(extWalls.every((w) => w.includeSheathing === false && w.wrbKind === 'none' && w.gradeClearanceIn === 0)).toBe(true)
  })

  test('RF-B03 & RF-B04: door threshold with 6" cladding step avoids false grade warning, flat TPO roof avoids steep-membrane warning, and garage/wet wall tools pick IRC-compliant boards', () => {
    const doorStepAudit = auditSceneSurfaces({
      lvl1: { id: 'lvl1', type: 'level', parentId: null, elevation: 0 },
      sg1: {
        id: 'sg1',
        type: 'surfaces:site-grade',
        parentId: 'lvl1',
        visible: true,
        polygon: [
          [-1, -2],
          [8, -2],
          [8, 4],
          [-1, 4],
        ],
        slopePct: 5,
        originElevationY: -0.05,
      },
      w_door: {
        id: 'w_door',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        start: [0, 0],
        end: [6, 0],
        heightM: 2.8,
        side: 'exterior',
        jobDomain: 'siding',
        sidingKind: 'fiber-cement-lap',
        gradeClearanceIn: 6,
        gradeProfile: [
          { u: 0, bottomYM: 0.16 },
          { u: 6, bottomYM: 0.16 },
        ],
        openings: [{ startU: 2, endU: 3, sillYM: 0, headYM: 2.1 }],
      },
    })
    expect(doorStepAudit.findings.some((f) => f.ruleId === 'SRF-IRC-R703-SLOPED-GRADE-CLEARANCE')).toBe(false)

    const scene: Record<string, SceneNodeLike> = {
      lvl1: { id: 'lvl1', type: 'level', parentId: null },
    }
    const roofTool = surfacesAgentTools.tools.find((t) => t.name === 'surfaces_apply_roof_finish')!
    const parsedFlat = z.object(roofTool.input).parse({ roofingKind: 'tpo-flat-membrane' })
    const flatOp = surfacesAgentOperations.surfaces_apply_roof_finish(scene as never, parsedFlat, { activeLevelId: 'lvl1' })
    const flatNode = flatOp.changes.create![0]!.node as unknown as SceneNodeLike
    expect(flatNode.roofType).toBe('flat')
    expect(flatNode.pitchDeg).toBe(0)
    const flatAudit = auditSceneSurfaces({ ...scene, [flatNode.id]: flatNode })
    expect(flatAudit.findings.some((f) => f.ruleId === 'SRF-IRC-R905-13-STEEP-MEMBRANE')).toBe(false)

    const wallTool = surfacesAgentTools.tools.find((t) => t.name === 'surfaces_apply_wall_finish')!
    const parsedGarage = z.object(wallTool.input).parse({ roomName: 'Garage', roomKind: 'garage' })
    const garageOp = surfacesAgentOperations.surfaces_apply_wall_finish(scene as never, parsedGarage, { activeLevelId: 'lvl1' })
    const garageWall = garageOp.changes.create![0]!.node as unknown as SceneNodeLike
    expect(garageWall.drywallBoard).toBe('fire-rated-type-x-5/8')

    const parsedBath = z.object(wallTool.input).parse({ roomName: 'Primary Bath', roomKind: 'bathroom' })
    const bathOp = surfacesAgentOperations.surfaces_apply_wall_finish(scene as never, parsedBath, { activeLevelId: 'lvl1' })
    const bathWall = bathOp.changes.create![0]!.node as unknown as SceneNodeLike
    expect(bathWall.drywallBoard).toBe('mold-resistant-1/2')
    expect(bathWall.paintFinish).toBe('satin')

    const wallAudit = auditSceneSurfaces({ ...scene, [garageWall.id]: garageWall, [bathWall.id]: bathWall })
    expect(wallAudit.errorCount).toBe(0)
  })

  test('RF-B05: blueprint-resolver regex precedence distinguishes Calacatta quartz/sintered slabs, porcelain stone-look tile, and wide-plank tile vs wood', () => {
    expect(parseStoneSlabKindFromText('Caesarstone Calacatta Nuvo Engineered Quartz')).toBe('quartz-engineered')
    expect(parseStoneSlabKindFromText('Dekton Calacatta Sintered Slab')).toBe('porcelain-slab-sintered')
    expect(parseStoneSlabKindFromText('Honed Calacatta Marble')).toBe('marble-calacatta-honed')

    const porcelainMarbleBath = parseBlueprintFinishSpec('Primary Bath', 'bathroom', {
      floorMaterial: '12x24 Matte Calacatta Porcelain Tile',
    })
    expect(porcelainMarbleBath.floorJobDomain).toBe('tiling')
    expect(porcelainMarbleBath.floorTileMaterial).toBe('porcelain')

    const plankTileBath = parseBlueprintFinishSpec('Guest Bath', 'bathroom', {
      floorMaterial: 'Wide-Plank White Oak Porcelain Tile 8x48',
    })
    expect(plankTileBath.floorJobDomain).toBe('tiling')
    expect(plankTileBath.floorTileMaterial).toBe('porcelain')
    expect(plankTileBath.floorTileSize).toBe('8x48-plank')

    const redOakLiving = parseBlueprintFinishSpec('Living Room', 'living', {
      floorMaterial: 'Engineered Red Oak',
    })
    expect(redOakLiving.floorJobDomain).toBe('flooring')
    expect(redOakLiving.flooringKind).toBe('engineered-hardwood')
  })

  test('RF-B06: NaN/Infinity inputs and Object.prototype keys never poison BOM totals or throw TypeError', () => {
    expect(getMaterialSku('constructor')).toBeUndefined()
    expect(getMaterialSku('toString')).toBeUndefined()
    expect(getSurfaceRecipe('constructor')).toBeUndefined()
    expect(getSurfaceRecipe('__proto__')).toBeUndefined()
    expect(listMaterialSkus(undefined, { bad: null as never }).every((s) => typeof s.unitMaterialUsd === 'number')).toBe(true)
    expect(listSurfaceRecipes(undefined, { bad: {} as never }).every((r) => Array.isArray(r.rules))).toBe(true)

    const nanJob = evaluateSurfaceJob({
      recipe: BUILTIN_SURFACE_RECIPES['paint:interior-wall-system']!,
      metrics: { netAreaSqft: 250 },
      ctx: { coats: Number.NaN, priceMultiplier: Number.POSITIVE_INFINITY, laborRateUsd: Number.NaN },
      override: {
        wastePct: Number.NaN,
        rulePatches: [{ ruleId: 'topcoat', wastePctOverride: Number.NaN, unitMaterialUsdOverride: Number.NaN }],
      },
    })
    expect(Number.isFinite(nanJob.totalUsd)).toBe(true)
    for (const l of nanJob.lines) {
      expect(Number.isFinite(l.quantity)).toBe(true)
      expect(Number.isFinite(l.totalUsd)).toBe(true)
    }

    const sched = buildSurfacesSchedule({
      lvl1: { id: 'lvl1', type: 'level', parentId: null },
      asm1: {
        id: 'asm1',
        type: 'surfaces:assembly',
        parentId: 'lvl1',
        climateZone: 'INVALID_ZONE',
        wallInsulationKind: 'INVALID_INSUL',
        customRecipes: { broken: null },
      },
      w_proto: {
        id: 'w_proto',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        start: [0, 0],
        end: [4, 0],
        heightM: 2.8,
        side: 'interior',
        jobDomain: 'drywall',
        drywallFinishLevel: 99,
        drywallLayers: Number.NaN,
        paintCoats: Number.NaN,
        customRecipeId: 'constructor',
      },
    })
    const bom = buildSurfacesBom({}, { schedule: sched, laborRateUsd: Number.NaN })
    expect(Number.isFinite(bom.grandTotalUsd)).toBe(true)
    expect(bom.grandTotalUsd).toBeGreaterThan(0)
  })

  test('RF-B07: side="both" exterior cladding bills 2 faces of siding/sheathing (never drywall) and customRecipeId receives full node ctx', () => {
    const bothSidingSched = buildSurfacesSchedule({
      lvl1: { id: 'lvl1', type: 'level', parentId: null },
      w_parapet: {
        id: 'w_parapet',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        start: [0, 0],
        end: [6, 0],
        heightM: 2.0,
        side: 'both',
        jobDomain: 'siding',
        sidingKind: 'fiber-cement-lap',
        includeSheathing: true,
      },
      asm_ctx: {
        id: 'asm_ctx',
        type: 'surfaces:assembly',
        parentId: 'lvl1',
        customRecipes: {
          'custom:primer-coats': {
            id: 'custom:primer-coats',
            domain: 'paint',
            substrate: 'wall-interior',
            label: 'Custom Multi-Coat Primer Recipe',
            description: 'Uses coats & includePrimer ctx',
            defaultWastePct: 0,
            layers: [],
            rules: [
              { id: 'primer', skuId: 'pt-primer-pva', role: 'primer', driver: 'net-area-sqft', when: { includePrimer: true } },
              { id: 'topcoat', skuId: 'pt-interior-latex', role: 'primary', driver: 'net-area-sqft', scaleBy: 'coats' },
            ],
          },
        },
      },
      w_custom: {
        id: 'w_custom',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        start: [0, 3],
        end: [10, 3],
        heightM: 3.0,
        side: 'interior',
        jobDomain: 'paint',
        paintCoats: 3,
        includePrimer: true,
        customRecipeId: 'custom:primer-coats',
      },
    })

    const parapetJobs = bothSidingSched.evaluatedJobs.filter((j) => j.nodeId === 'w_parapet')
    expect(parapetJobs.some((j) => j.job.domain === 'siding')).toBe(true)
    expect(parapetJobs.some((j) => j.job.domain === 'sheathing')).toBe(true)
    expect(parapetJobs.some((j) => j.job.domain === 'drywall')).toBe(false)
    const sidingJob = parapetJobs.find((j) => j.job.domain === 'siding')!.job
    // 6m * 2m = 12 m2 single face -> 24 m2 both faces (~258.33 sqft)
    expect(sidingJob.netAreaSqft).toBeGreaterThan(250)

    const customWallJob = bothSidingSched.evaluatedJobs.find((j) => j.nodeId === 'w_custom')!.job
    expect(customWallJob.lines.some((l) => l.ruleId === 'primer')).toBe(true)
    const topcoatQty = customWallJob.lines.find((l) => l.ruleId === 'topcoat')!.quantity
    expect(topcoatQty).toBeGreaterThanOrEqual(3)
  })

  test('RF-B08: concrete shower-floor omits wood backer board, alkyd enamel uses 150 sqft/gal, csvCell blocks newline/space injection, and short-edge polygon distance holds', () => {
    const concreteShowerPan = calcTilingJob({
      netAreaSqft: 25,
      areaKind: 'shower-floor',
      substrateWood: false,
    })
    expect(concreteShowerPan.lines.some((l) => l.ruleId === 'cement-board')).toBe(false)
    expect(concreteShowerPan.lines.some((l) => l.ruleId === 'waterproofing')).toBe(true)

    const alkyd = calcPaintJob({
      netAreaSqft: 300,
      paintType: 'enamel-alkyd-urethane',
      finish: 'semi-gloss',
      coats: 2,
      includePrimer: false,
    })
    expect(alkyd.coverageSqftPerGal).toBe(150)
    expect(alkyd.paintGallons).toBeGreaterThanOrEqual(4)

    const primerOnly = calcPaintJob({
      netAreaSqft: 350,
      paintType: 'primer-pva',
      trimLf: 60,
    })
    expect(primerOnly.paintGallons).toBe(0)
    expect(primerOnly.primerGallons).toBeGreaterThanOrEqual(1)
    expect(primerOnly.lines.some((l) => l.ruleId === 'trim-enamel')).toBe(false)

    expect(csvCell('\n=HYPERLINK("http://x")')).toBe('"\'\n=HYPERLINK(""http://x"")"')
    expect(csvCell('   =SUM(1,2)')).toBe('"\'   =SUM(1,2)"')
    expect(csvCell(' +cmd|')).toBe('"\' +cmd|"')

    const shortEdgePoly: Array<[number, number]> = [
      [0, 0],
      [0.35, 0],
      [0.35, 4],
      [0, 4],
    ]
    // 0.20m past vertex (0.35, 0) -> t = 1.57 > 1.25, exact Euclidean distance = 0.20m <= eps (0.25m)
    expect(pointInOrOnSimplePolygon2D(0.55, 0, shortEdgePoly, 0.25)).toBe(true)
    expect(pointInSimplePolygon2D(Number.NEGATIVE_INFINITY, 1, shortEdgePoly)).toBe(false)
  })

  test('RF-B09 & RF-B10: drywall-flat/beadboard textures, custom colorHex on stone/tile/paneling/plaster, corbel cutout clearance, stepped wall holes & vertex-aligned contours', () => {
    const prevDoc = (globalThis as Record<string, unknown>).document
    let flatHasBump = false
    let actHasBump = false
    try {
      ;(globalThis as Record<string, unknown>).document = {}
      const pool = createSurfacesMaterialPool()
      const flatCeilMat = pool.ceilingFor('drywall-flat')
      const actCeilMat = pool.ceilingFor('act-drop-2x2')
      flatHasBump = flatCeilMat.bumpMap !== null
      actHasBump = actCeilMat.bumpMap !== null
      pool.dispose()
    } finally {
      if (prevDoc === undefined) delete (globalThis as Record<string, unknown>).document
      else (globalThis as Record<string, unknown>).document = prevDoc
    }
    expect(flatHasBump).toBe(false)
    expect(actHasBump).toBe(true)

    const pool = createSurfacesMaterialPool()

    const beadMat = pool.panelingFor('beadboard-wainscoting', '#dbeafe')
    expect(`#${beadMat.color.getHexString()}`).toBe('#dbeafe')

    const tintedPlasterWall = SurfacesWallFinishNode.parse({
      jobDomain: 'plaster',
      plasterKind: 'venetian-lime-plaster',
      colorHex: '#cbd5e1',
    })
    const untintedPlasterWall = SurfacesWallFinishNode.parse({
      jobDomain: 'plaster',
      plasterKind: 'venetian-lime-plaster',
    })
    const tintedMesh = buildSurfacesWallFinishGeometry(tintedPlasterWall, {} as never).children[0]!.children[0] as Mesh
    const untintedMesh = buildSurfacesWallFinishGeometry(untintedPlasterWall, {} as never).children[0]!.children[0] as Mesh
    expect((tintedMesh.material as MeshStandardMaterial).color.getHexString()).not.toBe(
      (untintedMesh.material as MeshStandardMaterial).color.getHexString(),
    )

    // Island slab with 1 center cutout & 10" overhang: no support bracket may span across x=0 into the center hole!
    const islandCad = buildCounterSlabCad({
      lengthM: 2.4,
      depthM: 1.12,
      thicknessCm: 3,
      slabKind: 'quartz-engineered',
      edgeProfile: 'eased',
      cutoutCount: 1,
      overhangIn: 10,
      hasSupportBrackets: true,
    })
    const brackets = islandCad.children.filter((c) => Math.abs(c.position.y - -0.006) < 1e-4) as Mesh[]
    for (const b of brackets) {
      b.geometry.computeBoundingBox()
      const halfLen = (b.geometry.boundingBox!.max.z - b.geometry.boundingBox!.min.z) / 2
      const minZ = b.position.z - halfLen
      if (Math.abs(b.position.x) < 0.34) {
        // Hole spans z in [-0.22, +0.22]; any center bracket must stay strictly in front of z = +0.22!
        expect(minZ).toBeGreaterThan(0.22)
      }
    }

    // Default 12x12 sloped site-grade with showContours: true emits non-empty contours at lv=0 and disables Line raycast
    const sgCad = buildSiteGradeCad({
      polygon: [
        [0, 0],
        [12, 0],
        [12, 12],
        [0, 12],
      ],
      slopePct: 5,
      slopeDirectionDeg: -90,
      originElevationY: 0,
      gridResolutionM: 1.0,
      showContours: true,
      contourIntervalM: 0.5,
    })
    const contours = sgCad.children.find((c) => c.name === 'site-grade-contours') as LineSegments | undefined
    expect(contours).toBeDefined()
    expect(contours!.geometry.getAttribute('position')!.count).toBeGreaterThan(0)

    // Collinear degenerate polygons bail out cleanly without emitting Z-fighting ribbons
    const collinearFloor = buildFloorSurfaceCad({
      polygon: [
        [0, 0],
        [2, 0],
        [4, 0],
      ],
      elevationY: 0,
      jobDomain: 'flooring',
    })
    expect(collinearFloor.children.length).toBe(0)
  })

  test('RF-B11, RF-B12 & RF-O01..O05: peeledNodeIds store tracking, clearExisting:false dedup, multi-building audit/ZIP-R6, stepped schedule, chat refusal card & dynamic cutaway legend', () => {
    // Store peeledNodeIds tracking & reset
    useSurfacesUi.getState().setPeeledNodeIds('drywall', ['srfwl_1', 'srfwl_2'])
    expect(useSurfacesUi.getState().peeledNodeIds.drywall).toEqual(['srfwl_1', 'srfwl_2'])
    useSurfacesUi.getState().resetHiddenDomains()
    expect(useSurfacesUi.getState().peeledNodeIds).toEqual({})
    expect(PANEL_VIEW_ID).toBe(SURFACES_SCHEDULE_VIEW_ID)

    // Entry gate regexes block zustand & bare Node built-ins (`fs`, `path`)
    const gateSrc = readFileSync(new URL('../../scripts/check-render-entry.ts', import.meta.url), 'utf8')
    const extractGateRegex = (entryVar: string): RegExp => {
      const m = gateSrc.match(new RegExp(`checkForbidden\\(\\s*${entryVar}\\s*,\\s*\\/(.*)\\/([gimsuy]*)\\s*,?\\s*\\)`))!
      return new RegExp(m[1]!, m[2]!)
    }
    expect(extractGateRegex('surfacesEntry').test('zustand')).toBe(true)
    expect(extractGateRegex('surfacesEntry').test('fs')).toBe(true)
    expect(extractGateRegex('cadEntry').test('@pascal-app/viewer')).toBe(true)

    // clearExisting: false idempotency (zero duplicate wall/floor/counter/roof nodes)
    const baseScene: Record<string, SceneNodeLike> = {
      lvl1: { id: 'lvl1', type: 'level', parentId: null, elevation: 0, height: 2.74 },
      w1: { id: 'w1', type: 'wall', parentId: 'lvl1', start: [0, 0], end: [5, 0], height: 2.74 },
      w2: { id: 'w2', type: 'wall', parentId: 'lvl1', start: [5, 0], end: [5, 4], height: 2.74 },
      w3: { id: 'w3', type: 'wall', parentId: 'lvl1', start: [5, 4], end: [0, 4], height: 2.74 },
      w4: { id: 'w4', type: 'wall', parentId: 'lvl1', start: [0, 4], end: [0, 0], height: 2.74 },
      z1: {
        id: 'z1',
        type: 'zone',
        parentId: 'lvl1',
        name: 'Kitchen',
        polygon: [
          [0, 0],
          [5, 0],
          [5, 4],
          [0, 4],
        ],
      },
    }
    const firstPass = materialize(baseScene, planSurfacesAutoPopulate(baseScene, { clearExisting: true }))
    const secondPlan = planSurfacesAutoPopulate(firstPass, { clearExisting: false })
    expect(secondPlan.create.length).toBe(0)

    // ZIP-R sheathing (+6 continuous R) satisfies Zone 4A R-20 with R-15 cavity wool; multi-building define_recipe validates SKU & parentRuleId
    const zipAudit = auditSceneSurfaces({
      lvl1: { id: 'lvl1', type: 'level', parentId: null },
      asm_zip: {
        id: 'asm_zip',
        type: 'surfaces:assembly',
        parentId: 'lvl1',
        climateZone: '4A',
        wallInsulationKind: 'rockwool-thermal-r15',
        atticInsulationKind: 'blown-cellulose-r49',
        exteriorSheathing: 'zip-system-r-sheathing',
      },
    })
    expect(zipAudit.findings.some((f) => f.ruleId === 'SRF-IECC-WALL-R')).toBe(false)

    expect(() =>
      surfacesAgentOperations.surfaces_define_recipe(
        baseScene as never,
        {
          recipeId: 'custom:bad-sku',
          domain: 'paint',
          label: 'Bad SKU',
          rules: [{ id: 'r1', skuId: 'nonexistent-sku', role: 'primary', driver: 'net-area-sqft' }],
        },
        { activeLevelId: 'lvl1' },
      ),
    ).toThrow()

    // Stepped foundation gradeProfile integrates exact rectangles ([0..5]@0m + [5..10]@1.2m on 3.0m wall = 5*3 + 5*1.8 = 24 m2 = 258.33 sqft)
    const steppedSched = buildSurfacesSchedule({
      lvl1: { id: 'lvl1', type: 'level', parentId: null },
      w_step: {
        id: 'w_step',
        type: 'surfaces:wall-finish',
        parentId: 'lvl1',
        visible: true,
        start: [0, 0],
        end: [10, 0],
        heightM: 3.0,
        side: 'exterior',
        jobDomain: 'siding',
        gradeProfile: [
          { u: 0, bottomYM: 0 },
          { u: 5, bottomYM: 0 },
          { u: 5, bottomYM: 1.2 },
          { u: 10, bottomYM: 1.2 },
        ],
      },
    })
    const stepJob = steppedSched.evaluatedJobs.find((j) => j.nodeId === 'w_step' && j.job.domain === 'siding')!.job
    expect(stepJob.netAreaSqft).toBeCloseTo(24 * 10.7639, 0)

    // laborRateUsd: 0 produces $0 labor across site-grade BOM rollup
    const zeroLaborBom = buildSurfacesBom(
      {
        lvl1: { id: 'lvl1', type: 'level', parentId: null },
        sg1: {
          id: 'sg1',
          type: 'surfaces:site-grade',
          parentId: 'lvl1',
          visible: true,
          polygon: [
            [0, 0],
            [10, 0],
            [10, 10],
            [0, 10],
          ],
          slopePct: 5,
        },
      },
      { laborRateUsd: 0 },
    )
    expect(zeroLaborBom.subtotalLaborUsd).toBe(0)

    // Boundary-abutting flatPad does not create false >200% outward finite-difference slope spike
    const padMetrics = computeSiteGradeMetrics({
      polygon: [
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 10],
      ],
      slopePct: 8,
      slopeDirectionDeg: 0,
      originElevationY: 0,
      flatPads: [{ minX: 6, maxX: 10, minZ: 0, maxZ: 10, elevationY: -0.4, blendM: 0.1 }],
    })
    expect(padMetrics.maxLocalSlopePct).toBeLessThan(180)

    // SurfacesChatCard renders refusal error & code cleanly
    const refusalHtml = renderToStaticMarkup(
      createElement(SurfacesChatCard, {
        toolName: 'surfaces_autopopulate',
        state: 'output-error',
        output: { code: 'level_not_found', error: 'No building level found in scene.' } as never,
        actions: { select: () => {}, openView: () => {} } as never,
      } as never),
    )
    expect(refusalHtml).toContain('level_not_found')
    expect(refusalHtml).toContain('No building level found in scene.')

    // Dynamic cutaway legend reflects selected siding/insulation while 1-arg default stays intact
    const defaultLegend = getCutawayLegend('exterior-wall')
    const customLegend = getCutawayLegend('exterior-wall', {
      sidingKind: 'architectural-concrete',
      insulationKind: 'rockwool-thermal-r23',
    })
    expect(defaultLegend.length).toBe(customLegend.length)
    expect(customLegend.some((l) => l.name.toLowerCase().includes('concrete'))).toBe(true)
    expect(customLegend.some((l) => l.name.includes('R-23'))).toBe(true)
  })

  test('RF-C01..C04: stub-wall opening dedup, live fixture in WC room, conical/wall floorplans & complete parametrics', () => {
    const stubScene: Record<string, SceneNodeLike> = {
      lvl1: { id: 'lvl1', type: 'level', parentId: null, height: 2.8 },
      w_n: { id: 'w_n', type: 'wall', parentId: 'lvl1', start: [0, 0], end: [6, 0], height: 2.8 },
      w_e: { id: 'w_e', type: 'wall', parentId: 'lvl1', start: [6, 0], end: [6, 6], height: 2.8 },
      w_s: { id: 'w_s', type: 'wall', parentId: 'lvl1', start: [6, 6], end: [0, 6], height: 2.8 },
      w_w: { id: 'w_w', type: 'wall', parentId: 'lvl1', start: [0, 6], end: [0, 0], height: 2.8 },
      w_stub: { id: 'w_stub', type: 'wall', parentId: 'lvl1', start: [3, 1], end: [3, 4], height: 2.8 },
      door_stub: { id: 'door_stub', type: 'door', parentId: 'w_stub', position: [1.5, 0, 0], width: 0.9, height: 2.1 },
      z_open: {
        id: 'z_open',
        type: 'zone',
        parentId: 'lvl1',
        name: 'Great Room',
        polygon: [
          [0, 0],
          [6, 0],
          [6, 6],
          [0, 6],
        ],
      },
      wc_zone: {
        id: 'wc_zone',
        type: 'zone',
        parentId: 'lvl1',
        name: 'Guest WC',
        polygon: [
          [10, 0],
          [13, 0],
          [13, 3],
          [10, 3],
        ],
      },
      fix_shower: {
        id: 'fix_shower',
        type: 'plumbing:fixture',
        parentId: 'lvl1',
        fixtureKind: 'shower',
        position: [10.02, 0, 1.5],
      },
    }
    const anat = extractBuildingSurfaceAnatomy(stubScene)
    const greatRoom = anat.rooms.find((r) => r.id === 'z_open')!
    expect(greatRoom.doorCount).toBe(1)

    const wcRoom = anat.rooms.find((r) => r.id === 'wc_zone')!
    const wcPlan = resolveBlueprintRoomPlan(stubScene, wcRoom, resolveBlueprintEnvelopePlan(stubScene, 'lvl1'))
    expect(wcPlan.plan.wetSurroundAreaKind).toBe('shower-surround')

    expect(calcInsulationJob({ netAreaSqft: 200, insulationKind: 'unknown-kind' as never }).rValue).toBe(19)
    expect(calcDrywallJob({ netAreaSqft: 200, finishLevel: 99 as never }).finishLevel).toBe(4)

    const conicalRoof = SurfacesRoofFinishNode.parse({ roofType: 'conical', widthM: 6, depthM: 6 })
    const conicalFp = buildSurfacesRoofFinishFloorplan(conicalRoof, {} as never)
    expect(conicalFp.kind).toBe('group')
    if (conicalFp.kind === 'group') {
      expect(conicalFp.children[0]?.kind).toBe('circle')
    }

    const extWall = SurfacesWallFinishNode.parse({ start: [0, 0], end: [4, 0], side: 'exterior', exteriorNormalSign: 1 })
    const intWall = SurfacesWallFinishNode.parse({ start: [0, 0], end: [4, 0], side: 'interior', exteriorNormalSign: 1 })
    const extFp = buildSurfacesWallFinishFloorplan(extWall, {} as never)
    const intFp = buildSurfacesWallFinishFloorplan(intWall, {} as never)
    expect(extFp).not.toEqual(intFp)

    const allParamKeys = [
      surfacesWallFinishParametrics,
      surfacesFloorFinishParametrics,
      surfacesRoofFinishParametrics,
      surfacesCounterSlabParametrics,
      surfacesSiteGradeParametrics,
    ].flatMap((p) => p.groups.flatMap((g) => g.fields.map((f) => String(f.key))))
    expect(allParamKeys).toEqual(
      expect.arrayContaining(['heightM', 'wallThicknessM', 'insulationKind', 'ceilingHeightM', 'elevationY', 'contourIntervalM', 'colorHex']),
    )
  })

  test('Phase 4 Delta Convergence: stepped wall ExtrudeGeometry, interior gradeProfile isolation, strict MaterialRuleInput, multi-building framing/assembly parity & Object.prototype audit guards', () => {
    // 1. Stepped duplicate-u gradeProfile + opening spanning step builds valid ExtrudeGeometry; interior side ignores exterior gradeProfile
    const stepWallCad = buildWallSurfaceCad({
      start: [0, 0],
      end: [6, 0],
      heightM: 3.0,
      side: 'exterior',
      jobDomain: 'siding',
      gradeProfile: [
        { u: 0, bottomYM: 0 },
        { u: 3, bottomYM: 0 },
        { u: 3, bottomYM: 1.1 },
        { u: 6, bottomYM: 1.1 },
      ],
      openings: [{ startU: 2.2, endU: 3.8, sillYM: 0.2, headYM: 2.4 }],
    })
    const stepMesh = stepWallCad.children[0]!.children[0] as Mesh
    expect(stepMesh.geometry instanceof ExtrudeGeometry).toBe(true)
    const stepPos = stepMesh.geometry.getAttribute('position')!
    expect(stepPos.count).toBeGreaterThan(0)
    for (let i = 0; i < stepPos.count; i++) {
      expect(Number.isFinite(stepPos.getX(i))).toBe(true)
      expect(Number.isFinite(stepPos.getY(i))).toBe(true)
    }

    const intWallWithGrade = SurfacesWallFinishNode.parse({
      start: [0, 0],
      end: [6, 0],
      heightM: 3.0,
      side: 'interior',
      jobDomain: 'drywall',
      gradeProfile: [
        { u: 0, bottomYM: 0 },
        { u: 6, bottomYM: 1.5 },
      ],
    })
    const intCad = buildSurfacesWallFinishGeometry(intWallWithGrade, {} as never)
    const intMesh = intCad.children[0]!.children[0] as Mesh
    // Interior side without openings uses full-height BoxGeometry (ignores exterior gradeProfile!)
    expect(intMesh.geometry instanceof ExtrudeGeometry).toBe(false)

    // 2. Strict MaterialRuleInput schema, duplicate rule ID refusal & conditionMatches non-array/false safety
    const defTool = surfacesAgentTools.tools.find((t) => t.name === 'surfaces_define_recipe')!
    expect(() =>
      z.object(defTool.input).parse({
        recipeId: 'custom:bad-scale',
        domain: 'paint',
        label: 'Invalid Scale',
        rules: [{ id: 'r1', skuId: 'pt-limewash', role: 'primary', driver: 'net-area-sqft', scaleBy: 2 }],
      }),
    ).toThrow()

    expect(() =>
      surfacesAgentOperations.surfaces_define_recipe(
        { lvl1: { id: 'lvl1', type: 'level', parentId: null } } as never,
        {
          recipeId: 'custom:dup-rules',
          domain: 'paint',
          label: 'Dup Rules',
          rules: [
            { id: 'r1 ', skuId: 'pt-limewash', role: 'primary', driver: 'net-area-sqft' },
            { id: 'r1', skuId: 'pt-primer-pva', role: 'primer', driver: 'net-area-sqft' },
          ],
        },
        { activeLevelId: 'lvl1' },
      ),
    ).toThrow()

    const badWhenEval = evaluateSurfaceJob({
      recipe: {
        id: 'custom:when-guard',
        domain: 'flooring',
        substrate: 'floor',
        label: 'When Guard',
        description: 'Guards malformed runtime when payloads',
        defaultWastePct: 0,
        layers: [],
        rules: [
          { id: 'false_when', skuId: 'fl-oak-solid', role: 'primary', driver: 'net-area-sqft', when: false as never },
          {
            id: 'bad_methods',
            skuId: 'fl-oak-solid',
            role: 'primary',
            driver: 'net-area-sqft',
            when: { installMethods: 'nail-down' as never },
          },
        ],
      },
      metrics: { netAreaSqft: 100 },
      ctx: { installMethod: 'nail-down' },
    })
    expect(badWhenEval.lines.length).toBe(0)

    // 3. Multi-building autopopulate resolves per-building studSpacingIn (16" vs 24") & per-building assemblies with 0 audit errors
    const multiBldgScene: Record<string, SceneNodeLike> = {
      bldg_a: { id: 'bldg_a', type: 'building', parentId: null, metadata: { surfacePlan: { climateZone: '6A' } } },
      lvl_a: { id: 'lvl_a', type: 'level', parentId: 'bldg_a', level: 0, elevation: 0, height: 2.74 },
      sa_a: { id: 'sa_a', type: 'structural:assembly', parentId: 'lvl_a', studSpacingIn: 16, studSize: '2x6' },
      wa1: { id: 'wa1', type: 'wall', parentId: 'lvl_a', start: [0, 0], end: [6, 0], height: 2.74 },
      wa2: { id: 'wa2', type: 'wall', parentId: 'lvl_a', start: [6, 0], end: [6, 5], height: 2.74 },
      wa3: { id: 'wa3', type: 'wall', parentId: 'lvl_a', start: [6, 5], end: [0, 5], height: 2.74 },
      wa4: { id: 'wa4', type: 'wall', parentId: 'lvl_a', start: [0, 5], end: [0, 0], height: 2.74 },
      za: { id: 'za', type: 'zone', parentId: 'lvl_a', name: 'Living', polygon: [[0, 0], [6, 0], [6, 5], [0, 5]] },
      bldg_b: { id: 'bldg_b', type: 'building', parentId: null, metadata: { surfacePlan: { climateZone: '2A' } } },
      lvl_b: { id: 'lvl_b', type: 'level', parentId: 'bldg_b', level: 0, elevation: 0, height: 2.74 },
      sa_b: { id: 'sa_b', type: 'structural:assembly', parentId: 'lvl_b', studSpacingIn: 24, studSize: '2x4' },
      wb1: { id: 'wb1', type: 'wall', parentId: 'lvl_b', start: [12, 0], end: [18, 0], height: 2.74 },
      wb2: { id: 'wb2', type: 'wall', parentId: 'lvl_b', start: [18, 0], end: [18, 5], height: 2.74 },
      wb3: { id: 'wb3', type: 'wall', parentId: 'lvl_b', start: [18, 5], end: [12, 5], height: 2.74 },
      wb4: { id: 'wb4', type: 'wall', parentId: 'lvl_b', start: [12, 5], end: [12, 0], height: 2.74 },
      zb: { id: 'zb', type: 'zone', parentId: 'lvl_b', name: 'Studio', polygon: [[12, 0], [18, 0], [18, 5], [12, 5]] },
      rf_b: { id: 'rf_b', type: 'roof', parentId: 'lvl_b', position: [15, 2.74, 2.5], width: 6.4, depth: 5.4, pitch: 26.57, roofType: 'gable' },
    }
    const multiAuto = surfacesAgentOperations.surfaces_autopopulate(multiBldgScene as never, {}, { activeLevelId: 'lvl_a' })
    expect(multiAuto.result.counts.assemblies).toBe(2)
    expect(multiAuto.result.audit.passed).toBe(true)
    expect(multiAuto.result.audit.errorCount).toBe(0)

    // 4. Object.prototype keys ("toString", "constructor") & NaN pipeBoots never bypass auditSceneSurfaces
    const protoAudit = auditSceneSurfaces({
      lvl1: { id: 'lvl1', type: 'level', parentId: null },
      asm_proto: {
        id: 'asm_proto',
        type: 'surfaces:assembly',
        parentId: 'lvl1',
        climateZone: 'toString',
        wallInsulationKind: 'fiberglass-batt-r13',
        atticInsulationKind: 'toString',
      },
      pv1: { id: 'pv1', type: 'plumbing:pipe-run', parentId: 'lvl1', system: 'vent' },
      rf_nan: {
        id: 'rf_nan',
        type: 'surfaces:roof-finish',
        parentId: 'lvl1',
        pipeBoots: Number.NaN,
      },
    })
    // Fallback Zone 4A requires R-20 wall (> R-13) and 1 plumbing vent requires >= 1 pipeBoot
    expect(protoAudit.findings.some((f) => f.ruleId === 'SRF-IECC-WALL-R')).toBe(true)
    expect(protoAudit.findings.some((f) => f.ruleId === 'SRF-IRC-R903-2-PIPE-BOOTS')).toBe(true)
  })
})
