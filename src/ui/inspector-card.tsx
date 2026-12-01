'use client'

/**
 * InspectorExtension card for `surfaces:*` nodes:
 * Shows live code compliance status and the exact resolved Job Material Recipe line items
 * computed for the selected node.
 */

import type { AnyNode } from '@pascal-app/core'
import { openEditorView, useScene } from '@pascal-app/editor'
import { useMemo } from 'react'
import { auditSceneSurfaces } from '../surfaces/audit'
import { buildSurfacesSchedule } from '../surfaces/schedule'
import type { ClimateZone, SceneNodeLike } from '../surfaces/tables'
import { useSurfacesUi } from './store'
import { SURFACES_SCHEDULE_VIEW_ID } from './surfaces-panel'

export default function SurfacesInspectorCard({ node }: { node?: AnyNode }) {
  const nodes = useScene((s) => s.nodes) as unknown as Readonly<Record<string, SceneNodeLike>>
  const uiClimateZone = useSurfacesUi((s) => s.climateZone)
  const setActiveTab = useSurfacesUi((s) => s.setActiveTab)

  const raw = node as unknown as SceneNodeLike | undefined
  // Temporarily treat the inspected node as present & visible so hidden/peeled/SSR nodes always display live audit findings & job costs
  const effectiveNodes = useMemo(() => {
    if (!raw) return nodes
    if (nodes[raw.id] && raw.visible !== false) return nodes
    return {
      ...nodes,
      [raw.id]: { ...raw, visible: true },
    }
  }, [nodes, raw])
  const sceneAssembly = useMemo(() => {
    const allAsm = Object.values(effectiveNodes).filter((n) => n.type === 'surfaces:assembly')
    const nodeLevelId = raw?.parentId
    return (nodeLevelId ? allAsm.find((n) => n.parentId === nodeLevelId) : undefined) ?? allAsm[0]
  }, [effectiveNodes, raw?.parentId])
  const effectiveClimateZone: ClimateZone =
    (sceneAssembly?.climateZone as ClimateZone | undefined) ?? uiClimateZone

  const audit = useMemo(
    () => auditSceneSurfaces(effectiveNodes, { climateZone: effectiveClimateZone }),
    [effectiveNodes, effectiveClimateZone],
  )
  const schedule = useMemo(
    () => buildSurfacesSchedule(effectiveNodes, { climateZone: effectiveClimateZone }),
    [effectiveNodes, effectiveClimateZone],
  )

  if (!raw) return null
  const isHiddenNode = raw.visible === false

  const nodeFindings = audit.findings.filter((f) => f.nodeIds.includes(raw.id))
  const nodeJobs = schedule.evaluatedJobs.filter((j) => j.nodeId === raw.id)
  const siteGradeRow =
    raw.type === 'surfaces:site-grade'
      ? schedule.siteGradeSchedule.find((r) => r.nodeId === raw.id)
      : undefined
  const errorCount = nodeFindings.filter((f) => f.severity === 'error').length
  const warningCount = nodeFindings.filter((f) => f.severity === 'warning').length
  const hasError = errorCount > 0
  const hasWarning = warningCount > 0

  const badgeBg = hasError
    ? 'rgba(239,68,68,0.18)'
    : hasWarning
      ? 'rgba(245,158,11,0.18)'
      : 'rgba(34,197,94,0.15)'
  const badgeBorder = hasError ? '#ef4444' : hasWarning ? '#f59e0b' : '#22c55e'
  const badgeText = hasError
    ? `NOT TO CODE (${errorCount} error(s)${hasWarning ? `, ${warningCount} warning(s)` : ''})`
    : hasWarning
      ? `COMPLIANT WITH ${warningCount} WARNING(S)`
      : 'IRC / GA-214 / TCNA COMPLIANT'

  return (
    <div style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
      <div
        style={{
          padding: '6px 8px',
          borderRadius: 6,
          background: badgeBg,
          border: `1px solid ${badgeBorder}`,
          fontWeight: 600,
          fontSize: 11,
        }}
      >
        {badgeText}
        {isHiddenNode ? ' · Hidden Layer' : ''}
      </div>

      {nodeFindings.map((f) => (
        <div key={f.id} style={{ fontSize: 11, opacity: 0.9 }}>
          <strong>{f.codeRef}:</strong> {f.title}
        </div>
      ))}

      {raw.type === 'surfaces:site-grade' && siteGradeRow && (
        <div
          style={{
            padding: 8,
            borderRadius: 6,
            border: '1px solid rgba(255,255,255,0.12)',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          <div style={{ fontWeight: 600, fontSize: 11 }}>
            {siteGradeRow.name} (${siteGradeRow.totalUsd.toFixed(2)})
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, opacity: 0.85 }}>
            <span>Sloped Area</span>
            <span>{siteGradeRow.slopedAreaSqft.toFixed(1)} sqft</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, opacity: 0.85 }}>
            <span>Earthwork Volume</span>
            <span>{siteGradeRow.earthVolumeCuYd.toFixed(2)} cu yd</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, opacity: 0.85 }}>
            <span>Slope (Effective / Max)</span>
            <span>
              {siteGradeRow.effectiveSlopePct.toFixed(1)}% / {siteGradeRow.maxLocalSlopePct.toFixed(1)}%
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, opacity: 0.85 }}>
            <span>Estimated Cost</span>
            <span>${siteGradeRow.totalUsd.toFixed(2)}</span>
          </div>
        </div>
      )}

      {nodeJobs.map((entry, idx) => (
        <div
          key={`${entry.nodeId}-${idx}`}
          style={{
            padding: 8,
            borderRadius: 6,
            border: '1px solid rgba(255,255,255,0.12)',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          <div style={{ fontWeight: 600, fontSize: 11 }}>
            {entry.job.label} (${entry.job.totalUsd.toFixed(2)})
          </div>
          {entry.job.lines.map((l) => (
            <div key={l.ruleId} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, opacity: 0.85 }}>
              <span>{l.label}</span>
              <span>{l.quantity} {l.unit}</span>
            </div>
          ))}
        </div>
      ))}

      <button
        type="button"
        onClick={() => {
          setActiveTab('bom')
          openEditorView(SURFACES_SCHEDULE_VIEW_ID, { beside: true })
        }}
        style={{
          padding: '5px 8px',
          borderRadius: 6,
          border: '1px solid rgba(255,255,255,0.18)',
          background: 'transparent',
          color: 'inherit',
          cursor: 'pointer',
          fontSize: 11,
        }}
      >
        Open Full Surfaces BOM
      </button>
    </div>
  )
}
