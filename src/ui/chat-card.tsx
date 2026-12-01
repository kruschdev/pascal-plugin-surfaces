'use client'

/**
 * Persisted ChatToolCard for `krusch:surfaces` (`PluginChatExtension`).
 */

import type { ChatToolCardProps } from '@pascal-app/editor'
import { useSurfacesUi } from './store'
import { SURFACES_SCHEDULE_VIEW_ID } from './surfaces-panel'

export default function SurfacesChatCard({ toolName, output, state, actions }: ChatToolCardProps) {
  const data = output?.data as Record<string, unknown> | undefined
  const summary = typeof data?.summary === 'string' ? data.summary : null
  const bom = data?.bom as { grandTotalUsd?: number; totalLaborHours?: number; lines?: unknown[] } | undefined
  const audit = (data?.audit ?? (typeof data?.passed === 'boolean' ? data : undefined)) as
    | { errorCount?: number; warningCount?: number; passed?: boolean }
    | undefined
  const nodeId = typeof data?.nodeId === 'string' ? data.nodeId : null
  const recipeId = typeof data?.recipeId === 'string' ? data.recipeId : null
  const refusalError =
    output && 'error' in output && typeof output.error === 'string' && output.error.length > 0
      ? output.error
      : null
  const refusalCode =
    output && 'code' in output && typeof output.code === 'string' && output.code.length > 0
      ? output.code
      : null

  return (
    <div
      style={{
        padding: 10,
        borderRadius: 8,
        border: refusalError
          ? '1px solid rgba(239,68,68,0.45)'
          : '1px solid var(--border, rgba(255,255,255,0.16))',
        fontSize: 12,
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600 }}>
        <span>{toolName}</span>
        <span style={{ fontSize: 11, opacity: 0.75 }}>{state}</span>
      </div>
      {refusalError && (
        <div
          role="alert"
          style={{
            padding: '6px 8px',
            borderRadius: 6,
            background: 'rgba(239,68,68,0.14)',
            border: '1px solid rgba(239,68,68,0.4)',
            color: '#fca5a5',
            fontSize: 11,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            flexWrap: 'wrap',
          }}
        >
          {refusalCode && (
            <span
              style={{
                padding: '1px 6px',
                borderRadius: 4,
                background: 'rgba(245,158,11,0.22)',
                border: '1px solid rgba(245,158,11,0.5)',
                color: '#fcd34d',
                fontFamily: 'monospace',
                fontSize: 10,
                fontWeight: 700,
              }}
            >
              {refusalCode}
            </span>
          )}
          <span>{refusalError}</span>
        </div>
      )}
      {output?.text && <div style={{ opacity: 0.85 }}>{output.text}</div>}
      {summary && <div style={{ fontSize: 11 }}>{summary}</div>}
      {recipeId && (
        <div style={{ fontSize: 11 }}>
          <strong>Custom Recipe:</strong> {recipeId}
        </div>
      )}
      {audit && (
        <div style={{ fontSize: 11 }}>
          <strong>Code Audit:</strong> {audit.passed ? 'PASSED (0 errors)' : `${audit.errorCount ?? 0} error(s), ${audit.warningCount ?? 0} warning(s)`}
        </div>
      )}
      {bom && typeof bom.grandTotalUsd === 'number' && (
        <div style={{ fontSize: 11 }}>
          <strong>Estimated Surfaces BOM:</strong> ${bom.grandTotalUsd.toLocaleString(undefined, { minimumFractionDigits: 2 })} ({bom.totalLaborHours ?? 0} hrs)
        </div>
      )}
      <div style={{ display: 'flex', gap: 8 }}>
        {nodeId && (
          <button
            type="button"
            onClick={() => actions.select([nodeId])}
            style={{ background: 'transparent', border: 'none', color: '#38bdf8', cursor: 'pointer', fontSize: 11, padding: 0 }}
          >
            Select Node
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            const nextTab =
              toolName === 'surfaces_define_recipe' || recipeId
                ? 'recipes'
                : audit && !bom
                  ? 'audit'
                  : bom
                    ? 'bom'
                    : toolName === 'surfaces_place_counter_slab'
                      ? 'stone-slabs'
                      : toolName === 'surfaces_place_site_grade' || toolName === 'surfaces_apply_roof_finish'
                        ? 'envelope'
                        : 'rooms'
            useSurfacesUi.getState().setActiveTab(nextTab)
            actions.openView(SURFACES_SCHEDULE_VIEW_ID, { beside: true })
          }}
          style={{ background: 'transparent', border: 'none', color: '#38bdf8', cursor: 'pointer', fontSize: 11, padding: 0 }}
        >
          Open Surfaces Schedule
        </button>
      </div>
    </div>
  )
}
