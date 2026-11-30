import { describe, expect, it } from 'vitest';
import { nameFromArchive, nexusModId, planInstall, setupHints } from '@shared/rdr2-install';

const to = (p: ReturnType<typeof planInstall>): string[] => p.placements.map((x) => x.to).sort();

describe('planning an RDR2 mod install', () => {
  it('script mod in a wrapper folder: the .asi and its files go next to RDR2.exe, readmes stay out', () => {
    const p = planInstall(
      [
        'Rampage Trainer/Rampage.asi',
        'Rampage Trainer/RampageFiles/Settings.ini',
        'Rampage Trainer/Readme.txt',
      ],
      'Rampage Trainer-12-1-5-1700000000.zip',
    );
    expect(p.kind).toBe('asi');
    expect(to(p)).toEqual(['Rampage.asi', 'RampageFiles/Settings.ini']);
    expect(p.readmes).toEqual(['Rampage Trainer/Readme.txt']);
    expect(p.needs).toEqual({ scriptHook: true, lml: false });
    expect(p.name).toBe('Rampage Trainer');
  });

  it('Script Hook RDR2 itself: unpacks from bin/, brings its own loaders, skips the SDK docs', () => {
    const p = planInstall(
      ['bin/ScriptHookRDR2.dll', 'bin/dinput8.dll', 'bin/NativeTrainer.asi', 'readme.txt'],
      'ScriptHookRDR2_1.0.1491.17.zip',
    );
    expect(to(p)).toEqual(['NativeTrainer.asi', 'ScriptHookRDR2.dll', 'dinput8.dll']);
    expect(p.needs.scriptHook).toBe(false);
  });

  it('LML mod with install.xml keeps its folder name under lml/', () => {
    const p = planInstall(
      ['Better Horses/install.xml', 'Better Horses/stream/horse.ytd', 'Better Horses/readme.txt'],
      'Better Horses-1-1-1700000000.7z',
    );
    expect(p.kind).toBe('lml');
    expect(to(p)).toEqual([
      'lml/Better Horses/install.xml',
      'lml/Better Horses/readme.txt',
      'lml/Better Horses/stream/horse.ytd',
    ]);
    expect(p.needs).toEqual({ scriptHook: false, lml: true });
  });

  it('loose stream folder: becomes lml/<archive name>/stream', () => {
    const p = planInstall(['stream/a.ytd', 'stream/b.ydr'], 'Winter Coats.zip');
    expect(to(p)).toEqual(['lml/Winter Coats/stream/a.ytd', 'lml/Winter Coats/stream/b.ydr']);
  });

  it('an archive with its own lml folder is copied as it is, with root files beside RDR2.exe', () => {
    const p = planInstall(
      ['Mod/lml/Seasons/install.xml', 'Mod/lml/Seasons/stream/x.ytd', 'Mod/Seasons.asi'],
      'Mod.zip',
    );
    expect(p.kind).toBe('mixed');
    expect(to(p)).toEqual(['Seasons.asi', 'lml/Seasons/install.xml', 'lml/Seasons/stream/x.ytd']);
  });

  it('never copies programs, refuses unsafe paths, and hands .rpf / FOMOD mods back', () => {
    const p = planInstall(['Mod.asi', 'Setup.exe', 'tools/fix.bat', '../evil.dll'], 'Mod.zip');
    expect(to(p)).toEqual(['Mod.asi']);
    expect(p.skipped.map((s) => s.path).sort()).toEqual([
      '../evil.dll',
      'Setup.exe',
      'tools/fix.bat',
    ]);
    expect(planInstall(['update.rpf'], 'x.zip').kind).toBe('unknown');
    expect(planInstall(['fomod/ModuleConfig.xml', 'a/x.asi'], 'x.zip').kind).toBe('unknown');
    expect(planInstall(['textures/a.png'], 'x.zip').kind).toBe('unknown');
  });

  it('pulls in-game setup hints from a readme, and reads Nexus links', () => {
    expect(
      setupHints('Install it.\nPress F4 to open the menu.\nSettings are in Rampage.ini\nEnjoy'),
    ).toEqual(['Press F4 to open the menu.', 'Settings are in Rampage.ini']);
    expect(nexusModId('https://www.nexusmods.com/reddeadredemption2/mods/1133?tab=files')).toBe(
      1133,
    );
    expect(nexusModId('1133')).toBe(1133);
    expect(nexusModId('https://www.nexusmods.com/cyberpunk2077/mods/1')).toBeNull();
    expect(nameFromArchive('C:\\Downloads\\Lenny Mod Loader-1133-2-0-1700000000.zip')).toBe(
      'Lenny Mod Loader',
    );
  });
});

