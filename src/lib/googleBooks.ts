import { apiClient } from './api'
import { cleanIsbn, mapLanguageCode } from './isbn'

export interface BookLookupResult {
  isbn: string
  title: string
  author: string
  language: string
  pageCount: number | null
  genre: string
  coverUrl: string
  digitalLink: string
  source: 'google_books' | 'open_library'
}

interface GoogleBooksVolumeInfo {
  title?: string
  subtitle?: string
  authors?: string[]
  language?: string
  pageCount?: number
  categories?: string[]
  imageLinks?: {
    thumbnail?: string
    smallThumbnail?: string
  }
  infoLink?: string
  previewLink?: string
}

interface GoogleBooksResponse {
  totalItems?: number
  items?: Array<{
    volumeInfo?: GoogleBooksVolumeInfo
  }>
}

interface OpenLibraryBookData {
  title?: string
  subtitle?: string
  authors?: Array<{ name?: string }>
  number_of_pages?: number
  subjects?: Array<{ name?: string }>
  cover?: {
    large?: string
    medium?: string
    small?: string
  }
  url?: string
}

function upgradeToHttps(url: string | undefined): string {
  if (!url) return ''
  return url.replace(/^http:\/\//i, 'https://')
}

async function queryGoogleBooks(isbn: string): Promise<BookLookupResult | null> {
  const apiKey = import.meta.env.VITE_GOOGLE_BOOKS_API_KEY
  const params: Record<string, string> = {
    q: `isbn:${isbn}`,
    maxResults: '1',
  }
  if (apiKey) {
    params.key = apiKey
  }

  const response = await apiClient.get<GoogleBooksResponse>(
    'https://www.googleapis.com/books/v1/volumes',
    { params },
  )

  const info = response.data.items?.[0]?.volumeInfo
  if (!info || !info.title) return null

  const fullTitle = info.subtitle ? `${info.title}: ${info.subtitle}` : info.title
  const author = info.authors?.join(', ') ?? ''
  const language = mapLanguageCode(info.language)
  const pageCount = typeof info.pageCount === 'number' && info.pageCount > 0 ? info.pageCount : null
  const genre = info.categories?.[0] ?? ''
  const coverUrl = upgradeToHttps(
    info.imageLinks?.thumbnail ?? info.imageLinks?.smallThumbnail,
  )
  const digitalLink = upgradeToHttps(info.infoLink ?? info.previewLink)

  return {
    isbn,
    title: fullTitle,
    author,
    language,
    pageCount,
    genre,
    coverUrl,
    digitalLink,
    source: 'google_books',
  }
}

async function queryOpenLibrary(isbn: string): Promise<BookLookupResult | null> {
  const key = `ISBN:${isbn}`
  const response = await apiClient.get<Record<string, OpenLibraryBookData>>(
    'https://openlibrary.org/api/books',
    {
      params: {
        bibkeys: key,
        format: 'json',
        jscmd: 'data',
      },
    },
  )

  const book = response.data[key]
  if (!book || !book.title) return null

  const fullTitle = book.subtitle ? `${book.title}: ${book.subtitle}` : book.title
  const author =
    book.authors
      ?.map((a) => a.name)
      .filter((name): name is string => Boolean(name))
      .join(', ') ?? ''
  const pageCount =
    typeof book.number_of_pages === 'number' && book.number_of_pages > 0
      ? book.number_of_pages
      : null
  const genre = book.subjects?.[0]?.name ?? ''
  const coverUrl = upgradeToHttps(
    book.cover?.large ?? book.cover?.medium ?? book.cover?.small,
  )

  return {
    isbn,
    title: fullTitle,
    author,
    language: '',
    pageCount,
    genre,
    coverUrl,
    digitalLink: upgradeToHttps(book.url),
    source: 'open_library',
  }
}

/**
 * Look up a scanned ISBN-10 / ISBN-13 against the Google Books API,
 * falling back to Open Library if Google Books returns no match.
 */
export async function lookupBookByIsbn(rawIsbn: string): Promise<BookLookupResult | null> {
  const isbn = cleanIsbn(rawIsbn)
  if (!isbn) return null

  try {
    const googleResult = await queryGoogleBooks(isbn)
    if (googleResult) return googleResult
  } catch (error) {
    // Re-throw offline errors immediately so callers can queue offline scans
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw error
    }
  }

  try {
    return await queryOpenLibrary(isbn)
  } catch {
    return null
  }
}
