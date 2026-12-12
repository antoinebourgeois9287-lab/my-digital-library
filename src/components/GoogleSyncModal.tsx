import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  Info,
  Loader2,
  LogIn,
  LogOut,
  RefreshCw,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { preloadGoogleIdentityScript } from '../lib/googleSheets'
import type { GoogleSyncSettings, GoogleUserProfile } from '../types/book'

interface GoogleSyncModalProps {
  open: boolean
  isOnline: boolean
  isConnected: boolean
  isSyncing: boolean
  profile: GoogleUserProfile | null
  settings: GoogleSyncSettings
  lastSyncAt: string | null
  pendingCount: number
  syncError: string | null
  onUpdateSettings: (next: Partial<GoogleSyncSettings>) => void
  onConnect: (override: Partial<GoogleSyncSettings>) => Promise<void>
  onDisconnect: () => void
  onSyncNow: () => Promise<void>
  onClose: () => void
}

export function GoogleSyncModal({
  open,
  isOnline,
  isConnected,
  isSyncing,
  profile,
  settings,
  lastSyncAt,
  pendingCount,
  syncError,
  onUpdateSettings,
  onConnect,
  onDisconnect,
  onSyncNow,
  onClose,
}: GoogleSyncModalProps) {
  const [clientId, setClientId] = useState(settings.clientId)
  const [spreadsheetInput, setSpreadsheetInput] = useState(settings.spreadsheetId)
  const [sheetName, setSheetName] = useState(settings.sheetName)
  const [connecting, setConnecting] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)

  useEffect(() => {
    if (open && isOnline) {
      void preloadGoogleIdentityScript().catch(() => {
        // Handled cleanly if the user clicks Sign in while offline or blocked
      })
    }
  }, [open, isOnline])

  if (!open) return null

  const isEmbeddedIframe = (() => {
    if (typeof window === 'undefined') return false
    try {
      return window.self !== window.top
    } catch {
      return true
    }
  })()

  const currentOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173'
  const sheetUrl = settings.spreadsheetId
    ? `https://docs.google.com/spreadsheets/d/${settings.spreadsheetId}/edit`
    : null

  const handleSaveConfig = () => {
    onUpdateSettings({
      clientId,
      spreadsheetId: spreadsheetInput,
      sheetName,
    })
  }

  const handleConnectClick = async () => {
    setLocalError(null)
    const nextConfig: Partial<GoogleSyncSettings> = {
      clientId,
      spreadsheetId: spreadsheetInput,
      sheetName,
    }
    onUpdateSettings(nextConfig)
    if (!clientId.trim()) {
      setLocalError(
        'Enter your Google OAuth 2.0 Web Client ID below (or set VITE_GOOGLE_CLIENT_ID in .env) to sign in.',
      )
      return
    }
    setConnecting(true)
    try {
      await onConnect(nextConfig)
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Google sign-in failed.')
    } finally {
      setConnecting(false)
    }
  }

  return (
    <div
      id="google-sync-modal-backdrop"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/80 backdrop-blur-sm sm:items-center sm:p-4 animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="google-sync-modal-title"
    >
      <div className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-slate-800 bg-[#0F172A] shadow-2xl sm:rounded-2xl animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200 safe-bottom">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800/90 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="google-sync-modal-title" className="text-base font-bold text-slate-50">
                Google Sheets Sync
              </h2>
              <p className="text-xs text-slate-400">
                OAuth sync to your Google Drive spreadsheet
              </p>
            </div>
          </div>
          <button
            id="google-sync-close-btn"
            type="button"
            onClick={onClose}
            aria-label="Close Google Sync settings"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {/* Connection Status Card */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            {isConnected && profile ? (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3 min-w-0">
                  {profile.picture ? (
                    <img
                      src={profile.picture}
                      alt={profile.name}
                      className="h-10 w-10 shrink-0 rounded-full border border-slate-700"
                    />
                  ) : (
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-sm font-bold text-emerald-300">
                      {profile.name[0]?.toUpperCase() || 'G'}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 truncate text-sm font-semibold text-slate-100">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                      {profile.name}
                    </p>
                    <p className="truncate text-xs text-slate-400">{profile.email}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    id="google-sync-now-btn"
                    type="button"
                    disabled={!isOnline || isSyncing}
                    onClick={() => {
                      handleSaveConfig()
                      void onSyncNow()
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-sky-400 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-300 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    Sync Now
                  </button>
                  <button
                    id="google-disconnect-btn"
                    type="button"
                    onClick={onDisconnect}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    Sign Out
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-slate-100">
                    Link your Google Drive
                  </p>
                  <p className="text-xs text-slate-400">
                    Reads existing rows to prevent duplicates and appends new books directly.
                  </p>
                </div>
                <button
                  id="google-oauth-login-btn"
                  type="button"
                  disabled={!isOnline || connecting}
                  onClick={() => void handleConnectClick()}
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-950 shadow-sm transition-colors hover:bg-white active:scale-[0.98] disabled:opacity-50"
                >
                  {connecting ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <LogIn className="h-4 w-4" aria-hidden="true" />
                  )}
                  Sign in with Google
                </button>
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3 text-xs text-slate-400">
              <span>
                {lastSyncAt
                  ? `Last synced ${new Date(lastSyncAt).toLocaleString()}`
                  : 'Not synced yet'}
              </span>
              {pendingCount > 0 && (
                <span className="font-medium text-amber-300">
                  {pendingCount} pending offline {pendingCount === 1 ? 'change' : 'changes'}
                </span>
              )}
            </div>
          </div>

          {isEmbeddedIframe && (
            <div className="flex items-start gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-sky-200">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" aria-hidden="true" />
              <span>
                Google blocks OAuth popups inside embedded preview frames. Open the app in its own browser tab (and add its origin in Google Cloud Console) to sign in with Google.
              </span>
            </div>
          )}

          {(localError || syncError) && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              <span>{localError || syncError}</span>
            </div>
          )}

          {/* Spreadsheet & OAuth Configuration */}
          <div className="space-y-3.5">
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="google-spreadsheet-id-input"
                  className="text-xs font-medium text-slate-300"
                >
                  Spreadsheet ID or Google Sheets URL
                </label>
                {sheetUrl && (
                  <a
                    href={sheetUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-sky-400 hover:text-sky-300"
                  >
                    Open Sheet
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
              </div>
              <input
                id="google-spreadsheet-id-input"
                type="text"
                value={spreadsheetInput}
                onChange={(e) => setSpreadsheetInput(e.target.value)}
                onBlur={handleSaveConfig}
                placeholder="Paste spreadsheet URL or ID"
                className="w-full rounded-xl border border-slate-700/80 bg-slate-900/90 px-3.5 py-2.5 font-mono text-xs text-slate-100 placeholder:font-sans placeholder:text-slate-500 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
              />
            </div>

            <div className="grid gap-3.5 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="google-client-id-input"
                  className="mb-1.5 block text-xs font-medium text-slate-300"
                >
                  Google OAuth Web Client ID
                </label>
                <input
                  id="google-client-id-input"
                  type="text"
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  onBlur={handleSaveConfig}
                  placeholder="xxxx.apps.googleusercontent.com"
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-900/90 px-3.5 py-2.5 font-mono text-xs text-slate-100 placeholder:font-sans placeholder:text-slate-500 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
                />
              </div>

              <div>
                <label
                  htmlFor="google-sheet-name-input"
                  className="mb-1.5 block text-xs font-medium text-slate-300"
                >
                  Sheet Tab
                </label>
                <input
                  id="google-sheet-name-input"
                  type="text"
                  value={sheetName}
                  onChange={(e) => setSheetName(e.target.value)}
                  onBlur={handleSaveConfig}
                  placeholder="Sheet1"
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-900/90 px-3.5 py-2.5 text-xs text-slate-100 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
                />
              </div>
            </div>

            <details className="rounded-xl border border-slate-800 bg-slate-950/50 px-3.5 py-2.5 text-xs text-slate-400">
              <summary className="cursor-pointer font-medium text-slate-300">
                Google Cloud OAuth setup & sheet column mapping
              </summary>
              <div className="mt-2.5 space-y-2 leading-relaxed">
                <p>
                  1. In Google Cloud Console, enable the <strong className="text-slate-200">Google Sheets API</strong> and create a Web Application OAuth Client ID.
                </p>
                <p>
                  2. Add <code className="rounded bg-slate-800 px-1 py-0.5 text-sky-300">{currentOrigin}</code> under Authorized JavaScript origins.
                </p>
                <p>
                  3. Columns synced (<code className="text-slate-200">{sheetName || 'Sheet1'}!A:L</code>): ISBN, Title, Author, Language, Pages, Genre, Read Status (<code className="text-slate-200">Read / In Progress / Unread</code>), Plan Date, Started Date, Finished Date, Notes/Cover URL, Digital Link.
                </p>
              </div>
            </details>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-800/90 bg-slate-950/60 px-5 py-3.5">
          <button
            type="button"
            onClick={() => {
              handleSaveConfig()
              onClose()
            }}
            className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
