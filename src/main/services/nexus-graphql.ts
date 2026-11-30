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
