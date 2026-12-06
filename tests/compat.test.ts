import { describe, expect, it } from 'vitest';
import { checkCompat, filesFor, normName, type CompatInput } from '@shared/compat';
import type { ModDetails, ModFileInfo } from '@shared/mod-sources';

const file = (id: string, versions: string[], loaders: string[]): ModFileInfo => ({
  id,
  name: `${id}.jar`,
  version: '1.0',
  kind: 'main',
  gameVersions: versions,
  loaders,
});

const mod = (over: Partial<ModDetails> = {}): ModDetails => ({
  source: 'modrinth',
  id: 'P1',
  name: 'Lithium',
  summary: '',
  author: '',
  url: 'https://modrinth.com/mod/lithium',
  description: '',
  files: [file('a', ['1.21.10'], ['fabric']), file('b', ['1.20.1'], ['forge'])],
  requires: [],
  images: [],
  tags: [],
  ...over,
});

const mc = (over: Partial<CompatInput> = {}): CompatInput => ({
  mod: mod(),
  game: { name: 'Minecraft', version: '1.21.10', loader: 'fabric' },
  installed: [],
  complete: true,
  seen: 'your profile',
  ...over,
});

describe('compatibility check', () => {
  it('normalises mod names', () => {
    expect(normName('SkyUI SE 5.2')).toBe('skyui');
    expect(normName('Fabric API')).toBe('fabricapi');
    expect(normName('Better HUD (Fabric) v1.2.3')).toBe('betterhud');
  });

  it('picks the file for the version and loader (Quilt can use Fabric files)', () => {
    const files = mod().files;
    expect(filesFor(files, '1.21.10', 'fabric').map((f) => f.id)).toEqual(['a']);
    expect(filesFor(files, '1.21.10', 'quilt').map((f) => f.id)).toEqual(['a']);
    expect(filesFor(files, '1.21.10', 'forge')).toEqual([]);
  });

  it('says it works, surely, when the version fits and nothing is missing', () => {
    const r = checkCompat(mc());
    expect(r.verdict).toBe('works');
    expect(r.sure).toBe('verified');
    expect(r.file).toEqual({ id: 'a', name: 'a.jar' });
  });

  it('is sure it won’t work when no file is for this version', () => {
    const r = checkCompat(mc({ game: { name: 'Minecraft', version: '1.19.2', loader: 'fabric' } }));
    expect(r.verdict).toBe('incompatible');
    expect(r.sure).toBe('verified');
    expect(r.findings[0]?.text).toMatch(/No file is made for Minecraft 1\.19\.2 with Fabric/);
  });

  it('names the loader when only the loader is wrong', () => {
    const r = checkCompat(mc({ game: { name: 'Minecraft', version: '1.21.10', loader: 'forge' } }));
    expect(r.verdict).toBe('incompatible');
    expect(r.findings[0]?.text).toMatch(/not for Forge/);
  });

  it('finds what it needs: by id (sure), by name or slug (likely), switched off, missing', () => {
    const r = checkCompat(
      mc({
        mod: mod({
          requires: [
            { name: 'Fabric API', id: 'FA', url: 'https://modrinth.com/mod/fabric-api' },
            { name: 'Cloth Config API', url: 'https://modrinth.com/mod/cloth-config' },
            { name: 'Sodium', url: 'https://modrinth.com/mod/sodium' },
            { name: 'Iris Shaders', url: 'https://modrinth.com/mod/iris' },
          ],
        }),
        installed: [
          { name: 'Fabric API', source: 'modrinth', modId: 'FA' },
          { name: 'Cloth Config v15', aliases: ['cloth-config'] },
          { name: 'Sodium', off: true },
        ],
      }),
    );
    const needs = r.findings.filter((f) => f.kind === 'needs');
    expect(needs.map((f) => [f.ok, f.sure])).toEqual([
      [true, 'verified'],
      [true, 'likely'],
      [false, 'evidence'],
      [false, 'evidence'],
    ]);
    expect(needs[2]?.text).toMatch(/switched off/);
    expect(r.verdict).toBe('needs');
    expect(r.headline).toBe('Needs 2 other mods first');
  });

  it('is only as sure as its weakest step', () => {
    const r = checkCompat(
      mc({
        mod: mod({ requires: [{ name: 'Sodium', url: 'https://modrinth.com/mod/sodium' }] }),
        installed: [{ name: 'Sodium' }],
      }),
    );
    expect(r.verdict).toBe('works');
    expect(r.sure).toBe('likely');
  });

  it('matches a longer requirement name that contains a mod you have', () => {
    const r = checkCompat(
      mc({
        mod: mod({
          requires: [{ name: 'Alexander Blade’s ScriptHookRDR2' }, { name: 'Sodium Extra' }],
        }),
        installed: [
          { name: 'ScriptHookRDR2.dll', aliases: ['ScriptHookRDR2'] },
          { name: 'Sodium' },
        ],
      }),
    );
    const needs = r.findings.filter((f) => f.kind === 'needs');
    expect(needs.map((f) => f.ok)).toEqual([true, false]); // "Sodium" is too short to count
  });

  it('says “can’t see” (likely) for missing needs when the list isn’t complete', () => {
    const r = checkCompat(
      mc({ complete: false, mod: mod({ requires: [{ name: 'Cyber Engine Tweaks' }] }) }),
    );
    const f = r.findings.find((x) => x.kind === 'needs');
    expect(f?.sure).toBe('likely');
    expect(f?.text).toMatch(/Alton can’t see/);
    expect(r.findings.some((x) => x.kind === 'coverage')).toBe(true);
  });

  it('flags a mod its source lists as incompatible', () => {
    const r = checkCompat(
      mc({
        mod: mod({ incompatible: [{ name: 'OptiFine', id: 'OF' }] }),
        installed: [{ name: 'OptiFine HD U', aliases: ['optifine'] }],
      }),
    );
    expect(r.verdict).toBe('incompatible');
    expect(r.sure).toBe('evidence');
  });

  it('says none of the listed incompatible mods are installed', () => {
    const r = checkCompat(mc({ mod: mod({ incompatible: [{ name: 'OptiFine' }] }) }));
    expect(r.verdict).toBe('works');
    expect(r.findings.find((f) => f.kind === 'clash')?.ok).toBe(true);
  });

  it('reads “not compatible with X” in the description only for mods you have', () => {
    const r = checkCompat(
      mc({
        mod: mod({
          description: 'Great mod. Not compatible with Better Animations or Bogus Mod. Enjoy!',
        }),
        installed: [{ name: 'Better Animations' }, { name: 'Sodium' }],
      }),
    );
    const clash = r.findings.filter((f) => f.kind === 'clash');
    expect(clash).toHaveLength(1);
    expect(clash[0]?.text).toMatch(/Better Animations/);
    expect(clash[0]?.sure).toBe('likely');
    expect(r.verdict).toBe('conflict');
  });

  it('ignores “doesn’t conflict with”, “no longer incompatible” and other versions', () => {
    const r = checkCompat(
      mc({
        mod: mod({
          description:
            'It doesn’t conflict with Sodium. No longer incompatible with Iris. Incompatible with older versions of Lithium. Not compatible with OptiFine, works great with Continuity but not Indium.',
        }),
        installed: [
          { name: 'Sodium' },
          { name: 'Iris' },
          { name: 'Lithium' },
          { name: 'Continuity' },
          { name: 'OptiFine' },
        ],
      }),
    );
    const clash = r.findings.filter((f) => f.kind === 'clash');
    expect(clash.map((f) => f.text)).toEqual([
      'Its description says it may not work with “OptiFine”, which you have.',
    ]);
  });

  it('never calls a pack or a bundled copy “already installed”', () => {
    const r = checkCompat(
      mc({
        mod: mod({ id: 'X', name: 'Nola’s ArchiveXL clothes pack', requires: [] }),
        installed: [
          { name: 'ArchiveXL' },
          { name: 'Mod Menu', aliases: ['modmenu'], provides: ['placeholder-api'] },
        ],
      }),
    );
    expect(r.verdict).not.toBe('installed');
    const r2 = checkCompat(
      mc({
        mod: mod({
          id: 'Y',
          name: 'Text Placeholder API',
          url: 'https://modrinth.com/mod/placeholder-api',
        }),
        installed: [{ name: 'Mod Menu', provides: ['placeholder-api'] }],
      }),
    );
    expect(r2.verdict).not.toBe('installed');
    // …but a bundled copy does count for what another mod needs.
    const r3 = checkCompat(
      mc({
        mod: mod({
          requires: [{ name: 'Placeholder API', url: 'https://modrinth.com/mod/placeholder-api' }],
        }),
        installed: [{ name: 'Mod Menu', provides: ['placeholder-api'] }],
      }),
    );
    expect(r3.findings.find((f) => f.kind === 'needs')?.ok).toBe(true);
  });

  it('doesn’t call a Windows program a missing mod', () => {
    const r = checkCompat(
      mc({
        mod: mod({
          requires: [{ name: 'Microsoft Visual C++ Redistributable for Visual Studio 2022' }],
        }),
      }),
    );
    expect(r.verdict).not.toBe('needs');
    expect(r.findings.find((f) => f.kind === 'needs')?.ok).toBeNull();
  });

  it('names the Minecraft profile it checked', () => {
    const r = checkCompat(
      mc({ game: { name: 'Minecraft', version: '1.21.10', loader: 'fabric', profile: 'TVE' } }),
    );
    expect(r.findings[0]?.text).toMatch(/your “TVE” profile/);
  });

  it('notices it is already installed', () => {
    const r = checkCompat(
      mc({ installed: [{ name: 'Lithium', source: 'modrinth', modId: 'P1', version: '0.9' }] }),
    );
    expect(r.verdict).toBe('installed');
    expect(r.findings[0]?.text).toMatch(/already have it \(version 0\.9\)/);
  });

  it('can’t tell for Nexus mods (no version list) and says so', () => {
    const r = checkCompat({
      mod: mod({
        source: 'nexus',
        id: '42',
        files: [{ id: '1', name: 'Main', version: '2', kind: 'main' }],
      }),
      game: { name: 'Cyberpunk 2077' },
      installed: [],
      complete: false,
      seen: 'the mods in Vortex',
    });
    expect(r.verdict).toBe('probably');
    expect(r.sure).toBe('unknown');
    expect(r.findings[0]?.text).toMatch(/Nexus doesn’t say which game versions/);
  });
});
