import { apiClient } from './api'
import { normalizePlannedMonth } from './dates'
import {
  extractCoverUrl,
  readingStatusToSheetValue,
  sheetValueToReadingStatus,
  type Book,
  type GoogleUserProfile,
} from '../types/book'

const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client'
const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets'
const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
].join(' ')

interface TokenResponse {
  access_token?: string
  expires_in?: number
  error?: string
  error_description?: string
}

interface GoogleTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void
}

interface GoogleAccountsOauth2 {
  initTokenClient: (config: {
    client_id: string
    scope: string
    callback: (response: TokenResponse) => void
    error_callback?: (error: { type: string; message?: string }) => void
  }) => GoogleTokenClient
  revoke: (token: string, callback?: () => void) => void
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: GoogleAccountsOauth2
      }
    }
  }
}

let gisLoadPromise: Promise<void> | null = null

export function preloadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Sign-In is only available in the browser.'))
  }
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve()
  }
  if (gisLoadPromise) return gisLoadPromise

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GIS_SCRIPT_URL}"]`,
    )
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true })
      existing.addEventListener(
        'error',
        () => reject(new Error('Failed to load Google Identity Services.')),
        { once: true },
      )
      return
    }

    const script = document.createElement('script')
    script.src = GIS_SCRIPT_URL
    script.async = true
    script.defer = true
    script.onload = () => resolve()
    script.onerror = () => {
      gisLoadPromise = null
      reject(new Error('Failed to load Google Identity Services. Check your internet connection.'))
    }
    document.head.appendChild(script)
  })

  return gisLoadPromise
}

export interface GoogleAuthResult {
  accessToken: string
  expiresAt: number
  profile: GoogleUserProfile
}

export async function requestGoogleOAuthToken(
  clientId: string,
  prompt: 'consent' | '' = 'consent',
): Promise<GoogleAuthResult> {
  const trimmedClientId = clientId.trim()
  if (!trimmedClientId) {
    throw new Error(
      'Enter your Google OAuth Client ID in Sync Settings (or set VITE_GOOGLE_CLIENT_ID) to sign in.',
    )
  }

  if (!window.google?.accounts?.oauth2) {
    await preloadGoogleIdentityScript()
  }
  const oauth2 = window.google?.accounts?.oauth2
  if (!oauth2) {
    throw new Error('Google Identity Services did not initialize properly.')
  }

  const tokenResult = await new Promise<{ accessToken: string; expiresIn: number }>(
    (resolve, reject) => {
      const client = oauth2.initTokenClient({
        client_id: trimmedClientId,
        scope: GOOGLE_SCOPES,
        callback: (response) => {
          if (response.error || !response.access_token) {
            reject(
              new Error(
                response.error_description ||
                  response.error ||
                  'Google authorization was not granted.',
              ),
            )
            return
          }
          resolve({
            accessToken: response.access_token,
            expiresIn: response.expires_in ?? 3600,
          })
        },
        error_callback: (err) => {
          reject(new Error(err.message || `Google OAuth error (${err.type}).`))
        },
      })

      client.requestAccessToken({ prompt })
    },
  )

  const profileRes = await apiClient.get<GoogleUserProfile>(
    'https://www.googleapis.com/oauth2/v3/userinfo',
    {
      headers: {
        Authorization: `Bearer ${tokenResult.accessToken}`,
      },
    },
  )

  return {
    accessToken: tokenResult.accessToken,
    expiresAt: Date.now() + tokenResult.expiresIn * 1000,
    profile: profileRes.data,
  }
}

export function revokeGoogleToken(accessToken: string): void {
  try {
    window.google?.accounts?.oauth2?.revoke(accessToken)
  } catch {
    // Ignore revoke failures when offline or script unloaded
  }
}

/**
 * Exact 12-column schema matching My Digital Library Sheet1 (A:L):
 * A: Barcode / ISBN
 * B: Title
 * C: Author
 * D: Language
 * E: Number of Pages
 * F: Kind / Genre
 * G: Read Status ("Read" | "In Progress" | "Unread")
 * H: Plan to Read Date
 * I: Date Started
 * J: Date Finished
 * K: Notes / Cover Image URL
 * L: DIgital Link
 */
