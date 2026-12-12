import {
  Activity,
  AppWindow,
  HardDrive,
  ListChecks,
  MessagesSquare,
  NotebookPen,
  LayoutDashboard,
  Network,
  Workflow,
  Puzzle,
  Pickaxe,
  Lightbulb,
  Gauge,
  Bot,
  HeartPulse,
  Crosshair,
  Mountain,
  Trees,
  Library,
  Compass,
  PackageSearch,
  Eraser,
  ListMusic,
  Mic,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import type { TabId } from '@renderer/stores/uiStore';

export interface TabDef {
  id: TabId;
  label: string;
  code: string; // footer section code
  icon: LucideIcon;
}

export const TABS: TabDef[] = [
  { id: 'overview', label: 'Overview', code: 'SEC.01', icon: LayoutDashboard },
  { id: 'chat', label: 'Chat', code: 'SEC.08', icon: MessagesSquare },
  { id: 'notes', label: 'Notes', code: 'SEC.09', icon: NotebookPen },
  { id: 'system', label: 'System', code: 'SEC.02', icon: Activity },
  { id: 'tasks', label: 'Tasks', code: 'SEC.07', icon: ListChecks },
  { id: 'apps', label: 'Apps', code: 'SEC.03', icon: AppWindow },
  { id: 'network', label: 'Network', code: 'SEC.04', icon: Network },
  { id: 'storage', label: 'Storage', code: 'SEC.05', icon: HardDrive },
  { id: 'routines', label: 'Routines', code: 'SEC.06', icon: Workflow },
  { id: 'mods', label: 'Mods', code: 'SEC.10', icon: Puzzle },
  { id: 'minecraft', label: 'Minecraft', code: 'SEC.11', icon: Pickaxe },
  { id: 'lights', label: 'Lights', code: 'SEC.12', icon: Lightbulb },
  { id: 'hardware', label: 'Engine Room', code: 'SEC.13', icon: Gauge },
  { id: 'agents', label: 'Alton’s work', code: 'SEC.14', icon: Bot },
  { id: 'life', label: 'Life', code: 'SEC.15', icon: HeartPulse },
  { id: 'rdr2', label: 'Red Dead', code: 'SEC.16', icon: Crosshair },
  { id: 'skyrim', label: 'Skyrim', code: 'SEC.17', icon: Mountain },
  { id: 'sotf', label: 'Sons of the Forest', code: 'SEC.18', icon: Trees },
  { id: 'library', label: 'Game library', code: 'SEC.19', icon: Library },
  { id: 'browse', label: 'Browse mods', code: 'SEC.20', icon: Compass },
  { id: 'installed', label: 'Installed mods', code: 'SEC.21', icon: PackageSearch },
  { id: 'clean', label: 'Clean Mods', code: 'SEC.22', icon: Eraser },
  { id: 'sorter', label: 'Playlist sorter', code: 'SEC.23', icon: ListMusic },
  { id: 'new', label: 'New features', code: 'SEC.24', icon: Sparkles },
  { id: 'tuner', label: 'Guitar tuner', code: 'SEC.25', icon: Mic },
];
