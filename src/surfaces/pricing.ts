/**
 * Consolidated Priced Surfaces BOM & CSV Export (`src/surfaces/pricing.ts`).
 *
 * Rolls up every `EvaluatedMaterialLine` produced by the Declarative Job-Driven Material
 * Recipe Engine across all 15 surface domains, grouping by SKU with per-domain subtotals,
 * material markup, sales tax, and labor hours.
 *
 * Pure framework-free TypeScript: zero `three`, `react`, `@pascal-app/*`, `next`, or `node:*`.
 */

import {
  type PascalBomFragment,
  createBomLine,
  applyCallerInjectedPartsToFragment,
  type CallerInjectedPart,
} from '@kruschdev/pascal-mep-kernel/bom'
import type { MaterialUnit } from './catalog'
import { type SurfacesSchedule, buildSurfacesSchedule } from './schedule'
import {
  type ClimateZone,
  DOMAIN_LABELS,
  SITE_GRADE_UNIT_COST_USD_PER_SQFT,
  type SceneNodeLike,
  type SiteGradeSurfaceKind,
  type SurfaceDomain,
  csvCell,
  round2,
} from './tables'

export type SurfacesPricingOptions = {
  readonly laborRateUsd?: number
  readonly materialMarkupPct?: number
  readonly salesTaxPct?: number
  readonly climateZone?: ClimateZone
  readonly schedule?: SurfacesSchedule
}

export type SurfacesBomLine = {
  readonly skuId: string
  readonly domain: SurfaceDomain
  readonly domainLabel: string
  readonly category: string
  readonly item: string
  readonly unit: MaterialUnit
  readonly quantity: number
  readonly unitMaterialUsd: number
  readonly materialUsd: number
  readonly laborHours: number
  readonly laborUsd: number
  readonly totalUsd: number
  readonly nodeIds?: readonly string[]
}

export type SurfacesDomainSubtotal = {
  readonly domain: SurfaceDomain
  readonly label: string
  readonly lineCount: number
  readonly materialUsd: number
  readonly laborHours: number
  readonly laborUsd: number
  readonly totalUsd: number
}

export type SurfacesBomResult = {
  readonly lines: readonly SurfacesBomLine[]
  readonly byDomain: readonly SurfacesDomainSubtotal[]
  readonly subtotalMaterialUsd: number
  readonly markupUsd: number
  readonly taxUsd: number
  readonly subtotalLaborUsd: number
  readonly totalLaborHours: number
  readonly grandTotalUsd: number
}

function safeDomainLabel(domain: SurfaceDomain): string {
  return typeof domain === 'string' && Object.hasOwn(DOMAIN_LABELS, domain)
    ? DOMAIN_LABELS[domain]
    : String(domain ?? 'other')
}

function extractEntryNodeId(record: unknown): string | undefined {
  if (record && typeof record === 'object') {
    const raw = (record as { readonly nodeId?: unknown; readonly id?: unknown }).nodeId ??
      (record as { readonly id?: unknown }).id
    if (typeof raw === 'string') {
      const trimmed = raw.trim()
      if (trimmed.length > 0) {
        return trimmed
      }
    }
  }
  return undefined
}

