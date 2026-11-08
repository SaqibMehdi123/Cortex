import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// Setting.name historically defaulted to the literal greeting fallback
// "there" (schema bug, since fixed), so legacy rows may hold that string.
// Treat it, and blank strings, as "no display name" wherever a name is
// shown or prefilled, instead of printing "there" as if it were real data.
export function displayName(name?: string | null): string {
  const n = (name ?? '').trim()
  return !n || n.toLowerCase() === 'there' ? '' : n
}

// ONE grammar for deadline chips everywhere (dashboard, notifications,
// career cards): was "3d" here, "2d left" there, "in 2 days" elsewhere.
export function deadlineLabel(daysLeft: number): string {
  if (daysLeft < 0) return `${-daysLeft}d overdue`
  if (daysLeft === 0) return 'Due today'
  if (daysLeft === 1) return 'Tomorrow'
  return `in ${daysLeft}d`
}

// Older AI-generated rows (stored before the prompts learned to avoid the
// long dash characters) still carry them, and those characters read as
// machine-written copy. Every AI-content render point wraps its text with
// this, so legacy rows read naturally without rewriting stored data.
// Written with unicode escapes so the characters never re-enter the source.
export function cleanAiDashes(s: string): string {
  return s
    .replace(/(\d)[ \t]*[\u2013\u2014][ \t]*(\d)/g, '$1-$2') // numeric range keeps a plain hyphen
    .replace(/(\S)[ \t]*[\u2013\u2014]+[ \t]*/g, '$1, ') // prose dash becomes a comma
    .replace(/(^|[\n>])[ \t]*[\u2013\u2014]+[ \t]*/g, '$1') // leading dash is dropped
    .replace(/,(\s*,)+/g, ', ')
    .replace(/[ \t]{2,}/g, ' ')
}
