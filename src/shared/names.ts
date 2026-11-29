/** The assistant's name as it reads in a sentence: "ALTON" → "Alton" (a short all-capitals
 *  name like "ARC" or "HAL" stays as it is). Pure; tested in tests/names.test.ts. */
export function proseName(name: string): string {
  const n = name.trim() || 'Alton';
  if (n.length >= 4 && n === n.toUpperCase() && /[A-Z]/.test(n))
    return n.charAt(0) + n.slice(1).toLowerCase();
  return n;
}
