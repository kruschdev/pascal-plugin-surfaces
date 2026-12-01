'use client'

/**
 * Interactive 3D Multi-Layer Surface & Envelope Cutaway Viewer (`src/ui/assembly-cutaway-view.tsx`).
 * Persists a single WebGLRenderer, Scene, Camera, and orbit angle across preset switches,
 * with ResizeObserver and full GPU geometry/material disposal on unmount.
 */

import { useEffect, useRef, useState } from 'react'
import {
  AmbientLight,
  type BufferGeometry,
  Color,
  DirectionalLight,
  type Group,
  type Material,
  Mesh,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three'
import {
  type CutawayPreset,
  buildAssemblyCutawayCad,
  getCutawayLegend,
} from '../cad/surfaces-geometry'
import type { InsulationKind, RoofingKind, SheathingKind, SidingKind } from '../surfaces/tables'

function disposeGroup(group: Group): void {
  const geometries = new Set<BufferGeometry>()
  const materials = new Set<Material>()
  group.traverse((obj) => {
    if (obj instanceof Mesh) {
      if (obj.geometry) geometries.add(obj.geometry as BufferGeometry)
      if (Array.isArray(obj.material)) {
        for (const m of obj.material) materials.add(m as Material)
      } else if (obj.material) {
        materials.add(obj.material as Material)
      }
    }
  })
  for (const geo of geometries) geo.dispose()
  for (const mat of materials) {
    const texMat = mat as Material & { map?: { dispose: () => void } | null; bumpMap?: { dispose: () => void } | null }
    texMat.map?.dispose()
    texMat.bumpMap?.dispose()
    mat.dispose()
  }
}

const PRESET_OPTIONS: ReadonlyArray<{ id: CutawayPreset; label: string }> = [
  { id: 'exterior-wall', label: '6-Layer Exterior Wall' },
  { id: 'stone-veneer-wall', label: '8-Layer Stone Veneer Wall' },
  { id: 'wet-shower-wall', label: '6-Layer Wet Shower Tile' },
  { id: 'floor-tile-stack', label: '4-Layer Floor / Tile Stack' },
  { id: 'roof-attic-stack', label: '5-Layer Attic & Roof Stack' },
  { id: 'act-ceiling-plenum', label: '4-Layer ACT Ceiling & Plenum' },
  { id: 'exterior-deck-stack', label: '4-Layer Exterior Deck Stack' },
]

type CutawayLegendOpts = NonNullable<Parameters<typeof getCutawayLegend>[1]>

export default function SurfacesCutawayView({
  preset,
  sidingKind,
  sheathingKind,
  insulationKind,
  drywallBoard,
  paintColorHex,
  tileMaterial,
  roofingKind,
  ceilingSystem,
  deckingKind,
  onChangePreset,
}: {
  preset: CutawayPreset
  sidingKind?: SidingKind
  sheathingKind?: SheathingKind
  insulationKind?: InsulationKind
  drywallBoard?: CutawayLegendOpts extends { drywallBoard?: infer T } ? T : string
  paintColorHex?: string
  tileMaterial?: CutawayLegendOpts extends { tileMaterial?: infer T } ? T : string
  roofingKind?: RoofingKind
  ceilingSystem?: CutawayLegendOpts extends { ceilingSystem?: infer T } ? T : string
  deckingKind?: CutawayLegendOpts extends { deckingKind?: infer T } ? T : string
  onChangePreset: (p: CutawayPreset) => void
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const sceneRef = useRef<Scene | null>(null)
  const cameraRef = useRef<PerspectiveCamera | null>(null)
  const rendererRef = useRef<WebGLRenderer | null>(null)
  const modelRef = useRef<Group | null>(null)
  const rotYRef = useRef(-0.42)
  const [webglError, setWebglError] = useState<string | null>(null)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const width = Math.max(1, el.clientWidth || 560)
    const height = 340

    const scene = new Scene()
    scene.background = new Color(0x0f172a)

    const camera = new PerspectiveCamera(40, width / height, 0.05, 25)
    camera.position.set(1.1, 1.05, 2.35)
    camera.lookAt(0, 0.65, 0.1)

    let renderer: WebGLRenderer
    try {
      renderer = new WebGLRenderer({ antialias: true, alpha: false })
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'WebGL context unavailable.')
      return
    }
    setWebglError(null)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(width, height, false)
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = `${height}px`
    renderer.domElement.style.display = 'block'
    el.innerHTML = ''
    el.appendChild(renderer.domElement)

    scene.add(new AmbientLight(0xffffff, 1.25))
    const key = new DirectionalLight(0xffffff, 1.5)
    key.position.set(2.5, 3.8, 4.0)
    scene.add(key)
    const fill = new DirectionalLight(0xdbeafe, 0.9)
    fill.position.set(-2.4, 1.2, 3.2)
    scene.add(fill)

    sceneRef.current = scene
    cameraRef.current = camera
    rendererRef.current = renderer

    let dragging = false
    let prevX = 0

    const onDown = (e: PointerEvent) => {
      e.preventDefault()
      dragging = true
      prevX = e.clientX
    }
    const onMove = (e: PointerEvent) => {
      if (!dragging) return
      rotYRef.current += (e.clientX - prevX) * 0.01
      prevX = e.clientX
      if (modelRef.current) modelRef.current.rotation.y = rotYRef.current
      renderer.render(scene, camera)
    }
    const onUp = () => {
      dragging = false
    }

    renderer.domElement.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    window.addEventListener('blur', onUp)

    const resizeObs =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            const w = Math.max(1, el.clientWidth || 560)
            camera.aspect = w / height
            camera.updateProjectionMatrix()
            renderer.setSize(w, height, false)
            renderer.render(scene, camera)
          })
        : null
    resizeObs?.observe(el)

    return () => {
      resizeObs?.disconnect()
      renderer.domElement.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      window.removeEventListener('blur', onUp)
      if (modelRef.current) {
        scene.remove(modelRef.current)
        disposeGroup(modelRef.current)
        modelRef.current = null
      }
      scene.clear()
      renderer.dispose()
      if (typeof renderer.forceContextLoss === 'function') {
        renderer.forceContextLoss()
      }
      sceneRef.current = null
      cameraRef.current = null
      rendererRef.current = null
      el.innerHTML = ''
    }
  }, [])

  useEffect(() => {
    const scene = sceneRef.current
    const camera = cameraRef.current
    const renderer = rendererRef.current
    if (!scene || !camera || !renderer) return

    if (modelRef.current) {
      scene.remove(modelRef.current)
      disposeGroup(modelRef.current)
      modelRef.current = null
    }

    const isHorizontalStack =
      preset === 'floor-tile-stack' ||
      preset === 'roof-attic-stack' ||
      preset === 'act-ceiling-plenum' ||
      preset === 'exterior-deck-stack'
    if (isHorizontalStack) {
      camera.position.set(1.2, 1.05, 1.85)
      camera.lookAt(0, 0.12, 0.0)
    } else {
      camera.position.set(1.1, 1.05, 2.35)
      camera.lookAt(0, 0.65, 0.1)
    }
    camera.updateProjectionMatrix()

    const cadOpts = {
      preset,
      sidingKind,
      sheathingKind,
      insulationKind,
      drywallBoard,
      paintColorHex,
      tileMaterial,
      roofingKind,
      ceilingSystem,
      deckingKind,
    }
    const model = buildAssemblyCutawayCad(cadOpts)
    model.rotation.y = rotYRef.current
    scene.add(model)
    modelRef.current = model
    renderer.render(scene, camera)
  }, [
    preset,
    sidingKind,
    sheathingKind,
    insulationKind,
    drywallBoard,
    paintColorHex,
    tileMaterial,
    roofingKind,
    ceilingSystem,
    deckingKind,
  ])

  const legend = getCutawayLegend(preset, {
    sidingKind,
    sheathingKind,
    insulationKind,
    drywallBoard,
    paintColorHex,
    tileMaterial,
    roofingKind,
    ceilingSystem,
    deckingKind,
  })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%', minWidth: 0 }}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {PRESET_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChangePreset(opt.id)}
            style={{
              padding: '5px 10px',
              borderRadius: 6,
              border: '1px solid rgba(255,255,255,0.18)',
              background: preset === opt.id ? '#0284c7' : 'transparent',
              color: preset === opt.id ? '#fff' : 'inherit',
              cursor: 'pointer',
              fontSize: 11,
            }}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {webglError ? (
        <div style={{ padding: 14, borderRadius: 8, border: '1px solid #f59e0b', fontSize: 12 }}>
          3D WebGL preview unavailable: {webglError}
        </div>
      ) : (
        <div
          ref={containerRef}
          style={{
            width: '100%',
            height: 340,
            borderRadius: 8,
            overflow: 'hidden',
            cursor: 'grab',
            touchAction: 'none',
            userSelect: 'none',
            border: '1px solid rgba(255,255,255,0.14)',
          }}
        />
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 6 }}>
        {legend.map((item, idx) => (
          <div
            key={item.name}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '6px 8px',
              borderRadius: 6,
              border: '1px solid rgba(255,255,255,0.12)',
              fontSize: 11,
            }}
          >
            <span
              style={{
                width: 12,
                height: 12,
                borderRadius: 3,
                background: item.colorHex,
                border: '1px solid rgba(255,255,255,0.3)',
                flexShrink: 0,
              }}
            />
            <span style={{ flex: 1 }}>
              {idx + 1}. {item.name}
            </span>
            <span style={{ opacity: 0.7 }}>{item.thicknessLabel}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
