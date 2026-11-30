import { describe, expect, it } from 'vitest';
import { alreadyHave, githubRepo, isNewer, parseModList } from '@shared/rdr2-install';

// The owner's own list (shortened), as written.
const LIST = `Rdr2 Modlist September 2024
Must have:
Scripthook http://www.dev-c.com/rdr2/scripthookrdr2 or
https://www.nexusmods.com/reddeadredemption2/mods/1472
Trainer https://www.nexusmods.com/reddeadredemption2/mods/233
Asi loader
https://www.rdr2mods.com/downloads/rdr2/tools/9-rdr-2-asi-loader/
VISUALS:
reshade: https://discord.gg/KfVfhmRfvc
Visual redemption https://discord.gg/XGQ5bWAdSK   or
RDR2 Enhanced Visual Settings
https://www.nexusmods.com/reddeadredemption2/mods/565 or
Vestigia
https://www.nexusmods.com/reddeadredemption2/mods/1549 or
VISUALS
https://www.nexusmods.com/reddeadredemption2/mods/1521?tab=description
TAA blur fix (just use with TAA not with dlss)
https://www.nexusmods.com/reddeadredemption2/mods/761
Particles:
https://www.nexusmods.com/reddeadredemption2/mods/1526
Dynamic Seasons
https://www.nexusmods.com/reddeadredemption2/mods/1557
gameplay:
Community ScriptHookRDR2 .NET
https://github.com/Halen84/ScriptHookRDR2DotNet-V2
Dynamic Seasons
https://www.nexusmods.com/reddeadredemption2/mods/1557`;

describe('reading the owner’s mod list', () => {
  const l = parseModList(LIST);
  const by = (t: string) => l.find((q) => q.text === t);

  it('pairs names with the link on the next line and skips headings', () => {
    expect(l.map((q) => q.text)).toEqual([
      'Scripthook',
      'Scripthook',
      'Trainer',
      'Asi loader',
      'reshade',
      'Visual redemption',
      'RDR2 Enhanced Visual Settings',
      'Vestigia',
      'VISUALS',
      'TAA blur fix (just use with TAA not with dlss)',
      'Particles',
      'Dynamic Seasons',
      'Community ScriptHookRDR2 .NET',
    ]);
    expect(by('Trainer')?.modId).toBe(233);
    expect(by('Particles')?.modId).toBe(1526);
  });

  it('knows Script Hook’s own site, GitHub, and sites it can’t download from', () => {
    expect(l[0]).toMatchObject({ scriptHook: true, byHand: null });
    expect(l[1]).toMatchObject({ modId: 1472, scriptHook: false });
    expect(by('Asi loader')?.byHand).toMatch(/rdr2mods\.com/);
    expect(by('reshade')?.byHand).toMatch(/discord\.gg/);
    expect(by('Community ScriptHookRDR2 .NET')?.repo).toBe('Halen84/ScriptHookRDR2DotNet-V2');
  });

  it('groups "or" choices so only one is set up, and drops the duplicate', () => {
    expect(l[0]?.group).toBe(l[1]?.group);
    const visuals = [
      'Visual redemption',
      'RDR2 Enhanced Visual Settings',
      'Vestigia',
      'VISUALS',
    ].map((t) => by(t)?.group);
    expect(new Set(visuals).size).toBe(1);
    expect(by('Trainer')?.group).not.toBe(l[0]?.group);
    expect(l.filter((q) => q.modId === 1557)).toHaveLength(1);
  });

  it('helpers: GitHub links, versions, already-have by name', () => {
    expect(githubRepo('https://github.com/Halen84/ScriptHookRDR2DotNet-V2/releases')).toBe(
      'Halen84/ScriptHookRDR2DotNet-V2',
    );
    expect(isNewer('1.6.8', 'v1.6.9')).toBe(true);
    expect(isNewer('1.6.9', '1.6.9')).toBe(false);
    expect(isNewer('', '1.0')).toBeNull();
    expect(alreadyHave('Rampage Trainer', ['Rampage', 'Bandana'])).toBe('Rampage');
    expect(alreadyHave('Complete Horse Overhaul', ['Complete Horse Overhaul', 'Autumn'])).toBe(
      'Complete Horse Overhaul',
    );
    expect(alreadyHave('Better Horses', ['Bandana', 'HorseLoadout'])).toBeNull();
  });
});
