import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// Setting.name historically defaulted to the literal greeting fallback
// "there" (schema bug, since fixed), so legacy rows may hold that string.
// Treat it — and blank strings — as "no display name" wherever a name is
// shown or prefilled, instead of printing "there" as if it were real data.
export function displayName(name?: string | null): string {
  const n = (name ?? '').trim()
  return !n || n.toLowerCase() === 'there' ? '' : n
}
