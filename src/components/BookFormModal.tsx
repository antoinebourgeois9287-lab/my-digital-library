import {
  AlertTriangle,
  BookOpen,
  Calendar,
  Camera,
  Check,
  Cloud,
  CloudOff,
  ImagePlus,
  Loader2,
  Save,
  Trash2,
  X,
} from 'lucide-react'
import { useRef, useState } from 'react'
import {
  MONTH_NAMES,
  makePlannedMonth,
  normalizePlannedMonth,
  parsePlannedMonthParts,
} from '../lib/dates'
import type { BookLookupResult } from '../lib/googleBooks'
import { extractCoverUrl, type Book, type BookFormValues, type ReadingStatus } from '../types/book'
import { CoverCropModal } from './CoverCropModal'

export interface BookFormInitialState {
  editingBook?: Book | null
  isbn?: string
  defaultPlannedDate?: string
  lookup?: BookLookupResult | null
  lookupNote?: string
}

interface BookFormModalProps {
  initialState: BookFormInitialState
  isOnline: boolean
  isGoogleConnected: boolean
  findDuplicateBook: (isbn: string, title?: string, author?: string, excludeId?: string) => Book | undefined
  onSave: (values: BookFormValues, editingBook?: Book | null) => Promise<void>
  onDelete?: (book: Book) => void
  onClose: () => void
}

const STATUS_OPTIONS: Array<{ value: ReadingStatus; label: string }> = [
  { value: 'not_read', label: 'Not Read' },
  { value: 'reading', label: 'Reading' },
  { value: 'finished', label: 'Finished' },
]

const LANGUAGE_SUGGESTIONS = [
  'English',
  'French',
  'Spanish',
  'German',
  'Italian',
  'Portuguese',
  'Japanese',
  'Dutch',
  'Arabic',
]

const GENRE_SUGGESTIONS = [
  'Fiction',
  'Non-Fiction',
  'Science Fiction',
  'Fantasy',
  'Mystery & Thriller',
  'Biography & Memoir',
  'History',
  'Science & Technology',
  'Philosophy',
  'Business & Economics',
  'Self-Help',
  'Comics & Manga',
  'Essays',
]

const DEFAULT_PLAN_YEAR = new Date().getFullYear()

