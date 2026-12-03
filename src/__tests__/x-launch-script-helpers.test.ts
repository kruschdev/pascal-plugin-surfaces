import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  clampGifSlice,
  computeSequenceFps,
  parseValidatedDuration,
  resolveSafeStaticFile,
} from '../../scripts/render-surfaces-x-launch-video'

describe('X launch video script helpers (/audit-fix regressions B1-B2, O1-O2, C1)', () => {
  test('B1: computeSequenceFps returns exact rate for sparse (<4 fps) sequences and rejects non-positive inputs', () => {
    expect(computeSequenceFps(16, 6, 'sparse-seq')).toBeCloseTo(16 / 6, 6)
    expect(computeSequenceFps(1, 5, 'single-frame')).toBeCloseTo(0.2, 6)
    expect(() => computeSequenceFps(0, 5, 'empty')).toThrow(/Invalid frame count/)
    expect(() => computeSequenceFps(10, 0, 'zero-dur')).toThrow(/Invalid clip duration/)
    expect(() => computeSequenceFps(10, -2, 'neg-dur')).toThrow(/Invalid clip duration/)
    expect(() => computeSequenceFps(10, Number.NaN, 'nan-dur')).toThrow(/Invalid clip duration/)
  })

  test('B1 & C1: script source pads video tail in muxSeg and avoids hardcoded SKU/recipe count in b6_bom', () => {
    const src = fs.readFileSync(
      path.resolve(import.meta.dir, '../../scripts/render-surfaces-x-launch-video.ts'),
      'utf8',
    )
    expect(src).toContain('tpad=stop_mode=clone:stop_duration=2')
    expect(src).toContain('`${liveData.skuCount} SKUs · ${liveData.recipeCount} Recipes`')
    expect(src).not.toContain("'237 SKUs · 45 Recipes'")
    expect(src).not.toMatch(/112\s*\/\s*112/)
  })

  test('B2: parseValidatedDuration rejects N/A, empty, zero, negative, and Infinity ffprobe outputs', () => {
    expect(parseValidatedDuration('18.864000\n', 'clip.wav')).toBeCloseTo(18.864, 6)
    expect(() => parseValidatedDuration('N/A', 'bad.wav')).toThrow(/Invalid media duration/)
    expect(() => parseValidatedDuration('', 'empty.wav')).toThrow(/Invalid media duration/)
    expect(() => parseValidatedDuration('   ', 'blank.wav')).toThrow(/Invalid media duration/)
    expect(() => parseValidatedDuration('0', 'zero.wav')).toThrow(/Invalid media duration/)
    expect(() => parseValidatedDuration('-1.5', 'neg.wav')).toThrow(/Invalid media duration/)
    expect(() => parseValidatedDuration('Infinity', 'inf.wav')).toThrow(/Invalid media duration/)
  })

  test('O1: resolveSafeStaticFile canonicalizes symlinks via realpathSync and blocks traversal/symlink escapes/NUL bytes', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'surfaces-static-test-'))
    try {
      const baseDir = path.join(tmpRoot, 'served')
      const outsideDir = path.join(tmpRoot, 'outside')
      fs.mkdirSync(baseDir, { recursive: true })
      fs.mkdirSync(outsideDir, { recursive: true })

      const safeFile = path.join(baseDir, 'model.glb')
      const secretFile = path.join(outsideDir, 'secret.txt')
      fs.writeFileSync(safeFile, 'ok')
      fs.writeFileSync(secretFile, 'top-secret')

      const escapingLink = path.join(baseDir, 'escape.glb')
      fs.symlinkSync(secretFile, escapingLink)

      const internalLink = path.join(baseDir, 'alias.glb')
      fs.symlinkSync(safeFile, internalLink)

      expect(resolveSafeStaticFile(baseDir, 'model.glb')).toBe(fs.realpathSync(safeFile))
      expect(resolveSafeStaticFile(baseDir, 'alias.glb')).toBe(fs.realpathSync(safeFile))
      expect(resolveSafeStaticFile(baseDir, 'escape.glb')).toBeNull()
      expect(resolveSafeStaticFile(baseDir, '../outside/secret.txt')).toBeNull()
      expect(resolveSafeStaticFile(baseDir, 'model.glb%00.png')).toBeNull()
      expect(resolveSafeStaticFile(baseDir, '%E0%A4%A')).toBeNull()
      expect(resolveSafeStaticFile(baseDir, '')).toBeNull()
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true })
    }
  })

  test('O2: clampGifSlice prevents 0-frame clips when TTS segments are shorter than requested seek offset', () => {
    // Normal segment longer than ss + len
    expect(clampGifSlice(6.5, 2.2, 15.5)).toEqual({ ss: 6.5, len: 2.2 })
    // Short segment where ss (6.5) > totalDur (5.0): clamps ss to 2.8 so full 2.2s clip fits
    const clamped = clampGifSlice(6.5, 2.2, 5.0)
    expect(clamped.ss).toBeCloseTo(2.8, 6)
    expect(clamped.len).toBeCloseTo(2.2, 6)
    // Very short segment shorter than requested len (1.4s < 2.2s): clamps ss=0, len=1.4
    const ultraShort = clampGifSlice(6.0, 2.2, 1.4)
    expect(ultraShort.ss).toBe(0)
    expect(ultraShort.len).toBeCloseTo(1.4, 6)
    expect(() => clampGifSlice(1, 2, 0)).toThrow(/Invalid source duration/)
  })
})
