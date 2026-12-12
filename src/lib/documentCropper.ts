/**
 * Client-side 4-corner book cover detector & projective perspective cropper.
 * Uses pure HTML5 Canvas + TypeScript (zero heavy WASM downloads, works offline).
 */

export interface NormalizedPoint {
  x: number // 0..1
  y: number // 0..1
}

/** Ordered clockwise: [topLeft, topRight, bottomRight, bottomLeft] */
export type QuadCorners = [
  NormalizedPoint,
  NormalizedPoint,
  NormalizedPoint,
  NormalizedPoint,
]

export interface DetectionResult {
  corners: QuadCorners
  confidence: 'detected' | 'fallback'
}

export const DEFAULT_BOOK_CORNERS: QuadCorners = [
  { x: 0.14, y: 0.08 },
  { x: 0.86, y: 0.08 },
  { x: 0.86, y: 0.92 },
  { x: 0.14, y: 0.92 },
]

interface Point2D {
  x: number
  y: number
}

function cross(o: Point2D, a: Point2D, b: Point2D): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
}

function convexHull(points: Point2D[]): Point2D[] {
  if (points.length <= 3) return points
  const sorted = [...points].sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x))
  const lower: Point2D[] = []
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop()
    }
    lower.push(p)
  }
  const upper: Point2D[] = []
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop()
    }
    upper.push(p)
  }
  lower.pop()
  upper.pop()
  return lower.concat(upper)
}

function polygonArea(pts: Point2D[]): number {
  let area = 0
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length
    area += pts[i].x * pts[j].y - pts[j].x * pts[i].y
  }
  return Math.abs(area) / 2
}

function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

/**
 * Order 4 points clockwise starting from top-left: [TL, TR, BR, BL].
 */
export function orderQuadClockwise(pts: [Point2D, Point2D, Point2D, Point2D]): [Point2D, Point2D, Point2D, Point2D] {
  const cx = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) / 4
  const cy = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) / 4

  const sorted = [...pts].sort(
    (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx),
  )

  // Rotate so top-left (minimum x + y) is index 0
  let tlIdx = 0
  let minSum = Infinity
  for (let i = 0; i < 4; i++) {
    const s = sorted[i].x + sorted[i].y
    if (s < minSum) {
      minSum = s
      tlIdx = i
    }
  }

  return [
    sorted[tlIdx],
    sorted[(tlIdx + 1) % 4],
    sorted[(tlIdx + 2) % 4],
    sorted[(tlIdx + 3) % 4],
  ]
}

/**
 * Approximate a convex hull with the maximum-area inscribed quadrilateral.
 */
function fitBestQuadToHull(hull: Point2D[]): [Point2D, Point2D, Point2D, Point2D] | null {
  const n = hull.length
  if (n < 4) return null

  // Downsample very dense hulls slightly for instant O(n^2) refinement
  let pts = hull
  if (n > 48) {
    const step = n / 48
    pts = []
    for (let i = 0; i < 48; i++) {
      pts.push(hull[Math.floor(i * step)])
    }
  }

  const m = pts.length
  // Initial 4 corners via extreme diagonal projections
  let i0 = 0
  let i1 = 0
  let i2 = 0
  let i3 = 0
  let minAdd = Infinity
  let maxAdd = -Infinity
  let minSub = Infinity
  let maxSub = -Infinity

  for (let i = 0; i < m; i++) {
    const add = pts[i].x + pts[i].y
    const sub = pts[i].x - pts[i].y
    if (add < minAdd) {
      minAdd = add
      i0 = i
    }
    if (sub > maxSub) {
      maxSub = sub
      i1 = i
    }
    if (add > maxAdd) {
      maxAdd = add
      i2 = i
    }
    if (sub < minSub) {
      minSub = sub
      i3 = i
    }
  }

  const indices = [i0, i1, i2, i3]
  const unique = new Set(indices)
  if (unique.size < 4) {
    indices[0] = 0
    indices[1] = Math.floor(m / 4)
    indices[2] = Math.floor(m / 2)
    indices[3] = Math.floor((3 * m) / 4)
  }

  // Coordinate ascent: iteratively improve each vertex to maximize quad area
  for (let iter = 0; iter < 6; iter++) {
    let improved = false
    for (let k = 0; k < 4; k++) {
      let bestIdx = indices[k]
      let bestArea = polygonArea([
        pts[indices[0]],
        pts[indices[1]],
        pts[indices[2]],
        pts[indices[3]],
      ])

      for (let cand = 0; cand < m; cand++) {
        if (indices.includes(cand)) continue
        const test = [...indices]
        test[k] = cand
        const quad = orderQuadClockwise([
          pts[test[0]],
          pts[test[1]],
          pts[test[2]],
          pts[test[3]],
        ])
        const area = polygonArea(quad)
        if (area > bestArea + 0.5) {
          bestArea = area
          bestIdx = cand
          improved = true
        }
      }
      indices[k] = bestIdx
    }
    if (!improved) break
  }

  return orderQuadClockwise([
    pts[indices[0]],
    pts[indices[1]],
    pts[indices[2]],
    pts[indices[3]],
  ])
}

