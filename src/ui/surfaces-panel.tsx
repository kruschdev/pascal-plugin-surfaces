'use client'

/**
 * Left-rail EditorHostPanel for `krusch:surfaces`.
 * Uses scoped inline styles and Pascal CSS variables so zero global CSS leaks.
 */

import { type AnyNode, runAsSingleSceneHistoryStep } from '@pascal-app/core'
import { openEditorView, useScene, useViewer } from '@pascal-app/editor'
import { useMemo, useState } from 'react'
import { surfacesAgentOperations } from '../agent-operations'
import { auditSceneSurfaces } from '../surfaces/audit'
import { buildSurfacesBom } from '../surfaces/pricing'
import { buildSurfacesSchedule } from '../surfaces/schedule'
import {
  CLIMATE_ZONE_SPECS,
  type ClimateZone,
  DOMAIN_COLORS,
  DOMAIN_LABELS,
  type DrywallFinishLevel,
  type PaintQualityTier,
  type RoofingKind,
  type SceneNodeLike,
  type SheathingKind,
  type SidingKind,
  type StoneSlabKind,
  type SurfaceDomain,
} from '../surfaces/tables'
import { useSurfacesUi } from './store'

export const SURFACES_SCHEDULE_VIEW_ID = 'krusch:surfaces:schedule'

function activeLevelOf(nodes: Readonly<Record<string, AnyNode>>, selectedLevelId: string | null): string | null {
  if (selectedLevelId && nodes[selectedLevelId]) return selectedLevelId
  for (const n of Object.values(nodes)) {
    if (n.type === 'level') return n.id
  }
  return null
}

const selectStyle = {
  width: '100%',
  padding: '5px 7px',
  borderRadius: 6,
  background: 'var(--bg-secondary, rgba(255,255,255,0.06))',
  border: '1px solid var(--border, rgba(255,255,255,0.16))',
  color: 'inherit',
  fontSize: 12,
} as const

type QuickJobKind =
  | 'drywall-wall'
  | 'siding-wall'
  | 'stone-veneer-wall'
  | 'shiplap-wall'
  | 'venetian-plaster-wall'
  | 'granite-slab'
  | 'marble-slab'
  | 'hardwood-floor'
  | 'wet-tile-shower'
  | 'pool-surfaces'
  | 'act-drop-ceiling'
  | 'composite-deck'
  | 'trim-package'
  | 'metal-roof'
  | 'site-grade'

const PEEL_DOMAINS: readonly SurfaceDomain[] = [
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
  'wall-paneling',
  'plaster',
  'ceiling',
  'decking',
  'trim',
]

