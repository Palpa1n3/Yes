/** Which pages may use Alton's IPC: only Alton's own interface (the built renderer file, or the
 *  dev server in a development copy). Every other page (the hidden helper windows, anything
 *  that might ever load outside content) is refused, as a safety net behind sandboxing.
 *  Pure; tested in tests/ipc-trust.test.ts. */
export function trustedSenderUrl(url: string, devUrl?: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (devUrl) {
    try {
      if (u.origin === new URL(devUrl).origin && /^https?:$/.test(u.protocol)) return true;
    } catch {
      /* a bad dev URL trusts nothing extra */
    }
  }
  return u.protocol === 'file:' && /\/renderer\/index\.html$/i.test(u.pathname);
}