function otsuThreshold(values: Float32Array): number {
  const bins = 64
  let maxVal = 0
  for (let i = 0; i < values.length; i++) {
    if (values[i] > maxVal) maxVal = values[i]
  }
  if (maxVal <= 1e-3) return 0

  const hist = new Uint32Array(bins)
  for (let i = 0; i < values.length; i++) {
    const b = Math.min(bins - 1, Math.floor((values[i] / maxVal) * (bins - 1)))
    hist[b] += 1
  }

  const total = values.length
  let sumAll = 0
  for (let i = 0; i < bins; i++) sumAll += i * hist[i]

  let sumBg = 0
  let weightBg = 0
  let bestVariance = -1
  let bestBin = Math.floor(bins * 0.35)

  for (let t = 0; t < bins; t++) {
    weightBg += hist[t]
    if (weightBg === 0) continue
    const weightFg = total - weightBg
    if (weightFg === 0) break
    sumBg += t * hist[t]
    const meanBg = sumBg / weightBg
    const meanFg = (sumAll - sumBg) / weightFg
    const variance = weightBg * weightFg * (meanBg - meanFg) * (meanBg - meanFg)
    if (variance > bestVariance) {
      bestVariance = variance
      bestBin = t
    }
  }

  return (bestBin / (bins - 1)) * maxVal
}

function morphOp(mask: Uint8Array, w: number, h: number, dilate: boolean): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(w * h)
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      let acc = dilate ? 0 : 1
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const v = mask[(y + dy) * w + (x + dx)]
          if (dilate) {
            if (v) acc = 1
          } else {
            if (!v) acc = 0
          }
        }
      }
      out[y * w + x] = acc
    }
  }
  return out
}

function findLargestCentralComponent(mask: Uint8Array, w: number, h: number): Point2D[] {
  const visited = new Uint8Array(w * h)
  const queue = new Int32Array(w * h)
  const totalPixels = w * h

  let bestScore = -1
  let bestBoundary: Point2D[] = []

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const start = y * w + x
      if (!mask[start] || visited[start]) continue

      let head = 0
      let tail = 0
      queue[tail++] = start
      visited[start] = 1

      let area = 0
      let sumX = 0
      let sumY = 0
      let touchesBorderCount = 0
      const boundary: Point2D[] = []

      while (head < tail) {
        const idx = queue[head++]
        const px = idx % w
        const py = (idx - px) / w
        area += 1
        sumX += px
        sumY += py

        if (px <= 1 || py <= 1 || px >= w - 2 || py >= h - 2) {
          touchesBorderCount += 1
        }

        let isEdge = false
        const neighbors = [idx - 1, idx + 1, idx - w, idx + w]
        for (const nIdx of neighbors) {
          if (nIdx < 0 || nIdx >= totalPixels) {
            isEdge = true
            continue
          }
          if (!mask[nIdx]) {
            isEdge = true
          } else if (!visited[nIdx]) {
            visited[nIdx] = 1
            queue[tail++] = nIdx
          }
        }

        if (isEdge) {
          boundary.push({ x: px, y: py })
        }
      }

      const areaRatio = area / totalPixels
      if (areaRatio < 0.08 || areaRatio > 0.94) continue

      // Favor large components centered in the camera frame that don't flood the entire border
      const cx = sumX / area / w
      const cy = sumY / area / h
      const centerBonus = 1 - Math.hypot(cx - 0.5, cy - 0.5)
      const borderPenalty = touchesBorderCount > (w + h) * 0.45 ? 0.5 : 1
      const score = areaRatio * (0.6 + 0.4 * centerBonus) * borderPenalty

      if (score > bestScore && boundary.length >= 16) {
        bestScore = score
        bestBoundary = boundary
      }
    }
  }

  return bestBoundary
}

/**
 * Automatically detect the 4 corners of a book cover from an HTMLImageElement or Canvas.
 */
