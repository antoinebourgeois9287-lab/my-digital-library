import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode'
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  CloudOff,
  Keyboard,
  Loader2,
  PlusCircle,
  RefreshCw,
  ScanBarcode,
  SwitchCamera,
  Trash2,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { lookupBookByIsbn, type BookLookupResult } from '../lib/googleBooks'
import { cleanIsbn, formatIsbnDisplay, isValidIsbn } from '../lib/isbn'
import type { Book, PendingOfflineIsbn } from '../types/book'

interface ScannerScreenProps {
  isOnline: boolean
  offlineQueue: PendingOfflineIsbn[]
  isSyncing: boolean
  findDuplicateBook: (isbn: string) => Book | undefined
  onBookResolved: (draft: {
    isbn: string
    lookup?: BookLookupResult | null
    lookupNote?: string
  }) => void
  onEditDuplicate: (existingBook: Book) => void
  onQueueOfflineIsbn: (isbn: string) => { queued: boolean; duplicate?: Book; reason?: string }
  onRemoveOfflineIsbn: (id: string) => void
  onSyncOfflineQueue: () => void
}

const VIEWPORT_ID = 'barcode-reader-viewport'

const ISBN_FORMATS = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
]

export function ScannerScreen({
  isOnline,
  offlineQueue,
  isSyncing,
  findDuplicateBook,
  onBookResolved,
  onEditDuplicate,
  onQueueOfflineIsbn,
  onRemoveOfflineIsbn,
  onSyncOfflineQueue,
}: ScannerScreenProps) {
  const scannerRef = useRef<Html5Qrcode | null>(null)
  const handlingScanRef = useRef(false)

  const [cameraState, setCameraState] = useState<'idle' | 'starting' | 'active' | 'error'>('idle')
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [cameras, setCameras] = useState<Array<{ id: string; label: string }>>([])
  const [selectedCameraIdx, setSelectedCameraIdx] = useState(0)

  const [manualIsbn, setManualIsbn] = useState('')
  const [isLookingUp, setIsLookingUp] = useState(false)
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null)
  const [duplicateAlert, setDuplicateAlert] = useState<{
    isbn: string
    book: Book
  } | null>(null)

  const stopCamera = useCallback(async () => {
    const instance = scannerRef.current
    scannerRef.current = null
    if (!instance) {
      setCameraState('idle')
      return
    }
    try {
      if (instance.isScanning) {
        await instance.stop()
      }
      instance.clear()
    } catch {
      // Ignore cleanup errors when camera is already stopped
    } finally {
      setCameraState('idle')
    }
  }, [])

  const processIsbn = useCallback(
    async (rawCode: string, skipDuplicateCheck = false) => {
      const cleaned = cleanIsbn(rawCode)
      if (!cleaned) {
        setStatusFeedback('Please enter a valid ISBN-10 or ISBN-13 barcode.')
        return
      }

      setStatusFeedback(null)

      if (!skipDuplicateCheck) {
        const duplicate = findDuplicateBook(cleaned)
        if (duplicate) {
          await stopCamera()
          setDuplicateAlert({ isbn: cleaned, book: duplicate })
          return
        }
      }

      setDuplicateAlert(null)

      if (!isOnline) {
        const res = onQueueOfflineIsbn(cleaned)
        if (res.duplicate) {
          setDuplicateAlert({ isbn: cleaned, book: res.duplicate })
        } else if (!res.queued && res.reason) {
          setStatusFeedback(res.reason)
        } else {
          setManualIsbn('')
          setStatusFeedback(
            `Cached ISBN ${formatIsbnDisplay(cleaned)} offline. It will auto-fetch & sync when reconnected.`,
          )
        }
        return
      }

      await stopCamera()
      setIsLookingUp(true)
      setStatusFeedback(`Querying Google Books for ${formatIsbnDisplay(cleaned)}…`)

      try {
        const result = await lookupBookByIsbn(cleaned)
        setManualIsbn('')
        if (result) {
          setStatusFeedback(null)
          onBookResolved({ isbn: cleaned, lookup: result })
        } else {
          setStatusFeedback(null)
          onBookResolved({
            isbn: cleaned,
            lookup: null,
            lookupNote:
              'No automatic match found in Google Books or Open Library. You can fill in the details below.',
          })
        }
      } catch {
        // Network dropped mid-lookup -> queue offline safely
        onQueueOfflineIsbn(cleaned)
        setStatusFeedback(
          `Connection interrupted. Cached ISBN ${formatIsbnDisplay(cleaned)} for offline sync.`,
        )
      } finally {
        setIsLookingUp(false)
      }
    },
    [findDuplicateBook, isOnline, onBookResolved, onQueueOfflineIsbn, stopCamera],
  )

  const startCamera = useCallback(
    async (cameraIndex = selectedCameraIdx) => {
      await stopCamera()
      setCameraState('starting')
      setCameraError(null)
      setDuplicateAlert(null)
      handlingScanRef.current = false

      try {
        let deviceList = cameras
        if (deviceList.length === 0) {
          try {
            const discovered = await Html5Qrcode.getCameras()
            deviceList = discovered.map((cam) => ({
              id: cam.id,
              label: cam.label || 'Camera',
            }))
            setCameras(deviceList)
          } catch {
            // Fall back to facingMode constraint when enumerateDevices is restricted
          }
        }

        const scanner = new Html5Qrcode(VIEWPORT_ID, {
          formatsToSupport: ISBN_FORMATS,
          verbose: false,
        })
        scannerRef.current = scanner

        const cameraConstraint: string | { facingMode: string } =
          deviceList.length > 0 && deviceList[cameraIndex]
            ? deviceList[cameraIndex].id
            : { facingMode: 'environment' }

        await scanner.start(
          cameraConstraint,
          {
            fps: 12,
            qrbox: (viewfinderWidth, viewfinderHeight) => ({
              width: Math.min(280, Math.floor(viewfinderWidth * 0.82)),
              height: Math.min(150, Math.floor(viewfinderHeight * 0.5)),
            }),
            aspectRatio: 1.5,
          },
          (decodedText) => {
            if (handlingScanRef.current) return
            const cleaned = cleanIsbn(decodedText)
            if (cleaned.length < 8) return
            handlingScanRef.current = true
            void processIsbn(cleaned)
          },
          () => {
            // Ignore empty frames
          },
        )

        setCameraState('active')
      } catch (err) {
        setCameraState('error')
        const message =
          err instanceof Error
            ? err.message
            : 'Camera access was unavailable. Grant camera permission or enter the ISBN manually below.'
        setCameraError(message)
      }
    },
    [cameras, processIsbn, selectedCameraIdx, stopCamera],
  )

  useEffect(() => {
    return () => {
      void stopCamera()
    }
  }, [stopCamera])

  const handleSwitchCamera = () => {
    if (cameras.length < 2) return
    const nextIdx = (selectedCameraIdx + 1) % cameras.length
    setSelectedCameraIdx(nextIdx)
    if (cameraState === 'active') {
      void startCamera(nextIdx)
    }
  }

  const handleManualSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    void processIsbn(manualIsbn)
  }

  const cleanedManual = cleanIsbn(manualIsbn)
  const manualLooksValid = cleanedManual.length >= 10 && isValidIsbn(cleanedManual)

  return (
    <section className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-bold tracking-tight text-slate-50 sm:text-3xl">
            ISBN Barcode Scanner
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-slate-400">
            Scan any ISBN-10 or ISBN-13 barcode to autofill title, author, language, page count, and genre from Google Books.
          </p>
        </div>

        <button
          id="scanner-manual-entry-btn"
          type="button"
          onClick={() => onBookResolved({ isbn: cleanedManual })}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-4 py-2.5 text-sm font-medium text-slate-100 transition-colors hover:bg-slate-800"
        >
          <PlusCircle className="h-4 w-4 text-sky-400" aria-hidden="true" />
          Add Manually
        </button>
      </div>

      {/* Duplicate Warning Banner */}
      {duplicateAlert && (
        <div
          id="duplicate-book-alert"
          role="alert"
          className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 sm:p-5 animate-in fade-in slide-in-from-top-2 duration-200"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
            <div className="min-w-0 flex-1 space-y-2">
              <div>
                <p className="text-sm font-semibold text-amber-200">
                  Duplicate detected — already in your library
                </p>
                <p className="mt-0.5 text-sm text-slate-200">
                  <span className="font-medium">{duplicateAlert.book.title}</span>
                  {duplicateAlert.book.author ? ` by ${duplicateAlert.book.author}` : ''} (
                  <span className="font-mono text-xs">{duplicateAlert.isbn}</span>)
                </p>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  id="duplicate-edit-existing-btn"
                  type="button"
                  onClick={() => {
                    const existing = duplicateAlert.book
                    setDuplicateAlert(null)
                    onEditDuplicate(existing)
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-300"
                >
                  Edit Existing Book
                </button>
                <button
                  id="duplicate-add-anyway-btn"
                  type="button"
                  onClick={() => void processIsbn(duplicateAlert.isbn, true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800"
                >
                  Add Another Copy
                </button>
                <button
                  type="button"
                  onClick={() => setDuplicateAlert(null)}
                  className="px-2 py-2 text-xs font-medium text-slate-400 hover:text-slate-200"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Scanner Surface */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Camera Viewport Panel */}
        <div className="rounded-2xl border border-slate-800/90 bg-[#0F172A]/85 p-4 shadow-xl shadow-slate-950/40 sm:p-5 lg:col-span-7">
          <div className="mb-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Camera className="h-4.5 w-4.5 text-sky-400" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-100">Camera Viewfinder</h2>
            </div>

            <div className="flex items-center gap-2">
              {cameras.length > 1 && (
                <button
                  id="scanner-switch-camera-btn"
                  type="button"
                  onClick={handleSwitchCamera}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                >
                  <SwitchCamera className="h-3.5 w-3.5" aria-hidden="true" />
                  Switch
                </button>
              )}
              {cameraState === 'active' ? (
                <button
                  id="scanner-stop-camera-btn"
                  type="button"
                  onClick={() => void stopCamera()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                >
                  Stop Camera
                </button>
              ) : (
                <button
                  id="scanner-start-camera-btn"
                  type="button"
                  disabled={cameraState === 'starting' || isLookingUp}
                  onClick={() => void startCamera()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-400 px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-300 disabled:opacity-60"
                >
                  <ScanBarcode className="h-3.5 w-3.5" aria-hidden="true" />
                  Start Camera
                </button>
              )}
            </div>
          </div>

          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-950 sm:aspect-[16/10]">
            <div id={VIEWPORT_ID} className="h-full w-full" />

            {cameraState === 'idle' && !isLookingUp && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-800/90 text-sky-400 ring-1 ring-slate-700/80">
                  <ScanBarcode className="h-6 w-6" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-100">
                    Camera ready for ISBN barcodes
                  </p>
                  <p className="max-w-xs text-xs leading-relaxed text-slate-400">
                    Tap Start Camera and center the book’s back-cover barcode inside the frame.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  className="mt-1 inline-flex items-center gap-2 rounded-xl bg-sky-400 px-4 py-2.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-300 active:scale-[0.98]"
                >
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  Enable Camera Scanner
                </button>
              </div>
            )}

            {cameraState === 'starting' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-slate-950/90">
                <Loader2 className="h-6 w-6 animate-spin text-sky-400" aria-hidden="true" />
                <span className="text-xs font-medium text-slate-300">
                  Starting camera stream…
                </span>
              </div>
            )}

            {cameraState === 'error' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-slate-950/95 px-6 text-center">
                <CameraOff className="h-7 w-7 text-slate-500" aria-hidden="true" />
                <p className="text-sm font-semibold text-slate-200">Camera unavailable</p>
                <p className="max-w-sm text-xs leading-relaxed text-slate-400">{cameraError}</p>
              </div>
            )}

            {cameraState === 'active' && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <div className="relative h-32 w-64 rounded-xl border-2 border-sky-400/90 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)]">
                  <div className="absolute left-3 right-3 top-1/2 h-0.5 -translate-y-1/2 bg-sky-400/80" />
                </div>
                <span className="mt-3 rounded-full bg-slate-950/80 px-3 py-1 text-[11px] font-medium text-slate-200">
                  Align ISBN barcode within frame
                </span>
              </div>
            )}

            {isLookingUp && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-slate-950/90 backdrop-blur-xs">
                <Loader2 className="h-7 w-7 animate-spin text-sky-400" aria-hidden="true" />
                <span className="text-sm font-medium text-slate-200">
                  Fetching book details from Google Books…
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Manual ISBN Entry & Offline Queue Panel */}
        <div className="flex flex-col gap-5 lg:col-span-5">
          <div className="rounded-2xl border border-slate-800/90 bg-[#0F172A]/85 p-5 shadow-xl shadow-slate-950/40">
            <form onSubmit={handleManualSubmit} className="space-y-3.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="scanner-isbn-input"
                  className="flex items-center gap-2 text-sm font-semibold text-slate-100"
                >
                  <Keyboard className="h-4 w-4 text-sky-400" aria-hidden="true" />
                  Type or Paste ISBN
                </label>
                {manualLooksValid && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Valid ISBN-{cleanedManual.length}
                  </span>
                )}
              </div>

              <input
                id="scanner-isbn-input"
                type="text"
                inputMode="text"
                autoComplete="off"
                value={manualIsbn}
                onChange={(e) => setManualIsbn(e.target.value)}
                placeholder="9780143127741 or 0143127748"
                className="w-full rounded-xl border border-slate-700/80 bg-slate-900/90 px-3.5 py-3 font-mono text-sm text-slate-100 placeholder:font-sans placeholder:text-slate-500 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
              />

              <button
                id="scanner-isbn-lookup-btn"
                type="submit"
                disabled={isLookingUp || cleanedManual.length === 0}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-sky-400 px-4 py-3 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-300 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isLookingUp ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Looking up…
                  </>
                ) : isOnline ? (
                  <>
                    <ScanBarcode className="h-4 w-4" aria-hidden="true" />
                    Look Up via Google Books
                  </>
                ) : (
                  <>
                    <CloudOff className="h-4 w-4" aria-hidden="true" />
                    Cache ISBN Offline
                  </>
                )}
              </button>

              {statusFeedback && (
                <p
                  role="status"
                  className="rounded-xl border border-slate-800 bg-slate-900/80 px-3.5 py-2.5 text-xs leading-relaxed text-slate-300"
                >
                  {statusFeedback}
                </p>
              )}
            </form>

            {!isOnline && (
              <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-200">
                <CloudOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                <span>
                  Offline mode active: scanned ISBNs are saved locally and automatically fetched & synced to Google Sheets once you reconnect.
                </span>
              </div>
            )}
          </div>

          {/* Offline Cached ISBN Queue */}
          {offlineQueue.length > 0 && (
            <div className="rounded-2xl border border-slate-800/90 bg-[#0F172A]/85 p-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">
                    Offline Scan Queue ({offlineQueue.length})
                  </h2>
                  <p className="text-xs text-slate-400">
                    Waiting for internet to fetch metadata & sync
                  </p>
                </div>
                {isOnline && (
                  <button
                    id="scanner-sync-queue-btn"
                    type="button"
                    disabled={isSyncing}
                    onClick={onSyncOfflineQueue}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-300 disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    Sync Now
                  </button>
                )}
              </div>

              <ul className="divide-y divide-slate-800/80">
                {offlineQueue.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs font-semibold text-slate-100">
                        {formatIsbnDisplay(item.isbn)}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {item.error
                          ? item.error
                          : `Queued ${new Date(item.scannedAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveOfflineIsbn(item.id)}
                      aria-label={`Remove queued ISBN ${item.isbn}`}
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-800 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
