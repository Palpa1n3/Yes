import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ArcAPI } from '@shared/ipc';
import type { BatchView } from '@shared/rdr2';
import { Rdr2List } from '@renderer/components/tabs/Rdr2List';
import { installArcMock } from './arcMock';

const hit = {
  source: 'nexus' as const,
  modId: 842,
  name: 'Better Horses',
  summary: '',
  author: '',
  endorsements: 1,
  version: '1.4',
};
const found: BatchView = {
  running: false,
  premium: true,
  mode: 'list',
  items: [
    {
      key: '0',
      text: 'Better Horses',
      scriptHook: false,
      group: 0,
      state: 'found',
      match: hit,
      others: [],
    },
  ],
};
const ready: BatchView = {
  ...found,
  items: [
    {
      ...found.items[0]!,
      state: 'ready',
      preview: {
        id: 'p',
        name: 'Better Horses',
        kind: 'lml',
        files: ['lml/x'],
        replaces: [],
        skipped: [],
        hints: [],
        missing: [],
        source: '',
        same: [],
      },
    },
  ],
};

let arc: ArcAPI;
beforeEach(() => {
  arc = installArcMock();
});

describe('Set up a list buttons', () => {
  it('getting mods works without folder permission (it never touches the game folder)', async () => {
    vi.mocked(arc.rdr2.listFind).mockResolvedValue(found);
    render(<Rdr2List blocked="" ensureWritable={async () => false} onChanged={() => undefined} />);
    fireEvent.change(screen.getByLabelText('Mod list'), { target: { value: 'Better Horses' } });
    fireEvent.click(screen.getByRole('button', { name: /Find them/ }));
    const get = await screen.findByRole('button', { name: /Get 1 mod/ });
    expect((get as HTMLButtonElement).disabled).toBe(false);
  });

  it('Install asks for the folder permission first, and stops if you say no', async () => {
    vi.mocked(arc.rdr2.listFind).mockResolvedValue(ready);
    const ensure = vi.fn(async () => false);
    render(<Rdr2List blocked="" ensureWritable={ensure} onChanged={() => undefined} />);
    fireEvent.change(screen.getByLabelText('Mod list'), { target: { value: 'Better Horses' } });
    fireEvent.click(screen.getByRole('button', { name: /Find them/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Install 1 ready/ }));
    await waitFor(() => expect(ensure).toHaveBeenCalled());
    expect(arc.rdr2.listInstall).not.toHaveBeenCalled();
  });

  it('says why when changes can’t happen', async () => {
    vi.mocked(arc.rdr2.listFind).mockResolvedValue(found);
    render(
      <Rdr2List
        blocked="Close Red Dead Redemption 2 to change mods."
        ensureWritable={async () => true}
        onChanged={() => undefined}
      />,
    );
    fireEvent.change(screen.getByLabelText('Mod list'), { target: { value: 'Better Horses' } });
    fireEvent.click(screen.getByRole('button', { name: /Find them/ }));
    expect(await screen.findByText('Close Red Dead Redemption 2 to change mods.')).toBeTruthy();
  });
});
