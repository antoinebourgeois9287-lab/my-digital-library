export type ReadingStatus = 'not_read' | 'reading' | 'finished'

export type DisplayBadgeStatus = 'finished' | 'reading' | 'planned' | 'not_read'

export type SyncStatus = 'synced' | 'pending_create' | 'pending_update' | 'local_only'

export interface Book {
  id: string
  isbn: string
  title: string
  author: string
  language: string
  pageCount: number | null
  genre: string
  status: ReadingStatus
  plannedDate: string
  startedDate: string
  finishedDate: string
  notesOrCoverUrl: string
  digitalLink: string
  coverUrl?: string
  sheetRowNumber?: number
  syncStatus: SyncStatus
  createdAt: string
  updatedAt: string
}

export interface BookFormValues {
  isbn: string
  title: string
  author: string
  language: string
  pageCount: string
  genre: string
  status: ReadingStatus
  plannedDate: string
  startedDate: string
  finishedDate: string
  notesOrCoverUrl: string
  digitalLink: string
}

export interface PendingOfflineIsbn {
  id: string
  isbn: string
  scannedAt: string
  error?: string
}

export interface GoogleSyncSettings {
  clientId: string
  spreadsheetId: string
  sheetName: string
}

export interface GoogleUserProfile {
  email: string
  name: string
  picture?: string
}

export const DEFAULT_SPREADSHEET_ID =
  import.meta.env.VITE_GOOGLE_SHEET_ID ||
  '1h4jfJ85DyORym5i7W11yneijRg9m2pRgy8GFOuueb94'

export const DEFAULT_SHEET_NAME =
  import.meta.env.VITE_GOOGLE_SHEET_NAME || 'Sheet1'

export function getDisplayBadgeStatus(book: Pick<Book, 'status' | 'plannedDate'>): DisplayBadgeStatus {
  if (book.status === 'finished') return 'finished'
  if (book.status === 'reading') return 'reading'
  if (book.plannedDate.trim().length > 0) return 'planned'
  return 'not_read'
}

/**
 * Map UI ReadingStatus to the Google Sheet data validation values ("Read", "In Progress", "Unread").
 */
export function readingStatusToSheetValue(status: ReadingStatus): string {
  switch (status) {
    case 'finished':
      return 'Read'
    case 'reading':
      return 'In Progress'
    case 'not_read':
    default:
      return 'Unread'
  }
}

/**
 * Parse Google Sheet status text (supports both sheet dropdown values and friendly labels).
 */
export function sheetValueToReadingStatus(value: string | undefined): ReadingStatus {
  const normalized = (value ?? '').trim().toLowerCase()
  if (normalized === 'read' || normalized === 'finished' || normalized === 'completed' || normalized === 'done') {
    return 'finished'
  }
  if (
    normalized === 'in progress' ||
    normalized === 'reading' ||
    normalized === 'currently reading'
  ) {
    return 'reading'
  }
  return 'not_read'
}

export function extractCoverUrl(notesOrCoverUrl: string, explicitCover?: string): string | undefined {
  if (explicitCover) {
    if (/^data:image\//i.test(explicitCover)) return explicitCover
    if (/^https?:\/\//i.test(explicitCover)) {
      return explicitCover.replace(/^http:\/\//i, 'https://')
    }
  }
  const trimmed = notesOrCoverUrl.trim()
  if (/^data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed
  }
  if (/^https?:\/\/\S+/i.test(trimmed)) {
    const firstToken = trimmed.split(/\s+/)[0]
    return firstToken.replace(/^http:\/\//i, 'https://')
  }
  const match = trimmed.match(/https?:\/\/[^\s]+/i)
  if (match) {
    return match[0].replace(/^http:\/\//i, 'https://')
  }
  return undefined
}
