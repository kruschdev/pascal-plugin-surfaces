'use client'

/**
 * Isolated Zustand UI state store for `krusch:surfaces`.
 * Never mutates or extends Pascal's `useScene`, `useEditor`, or `useViewer` stores.
 */

import { create } from 'zustand'
import type { CutawayPreset } from '../cad/surfaces-geometry'
import type {
  ClimateZone,
  DrywallFinishLevel,
  PaintQualityTier,
  RoofingKind,
  SheathingKind,
  SidingKind,
  StoneSlabKind,
  SurfaceDomain,
} from '../surfaces/tables'

export type SurfacesScheduleTab =
  | 'rooms'
  | 'recipes'
  | 'envelope'
  | 'stone-slabs'
  | 'audit'
  | 'bom'
  | 'cutaway'

type SurfacesUiState = {
  climateZone: ClimateZone
  drywallFinishLevel: DrywallFinishLevel
  paintTier: PaintQualityTier
  exteriorSheathing: SheathingKind
  exteriorSiding: SidingKind
  roofMaterial: RoofingKind
  counterMaterial: StoneSlabKind
  includeInsulation: boolean
  includeStoneVeneerAccent: boolean
  includeCountertops: boolean
  activeTab: SurfacesScheduleTab
  cutawayPreset: CutawayPreset
  hiddenDomains: Readonly<Record<SurfaceDomain, boolean>>
  siteGradeHidden: boolean
  setClimateZone: (v: ClimateZone) => void
  setDrywallFinishLevel: (v: DrywallFinishLevel) => void
  setPaintTier: (v: PaintQualityTier) => void
  setExteriorSheathing: (v: SheathingKind) => void
  setExteriorSiding: (v: SidingKind) => void
  setRoofMaterial: (v: RoofingKind) => void
  setCounterMaterial: (v: StoneSlabKind) => void
  setIncludeInsulation: (v: boolean) => void
  setIncludeStoneVeneerAccent: (v: boolean) => void
  setIncludeCountertops: (v: boolean) => void
  setActiveTab: (v: SurfacesScheduleTab) => void
  setCutawayPreset: (v: CutawayPreset) => void
  toggleDomainVisibility: (d: SurfaceDomain) => void
  toggleSiteGradeVisibility: () => void
  resetHiddenDomains: () => void
}

const DEFAULT_HIDDEN_DOMAINS: Readonly<Record<SurfaceDomain, boolean>> = {
  drywall: false,
  paint: false,
  insulation: false,
  sheathing: false,
  siding: false,
  'stone-veneer': false,
  'stone-slab': false,
  flooring: false,
  tiling: false,
  roofing: false,
  'wall-paneling': false,
  plaster: false,
  ceiling: false,
  decking: false,
  trim: false,
}

export const useSurfacesUi = create<SurfacesUiState>((set) => ({
  climateZone: '4A',
  drywallFinishLevel: 4,
  paintTier: 'mid-tier',
  exteriorSheathing: 'osb-7/16',
  exteriorSiding: 'fiber-cement-lap',
  roofMaterial: 'asphalt-architectural',
  counterMaterial: 'granite-polished',
  includeInsulation: true,
  includeStoneVeneerAccent: true,
  includeCountertops: true,
  activeTab: 'rooms',
  cutawayPreset: 'exterior-wall',
  hiddenDomains: { ...DEFAULT_HIDDEN_DOMAINS },
  siteGradeHidden: false,
  setClimateZone: (climateZone) => set({ climateZone }),
  setDrywallFinishLevel: (drywallFinishLevel) => set({ drywallFinishLevel }),
  setPaintTier: (paintTier) => set({ paintTier }),
  setExteriorSheathing: (exteriorSheathing) => set({ exteriorSheathing }),
  setExteriorSiding: (exteriorSiding) => set({ exteriorSiding }),
  setRoofMaterial: (roofMaterial) => set({ roofMaterial }),
  setCounterMaterial: (counterMaterial) => set({ counterMaterial }),
  setIncludeInsulation: (includeInsulation) => set({ includeInsulation }),
  setIncludeStoneVeneerAccent: (includeStoneVeneerAccent) => set({ includeStoneVeneerAccent }),
  setIncludeCountertops: (includeCountertops) => set({ includeCountertops }),
  setActiveTab: (activeTab) => set({ activeTab }),
  setCutawayPreset: (cutawayPreset) => set({ cutawayPreset }),
  toggleDomainVisibility: (d) =>
    set((s) => ({
      hiddenDomains: { ...s.hiddenDomains, [d]: !s.hiddenDomains[d] },
    })),
  toggleSiteGradeVisibility: () => set((s) => ({ siteGradeHidden: !s.siteGradeHidden })),
  resetHiddenDomains: () => set({ hiddenDomains: { ...DEFAULT_HIDDEN_DOMAINS }, siteGradeHidden: false }),
}))