export function bookToSheetRow(book: Book): string[] {
  return [
    book.isbn,
    book.title,
    book.author,
    book.language,
    book.pageCount != null ? String(book.pageCount) : '',
    book.genre,
    readingStatusToSheetValue(book.status),
    book.plannedDate,
    book.startedDate,
    book.finishedDate,
    book.notesOrCoverUrl || book.coverUrl || '',
    book.digitalLink,
  ]
}

function parseRowNumberFromRange(updatedRange: string | undefined): number | undefined {
  if (!updatedRange) return undefined
  const match = updatedRange.match(/![A-Z]+(\d+)/i)
  if (!match) return undefined
  const num = Number.parseInt(match[1], 10)
  return Number.isFinite(num) ? num : undefined
}

function normalizeSheetDate(raw: string | undefined): string {
  const val = (raw ?? '').trim()
  if (!val) return ''
  // Already ISO YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return val
  // Support DD/MM/YYYY or MM/DD/YYYY gracefully when parseable
  const parsed = new Date(val)
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10)
  }
  return val
}

export async function fetchBooksFromSheet(
  accessToken: string,
  spreadsheetId: string,
  sheetName: string,
): Promise<Book[]> {
  const encodedRange = encodeURIComponent(`${sheetName}!A2:L`)
  const response = await apiClient.get<{ values?: string[][] }>(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodedRange}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  )

  const rows = response.data.values ?? []
  const now = new Date().toISOString()
  const books: Book[] = []

  rows.forEach((row, idx) => {
    const isbn = (row[0] ?? '').trim()
    const title = (row[1] ?? '').trim()
    if (!isbn && !title) return

    const pageRaw = (row[4] ?? '').trim()
    const parsedPages = pageRaw ? Number.parseInt(pageRaw, 10) : NaN
    const notesOrCoverUrl = (row[10] ?? '').trim()
    const rowNumber = idx + 2

    books.push({
      id: `sheet-row-${rowNumber}-${isbn || title.slice(0, 16)}`,
      isbn,
      title: title || 'Untitled Book',
      author: (row[2] ?? '').trim(),
      language: (row[3] ?? '').trim(),
      pageCount: Number.isFinite(parsedPages) && parsedPages > 0 ? parsedPages : null,
      genre: (row[5] ?? '').trim(),
      status: sheetValueToReadingStatus(row[6]),
      plannedDate: normalizePlannedMonth(row[7]),
      startedDate: normalizeSheetDate(row[8]),
      finishedDate: normalizeSheetDate(row[9]),
      notesOrCoverUrl,
      digitalLink: (row[11] ?? '').trim(),
      coverUrl: extractCoverUrl(notesOrCoverUrl),
      sheetRowNumber: rowNumber,
      syncStatus: 'synced',
      createdAt: now,
      updatedAt: now,
    })
  })

  return books
}

export async function appendBookToSheet(
  accessToken: string,
  spreadsheetId: string,
  sheetName: string,
  book: Book,
): Promise<number | undefined> {
  const encodedRange = encodeURIComponent(`${sheetName}!A:L`)
  const response = await apiClient.post<{
    updates?: { updatedRange?: string }
  }>(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodedRange}:append`,
    {
      values: [bookToSheetRow(book)],
    },
    {
      params: {
        valueInputOption: 'USER_ENTERED',
        insertDataOption: 'INSERT_ROWS',
      },
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  )

  return parseRowNumberFromRange(response.data.updates?.updatedRange)
}

export async function updateBookInSheet(
  accessToken: string,
  spreadsheetId: string,
  sheetName: string,
  rowNumber: number,
  book: Book,
): Promise<void> {
  const encodedRange = encodeURIComponent(`${sheetName}!A${rowNumber}:L${rowNumber}`)
  await apiClient.put(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodedRange}`,
    {
      values: [bookToSheetRow(book)],
    },
    {
      params: {
        valueInputOption: 'USER_ENTERED',
      },
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  )
}
