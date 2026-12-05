/** Routes: a little map in the chat, and Google Maps buttons. */
import { app } from './app';
import { el } from './dom';
import { isApp } from './native';
import { type PhoneAction, type RouteMap } from '@shared/phone';
/* ── Routes: a little map in the chat, and Google Maps buttons ── */
export async function geocode(
  q: string,
  near: { lat: number; lon: number } | null,
): Promise<{ lat: number; lon: number; name: string } | null> {
  const box = near
    ? `&viewbox=${near.lon - 1},${near.lat + 1},${near.lon + 1},${near.lat - 1}`
    : '';
  try {
    const r = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1${box}&q=${encodeURIComponent(q)}`,
      { headers: { 'accept-language': 'en' } },
    );
    const j = (await r.json()) as Array<{ lat: string; lon: string; display_name?: string }>;
    const h = j[0];
    if (!h) return null;
    return {
      lat: Number(h.lat),
      lon: Number(h.lon),
      name: (h.display_name ?? q).split(',').slice(0, 2).join(','),
    };
  } catch {
    return null;
  }
}
export const ROUTERS: Record<string, string> = {
  driving: 'https://router.project-osrm.org/route/v1/driving',
  walking: 'https://routing.openstreetmap.de/routed-foot/route/v1/driving',
  bicycling: 'https://routing.openstreetmap.de/routed-bike/route/v1/driving',
};
export async function routeTool(o: Record<string, unknown>): Promise<{
  result: string;
  actions?: PhoneAction[];
  map?: RouteMap;
}> {
  const dest = String(o.destination ?? '')
    .trim()
    .slice(0, 200);
  if (!dest) return { result: 'Missing destination.' };
  const mode = ['driving', 'walking', 'transit', 'bicycling'].includes(String(o.mode))
    ? String(o.mode)
    : 'driving';
  const here = await app.locate();
  const originText = String(o.origin ?? '')
    .trim()
    .slice(0, 200);
  const from = originText
    ? await geocode(originText, here)
    : here
      ? { ...here, name: 'You' }
      : null;
  const to = await geocode(dest, from ?? here);
  const enc = encodeURIComponent;
  const mapsUrl = `https://www.google.com/maps/dir/?api=1${from ? `&origin=${from.lat},${from.lon}` : ''}&destination=${enc(to ? `${to.lat},${to.lon}` : dest)}&travelmode=${mode}`;
  const navMode = mode === 'walking' ? 'w' : mode === 'bicycling' ? 'b' : 'd';
  const actions: PhoneAction[] = [];
  if (isApp && to && mode !== 'transit')
    actions.push({
      label: `Start navigation to ${dest}`,
      sub: 'Google Maps, turn by turn',
      href: `google.navigation:q=${to.lat},${to.lon}&mode=${navMode}`,
    });
  actions.push({ label: 'Open the route in Google Maps', sub: mode, href: mapsUrl });
  if (!to || !from || mode === 'transit' || !ROUTERS[mode])
    return {
      result: `${to ? '' : `Couldn't pin down "${dest}" on the map, so `}The route is ready as buttons (Google Maps).`,
      actions,
    };
  try {
    const r = await fetch(
      `${ROUTERS[mode]}/${from.lon},${from.lat};${to.lon},${to.lat}?overview=simplified&geometries=geojson`,
    );
    const j = (await r.json()) as {
      routes?: Array<{
        duration: number;
        distance: number;
        geometry?: { coordinates: Array<[number, number]> };
      }>;
    };
    const best = j.routes?.[0];
    if (!best) throw new Error('no route');
    const minutes = Math.max(1, Math.round(best.duration / 60));
    const km = Math.round((best.distance / 1000) * 10) / 10;
    const map: RouteMap = {
      from: from.name,
      to: to.name,
      minutes,
      km,
      mode,
      path: (best.geometry?.coordinates ?? []).slice(0, 400),
    };
    const arrive = new Date(Date.now() + minutes * 60_000).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
    return {
      result: `Route to ${to.name}: about ${minutes} min, ${km} km (${mode}), arriving around ${arrive} if leaving now (no live traffic). A map is shown, with buttons to start navigation or open it in Google Maps.`,
      actions,
      map,
    };
  } catch {
    return {
      result: 'Couldn’t work out the route here; the Google Maps buttons are ready.',
      actions,
    };
  }
}
/** The route drawn on a dark grid (no map tiles), like the PC's journey card. */
export function routeCard(m: RouteMap): HTMLElement {
  const NS = 'http://www.w3.org/2000/svg';
  const W = 420;
  const H = 210;
  const pad = 26;
  const fig = el('figure', 'route');
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('width', '100%');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `Route to ${m.to}`);
  const line = (x1: number, y1: number, x2: number, y2: number): void => {
    const l = document.createElementNS(NS, 'line');
    l.setAttribute('x1', String(x1));
    l.setAttribute('y1', String(y1));
    l.setAttribute('x2', String(x2));
    l.setAttribute('y2', String(y2));
    l.setAttribute('class', 'grid');
    svg.appendChild(l);
  };
  for (let i = 0; i <= 8; i++) line((i * W) / 8, 0, (i * W) / 8, H);
  for (let i = 0; i <= 4; i++) line(0, (i * H) / 4, W, (i * H) / 4);
  const pts = m.path.length >= 2 ? m.path : [];
  if (pts.length) {
    const lat0 = pts.reduce((n, p) => n + p[1], 0) / pts.length;
    const kx = Math.cos((lat0 * Math.PI) / 180);
    const xs = pts.map((p) => p[0] * kx);
    const ys = pts.map((p) => -p[1]);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const sc = Math.min(
      (W - pad * 2) / Math.max(1e-6, maxX - minX),
      (H - pad * 2) / Math.max(1e-6, maxY - minY),
    );
    const ox = (W - (maxX - minX) * sc) / 2;
    const oy = (H - (maxY - minY) * sc) / 2;
    const xy = pts.map((_, i) => [
      ox + ((xs[i] ?? 0) - minX) * sc,
      oy + ((ys[i] ?? 0) - minY) * sc,
    ]);
    const d = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x?.toFixed(1)},${y?.toFixed(1)}`).join(' ');
    for (const cls of ['glow', 'path']) {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      p.setAttribute('class', cls);
      svg.appendChild(p);
    }
    for (const [pt, cls] of [
      [xy[0], 'start'],
      [xy[xy.length - 1], 'end'],
    ] as const) {
      const c = document.createElementNS(NS, 'circle');
      c.setAttribute('cx', String(pt?.[0] ?? 0));
      c.setAttribute('cy', String(pt?.[1] ?? 0));
      c.setAttribute('r', cls === 'end' ? '6' : '4.5');
      c.setAttribute('class', cls);
      svg.appendChild(c);
    }
  }
  fig.appendChild(svg);
  const how = m.mode === 'walking' ? 'walk' : m.mode === 'bicycling' ? 'cycle' : 'drive';
  fig.appendChild(el('figcaption', undefined, `${m.to} · ${m.minutes} min ${how} · ${m.km} km`));
  return fig;
}
