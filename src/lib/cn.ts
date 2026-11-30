/**
 * Minimal class-name joiner. Deliberately dependency-free: clsx-class utilities
 * are not worth a package for a design system this size.
 */
export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}