export function buildSurfacesBom(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  options: SurfacesPricingOptions = {},
): SurfacesBomResult {
  const laborRateUsd =
    typeof options.laborRateUsd === 'number' && Number.isFinite(options.laborRateUsd)
      ? Math.max(0, options.laborRateUsd)
      : 65
  const materialMarkupPct =
    typeof options.materialMarkupPct === 'number' && Number.isFinite(options.materialMarkupPct)
      ? Math.max(0, options.materialMarkupPct)
      : 0
  const salesTaxPct =
    typeof options.salesTaxPct === 'number' && Number.isFinite(options.salesTaxPct)
      ? Math.max(0, options.salesTaxPct)
      : 0
  const schedule =
    options.schedule ??
    buildSurfacesSchedule(nodes, {
      climateZone: options.climateZone,
      laborRateUsd,
    })

  // Roll up quantities by SKU + unitMaterialUsd
  const agg = new Map<
    string,
    {
      skuId: string
      domain: SurfaceDomain
      category: string
      item: string
      unit: MaterialUnit
      quantity: number
      unitMaterialUsd: number
      materialUsd: number
      laborHours: number
      laborUsd: number
      nodeIds: Set<string>
    }
  >()

  const recomputeLabor = Boolean(
    options.schedule && typeof options.laborRateUsd === 'number' && Number.isFinite(options.laborRateUsd),
  )
  for (const entry of schedule.evaluatedJobs) {
    const entryNodeId = extractEntryNodeId(entry)
    for (const line of entry.job.lines) {
      const key = `${line.skuId}::${line.unitMaterialUsd}`
      const lineLaborUsd = recomputeLabor ? round2(line.laborHours * laborRateUsd) : line.laborUsd
      const cur = agg.get(key)
      if (cur) {
        cur.quantity = round2(cur.quantity + line.quantity)
        cur.materialUsd = round2(cur.materialUsd + line.materialUsd)
        cur.laborHours = round2(cur.laborHours + line.laborHours)
        cur.laborUsd = round2(cur.laborUsd + lineLaborUsd)
        if (entryNodeId) {
          cur.nodeIds.add(entryNodeId)
        }
      } else {
        const nodeIds = new Set<string>()
        if (entryNodeId) {
          nodeIds.add(entryNodeId)
        }
        agg.set(key, {
          skuId: line.skuId,
          domain: line.domain,
          category: line.category,
          item: line.label,
          unit: line.unit,
          quantity: line.quantity,
          unitMaterialUsd: line.unitMaterialUsd,
          materialUsd: line.materialUsd,
          laborHours: line.laborHours,
          laborUsd: lineLaborUsd,
          nodeIds,
        })
      }
    }
  }

  // Roll up surfaces:site-grade contoured terrain & hardscape grading schedules into unified BOM
  for (const sg of schedule.siteGradeSchedule ?? []) {
    if (!Number.isFinite(sg.slopedAreaSqft) || sg.slopedAreaSqft <= 0 || !Number.isFinite(sg.totalUsd) || sg.totalUsd <= 0) {
      continue
    }
    const sgNodeId = extractEntryNodeId(sg)
    const skuId = `sg-${sg.surfaceKind}`
    const knownRate =
      typeof sg.surfaceKind === 'string' && Object.hasOwn(SITE_GRADE_UNIT_COST_USD_PER_SQFT, sg.surfaceKind)
        ? SITE_GRADE_UNIT_COST_USD_PER_SQFT[sg.surfaceKind as SiteGradeSurfaceKind]
        : undefined
    const baseRate = knownRate ?? round2(sg.totalUsd / Math.max(0.01, sg.slopedAreaSqft))
    const unitMat = round2(baseRate * 0.6)
    const matUsd = round2(sg.totalUsd * 0.6)
    const labHrs = round2((sg.totalUsd * 0.4) / 65)
    const labUsd = round2(labHrs * laborRateUsd)
    const key = `${skuId}::${unitMat}`
    const cur = agg.get(key)
    if (cur) {
      cur.quantity = round2(cur.quantity + sg.slopedAreaSqft)
      cur.materialUsd = round2(cur.materialUsd + matUsd)
      cur.laborHours = round2(cur.laborHours + labHrs)
      cur.laborUsd = round2(cur.laborUsd + labUsd)
      if (sgNodeId) {
        cur.nodeIds.add(sgNodeId)
      }
    } else {
      const nodeIds = new Set<string>()
      if (sgNodeId) {
        nodeIds.add(sgNodeId)
      }
      agg.set(key, {
        skuId,
        domain: 'decking',
        category: 'Site Grading & Hardscape',
        item: `Sloped Site Grade (${sg.surfaceKind})`,
        unit: 'sqft',
        quantity: round2(sg.slopedAreaSqft),
        unitMaterialUsd: unitMat,
        materialUsd: matUsd,
        laborHours: labHrs,
        laborUsd: labUsd,
        nodeIds,
      })
    }
  }

  const lines: SurfacesBomLine[] = [...agg.values()]
    .map(({ nodeIds, ...v }) => ({
      ...v,
      domainLabel: safeDomainLabel(v.domain),
      totalUsd: round2(v.materialUsd + v.laborUsd),
      ...(nodeIds.size > 0 ? { nodeIds: [...nodeIds] } : {}),
    }))
    .sort(
      (a, b) =>
        String(a.domain ?? '').localeCompare(String(b.domain ?? '')) ||
        String(a.category ?? '').localeCompare(String(b.category ?? '')) ||
        String(a.item ?? '').localeCompare(String(b.item ?? '')),
    )

  const domainMap = new Map<SurfaceDomain, { lineCount: number; materialUsd: number; laborHours: number; laborUsd: number }>()
  let subtotalMaterialUsd = 0
  let subtotalLaborUsd = 0
  let totalLaborHours = 0

  for (const l of lines) {
    subtotalMaterialUsd += l.materialUsd
    subtotalLaborUsd += l.laborUsd
    totalLaborHours += l.laborHours
    const cur = domainMap.get(l.domain) ?? { lineCount: 0, materialUsd: 0, laborHours: 0, laborUsd: 0 }
    cur.lineCount += 1
    cur.materialUsd = round2(cur.materialUsd + l.materialUsd)
    cur.laborHours = round2(cur.laborHours + l.laborHours)
    cur.laborUsd = round2(cur.laborUsd + l.laborUsd)
    domainMap.set(l.domain, cur)
  }

  const byDomain: SurfacesDomainSubtotal[] = [...domainMap.entries()].map(([domain, v]) => ({
    domain,
    label: safeDomainLabel(domain),
    lineCount: v.lineCount,
    materialUsd: v.materialUsd,
    laborHours: v.laborHours,
    laborUsd: v.laborUsd,
    totalUsd: round2(v.materialUsd + v.laborUsd),
  }))

  subtotalMaterialUsd = round2(subtotalMaterialUsd)
  subtotalLaborUsd = round2(subtotalLaborUsd)
  totalLaborHours = round2(totalLaborHours)

  const markupUsd = round2(subtotalMaterialUsd * (materialMarkupPct / 100))
  const taxUsd = round2((subtotalMaterialUsd + markupUsd) * (salesTaxPct / 100))
  const grandTotalUsd = round2(subtotalMaterialUsd + markupUsd + taxUsd + subtotalLaborUsd)

  return {
    lines,
    byDomain,
    subtotalMaterialUsd,
    markupUsd,
    taxUsd,
    subtotalLaborUsd,
    totalLaborHours,
    grandTotalUsd,
  }
}

