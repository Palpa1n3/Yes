// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { steamGames } from '../../src/main/services/installed-games';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('Steam libraries', () => {
  it('counts a library once when it’s listed twice in different case, and reads the build id', () => {
    const root = mkdtempSync(join(tmpdir(), 'steamlibs-'));
    dirs.push(root);
    const steam = join(root, 'Steam');
    mkdirSync(join(steam, 'steamapps'), { recursive: true });
    // libraryfolders.vdf lists the main folder again, in another case and with a slash on the end.
    const listed = `${steam.toUpperCase()}\\`.replace(/\\/g, '\\\\');
    writeFileSync(
      join(steam, 'steamapps', 'libraryfolders.vdf'),
      `"libraryfolders"\n{\n "0"\n {\n  "path" "${listed}"\n }\n}`,
    );
    writeFileSync(
      join(steam, 'steamapps', 'appmanifest_648800.acf'),
      '"AppState"\n{\n "appid" "648800"\n "name" "Raft"\n "installdir" "Raft"\n "buildid" "22312909"\n}',
    );
    const games = steamGames(steam.toLowerCase());
    expect(games).toHaveLength(1);
    expect(games[0]).toMatchObject({ id: '648800', name: 'Raft', version: 'build 22312909' });
  });
});