export function detectBookCorners(
  source: HTMLImageElement | HTMLCanvasElement,
): DetectionResult {
  const srcW = source instanceof HTMLImageElement ? source.naturalWidth : source.width
  const srcH = source instanceof HTMLImageElement ? source.naturalHeight : source.height
  if (!srcW || !srcH) {
    return { corners: DEFAULT_BOOK_CORNERS, confidence: 'fallback' }
  }

  const maxDim = 280
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH))
  const w = Math.max(32, Math.round(srcW * scale))
  const h = Math.max(32, Math.round(srcH * scale))

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) {
    return { corners: DEFAULT_BOOK_CORNERS, confidence: 'fallback' }
  }

  ctx.drawImage(source, 0, 0, w, h)
  const { data } = ctx.getImageData(0, 0, w, h)

  // 1. Estimate background RGB from perimeter frame (outer 4% border)
  const borderR: number[] = []
  const borderG: number[] = []
  const borderB: number[] = []
  const padX = Math.max(2, Math.floor(w * 0.04))
  const padY = Math.max(2, Math.floor(h * 0.04))

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x < padX || x >= w - padX || y < padY || y >= h - padY) {
        const i = (y * w + x) * 4
        borderR.push(data[i])
        borderG.push(data[i + 1])
        borderB.push(data[i + 2])
      }
    }
  }

  const median = (arr: number[]) => {
    const s = [...arr].sort((a, b) => a - b)
    return s[Math.floor(s.length / 2)] ?? 128
  }
  const bgR = median(borderR)
  const bgG = median(borderG)
  const bgB = median(borderB)

  // 2. Compute per-pixel distance from background color + Sobel edge energy
  const colorDist = new Float32Array(w * h)
  const gray = new Float32Array(w * h)

  for (let i = 0; i < w * h; i++) {
    const p = i * 4
    const r = data[p]
    const g = data[p + 1]
    const b = data[p + 2]
    gray[i] = 0.299 * r + 0.587 * g + 0.114 * b
    colorDist[i] = Math.hypot(r - bgR, g - bgG, b - bgB)
  }

  // Cue A: Foreground segmentation against desk/background
  const thresh = Math.max(24, otsuThreshold(colorDist))
  let mask = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) {
    if (colorDist[i] >= thresh) mask[i] = 1
  }

  // Close internal holes from book text/graphics (dilate x2 -> erode x2)
  mask = morphOp(mask, w, h, true)
  mask = morphOp(mask, w, h, true)
  mask = morphOp(mask, w, h, false)
  mask = morphOp(mask, w, h, false)

  let boundary = findLargestCentralComponent(mask, w, h)

  // Cue B fallback: Sobel edge detection if background contrast was low
  if (boundary.length < 16) {
    const edges = new Float32Array(w * h)
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x
        const gx =
          -gray[idx - w - 1] +
          gray[idx - w + 1] -
          2 * gray[idx - 1] +
          2 * gray[idx + 1] -
          gray[idx + w - 1] +
          gray[idx + w + 1]
        const gy =
          -gray[idx - w - 1] -
          2 * gray[idx - w] -
          gray[idx - w + 1] +
          gray[idx + w - 1] +
          2 * gray[idx + w] +
          gray[idx + w + 1]
        edges[idx] = Math.hypot(gx, gy)
      }
    }

    const edgeThresh = Math.max(45, otsuThreshold(edges) * 1.1)
    const edgePts: Point2D[] = []
    for (let y = 2; y < h - 2; y++) {
      for (let x = 2; x < w - 2; x++) {
        if (edges[y * w + x] >= edgeThresh) {
          edgePts.push({ x, y })
        }
      }
    }
    boundary = edgePts
  }

  if (boundary.length >= 16) {
    const hull = convexHull(boundary)
    const quad = fitBestQuadToHull(hull)
    if (quad) {
      const quadArea = polygonArea(quad)
      const areaRatio = quadArea / (w * h)
      const topW = dist(quad[0], quad[1]) / w
      const botW = dist(quad[3], quad[2]) / w
      const leftH = dist(quad[0], quad[3]) / h
      const rightH = dist(quad[1], quad[2]) / h

      const validGeometry =
        areaRatio >= 0.1 &&
        areaRatio <= 0.96 &&
        Math.min(topW, botW) >= 0.16 &&
        Math.min(leftH, rightH) >= 0.16

      if (validGeometry) {
        const clamp = (v: number) => Math.max(0.01, Math.min(0.99, v))
        return {
          corners: [
            { x: clamp(quad[0].x / w), y: clamp(quad[0].y / h) },
            { x: clamp(quad[1].x / w), y: clamp(quad[1].y / h) },
            { x: clamp(quad[2].x / w), y: clamp(quad[2].y / h) },
            { x: clamp(quad[3].x / w), y: clamp(quad[3].y / h) },
          ],
          confidence: 'detected',
        }
      }
    }
  }

  return { corners: DEFAULT_BOOK_CORNERS, confidence: 'fallback' }
}

