/** Settings › Keys: every key and private link in one place. Each is saved encrypted on this PC
 *  and never shown again; this page only learns whether one is saved. */
import { useEffect, useState } from 'react';
import type { ModKeyId } from '@shared/mod-keys';
import { useCalendarStore } from '@renderer/stores/calendarStore';
import { useUiStore } from '@renderer/stores/uiStore';
import { Field, Section } from './controls';

type Result = { ok: boolean; message: string };

interface RowProps {
  label: string;
  where: string;
  saved: boolean | null;
  placeholder: string;
  /** mod.io needs its API path as well as the key. */
  second?: string;
  save(value: string, second: string): Promise<Result>;
  remove(): Promise<unknown>;
  changed(): void;
}

const INPUT =
  'h-8 min-w-0 flex-1 rounded-[6px] border border-line bg-panel-raised/80 px-2 font-mono text-[12px] text-text-primary placeholder:text-text-muted/70 focus:border-accent focus:outline-none';

function KeyRow({ label, where, saved, placeholder, second, save, remove, changed }: RowProps) {
  const [value, setValue] = useState('');
  const [extra, setExtra] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  const submit = async (): Promise<void> => {
    setBusy(true);
    setResult(null);
    try {
      const r = await save(value, extra);
      setResult(r);
      if (r.ok) {
        setValue('');
        setExtra('');
        changed();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Field label={label} hint={where} stacked>
      {saved ? (
        <div className="flex items-center gap-2">
          <span className="font-mono text-[12px] text-ok">Saved</span>
          <button
            type="button"
            className="hud-button"
            aria-label={`Remove ${label}`}
            onClick={() => {
              setResult(null);
              void remove().then(changed);
            }}
          >
            Remove
          </button>
        </div>
      ) : (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (value.trim()) void submit();
          }}
        >
          <input
            type="password"
            className={INPUT}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={placeholder}
            aria-label={label}
            autoComplete="off"
            spellCheck={false}
          />
          {second && (
            <input
              className={INPUT}
              value={extra}
              onChange={(e) => setExtra(e.target.value)}
              placeholder={second}
              aria-label={`${label}: API path`}
              autoComplete="off"
              spellCheck={false}
            />
          )}
          <button type="submit" className="hud-button" disabled={busy || !value.trim()}>
            {busy ? 'Checking…' : 'Save'}
          </button>
        </form>
      )}
      {result && (
        <p role="status" className={`text-[12px] ${result.ok ? 'text-ok' : 'text-alert'}`}>
          {result.message}
        </p>
      )}
    </Field>
  );
}

type Id = ModKeyId | 'claude' | 'nexus' | 'fish' | 'smartthings' | 'discord';

export function KeysTab() {
  const [saved, setSaved] = useState<Partial<Record<Id, boolean>>>({});
  const calendar = useCalendarStore((s) => s.configured);
  const openSettings = useUiStore((s) => s.openSettings);

  const refresh = (): void => {
    const put = (more: Partial<Record<Id, boolean>>): void => setSaved((s) => ({ ...s, ...more }));
    void window.arc.ai.status().then((a) => put({ claude: a.hasKey }));
    void window.arc.mods.status().then((m) => put({ nexus: m.keySet }));
    void window.arc.voice.status().then((v) => put({ fish: v.fishKey }));
    void window.arc.smarthome.status().then((on) => put({ smartthings: on }));
    void window.arc.discord.status().then((on) => put({ discord: on }));
    void window.arc.keys.status().then(put);
  };
  useEffect(refresh, []);

  const row = (id: Id): { saved: boolean | null; changed(): void } => ({
    saved: saved[id] ?? null,
    changed: refresh,
  });

  return (
    <>
      <Section title="AI and voice">
        <KeyRow
          label="Claude (Anthropic) key"
          where="console.anthropic.com › API Keys. Set a monthly limit there too."
          placeholder="sk-ant-…"
          {...row('claude')}
          save={(v) => window.arc.ai.setKey(v.trim())}
          remove={() => window.arc.ai.clearKey()}
        />
        <KeyRow
          label="Fish Audio key"
          where="Only for a Fish Audio voice. fish.audio › API keys."
          placeholder="Fish Audio API key"
          {...row('fish')}
          save={(v) => window.arc.voice.setFishKey(v)}
          remove={() => window.arc.voice.clearFishKey()}
        />
      </Section>
      <Section title="Games and mods">
        <KeyRow
          label="Nexus Mods key"
          where="nexusmods.com › your account › API keys (Personal API Key, at the bottom)."
          placeholder="Nexus Mods API key"
          {...row('nexus')}
          save={(v) => window.arc.mods.setKey(v)}
          remove={() => window.arc.mods.clearKey()}
        />
        <KeyRow
          label="CurseForge key"
          where="console.curseforge.com › API keys. Saved ready for CurseForge mods, which Alton can’t browse yet."
          placeholder="CurseForge API key"
          {...row('curseforge')}
          save={(v) => window.arc.keys.set('curseforge', v)}
          remove={() => window.arc.keys.clear('curseforge')}
        />
        <KeyRow
          label="mod.io key"
          where="mod.io/me/access › API access. Copy the key and the API path. Saved ready for mod.io mods, which Alton can’t browse yet."
          placeholder="mod.io API key"
          second="https://u-1234.modapi.io/v1"
          {...row('modio')}
          save={(v, path) => window.arc.keys.set('modio', v, path)}
          remove={() => window.arc.keys.clear('modio')}
        />
      </Section>
      <Section title="Connections">
        <KeyRow
          label="Calendar link"
          where="Google Calendar › Settings › your calendar › Secret address in iCal format."
          placeholder="https://calendar.google.com/calendar/ical/…"
          saved={calendar}
          changed={refresh}
          save={(v) => window.arc.calendar.setUrl(v)}
          remove={() => window.arc.calendar.clearUrl()}
        />
        <KeyRow
          label="SmartThings token"
          where="account.smartthings.com/tokens."
          placeholder="SmartThings token"
          {...row('smartthings')}
          save={(v) => window.arc.smarthome.set(v)}
          remove={() => window.arc.smarthome.clear()}
        />
        <KeyRow
          label="Discord webhook link"
          where="Discord: Server Settings › Integrations › Webhooks › Copy Webhook URL."
          placeholder="https://discord.com/api/webhooks/…"
          {...row('discord')}
          save={(v) => window.arc.discord.set(v)}
          remove={() => window.arc.discord.clear()}
        />
        <Field
          label="Email password and Spotify"
          hint="These need more than a key: email is set up with your address in Connections, and Spotify signs in from the Playlist sorter."
        >
          <button type="button" className="hud-button" onClick={() => openSettings('connections')}>
            Connections
          </button>
        </Field>
      </Section>
    </>
  );
}