export default function SurfacesHostPanel() {
  const nodes = useScene((s) => s.nodes)
  const createNodes = useScene((s) => s.createNodes)
  const deleteNodes = useScene((s) => s.deleteNodes)
  const updateNodes = useScene((s) => s.updateNodes)
  const selectedLevelId = useViewer((s) => s.selection.levelId)

  const {
    climateZone,
    setClimateZone,
    drywallFinishLevel,
    setDrywallFinishLevel,
    paintTier,
    setPaintTier,
    exteriorSheathing,
    setExteriorSheathing,
    exteriorSiding,
    setExteriorSiding,
    roofMaterial,
    setRoofMaterial,
    counterMaterial,
    setCounterMaterial,
    includeInsulation,
    setIncludeInsulation,
    includeStoneVeneerAccent,
    setIncludeStoneVeneerAccent,
    includeCountertops,
    setIncludeCountertops,
    hiddenDomains,
    siteGradeHidden,
    toggleDomainVisibility,
    toggleSiteGradeVisibility,
    resetHiddenDomains,
    setActiveTab,
  } = useSurfacesUi()

  const [quickJob, setQuickJob] = useState<QuickJobKind>('granite-slab')
  const [statusMsg, setStatusMsg] = useState<string | null>(null)
  const record = nodes as unknown as Readonly<Record<string, SceneNodeLike>>
  const levelId = activeLevelOf(nodes, selectedLevelId)
  const sceneAssembly = useMemo(() => {
    const allAsm = Object.values(record).filter((n) => n.type === 'surfaces:assembly')
    return (levelId ? allAsm.find((n) => n.parentId === levelId) : undefined) ?? allAsm[0]
  }, [record, levelId])
  const effectiveClimateZone: ClimateZone =
    (sceneAssembly?.climateZone as ClimateZone | undefined) ?? climateZone

  const audit = useMemo(() => auditSceneSurfaces(record, { climateZone: effectiveClimateZone }), [record, effectiveClimateZone])
  const schedule = useMemo(() => buildSurfacesSchedule(record, { climateZone: effectiveClimateZone }), [record, effectiveClimateZone])
  const bom = useMemo(() => buildSurfacesBom(record, { climateZone: effectiveClimateZone, schedule }), [record, effectiveClimateZone, schedule])

  const effectiveHiddenDomains = useMemo(() => {
    const out: Record<SurfaceDomain, boolean> = { ...hiddenDomains }
    for (const d of PEEL_DOMAINS) {
      let matched = 0
      let hiddenCount = 0
      for (const n of Object.values(record)) {
        if (!n.type.startsWith('surfaces:') || n.type === 'surfaces:assembly') continue
        const match =
          (d === 'stone-slab' && n.type === 'surfaces:counter-slab') ||
          (d === 'roofing' && n.type === 'surfaces:roof-finish') ||
          n.jobDomain === d
        if (!match) continue
        matched += 1
        if (n.visible === false) hiddenCount += 1
      }
      if (matched > 0) {
        out[d] = hiddenCount === matched
      }
    }
    return out
  }, [record, hiddenDomains])

  const effectiveSiteGradeHidden = useMemo(() => {
    let matched = 0
    let hiddenCount = 0
    for (const n of Object.values(record)) {
      if (n.type !== 'surfaces:site-grade') continue
      matched += 1
      if (n.visible === false) hiddenCount += 1
    }
    return matched > 0 ? hiddenCount === matched : siteGradeHidden
  }, [record, siteGradeHidden])

  const runAutoPopulate = () => {
    if (!levelId) {
      setStatusMsg('Create a building level first before populating surfaces.')
      return
    }
    try {
      const outcome = surfacesAgentOperations.surfaces_autopopulate(
        nodes,
        {
          levelId,
          climateZone: effectiveClimateZone,
          drywallFinishLevel,
          paintTier,
          exteriorSheathing,
          exteriorSiding,
          roofMaterial,
          counterMaterial,
          includeInsulation,
          includeStoneVeneerAccent,
          includeCountertops,
          clearExisting: true,
        },
        { activeLevelId: levelId },
      )
      runAsSingleSceneHistoryStep(useScene, () => {
        if (outcome.changes?.delete && outcome.changes.delete.length > 0) {
          deleteNodes(outcome.changes.delete as never)
        }
        if (outcome.changes?.create && outcome.changes.create.length > 0) {
          createNodes(outcome.changes.create as never)
        }
      })
      resetHiddenDomains()
      setStatusMsg(outcome.result.summary)
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to populate surfaces on this level.')
    }
  }

  const placeQuickJob = () => {
    if (!levelId) {
      setStatusMsg('Create a building level first before placing a surface job.')
      return
    }
    let created: Array<{ node: AnyNode; parentId: string }> | undefined
    let label = ''
    try {
    if (quickJob === 'granite-slab' || quickJob === 'marble-slab') {
      const res = surfacesAgentOperations.surfaces_place_counter_slab(
        nodes,
        {
          levelId,
          slabKind: quickJob === 'marble-slab' ? 'marble-carrara-polished' : 'granite-polished',
          position: [0, 0.914, 0],
        },
        { activeLevelId: levelId },
      )
      created = res.changes.create
      label = res.result.name
    } else if (quickJob === 'drywall-wall' || quickJob === 'siding-wall' || quickJob === 'stone-veneer-wall') {
      const res = surfacesAgentOperations.surfaces_apply_wall_finish(
        nodes,
        {
          levelId,
          side: quickJob === 'drywall-wall' ? 'interior' : 'exterior',
          jobDomain: quickJob === 'drywall-wall' ? 'drywall' : quickJob === 'siding-wall' ? 'siding' : 'stone-veneer',
          sidingKind: exteriorSiding,
          stoneVeneerKind: quickJob === 'stone-veneer-wall' ? 'manufactured-stone-veneer' : undefined,
        },
        { activeLevelId: levelId },
      )
      created = res.changes.create
      label = res.result.name
    } else if (quickJob === 'hardwood-floor' || quickJob === 'wet-tile-shower' || quickJob === 'pool-surfaces') {
      const isShower = quickJob === 'wet-tile-shower'
      const isPool = quickJob === 'pool-surfaces'
      const res = surfacesAgentOperations.surfaces_apply_floor_finish(
        nodes,
        {
          levelId,
          roomName: isPool ? 'Swimming Pool' : isShower ? 'Bathroom' : 'Living Room',
          roomKind: isPool ? 'exterior' : isShower ? 'bathroom' : 'living',
          jobDomain: isPool || isShower ? 'tiling' : 'flooring',
          flooringKind: 'solid-hardwood',
          tileMaterial: isPool ? 'glass-mosaic' : 'porcelain',
          tileSize: isPool ? 'mosaic-2x2' : '12x24',
          tileAreaKind: isPool ? 'pool-waterline' : isShower ? 'shower-surround' : 'floor',
          groutKind: isPool ? 'epoxy' : 'sanded',
          includeBackerBoard: !isPool,
          includeWaterproofing: isPool || isShower,
          includeCeilingDrywall: !isPool && !isShower,
        },
        { activeLevelId: levelId },
      )
      created = res.changes.create
      label = res.result.name
    } else if (quickJob === 'shiplap-wall' || quickJob === 'venetian-plaster-wall' || quickJob === 'trim-package') {
      const res = surfacesAgentOperations.surfaces_apply_wall_finish(
        nodes,
        {
          levelId,
          side: 'interior',
          jobDomain: quickJob === 'shiplap-wall' ? 'wall-paneling' : quickJob === 'venetian-plaster-wall' ? 'plaster' : 'trim',
          panelingKind: 'shiplap-mdf',
          plasterKind: 'venetian-lime-plaster',
          trimPackage: 'craftsman-square',
        },
        { activeLevelId: levelId },
      )
      created = res.changes.create
      label = res.result.name
    } else if (quickJob === 'act-drop-ceiling' || quickJob === 'composite-deck') {
      const isDeck = quickJob === 'composite-deck'
      const res = surfacesAgentOperations.surfaces_apply_floor_finish(
        nodes,
        {
          levelId,
          roomName: isDeck ? 'Back Deck' : 'Office',
          roomKind: isDeck ? 'exterior' : 'office',
          jobDomain: isDeck ? 'decking' : 'ceiling',
          deckingKind: 'composite-trex',
          ceilingSystem: isDeck ? 'drywall-flat' : 'act-drop-2x2',
          includeCeilingDrywall: !isDeck,
        },
        { activeLevelId: levelId },
      )
      created = res.changes.create
      label = res.result.name
    } else if (quickJob === 'metal-roof') {
      const res = surfacesAgentOperations.surfaces_apply_roof_finish(
        nodes,
        { levelId, roofingKind: 'standing-seam-metal', roofType: 'gable' },
        { activeLevelId: levelId },
      )
      created = res.changes.create
      label = res.result.name
    } else if (quickJob === 'site-grade') {
      const res = surfacesAgentOperations.surfaces_place_site_grade(
        nodes,
        {
          levelId,
          polygon: [
            [0, 0],
            [12, 0],
            [12, 12],
            [0, 12],
          ],
          surfaceKind: 'native-hillside',
          slopePct: 5,
        },
        { activeLevelId: levelId },
      )
      created = res.changes.create
      label = res.result.name
    }
    if (created && created.length > 0) {
      const synced = created.map((entry) => {
        const rec = entry.node as unknown as { type?: string; jobDomain?: SurfaceDomain; visible?: boolean }
        if (rec.type === 'surfaces:site-grade') {
          return effectiveSiteGradeHidden ? { ...entry, node: { ...entry.node, visible: false } } : entry
        }
        const nodeDomain: SurfaceDomain | undefined =
          rec.type === 'surfaces:counter-slab'
            ? 'stone-slab'
            : rec.type === 'surfaces:roof-finish'
              ? 'roofing'
              : rec.type === 'surfaces:assembly'
                ? undefined
                : rec.jobDomain
        const isHidden = nodeDomain ? Boolean(effectiveHiddenDomains[nodeDomain]) : false
        return isHidden ? { ...entry, node: { ...entry.node, visible: false } } : entry
      })
      runAsSingleSceneHistoryStep(useScene, () => {
        createNodes(synced as never)
      })
      setStatusMsg(`Placed ${label}`)
    }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to place surface job.')
    }
  }

  const toggleLayerPeel = (domain: SurfaceDomain) => {
    const currentlyHidden = effectiveHiddenDomains[domain]
    const nextHidden = !currentlyHidden
    if (Boolean(hiddenDomains[domain]) !== nextHidden) {
      toggleDomainVisibility(domain)
    }
    const updates: Array<{ id: string; data: { visible: boolean } }> = []
    for (const n of Object.values(record)) {
      if (!n.type.startsWith('surfaces:') || n.type === 'surfaces:assembly') continue
      const match =
        (domain === 'stone-slab' && n.type === 'surfaces:counter-slab') ||
        (domain === 'roofing' && n.type === 'surfaces:roof-finish') ||
        n.jobDomain === domain
      if (match) updates.push({ id: n.id, data: { visible: !nextHidden } })
    }
    if (updates.length > 0) {
      runAsSingleSceneHistoryStep(useScene, () => {
        updateNodes(updates as never)
      })
    }
  }

  const toggleSiteGradePeel = () => {
    const nextHidden = !effectiveSiteGradeHidden
    if (siteGradeHidden !== nextHidden) {
      toggleSiteGradeVisibility()
    }
    const updates: Array<{ id: string; data: { visible: boolean } }> = []
    for (const n of Object.values(record)) {
      if (n.type === 'surfaces:site-grade') {
        updates.push({ id: n.id, data: { visible: !nextHidden } })
      }
    }
    if (updates.length > 0) {
      runAsSingleSceneHistoryStep(useScene, () => {
        updateNodes(updates as never)
      })
    }
  }

  const clearSurfaces = () => {
    const ids = Object.values(record)
      .filter((n) => n.type.startsWith('surfaces:'))
      .map((n) => n.id)
    if (ids.length === 0) return
    runAsSingleSceneHistoryStep(useScene, () => {
      deleteNodes(ids as never)
    })
    resetHiddenDomains()
    setStatusMsg(`Cleared ${ids.length} surface node(s).`)
  }

  return (
    <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong style={{ fontSize: 13 }}>Surfaces &amp; Insulation</strong>
        <span
          style={{
            padding: '2px 8px',
            borderRadius: 999,
            fontSize: 11,
            fontWeight: 600,
            background: !audit.passed
              ? 'rgba(239,68,68,0.2)'
              : audit.warningCount > 0
                ? 'rgba(245,158,11,0.2)'
                : 'rgba(34,197,94,0.18)',
            color: !audit.passed ? '#f87171' : audit.warningCount > 0 ? '#fbbf24' : '#4ade80',
          }}
        >
          {!audit.passed
            ? `${audit.errorCount} Err / ${audit.warningCount} Warn`
            : audit.warningCount > 0
              ? `0 Err / ${audit.warningCount} Warn`
              : '0 Errors'}
        </span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <span style={{ opacity: 0.75, fontSize: 11 }}>IECC Climate</span>
          <select
            value={effectiveClimateZone}
            onChange={(e) => {
              const nextZone = e.target.value as ClimateZone
              setClimateZone(nextZone)
              const asmUpdates = Object.values(record)
                .filter((n) => n.type === 'surfaces:assembly')
                .map((n) => ({ id: n.id, data: { climateZone: nextZone } }))
              if (asmUpdates.length > 0) {
                runAsSingleSceneHistoryStep(useScene, () => {
                  updateNodes(asmUpdates as never)
                })
              }
            }}
            style={selectStyle}
          >
            {Object.keys(CLIMATE_ZONE_SPECS).map((z) => (
              <option key={z} value={z}>{z}</option>
            ))}
          </select>
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <span style={{ opacity: 0.75, fontSize: 11 }}>GA-214 Drywall</span>
          <select
            value={drywallFinishLevel}
            onChange={(e) => setDrywallFinishLevel(Number(e.target.value) as DrywallFinishLevel)}
            style={selectStyle}
          >
            {[0, 1, 2, 3, 4, 5].map((lv) => (
              <option key={lv} value={lv}>Level {lv}</option>
            ))}
          </select>
        </label>
      </div>

      <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        <span style={{ opacity: 0.75, fontSize: 11 }}>Exterior Sheathing</span>
        <select value={exteriorSheathing} onChange={(e) => setExteriorSheathing(e.target.value as SheathingKind)} style={selectStyle}>
          <option value="osb-7/16">7/16&quot; OSB + Tyvek WRB</option>
          <option value="cdx-plywood-1/2">1/2&quot; CDX Plywood + Tyvek</option>
          <option value="zip-system-7/16">7/16&quot; ZIP System Integrated WRB</option>
          <option value="zip-system-r-sheathing">ZIP System R-6 Insulated</option>
        </select>
      </label>

      <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        <span style={{ opacity: 0.75, fontSize: 11 }}>Exterior Siding</span>
        <select value={exteriorSiding} onChange={(e) => setExteriorSiding(e.target.value as SidingKind)} style={selectStyle}>
          <option value="fiber-cement-lap">Fiber-Cement Lap (HardiePlank)</option>
          <option value="vinyl-lap">Double 4.5&quot; Vinyl Lap</option>
          <option value="board-and-batten">Vertical Board &amp; Batten</option>
          <option value="cedar-wood-lap">Western Red Cedar Lap</option>
          <option value="stucco-3coat">3-Coat Stucco</option>
          <option value="metal-standing-seam-wall">Standing Seam Metal</option>
          <option value="brick-veneer">Clay Brick Veneer</option>
          <option value="architectural-concrete">Architectural Poured Concrete</option>
        </select>
      </label>

      <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        <span style={{ opacity: 0.75, fontSize: 11 }}>Roofing System</span>
        <select value={roofMaterial} onChange={(e) => setRoofMaterial(e.target.value as RoofingKind)} style={selectStyle}>
          <option value="asphalt-architectural">Architectural Asphalt Shingles</option>
          <option value="standing-seam-metal">24-Ga Standing Seam Metal</option>
          <option value="clay-tile">Terracotta Clay Tile</option>
          <option value="natural-slate">Natural Slate</option>
          <option value="tpo-flat-membrane">60-Mil TPO Flat Membrane</option>
          <option value="cedar-shake">Western Red Cedar Shake</option>
        </select>
      </label>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <span style={{ opacity: 0.75, fontSize: 11 }}>Kitchen Slab</span>
          <select value={counterMaterial} onChange={(e) => setCounterMaterial(e.target.value as StoneSlabKind)} style={selectStyle}>
            <option value="granite-polished">Granite (Polished)</option>
            <option value="granite-honed">Granite (Honed)</option>
            <option value="marble-carrara-polished">Carrara Marble</option>
            <option value="marble-calacatta-honed">Calacatta Marble</option>
            <option value="quartz-engineered">Engineered Quartz</option>
            <option value="quartzite-natural">Natural Quartzite</option>
          </select>
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <span style={{ opacity: 0.75, fontSize: 11 }}>Paint Quality</span>
          <select value={paintTier} onChange={(e) => setPaintTier(e.target.value as PaintQualityTier)} style={selectStyle}>
            <option value="builder">Builder Grade</option>
            <option value="mid-tier">Mid-Tier Pro</option>
            <option value="premium-pro">Premium (Emerald/Aura)</option>
          </select>
        </label>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <input type="checkbox" checked={includeInsulation} onChange={(e) => setIncludeInsulation(e.target.checked)} />
          <span>Include IECC Insulation &amp; Air Sealing</span>
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <input type="checkbox" checked={includeStoneVeneerAccent} onChange={(e) => setIncludeStoneVeneerAccent(e.target.checked)} />
          <span>Include Exterior Stone Veneer Accent</span>
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <input type="checkbox" checked={includeCountertops} onChange={(e) => setIncludeCountertops(e.target.checked)} />
          <span>Include Granite/Marble Countertops</span>
        </label>
      </div>

      <button
        type="button"
        onClick={runAutoPopulate}
        style={{
          padding: '8px 10px',
          borderRadius: 6,
          background: '#0284c7',
          color: '#fff',
          border: 'none',
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        Auto-Populate All 15 Surface Domains
      </button>

      {/* Quick Single-Job Placement */}
      <div style={{ display: 'flex', gap: 6 }}>
        <select value={quickJob} onChange={(e) => setQuickJob(e.target.value as QuickJobKind)} style={{ ...selectStyle, flex: 1 }}>
          <option value="drywall-wall">Interior Drywall &amp; Paint Wall</option>
          <option value="siding-wall">Exterior Siding &amp; WRB Wall</option>
          <option value="stone-veneer-wall">Stone Veneer Wall (MSV)</option>
          <option value="shiplap-wall">Shiplap / Beadboard Wall Paneling</option>
          <option value="venetian-plaster-wall">Venetian Lime Plaster Wall</option>
          <option value="trim-package">Interior Trim &amp; Molding Package</option>
          <option value="granite-slab">3cm Polished Granite Slab</option>
          <option value="marble-slab">3cm Carrara Marble Slab</option>
          <option value="hardwood-floor">Solid Hardwood Floor</option>
          <option value="wet-tile-shower">Waterproofed Shower Tile</option>
          <option value="pool-surfaces">Pool Plaster, Waterline Tile &amp; Coping</option>
          <option value="act-drop-ceiling">2x2 ACT Suspended Drop Ceiling</option>
          <option value="composite-deck">Composite Exterior Deck</option>
          <option value="metal-roof">Standing Seam Metal Roof + Soffit</option>
          <option value="site-grade">Sloped Site Grade (5% IRC R401.3)</option>
        </select>
        <button type="button" onClick={placeQuickJob} style={{ ...selectStyle, width: 'auto', cursor: 'pointer', fontWeight: 600 }}>
          + Place
        </button>
      </div>

      {/* Layer-Peel Visibility Toggles */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {PEEL_DOMAINS.map((d) => {
          const hidden = effectiveHiddenDomains[d]
          return (
            <button
              key={d}
              type="button"
              onClick={() => toggleLayerPeel(d)}
              style={{
                padding: '3px 7px',
                borderRadius: 999,
                fontSize: 10,
                border: `1px solid ${DOMAIN_COLORS[d]}`,
                background: hidden ? 'transparent' : `${DOMAIN_COLORS[d]}28`,
                color: 'inherit',
                opacity: hidden ? 0.45 : 1,
                cursor: 'pointer',
              }}
            >
              {hidden ? '○' : '●'} {DOMAIN_LABELS[d].split(' ')[0]?.replace(/,$/, '')}
            </button>
          )
        })}
        <button
          type="button"
          onClick={toggleSiteGradePeel}
          style={{
            padding: '3px 7px',
            borderRadius: 999,
            fontSize: 10,
            border: '1px solid #65a30d',
            background: effectiveSiteGradeHidden ? 'transparent' : '#65a30d28',
            color: 'inherit',
            opacity: effectiveSiteGradeHidden ? 0.45 : 1,
            cursor: 'pointer',
          }}
        >
          {effectiveSiteGradeHidden ? '○' : '●'} Site Grade
        </button>
      </div>

      <div
        style={{
          padding: 8,
          borderRadius: 6,
          border: '1px solid var(--border, rgba(255,255,255,0.12))',
          display: 'flex',
          flexDirection: 'column',
          gap: 3,
          fontSize: 11,
        }}
      >
        <div><strong>Evaluated Jobs:</strong> {schedule.summary.totalJobCount}</div>
        <div><strong>Envelope R-Values:</strong> Wall R-{schedule.insulationSummary.wallRValue} · Attic R-{schedule.insulationSummary.atticRValue}</div>
        <div><strong>Estimated Total:</strong> ${bom.grandTotalUsd.toLocaleString(undefined, { minimumFractionDigits: 2 })} ({bom.totalLaborHours} hrs)</div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 6 }}>
        <button
          type="button"
          onClick={() => {
            setActiveTab('bom')
            openEditorView(SURFACES_SCHEDULE_VIEW_ID, { beside: true })
          }}
          style={{ ...selectStyle, cursor: 'pointer', fontWeight: 600 }}
        >
          Schedule &amp; BOM
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('cutaway')
            openEditorView(SURFACES_SCHEDULE_VIEW_ID, { beside: true })
          }}
          style={{ ...selectStyle, cursor: 'pointer' }}
        >
          3D Cutaway
        </button>
        <button
          type="button"
          onClick={clearSurfaces}
          style={{ ...selectStyle, cursor: 'pointer', width: 'auto', color: '#f87171' }}
        >
          Clear
        </button>
      </div>

      {statusMsg && <div style={{ fontSize: 11, opacity: 0.85 }}>{statusMsg}</div>}
    </div>
  )
}
