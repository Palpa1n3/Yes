/** Nexus Mods' public GraphQL search (no key needed): find mods by name, or one by number. */
import { app } from 'electron';
import type { ModHit } from '@shared/rdr2-install';

const GQL = 'https://api.nexusmods.com/v2/graphql';
const FIELDS = 'modId name summary endorsements author version';

export async function nexusSearch(
  game: { domain: string; id: number },
  q: { name?: string; id?: number },
): Promise<ModHit[]> {
  const body = q.id
    ? {
        query: `query One($id: ID!) { mod(gameId: ${game.id}, modId: $id) { ${FIELDS} } }`,
        variables: { id: String(q.id) },
      }
    : {
        query: `query Search($name: String!) { mods(filter: { gameDomainName: [{ value: "${game.domain}" }], name: [{ value: $name, op: WILDCARD }] }, sort: [{ endorsements: { direction: DESC } }], count: 8) { nodes { ${FIELDS} } } }`,
        variables: { name: q.name ?? '' },
      };
  const res = await fetch(GQL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'Application-Name': 'Alton',
      'Application-Version': app.getVersion(),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  const j = (await res.json().catch(() => null)) as {
    data?: { mods?: { nodes?: Array<Partial<ModHit>> }; mod?: Partial<ModHit> | null };
  } | null;
  return (j?.data?.mod ? [j.data.mod] : (j?.data?.mods?.nodes ?? []))
    .filter((n) => typeof n.modId === 'number' && typeof n.name === 'string')
    .map((n) => ({
      source: 'nexus' as const,
      modId: n.modId as number,
      name: String(n.name).slice(0, 120),
      summary: String(n.summary ?? '').slice(0, 300),
      author: String(n.author ?? '').slice(0, 80),
      endorsements: Number(n.endorsements) || 0,
      version: String(n.version ?? '').slice(0, 30),
    }));
}

/** What each mod does (Nexus's one-line summary), by mod number: many at once (one request per
 *  20), falling back to one at a time when a batch has a mod Nexus no longer has. */
export async function nexusDescribe(
  game: { domain: string; id: number },
  ids: number[],
): Promise<Map<number, { name: string; summary: string }>> {
  const out = new Map<number, { name: string; summary: string }>();
  const unique = [...new Set(ids.filter((n) => Number.isInteger(n) && n > 0))];
  for (let i = 0; i < unique.length; i += 20) {
    const chunk = unique.slice(i, i + 20);
    const query = `query { ${chunk.map((id) => `m${id}: mod(gameId: ${game.id}, modId: ${id}) { modId name summary }`).join(' ')} }`;
    let ok = false;
    try {
      const res = await fetch(GQL, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'Application-Name': 'Alton',
          'Application-Version': app.getVersion(),
        },
        body: JSON.stringify({ query }),
        signal: AbortSignal.timeout(20_000),
      });
      const j = (await res.json().catch(() => null)) as {
        data?: Record<string, { modId?: number; name?: string; summary?: string } | null> | null;
      } | null;
      if (j?.data) {
        ok = true;
        for (const v of Object.values(j.data))
          if (v?.modId)
            out.set(v.modId, {
              name: String(v.name ?? ''),
              summary: String(v.summary ?? '').slice(0, 300),
            });
      }
    } catch {
      /* fall back below */
    }
    if (!ok)
      for (const id of chunk) {
        const hit = (await nexusSearch(game, { id }).catch(() => []))[0];
        if (hit) out.set(id, { name: hit.name, summary: hit.summary });
      }
  }
  return out;
}
