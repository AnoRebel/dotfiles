import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent';

interface QueueSnapshot { pending: number; paused: boolean; blocked: boolean }
function snapshot(value: unknown): QueueSnapshot | undefined {
  if (!value || typeof value !== 'object') return;
  const { pending, paused, blocked } = value as Record<string, unknown>;
  if (typeof pending !== 'number' || !Number.isSafeInteger(pending) || pending < 0 || typeof paused !== 'boolean' || typeof blocked !== 'boolean') return;
  return { pending, paused, blocked };
}

export default function queueStatus(pi: ExtensionAPI): void {
  let ctx: ExtensionContext | undefined;
  let latest: QueueSnapshot | undefined;
  function publish(): void {
    if (!ctx?.hasUI) return;
    const state = latest;
    const suffix = state?.paused ? 'paused' : state?.blocked ? 'control' : '';
    const text = state?.pending ? `${state.pending}${suffix ? ' · ' + suffix : ''}` : suffix || undefined;
    ctx.ui.setStatus('queue-steer', text);
  }
  pi.events.on('queue-steer:state', (value: unknown) => {
    const state = snapshot(value);
    if (!state) return;
    latest = state; publish();
  });
  pi.on('session_start', (_event, next) => {
    ctx = next;
    // ponytail: Factory's bootstrap mirror is process-wide; live updates use
    // this session's event bus. Multi-TUI SDK hosts should omit the seed.
    const factory = globalThis as typeof globalThis & { __tmustierPiQueueSteerState?: unknown };
    if (next.hasUI) latest ??= snapshot(factory.__tmustierPiQueueSteerState);
    publish();
  });
  pi.on('session_shutdown', () => {
    if (ctx?.hasUI) ctx.ui.setStatus('queue-steer', undefined);
    ctx = undefined; latest = undefined;
  });
}
