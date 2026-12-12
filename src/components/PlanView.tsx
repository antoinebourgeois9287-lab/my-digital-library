import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Plus,
  ScanBarcode,
  Search,
  Target,
  X,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import {
  MONTH_NAMES,
  MONTH_SHORT_NAMES,
  formatPlannedMonth,
  makePlannedMonth,
  parsePlannedMonthParts,
} from '../lib/dates'
import type { Book } from '../types/book'

interface PlanViewProps {
  books: Book[]
  onEditBook: (book: Book) => void
  onAssignBookToMonth: (book: Book, plannedMonth: string) => Promise<void>
  onAddNewBookForMonth: (plannedMonth: string) => void
  onOpenScanner: () => void
}

function MiniCover({ book }: { book: Book }) {
  const [failed, setFailed] = useState(false)
  if (book.coverUrl && !failed) {
    return (
      <img
        src={book.coverUrl}
        alt={book.title}
        loading="lazy"
        onError={() => setFailed(true)}
        className="h-14 w-10 shrink-0 rounded-md border border-slate-700/80 bg-slate-900 object-cover shadow-sm"
      />
    )
  }
  return (
    <div
      aria-hidden="true"
      className="flex h-14 w-10 shrink-0 items-center justify-center rounded-md border border-slate-700/80 bg-slate-800/90 text-sky-400/80"
    >
      <BookOpen className="h-4 w-4" />
    </div>
  )
}

