import path from 'node:path';
import { discoverAndLoadExtensions, type ExtensionAPI, type ExtensionUIContext, type ToolDefinition } from '@earendil-works/pi-coding-agent';
import type { QuestionReply } from './bridge.ts';
import { askParams, askReply, type AskInput } from './ask-adapter.ts';

type CustomFactory = Parameters<ExtensionUIContext['custom']>[0];
type FactoryArgs = Parameters<CustomFactory>;
type QuestionFactory<T> = (tui: FactoryArgs[0], theme: FactoryArgs[1], keys: FactoryArgs[2], done: (value: T) => void) => ReturnType<CustomFactory>;

export function cancelledQuestion(error: string): QuestionReply {
  return { content: [{ type: 'text', text: `Question not answered by a human: ${error}` }], details: { answers: [], cancelled: true, error } };
}

// Load the installed renderer through Pi's own peer-aware loader. Capture its
// existing schema/handler; do not fork the questionnaire or its notes editor.
export async function loadQuestionTool(pi: Pick<ExtensionAPI, 'events'>, agentDir: string): Promise<ToolDefinition> {
  const entry = path.join(agentDir, 'npm/node_modules/pi-ask-user/index.ts');
  const loaded = await discoverAndLoadExtensions([entry], path.dirname(entry), path.join(agentDir, 'permissions', 'library-only'), pi.events);
  const tool = loaded.extensions.flatMap(extension => [...extension.tools.values()]).find(tool => tool.definition.name === 'ask_user');
  if (loaded.errors.length || !tool) throw new Error('Installed questionnaire extension failed to load');
  const native = tool.definition;
  return { ...native, name: 'ask_user_question',
    description: native.description.replaceAll('ask_user', 'ask_user_question'),
    promptGuidelines: native.promptGuidelines?.map(text => text.replaceAll('ask_user', 'ask_user_question')),
    prepareArguments: args => askParams(args as AskInput),
    parameters: { ...native.parameters, properties: { ...(native.parameters as any).properties,
      collectGlobalNote: { type: 'boolean', description: 'Ask for an optional overall note after the questionnaire. Default false.' } } },
    execute: async (id, input, signal, update, ctx) => {
      const params = askParams(input as AskInput);
      const result = await native.execute(id, params, signal, update, ctx);
      const reply = askReply(result, params);
      if (!reply.details.cancelled && params.collectGlobalNote) {
        const note = await ctx.ui.input('Optional overall note', 'Enter blank to skip', { signal });
        if (note === undefined || signal?.aborted) return cancelledQuestion('global note cancelled');
        if (note.trim()) reply.details.globalNote = note;
      }
      return reply;
    },
    renderResult: native.renderResult ? (result, options, theme, context) => native.renderResult?.(
      { ...result, details: (result.details as QuestionReply['details'])?.native ?? result.details }, options, theme, context) as ReturnType<NonNullable<ToolDefinition['renderResult']>> : undefined,
  };
}

export function withAbortUI(ui: ExtensionUIContext, signal: AbortSignal): ExtensionUIContext {
  return {
    ...ui,
    select: (title, items, options) => ui.select(title, items, { ...options, signal }),
    input: (title, initial, options) => ui.input(title, initial, { ...options, signal }),
    custom: async <T>(factory: QuestionFactory<T>, options?: Parameters<ExtensionUIContext['custom']>[1]): Promise<T> => {
      if (signal.aborted) return undefined as T;
      let cancel: (() => void) | undefined;
      try {
        return await ui.custom<T>((tui, theme, keys, done) => {
          cancel = () => done(undefined as T);
          signal.addEventListener('abort', cancel, { once: true });
          if (signal.aborted) { cancel(); return { render: () => [], invalidate: () => {} }; }
          return factory(tui, theme, keys, done);
        }, options);
      } finally { if (cancel) signal.removeEventListener('abort', cancel); }
    },
  };
}
