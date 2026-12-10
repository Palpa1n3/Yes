/** Which version the Android app should update to. Pure, so it can be tested. */

export interface Release {
  tag_name?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: Array<{ name: string; browser_download_url: string }>;
}

export const newerVersion = (a: string, b: string): boolean => {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  return false;
};

const versionOf = (r: Release): string => (r.tag_name ?? '').replace(/^v/, '');

/** The newest release after `current` that has its APK (the very newest may still be building,
 *  or its build may have failed), and whether an even newer one is on the way. */
export function pickUpdate(
  releases: Release[],
  current: string,
): { ready: { version: string; url: string } | null; building: string } {
  const newer = releases
    .filter((r) => !r.draft && !r.prerelease && newerVersion(versionOf(r), current))
    .sort((a, b) => (newerVersion(versionOf(a), versionOf(b)) ? -1 : 1));
  for (const r of newer) {
    const apk = r.assets?.find((a) => a.name === 'Alton.apk');
    if (apk)
      return {
        ready: { version: versionOf(r), url: apk.browser_download_url },
        building: '',
      };
  }
  return { ready: null, building: newer[0] ? versionOf(newer[0]) : '' };
}
