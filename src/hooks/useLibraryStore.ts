import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { normalizeApiError } from '../lib/api'
import { normalizePlannedMonth } from '../lib/dates'
import { lookupBookByIsbn } from '../lib/googleBooks'
import {
  appendBookToSheet,
  fetchBooksFromSheet,
  preloadGoogleIdentityScript,
  requestGoogleOAuthToken,
  revokeGoogleToken,
  updateBookInSheet,
  type GoogleAuthResult,
} from '../lib/googleSheets'
import { canonicalIsbnKey, cleanIsbn } from '../lib/isbn'
import {
  clearGoogleSession,
  extractSpreadsheetId,
  loadBooks,
  loadGoogleSession,
  loadLastSyncAt,
  loadOfflineIsbnQueue,
  loadSyncSettings,
  saveBooks,
  saveGoogleSession,
  saveLastSyncAt,
  saveOfflineIsbnQueue,
  saveSyncSettings,
} from '../lib/storage'
import {
  extractCoverUrl,
  type Book,
  type BookFormValues,
  type GoogleSyncSettings,
  type PendingOfflineIsbn,
} from '../types/book'

export interface SyncSummary {
  resolvedOfflineIsbns: number
  pushedToSheet: number
  pulledFromSheet: number
  skippedDuplicates: number
  message: string
}

