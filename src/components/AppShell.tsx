import {
  BookOpen,
  Cloud,
  CloudOff,
  Download,
  Menu,
  RefreshCw,
  ScanBarcode,
  Settings2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'

export type NavSection = 'library' | 'plan' | 'scanner' | 'status'

interface AppShellProps {
  activeSection: NavSection
  onSelectSection: (section: NavSection) => void
  onOpenScanner: () => void
  onSyncNow: () => void
  onOpenGoogleSync: () => void
  isOnline: boolean
  isGoogleConnected: boolean
  isSyncing: boolean
  pendingCount: number
  canInstall: boolean
  onInstall: () => void
  children: ReactNode
}

const NAV_ITEMS: Array<{ id: NavSection; label: string }> = [
  { id: 'library', label: 'Library' },
  { id: 'plan', label: 'Plan' },
  { id: 'scanner', label: 'Scanner' },
  { id: 'status', label: 'PWA & Offline' },
]

export function AppShell({
  activeSection,
  onSelectSection,
  onOpenScanner,
  onSyncNow,
  onOpenGoogleSync,
  isOnline,
  isGoogleConnected,
  isSyncing,
  pendingCount,
  canInstall,
  onInstall,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const handleNavigate = (section: NavSection) => {
    onSelectSection(section)
    setMobileMenuOpen(false)
  }

  return (
    <div className="flex min-h-dvh flex-col bg-[#0B1120] text-slate-50">
      {/* Sticky Top Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#0F172A]/95 backdrop-blur-md safe-top">
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
          {/* Brand */}
          <button
            id="nav-brand-btn"
            type="button"
            onClick={() => handleNavigate('library')}
            className="flex min-w-0 items-center gap-2.5 text-left focus:outline-none"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-800/90 ring-1 ring-slate-700/80">
              <BookOpen className="h-4.5 w-4.5 text-sky-400" aria-hidden="true" />
            </span>
            <span className="truncate font-display text-base font-bold tracking-tight text-slate-50 sm:text-lg">
              My Digital Library
            </span>
          </button>

          {/* Desktop / Chromebook inline navigation */}
          <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
            {NAV_ITEMS.map((item) => {
              const active = activeSection === item.id
              return (
                <button
                  key={item.id}
                  id={`nav-desktop-${item.id}`}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-slate-800 text-slate-50'
                      : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
                  }`}
                >
                  {item.label}
                </button>
              )
            })}
          </nav>

          {/* Right actions */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* Direct One-Tap Sync to Google Sheets Button */}
            <button
              id="nav-sync-now-btn"
              type="button"
              disabled={!isOnline || isSyncing}
              onClick={onSyncNow}
              title={
                pendingCount > 0
                  ? `Sync ${pendingCount} pending item(s) to Google Sheets`
                  : isGoogleConnected
                    ? 'Sync with Google Sheets now'
                    : 'Sign in & sync to Google Sheets'
              }
              className={`relative inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition-colors active:scale-[0.98] disabled:opacity-50 sm:px-3 ${
                pendingCount > 0
                  ? 'border-amber-400/50 bg-amber-400/15 text-amber-200 hover:bg-amber-400/25'
                  : isGoogleConnected
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20'
                    : 'border-slate-700/80 bg-slate-800/80 text-slate-200 hover:bg-slate-800'
              }`}
            >
              {isSyncing ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-sky-400" aria-hidden="true" />
              ) : isGoogleConnected ? (
                <Cloud className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              ) : (
                <CloudOff className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              )}
              <span>{isSyncing ? 'Syncing' : 'Sync'}</span>
              {pendingCount > 0 && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 text-[10px] font-bold text-slate-950">
                  {pendingCount}
                </span>
              )}
            </button>

            {/* Google Sync Settings Modal Button */}
            <button
              id="nav-google-sync-btn"
              type="button"
              onClick={onOpenGoogleSync}
              aria-label="Google Sheets sync settings"
              title="Google Sheets sync settings"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-800 bg-slate-900 text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100"
            >
              <Settings2 className="h-4 w-4" aria-hidden="true" />
            </button>

            {canInstall && (
              <button
                id="pwa-install-btn"
                type="button"
                onClick={onInstall}
                className="hidden items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/90 px-3 py-2 text-xs font-semibold text-slate-100 transition-colors hover:bg-slate-700 sm:inline-flex"
              >
                <Download className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                <span>Install</span>
              </button>
            )}

            <button
              id="nav-scan-btn"
              type="button"
              onClick={onOpenScanner}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-400 px-3 py-2 text-xs font-semibold text-slate-950 shadow-sm transition-colors hover:bg-sky-300 active:scale-[0.98] sm:px-3.5 sm:text-sm"
            >
              <ScanBarcode className="h-4 w-4" aria-hidden="true" />
              <span>Scan</span>
            </button>

            <button
              id="mobile-menu-toggle"
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-drawer"
              aria-label="Toggle navigation menu"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-800 bg-slate-900 text-slate-300 transition-colors hover:bg-slate-800 hover:text-slate-50 md:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile slide-down navigation menu */}
        {mobileMenuOpen && (
          <nav
            id="mobile-nav-drawer"
            aria-label="Mobile navigation"
            className="border-t border-slate-800/80 bg-[#0F172A] px-4 py-3 md:hidden animate-in slide-in-from-top-2 fade-in duration-200"
          >
            <div className="flex flex-col gap-1">
              {NAV_ITEMS.map((item) => {
                const active = activeSection === item.id
                return (
                  <button
                    key={item.id}
                    id={`nav-mobile-${item.id}`}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition-colors ${
                      active
                        ? 'bg-slate-800 text-slate-50'
                        : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
                    }`}
                  >
                    <span>{item.label}</span>
                  </button>
                )
              })}
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-slate-800/80 pt-3 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                {isOnline ? (
                  <Wifi className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                ) : (
                  <WifiOff className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                )}
                {isOnline ? 'Online' : 'Offline'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false)
                  onOpenGoogleSync()
                }}
                className="font-semibold text-sky-400"
              >
                {isGoogleConnected ? 'Manage Google Sync' : 'Connect Google Drive'}
              </button>
            </div>
          </nav>
        )}
      </header>

      {/* Offline alert banner when disconnected */}
      {!isOnline && (
        <div
          role="status"
          className="border-b border-amber-500/20 bg-amber-500/10 px-4 py-2 text-center text-xs font-medium text-amber-200 animate-in fade-in duration-200"
        >
          Offline mode — scanned ISBNs and edits are cached locally and will sync to Google Sheets automatically when reconnected.
        </div>
      )}

      {/* Responsive Content Container */}
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 py-6 sm:px-6 sm:py-8 lg:px-8 safe-bottom">
        {children}
      </main>
    </div>
  )
}
