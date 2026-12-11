import { describe, expect, it } from 'vitest';
import { TOOLS } from '../../src/main/services/anthropic-provider';
import { actsOnSomething, TOOL_LEVELS } from '../../src/shared/tool-levels';
import { needsApproval, riskyTool } from '../../src/shared/tool-guard';

describe('permission levels', () => {
  it('every tool has one, and nothing listed is gone', () => {
    expect(TOOLS.map((t) => t.name).sort()).toEqual(Object.keys(TOOL_LEVELS).sort());
  });

  it('a tool that changes something is never marked as only looking', () => {
    const actions = ['', 'start', 'edit', 'install', 'build', 'priority', 'mode', 'add_shift'];
    for (const [name, level] of Object.entries(TOOL_LEVELS))
      if (level === 'observe' || level === 'recommend')
        for (const action of actions)
          expect([name, riskyTool(name, { action })]).toEqual([name, null]);
  });

  it('asks about an unlisted tool even with nothing read from outside', () => {
    expect(needsApproval('brand_new_tool', {}, false)).toMatch(/no permission level/);
    expect(needsApproval('toString', {}, false)).toMatch(/no permission level/);
    expect(needsApproval('post_to_discord', {}, false)).toBeNull();
    expect(needsApproval('post_to_discord', {}, true)).not.toBeNull();
  });

  it('records tools that act, not ones that only look', () => {
    expect(actsOnSomething('set_volume')).toBe(true);
    expect(actsOnSomething('post_to_discord')).toBe(true);
    expect(actsOnSomething('get_weather')).toBe(false);
    expect(actsOnSomething('not_a_tool')).toBe(false);
  });

  it('locks paid background work after outside content', () => {
    expect(needsApproval('background_project', { action: 'start' }, true)).toMatch(/paid/);
    expect(needsApproval('manage_background_task', { action: 'edit' }, true)).toMatch(/paid/);
    expect(needsApproval('background_project', { action: 'list' }, true)).toBeNull();
    expect(needsApproval('manage_background_task', { action: 'cancel' }, true)).toBeNull();
  });
});
