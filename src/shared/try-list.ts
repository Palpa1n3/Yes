/** "New features": the things added lately that nobody has tried for real yet. Plain words;
 *  add to it when something ships, and take out what has been proved to work. */
export interface TryItem {
  id: string;
  title: string;
  how: string;
  /** The section it is in, or 'keys' for Settings › Keys; empty when there is nowhere to go. */
  to: 'chat' | 'hardware' | 'agents' | 'sorter' | 'tuner' | 'keys' | '';
}

export const TRY_ITEMS: TryItem[] = [
  {
    id: 'keys',
    title: 'The new Keys page',
    how: 'Open it and check each key you have already added says Saved.',
    to: 'keys',
  },
  {
    id: 'phone',
    title: 'The phone app',
    how: 'Update it. Delete a chat on the phone and check it goes on the PC. Start a reply, then switch Wi-Fi off.',
    to: '',
  },
  {
    id: 'work-mode',
    title: 'Work mode',
    how: 'In Engine Room, preview Work mode, start it, then leave it. Check the power plan went back.',
    to: 'hardware',
  },
  {
    id: 'quiet-mode',
    title: 'Quiet mode',
    how: 'Start Quiet mode and accept the Windows prompt, then leave it.',
    to: 'hardware',
  },
  {
    id: 'big-project',
    title: 'A bigger project',
    how: 'In Alton’s work, tick “One finished piece”, give a small job and a low limit, then read the saved file. Uses Claude credit.',
    to: 'agents',
  },
  {
    id: 'ask',
    title: 'New things to ask in chat',
    how: 'Ask for a PC check-up, to put two windows side by side, and what Alton is doing right now.',
    to: 'chat',
  },
  {
    id: 'sorter',
    title: 'Playlist sorting from your phone',
    how: 'Sort a small playlist from the phone with your Spotify account.',
    to: 'sorter',
  },
  {
    id: 'project-files',
    title: 'Give a project your own notes',
    how: 'On Alton’s work, tick “One finished piece”, press Add your own notes and pick a text file, then start it (it can cost up to $0.50).',
    to: '',
  },
  {
    id: 'play-in-time',
    title: 'Strum along in time',
    how: 'Life › Guitar tuner on the PC, or the Guitar tuner card on the phone: press Play in time and strum once on each beat.',
    to: '',
  },
  {
    id: 'routine-file',
    title: 'Share a routine as a file',
    how: 'In Routines, press Save as a file, then Add from a file and pick it: check every step is listed before you add it.',
    to: '',
  },
  {
    id: 'project-folder',
    title: 'A project with its own folder',
    how: 'On Alton’s work, tick “One finished piece” and start a small project (it can cost up to $0.50), then press Open folder.',
    to: '',
  },
  {
    id: 'chord-check',
    title: 'Check a chord on your guitar',
    how: 'Life › Guitar tuner on the PC, or the Guitar tuner card on the phone: pick a chord, listen, strum once.',
    to: '',
  },
  {
    id: 'app-controls',
    title: 'Ask what’s ticked in an app',
    how: 'Open a settings window in any app, then ask Alton “what’s turned on in this window?”. Needs screen awareness on.',
    to: '',
  },
  {
    id: 'photos',
    title: 'Photo clean-up on the phone',
    how: 'In the phone app: Settings › Phone health › Clean up my phone, and Privacy & backup › Private photo cleanup. Try on pictures you don’t mind losing first.',
    to: '',
  },
  {
    id: 'tuner',
    title: 'The guitar tuner',
    how: 'Press Start on the PC, or Tune my guitar on the phone, play one string at a time and see if it says in tune.',
    to: 'tuner',
  },
  {
    id: 'power',
    title: 'Surviving a power cut',
    how: 'Give a background job, turn the PC off while it runs, then start it and check the job carries on.',
    to: 'agents',
  },
  {
    id: 'days',
    title: 'Leaving Alton on for days',
    how: 'Leave it running for three days and check its memory in Task Manager each day.',
    to: '',
  },
  {
    id: 'reader',
    title: 'Narrator (screen reader)',
    how: 'Press Windows + Ctrl + Enter, then move through Alton’s pages.',
    to: '',
  },
];
