'use client'

/**
 * Full-pane EditorHostView for `krusch:surfaces` (`krusch:surfaces:schedule`).
 * Tabs: Room Finish Schedule, Interactive Job Material Recipes & Builder, Exterior/Roof/Insulation,
 * Granite & Marble Slabs, Code Audit, Priced BOM + CSV Export, and 3D Multi-Layer Assembly Cutaway.
 */

import { runAsSingleSceneHistoryStep } from '@pascal-app/core'
import { useScene, useViewer } from '@pascal-app/editor'
import { useMemo, useState } from 'react'
import { surfacesAgentOperations } from '../agent-operations'
import { auditSceneSurfaces } from '../surfaces/audit'
import { listMaterialSkus } from '../surfaces/catalog'
import { buildSurfacesBom, formatSurfacesBomCsv } from '../surfaces/pricing'
import {
  type MaterialDriver,
  type MaterialRole,
  type MaterialRule,
  type SurfaceJobRecipe,
  evaluateSurfaceJob,
  listSurfaceRecipes,
} from '../surfaces/recipes'
import { buildSurfacesSchedule } from '../surfaces/schedule'
import {
  type ClimateZone,
  DOMAIN_LABELS,
  type RoofingKind,
  type SceneNodeLike,
  type SheathingKind,
  type SidingKind,
  type SurfaceDomain,
} from '../surfaces/tables'
import SurfacesCutawayView from './assembly-cutaway-view'
import { type SurfacesScheduleTab, useSurfacesUi } from './store'
import { activeLevelOf, resolveBuildingId } from './surfaces-panel'

const FORBIDDEN_PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

const TABS: ReadonlyArray<{ id: SurfacesScheduleTab; label: string }> = [
  { id: 'rooms', label: 'Room Finish Schedule' },
  { id: 'recipes', label: 'Job Material Recipes' },
  { id: 'envelope', label: 'Envelope, Roof & Insulation' },
  { id: 'stone-slabs', label: 'Granite & Marble Slabs' },
  { id: 'audit', label: 'Code Audit' },
  { id: 'bom', label: 'Priced BOM & CSV' },
  { id: 'cutaway', label: '3D Assembly Cutaway' },
]

const DRIVERS: readonly MaterialDriver[] = [
  'net-area-sqft',
  'gross-area-sqft',
  'pitched-roof-sqft',
  'perimeter-lf',
  'opening-count',
  'opening-perimeter-lf',
  'door-count',
  'corner-count',
  'edge-lf',
  'cutout-count',
  'eave-lf',
  'rake-lf',
  'ridge-lf',
  'ridge-hip-lf',
  'valley-lf',
  'wall-flashing-lf',
  'roof-penetration-count',
  'eave-bay-count',
  'exterior-box-count',
  'overhang-edge-lf',
  'parent-rule-qty',
  'fixed',
]

const inputStyle = {
  padding: '5px 7px',
  borderRadius: 6,
  background: 'var(--bg-secondary, rgba(255,255,255,0.06))',
  border: '1px solid var(--border, rgba(255,255,255,0.16))',
  color: 'inherit',
  fontSize: 11,
} as const

