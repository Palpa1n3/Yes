import { Gauge, Lightbulb, MessageSquarePlus, Search, ShieldAlert, Timer } from 'lucide-react';
import { useApprovalStore } from '@renderer/components/hud/ApprovalCards';
import { Button } from '@renderer/components/ui/Button';
import { useConversationStore } from '@renderer/stores/conversationStore';
import { useUiStore } from '@renderer/stores/uiStore';

/** Home's quick actions (EXPANSION-PLAN.md, Stage C): what's waiting for you, and one-click
 *  shortcuts. Only safe, instant actions here; bigger ones open their section. */
export function QuickActions() {
  const waiting = useApprovalStore((s) => s.items.length);
  const ui = useUiStore.getState;
  return (
    <div
      className="flex shrink-0 flex-wrap items-center justify-center gap-2"
      aria-label="Quick actions"
    >
      {waiting > 0 && (
        <span
          role="status"
          className="inline-flex items-center gap-1.5 rounded-[5px] border border-amber/60 px-2.5 py-1 text-[12px] text-amber"
        >
          <ShieldAlert className="h-4 w-4" aria-hidden />
          {waiting} waiting for your approval
        </span>
      )}
      <Button
        size="sm"
        icon={<MessageSquarePlus className="h-3.5 w-3.5" aria-hidden />}
        onClick={() => {
          ui().setTab('chat');
          void useConversationStore.getState().newChat(false);
        }}
      >
        New chat
      </Button>
      <Button
        size="sm"
        icon={<Search className="h-3.5 w-3.5" aria-hidden />}
        onClick={() => ui().setPaletteOpen(true)}
        title="Search everything (Ctrl+K)"
      >
        Search
      </Button>
      <Button
        size="sm"
        icon={<Timer className="h-3.5 w-3.5" aria-hidden />}
        onClick={() => void window.arc.timers.add(25, 'Focus', 'focus')}
      >
        Focus 25 min
      </Button>
      <Button
        size="sm"
        icon={<Lightbulb className="h-3.5 w-3.5" aria-hidden />}
        onClick={() => ui().setTab('lights')}
      >
        Lights
      </Button>
      <Button
        size="sm"
        icon={<Gauge className="h-3.5 w-3.5" aria-hidden />}
        onClick={() => ui().setTab('hardware')}
      >
        Engine Room
      </Button>
    </div>
  );
}