function todayIsoDate(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function buildInitialFormValues(initialState: BookFormInitialState): BookFormValues {
  const { editingBook, isbn, defaultPlannedDate, lookup } = initialState
  if (editingBook) {
    return {
      isbn: editingBook.isbn,
      title: editingBook.title,
      author: editingBook.author,
      language: editingBook.language,
      pageCount: editingBook.pageCount != null ? String(editingBook.pageCount) : '',
      genre: editingBook.genre,
      status: editingBook.status,
      plannedDate: normalizePlannedMonth(editingBook.plannedDate),
      startedDate: editingBook.startedDate,
      finishedDate: editingBook.finishedDate,
      notesOrCoverUrl: editingBook.notesOrCoverUrl || editingBook.coverUrl || '',
      digitalLink: editingBook.digitalLink,
    }
  }
  return {
    isbn: lookup?.isbn ?? isbn ?? '',
    title: lookup?.title ?? '',
    author: lookup?.author ?? '',
    language: lookup?.language ?? '',
    pageCount: lookup?.pageCount != null ? String(lookup.pageCount) : '',
    genre: lookup?.genre ?? '',
    status: 'not_read',
    plannedDate: normalizePlannedMonth(defaultPlannedDate),
    startedDate: '',
    finishedDate: '',
    notesOrCoverUrl: lookup?.coverUrl ?? '',
    digitalLink: lookup?.digitalLink ?? '',
  }
}

export function BookFormModal({
  initialState,
  isOnline,
  isGoogleConnected,
  findDuplicateBook,
  onSave,
  onDelete,
  onClose,
}: BookFormModalProps) {
  const { editingBook, lookup, lookupNote } = initialState
  const [values, setValues] = useState<BookFormValues>(() => buildInitialFormValues(initialState))
  const [isSaving, setIsSaving] = useState(false)
  const [validationError, setValidationError] = useState<string | null>(null)
  const [coverFailed, setCoverFailed] = useState(false)
  const [pendingCropFile, setPendingCropFile] = useState<File | null>(null)

  const cameraInputRef = useRef<HTMLInputElement | null>(null)
  const galleryInputRef = useRef<HTMLInputElement | null>(null)

  const coverUrl = extractCoverUrl(values.notesOrCoverUrl, editingBook?.coverUrl)
  const isCustomCapturedCover = values.notesOrCoverUrl.trim().startsWith('data:image/')
  const duplicateMatch = values.isbn.trim()
    ? findDuplicateBook(values.isbn, values.title, values.author, editingBook?.id)
    : undefined

  const handleCoverFileSelected = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setPendingCropFile(file)
  }

  const updateField = <K extends keyof BookFormValues>(key: K, value: BookFormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }))
    if (key === 'notesOrCoverUrl') setCoverFailed(false)
  }

  const handleStatusChange = (nextStatus: ReadingStatus) => {
    setValues((prev) => {
      const next = { ...prev, status: nextStatus }
      if (nextStatus === 'reading' && !prev.startedDate) {
        next.startedDate = todayIsoDate()
      }
      if (nextStatus === 'finished' && !prev.finishedDate) {
        next.finishedDate = todayIsoDate()
      }
      return next
    })
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!values.title.trim()) {
      setValidationError('Please enter a book title before saving.')
      return
    }
    setValidationError(null)
    setIsSaving(true)
    try {
      await onSave(values, editingBook)
      onClose()
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div
      id="book-form-backdrop"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/80 backdrop-blur-sm sm:items-center sm:p-4 animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="book-form-title"
    >
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-slate-800 bg-[#0F172A] shadow-2xl sm:rounded-2xl animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200 safe-bottom">
        {/* Sticky Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-800/90 px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            {coverUrl && !coverFailed ? (
              <img
                src={coverUrl}
                alt={values.title || 'Book cover'}
                onError={() => setCoverFailed(true)}
                className="h-12 w-9 shrink-0 rounded-md border border-slate-700 object-cover shadow-sm"
              />
            ) : (
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
                <BookOpen className="h-5 w-5" aria-hidden="true" />
              </div>
            )}
            <div className="min-w-0">
              <h2 id="book-form-title" className="truncate text-base font-bold text-slate-50">
                {editingBook ? 'Edit Book Details' : 'Add Book to Library'}
              </h2>
              <p className="truncate text-xs text-slate-400">
                {lookup
                  ? `Autofilled from ${lookup.source === 'google_books' ? 'Google Books' : 'Open Library'}`
                  : editingBook?.sheetRowNumber
                    ? `Synced with Google Sheets · Row ${editingBook.sheetRowNumber}`
                    : 'Review or edit metadata before saving'}
              </p>
            </div>
          </div>

          <button
            id="book-form-close-btn"
            type="button"
            onClick={onClose}
            aria-label="Close book form"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
            {lookupNote && (
              <div className="rounded-xl border border-slate-700/80 bg-slate-900/80 px-3.5 py-2.5 text-xs text-slate-300">
                {lookupNote}
              </div>
            )}

            {duplicateMatch && !editingBook && (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                <span>
                  A book with this ISBN already exists in your library ({duplicateMatch.title}). Saving will add another entry.
                </span>
              </div>
            )}

            {validationError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-200"
              >
                {validationError}
              </div>
            )}

            {/* Reading Status Segmented Toggle */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                Reading Status
              </span>
              <div
                role="radiogroup"
                aria-label="Reading status"
                className="grid grid-cols-3 gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-1"
              >
                {STATUS_OPTIONS.map((option) => {
                  const selected = values.status === option.value
                  const activeClasses =
                    option.value === 'finished'
                      ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-500/40'
                      : option.value === 'reading'
                        ? 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-500/40'
                        : 'bg-slate-800 text-slate-100 ring-1 ring-slate-700'
                  return (
                    <button
                      key={option.value}
                      id={`status-toggle-${option.value}`}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => handleStatusChange(option.value)}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2.5 text-xs font-semibold transition-all sm:text-sm ${
                        selected
                          ? activeClasses
                          : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                      }`}
                    >
                      {selected && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                      <span>{option.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Core Book Details */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="book-title-input" className="mb-1.5 block text-xs font-medium text-slate-300">
                  Title <span className="text-rose-400">*</span>
                </label>
                <input
                  id="book-title-input"
                  type="text"
                  required
                  value={values.title}
                  onChange={(e) => updateField('title', e.target.value)}
                  placeholder="Book title"
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-900/90 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
                />
              </div>

              <div>
                <label htmlFor="book-author-input" className="mb-1.5 block text-xs font-medium text-slate-300">
                  Author
                </label>
                <input
                  id="book-author-input"
                  type="text"
                  value={values.author}
                  onChange={(e) => updateField('author', e.target.value)}
                  placeholder="Author name"
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-900/90 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
                />
              </div>

              <div>
                <label htmlFor="book-isbn-input" className="mb-1.5 block text-xs font-medium text-slate-300">
                  Barcode / ISBN
                </label>
                <input
                  id="book-isbn-input"
                  type="text"
                  value={values.isbn}
                  onChange={(e) => updateField('isbn', e.target.value)}
                  placeholder="ISBN-10 or ISBN-13"
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-900/90 px-3.5 py-2.5 font-mono text-sm text-slate-100 placeholder:font-sans placeholder:text-slate-500 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
                />
              </div>
            </div>

            {/* Editable Metadata: Language, Genre/Kind, Number of Pages */}
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="book-language-input" className="mb-1.5 block text-xs font-medium text-slate-300">
                  Language
                </label>
                <input
                  id="book-language-input"
                  type="text"
                  list="book-language-options"
                  value={values.language}
                  onChange={(e) => updateField('language', e.target.value)}
                  placeholder="e.g. English, French"
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-900/90 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
                />
                <datalist id="book-language-options">
                  {LANGUAGE_SUGGESTIONS.map((lang) => (
                    <option key={lang} value={lang} />
                  ))}
                </datalist>
              </div>

              <div>
                <label htmlFor="book-genre-input" className="mb-1.5 block text-xs font-medium text-slate-300">
                  Genre / Kind
                </label>
                <input
                  id="book-genre-input"
                  type="text"
                  list="book-genre-options"
                  value={values.genre}
                  onChange={(e) => updateField('genre', e.target.value)}
                  placeholder="e.g. Fiction, Sci-Fi"
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-900/90 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
                />
                <datalist id="book-genre-options">
                  {GENRE_SUGGESTIONS.map((genre) => (
                    <option key={genre} value={genre} />
                  ))}
                </datalist>
              </div>

              <div>
                <label htmlFor="book-pages-input" className="mb-1.5 block text-xs font-medium text-slate-300">
                  Number of Pages
                </label>
                <input
                  id="book-pages-input"
                  type="number"
                  min={1}
                  max={25000}
                  inputMode="numeric"
                  value={values.pageCount}
                  onChange={(e) => updateField('pageCount', e.target.value)}
                  placeholder="e.g. 320"
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-900/90 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
                />
              </div>
            </div>

            {/* Reading Dates */}
            <div className="space-y-3 rounded-xl border border-slate-800/90 bg-slate-950/50 p-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <Calendar className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                Reading Dates
              </div>

              {/* Planned Month & Year (no day needed) */}
              {(() => {
                const parsed = parsePlannedMonthParts(values.plannedDate)
                const selectedMonth = parsed ? String(parsed.month) : ''
                const selectedYear = parsed ? parsed.year : DEFAULT_PLAN_YEAR
                const yearChoices = Array.from({ length: 8 }, (_, i) => DEFAULT_PLAN_YEAR - 1 + i)
                if (parsed && !yearChoices.includes(parsed.year)) {
                  yearChoices.push(parsed.year)
                  yearChoices.sort((a, b) => a - b)
                }

                return (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label htmlFor="book-planned-month" className="text-xs font-medium text-slate-300">
                        Planned Month & Year
                      </label>
                      {parsed && (
                        <button
                          id="book-planned-clear-btn"
                          type="button"
                          onClick={() => updateField('plannedDate', '')}
                          className="text-[11px] font-medium text-slate-400 hover:text-slate-200"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-5 gap-2">
                      <select
                        id="book-planned-month"
                        aria-label="Planned reading month"
                        value={selectedMonth}
                        onChange={(e) => {
                          const m = Number(e.target.value)
                          if (!m) {
                            updateField('plannedDate', '')
                          } else {
                            updateField('plannedDate', makePlannedMonth(selectedYear, m))
                          }
                        }}
                        className="col-span-3 rounded-xl border border-slate-700/80 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
                      >
                        <option value="">Not planned</option>
                        {MONTH_NAMES.map((name, idx) => (
                          <option key={name} value={String(idx + 1)}>
                            {name}
                          </option>
                        ))}
                      </select>

                      <select
                        id="book-planned-year"
                        aria-label="Planned reading year"
                        disabled={!selectedMonth}
                        value={String(selectedYear)}
                        onChange={(e) => {
                          const y = Number(e.target.value)
                          const m = Number(selectedMonth) || 1
                          updateField('plannedDate', makePlannedMonth(y, m))
                        }}
                        className="col-span-2 rounded-xl border border-slate-700/80 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20 disabled:opacity-45"
                      >
                        {yearChoices.map((year) => (
                          <option key={year} value={String(year)}>
                            {year}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )
              })()}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="book-started-date" className="mb-1 block text-xs font-medium text-slate-300">
                    Started Date
                  </label>
                  <input
                    id="book-started-date"
                    type="date"
                    value={values.startedDate}
                    onChange={(e) => updateField('startedDate', e.target.value)}
                    className="w-full rounded-xl border border-slate-700/80 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20 [color-scheme:dark]"
                  />
                </div>
                <div>
                  <label htmlFor="book-finished-date" className="mb-1 block text-xs font-medium text-slate-300">
                    Finished Date
                  </label>
                  <input
                    id="book-finished-date"
                    type="date"
                    value={values.finishedDate}
                    onChange={(e) => updateField('finishedDate', e.target.value)}
                    className="w-full rounded-xl border border-slate-700/80 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20 [color-scheme:dark]"
                  />
                </div>
              </div>
            </div>

            {/* Sheet Extra Columns: Cover Photo / Notes & Digital Link */}
            <div className="space-y-4">
              {/* Hidden native camera & gallery file pickers */}
              <input
                ref={cameraInputRef}
                id="book-cover-camera-input"
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleCoverFileSelected}
                className="hidden"
              />
              <input
                ref={galleryInputRef}
                id="book-cover-gallery-input"
                type="file"
                accept="image/*"
                onChange={handleCoverFileSelected}
                className="hidden"
              />

              <div className="rounded-xl border border-slate-800/90 bg-slate-950/50 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="book-notes-cover-input"
                    className="text-xs font-semibold uppercase tracking-wider text-slate-400"
                  >
                    Notes / Cover Image URL
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      id="book-take-cover-photo-btn"
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-sky-400/15 px-2.5 py-1.5 text-xs font-semibold text-sky-300 ring-1 ring-sky-400/30 transition-colors hover:bg-sky-400/25"
                    >
                      <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                      {coverUrl ? 'Retake Photo' : 'Take Cover Photo'}
                    </button>
                    <button
                      id="book-upload-cover-photo-btn"
                      type="button"
                      onClick={() => galleryInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800"
                    >
                      <ImagePlus className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" />
                      Upload
                    </button>
                  </div>
                </div>

                {isCustomCapturedCover ? (
                  <div
                    id="custom-cover-preview-card"
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/80 p-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <img
                        src={values.notesOrCoverUrl}
                        alt="Cropped book cover"
                        className="h-16 w-11 shrink-0 rounded-md border border-slate-700 object-cover shadow-sm"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-100">
                          Custom cover photo ready
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          Cropped & straightened to book edges · Syncs to Google Sheets
                        </p>
                      </div>
                    </div>
                    <button
                      id="book-remove-custom-cover-btn"
                      type="button"
                      onClick={() => updateField('notesOrCoverUrl', '')}
                      className="shrink-0 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-rose-300"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <input
                      id="book-notes-cover-input"
                      type="text"
                      value={values.notesOrCoverUrl}
                      onChange={(e) => updateField('notesOrCoverUrl', e.target.value)}
                      placeholder="Paste cover URL, write notes, or take a photo of the book…"
                      className="w-full rounded-xl border border-slate-700/80 bg-slate-900/90 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
                    />
                    {!coverUrl && (
                      <p className="text-[11px] leading-relaxed text-slate-400">
                        No cover found? Tap <strong className="text-slate-200">Take Cover Photo</strong> on your phone to automatically detect the 4 corners of the book and crop it cleanly.
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="book-digital-link-input" className="mb-1.5 block text-xs font-medium text-slate-300">
                  Digital Link
                </label>
                <input
                  id="book-digital-link-input"
                  type="url"
                  value={values.digitalLink}
                  onChange={(e) => updateField('digitalLink', e.target.value)}
                  placeholder="https://books.google.com/…"
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-900/90 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
                />
              </div>
            </div>
          </div>

          {/* Sticky Footer Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/90 bg-slate-950/60 px-5 py-4">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              {isOnline && isGoogleConnected ? (
                <>
                  <Cloud className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  <span>Writes directly to Google Sheets</span>
                </>
              ) : (
                <>
                  <CloudOff className="h-4 w-4 text-amber-400" aria-hidden="true" />
                  <span>
                    {isOnline
                      ? 'Saves locally until Google Drive is linked'
                      : 'Offline — queued for automatic sync'}
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              {editingBook && onDelete && (
                <button
                  id="book-form-delete-btn"
                  type="button"
                  onClick={() => {
                    onDelete(editingBook)
                    onClose()
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs font-semibold text-rose-300 transition-colors hover:bg-rose-500/20"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Remove
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-700 px-4 py-2.5 text-xs font-semibold text-slate-300 transition-colors hover:bg-slate-800 sm:text-sm"
              >
                Cancel
              </button>

              <button
                id="book-form-save-btn"
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-400 px-5 py-2.5 text-xs font-semibold text-slate-950 shadow-sm transition-colors hover:bg-sky-300 active:scale-[0.98] disabled:opacity-60 sm:text-sm"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Saving…
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" aria-hidden="true" />
                    {editingBook ? 'Save Changes' : 'Save Book'}
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>

      {pendingCropFile && (
        <CoverCropModal
          file={pendingCropFile}
          onCancel={() => setPendingCropFile(null)}
          onConfirm={(croppedDataUrl) => {
            updateField('notesOrCoverUrl', croppedDataUrl)
            setPendingCropFile(null)
          }}
        />
      )}
    </div>
  )
}