export default function SurfacesScheduleView() {
  const nodes = useScene((s) => s.nodes)
  const createNodes = useScene((s) => s.createNodes)
  const updateNodes = useScene((s) => s.updateNodes)
  const selectedLevelId = useViewer((s) => s.selection.levelId)
  const selectedBuildingId = useViewer((s) => s.selection.buildingId)

  const record = nodes as unknown as Readonly<Record<string, SceneNodeLike>>
  const climateZone = useSurfacesUi((s) => s.climateZone)
  const activeTab = useSurfacesUi((s) => s.activeTab)
  const setActiveTab = useSurfacesUi((s) => s.setActiveTab)
  const cutawayPreset = useSurfacesUi((s) => s.cutawayPreset)
  const setCutawayPreset = useSurfacesUi((s) => s.setCutawayPreset)
  const exteriorSiding = useSurfacesUi((s) => s.exteriorSiding)
  const exteriorSheathing = useSurfacesUi((s) => s.exteriorSheathing)
  const roofMaterial = useSurfacesUi((s) => s.roofMaterial)

  const [domainFilter, setDomainFilter] = useState<SurfaceDomain | 'all'>('all')
  const [sandboxSqft, setSandboxSqft] = useState(400)
  const [sandboxPerimLf, setSandboxPerimLf] = useState(80)
  const [sandboxOpenings, setSandboxOpenings] = useState(4)
  const [selectedRecipeId, setSelectedRecipeId] = useState<string>('drywall:standard-interior')

  // Custom recipe builder state (each draft rule carries a stable `_rowKey` so editing `rule.id` never drops focus)
  type DraftRuleRow = MaterialRule & { readonly _rowKey: string }
  const [newRecipeId, setNewRecipeId] = useState('custom:my-job')
  const [newRecipeLabel, setNewRecipeLabel] = useState('Custom Architectural Surface Job')
  const [newRecipeDomain, setNewRecipeDomain] = useState<SurfaceDomain>('paint')
  const [newRecipeWaste, setNewRecipeWaste] = useState(10)
  const [nextRowSeq, setNextRowSeq] = useState(2)
  const [draftRules, setDraftRules] = useState<DraftRuleRow[]>([
    { _rowKey: 'row_1', id: 'primary', skuId: 'pt-limewash', role: 'primary', driver: 'net-area-sqft', factor: 1, applyWaste: true },
  ])
  const [recipeStatus, setRecipeStatus] = useState<string | null>(null)

  const targetLevelId = activeLevelOf(nodes, selectedLevelId, selectedBuildingId)
  const targetBuildingId = targetLevelId
    ? resolveBuildingId(record, targetLevelId)
    : selectedBuildingId && record[selectedBuildingId]?.type === 'building'
      ? selectedBuildingId
      : '__default__'

  const hasAnySceneAssembly = useMemo(
    () => Object.values(record).some((n) => Boolean(n && typeof n.type === 'string' && n.type === 'surfaces:assembly')),
    [record],
  )
  const sceneAssembly = useMemo(() => {
    const allAsm = Object.values(record).filter(
      (n): n is SceneNodeLike => Boolean(n && typeof n.type === 'string' && n.type === 'surfaces:assembly'),
    )
    return (
      (targetLevelId ? allAsm.find((a) => a.parentId === targetLevelId) : undefined) ??
      allAsm.find((a) => resolveBuildingId(record, a.parentId) === targetBuildingId) ??
      (targetBuildingId === '__default__' ? allAsm[0] : allAsm.find((a) => resolveBuildingId(record, a.parentId) === '__default__'))
    )
  }, [record, targetLevelId, targetBuildingId])
  const effectiveClimateZone: ClimateZone =
    (sceneAssembly?.climateZone as ClimateZone | undefined) ?? climateZone

  const schedule = useMemo(
    () => buildSurfacesSchedule(record, hasAnySceneAssembly ? {} : { climateZone: effectiveClimateZone }),
    [record, hasAnySceneAssembly, effectiveClimateZone],
  )
  const bom = useMemo(
    () => buildSurfacesBom(record, { ...(hasAnySceneAssembly ? {} : { climateZone: effectiveClimateZone }), schedule }),
    [record, hasAnySceneAssembly, effectiveClimateZone, schedule],
  )
  const audit = useMemo(
    () => auditSceneSurfaces(record, hasAnySceneAssembly ? {} : { climateZone: effectiveClimateZone }),
    [record, hasAnySceneAssembly, effectiveClimateZone],
  )
  const allSkus = useMemo(() => listMaterialSkus(), [])

  const recipes = useMemo(() => {
    const custom = Object.create(null) as Record<string, SurfaceJobRecipe>
    for (const n of Object.values(record)) {
      if (!n || typeof n.type !== 'string') continue
      if (n.type === 'surfaces:assembly' && n.customRecipes && typeof n.customRecipes === 'object') {
        for (const [k, rawVal] of Object.entries(n.customRecipes as Record<string, unknown>)) {
          if (FORBIDDEN_PROTO_KEYS.has(k)) continue
          const v = rawVal as Partial<SurfaceJobRecipe> | null | undefined
          if (
            v &&
            typeof v === 'object' &&
            typeof v.id === 'string' &&
            !FORBIDDEN_PROTO_KEYS.has(v.id) &&
            Array.isArray(v.rules)
          ) {
            custom[k] = v as SurfaceJobRecipe
          }
        }
      }
    }
    return listSurfaceRecipes(domainFilter === 'all' ? undefined : domainFilter, custom)
  }, [record, domainFilter])

  const selectedRecipe = useMemo(
    () => recipes.find((r) => r.id === selectedRecipeId) ?? recipes[0],
    [recipes, selectedRecipeId],
  )

  const sandboxEval = useMemo(() => {
    if (!selectedRecipe) return null
    return evaluateSurfaceJob({
      recipe: selectedRecipe,
      metrics: {
        netAreaSqft: sandboxSqft,
        grossAreaSqft: sandboxSqft,
        pitchedRoofSqft: sandboxSqft,
        perimeterLf: sandboxPerimLf,
        openingCount: sandboxOpenings,
        openingPerimeterLf: sandboxOpenings * 16,
        doorCount: Math.max(1, Math.floor(sandboxOpenings / 2)),
        cornerCount: 4,
        edgeLf: Math.round(sandboxSqft / 2.2),
        cutoutCount: 2,
        eaveLf: sandboxPerimLf,
        rakeLf: Math.round(sandboxPerimLf * 0.5),
        ridgeLf: Math.round(sandboxPerimLf * 0.25),
        ridgeHipLf: Math.round(sandboxPerimLf * 0.5),
        valleyLf: Math.round(sandboxPerimLf * 0.15),
        wallFlashingLf: Math.round(sandboxPerimLf * 0.1),
        roofPenetrationCount: 2,
        eaveBayCount: 16,
        exteriorBoxCount: Math.max(2, Math.round(sandboxPerimLf / 12)),
        overhangEdgeLf: Math.round(sandboxSqft / 6),
      },
      ctx: {
        finishLevel: 4,
        finishCompoundMult: 1,
        finishTapeMult: 1,
        coats: 2,
        layers: 1,
        includePrimer: true,
        wetArea: true,
        substrateWood: true,
        requiresIceShield: true,
        installMethod: 'nail-down',
      },
    })
  }, [selectedRecipe, sandboxSqft, sandboxPerimLf, sandboxOpenings])

  const resolvedDraftIds = useMemo(() => {
    const usedIds = new Set<string>()
    return draftRules.map((r, idx) => {
      const base = r.id.trim() || `mat_${idx + 1}`
      let candidate = base
      let suffix = 2
      while (usedIds.has(candidate)) {
        candidate = `${base}_${suffix}`
        suffix += 1
      }
      usedIds.add(candidate)
      return candidate
    })
  }, [draftRules])

  const saveCustomRecipe = () => {
    const cleanId = newRecipeId.trim()
    if (!cleanId) {
      setRecipeStatus('Error: Recipe ID is required.')
      return
    }
    if (['__proto__', 'constructor', 'prototype'].includes(cleanId)) {
      setRecipeStatus(`Error: Reserved recipe ID "${cleanId}" is not allowed.`)
      return
    }
    if (draftRules.length === 0) {
      setRecipeStatus('Error: Add at least one material rule before saving.')
      return
    }
    const invalidFactorRule = draftRules.find(
      (r) => typeof r.factor !== 'number' || !Number.isFinite(r.factor) || r.factor <= 0,
    )
    if (invalidFactorRule) {
      setRecipeStatus(
        `Error: Material rule "${invalidFactorRule.id.trim() || 'unnamed'}" must have a positive factor (> 0).`,
      )
      return
    }
    const resolvedIds = resolvedDraftIds
    const sanitizedRules: MaterialRule[] = draftRules.map(({ _rowKey: _ignored, ...r }, idx) => {
      const rawParent = r.driver === 'parent-rule-qty' ? r.parentRuleId?.trim() : undefined
      const parentIdx = rawParent
        ? resolvedIds.findIndex((candId, j) => j < idx && (candId === rawParent || draftRules[j]!.id.trim() === rawParent))
        : -1
      const validParent = parentIdx >= 0 ? resolvedIds[parentIdx] : undefined
      return {
        ...r,
        id: resolvedIds[idx]!,
        parentRuleId: validParent,
        factor: r.factor,
      }
    })
    const missingParent = sanitizedRules.find((r) => r.driver === 'parent-rule-qty' && !r.parentRuleId)
    if (missingParent) {
      setRecipeStatus(`Error: Select a prior parent rule for "${missingParent.id}" before saving.`)
      return
    }
    try {
      const outcome = surfacesAgentOperations.surfaces_define_recipe(
        nodes,
        {
          levelId: targetLevelId ?? undefined,
          recipeId: cleanId,
          domain: newRecipeDomain,
          label: newRecipeLabel.trim() || cleanId,
          defaultWastePct: Math.max(0, Math.min(50, Number.isFinite(newRecipeWaste) ? newRecipeWaste : 10)),
          rules: sanitizedRules,
        },
        { activeLevelId: targetLevelId },
      )
      runAsSingleSceneHistoryStep(useScene, () => {
        if (outcome.changes.create?.length) createNodes(outcome.changes.create as never)
        if (outcome.changes.update?.length) {
          updateNodes(outcome.changes.update.map((u) => ({ id: u.id, data: u.patch })) as never)
        }
      })
      if (domainFilter !== 'all' && domainFilter !== newRecipeDomain) {
        setDomainFilter(newRecipeDomain)
      }
      setSelectedRecipeId(outcome.result.recipeId)
      setRecipeStatus(`Saved recipe "${outcome.result.recipeId}" (${outcome.result.ruleCount} material rule(s)) to scene.`)
    } catch (err) {
      setRecipeStatus(`Error: ${err instanceof Error ? err.message : 'Unable to save custom recipe.'}`)
    }
  }

  const downloadBomCsv = () => {
    const csv = formatSurfacesBomCsv(bom)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    try {
      const a = document.createElement('a')
      a.href = url
      a.download = 'pascal-surfaces-bom.csv'
      a.click()
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    }
  }

  return (
    <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12, fontSize: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 16 }}>Surfaces, Finishes &amp; Insulation Schedule</h2>
          <div style={{ opacity: 0.75, fontSize: 11 }}>
            IECC Zone {schedule.climateZone} · {schedule.summary.totalJobCount} Active Surface Jobs · $
            {bom.grandTotalUsd.toLocaleString(undefined, { minimumFractionDigits: 2 })} Total ({bom.totalLaborHours} hrs)
          </div>
        </div>
        <button
          type="button"
          onClick={downloadBomCsv}
          style={{
            padding: '6px 12px',
            borderRadius: 6,
            background: '#0284c7',
            color: '#fff',
            border: 'none',
            cursor: 'pointer',
            fontWeight: 600,
          }}
        >
          Export BOM CSV
        </button>
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', borderBottom: '1px solid var(--border, rgba(255,255,255,0.12))', paddingBottom: 8 }}>
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            style={{
              padding: '5px 10px',
              borderRadius: 6,
              border: '1px solid var(--border, rgba(255,255,255,0.16))',
              background: activeTab === t.id ? '#0284c7' : 'transparent',
              color: activeTab === t.id ? '#fff' : 'inherit',
              cursor: 'pointer',
              fontSize: 12,
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'rooms' && (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(255,255,255,0.15)' }}>
              <th style={{ padding: 6 }}>Room</th>
              <th style={{ padding: 6 }}>Floor (sf)</th>
              <th style={{ padding: 6 }}>Net Wall (sf)</th>
              <th style={{ padding: 6 }}>Drywall</th>
              <th style={{ padding: 6 }}>Paint</th>
              <th style={{ padding: 6 }}>Flooring / Tile</th>
              <th style={{ padding: 6 }}>Ceiling</th>
            </tr>
          </thead>
          <tbody>
            {schedule.roomSchedule.map((r) => (
              <tr key={r.roomId} style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                <td style={{ padding: 6 }}>{r.roomName} ({r.roomKind})</td>
                <td style={{ padding: 6 }}>{r.floorAreaSqft}</td>
                <td style={{ padding: 6 }}>{r.wallNetSqft}</td>
                <td style={{ padding: 6 }}>{r.drywallSpec}</td>
                <td style={{ padding: 6 }}>{r.paintSpec}</td>
                <td style={{ padding: 6 }}>{r.floorSpec}</td>
                <td style={{ padding: 6 }}>{r.ceilingSpec}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {activeTab === 'recipes' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setDomainFilter('all')}
              style={{ ...inputStyle, cursor: 'pointer', background: domainFilter === 'all' ? '#0284c7' : 'transparent', color: domainFilter === 'all' ? '#fff' : 'inherit' }}
            >
              All Domains
            </button>
            {(Object.keys(DOMAIN_LABELS) as SurfaceDomain[]).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDomainFilter(d)}
                style={{ ...inputStyle, cursor: 'pointer', background: domainFilter === d ? '#0284c7' : 'transparent', color: domainFilter === d ? '#fff' : 'inherit' }}
              >
                {DOMAIN_LABELS[d]}
              </button>
            ))}
          </div>

          {/* Live Sandbox Calculator for selected Recipe */}
          {selectedRecipe && sandboxEval && (
            <div style={{ padding: 10, borderRadius: 8, border: '1px solid #0284c7', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                <strong>Live Recipe Sandbox: {selectedRecipe.label}</strong>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 11 }}>
                  <label>SqFt <input type="number" value={sandboxSqft} onChange={(e) => setSandboxSqft(Number(e.target.value) || 0)} style={{ ...inputStyle, width: 64 }} /></label>
                  <label>Perim LF <input type="number" value={sandboxPerimLf} onChange={(e) => setSandboxPerimLf(Number(e.target.value) || 0)} style={{ ...inputStyle, width: 58 }} /></label>
                  <label>Openings <input type="number" value={sandboxOpenings} onChange={(e) => setSandboxOpenings(Number(e.target.value) || 0)} style={{ ...inputStyle, width: 48 }} /></label>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 6 }}>
                {sandboxEval.lines.map((l) => (
                  <div key={l.ruleId} style={{ padding: 6, borderRadius: 6, border: '1px solid rgba(255,255,255,0.12)', fontSize: 11 }}>
                    <div style={{ fontWeight: 600 }}>{l.label}</div>
                    <div>{l.quantity} {l.unit} · ${l.materialUsd.toFixed(2)} mat · ${l.totalUsd.toFixed(2)} total</div>
                    <div style={{ opacity: 0.7, fontSize: 10 }}>{l.formulaNote}</div>
                  </div>
                ))}
              </div>
              <div style={{ fontSize: 11, fontWeight: 600 }}>
                Job Total: ${sandboxEval.totalUsd.toFixed(2)} (${sandboxEval.totalMaterialUsd.toFixed(2)} material + {sandboxEval.totalLaborHours} hrs labor)
              </div>
            </div>
          )}

          {/* Custom Job Recipe Builder */}
          <div style={{ padding: 10, borderRadius: 8, border: '1px solid rgba(255,255,255,0.16)', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <strong>Define Custom Job Material Recipe</strong>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.5fr 1fr 80px', gap: 6 }}>
              <input value={newRecipeId} onChange={(e) => setNewRecipeId(e.target.value)} placeholder="custom:my-job" style={inputStyle} />
              <input value={newRecipeLabel} onChange={(e) => setNewRecipeLabel(e.target.value)} placeholder="Recipe Label" style={inputStyle} />
              <select value={newRecipeDomain} onChange={(e) => setNewRecipeDomain(e.target.value as SurfaceDomain)} style={inputStyle}>
                {(Object.keys(DOMAIN_LABELS) as SurfaceDomain[]).map((d) => (
                  <option key={d} value={d}>{DOMAIN_LABELS[d]}</option>
                ))}
              </select>
              <input
                type="number"
                min={0}
                max={50}
                value={newRecipeWaste}
                onChange={(e) => {
                  const v = e.target.valueAsNumber
                  setNewRecipeWaste(Number.isFinite(v) ? Math.max(0, Math.min(50, v)) : 0)
                }}
                title="Waste %"
                style={inputStyle}
              />
            </div>
            {draftRules.map((rule, idx) => {
              const parentCandidates = draftRules
                .map((other, j) => ({ rowKey: other._rowKey, resolvedId: resolvedDraftIds[j]!, idx: j }))
                .filter((item) => item.idx < idx)
              return (
              <div key={rule._rowKey} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '100px 1.6fr 1fr 70px auto 60px', gap: 6, alignItems: 'center' }}>
                <input
                  value={rule.id}
                  onChange={(e) => {
                    const prevId = rule.id
                    const nextId = e.target.value
                    setDraftRules((rs) =>
                      rs.map((r, i) => {
                        if (i === idx) return { ...r, id: nextId }
                        if (i > idx && r.driver === 'parent-rule-qty' && r.parentRuleId === prevId) {
                          return { ...r, parentRuleId: nextId || undefined }
                        }
                        return r
                      }),
                    )
                  }}
                  style={inputStyle}
                />
                <select
                  value={rule.skuId}
                  onChange={(e) => setDraftRules((rs) => rs.map((r, i) => (i === idx ? { ...r, skuId: e.target.value } : r)))}
                  style={inputStyle}
                >
                  {allSkus.map((s) => (
                    <option key={s.id} value={s.id}>{s.label} ({s.unit})</option>
                  ))}
                </select>
                <select
                  value={rule.driver}
                  onChange={(e) => {
                    const nextDriver = e.target.value as MaterialDriver
                    setDraftRules((rs) =>
                      rs.map((r, i) =>
                        i === idx
                          ? {
                              ...r,
                              driver: nextDriver,
                              parentRuleId:
                                nextDriver === 'parent-rule-qty'
                                  ? (r.parentRuleId ?? parentCandidates[0]?.resolvedId)
                                  : undefined,
                            }
                          : r,
                      ),
                    )
                  }}
                  style={inputStyle}
                >
                  {DRIVERS.map((dr) => <option key={dr} value={dr}>{dr}</option>)}
                </select>
                <input
                  type="number"
                  step="0.1"
                  min="0.01"
                  value={rule.factor ?? 1}
                  onChange={(e) => {
                    const n = e.target.valueAsNumber
                    setDraftRules((rs) => rs.map((r, i) => (i === idx ? { ...r, factor: Number.isFinite(n) ? n : 0 } : r)))
                  }}
                  style={inputStyle}
                />
                <label
                  style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, whiteSpace: 'nowrap', cursor: 'pointer' }}
                  title="Apply recipe waste %"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(rule.applyWaste)}
                    onChange={(e) =>
                      setDraftRules((rs) =>
                        rs.map((r, i) => (i === idx ? { ...r, applyWaste: e.target.checked } : r)),
                      )
                    }
                  />
                  <span>Waste</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const deletedId = rule.id
                    setDraftRules((rs) =>
                      rs
                        .filter((_, i) => i !== idx)
                        .map((r) =>
                          r.driver === 'parent-rule-qty' && r.parentRuleId === deletedId
                            ? { ...r, parentRuleId: undefined }
                            : r,
                        ),
                    )
                  }}
                  style={{ ...inputStyle, cursor: 'pointer', color: '#f87171' }}
                >
                  Del
                </button>
              </div>
              {rule.driver === 'parent-rule-qty' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, paddingLeft: 106 }}>
                  <span style={{ opacity: 0.75, fontSize: 11 }}>Parent Rule:</span>
                  <select
                    value={rule.parentRuleId ?? ''}
                    onChange={(e) =>
                      setDraftRules((rs) =>
                        rs.map((r, i) => (i === idx ? { ...r, parentRuleId: e.target.value || undefined } : r)),
                      )
                    }
                    style={{ ...inputStyle, flex: 1 }}
                  >
                    <option value="">-- select parent rule --</option>
                    {parentCandidates.map((cand) => (
                      <option key={cand.rowKey} value={cand.resolvedId}>{cand.resolvedId}</option>
                    ))}
                  </select>
                </div>
              )}
              </div>
              )
            })}
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                onClick={() => {
                  const seq = nextRowSeq
                  setNextRowSeq((n) => n + 1)
                  setDraftRules((rs) => [
                    ...rs,
                    {
                      _rowKey: `row_${seq}`,
                      id: `mat_${seq}`,
                      skuId: allSkus[0]?.id ?? 'pt-primer-pva',
                      role: 'primary' as MaterialRole,
                      driver: 'net-area-sqft',
                      factor: 1,
                      applyWaste: true,
                    },
                  ])
                }}
                style={{ ...inputStyle, cursor: 'pointer' }}
              >
                + Add Material Rule
              </button>
              <button
                type="button"
                onClick={saveCustomRecipe}
                style={{ ...inputStyle, cursor: 'pointer', background: '#0284c7', color: '#fff', border: 'none', fontWeight: 600 }}
              >
                Save Recipe to Scene
              </button>
            </div>
            {recipeStatus && (
              <div style={{ fontSize: 11, color: recipeStatus.startsWith('Error:') ? '#f87171' : '#4ade80' }}>
                {recipeStatus}
              </div>
            )}
          </div>

          {recipes.map((rec) => (
            <div
              key={rec.id}
              onClick={() => setSelectedRecipeId(rec.id)}
              style={{
                padding: 10,
                borderRadius: 8,
                cursor: 'pointer',
                border: `1px solid ${selectedRecipe?.id === rec.id ? '#0284c7' : 'rgba(255,255,255,0.14)'}`,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600 }}>
                <span>{rec.label}</span>
                <span style={{ opacity: 0.7 }}>{rec.id} · {rec.defaultWastePct}% waste</span>
              </div>
              <div style={{ opacity: 0.8, fontSize: 11, margin: '4px 0' }}>{rec.description}</div>
              <div style={{ fontSize: 11, opacity: 0.85 }}>
                <strong>Required Materials ({rec.rules.length}):</strong>{' '}
                {rec.rules.map((r) => `${r.id} [${r.driver}]`).join(' · ')}
              </div>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'envelope' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ padding: 10, borderRadius: 8, border: '1px solid rgba(255,255,255,0.14)' }}>
            <strong>IECC Thermal &amp; Insulation Envelope (Zone {schedule.insulationSummary.climateZone})</strong>
            <div style={{ marginTop: 4 }}>
              Wall: {schedule.insulationSummary.wallInsulationKind} (R-{schedule.insulationSummary.wallRValue}) ·
              Attic: {schedule.insulationSummary.atticInsulationKind} (R-{schedule.insulationSummary.atticRValue}) ·
              Vapor Control: {schedule.insulationSummary.vaporBarrier}
            </div>
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(255,255,255,0.15)' }}>
                <th style={{ padding: 6 }}>Roof Plane</th>
                <th style={{ padding: 6 }}>Type / Pitch</th>
                <th style={{ padding: 6 }}>Material</th>
                <th style={{ padding: 6 }}>Pitched SqFt</th>
                <th style={{ padding: 6 }}>Squares</th>
                <th style={{ padding: 6 }}>Est. Total</th>
              </tr>
            </thead>
            <tbody>
              {schedule.roofSchedule.map((rf) => (
                <tr key={rf.nodeId} style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                  <td style={{ padding: 6 }}>{rf.name}</td>
                  <td style={{ padding: 6 }}>{rf.roofType} ({rf.riseOver12}:12)</td>
                  <td style={{ padding: 6 }}>{rf.roofingKind}</td>
                  <td style={{ padding: 6 }}>{rf.pitchedAreaSqft}</td>
                  <td style={{ padding: 6 }}>{rf.squares}</td>
                  <td style={{ padding: 6 }}>${rf.totalUsd.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {schedule.siteGradeSchedule.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <strong>Sloped Site Grading &amp; Drainage Schedule (IRC R401.3)</strong>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(255,255,255,0.15)' }}>
                    <th style={{ padding: 6 }}>Site Grade</th>
                    <th style={{ padding: 6 }}>Surface Kind</th>
                    <th style={{ padding: 6 }}>Plan SqFt</th>
                    <th style={{ padding: 6 }}>Sloped SqFt</th>
                    <th style={{ padding: 6 }}>Slope %</th>
                    <th style={{ padding: 6 }}>Earth Vol (cu yd)</th>
                    <th style={{ padding: 6 }}>Est. Total</th>
                  </tr>
                </thead>
                <tbody>
                  {schedule.siteGradeSchedule.map((sg) => (
                    <tr key={sg.nodeId} style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                      <td style={{ padding: 6 }}>{sg.name}</td>
                      <td style={{ padding: 6 }}>{sg.surfaceKind}</td>
                      <td style={{ padding: 6 }}>{sg.planAreaSqft}</td>
                      <td style={{ padding: 6 }}>{sg.slopedAreaSqft}</td>
                      <td style={{ padding: 6 }}>{sg.effectiveSlopePct}% (max {sg.maxLocalSlopePct}%)</td>
                      <td style={{ padding: 6 }}>{sg.earthVolumeCuYd}</td>
                      <td style={{ padding: 6 }}>${sg.totalUsd.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === 'stone-slabs' && (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(255,255,255,0.15)' }}>
              <th style={{ padding: 6 }}>Surface</th>
              <th style={{ padding: 6 }}>Stone Type</th>
              <th style={{ padding: 6 }}>Net SqFt</th>
              <th style={{ padding: 6 }}>Gross SqFt</th>
              <th style={{ padding: 6 }}>Raw Slabs</th>
              <th style={{ padding: 6 }}>Edge LF</th>
              <th style={{ padding: 6 }}>Cutouts</th>
              <th style={{ padding: 6 }}>Est. Total</th>
            </tr>
          </thead>
          <tbody>
            {schedule.counterSchedule.map((c) => (
              <tr key={c.nodeId} style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                <td style={{ padding: 6 }}>{c.name} ({c.roomName})</td>
                <td style={{ padding: 6 }}>{c.slabKind} ({c.thicknessCm}cm)</td>
                <td style={{ padding: 6 }}>{c.netAreaSqft}</td>
                <td style={{ padding: 6 }}>{c.grossSlabSqft}</td>
                <td style={{ padding: 6 }}>{c.rawSlabsNeeded}</td>
                <td style={{ padding: 6 }}>{c.edgeLf}</td>
                <td style={{ padding: 6 }}>{c.cutoutCount}</td>
                <td style={{ padding: 6 }}>${c.totalUsd.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {activeTab === 'audit' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {audit.findings.length === 0 ? (
            <div style={{ padding: 12, borderRadius: 8, background: 'rgba(34,197,94,0.15)', color: '#4ade80' }}>
              All IRC, GA-214, IECC, TCNA, NWFA, NSI &amp; SSPC surface compliance checks PASSED (0 errors).
            </div>
          ) : (
            audit.findings.map((f) => (
              <div
                key={f.id}
                style={{
                  padding: 10,
                  borderRadius: 8,
                  border: `1px solid ${f.severity === 'error' ? '#ef4444' : f.severity === 'warning' ? '#f59e0b' : '#38bdf8'}`,
                }}
              >
                <div style={{ fontWeight: 600 }}>
                  [{f.severity.toUpperCase()}] {f.title} ({f.codeRef})
                </div>
                <div style={{ opacity: 0.85, marginTop: 3 }}>{f.message}</div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'bom' && (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(255,255,255,0.15)' }}>
              <th style={{ padding: 6 }}>Domain</th>
              <th style={{ padding: 6 }}>Item</th>
              <th style={{ padding: 6 }}>Qty</th>
              <th style={{ padding: 6 }}>Unit</th>
              <th style={{ padding: 6 }}>Material $</th>
              <th style={{ padding: 6 }}>Labor Hrs</th>
              <th style={{ padding: 6 }}>Total $</th>
            </tr>
          </thead>
          <tbody>
            {bom.lines.map((l) => (
              <tr key={`${l.skuId}-${l.unitMaterialUsd}`} style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                <td style={{ padding: 6 }}>{l.domainLabel}</td>
                <td style={{ padding: 6 }}>{l.item}</td>
                <td style={{ padding: 6 }}>{l.quantity}</td>
                <td style={{ padding: 6 }}>{l.unit}</td>
                <td style={{ padding: 6 }}>${l.materialUsd.toFixed(2)}</td>
                <td style={{ padding: 6 }}>{l.laborHours.toFixed(2)}</td>
                <td style={{ padding: 6 }}>${l.totalUsd.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {activeTab === 'cutaway' && (
        <SurfacesCutawayView
          preset={cutawayPreset}
          sidingKind={(sceneAssembly?.exteriorSiding as SidingKind | undefined) ?? exteriorSiding}
          sheathingKind={
            cutawayPreset === 'exterior-wall' || cutawayPreset === 'stone-veneer-wall'
              ? ((sceneAssembly?.exteriorSheathing as SheathingKind | undefined) ?? exteriorSheathing)
              : undefined
          }
          insulationKind={
            cutawayPreset === 'roof-attic-stack'
              ? schedule.insulationSummary.atticInsulationKind
              : cutawayPreset === 'exterior-wall' || cutawayPreset === 'stone-veneer-wall'
                ? schedule.insulationSummary.wallInsulationKind
                : undefined
          }
          roofingKind={(sceneAssembly?.roofMaterial as RoofingKind | undefined) ?? roofMaterial}
          onChangePreset={setCutawayPreset}
        />
      )}
    </div>
  )
}