export function useLibraryStore(isOnline: boolean, onNotify?: (message: string) => void) {
  const [books, setBooks] = useState<Book[]>(() => loadBooks())
  const [offlineQueue, setOfflineQueue] = useState<PendingOfflineIsbn[]>(() =>
    loadOfflineIsbnQueue(),
  )
  const [syncSettings, setSyncSettings] = useState<GoogleSyncSettings>(() =>
    loadSyncSettings(),
  )
  const [googleAuth, setGoogleAuth] = useState<GoogleAuthResult | null>(() => loadGoogleSession())
  const [isSyncing, setIsSyncing] = useState(false)
  const [syncError, setSyncError] = useState<string | null>(null)
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(() => loadLastSyncAt())

  const booksRef = useRef(books)
  const offlineQueueRef = useRef(offlineQueue)
  const authRef = useRef(googleAuth)
  const settingsRef = useRef(syncSettings)
  const prevOnlineRef = useRef(isOnline)

  useEffect(() => {
    booksRef.current = books
    saveBooks(books)
  }, [books])

  useEffect(() => {
    offlineQueueRef.current = offlineQueue
    saveOfflineIsbnQueue(offlineQueue)
  }, [offlineQueue])

  useEffect(() => {
    authRef.current = googleAuth
    if (googleAuth) {
      saveGoogleSession(googleAuth)
    } else {
      clearGoogleSession()
    }
  }, [googleAuth])

  useEffect(() => {
    settingsRef.current = syncSettings
    saveSyncSettings(syncSettings)
  }, [syncSettings])

  useEffect(() => {
    if (isOnline && syncSettings.clientId) {
      void preloadGoogleIdentityScript().catch(() => {
        // Handled cleanly if script cannot load yet
      })
    }
  }, [isOnline, syncSettings.clientId])

  useEffect(() => {
    if (!googleAuth) return
    const msRemaining = Math.max(0, googleAuth.expiresAt - Date.now() - 15_000)
    const timer = window.setTimeout(() => {
      setGoogleAuth(null)
      authRef.current = null
      clearGoogleSession()
    }, msRemaining)
    return () => window.clearTimeout(timer)
  }, [googleAuth])

  const isGoogleConnected = Boolean(googleAuth)

  const pendingBookCount = useMemo(
    () =>
      books.filter(
        (b) => b.syncStatus === 'pending_create' || b.syncStatus === 'pending_update',
      ).length,
    [books],
  )

  const totalPendingCount = pendingBookCount + offlineQueue.length

  const updateSyncSettings = useCallback((next: Partial<GoogleSyncSettings>) => {
    const merged: GoogleSyncSettings = {
      clientId:
        next.clientId !== undefined ? next.clientId.trim() : settingsRef.current.clientId,
      spreadsheetId:
        next.spreadsheetId !== undefined
          ? extractSpreadsheetId(next.spreadsheetId)
          : settingsRef.current.spreadsheetId,
      sheetName:
        next.sheetName !== undefined
          ? next.sheetName.trim() || 'Sheet1'
          : settingsRef.current.sheetName,
    }
    settingsRef.current = merged
    saveSyncSettings(merged)
    setSyncSettings(merged)
  }, [])

  const findDuplicateBook = useCallback(
    (isbn: string, title?: string, author?: string, excludeId?: string): Book | undefined => {
      const targetKey = canonicalIsbnKey(isbn)
      const normalizedTitle = (title ?? '').trim().toLowerCase()
      const normalizedAuthor = (author ?? '').trim().toLowerCase()

      return booksRef.current.find((book) => {
        if (excludeId && book.id === excludeId) return false
        if (targetKey) {
          const bookKey = canonicalIsbnKey(book.isbn)
          if (bookKey && bookKey === targetKey) return true
        }
        if (normalizedTitle && book.title.trim().toLowerCase() === normalizedTitle) {
          if (!normalizedAuthor || book.author.trim().toLowerCase() === normalizedAuthor) {
            return true
          }
        }
        return false
      })
    },
    [],
  )

  const queueOfflineIsbn = useCallback(
    (rawIsbn: string): { queued: boolean; duplicate?: Book; reason?: string } => {
      const cleaned = cleanIsbn(rawIsbn)
      if (!cleaned) {
        return { queued: false, reason: 'Invalid ISBN.' }
      }
      const existingBook = findDuplicateBook(cleaned)
      if (existingBook) {
        return { queued: false, duplicate: existingBook, reason: 'Already in your library.' }
      }
      const targetKey = canonicalIsbnKey(cleaned)
      const alreadyQueued = offlineQueueRef.current.some(
        (item) => canonicalIsbnKey(item.isbn) === targetKey,
      )
      if (alreadyQueued) {
        return { queued: false, reason: 'Already queued for offline sync.' }
      }

      const item: PendingOfflineIsbn = {
        id: `offline-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        isbn: cleaned,
        scannedAt: new Date().toISOString(),
      }
      setOfflineQueue((prev) => [item, ...prev])
      onNotify?.(`ISBN ${cleaned} cached offline — will look up & sync when online.`)
      return { queued: true }
    },
    [findDuplicateBook, onNotify],
  )

  const removeOfflineQueueItem = useCallback((id: string) => {
    setOfflineQueue((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const deleteLocalBook = useCallback((id: string) => {
    setBooks((prev) => prev.filter((b) => b.id !== id))
  }, [])

  const saveBook = useCallback(
    async (
      values: BookFormValues,
      editingBook?: Book | null,
    ): Promise<{ book: Book; syncedToSheet: boolean; notice: string }> => {
      const now = new Date().toISOString()
      const parsedPages = values.pageCount.trim()
        ? Number.parseInt(values.pageCount.trim(), 10)
        : NaN
      const pageCount = Number.isFinite(parsedPages) && parsedPages > 0 ? parsedPages : null
      const notesOrCoverUrl = values.notesOrCoverUrl.trim()

      const draft: Book = {
        id: editingBook?.id ?? `book-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        isbn: cleanIsbn(values.isbn) || values.isbn.trim(),
        title: values.title.trim() || 'Untitled Book',
        author: values.author.trim(),
        language: values.language.trim(),
        pageCount,
        genre: values.genre.trim(),
        status: values.status,
        plannedDate: normalizePlannedMonth(values.plannedDate),
        startedDate: values.startedDate.trim(),
        finishedDate: values.finishedDate.trim(),
        notesOrCoverUrl,
        digitalLink: values.digitalLink.trim(),
        coverUrl: extractCoverUrl(notesOrCoverUrl, editingBook?.coverUrl),
        sheetRowNumber: editingBook?.sheetRowNumber,
        syncStatus: editingBook?.sheetRowNumber ? 'pending_update' : 'pending_create',
        createdAt: editingBook?.createdAt ?? now,
        updatedAt: now,
      }

      // Persist immediately in local state (offline-first)
      setBooks((prev) => {
        const exists = prev.some((b) => b.id === draft.id)
        if (exists) {
          return prev.map((b) => (b.id === draft.id ? draft : b))
        }
        return [draft, ...prev]
      })

      const activeAuth = authRef.current
      const activeSettings = settingsRef.current
      const canSyncNow =
        isOnline &&
        Boolean(activeAuth && activeAuth.expiresAt > Date.now() + 15_000) &&
        Boolean(activeSettings.spreadsheetId)

      if (!canSyncNow || !activeAuth) {
        const notice = isOnline
          ? 'Saved locally. Connect Google Drive to sync with your spreadsheet.'
          : 'Saved offline. Will sync to Google Sheets automatically when reconnected.'
        onNotify?.(notice)
        return { book: draft, syncedToSheet: false, notice }
      }

      try {
        let finalRowNumber = draft.sheetRowNumber
        if (finalRowNumber) {
          await updateBookInSheet(
            activeAuth.accessToken,
            activeSettings.spreadsheetId,
            activeSettings.sheetName,
            finalRowNumber,
            draft,
          )
        } else {
          finalRowNumber = await appendBookToSheet(
            activeAuth.accessToken,
            activeSettings.spreadsheetId,
            activeSettings.sheetName,
            draft,
          )
        }

        const syncedBook: Book = {
          ...draft,
          sheetRowNumber: finalRowNumber,
          syncStatus: 'synced',
          updatedAt: new Date().toISOString(),
        }

        setBooks((prev) => prev.map((b) => (b.id === syncedBook.id ? syncedBook : b)))
        const ts = new Date().toISOString()
        setLastSyncAt(ts)
        saveLastSyncAt(ts)
        setSyncError(null)

        const notice = editingBook
          ? `Updated "${syncedBook.title}" in Google Sheets.`
          : `Saved "${syncedBook.title}" to Google Sheets.`
        onNotify?.(notice)
        return { book: syncedBook, syncedToSheet: true, notice }
      } catch (err) {
        const normalized = normalizeApiError(err)
        if (normalized.status === 401) {
          setGoogleAuth(null)
          authRef.current = null
          clearGoogleSession()
          const notice = 'Saved locally — Google session expired. Tap Sync to Sheets to push.'
          setSyncError(notice)
          onNotify?.(notice)
          return { book: draft, syncedToSheet: false, notice }
        }
        setSyncError(normalized.message)
        const notice = `Saved locally — Google Sheets sync queued (${normalized.message}).`
        onNotify?.(notice)
        return { book: draft, syncedToSheet: false, notice }
      }
    },
    [isOnline, onNotify],
  )

  const syncWithCloud = useCallback(
    async (explicitAuth?: GoogleAuthResult | null): Promise<SyncSummary> => {
      if (!isOnline) {
        return {
          resolvedOfflineIsbns: 0,
          pushedToSheet: 0,
          pulledFromSheet: 0,
          skippedDuplicates: 0,
          message: 'Offline — queued changes will sync once connected.',
        }
      }

      setIsSyncing(true)
      setSyncError(null)

      let resolvedOfflineIsbns = 0
      let pushedToSheet = 0
      let pulledFromSheet = 0
      let skippedDuplicates = 0

      try {
        let workingBooks = [...booksRef.current]
        const activeAuth = explicitAuth ?? authRef.current
        const activeSettings = settingsRef.current
        const hasValidAuth = Boolean(
          activeAuth && activeAuth.expiresAt > Date.now() + 15_000 && activeSettings.spreadsheetId,
        )

        // 1. Pull existing books from Google Sheets first so duplicate prevention has full truth
        let remoteBooks: Book[] = []
        if (hasValidAuth && activeAuth) {
          remoteBooks = await fetchBooksFromSheet(
            activeAuth.accessToken,
            activeSettings.spreadsheetId,
            activeSettings.sheetName,
          )
          pulledFromSheet = remoteBooks.length
        }

        const remoteIsbnKeys = new Set(
          remoteBooks.map((b) => canonicalIsbnKey(b.isbn)).filter(Boolean),
        )
        const localIsbnKeys = new Set(
          workingBooks.map((b) => canonicalIsbnKey(b.isbn)).filter(Boolean),
        )

        // 2. Resolve any offline-scanned ISBNs via Google Books API
        const remainingQueue: PendingOfflineIsbn[] = []
        for (const queuedItem of offlineQueueRef.current) {
          const key = canonicalIsbnKey(queuedItem.isbn)
          if (key && (remoteIsbnKeys.has(key) || localIsbnKeys.has(key))) {
            skippedDuplicates += 1
            continue
          }

          try {
            const meta = await lookupBookByIsbn(queuedItem.isbn)
            const now = new Date().toISOString()
            const newBook: Book = {
              id: `book-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              isbn: queuedItem.isbn,
              title: meta?.title || `Book (${queuedItem.isbn})`,
              author: meta?.author || '',
              language: meta?.language || '',
              pageCount: meta?.pageCount ?? null,
              genre: meta?.genre || '',
              status: 'not_read',
              plannedDate: '',
              startedDate: '',
              finishedDate: '',
              notesOrCoverUrl: meta?.coverUrl || '',
              digitalLink: meta?.digitalLink || '',
              coverUrl: meta?.coverUrl || undefined,
              syncStatus: 'pending_create',
              createdAt: queuedItem.scannedAt,
              updatedAt: now,
            }
            workingBooks = [newBook, ...workingBooks]
            if (key) localIsbnKeys.add(key)
            resolvedOfflineIsbns += 1
          } catch (err) {
            const normalized = normalizeApiError(err)
            remainingQueue.push({ ...queuedItem, error: normalized.message })
          }
        }
        setOfflineQueue(remainingQueue)

        // 3. Push pending local creates & updates to Google Sheets if signed in
        if (hasValidAuth && activeAuth) {
          const pendingToPush = workingBooks.filter(
            (b) => b.syncStatus === 'pending_create' || b.syncStatus === 'pending_update',
          )

          for (const pending of pendingToPush) {
            const key = canonicalIsbnKey(pending.isbn)
            if (pending.syncStatus === 'pending_create' && key && remoteIsbnKeys.has(key)) {
              skippedDuplicates += 1
              continue
            }

            if (pending.syncStatus === 'pending_update' && pending.sheetRowNumber) {
              await updateBookInSheet(
                activeAuth.accessToken,
                activeSettings.spreadsheetId,
                activeSettings.sheetName,
                pending.sheetRowNumber,
                pending,
              )
              pushedToSheet += 1
            } else {
              const newRow = await appendBookToSheet(
                activeAuth.accessToken,
                activeSettings.spreadsheetId,
                activeSettings.sheetName,
                pending,
              )
              if (key) remoteIsbnKeys.add(key)
              remoteBooks.push({
                ...pending,
                sheetRowNumber: newRow,
                syncStatus: 'synced',
              })
              pushedToSheet += 1
            }
          }

          // Re-fetch clean canonical sheet state after pushes if any writes occurred
          const finalRemote =
            pushedToSheet > 0
              ? await fetchBooksFromSheet(
                  activeAuth.accessToken,
                  activeSettings.spreadsheetId,
                  activeSettings.sheetName,
                )
              : remoteBooks

          // Preserve any local_only entries that aren't in the sheet
          const finalRemoteKeys = new Set(
            finalRemote.map((b) => canonicalIsbnKey(b.isbn)).filter(Boolean),
          )
          const remainingLocalOnly = workingBooks.filter(
            (b) =>
              b.syncStatus === 'local_only' &&
              (!b.isbn || !finalRemoteKeys.has(canonicalIsbnKey(b.isbn))),
          )

          workingBooks = [...finalRemote.reverse(), ...remainingLocalOnly]

          const ts = new Date().toISOString()
          setLastSyncAt(ts)
          saveLastSyncAt(ts)
        }

        setBooks(workingBooks)

        const parts: string[] = []
        if (resolvedOfflineIsbns > 0) parts.push(`${resolvedOfflineIsbns} offline ISBN(s) fetched`)
        if (pushedToSheet > 0) parts.push(`${pushedToSheet} synced to Sheets`)
        if (hasValidAuth && pushedToSheet === 0 && pulledFromSheet >= 0) {
          parts.push(`Loaded ${pulledFromSheet} book(s) from Google Sheets`)
        }
        if (skippedDuplicates > 0) parts.push(`${skippedDuplicates} duplicate(s) skipped`)

        const message =
          parts.length > 0
            ? `${parts.join(' · ')}.`
            : hasValidAuth
              ? 'Library is up to date with Google Sheets.'
              : 'Offline scans processed locally. Sign in to Google Drive to sync.'

        onNotify?.(message)
        return {
          resolvedOfflineIsbns,
          pushedToSheet,
          pulledFromSheet,
          skippedDuplicates,
          message,
        }
      } catch (err) {
        const normalized = normalizeApiError(err)
        if (normalized.status === 401) {
          setGoogleAuth(null)
          authRef.current = null
          clearGoogleSession()
          const msg = 'Google session expired. Tap Sync to Sheets to reconnect.'
          setSyncError(msg)
          onNotify?.(msg)
        } else {
          setSyncError(normalized.message)
          onNotify?.(`Sync failed: ${normalized.message}`)
        }
        return {
          resolvedOfflineIsbns,
          pushedToSheet,
          pulledFromSheet,
          skippedDuplicates,
          message: normalized.message,
        }
      } finally {
        setIsSyncing(false)
      }
    },
    [isOnline, onNotify],
  )

  const connectGoogleDrive = useCallback(
    async (override?: Partial<GoogleSyncSettings>, prompt: 'consent' | '' = '') => {
      setSyncError(null)
      if (override) {
        updateSyncSettings(override)
      }
      const auth = await requestGoogleOAuthToken(settingsRef.current.clientId, prompt)
      setGoogleAuth(auth)
      authRef.current = auth
      saveGoogleSession(auth)
      await syncWithCloud(auth)
      return auth
    },
    [syncWithCloud, updateSyncSettings],
  )

  const syncOrConnectToSheets = useCallback(async () => {
    if (!isOnline) {
      onNotify?.('You are offline. Books are saved locally and will sync when reconnected.')
      return
    }
    const activeAuth = authRef.current
    const hasValidAuth = Boolean(activeAuth && activeAuth.expiresAt > Date.now() + 15_000)
    if (hasValidAuth) {
      await syncWithCloud(activeAuth)
      return
    }
    if (!settingsRef.current.clientId) {
      onNotify?.('Add your Google Client ID in Sync Settings first.')
      throw new Error('MISSING_CLIENT_ID')
    }
    try {
      await connectGoogleDrive(undefined, '')
    } catch (err) {
      const normalized = normalizeApiError(err)
      setSyncError(normalized.message)
      onNotify?.(`Google sync failed: ${normalized.message}`)
    }
  }, [connectGoogleDrive, isOnline, onNotify, syncWithCloud])

  const disconnectGoogleDrive = useCallback(() => {
    if (authRef.current?.accessToken) {
      revokeGoogleToken(authRef.current.accessToken)
    }
    setGoogleAuth(null)
    authRef.current = null
    clearGoogleSession()
    onNotify?.('Disconnected from Google Drive.')
  }, [onNotify])

  // Auto-sync queued offline ISBNs & pending books when reconnecting to the network
  useEffect(() => {
    const wasOffline = !prevOnlineRef.current
    prevOnlineRef.current = isOnline
    if (wasOffline && isOnline) {
      const hasWork =
        offlineQueueRef.current.length > 0 ||
        booksRef.current.some(
          (b) => b.syncStatus === 'pending_create' || b.syncStatus === 'pending_update',
        )
      if (hasWork) {
        void syncWithCloud()
      }
    }
  }, [isOnline, syncWithCloud])

  return {
    books,
    offlineQueue,
    syncSettings,
    googleProfile: googleAuth?.profile ?? null,
    isGoogleConnected,
    isSyncing,
    syncError,
    lastSyncAt,
    pendingBookCount,
    totalPendingCount,
    updateSyncSettings,
    findDuplicateBook,
    queueOfflineIsbn,
    removeOfflineQueueItem,
    saveBook,
    deleteLocalBook,
    connectGoogleDrive,
    disconnectGoogleDrive,
    syncWithCloud,
    syncOrConnectToSheets,
  }
}