export function PlanView({
  books,
  onEditBook,
  onAssignBookToMonth,
  onAddNewBookForMonth,
  onOpenScanner,
}: PlanViewProps) {
  const [{ currentYear, currentMonth }] = useState(() => {
    const d = new Date()
    return { currentYear: d.getFullYear(), currentMonth: d.getMonth() + 1 }
  })

  const [selectedYear, setSelectedYear] = useState<number>(currentYear)
  const [assigningMonth, setAssigningMonth] = useState<number | null>(null)
  const [pickerQuery, setPickerQuery] = useState('')
  const [savingBookId, setSavingBookId] = useState<string | null>(null)

  // Group books planned in selectedYear into buckets 1..12
  const booksByMonth = useMemo(() => {
    const map: Record<number, Book[]> = {}
    for (let m = 1; m <= 12; m++) map[m] = []
    for (const book of books) {
      const parts = parsePlannedMonthParts(book.plannedDate)
      if (parts && parts.year === selectedYear) {
        map[parts.month].push(book)
      }
    }
    return map
  }, [books, selectedYear])

  // Goal progress for the 1-book-per-month target
  const goalStats = useMemo(() => {
    let plannedMonths = 0
    let finishedMonths = 0
    let readingMonths = 0
    let totalPlannedBooks = 0

    for (let m = 1; m <= 12; m++) {
      const monthBooks = booksByMonth[m]
      totalPlannedBooks += monthBooks.length
      if (monthBooks.length > 0) {
        plannedMonths += 1
        if (monthBooks.some((b) => b.status === 'finished')) {
          finishedMonths += 1
        } else if (monthBooks.some((b) => b.status === 'reading')) {
          readingMonths += 1
        }
      }
    }

    return {
      plannedMonths,
      finishedMonths,
      readingMonths,
      openMonths: 12 - plannedMonths,
      totalPlannedBooks,
    }
  }, [booksByMonth])

  // Candidates for quick-assign modal (unplanned books prioritized first)
  const pickerCandidates = useMemo(() => {
    const term = pickerQuery.trim().toLowerCase()
    const targetKey = assigningMonth ? makePlannedMonth(selectedYear, assigningMonth) : ''

    return [...books]
      .filter((book) => {
        if (book.plannedDate === targetKey) return false
        if (!term) return true
        return (
          book.title.toLowerCase().includes(term) ||
          book.author.toLowerCase().includes(term) ||
          book.genre.toLowerCase().includes(term)
        )
      })
      .sort((a, b) => {
        // Prioritize unplanned unread books, then unplanned books, then already-planned books
        const score = (book: Book) => {
          if (!book.plannedDate && book.status !== 'finished') return 0
          if (!book.plannedDate) return 1
          return 2
        }
        const diff = score(a) - score(b)
        return diff !== 0 ? diff : a.title.localeCompare(b.title)
      })
  }, [assigningMonth, books, pickerQuery, selectedYear])

  const handleAssign = async (book: Book, plannedMonth: string) => {
    setSavingBookId(book.id)
    try {
      await onAssignBookToMonth(book, plannedMonth)
      setAssigningMonth(null)
      setPickerQuery('')
    } finally {
      setSavingBookId(null)
    }
  }

  return (
    <section className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
      {/* Header & Year Switcher */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-slate-50 sm:text-3xl">
            {selectedYear} Reading Plan
          </h1>
          <p className="text-sm text-slate-400">
            Goal: 1 book per month · {goalStats.plannedMonths} of 12 months planned
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {selectedYear !== currentYear && (
            <button
              id="plan-current-year-btn"
              type="button"
              onClick={() => setSelectedYear(currentYear)}
              className="rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
            >
              {currentYear}
            </button>
          )}
          <div className="inline-flex items-center rounded-xl border border-slate-800 bg-[#0F172A] p-1">
            <button
              id="plan-prev-year-btn"
              type="button"
              onClick={() => setSelectedYear((y) => y - 1)}
              aria-label="Previous year"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-slate-800 hover:text-slate-50"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span
              id="plan-selected-year"
              className="min-w-16 px-2 text-center font-display text-sm font-bold text-slate-100"
            >
              {selectedYear}
            </span>
            <button
              id="plan-next-year-btn"
              type="button"
              onClick={() => setSelectedYear((y) => y + 1)}
              aria-label="Next year"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-slate-800 hover:text-slate-50"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* 12-Month Goal Progress Strip */}
      <div className="rounded-2xl border border-slate-800/90 bg-[#0F172A]/85 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
              <Target className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-100">
                1 Book / Month Goal
              </p>
              <p className="text-xs text-slate-400">
                {goalStats.finishedMonths} finished · {goalStats.plannedMonths} planned ·{' '}
                {goalStats.openMonths} open {goalStats.openMonths === 1 ? 'month' : 'months'}
              </p>
            </div>
          </div>

          <span className="font-display text-sm font-bold text-slate-100">
            {goalStats.finishedMonths} / 12{' '}
            <span className="font-sans text-xs font-medium text-slate-400">read</span>
          </span>
        </div>

        {/* 12-Segment Visual Month Bar */}
        <div
          className="mt-4 grid grid-cols-12 gap-1.5"
          aria-label="12-month goal progress bar"
        >
          {MONTH_SHORT_NAMES.map((shortName, idx) => {
            const monthNum = idx + 1
            const mBooks = booksByMonth[monthNum]
            const isFinished = mBooks.some((b) => b.status === 'finished')
            const isReading = !isFinished && mBooks.some((b) => b.status === 'reading')
            const isPlanned = mBooks.length > 0

            const barColor = isFinished
              ? 'bg-emerald-400'
              : isReading
                ? 'bg-sky-400'
                : isPlanned
                  ? 'bg-amber-400'
                  : 'bg-slate-800'

            return (
              <div key={shortName} className="flex flex-col items-center gap-1">
                <div
                  title={`${MONTH_NAMES[idx]} ${selectedYear}: ${
                    isFinished
                      ? 'Finished'
                      : isReading
                        ? 'Reading'
                        : isPlanned
                          ? 'Planned'
                          : 'Open'
                  }`}
                  className={`h-2 w-full rounded-full transition-colors ${barColor}`}
                />
                <span className="text-[10px] font-medium text-slate-500">
                  {shortName[0]}
                </span>
              </div>
            )
          })}
        </div>
      </div>

      {/* 12-Month Grid */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {MONTH_NAMES.map((monthName, idx) => {
          const monthNum = idx + 1
          const monthKey = makePlannedMonth(selectedYear, monthNum)
          const monthBooks = booksByMonth[monthNum]
          const isCurrentMonth =
            selectedYear === currentYear && monthNum === currentMonth

          const hasFinished = monthBooks.some((b) => b.status === 'finished')
          const hasReading =
            !hasFinished && monthBooks.some((b) => b.status === 'reading')

          const monthBadge = hasFinished
            ? {
                label: 'Goal Met',
                cls: 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30',
              }
            : hasReading
              ? {
                  label: 'Reading',
                  cls: 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30',
                }
              : monthBooks.length > 0
                ? {
                    label: 'Planned',
                    cls: 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30',
                  }
                : {
                    label: 'Open',
                    cls: 'bg-slate-800/90 text-slate-400 ring-1 ring-slate-700/80',
                  }

          return (
            <article
              key={monthKey}
              id={`plan-month-${String(monthNum).padStart(2, '0')}`}
              className={`flex flex-col justify-between rounded-2xl border bg-[#0F172A]/85 p-4 transition-colors ${
                isCurrentMonth
                  ? 'border-sky-400/50 shadow-lg shadow-sky-950/30'
                  : 'border-slate-800/90'
              }`}
            >
              {/* Month Card Header */}
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <h2 className="truncate text-sm font-bold text-slate-100">
                    {monthName}
                  </h2>
                  {isCurrentMonth && (
                    <span className="rounded-md bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sky-300">
                      Now
                    </span>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${monthBadge.cls}`}
                  >
                    {hasFinished && <CheckCircle2 className="h-3 w-3" aria-hidden="true" />}
                    {monthBadge.label}
                  </span>
                  <button
                    id={`plan-add-month-${String(monthNum).padStart(2, '0')}`}
                    type="button"
                    onClick={() => {
                      setAssigningMonth(monthNum)
                      setPickerQuery('')
                    }}
                    aria-label={`Plan a book for ${monthName} ${selectedYear}`}
                    title={`Plan a book for ${monthName} ${selectedYear}`}
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-400 transition-colors hover:border-slate-700 hover:bg-slate-800 hover:text-sky-300"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Planned Book(s) or Empty Open Slot */}
              {monthBooks.length === 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setAssigningMonth(monthNum)
                    setPickerQuery('')
                  }}
                  className="flex flex-1 flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-800 bg-slate-950/40 px-3 py-6 text-center transition-colors hover:border-sky-400/40 hover:bg-slate-900/60"
                >
                  <CalendarDays className="h-4.5 w-4.5 text-slate-600" aria-hidden="true" />
                  <span className="text-xs font-medium text-slate-400">
                    Plan 1 book for {monthName}
                  </span>
                </button>
              ) : (
                <div className="space-y-2.5">
                  {monthBooks.map((book) => (
                    <div
                      key={book.id}
                      className="group flex items-center gap-3 rounded-xl border border-slate-800/80 bg-slate-900/65 p-2.5 transition-colors hover:border-slate-700 hover:bg-slate-900"
                    >
                      <button
                        type="button"
                        onClick={() => onEditBook(book)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left focus:outline-none"
                      >
                        <MiniCover book={book} />
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-xs font-bold leading-snug text-slate-100 group-hover:text-sky-300 transition-colors">
                            {book.title}
                          </p>
                          {book.author && (
                            <p className="mt-0.5 truncate text-[11px] text-slate-400">
                              {book.author}
                            </p>
                          )}
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                            <span
                              className={
                                book.status === 'finished'
                                  ? 'font-semibold text-emerald-300'
                                  : book.status === 'reading'
                                    ? 'font-semibold text-sky-300'
                                    : 'text-slate-400'
                              }
                            >
                              {book.status === 'finished'
                                ? 'Finished'
                                : book.status === 'reading'
                                  ? 'Reading'
                                  : 'Not Read'}
                            </span>
                            {book.pageCount && <span>· {book.pageCount} pp</span>}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        disabled={savingBookId === book.id}
                        onClick={() => void handleAssign(book, '')}
                        aria-label={`Remove ${book.title} from ${monthName} ${selectedYear}`}
                        title="Remove from month plan"
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-800 hover:text-rose-300 disabled:opacity-50"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </article>
          )
        })}
      </div>

      {/* Quick-Assign Book Modal */}
      {assigningMonth !== null && (
        <div
          id="plan-assign-modal-backdrop"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/80 backdrop-blur-sm sm:items-center sm:p-4 animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          aria-labelledby="plan-assign-modal-title"
        >
          <div className="flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-slate-800 bg-[#0F172A] shadow-2xl sm:rounded-2xl animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200 safe-bottom">
            <div className="flex items-center justify-between border-b border-slate-800/90 px-5 py-4">
              <div>
                <h2 id="plan-assign-modal-title" className="text-base font-bold text-slate-50">
                  Plan for {MONTH_NAMES[assigningMonth - 1]} {selectedYear}
                </h2>
                <p className="text-xs text-slate-400">
                  Choose a book from your library or add a new one
                </p>
              </div>
              <button
                id="plan-assign-close-btn"
                type="button"
                onClick={() => setAssigningMonth(null)}
                aria-label="Close month planner"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 border-b border-slate-800/80 px-5 py-3.5">
              <div className="flex gap-2">
                <button
                  id="plan-assign-new-book-btn"
                  type="button"
                  onClick={() => {
                    const targetMonth = makePlannedMonth(selectedYear, assigningMonth)
                    setAssigningMonth(null)
                    onAddNewBookForMonth(targetMonth)
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-sky-400 px-3.5 py-2.5 text-xs font-semibold text-slate-950 hover:bg-sky-300"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  New Book
                </button>
                <button
                  id="plan-assign-scan-btn"
                  type="button"
                  onClick={() => {
                    setAssigningMonth(null)
                    onOpenScanner()
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 py-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                >
                  <ScanBarcode className="h-4 w-4 text-sky-400" aria-hidden="true" />
                  Scan
                </button>
              </div>

              {books.length > 0 && (
                <label htmlFor="plan-assign-search" className="relative block">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                    aria-hidden="true"
                  />
                  <input
                    id="plan-assign-search"
                    type="search"
                    value={pickerQuery}
                    onChange={(e) => setPickerQuery(e.target.value)}
                    placeholder="Filter books in your library…"
                    className="w-full rounded-xl border border-slate-700/80 bg-slate-900 py-2 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                  />
                </label>
              )}
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-3">
              {pickerCandidates.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">
                  {books.length === 0
                    ? 'No books in your library yet. Tap New Book or Scan above.'
                    : 'No other library books match your filter.'}
                </p>
              ) : (
                <ul className="space-y-2">
                  {pickerCandidates.map((book) => {
                    const targetMonth = makePlannedMonth(selectedYear, assigningMonth)
                    return (
                      <li key={book.id}>
                        <button
                          type="button"
                          disabled={savingBookId === book.id}
                          onClick={() => void handleAssign(book, targetMonth)}
                          className="flex w-full items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-2.5 text-left transition-colors hover:border-sky-400/50 hover:bg-slate-800/80 disabled:opacity-50"
                        >
                          <MiniCover book={book} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-slate-100">
                              {book.title}
                            </p>
                            <p className="truncate text-xs text-slate-400">
                              {book.author || 'Unknown author'}
                            </p>
                            {book.plannedDate && (
                              <p className="mt-0.5 text-[11px] text-amber-300">
                                Currently planned: {formatPlannedMonth(book.plannedDate, 'short')}
                              </p>
                            )}
                          </div>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