export function formatSurfacesBomCsv(bom: SurfacesBomResult): string {
  const header = 'Domain,Category,SKU,Item,Unit,Quantity,Unit Material USD,Material USD,Labor Hours,Labor USD,Total USD'
  const rows = bom.lines.map((l) =>
    [
      csvCell(l.domainLabel),
      csvCell(l.category),
      csvCell(l.skuId),
      csvCell(l.item),
      csvCell(l.unit),
      l.quantity,
      l.unitMaterialUsd.toFixed(2),
      l.materialUsd.toFixed(2),
      l.laborHours.toFixed(2),
      l.laborUsd.toFixed(2),
      l.totalUsd.toFixed(2),
    ].join(','),
  )
  if (bom.markupUsd > 0) {
    rows.push(`"MATERIAL MARKUP","","","","","","","","","",${bom.markupUsd.toFixed(2)}`)
  }
  if (bom.taxUsd > 0) {
    rows.push(`"SALES TAX","","","","","","","","","",${bom.taxUsd.toFixed(2)}`)
  }
  rows.push(`"TOTAL","","","","","","",${bom.subtotalMaterialUsd.toFixed(2)},${bom.totalLaborHours.toFixed(2)},${bom.subtotalLaborUsd.toFixed(2)},${bom.grandTotalUsd.toFixed(2)}`)
  return [header, ...rows].join('\n')
}

/**
 * Convert a `SurfacesBomResult` into a canonical `@kruschdev/pascal-mep-kernel/bom` fragment (`pascal-bom/1.x`).
 */
export function toSurfacesPascalBom(
  bom: SurfacesBomResult,
  options: { readonly laborRateUsd?: number } = {},
): PascalBomFragment {
  const effectiveLaborRate =
    typeof options.laborRateUsd === 'number' && Number.isFinite(options.laborRateUsd)
      ? Math.max(0, options.laborRateUsd)
      : 65
  const lines = bom.lines.map((line) => {
    const isSiteGrade =
      line.skuId.startsWith('sg-') ||
      line.skuId.startsWith('site-grade') ||
      line.category.toLowerCase().includes('site grad')
    const isOutdoor = isSiteGrade || line.domain === 'decking'
    return createBomLine({
      sourcePlugin: 'pascal-plugin-surfaces',
      trade: isOutdoor ? 'outdoor' : 'surfaces',
      category: isSiteGrade ? 'site-grade' : line.domain,
      costScope: 'site-built',
      sku: line.skuId,
      name: line.item,
      nominalCallout: `${line.domainLabel} · ${line.category}`,
      quantity: line.quantity,
      unit: line.unit,
      unitMaterialUsd: line.unitMaterialUsd,
      extendedMaterialUsd: line.materialUsd,
      extendedLaborHours: line.laborHours,
      laborRateUsd: effectiveLaborRate,
      extendedLaborUsd: line.laborUsd,
      ...(line.nodeIds && line.nodeIds.length > 0 ? { nodeIds: line.nodeIds } : {}),
    })
  })

  return {
    plugin: 'pascal-plugin-surfaces',
    pluginVersion: '0.2.0',
    laborIncluded: true,
    lines,
  }
}

export interface PascalBomBuildOptions {
  readonly injectedParts?: readonly CallerInjectedPart[]
}

export function buildSurfacesPascalBom(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  options: SurfacesPricingOptions = {},
  bomOptions: PascalBomBuildOptions = {},
): PascalBomFragment {
  const effectiveLaborRate =
    typeof options.laborRateUsd === 'number' && Number.isFinite(options.laborRateUsd)
      ? Math.max(0, options.laborRateUsd)
      : 65
  const fragment = toSurfacesPascalBom(buildSurfacesBom(nodes, { ...options, laborRateUsd: effectiveLaborRate }), {
    laborRateUsd: effectiveLaborRate,
  })
  return Array.isArray(bomOptions.injectedParts) && bomOptions.injectedParts.length > 0
    ? applyCallerInjectedPartsToFragment(fragment, bomOptions.injectedParts)
    : fragment
}
