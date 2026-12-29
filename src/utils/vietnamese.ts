/**
 * Vietnamese text normalization and fuzzy searching utilities
 */

export function removeVietnameseAccents(str: string): string {
  if (!str) return '';
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, (m) => (m === 'đ' ? 'd' : 'D'))
    .toLowerCase()
    .trim();
}

/**
 * Checks if search text matches target text ignoring case and accents
 */
export function matchesQuery(target: string | undefined | null, query: string): boolean {
  if (!target || !query) return false;
  const cleanTarget = removeVietnameseAccents(target);
  const cleanQuery = removeVietnameseAccents(query);
  return cleanTarget.includes(cleanQuery);
}