/**
 * Solve an 8x8 linear system A * x = b via Gaussian elimination with partial pivoting
 * to find the projective homography mapping destination rectangle -> source quad.
 */
function solveHomography(
  dstPts: [Point2D, Point2D, Point2D, Point2D],
  srcPts: [Point2D, Point2D, Point2D, Point2D],
): number[] | null {
  const M: number[][] = []
  const b: number[] = []

  for (let i = 0; i < 4; i++) {
    const u = dstPts[i].x
    const v = dstPts[i].y
    const x = srcPts[i].x
    const y = srcPts[i].y

    M.push([u, v, 1, 0, 0, 0, -x * u, -x * v])
    b.push(x)
    M.push([0, 0, 0, u, v, 1, -y * u, -y * v])
    b.push(y)
  }

  const n = 8
  for (let col = 0; col < n; col++) {
    let pivotRow = col
    let maxAbs = Math.abs(M[col][col])
    for (let row = col + 1; row < n; row++) {
      const val = Math.abs(M[row][col])
      if (val > maxAbs) {
        maxAbs = val
        pivotRow = row
      }
    }
    if (maxAbs < 1e-10) return null

    if (pivotRow !== col) {
      ;[M[col], M[pivotRow]] = [M[pivotRow], M[col]]
      ;[b[col], b[pivotRow]] = [b[pivotRow], b[col]]
    }

    const pivot = M[col][col]
    for (let j = col; j < n; j++) M[col][j] /= pivot
    b[col] /= pivot

    for (let row = 0; row < n; row++) {
      if (row === col) continue
      const factor = M[row][col]
      if (factor === 0) continue
      for (let j = col; j < n; j++) {
        M[row][j] -= factor * M[col][j]
      }
      b[row] -= factor * b[col]
    }
  }

  return [...b, 1]
}

/**
 * Rotate an image element/canvas 90 degrees clockwise and return a new canvas.
 */
export function rotateSource90(source: HTMLImageElement | HTMLCanvasElement): HTMLCanvasElement {
  const srcW = source instanceof HTMLImageElement ? source.naturalWidth : source.width
  const srcH = source instanceof HTMLImageElement ? source.naturalHeight : source.height
  const canvas = document.createElement('canvas')
  canvas.width = srcH
  canvas.height = srcW
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.translate(canvas.width / 2, canvas.height / 2)
    ctx.rotate(Math.PI / 2)
    ctx.drawImage(source, -srcW / 2, -srcH / 2)
  }
  return canvas
}

/**
 * Perspective-straighten and crop the image to the 4 user-confirmed book corners,
 * returning a compact JPEG data URL safe for Google Sheets (< 44,000 chars) & offline storage.
 */
