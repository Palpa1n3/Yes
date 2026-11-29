/** Alton's priority over the PC lights. ASUS's own lighting software (the Aura "LightingService"
 *  and the AacAmbientLighting app) keeps putting its lighting back, undoing what Alton sets
 *  through OpenRGB. With priority on, Alton pauses exactly those two: the service is stopped and
 *  set to start by hand (one Windows admin prompt, which is the user's approval) and the ambient
 *  app is closed. Fan control and the main Armoury Crate service are never touched. Handing back
 *  puts the service's start mode back as it was and starts it again. */
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import {
  findRivals,
  parseScQc,
  parseScQuery,
  startupTypeFor,
  tasklistNames,
  type PriorityStatus,
  type StartMode,
} from '@shared/lights';

export type { PriorityStatus };

export const ASUS_LIGHTING_SERVICE = 'LightingService';
export const ASUS_AMBIENT_EXE = 'AacAmbientLighting.exe';
const AMBIENT_PATH = 'C:\\Program Files\\ASUS\\AacAmbientHal\\AacAmbientLighting.exe';

type Run = (file: string, args: string[]) => Promise<string>;

const run: Run = (file, args) =>
  new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout: 15_000 }, (_err, out, errOut) =>
      resolve(`${String(out ?? '')}${String(errOut ?? '')}`),
    );
  });

/** Run a fixed PowerShell script as administrator: Windows shows its own prompt. Rejects with a
 *  plain message if the user says no or it fails. Never pass user text into `script`. */
export function runElevated(script: string): Promise<void> {
  const enc = Buffer.from(script, 'utf16le').toString('base64');
  const outer = [
    "$ErrorActionPreference = 'Stop'",
    `$p = Start-Process -FilePath powershell.exe -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ArgumentList '-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-EncodedCommand','${enc}'`,
    'exit $p.ExitCode',
  ].join('; ');
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', outer],
      { windowsHide: true, timeout: 120_000 },
      (err, _out, errOut) => {
        if (!err) return resolve();
        const why = String(errOut ?? '') + (err.message ?? '');
        reject(
          new Error(
            /cancel/i.test(why)
              ? 'You said no at the Windows prompt, so nothing changed.'
              : 'Windows couldn’t make the change (it needs administrator rights).',
          ),
        );
      },
    );
  });
}

export class LightPriority {
  constructor(
    private readonly d: {
      isOn(): boolean;
      /** Save the priority switch and (when taking it) how the service started before. */
      save(on: boolean, asusStart?: StartMode): void;
      /** The start mode saved when priority was taken. */
      savedStart(): StartMode;
      run?: Run;
      elevated?: (script: string) => Promise<void>;
      platform?: string;
    },
  ) {}

  private get exec(): Run {
    return this.d.run ?? run;
  }

  async status(): Promise<PriorityStatus> {
    if ((this.d.platform ?? process.platform) !== 'win32')
      return {
        on: false,
        asusService: 'missing',
        asusStart: 'unknown',
        ambientRunning: false,
        others: [],
      };
    const [q, qc, tl] = await Promise.all([
      this.exec('sc', ['query', ASUS_LIGHTING_SERVICE]),
      this.exec('sc', ['qc', ASUS_LIGHTING_SERVICE]),
      this.exec('tasklist', ['/fo', 'csv', '/nh']),
    ]);
    const names = tasklistNames(tl);
    const rivals = findRivals(names);
    return {
      on: this.d.isOn(),
      asusService: parseScQuery(q),
      asusStart: parseScQc(qc),
      ambientRunning: names.some((n) => n.toLowerCase() === ASUS_AMBIENT_EXE.toLowerCase()),
      others: rivals.filter((r) => !r.pausable).map((r) => r.name),
    };
  }

  /** Close ASUS's ambient-lighting app if it's running (no admin needed). True if it was. */
  async closeAmbient(): Promise<boolean> {
    const names = tasklistNames(await this.exec('tasklist', ['/fo', 'csv', '/nh']));
    if (!names.some((n) => n.toLowerCase() === ASUS_AMBIENT_EXE.toLowerCase())) return false;
    await this.exec('taskkill', ['/im', ASUS_AMBIENT_EXE, '/f']);
    return true;
  }

  /** Give Alton priority. Returns what was done, in plain words. */
  async take(): Promise<string> {
    const s = await this.status();
    const done: string[] = [];
    // How it started before Alton touched it. Already holding priority: keep what was saved.
    // Found stopped and set to start by hand without Alton's priority: that's unusual for
    // ASUS's service (an earlier attempt that half-worked could leave it so), so don't record
    // it as the original ("unknown" hands back to ASUS's normal automatic start).
    const original: StartMode = s.on
      ? this.d.savedStart()
      : s.asusService === 'stopped' && s.asusStart === 'manual'
        ? 'unknown'
        : s.asusStart;
    if (s.asusService !== 'missing' && (s.asusService === 'running' || s.asusStart === 'auto')) {
      // Stop first, then stop it starting by itself; the first error stops the script, so a
      // failure can't leave it half changed.
      await (this.d.elevated ?? runElevated)(
        [
          "$ErrorActionPreference = 'Stop'",
          `$s = '${ASUS_LIGHTING_SERVICE}'`,
          'Stop-Service -Name $s -Force',
          'Set-Service -Name $s -StartupType Manual',
        ].join('; '),
      );
      // Check it really happened before saying so.
      const after = await this.status();
      if (after.asusService === 'running')
        throw new Error(
          'Windows accepted the change, but ASUS’s Aura lighting service is still running, so Alton doesn’t have priority yet. Try again, or close Armoury Crate first.',
        );
      done.push(
        'paused ASUS’s Aura lighting service (it won’t start by itself until you hand back)',
      );
    }
    this.d.save(true, original);
    if (await this.closeAmbient()) done.push('closed ASUS ambient lighting');
    return done.length
      ? `Alton has priority over the lights: ${done.join(' and ')}.`
      : 'Alton has priority over the lights (no ASUS lighting software was running).';
  }

  /** Hand the lights back to ASUS: start mode as before, service running, ambient app open. */
  async giveBack(): Promise<string> {
    const s = await this.status();
    let startsLater = false;
    if (s.asusService !== 'missing') {
      // As it was: only "disabled" is kept as it was; otherwise ASUS's normal automatic start
      // ("manual" can only come from Alton or a half-done change).
      const mode = startupTypeFor(this.d.savedStart() === 'disabled' ? 'disabled' : 'auto');
      await (this.d.elevated ?? runElevated)(
        [
          "$ErrorActionPreference = 'Stop'",
          `$s = '${ASUS_LIGHTING_SERVICE}'`,
          `Set-Service -Name $s -StartupType ${mode}`,
          mode === 'Disabled' ? '' : 'Start-Service -Name $s',
        ]
          .filter(Boolean)
          .join('; '),
      );
      const after = await this.status();
      startsLater = mode !== 'Disabled' && after.asusService !== 'running';
    }
    this.d.save(false);
    if (existsSync(AMBIENT_PATH) && !s.ambientRunning)
      try {
        spawn(AMBIENT_PATH, [], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      } catch {
        /* it starts again at the next sign-in anyway */
      }
    if (s.asusService === 'missing')
      return 'Handed the lights back (ASUS’s lighting service isn’t installed any more).';
    return startsLater
      ? 'Handed the lights back to Armoury Crate. ASUS’s lighting service is set to start with Windows again, but didn’t start just now.'
      : 'Handed the lights back to Armoury Crate: ASUS’s lighting service is running again.';
  }
}