describe('Script Hook RDR2 from dev-c.com', () => {
  it('reads the newest zip and version from the page, ignoring the SDK', async () => {
    const { parseScriptHookPage, compareVersions } = await import('@shared/rdr2-install');
    const html =
      '<a href="/files/ScriptHookRDR2_1.0.1491.17.zip">Download</a><a href="/files/ScriptHookRDR2_SDK_1.0.1207.73.zip">SDK</a><td>Released</td><td>09 Feb 2023</td>';
    expect(parseScriptHookPage(html)).toEqual({
      file: '/files/ScriptHookRDR2_1.0.1491.17.zip',
      version: '1.0.1491.17',
      released: '09 Feb 2023',
    });
    expect(parseScriptHookPage('<html>moved</html>')).toBeNull();
    expect(compareVersions('1.0.1491.17', '1.0.1491.17')).toBe(0);
    expect(compareVersions('1.0.1436.31', '1.0.1491.17')).toBe(-1);
    expect(compareVersions('1.0.1491.18', '1.0.1491.17')).toBe(1);
  });

  it('installs only the hook (and dinput8.dll when there is no ASI loader), not the sample trainer', async () => {
    const { trimScriptHookPlan } = await import('@shared/rdr2-install');
    const plan = planInstall(
      ['bin/ScriptHookRDR2.dll', 'bin/dinput8.dll', 'bin/NativeTrainer.asi', 'readme.txt'],
      'ScriptHookRDR2_1.0.1491.17.zip',
    );
    expect(to(trimScriptHookPlan(plan, true))).toEqual(['ScriptHookRDR2.dll']);
    expect(to(trimScriptHookPlan(plan, false))).toEqual(['ScriptHookRDR2.dll', 'dinput8.dll']);
  });
});

describe('a list of mods', () => {
  it('reads a pasted list: bullets, numbers, links, commas, duplicates', async () => {
    const { parseModList } = await import('@shared/rdr2-install');
    const l = parseModList(
      '1. Rampage Trainer\n- Lenny’s Mod Loader\n\nhttps://www.nexusmods.com/reddeadredemption2/mods/1133\nScript Hook, Better Horses\nrampage trainer',
    );
    // A link on its own line belongs to the name above it.
    expect(l.map((q) => q.text)).toEqual([
      'Rampage Trainer',
      'Lenny’s Mod Loader',
      'Script Hook',
      'Better Horses',
    ]);
    expect(l[1]?.modId).toBe(1133);
    expect(l[2]?.scriptHook).toBe(true);
  });

  it('picks the real mod over translations, and says when it isn’t sure', async () => {
    const { pickMatch } = await import('@shared/rdr2-install');
    const hit = (modId: number, name: string, endorsements: number) => ({
      source: 'nexus' as const,
      modId,
      name,
      endorsements,
      summary: '',
      author: '',
      version: '',
    });
    const r = pickMatch('Rampage', [
      hit(2697, 'Rampage Trainer - Russian Translation', 1607),
      hit(233, 'Rampage Trainer', 63130),
      hit(2116, 'Rampage Trainer - Chinese', 980),
    ]);
    expect(r.best?.modId).toBe(233);
    expect(r.sure).toBe(true);
    const unsure = pickMatch('Horses', [
      hit(1, 'Better Horses', 900),
      hit(2, 'Horse Overhaul', 850),
    ]);
    expect(unsure.sure).toBe(false);
    expect(pickMatch('Something else entirely', [hit(3, 'Rampage Trainer', 1)]).best).toBeNull();
  });

  it('puts loaders first and recognises Nexus downloads by mod number', async () => {
    const { installOrder, fromNexusMod } = await import('@shared/rdr2-install');
    expect(
      installOrder([
        { name: 'Rampage Trainer' },
        { name: 'Lenny’s Mod Loader' },
        { name: 'Script Hook', scriptHook: true },
      ]).map((x) => x.name),
    ).toEqual(['Script Hook', 'Lenny’s Mod Loader', 'Rampage Trainer']);
    expect(fromNexusMod('Rampage Trainer-233-1-6-9-1712345678.zip', 233)).toBe(true);
    expect(fromNexusMod('Rampage Trainer-2330-1-6-9-1712345678.zip', 233)).toBe(false);
  });
});