export function warpAndCompressCover(
  source: HTMLImageElement | HTMLCanvasElement,
  corners: QuadCorners,
  maxChars = 44_000,
): string {
  const srcW = source instanceof HTMLImageElement ? source.naturalWidth : source.width
  const srcH = source instanceof HTMLImageElement ? source.naturalHeight : source.height

  // Draw source at bounded resolution (max 1400px) to keep mobile memory low
  const workScale = Math.min(1, 1400 / Math.max(srcW, srcH))
  const w = Math.max(1, Math.round(srcW * workScale))
  const h = Math.max(1, Math.round(srcH * workScale))

  const srcCanvas = document.createElement('canvas')
  srcCanvas.width = w
  srcCanvas.height = h
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true })
  if (!srcCtx) throw new Error('Unable to initialize canvas for cover crop.')
  srcCtx.drawImage(source, 0, 0, w, h)
  const srcImageData = srcCtx.getImageData(0, 0, w, h)
  const srcPixels = srcImageData.data

  const srcQuad = orderQuadClockwise([
    { x: corners[0].x * (w - 1), y: corners[0].y * (h - 1) },
    { x: corners[1].x * (w - 1), y: corners[1].y * (h - 1) },
    { x: corners[2].x * (w - 1), y: corners[2].y * (h - 1) },
    { x: corners[3].x * (w - 1), y: corners[3].y * (h - 1) },
  ])

  const estW = Math.max(dist(srcQuad[0], srcQuad[1]), dist(srcQuad[3], srcQuad[2]))
  const estH = Math.max(dist(srcQuad[0], srcQuad[3]), dist(srcQuad[1], srcQuad[2]))
  const aspect = Math.max(0.35, Math.min(2.2, estW / Math.max(1, estH)))

  const renderAtMaxDim = (maxOutDim: number): HTMLCanvasElement => {
    const outH = aspect <= 1 ? maxOutDim : Math.round(maxOutDim / aspect)
    const outW = aspect <= 1 ? Math.round(maxOutDim * aspect) : maxOutDim

    const outCanvas = document.createElement('canvas')
    outCanvas.width = Math.max(60, outW)
    outCanvas.height = Math.max(60, outH)
    const outCtx = outCanvas.getContext('2d')
    if (!outCtx) throw new Error('Unable to initialize output canvas.')

    const dstQuad: [Point2D, Point2D, Point2D, Point2D] = [
      { x: 0, y: 0 },
      { x: outCanvas.width - 1, y: 0 },
      { x: outCanvas.width - 1, y: outCanvas.height - 1 },
      { x: 0, y: outCanvas.height - 1 },
    ]

    const H = solveHomography(dstQuad, srcQuad)
    if (!H) {
      outCtx.drawImage(srcCanvas, 0, 0, outCanvas.width, outCanvas.height)
      return outCanvas
    }

    const outData = outCtx.createImageData(outCanvas.width, outCanvas.height)
    const dstPixels = outData.data
    const ow = outCanvas.width
    const oh = outCanvas.height

    for (let v = 0; v < oh; v++) {
      for (let u = 0; u < ow; u++) {
        const denom = H[6] * u + H[7] * v + H[8]
        const sx = (H[0] * u + H[1] * v + H[2]) / denom
        const sy = (H[3] * u + H[4] * v + H[5]) / denom

        const x0 = Math.floor(sx)
        const y0 = Math.floor(sy)
        const x1 = Math.min(w - 1, Math.max(0, x0 + 1))
        const y1 = Math.min(h - 1, Math.max(0, y0 + 1))
        const cx0 = Math.min(w - 1, Math.max(0, x0))
        const cy0 = Math.min(h - 1, Math.max(0, y0))

        const fx = Math.max(0, Math.min(1, sx - x0))
        const fy = Math.max(0, Math.min(1, sy - y0))

        const i00 = (cy0 * w + cx0) * 4
        const i10 = (cy0 * w + x1) * 4
        const i01 = (y1 * w + cx0) * 4
        const i11 = (y1 * w + x1) * 4

        const w00 = (1 - fx) * (1 - fy)
        const w10 = fx * (1 - fy)
        const w01 = (1 - fx) * fy
        const w11 = fx * fy

        const outIdx = (v * ow + u) * 4
        dstPixels[outIdx] =
          srcPixels[i00] * w00 +
          srcPixels[i10] * w10 +
          srcPixels[i01] * w01 +
          srcPixels[i11] * w11
        dstPixels[outIdx + 1] =
          srcPixels[i00 + 1] * w00 +
          srcPixels[i10 + 1] * w10 +
          srcPixels[i01 + 1] * w01 +
          srcPixels[i11 + 1] * w11
        dstPixels[outIdx + 2] =
          srcPixels[i00 + 2] * w00 +
          srcPixels[i10 + 2] * w10 +
          srcPixels[i01 + 2] * w01 +
          srcPixels[i11 + 2] * w11
        dstPixels[outIdx + 3] = 255
      }
    }

    outCtx.putImageData(outData, 0, 0)
    return outCanvas
  }

  // Adaptive compression so every cover looks crisp on retina displays AND fits Google Sheets' 50k char cell limit
  const attempts: Array<{ maxDim: number; quality: number }> = [
    { maxDim: 380, quality: 0.82 },
    { maxDim: 340, quality: 0.76 },
    { maxDim: 300, quality: 0.7 },
    { maxDim: 260, quality: 0.65 },
    { maxDim: 220, quality: 0.58 },
  ]

  let lastResult = ''
  for (const { maxDim, quality } of attempts) {
    const outCanvas = renderAtMaxDim(maxDim)
    const dataUrl = outCanvas.toDataURL('image/jpeg', quality)
    lastResult = dataUrl
    if (dataUrl.length <= maxChars) {
      return dataUrl
    }
  }

  return lastResult
}
