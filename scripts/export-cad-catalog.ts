/**
 * Export all 60 clean-room MIT procedural Surfaces 3D CAD models to binary `.glb` files in `assets/cad/`.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { SURFACES_CAD_CATALOG } from '../src/cad/catalog'

const rootDir = fileURLToPath(new URL('..', import.meta.url))
const outDir = path.join(rootDir, 'assets', 'cad')
fs.mkdirSync(outDir, { recursive: true })

if (typeof globalThis.FileReader === 'undefined') {
  // @ts-expect-error minimal FileReader polyfill for GLTFExporter
  globalThis.FileReader = class {
    result: ArrayBuffer | null = null
    onloadend: (() => void) | null = null
    onerror: ((err: unknown) => void) | null = null
    readAsArrayBuffer(blob: Blob) {
      blob
        .arrayBuffer()
        .then((buf) => {
          this.result = buf
          this.onloadend?.()
        })
        .catch((err) => this.onerror?.(err))
    }
  }
}

const exporter = new GLTFExporter()

let exported = 0
for (const part of SURFACES_CAD_CATALOG) {
  const group = part.build()
  const glb = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      group,
      (res) => {
        if (res instanceof ArrayBuffer) resolve(res)
        else reject(new Error(`Expected binary ArrayBuffer for ${part.id}`))
      },
      (err) => reject(err),
      { binary: true },
    )
  })
  const bytes = Buffer.from(glb)
  if (bytes.subarray(0, 4).toString('ascii') !== 'glTF') {
    throw new Error(`Invalid GLB header for ${part.id}`)
  }
  fs.writeFileSync(path.join(outDir, `${part.id}.glb`), bytes)
  exported += 1
}

console.log(`Exported ${exported}/${SURFACES_CAD_CATALOG.length} binary .glb Surfaces CAD models into assets/cad/.`)
