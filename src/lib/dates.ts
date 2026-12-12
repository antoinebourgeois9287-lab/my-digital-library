export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const

export const MONTH_SHORT_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const

/**
 * Normalize any planned date string ("2027-01", "2027-01-15", "January 2027", "01/2027", etc.)
 * into canonical "YYYY-MM" format. Returns "" when empty or unparseable.
 */
export function normalizePlannedMonth(raw: string | undefined): string {
  const val = (raw ?? '').trim()
  if (!val) return ''

  // Canonical YYYY-MM or ISO YYYY-MM-DD
  const isoMatch = val.match(/^(\d{4})-(\d{1,2})(?:-\d{1,2})?$/)
  if (isoMatch) {
    const year = Number(isoMatch[1])
    const month = Number(isoMatch[2])
    if (year >= 1900 && year <= 2100 && month >= 1 && month <= 12) {
      return `${year}-${String(month).padStart(2, '0')}`
    }
  }

  // MM/YYYY or MM-YYYY
  const slashMonthYear = val.match(/^(\d{1,2})[/-](\d{4})$/)
  if (slashMonthYear) {
    const month = Number(slashMonthYear[1])
    const year = Number(slashMonthYear[2])
    if (year >= 1900 && year <= 2100 && month >= 1 && month <= 12) {
      return `${year}-${String(month).padStart(2, '0')}`
    }
  }

  // Month name + year (e.g. "January 2027" or "Jan 2027")
  const namedMatch = val.match(/^([A-Za-z]+)\.?\s+(\d{4})$/)
  if (namedMatch) {
    const token = namedMatch[1].toLowerCase()
    const year = Number(namedMatch[2])
    const monthIdx = MONTH_NAMES.findIndex(
      (name, idx) =>
        name.toLowerCase() === token || MONTH_SHORT_NAMES[idx].toLowerCase() === token,
    )
    if (monthIdx >= 0 && year >= 1900 && year <= 2100) {
      return `${year}-${String(monthIdx + 1).padStart(2, '0')}`
    }
  }

  // Fallback JS Date parsing (handles Google Sheets date strings)
  const parsed = new Date(val)
  if (!Number.isNaN(parsed.getTime())) {
    const year = parsed.getUTCFullYear()
    const month = parsed.getUTCMonth() + 1
    if (year >= 1900 && year <= 2100) {
      return `${year}-${String(month).padStart(2, '0')}`
    }
  }

  return ''
}

export function parsePlannedMonthParts(
  plannedDate: string,
): { year: number; month: number } | null {
  const normalized = normalizePlannedMonth(plannedDate)
  if (!normalized) return null
  const [y, m] = normalized.split('-').map(Number)
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) return null
  return { year: y, month: m }
}

export function formatPlannedMonth(
  plannedDate: string,
  style: 'short' | 'long' = 'short',
): string {
  const parts = parsePlannedMonthParts(plannedDate)
  if (!parts) return plannedDate.trim()
  const names = style === 'long' ? MONTH_NAMES : MONTH_SHORT_NAMES
  return `${names[parts.month - 1]} ${parts.year}`
}

export function makePlannedMonth(year: number, monthIndex1Based: number): string {
  return `${year}-${String(monthIndex1Based).padStart(2, '0')}`
}
