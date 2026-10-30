import { normalizeContext } from '@earendil-works/pi-ai';
import { convertToLlm, type ExtensionAPI, type ExtensionContext } from '@earendil-works/pi-coding-agent';
import { stripTerminalSequences, truncateToWidth, wrapTextWithAnsi } from '@earendil-works/pi-tui';
import { HELPER_SETTINGS_EVENT, type HelperSettingsOwner } from '../settings-hub/contracts.js';

// Prompts follow Pringled's MIT-licensed helpers; policy/UI are local to this setup.
const PROMPTS = {
  recap: 'The user is returning to this session. In at most 40 words recap what was worked on, what got done, and what is next or waiting on them. Plain text, no preamble.',
  'heads-up': 'Look back at the last task. Flag one important tradeoff, assumption, unchecked result or out-of-scope change the user might have missed. Exclude anything already clear in the final reply and anything minor. At most 40 plain-text words, or exactly NONE.',
  next: 'Predict the obvious next message the user will type, in their language and tone, under 12 words. Return only that suggestion, no quotes or markdown. If no next step is obvious return NONE.',
};
type Helper = keyof typeof PROMPTS;
const names = Object.keys(PROMPTS) as Helper[];
const isHelper = (s: string): s is Helper => names.some(n => n === s);

export default function helpers(pi: ExtensionAPI): void {
  const enabled = new Set<Helper>(), leases = new Set<string>();
  const requests = new Map<Helper, AbortController>();
  let alive = false, generation = 0, suggestion = '', userWork = false;
  let lastRequest: Parameters<typeof convertToLlm>[0] = [], reply: any, toolCount = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let current: ExtensionContext | undefined;
  let settingsOwner: HelperSettingsOwner | undefined;
  const setAutomatic = (name: Helper, value: boolean): void => {
    if (value) enabled.add(name);
    else { enabled.delete(name); requests.get(name)?.abort(); if (name === 'recap') clearTimeout(timer); }
  };
  pi.events.on(HELPER_SETTINGS_EVENT, (query: any) => {
    if (!query || typeof query !== 'object' || Array.isArray(query) || query.version !== 1 || query.result !== undefined ||
        query.sessionId !== current?.sessionManager.getSessionId() || !settingsOwner?.isCurrent()) return;
    query.result = settingsOwner;
  });
  const key = (name: Helper) => `pringled-${name}`;
  const blocked = () => {
    const query = { active: false }; pi.events.emit('local-permissions:prompt-state', query);
    return query.active || leases.size > 0;
  };
  const clear = (ctx?: ExtensionContext) => {
    generation++; clearTimeout(timer); timer = undefined;
    for (const request of requests.values()) request.abort(); requests.clear(); suggestion = '';
    if (ctx?.mode === 'tui') for (const name of names) ctx.ui.setWidget(key(name), undefined);
  };
  pi.events.on('local-permissions:ui-lease', (event: any) => {
    if (typeof event?.id !== 'string' || typeof event.active !== 'boolean') return;
    if (event.active) { leases.add(event.id); clear(current); } else leases.delete(event.id);
  });
  const show = (ctx: ExtensionContext, name: Helper, text?: string) => ctx.ui.setWidget(key(name), text ? (_tui, theme) => ({
    invalidate() {},
    render(width: number) {
      if (width < 1) return [];
      const label = name === 'next' ? 'Next · /next accept: ' : `${name}: `;
      return wrapTextWithAnsi(label + text, width).slice(0, 4).map(row => truncateToWidth(theme.fg(name === 'heads-up' ? 'warning' : 'dim', row), width, ''));
    },
  }) : undefined);

  async function request(name: Helper, ctx: ExtensionContext): Promise<void> {
    if (!alive || ctx.mode !== 'tui' || !ctx.model || !ctx.isIdle() || ctx.hasPendingMessages() || blocked()) {
      ctx.ui.notify('Helpers need an idle local terminal with no active approval or dialog.', 'info'); return;
    }
    requests.get(name)?.abort();
    const controller = new AbortController(); requests.set(name, controller);
    const identity = [ctx.sessionManager.getSessionId(), ctx.sessionManager.getLeafId()] as const;
    const version = generation;
    const timeout = setTimeout(() => controller.abort(), 60_000);
    try {
      const source = lastRequest.length && reply ? [...lastRequest, reply] : ctx.sessionManager.buildSessionProjection().messages;
      const ask = { role: 'user' as const, content: [{ type: 'text' as const, text: PROMPTS[name] }], timestamp: Date.now() };
      const level = pi.getThinkingLevel();
      const answer = await ctx.modelRegistry.streamSimple(ctx.model, normalizeContext({ messages: convertToLlm([...source, ask]) }), {
        reasoning: ctx.model.reasoning && level !== 'off' ? level : undefined,
        maxTokens: 2000, sessionId: identity[0], signal: controller.signal,
      }).result();
      if (!alive || controller.signal.aborted || generation !== version || requests.get(name) !== controller ||
          identity[0] !== ctx.sessionManager.getSessionId() || identity[1] !== ctx.sessionManager.getLeafId() ||
          !ctx.isIdle() || ctx.hasPendingMessages() || blocked() || answer.stopReason !== 'stop') return;
      let text = stripTerminalSequences(answer.content.map(part => part.type === 'text' ? part.text : '').join(''))
        .replace(/[\x00-\x1f\x7f-\x9f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^["'`]|["'`]$/g, '');
      if (/^none\.?$/i.test(text)) text = '';
      if (name === 'next' && text.length > 100) text = '';
      if (name === 'next') suggestion = text;
      show(ctx, name, text.slice(0, 1000) || undefined);
    } catch {
      if (!controller.signal.aborted && alive && generation === version) ctx.ui.notify(`${name}: no helper result (provider unavailable or request failed).`, 'warning');
    } finally {
      clearTimeout(timeout); if (requests.get(name) === controller) requests.delete(name);
    }
  }
  for (const name of names) pi.registerCommand(name, {
    description: name === 'next' ? 'Suggest a next prompt; /next accept fills an empty draft without submitting' : `Request a ${name} (one extra current-model call)`,
    handler: async (args, ctx) => {
      if (name === 'next' && args.trim() === 'accept') {
        if (ctx.mode !== 'tui' || !alive || !ctx.isIdle() || ctx.hasPendingMessages() || blocked() || ctx.ui.getEditorText() !== '') {
          ctx.ui.notify('Suggestion not accepted: keep drafts and active dialogs unchanged.', 'info'); return;
        }
        if (suggestion) { ctx.ui.setEditorText(suggestion); suggestion = ''; show(ctx, 'next'); }
        return;
      }
      if (args.trim()) { ctx.ui.notify(`Usage: /${name}${name === 'next' ? ' [accept]' : ''}`, 'info'); return; }
      await request(name, ctx);
    },
  });
  pi.registerCommand('helpers', {
    description: 'Manual by default; /helpers <recap|heads-up|next> <on|off> opts in for this session (extra model usage)',
    handler: async (args, ctx) => {
      const parts = args.trim().split(/\s+/);
      if (args.trim()) {
        const [name, value] = parts;
        if (parts.length !== 2 || !isHelper(name) || !['on', 'off'].includes(value)) { ctx.ui.notify('Usage: /helpers <recap|heads-up|next> <on|off>', 'info'); return; }
        setAutomatic(name, value === 'on');
      }
      ctx.ui.notify(`Helpers (extra model usage): ${names.map(n => `${n} ${enabled.has(n) ? 'automatic' : 'manual'}`).join(' · ')}. Opt-in resets on reload/session replacement.`, 'info');
    },
  });
  pi.on('context_with_system', async event => { lastRequest = event.messages; });
  pi.on('before_agent_start', async event => { userWork = event.messageType === 'user'; });
  pi.on('agent_start', async (_event, ctx) => { clear(ctx); reply = undefined; toolCount = 0; });
  pi.on('agent_end', async event => { reply = event.messages.at(-1); toolCount = event.messages.filter(m => m.role === 'toolResult').length; });
  pi.on('agent_settled', async (_event, ctx) => {
    if (!alive || !userWork || ctx.mode !== 'tui' || reply?.role !== 'assistant' || reply.stopReason !== 'stop' || blocked()) return;
    if (enabled.has('next')) void request('next', ctx);
    if (enabled.has('heads-up') && toolCount >= 3) void request('heads-up', ctx);
    if (enabled.has('recap') && ctx.sessionManager.getBranch().filter(e => e.type === 'message' && e.message.role === 'user').length >= 3) {
      clearTimeout(timer); const version = generation;
      timer = setTimeout(() => { if (alive && generation === version && enabled.has('recap')) void request('recap', ctx); }, 180_000);
    }
  });
  pi.on('input', async (_event, ctx) => { clear(ctx); });
  pi.on('session_tree', async (_event, ctx) => { clear(ctx); lastRequest = []; reply = undefined; userWork = false; });
  pi.on('session_start', async (_event, ctx) => {
    clear(ctx); current = ctx; alive = true; enabled.clear(); leases.clear(); lastRequest = []; reply = undefined; userWork = false;
    const sessionId = ctx.sessionManager.getSessionId();
    const requireOwner = (): void => { if (!owner.isCurrent()) throw new Error('Helper settings owner is no longer active'); };
    // Request cancellation (including the hub's UI lease) must not retire this capability.
    const owner: HelperSettingsOwner = {
      isCurrent: () => alive && current === ctx && ctx.mode === 'tui' && settingsOwner === owner && ctx.sessionManager.getSessionId() === sessionId,
      read() { requireOwner(); return { recap: enabled.has('recap'), 'heads-up': enabled.has('heads-up'), next: enabled.has('next') }; },
      apply(flags) {
        requireOwner();
        if (!flags || typeof flags !== 'object' || Array.isArray(flags) || Object.keys(flags).length !== names.length ||
            !Object.keys(flags).every(isHelper) || !names.every(name => typeof flags[name] === 'boolean')) throw new Error('Invalid helper settings');
        for (const name of names) setAutomatic(name, flags[name]);
      },
    };
    settingsOwner = owner;
  });
  pi.on('session_shutdown', async (_event, ctx) => { alive = false; settingsOwner = undefined; clear(ctx); current = undefined; leases.clear(); });
}
