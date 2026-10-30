import type { Theme } from '@earendil-works/pi-coding-agent';
import { type Component, truncateToWidth, visibleWidth } from '@earendil-works/pi-tui';

export type ActivityPhase = 'ready' | 'working' | 'thinking' | 'replying' | 'tools';
const LABELS: Record<ActivityPhase, string> = {
  ready: 'Ready', working: 'Working', thinking: 'Thinking', replying: 'Replying', tools: 'Running tools',
};

export interface ActivityRowOptions {
  getPhase(): ActivityPhase;
  getPermissionStatus(): string | undefined;
  getHints(): readonly string[];
  theme: Pick<Theme, 'fg' | 'bold'>;
}

/** Presentation only: keyed live permission status is never an authorization grant. */
export function createActivityRow(options: ActivityRowOptions): Component {
  return {
    invalidate() {},
    render(width) {
      if (width <= 0) return [];
      const mode = options.getPermissionStatus();
      const permission = mode === 'strict' ? 'Strict' : mode === 'destructive' ? 'Ask risky'
        : mode === 'session-all' ? 'Allow all (session)' : 'Unknown';
      const compact = mode === 'session-all' ? 'All:session' : mode === 'destructive' ? 'Ask risky' : permission;
      const fullBadge = `[${permission}]`;
      const badge = visibleWidth(fullBadge) + 6 <= width ? fullBadge : `[${compact}]`;
      const paintedBadge = options.theme.fg(mode === 'strict' ? 'success' : 'warning', badge);
      const phaseBudget = width - visibleWidth(badge) - 2;
      const phase = options.theme.bold(LABELS[options.getPhase()]);
      // Keep permission mode ahead of optional hints and, on very small panes, phase text.
      const left = phaseBudget > 0
        ? `${truncateToWidth(phase, phaseBudget, '…')}  ${paintedBadge}`
        : truncateToWidth(paintedBadge, width, '…');
      const hints = options.getHints().join(' · ');
      if (hints && visibleWidth(left) + visibleWidth(hints) + 2 <= width) {
        return [left + ' '.repeat(width - visibleWidth(left) - visibleWidth(hints)) + options.theme.fg('dim', hints)];
      }
      return [left];
    },
  };
}
