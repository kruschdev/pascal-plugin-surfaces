/**
 * Auto-derived Pascal Inspector Parametrics for all 6 `surfaces:*` node kinds (`src/nodes/parametrics.ts`).
 */

import type { ParametricDescriptor } from '@pascal-app/core'
import {
  ClimateZoneEnum,
  InsulationKindEnum,
  RoofingKindEnum,
  SheathingKindEnum,
  SidingKindEnum,
  type SurfacesAssemblyNode,
  VaporBarrierEnum,
} from './assembly'
import {
  CounterApplicationEnum,
  CounterEdgeProfileEnum,
  StoneSlabKindEnum,
  type SurfacesCounterSlabNode,
} from './counter-slab'
import {
  CeilingSystemEnum,
  DeckingKindEnum,
  FlooringInstallMethodEnum,
  FlooringKindEnum,
  FlooringPatternEnum,
  type SurfacesFloorFinishNode,
  TileAreaEnum,
  TileMaterialEnum,
  TilePatternEnum,
  TileSizeEnum,
} from './floor-finish'
import { SoffitFasciaKindEnum, type SurfacesRoofFinishNode } from './roof-finish'
import { SiteGradeSurfaceKindEnum, type SurfacesSiteGradeNode } from './site-grade'
import {
  DrywallBoardEnum,
  DrywallTextureEnum,
  PaintFinishEnum,
  PaintTypeEnum,
  PlasterKindEnum,
  StoneVeneerKindEnum,
  type SurfacesWallFinishNode,
  TrimPackageKindEnum,
  WallPanelingKindEnum,
  WrbKindEnum,
} from './wall-finish'

export const surfacesAssemblyParametrics: ParametricDescriptor<SurfacesAssemblyNode> = {
  groups: [
    {
      label: 'Building Envelope & Climate',
      fields: [
        { key: 'climateZone', kind: 'enum', options: [...ClimateZoneEnum.options] },
        { key: 'drywallFinishLevel', kind: 'number', label: 'GA-214 Drywall Finish Level', min: 0, max: 5, step: 1 },
        { key: 'paintTier', kind: 'enum', options: ['builder', 'mid-tier', 'premium-pro'] },
        { key: 'exteriorSheathing', kind: 'enum', options: [...SheathingKindEnum.options] },
        { key: 'exteriorSiding', kind: 'enum', options: [...SidingKindEnum.options] },
        { key: 'roofMaterial', kind: 'enum', options: [...RoofingKindEnum.options] },
      ],
    },
    {
      label: 'IECC Insulation & Vapor Control',
      fields: [
        { key: 'includeInsulation', kind: 'boolean', label: 'Include Insulation Takeoff' },
        { key: 'wallInsulationKind', kind: 'enum', options: [...InsulationKindEnum.options] },
        { key: 'atticInsulationKind', kind: 'enum', options: [...InsulationKindEnum.options] },
        { key: 'vaporBarrier', kind: 'enum', options: [...VaporBarrierEnum.options] },
        { key: 'includeAirSealing', kind: 'boolean', label: 'Include Air Sealing & Box Gaskets' },
      ],
    },
  ],
}

