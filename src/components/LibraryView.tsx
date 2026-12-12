import {
  BookMarked,
  BookOpen,
  Calendar,
  Cloud,
  CloudOff,
  FileSpreadsheet,
  LayoutGrid,
  List,
  Plus,
  RefreshCw,
  ScanBarcode,
  Search,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { formatPlannedMonth } from '../lib/dates'
import {
  getDisplayBadgeStatus,
  type Book,
  type DisplayBadgeStatus,
  type PendingOfflineIsbn,
} from '../types/book'

interface LibraryViewProps {
  books: Book[]
  offlineQueue: PendingOfflineIsbn[]
  isOnline: boolean
  isGoogleConnected: boolean
  isSyncing: boolean
  totalPendingCount: number
  onOpenScanner: () => void
  onAddManual: () => void
  onEditBook: (book: Book) => void
  onOpenSyncSettings: () => void
  onSyncNow: () => void
}

type StatusFilter = 'all' | DisplayBadgeStatus
type SortOption = 'recent' | 'title' | 'author' | 'pages'
type ViewMode = 'grid' | 'list'

const BADGE_STYLES: Record<
  DisplayBadgeStatus,
  { label: string; badgeClass: string; activePillClass: string }
> = {
  finished: {
    label: 'Finished',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30',
    activePillClass: 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-500/40',
  },
  reading: {
    label: 'Reading',
    badgeClass: 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30',
    activePillClass: 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-500/40',
  },
  planned: {
    label: 'Planned',
    badgeClass: 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30',
    activePillClass: 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-500/40',
  },
  not_read: {
    label: 'Not Read',
    badgeClass: 'bg-slate-800 text-slate-300 ring-1 ring-slate-700',
    activePillClass: 'bg-slate-700 text-slate-100 ring-1 ring-slate-600',
  },
}

function getRelevantDateLabel(book: Book): string | null {
  if (book.status === 'finished' && book.finishedDate) {
    return `Finished ${book.finishedDate}`
  }
  if (book.status === 'reading' && book.startedDate) {
    return `Started ${book.startedDate}`
  }
  if (book.plannedDate) {
    return `Planned ${formatPlannedMonth(book.plannedDate, 'short')}`
  }
  return null
}

function hasMissingInfo(book: Book): boolean {
  return (
    !book.author.trim() ||
    !book.genre.trim() ||
    !book.language.trim() ||
    !book.pageCount ||
    !book.coverUrl
  )
}

function BookCover({ book, size = 'card' }: { book: Book; size?: 'card' | 'list' }) {
  const [failed, setFailed] = useState(false)
  const dims = size === 'card' ? 'h-32 w-22 sm:h-36 sm:w-24' : 'h-16 w-12'

  if (book.coverUrl && !failed) {
    return (
      <img
        src={book.coverUrl}
        alt={book.title}
        loading="lazy"
        onError={() => setFailed(true)}
        className={`${dims} shrink-0 rounded-lg border border-slate-800 bg-slate-900 object-cover shadow-md`}
      />
    )
  }

  const initials = book.title
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('')

  return (
    <div
      aria-hidden="true"
      className={`${dims} flex shrink-0 flex-col items-center justify-center rounded-lg border border-dashed border-slate-700/80 bg-gradient-to-br from-slate-800/80 to-slate-900 px-2 text-center shadow-inner`}
    >
      <BookOpen className="mb-1 h-4 w-4 text-sky-400/75" />
      <span className="font-display text-xs font-bold tracking-wider text-slate-300">
        {initials || 'BK'}
      </span>
      {size === 'card' && (
        <span className="mt-1 text-[10px] text-slate-500 line-through">Cover</span>
      )}
    </div>
  )
}

export function LibraryView({
  books,
  offlineQueue,
  isOnline,
  isGoogleConnected,
  isSyncing,
  totalPendingCount,
  onOpenScanner,
  onAddManual,
  onEditBook,
  onOpenSyncSettings,
  onSyncNow,
}: LibraryViewProps) {
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [missingInfoOnly, setMissingInfoOnly] = useState(false)
  const [genreFilter, setGenreFilter] = useState<string>('all')
  const [sortBy, setSortBy] = useState<SortOption>('recent')
  const [viewMode, setViewMode] = useState<ViewMode>('grid')

  const counts = useMemo(() => {
    const summary: Record<StatusFilter, number> = {
      all: books.length,
      finished: 0,
      reading: 0,
      planned: 0,
      not_read: 0,
    }
    for (const book of books) {
      const badge = getDisplayBadgeStatus(book)
      summary[badge] += 1
    }
    return summary
  }, [books])

  const missingInfoCount = useMemo(
    () => books.filter((book) => hasMissingInfo(book)).length,
    [books],
  )

  const genres = useMemo(() => {
    const set = new Set<string>()
    for (const book of books) {
      if (book.genre.trim()) set.add(book.genre.trim())
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [books])

  const filteredBooks = useMemo(() => {
    const term = query.trim().toLowerCase()
    const matches = books.filter((book) => {
      if (statusFilter !== 'all' && getDisplayBadgeStatus(book) !== statusFilter) {
        return false
      }
      if (missingInfoOnly && !hasMissingInfo(book)) {
        return false
      }
      if (genreFilter !== 'all' && book.genre.trim() !== genreFilter) {
        return false
      }
      if (!term) return true
      return (
        book.title.toLowerCase().includes(term) ||
        book.author.toLowerCase().includes(term) ||
        book.isbn.toLowerCase().includes(term) ||
        book.genre.toLowerCase().includes(term) ||
        book.language.toLowerCase().includes(term)
      )
    })

    return [...matches].sort((a, b) => {
      if (sortBy === 'title') return a.title.localeCompare(b.title)
      if (sortBy === 'author') return a.author.localeCompare(b.author)
      if (sortBy === 'pages') return (b.pageCount ?? 0) - (a.pageCount ?? 0)
      return b.updatedAt.localeCompare(a.updatedAt)
    })
  }, [books, genreFilter, missingInfoOnly, query, sortBy, statusFilter])

  const statusTabs: Array<{ id: StatusFilter; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'reading', label: 'Reading' },
    { id: 'finished', label: 'Finished' },
    { id: 'planned', label: 'Planned' },
    { id: 'not_read', label: 'Not Read' },
  ]

  return (
    <section className="space-y-5 animate-in fade-in slide-in-from-bottom-2 duration-300">
      {/* Header Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-slate-50 sm:text-3xl">
            My Digital Library
          </h1>
          <p className="text-sm text-slate-400">
            {books.length === 0
              ? 'Scan a barcode or connect Google Sheets to populate your collection.'
              : `${books.length} ${books.length === 1 ? 'book' : 'books'} · ${counts.finished} finished · ${counts.reading} reading`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            id="library-sync-sheets-btn"
            type="button"
            disabled={!isOnline || isSyncing}
            onClick={onSyncNow}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-colors active:scale-[0.98] disabled:opacity-50 sm:text-sm ${
              totalPendingCount > 0
                ? 'border-amber-400/50 bg-amber-400/15 text-amber-200 hover:bg-amber-400/25'
                : isGoogleConnected
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20'
                  : 'border-slate-700 bg-slate-800/80 text-slate-100 hover:bg-slate-800'
            }`}
          >
            <RefreshCw
              className={`h-4 w-4 ${
                isSyncing
                  ? 'animate-spin text-sky-400'
                  : totalPendingCount > 0
                    ? 'text-amber-300'
                    : isGoogleConnected
                      ? 'text-emerald-400'
                      : 'text-sky-400'
              }`}
              aria-hidden="true"
            />
            <span>{isSyncing ? 'Syncing…' : 'Sync to Sheets'}</span>
            {totalPendingCount > 0 && (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-400 px-1.5 text-[11px] font-bold text-slate-950">
                {totalPendingCount}
              </span>
            )}
          </button>
          <button
            id="library-add-manual-btn"
            type="button"
            onClick={onAddManual}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 py-2.5 text-xs font-semibold text-slate-100 transition-colors hover:bg-slate-800 sm:text-sm"
          >
            <Plus className="h-4 w-4 text-sky-400" aria-hidden="true" />
            Add Book
          </button>
          <button
            id="library-scan-btn"
            type="button"
            onClick={onOpenScanner}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-400 px-4 py-2.5 text-xs font-semibold text-slate-950 shadow-sm transition-colors hover:bg-sky-300 active:scale-[0.98] sm:text-sm"
          >
            <ScanBarcode className="h-4 w-4" aria-hidden="true" />
            Scan Barcode
          </button>
        </div>
      </div>

      {/* Offline / Pending Sync Banner */}
      {totalPendingCount > 0 && (
        <div
          id="library-pending-sync-banner"
          className="flex flex-col justify-between gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/10 px-4 py-3.5 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5">
            <CloudOff className="mt-0.5 h-4.5 w-4.5 shrink-0 text-amber-300" aria-hidden="true" />
            <div className="text-xs leading-relaxed text-amber-100">
              <span className="font-semibold">
                {totalPendingCount} pending {totalPendingCount === 1 ? 'item' : 'items'}
              </span>{' '}
              ({offlineQueue.length > 0 ? `${offlineQueue.length} offline ISBN(s)` : ''}
              {offlineQueue.length > 0 && totalPendingCount - offlineQueue.length > 0 ? ', ' : ''}
              {totalPendingCount - offlineQueue.length > 0
                ? `${totalPendingCount - offlineQueue.length} book(s) saved locally`
                : ''}
              ) waiting to sync to your Google Sheet.
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              id="library-banner-sync-btn"
              type="button"
              disabled={!isOnline || isSyncing}
              onClick={onSyncNow}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {isSyncing ? 'Syncing…' : 'Sync to Sheets Now'}
            </button>
            <button
              type="button"
              onClick={onOpenSyncSettings}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/30 bg-slate-950/40 px-2.5 py-1.5 text-xs font-medium text-amber-200 hover:bg-slate-950/70"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
              Settings
            </button>
          </div>
        </div>
      )}

      {/* Search, Filter & View Controls */}
      <div className="space-y-3">
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <label htmlFor="library-search-input" className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <input
              id="library-search-input"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search title, author, ISBN, genre, or language…"
              className="w-full rounded-xl border border-slate-800 bg-[#0F172A] py-2.5 pl-10 pr-4 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400/70 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
            />
          </label>

          <div className="flex flex-wrap items-center gap-2">
            {genres.length > 0 && (
              <select
                id="library-genre-filter"
                aria-label="Filter by genre"
                value={genreFilter}
                onChange={(e) => setGenreFilter(e.target.value)}
                className="rounded-xl border border-slate-800 bg-[#0F172A] px-3 py-2.5 text-xs font-medium text-slate-200 focus:border-sky-400/70 focus:outline-none"
              >
                <option value="all">All Genres</option>
                {genres.map((genre) => (
                  <option key={genre} value={genre}>
                    {genre}
                  </option>
                ))}
              </select>
            )}

            <select
              id="library-sort-select"
              aria-label="Sort books"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="rounded-xl border border-slate-800 bg-[#0F172A] px-3 py-2.5 text-xs font-medium text-slate-200 focus:border-sky-400/70 focus:outline-none"
            >
              <option value="recent">Recent</option>
              <option value="title">Title A–Z</option>
              <option value="author">Author A–Z</option>
              <option value="pages">Most Pages</option>
            </select>

            <div
              role="group"
              aria-label="Layout view mode"
              className="inline-flex rounded-xl border border-slate-800 bg-[#0F172A] p-1"
            >
              <button
                id="library-view-grid-btn"
                type="button"
                onClick={() => setViewMode('grid')}
                aria-pressed={viewMode === 'grid'}
                aria-label="Gallery grid view"
                className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
                  viewMode === 'grid'
                    ? 'bg-slate-800 text-sky-400'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                id="library-view-list-btn"
                type="button"
                onClick={() => setViewMode('list')}
                aria-pressed={viewMode === 'list'}
                aria-label="Compact list view"
                className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
                  viewMode === 'list'
                    ? 'bg-slate-800 text-sky-400'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Status Filter Chips */}
        <div className="flex flex-wrap items-center gap-2">
          {statusTabs.map((tab) => {
            const active = statusFilter === tab.id
            const activeStyle =
              tab.id === 'all'
                ? 'bg-slate-100 text-slate-950'
                : BADGE_STYLES[tab.id].activePillClass
            return (
              <button
                key={tab.id}
                id={`filter-status-${tab.id}`}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? activeStyle
                    : 'border border-slate-800 bg-[#0F172A] text-slate-400 hover:border-slate-700 hover:text-slate-200'
                }`}
              >
                <span>{tab.label}</span>
                <span className="opacity-75">{counts[tab.id]}</span>
              </button>
            )
          })}

          {missingInfoCount > 0 && (
            <button
              id="filter-missing-info"
              type="button"
              onClick={() => setMissingInfoOnly((prev) => !prev)}
              aria-pressed={missingInfoOnly}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                missingInfoOnly
                  ? 'bg-rose-500/20 text-rose-200 ring-1 ring-rose-500/40'
                  : 'border border-dashed border-slate-700 bg-[#0F172A] text-slate-400 hover:border-slate-600 hover:text-slate-200'
              }`}
            >
              <span>Missing Info</span>
              <span className="opacity-75">{missingInfoCount}</span>
            </button>
          )}
        </div>
      </div>

      {/* Book Gallery / List Content */}
      {filteredBooks.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-800/90 bg-[#0F172A]/80 px-6 py-14 text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-800/90 text-sky-400 ring-1 ring-slate-700/80">
            <BookMarked className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="text-base font-semibold text-slate-100">
            {books.length === 0 ? 'Your library is empty' : 'No books match your filters'}
          </p>
          <p className="mt-1.5 max-w-md text-sm text-slate-400">
            {books.length === 0
              ? 'Scan a book barcode to autofill details from Google Books, or connect your Google Drive spreadsheet to pull existing entries.'
              : 'Try clearing the search query or selecting a different reading status filter.'}
          </p>
          {books.length === 0 ? (
            <div className="mt-5 flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={onOpenScanner}
                className="inline-flex items-center gap-2 rounded-xl bg-sky-400 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-sky-300"
              >
                <ScanBarcode className="h-4 w-4" aria-hidden="true" />
                Scan First Book
              </button>
              <button
                type="button"
                onClick={onOpenSyncSettings}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-4 py-2.5 text-sm font-medium text-slate-100 hover:bg-slate-800"
              >
                <FileSpreadsheet className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                Connect Google Sheets
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setQuery('')
                setStatusFilter('all')
                setMissingInfoOnly(false)
                setGenreFilter('all')
              }}
              className="mt-4 rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredBooks.map((book) => {
            const badgeKey = getDisplayBadgeStatus(book)
            const badge = BADGE_STYLES[badgeKey]
            const dateLabel = getRelevantDateLabel(book)

            return (
              <article
                key={book.id}
                onClick={() => onEditBook(book)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    onEditBook(book)
                  }
                }}
                tabIndex={0}
                role="button"
                className="group flex cursor-pointer gap-3.5 rounded-2xl border border-slate-800/90 bg-[#0F172A]/85 p-4 text-left shadow-md shadow-slate-950/40 transition-all hover:border-slate-700 hover:bg-[#0F172A] focus:outline-none focus:ring-2 focus:ring-sky-400/50"
              >
                <BookCover book={book} size="card" />

                <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.badgeClass}`}
                      >
                        {badge.label}
                      </span>
                      {book.syncStatus === 'synced' ? (
                        <Cloud
                          className="h-3.5 w-3.5 shrink-0 text-emerald-400/80"
                          aria-label="Synced with Google Sheets"
                        />
                      ) : (
                        <CloudOff
                          className="h-3.5 w-3.5 shrink-0 text-amber-400"
                          aria-label="Pending sync"
                        />
                      )}
                    </div>

                    <h3 className="line-clamp-2 text-sm font-bold leading-snug text-slate-50 group-hover:text-sky-300 transition-colors">
                      {book.title}
                    </h3>
                    {book.author.trim() ? (
                      <p className="truncate text-xs text-slate-400">{book.author}</p>
                    ) : (
                      <p
                        title="Missing author — tap to edit"
                        className="truncate text-xs text-slate-500/85 line-through"
                      >
                        Author
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5 pt-1">
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] text-slate-400">
                      {book.genre.trim() ? (
                        <span className="max-w-full truncate rounded-md bg-slate-800/90 px-2 py-0.5 text-slate-300">
                          {book.genre}
                        </span>
                      ) : (
                        <span
                          title="Missing genre — tap to edit"
                          className="rounded-md border border-dashed border-slate-700/80 bg-slate-900/50 px-2 py-0.5 text-slate-500/90 line-through"
                        >
                          Genre
                        </span>
                      )}

                      {book.language.trim() ? (
                        <span>{book.language}</span>
                      ) : (
                        <span
                          title="Missing language — tap to edit"
                          className="text-slate-500/90 line-through"
                        >
                          Language
                        </span>
                      )}

                      <span aria-hidden="true" className="text-slate-600">
                        ·
                      </span>

                      {book.pageCount ? (
                        <span>{book.pageCount} pp</span>
                      ) : (
                        <span
                          title="Missing page count — tap to edit"
                          className="text-slate-500/90 line-through"
                        >
                          Pages
                        </span>
                      )}
                    </div>
                    {dateLabel && (
                      <p className="flex items-center gap-1 text-[11px] text-slate-500">
                        <Calendar className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>{dateLabel}</span>
                      </p>
                    )}
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      ) : (
        <div className="divide-y divide-slate-800/80 overflow-hidden rounded-2xl border border-slate-800/90 bg-[#0F172A]/85">
          {filteredBooks.map((book) => {
            const badgeKey = getDisplayBadgeStatus(book)
            const badge = BADGE_STYLES[badgeKey]
            const dateLabel = getRelevantDateLabel(book)

            return (
              <div
                key={book.id}
                onClick={() => onEditBook(book)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    onEditBook(book)
                  }
                }}
                tabIndex={0}
                role="button"
                className="flex cursor-pointer items-center gap-3.5 px-4 py-3.5 transition-colors hover:bg-slate-800/40 focus:bg-slate-800/40 focus:outline-none sm:px-5"
              >
                <BookCover book={book} size="list" />

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-sm font-bold text-slate-100">
                      {book.title}
                    </h3>
                    <span
                      className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge.badgeClass}`}
                    >
                      {badge.label}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-400">
                    {book.author.trim() ? (
                      <span className="truncate">{book.author}</span>
                    ) : (
                      <span className="text-slate-500/90 line-through">Author</span>
                    )}
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    {book.genre.trim() ? (
                      <span className="truncate">{book.genre}</span>
                    ) : (
                      <span className="text-slate-500/90 line-through">Genre</span>
                    )}
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    {book.language.trim() ? (
                      <span>{book.language}</span>
                    ) : (
                      <span className="text-slate-500/90 line-through">Language</span>
                    )}
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    {book.pageCount ? (
                      <span>{book.pageCount} pp</span>
                    ) : (
                      <span className="text-slate-500/90 line-through">Pages</span>
                    )}
                    {!book.coverUrl && (
                      <>
                        <span aria-hidden="true" className="text-slate-600">
                          ·
                        </span>
                        <span className="text-slate-500/90 line-through">Cover</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="hidden shrink-0 flex-col items-end gap-1 sm:flex">
                  {dateLabel && (
                    <span className="text-xs text-slate-400">{dateLabel}</span>
                  )}
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                    {book.syncStatus === 'synced' ? (
                      <>
                        <Cloud className="h-3.5 w-3.5 text-emerald-400/80" aria-hidden="true" />
                        Synced
                      </>
                    ) : (
                      <>
                        <CloudOff className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                        Pending
                      </>
                    )}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
