import {
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  WifiOff,
} from 'lucide-react'
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { registerSW } from 'virtual:pwa-register'
import { AppShell, type NavSection } from './components/AppShell'
import { BookFormModal, type BookFormInitialState } from './components/BookFormModal'
import { GoogleSyncModal } from './components/GoogleSyncModal'
import { LibraryView } from './components/LibraryView'
import { PlanView } from './components/PlanView'
import { useLibraryStore } from './hooks/useLibraryStore'
import { usePwaState } from './hooks/usePwaState'
import type { Book } from './types/book'

const ScannerScreen = lazy(() =>
  import('./components/ScannerScreen').then((module) => ({
    default: module.ScannerScreen,
  })),
)

export function App() {
  const { canInstall, isInstalled, isOnline, promptInstall } = usePwaState()
  const [activeSection, setActiveSection] = useState<NavSection>('library')
  const [bookFormState, setBookFormState] = useState<BookFormInitialState | null>(null)
  const [syncModalOpen, setSyncModalOpen] = useState(false)
  const [swStatus, setSwStatus] = useState<'registering' | 'ready' | 'update'>('registering')
  const updateSwRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null)
  const [toastMessage, setToastMessage] = useState<string | null>(null)

  const notify = useCallback((message: string) => {
    setToastMessage(message)
  }, [])

  const library = useLibraryStore(isOnline, notify)

  useEffect(() => {
    updateSwRef.current = registerSW({
      immediate: true,
      onOfflineReady() {
        setSwStatus('ready')
        setToastMessage('App cached and ready for offline use.')
      },
      onNeedRefresh() {
        setSwStatus('update')
        setToastMessage('A newer version is ready.')
      },
      onRegisteredSW() {
        setSwStatus((prev) => (prev === 'registering' ? 'ready' : prev))
      },
    })
  }, [])

  useEffect(() => {
    if (!toastMessage || swStatus === 'update') return
    const timer = window.setTimeout(() => setToastMessage(null), 4500)
    return () => window.clearTimeout(timer)
  }, [toastMessage, swStatus])

  const handleOneTapSync = useCallback(() => {
    void library.syncOrConnectToSheets().catch((err) => {
      if (err instanceof Error && err.message === 'MISSING_CLIENT_ID') {
        setSyncModalOpen(true)
      }
    })
  }, [library])

  const handleAssignBookToMonth = useCallback(
    async (book: Book, plannedMonth: string) => {
      await library.saveBook(
        {
          isbn: book.isbn,
          title: book.title,
          author: book.author,
          language: book.language,
          pageCount: book.pageCount != null ? String(book.pageCount) : '',
          genre: book.genre,
          status: book.status,
          plannedDate: plannedMonth,
          startedDate: book.startedDate,
          finishedDate: book.finishedDate,
          notesOrCoverUrl: book.notesOrCoverUrl || book.coverUrl || '',
          digitalLink: book.digitalLink,
        },
        book,
      )
    },
    [library],
  )

  return (
    <AppShell
      activeSection={activeSection}
      onSelectSection={setActiveSection}
      onOpenScanner={() => setActiveSection('scanner')}
      onSyncNow={handleOneTapSync}
      onOpenGoogleSync={() => setSyncModalOpen(true)}
      isOnline={isOnline}
      isGoogleConnected={library.isGoogleConnected}
      isSyncing={library.isSyncing}
      pendingCount={library.totalPendingCount}
      canInstall={canInstall}
      onInstall={() => {
        void promptInstall()
      }}
    >
      {activeSection === 'library' && (
        <LibraryView
          books={library.books}
          offlineQueue={library.offlineQueue}
          isOnline={isOnline}
          isGoogleConnected={library.isGoogleConnected}
          isSyncing={library.isSyncing}
          totalPendingCount={library.totalPendingCount}
          onOpenScanner={() => setActiveSection('scanner')}
          onAddManual={() => setBookFormState({})}
          onEditBook={(book) => setBookFormState({ editingBook: book })}
          onOpenSyncSettings={() => setSyncModalOpen(true)}
          onSyncNow={handleOneTapSync}
        />
      )}

      {activeSection === 'plan' && (
        <PlanView
          books={library.books}
          onEditBook={(book) => setBookFormState({ editingBook: book })}
          onAssignBookToMonth={handleAssignBookToMonth}
          onAddNewBookForMonth={(plannedMonth) =>
            setBookFormState({ defaultPlannedDate: plannedMonth })
          }
          onOpenScanner={() => setActiveSection('scanner')}
        />
      )}

      {activeSection === 'scanner' && (
        <Suspense
          fallback={
            <div className="flex flex-1 items-center justify-center py-20 text-sm text-slate-400">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-sky-400" />
              Loading barcode scanner…
            </div>
          }
        >
          <ScannerScreen
            isOnline={isOnline}
            offlineQueue={library.offlineQueue}
            isSyncing={library.isSyncing}
            findDuplicateBook={(isbn) => library.findDuplicateBook(isbn)}
            onBookResolved={(draft) => setBookFormState(draft)}
            onEditDuplicate={(existingBook) => setBookFormState({ editingBook: existingBook })}
            onQueueOfflineIsbn={library.queueOfflineIsbn}
            onRemoveOfflineIsbn={library.removeOfflineQueueItem}
            onSyncOfflineQueue={handleOneTapSync}
          />
        </Suspense>
      )}

      {activeSection === 'status' && (
        <section className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
          <div className="space-y-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-50 sm:text-3xl">
              PWA, Offline & Sync Status
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-slate-400 sm:text-base">
              Configured for Android and Chromebook installation with standalone window chrome, responsive maskable icons, offline ISBN queueing, and Google Sheets sync.
            </p>
          </div>

          <div className="divide-y divide-slate-800/80 rounded-2xl border border-slate-800/90 bg-[#0F172A]/80">
            <div className="flex items-center justify-between gap-4 px-5 py-4">
              <div className="flex items-center gap-3">
                <FileSpreadsheet className="h-5 w-5 text-emerald-400" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold text-slate-100">Google Sheets Sync</p>
                  <p className="text-xs text-slate-400">
                    {library.isGoogleConnected && library.googleProfile
                      ? `Linked as ${library.googleProfile.email}`
                      : `Target sheet: ${library.syncSettings.sheetName} (${library.syncSettings.spreadsheetId.slice(0, 12)}…)`}
                  </p>
                </div>
              </div>
              <button
                id="status-open-google-sync-btn"
                type="button"
                onClick={() => setSyncModalOpen(true)}
                className="rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                {library.isGoogleConnected ? 'Manage' : 'Connect'}
              </button>
            </div>

            <div className="flex items-center justify-between gap-4 px-5 py-4">
              <div className="flex items-center gap-3">
                <Smartphone className="h-5 w-5 text-sky-400" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold text-slate-100">Display & Theme</p>
                  <p className="text-xs text-slate-400">
                    Standalone mode · Theme & background #0F172A
                  </p>
                </div>
              </div>
              <span className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200">
                {isInstalled ? 'Installed' : 'Browser Mode'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-4 px-5 py-4">
              <div className="flex items-center gap-3">
                <ShieldCheck className="h-5 w-5 text-sky-400" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold text-slate-100">Service Worker</p>
                  <p className="text-xs text-slate-400">
                    Workbox precache + runtime caching via vite-plugin-pwa
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {swStatus === 'update'
                  ? 'Update Ready'
                  : swStatus === 'ready'
                    ? 'Active'
                    : 'Registering'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-4 px-5 py-4">
              <div className="flex items-center gap-3">
                <WifiOff className="h-5 w-5 text-sky-400" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold text-slate-100">Offline Fallback & Queue</p>
                  <p className="text-xs text-slate-400">
                    {library.totalPendingCount} pending item(s) · /offline.html precached
                  </p>
                </div>
              </div>
              <a
                id="offline-fallback-preview-link"
                href={`${import.meta.env.BASE_URL}offline.html`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700"
              >
                Preview
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>
        </section>
      )}

      {/* Book Entry / Edit Form Modal */}
      {bookFormState && (
        <BookFormModal
          initialState={bookFormState}
          isOnline={isOnline}
          isGoogleConnected={library.isGoogleConnected}
          findDuplicateBook={library.findDuplicateBook}
          onSave={async (values, editingBook) => {
            await library.saveBook(values, editingBook)
            if (activeSection === 'scanner') {
              setActiveSection('library')
            }
          }}
          onDelete={(book) => {
            library.deleteLocalBook(book.id)
            notify(`Removed "${book.title}" from local library.`)
          }}
          onClose={() => setBookFormState(null)}
        />
      )}

      {/* Google Sheets OAuth Sync Modal */}
      <GoogleSyncModal
        open={syncModalOpen}
        isOnline={isOnline}
        isConnected={library.isGoogleConnected}
        isSyncing={library.isSyncing}
        profile={library.googleProfile}
        settings={library.syncSettings}
        lastSyncAt={library.lastSyncAt}
        pendingCount={library.totalPendingCount}
        syncError={library.syncError}
        onUpdateSettings={library.updateSyncSettings}
        onConnect={async (override) => {
          await library.connectGoogleDrive(override)
        }}
        onDisconnect={library.disconnectGoogleDrive}
        onSyncNow={async () => {
          await library.syncWithCloud()
        }}
        onClose={() => setSyncModalOpen(false)}
      />

      {/* Status / Update Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-4 right-4 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl border border-slate-700/80 bg-[#0F172A]/95 px-4 py-3 text-sm text-slate-100 shadow-xl backdrop-blur-md animate-in slide-in-from-bottom-4 fade-in duration-200 safe-bottom"
        >
          <span className="truncate">{toastMessage}</span>
          {swStatus === 'update' ? (
            <button
              id="pwa-reload-update-btn"
              type="button"
              onClick={() => {
                void updateSwRef.current?.(true)
              }}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-sky-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-300"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Reload
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              className="shrink-0 text-xs font-medium text-slate-400 hover:text-slate-200"
            >
              Dismiss
            </button>
          )}
        </div>
      )}
    </AppShell>
  )
}

export default App