export const surfacesWallFinishParametrics: ParametricDescriptor<SurfacesWallFinishNode> = {
  groups: [
    {
      label: 'Drywall & GA-214 Finish',
      fields: [
        {
          key: 'jobDomain',
          kind: 'enum',
          options: [
            'drywall',
            'paint',
            'sheathing',
            'siding',
            'stone-veneer',
            'tiling',
            'wall-paneling',
            'plaster',
            'trim',
          ],
        },
        { key: 'side', kind: 'enum', options: ['interior', 'exterior', 'both'] },
        { key: 'heightM', kind: 'number', label: 'Wall Height', unit: 'm', min: 0.3, max: 12, step: 0.05 },
        { key: 'wallThicknessM', kind: 'number', label: 'Wall Thickness', unit: 'm', min: 0.05, max: 0.6, step: 0.01 },
        { key: 'drywallBoard', kind: 'enum', options: [...DrywallBoardEnum.options] },
        { key: 'drywallSheetSize', kind: 'enum', options: ['4x8', '4x10', '4x12'] },
        { key: 'drywallFinishLevel', kind: 'number', label: 'GA-214 Finish Level', min: 0, max: 5, step: 1 },
        { key: 'drywallTexture', kind: 'enum', options: [...DrywallTextureEnum.options] },
        { key: 'drywallLayers', kind: 'number', min: 1, max: 3, step: 1 },
        { key: 'studSpacing', kind: 'enum', options: ['16oc', '24oc'] },
        { key: 'includePaint', kind: 'boolean', label: 'Include Primer & Paint System' },
        { key: 'paintType', kind: 'enum', options: [...PaintTypeEnum.options] },
        { key: 'paintFinish', kind: 'enum', options: [...PaintFinishEnum.options] },
        { key: 'paintTier', kind: 'enum', options: ['builder', 'mid-tier', 'premium-pro'] },
        { key: 'paintCoats', kind: 'number', min: 1, max: 4, step: 1 },
        { key: 'includePrimer', kind: 'boolean', label: 'Include PVA / Adhesion Primer' },
        { key: 'colorHex', kind: 'color', label: 'Custom Paint / Finish Color' },
      ],
    },
    {
      label: 'Exterior Sheathing, Siding & Stone Veneer',
      fields: [
        { key: 'includeSheathing', kind: 'boolean', label: 'Include Structural Wall Sheathing' },
        { key: 'sheathingKind', kind: 'enum', options: [...SheathingKindEnum.options] },
        { key: 'wrbKind', kind: 'enum', options: [...WrbKindEnum.options] },
        { key: 'sidingKind', kind: 'enum', options: [...SidingKindEnum.options] },
        { key: 'stoneVeneerKind', kind: 'enum', options: [...StoneVeneerKindEnum.options] },
        { key: 'insulationKind', kind: 'enum', options: [...InsulationKindEnum.options] },
        { key: 'includeWeepScreed', kind: 'boolean', label: 'Base Weep Screed (IRC R703)' },
        { key: 'gradeClearanceIn', kind: 'number', unit: 'in', min: 0, max: 24, step: 1 },
        { key: 'isRetainingWall', kind: 'boolean', label: 'Engineered Concrete Retaining Wall' },
      ],
    },
    {
      label: 'Wall Paneling, Specialty Plasters, Tile & Trim',
      fields: [
        { key: 'tileMaterial', kind: 'enum', options: [...TileMaterialEnum.options] },
        { key: 'tileSize', kind: 'enum', options: [...TileSizeEnum.options] },
        { key: 'tileAreaKind', kind: 'enum', options: [...TileAreaEnum.options] },
        { key: 'tilePattern', kind: 'enum', options: [...TilePatternEnum.options] },
        { key: 'groutKind', kind: 'enum', options: ['sanded', 'unsanded', 'epoxy'] },
        { key: 'includeBackerBoard', kind: 'boolean', label: 'Cement Backer Board (TCNA)' },
        { key: 'includeWaterproofing', kind: 'boolean', label: 'Wet-Area Waterproofing Membrane' },
        { key: 'panelingKind', kind: 'enum', options: [...WallPanelingKindEnum.options] },
        { key: 'plasterKind', kind: 'enum', options: [...PlasterKindEnum.options] },
        { key: 'trimPackage', kind: 'enum', options: [...TrimPackageKindEnum.options] },
      ],
    },
  ],
}

