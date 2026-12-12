/**
 * Normalize and validate ISBN-10 / ISBN-13 strings for scanning, Google Books lookup,
 * and reliable duplicate detection.
 */

export function cleanIsbn(raw: string): string {
  return raw.replace(/[^0-9Xx]/g, '').toUpperCase()
}

export function isValidIsbn10(isbn: string): boolean {
  const cleaned = cleanIsbn(isbn)
  if (!/^\d{9}[\dX]$/.test(cleaned)) return false
  let sum = 0
  for (let i = 0; i < 10; i++) {
    const ch = cleaned[i]
    const value = ch === 'X' ? 10 : Number(ch)
    sum += value * (10 - i)
  }
  return sum % 11 === 0
}

export function isValidIsbn13(isbn: string): boolean {
  const cleaned = cleanIsbn(isbn)
  if (!/^\d{13}$/.test(cleaned)) return false
  let sum = 0
  for (let i = 0; i < 13; i++) {
    const digit = Number(cleaned[i])
    sum += i % 2 === 0 ? digit : digit * 3
  }
  return sum % 10 === 0
}

export function isValidIsbn(isbn: string): boolean {
  const cleaned = cleanIsbn(isbn)
  return isValidIsbn13(cleaned) || isValidIsbn10(cleaned)
}

/**
 * Convert an ISBN-10 to ISBN-13 so duplicate comparisons match across editions/barcodes.
 */
export function isbn10To13(isbn10: string): string | null {
  const cleaned = cleanIsbn(isbn10)
  if (!isValidIsbn10(cleaned)) return null
  const core = `978${cleaned.slice(0, 9)}`
  let sum = 0
  for (let i = 0; i < 12; i++) {
    const digit = Number(core[i])
    sum += i % 2 === 0 ? digit : digit * 3
  }
  const checkDigit = (10 - (sum % 10)) % 10
  return `${core}${checkDigit}`
}

/**
 * Canonical key for duplicate detection (normalizes ISBN-10 to ISBN-13 when possible).
 */
export function canonicalIsbnKey(raw: string): string {
  const cleaned = cleanIsbn(raw)
  if (cleaned.length === 10) {
    return isbn10To13(cleaned) ?? cleaned
  }
  return cleaned
}

export function formatIsbnDisplay(raw: string): string {
  const cleaned = cleanIsbn(raw)
  if (cleaned.length === 13) {
    return `${cleaned.slice(0, 3)}-${cleaned.slice(3, 4)}-${cleaned.slice(4, 9)}-${cleaned.slice(9, 12)}-${cleaned.slice(12)}`
  }
  if (cleaned.length === 10) {
    return `${cleaned.slice(0, 1)}-${cleaned.slice(1, 6)}-${cleaned.slice(6, 9)}-${cleaned.slice(9)}`
  }
  return raw.trim()
}

export function mapLanguageCode(code: string | undefined): string {
  if (!code) return ''
  const lower = code.trim().toLowerCase()
  const map: Record<string, string> = {
    en: 'English',
    fr: 'French',
    es: 'Spanish',
    de: 'German',
    it: 'Italian',
    pt: 'Portuguese',
    nl: 'Dutch',
    ja: 'Japanese',
    zh: 'Chinese',
    ko: 'Korean',
    ru: 'Russian',
    ar: 'Arabic',
    pl: 'Polish',
    sv: 'Swedish',
    da: 'Danish',
    no: 'Norwegian',
    fi: 'Finnish',
    tr: 'Turkish',
    el: 'Greek',
    he: 'Hebrew',
    hi: 'Hindi',
  }
  return map[lower] ?? code.toUpperCase()
}
