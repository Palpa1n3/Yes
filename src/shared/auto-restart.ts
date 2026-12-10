/** When the PC app may restart itself to put a downloaded update in. Pure, so it can be tested. */

export interface RestartState {
  /** The "install updates by itself" setting. */
  enabled: boolean;
  /** An update is downloaded. */
  ready: boolean;
  /** Seconds since the keyboard or mouse was last touched. */
  idleSeconds: number;
  /** A game or full-screen app, a running task, Agent Mode, a focus timer or a conversation. */
  busy: boolean;
}

export const IDLE_BEFORE_RESTART = 180;

export const mayRestartNow = (s: RestartState): boolean =>
  s.enabled && s.ready && !s.busy && s.idleSeconds >= IDLE_BEFORE_RESTART;