export const surfacesFloorFinishParametrics: ParametricDescriptor<SurfacesFloorFinishNode> = {
  groups: [
    {
      label: 'Flooring, Tiling, Decking & Ceiling',
      fields: [
        { key: 'jobDomain', kind: 'enum', options: ['flooring', 'tiling', 'decking', 'ceiling'] },
        { key: 'elevationY', kind: 'number', label: 'Floor Elevation Y', unit: 'm', min: -5, max: 20, step: 0.01 },
        { key: 'ceilingHeightM', kind: 'number', label: 'Ceiling Height', unit: 'm', min: 1.5, max: 8, step: 0.05 },
        { key: 'flooringKind', kind: 'enum', options: [...FlooringKindEnum.options] },
        { key: 'installMethod', kind: 'enum', options: [...FlooringInstallMethodEnum.options] },
        { key: 'flooringPattern', kind: 'enum', options: [...FlooringPatternEnum.options] },
        { key: 'substrateWood', kind: 'boolean', label: 'Wood Subfloor Substrate' },
        { key: 'substrateConcrete', kind: 'boolean', label: 'Concrete Slab Substrate' },
        { key: 'includeVaporBarrier', kind: 'boolean', label: 'Moisture / Vapor Barrier (NWFA)' },
        { key: 'tileMaterial', kind: 'enum', options: [...TileMaterialEnum.options] },
        { key: 'tileSize', kind: 'enum', options: [...TileSizeEnum.options] },
        { key: 'tileAreaKind', kind: 'enum', options: [...TileAreaEnum.options] },
        { key: 'tilePattern', kind: 'enum', options: [...TilePatternEnum.options] },
        { key: 'groutKind', kind: 'enum', options: ['sanded', 'unsanded', 'epoxy'] },
        { key: 'deckingKind', kind: 'enum', options: [...DeckingKindEnum.options] },
        { key: 'includeBackerBoard', kind: 'boolean', label: 'Cement Backer Board (TCNA)' },
        { key: 'includeWaterproofing', kind: 'boolean', label: 'Wet-Area Waterproofing Membrane' },
        { key: 'needsLeveling', kind: 'boolean', label: 'Self-Leveling Subfloor Prep' },
        { key: 'colorHex', kind: 'color', label: 'Custom Finish Color' },
      ],
    },
    {
      label: 'Architectural Ceiling & Interior Trim',
      fields: [
        { key: 'includeCeilingDrywall', kind: 'boolean', label: 'Include Ceiling Surface' },
        { key: 'ceilingSystem', kind: 'enum', options: [...CeilingSystemEnum.options] },
        { key: 'ceilingDrywallBoard', kind: 'enum', options: [...DrywallBoardEnum.options] },
        { key: 'ceilingPaintFinish', kind: 'enum', options: [...PaintFinishEnum.options] },
        { key: 'includeTrimPackage', kind: 'boolean', label: 'Include Interior Trim & Molding Package' },
        { key: 'trimPackage', kind: 'enum', options: [...TrimPackageKindEnum.options] },
      ],
    },
  ],
}

export const surfacesRoofFinishParametrics: ParametricDescriptor<SurfacesRoofFinishNode> = {
  groups: [
    {
      label: 'Roofing, Soffit/Fascia & Flashing System',
      fields: [
        { key: 'roofType', kind: 'enum', options: ['flat', 'shed', 'gable', 'hip', 'dutch', 'mansard', 'conical'] },
        { key: 'widthM', kind: 'number', unit: 'm', min: 0.5, max: 80, step: 0.5 },
        { key: 'depthM', kind: 'number', unit: 'm', min: 0.5, max: 80, step: 0.5 },
        { key: 'roofingKind', kind: 'enum', options: [...RoofingKindEnum.options] },
        { key: 'pitchDeg', kind: 'number', unit: 'deg', min: 0, max: 60, step: 1 },
        { key: 'underlaymentKind', kind: 'enum', options: ['synthetic', 'felt-15', 'felt-30', 'high-temp-ice-water'] },
        { key: 'nailPattern', kind: 'enum', options: ['standard-4', 'high-wind-6'] },
        { key: 'includeRoofSheathing', kind: 'boolean', label: 'Include Roof Deck Sheathing' },
        { key: 'roofSheathingKind', kind: 'enum', options: [...SheathingKindEnum.options] },
        { key: 'includeSoffitFascia', kind: 'boolean', label: 'Include Vented Soffit & Fascia (IRC R806)' },
        { key: 'soffitFasciaKind', kind: 'enum', options: [...SoffitFasciaKindEnum.options] },
        { key: 'includeIceShield', kind: 'boolean', label: 'Ice & Water Shield (IRC R905.1.2)' },
        { key: 'includeDripEdge', kind: 'boolean', label: 'Eave & Rake Drip Edge' },
        { key: 'includeRidgeVent', kind: 'boolean', label: 'Continuous Ridge Vent (IRC R806)' },
        { key: 'hasSoffitIntake', kind: 'boolean', label: 'Balanced Soffit Intake Vents' },
        { key: 'pipeBoots', kind: 'number', min: 0, max: 30, step: 1 },
        { key: 'colorHex', kind: 'color', label: 'Custom Roof Color' },
      ],
    },
  ],
}

