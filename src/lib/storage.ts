import {
  DEFAULT_SHEET_NAME,
  DEFAULT_SPREADSHEET_ID,
  type Book,
  type GoogleSyncSettings,
  type PendingOfflineIsbn,
} from '../types/book'

const BOOKS_KEY = 'mdl_library_books_v1'
const OFFLINE_ISBNS_KEY = 'mdl_offline_isbn_queue_v1'
const SYNC_SETTINGS_KEY = 'mdl_google_sync_settings_v1'
const LAST_SYNC_KEY = 'mdl_last_sync_at_v1'
const GOOGLE_AUTH_KEY = 'mdl_google_auth_session_v1'

export interface StoredGoogleSession {
  accessToken: string
  expiresAt: number
  profile: {
    email: string
    name: string
    picture?: string
  }
}

export function loadGoogleSession(): StoredGoogleSession | null {
  try {
    const raw = localStorage.getItem(GOOGLE_AUTH_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<StoredGoogleSession>
    if (
      typeof parsed.accessToken !== 'string' ||
      typeof parsed.expiresAt !== 'number' ||
      !parsed.profile?.email ||
      parsed.expiresAt <= Date.now() + 15_000
    ) {
      localStorage.removeItem(GOOGLE_AUTH_KEY)
      return null
    }
    return parsed as StoredGoogleSession
  } catch {
    return null
  }
}

export function saveGoogleSession(session: StoredGoogleSession): void {
  try {
    localStorage.setItem(GOOGLE_AUTH_KEY, JSON.stringify(session))
  } catch {
    // Ignore storage quota errors
  }
}

export function clearGoogleSession(): void {
  try {
    localStorage.removeItem(GOOGLE_AUTH_KEY)
  } catch {
    // Ignore storage errors
  }
}

export function loadBooks(): Book[] {
  try {
    const raw = localStorage.getItem(BOOKS_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as Book[]) : []
  } catch {
    return []
  }
}

export function saveBooks(books: Book[]): void {
  try {
    localStorage.setItem(BOOKS_KEY, JSON.stringify(books))
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}

export function loadOfflineIsbnQueue(): PendingOfflineIsbn[] {
  try {
    const raw = localStorage.getItem(OFFLINE_ISBNS_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as PendingOfflineIsbn[]) : []
  } catch {
    return []
  }
}

export function saveOfflineIsbnQueue(items: PendingOfflineIsbn[]): void {
  try {
    localStorage.setItem(OFFLINE_ISBNS_KEY, JSON.stringify(items))
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSyncSettings(): GoogleSyncSettings {
  const envClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID || ''
  try {
    const raw = localStorage.getItem(SYNC_SETTINGS_KEY)
    if (!raw) {
      return {
        clientId: envClientId,
        spreadsheetId: DEFAULT_SPREADSHEET_ID,
        sheetName: DEFAULT_SHEET_NAME,
      }
    }
    const parsed = JSON.parse(raw) as Partial<GoogleSyncSettings>
    return {
      clientId: parsed.clientId || envClientId,
      spreadsheetId: parsed.spreadsheetId || DEFAULT_SPREADSHEET_ID,
      sheetName: parsed.sheetName || DEFAULT_SHEET_NAME,
    }
  } catch {
    return {
      clientId: envClientId,
      spreadsheetId: DEFAULT_SPREADSHEET_ID,
      sheetName: DEFAULT_SHEET_NAME,
    }
  }
}

export function saveSyncSettings(settings: GoogleSyncSettings): void {
  try {
    localStorage.setItem(SYNC_SETTINGS_KEY, JSON.stringify(settings))
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLastSyncAt(): string | null {
  try {
    return localStorage.getItem(LAST_SYNC_KEY)
  } catch {
    return null
  }
}

export function saveLastSyncAt(isoTimestamp: string): void {
  try {
    localStorage.setItem(LAST_SYNC_KEY, isoTimestamp)
  } catch {
    // Ignore storage quota errors
  }
}

export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim()
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/)
  if (match) return match[1]
  return trimmed
}
