import {
  Check,
  Crop,
  Loader2,
  RotateCw,
  Scan,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  DEFAULT_BOOK_CORNERS,
  detectBookCorners,
  rotateSource90,
  warpAndCompressCover,
  type QuadCorners,
} from '../lib/documentCropper'

interface CoverCropModalProps {
  file: File
  onConfirm: (croppedDataUrl: string) => void
  onCancel: () => void
}

const HANDLE_LABELS = ['Top-left corner', 'Top-right corner', 'Bottom-right corner', 'Bottom-left corner']

export function CoverCropModal({ file, onConfirm, onCancel }: CoverCropModalProps) {
  const stageRef = useRef<HTMLDivElement | null>(null)
  const sourceCanvasRef = useRef<HTMLCanvasElement | null>(null)

  const [previewSrc, setPreviewSrc] = useState<string | null>(null)
  const [imgDims, setImgDims] = useState<{ width: number; height: number } | null>(null)
  const [corners, setCorners] = useState<QuadCorners>(DEFAULT_BOOK_CORNERS)
  const [detectionNote, setDetectionNote] = useState<string>('Detecting book corners…')
  const [activeHandle, setActiveHandle] = useState<number | null>(null)
  const [isProcessing, setIsProcessing] = useState(true)
  const [croppedPreview, setCroppedPreview] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const runDetectionOnCanvas = useCallback((canvas: HTMLCanvasElement) => {
    const result = detectBookCorners(canvas)
    setCorners(result.corners)
    setDetectionNote(
      result.confidence === 'detected'
        ? '4 book corners auto-detected — drag any handle to fine-tune'
        : 'Drag the 4 corner handles onto the edges of the book cover',
    )
  }, [])

  // Load selected/captured photo into a bounded canvas and auto-detect 4 corners
  useEffect(() => {
    let cancelled = false
    const objectUrl = URL.createObjectURL(file)
    const img = new Image()

    img.onload = () => {
      if (cancelled) return
      const maxDim = 1400
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        setError('Could not initialize image processor.')
        setIsProcessing(false)
        return
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      sourceCanvasRef.current = canvas
      setImgDims({ width: canvas.width, height: canvas.height })
      setPreviewSrc(canvas.toDataURL('image/jpeg', 0.88))
      runDetectionOnCanvas(canvas)
      setIsProcessing(false)
    }

    img.onerror = () => {
      if (cancelled) return
      setError('Could not read the selected image. Please try taking another photo.')
      setIsProcessing(false)
    }

    img.src = objectUrl

    return () => {
      cancelled = true
      URL.revokeObjectURL(objectUrl)
    }
  }, [file, runDetectionOnCanvas])

  const handlePointerDown = (index: number, event: React.PointerEvent<HTMLButtonElement>) => {
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    setActiveHandle(index)
  }

  const handlePointerMove = (index: number, event: React.PointerEvent<HTMLButtonElement>) => {
    if (activeHandle !== index || !stageRef.current) return
    const rect = stageRef.current.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return

    const nx = Math.max(0.01, Math.min(0.99, (event.clientX - rect.left) / rect.width))
    const ny = Math.max(0.01, Math.min(0.99, (event.clientY - rect.top) / rect.height))

    setCorners((prev) => {
      const next = [...prev] as QuadCorners
      next[index] = { x: nx, y: ny }
      return next
    })
  }

  const handlePointerUp = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    setActiveHandle(null)
  }

  const handleRotate = () => {
    const current = sourceCanvasRef.current
    if (!current) return
    const rotated = rotateSource90(current)
    sourceCanvasRef.current = rotated
    setImgDims({ width: rotated.width, height: rotated.height })
    setPreviewSrc(rotated.toDataURL('image/jpeg', 0.88))
    setCroppedPreview(null)
    runDetectionOnCanvas(rotated)
  }

  const handleAutoDetect = () => {
    const current = sourceCanvasRef.current
    if (!current) return
    setCroppedPreview(null)
    runDetectionOnCanvas(current)
  }

  const handleCropAndStraighten = () => {
    const current = sourceCanvasRef.current
    if (!current) return
    setIsProcessing(true)
    setError(null)
    window.requestAnimationFrame(() => {
      try {
        const resultDataUrl = warpAndCompressCover(current, corners)
        setCroppedPreview(resultDataUrl)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to crop cover image.')
      } finally {
        setIsProcessing(false)
      }
    })
  }

  const svgPoints = corners.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')
  const maskPath = `M 0 0 H 100 V 100 H 0 Z M ${corners[0].x * 100} ${corners[0].y * 100} L ${corners[1].x * 100} ${corners[1].y * 100} L ${corners[2].x * 100} ${corners[2].y * 100} L ${corners[3].x * 100} ${corners[3].y * 100} Z`

  return (
    <div
      id="cover-crop-modal-backdrop"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/92 backdrop-blur-md sm:p-4 animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cover-crop-title"
    >
      <div className="flex h-dvh w-full max-w-2xl flex-col overflow-hidden bg-[#0F172A] sm:h-auto sm:max-h-[92dvh] sm:rounded-2xl sm:border sm:border-slate-800 sm:shadow-2xl safe-top safe-bottom">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-800/90 px-4 py-3.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
              <Crop className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="cover-crop-title" className="truncate text-sm font-bold text-slate-50 sm:text-base">
                {croppedPreview ? 'Straightened Book Cover' : 'Crop Book Cover'}
              </h2>
              <p className="truncate text-xs text-slate-400">
                {croppedPreview
                  ? 'Review your straightened cover before saving'
                  : detectionNote}
              </p>
            </div>
          </div>
          <button
            id="cover-crop-close-btn"
            type="button"
            onClick={onCancel}
            aria-label="Cancel cover crop"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Main Interactive Stage */}
        <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-slate-950 p-4">
          {error ? (
            <div className="max-w-sm rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-center text-sm text-rose-200">
              {error}
            </div>
          ) : isProcessing && !previewSrc ? (
            <div className="flex flex-col items-center gap-2.5 text-slate-300">
              <Loader2 className="h-7 w-7 animate-spin text-sky-400" aria-hidden="true" />
              <span className="text-xs font-medium text-slate-400">
                Analyzing photo & detecting corners…
              </span>
            </div>
          ) : croppedPreview ? (
            <div className="flex max-h-full flex-col items-center justify-center gap-3 animate-in zoom-in-95 fade-in duration-200">
              <img
                id="cover-crop-result-img"
                src={croppedPreview}
                alt="Cropped book cover preview"
                className="max-h-[58dvh] w-auto rounded-xl border border-slate-700/80 shadow-2xl shadow-slate-950"
              />
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-medium text-emerald-300">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Perspective-straightened & optimized for Sheets sync
              </span>
            </div>
          ) : (
            previewSrc &&
            imgDims && (
              <div
                ref={stageRef}
                id="cover-crop-stage"
                style={{
                  aspectRatio: `${imgDims.width} / ${imgDims.height}`,
                }}
                className="relative max-h-[60dvh] max-w-full select-none touch-none"
              >
                <img
                  src={previewSrc}
                  alt="Captured book photo"
                  draggable={false}
                  className="pointer-events-none block h-full w-full rounded-lg object-contain"
                />

                {/* Dimmed outside mask + 4-corner quad lines */}
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className="pointer-events-none absolute inset-0 h-full w-full rounded-lg"
                >
                  <path
                    d={maskPath}
                    fill="rgba(2, 6, 23, 0.58)"
                    fillRule="evenodd"
                  />
                  <polygon
                    points={svgPoints}
                    fill="none"
                    stroke="#38BDF8"
                    strokeWidth="0.65"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>

                {/* 4 Large Touch-Friendly Corner Handles */}
                {corners.map((corner, idx) => {
                  const isDragging = activeHandle === idx
                  return (
                    <button
                      key={HANDLE_LABELS[idx]}
                      id={`cover-corner-handle-${idx}`}
                      type="button"
                      aria-label={HANDLE_LABELS[idx]}
                      onPointerDown={(e) => handlePointerDown(idx, e)}
                      onPointerMove={(e) => handlePointerMove(idx, e)}
                      onPointerUp={handlePointerUp}
                      onPointerCancel={handlePointerUp}
                      style={{
                        left: `${corner.x * 100}%`,
                        top: `${corner.y * 100}%`,
                      }}
                      className={`absolute flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 cursor-grab items-center justify-center rounded-full touch-none focus:outline-none active:cursor-grabbing ${
                        isDragging ? 'scale-125' : ''
                      }`}
                    >
                      <span
                        className={`flex h-6 w-6 items-center justify-center rounded-full border-2 transition-colors ${
                          isDragging
                            ? 'border-white bg-sky-400/35 shadow-[0_0_0_4px_rgba(56,189,248,0.35)]'
                            : 'border-sky-300 bg-slate-950/55 shadow-md'
                        }`}
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-sky-300" />
                      </span>
                    </button>
                  )
                })}

                {isProcessing && (
                  <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-slate-950/70 backdrop-blur-xs">
                    <Loader2 className="h-7 w-7 animate-spin text-sky-400" />
                  </div>
                )}
              </div>
            )
          )}
        </div>

        {/* Footer Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-800/90 bg-slate-950/80 px-4 py-3.5 sm:px-5">
          {croppedPreview ? (
            <>
              <button
                id="cover-crop-adjust-btn"
                type="button"
                onClick={() => setCroppedPreview(null)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3.5 py-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 sm:text-sm"
              >
                <Undo2 className="h-4 w-4" aria-hidden="true" />
                Adjust Corners
              </button>
              <button
                id="cover-crop-confirm-btn"
                type="button"
                onClick={() => onConfirm(croppedPreview)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-400 px-5 py-2.5 text-xs font-semibold text-slate-950 shadow-sm hover:bg-sky-300 active:scale-[0.98] sm:text-sm"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                Use This Cover
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-1.5">
                <button
                  id="cover-crop-autodetect-btn"
                  type="button"
                  disabled={isProcessing}
                  onClick={handleAutoDetect}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
                >
                  <Scan className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                  Auto-Detect
                </button>
                <button
                  id="cover-crop-rotate-btn"
                  type="button"
                  disabled={isProcessing}
                  onClick={handleRotate}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
                >
                  <RotateCw className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                  Rotate
                </button>
              </div>

              <button
                id="cover-crop-apply-btn"
                type="button"
                disabled={isProcessing || !previewSrc}
                onClick={handleCropAndStraighten}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-400 px-4 py-2.5 text-xs font-semibold text-slate-950 shadow-sm hover:bg-sky-300 active:scale-[0.98] disabled:opacity-50 sm:text-sm"
              >
                <Crop className="h-4 w-4" aria-hidden="true" />
                Crop & Straighten
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
