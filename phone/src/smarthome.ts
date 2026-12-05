/** Smart home on the phone: SmartThings, with a token kept on this phone only. */
import { $ } from './dom';
import { isApp } from './native';
import { ls } from './state';
import { CapacitorHttp } from '@capacitor/core';
import { ST_API, type StFetch, cleanSmartInput, smartHome } from '@shared/smartthings';
/* ── Smart home: SmartThings with a token kept on this phone only ── */
export let stToken = ls.get('alton-st') ?? '';
export const stFetch: StFetch = async (method, path, body) => {
  const r = await CapacitorHttp.request({
    url: `${ST_API}${path}`,
    method,
    headers: {
      Authorization: `Bearer ${stToken}`,
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { data: body } : {}),
    connectTimeout: 15_000,
    readTimeout: 15_000,
  });
  let json: unknown = r.data;
  if (typeof json === 'string')
    try {
      json = JSON.parse(json);
    } catch {
      /* not JSON */
    }
  return { status: r.status, json };
};
export async function smartTool(raw: unknown): Promise<string> {
  const i = cleanSmartInput(raw);
  if (!i) return 'Unknown smart-home action.';
  if (!stToken)
    return 'SmartThings isn’t connected on this phone: the user adds a token in Settings › Phone › Smart home.';
  try {
    return await smartHome(stFetch, i, async (q) => confirm(q));
  } catch {
    return 'Couldn’t reach SmartThings. Check the internet.';
  }
}
export function renderSmart(): void {
  $('smartGrp').hidden = !isApp;
  $('stState').textContent = stToken ? 'Connected to SmartThings.' : 'Not connected.';
  $('stForm').hidden = !!stToken;
  $('stList').hidden = !stToken;
  $('stClear').hidden = !stToken;
}
export function wireSmart(): void {
  if (!isApp) return;
  $('stSave').onclick = async () => {
    const t = $<HTMLInputElement>('stToken').value.trim();
    if (!/^[\w-]{20,100}$/.test(t)) {
      $('stOut').textContent = 'That doesn’t look like a SmartThings token.';
      return;
    }
    const old = stToken;
    stToken = t;
    $('stOut').textContent = 'Checking…';
    try {
      const r = await stFetch('GET', '/devices');
      if (r.status !== 200) {
        stToken = old;
        $('stOut').textContent =
          r.status === 401 || r.status === 403
            ? 'SmartThings refused that token.'
            : `SmartThings said ${r.status}.`;
      } else {
        ls.set('alton-st', t);
        $<HTMLInputElement>('stToken').value = '';
        $('stOut').textContent = 'Connected. Try “turn the lamp off”.';
      }
    } catch {
      stToken = old;
      $('stOut').textContent = 'Couldn’t reach SmartThings.';
    }
    renderSmart();
  };
  $('stList').onclick = async () => {
    $('stOut').textContent = 'Loading…';
    $('stOut').textContent = await smartTool({ action: 'list' });
  };
  $('stClear').onclick = () => {
    stToken = '';
    ls.del('alton-st');
    $('stOut').textContent = '';
    renderSmart();
  };
}
