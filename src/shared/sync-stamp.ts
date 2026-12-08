/** A short fingerprint of what the phone copies from the PC. It's in every status answer, so
 *  the phone syncs as soon as something changes instead of waiting for its next round. */
export function syncStamp(parts: unknown[]): string {
  const text = JSON.stringify(parts);
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return `${text.length}-${h.toString(36)}`;
}