export const surfacesCounterSlabParametrics: ParametricDescriptor<SurfacesCounterSlabNode> = {
  groups: [
    {
      label: 'Granite / Marble Slab Specification',
      fields: [
        { key: 'application', kind: 'enum', options: [...CounterApplicationEnum.options] },
        { key: 'slabKind', kind: 'enum', options: [...StoneSlabKindEnum.options] },
        { key: 'thicknessCm', kind: 'number', label: 'Slab Thickness (cm)', unit: 'cm', min: 2, max: 3, step: 1 },
        { key: 'edgeProfile', kind: 'enum', options: [...CounterEdgeProfileEnum.options] },
        { key: 'lengthM', kind: 'number', unit: 'm', min: 0.4, max: 12, step: 0.1 },
        { key: 'depthM', kind: 'number', unit: 'm', min: 0.3, max: 3, step: 0.05 },
        { key: 'cutoutCount', kind: 'number', min: 0, max: 6, step: 1 },
        { key: 'overhangIn', kind: 'number', unit: 'in', min: 0, max: 24, step: 0.5 },
        { key: 'hasSupportBrackets', kind: 'boolean', label: 'Concealed Steel Overhang Corbels' },
        { key: 'sealed', kind: 'boolean', label: 'Food-Safe Penetrating Sealer' },
        { key: 'includeBacksplash', kind: 'boolean', label: 'Include 18" Backsplash' },
        { key: 'colorHex', kind: 'color', label: 'Custom Slab Color' },
      ],
    },
  ],
}

export const surfacesSiteGradeParametrics: ParametricDescriptor<SurfacesSiteGradeNode> = {
  groups: [
    {
      label: 'Site Grade & Hillside Slope (IRC R401.3)',
      fields: [
        { key: 'surfaceKind', kind: 'enum', options: [...SiteGradeSurfaceKindEnum.options] },
        { key: 'colorHex', kind: 'color', label: 'Custom Terrain Color' },
        { key: 'slopeAxis', kind: 'enum', options: ['z', 'x'] },
        { key: 'slopePct', kind: 'number', label: 'Grade Slope (%)', unit: '%', min: -100, max: 100, step: 0.5 },
        { key: 'slopeDirectionDeg', kind: 'number', label: 'Slope Direction', unit: 'deg', min: -180, max: 360, step: 5 },
        { key: 'originElevationY', kind: 'number', label: 'Origin Elevation', unit: 'm', min: -20, max: 50, step: 0.1 },
        { key: 'baseDatumY', kind: 'number', label: 'Earth Skirt Datum', unit: 'm', min: -30, max: 20, step: 0.25 },
        { key: 'gridResolutionM', kind: 'number', label: 'Mesh Resolution', unit: 'm', min: 0.35, max: 3.0, step: 0.1 },
        { key: 'includeSkirt', kind: 'boolean', label: 'Render Earth-Cut Skirt' },
        { key: 'showContours', kind: 'boolean', label: 'Show Topographic Contours' },
        { key: 'contourIntervalM', kind: 'number', label: 'Contour Interval', unit: 'm', min: 0.15, max: 5, step: 0.05 },
        { key: 'drainageAwayFromFoundation', kind: 'boolean', label: 'Positive Drainage Away from Foundation' },
        { key: 'hasApprovedSwale', kind: 'boolean', label: 'Approved Swale / Drain Channel' },
        { key: 'hasRetainingWall', kind: 'boolean', label: 'Engineered Retaining Wall Present' },
      ],
    },
  ],
}
