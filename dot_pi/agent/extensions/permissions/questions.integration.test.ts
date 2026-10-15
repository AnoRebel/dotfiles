import { test, expect, afterAll } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ExtensionToolContext } from '@earendil-works/pi-coding-agent';
import { sdk } from '../../tests/preload.ts';
import { loadQuestionTool } from './questions.ts';
import { serve, forwardQuestion, isQuestionReply } from './bridge.ts';

// Removing native argument conversion or reply adaptation must break these
// checks; only the human UI boundary is replaced, not the installed renderer.
const tool = await loadQuestionTool({ events: sdk.createEventBus() }, path.resolve(import.meta.dir, '../..'));

const nativeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'question-sdk-context-'));
const settingsManager = sdk.SettingsManager.inMemory({ packages: [] });
const loader = new sdk.DefaultResourceLoader({ cwd: nativeDir, agentDir: nativeDir, settingsManager,
  noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true,
  extensionFactories: [() => {}] });
await loader.reload();
const { session } = await sdk.createAgentSession({ cwd: nativeDir, agentDir: nativeDir, settingsManager,
  resourceLoader: loader, tools: [], sessionManager: sdk.SessionManager.inMemory() });
await session.bindExtensions({ mode: 'print' });
afterAll(() => { session.dispose(); fs.rmSync(nativeDir, { recursive: true, force: true }); });

function context(input: ExtensionToolContext['ui']['input']): ExtensionToolContext {
  const native: ExtensionToolContext = session.extensionRunner.createToolContext('question-fixture', undefined);
  return { ...native, hasUI: true, mode: 'tui', ui: { ...native.ui, input } };
}

test('installed questionnaire accepts a legacy single-question batch and returns the human answer', async () => {
  const params = tool.prepareArguments!({ questions: [{ question: 'Which port?', header: 'Port' }] });
  const result = await tool.execute('integration-answer', params, undefined, undefined, context(async title => {
    expect(title).toBe('Which port?');
    return '8080';
  }));
  if (!isQuestionReply(result)) throw new Error('Invalid questionnaire result');
  expect(result.details.answers).toEqual([{ questionIndex: 0, question: 'Which port?', kind: 'custom', answer: '8080' }]);
  expect(result.details.cancelled).toBe(false);
});

test('installed questionnaire and authenticated relay preserve the optional overall note', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'question-integration-'));
  const route = { socket: path.join(dir, 'p.sock'), token: 'integration-secret' };
  const ui = context(async title => {
    if (title === 'Which port?') return '3000';
    expect(title).toBe('Optional overall note');
    return 'Keep this local';
  });
  const server = await serve(route, async () => false, async (request, signal) => {
    const result = await tool.execute('integration-relay', request.input, signal, undefined, ui);
    if (!isQuestionReply(result)) throw new Error('Invalid questionnaire result');
    return result;
  });
  try {
    const result = await forwardQuestion(route, { tool: 'ask_user_question', cwd: dir,
      input: { question: 'Which port?', collectGlobalNote: true } });
    expect(result?.details.answers[0].answer).toBe('3000');
    expect(result?.details.globalNote).toBe('Keep this local');
    expect(result?.details.cancelled).toBe(false);
  } finally {
    await server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('installed questionnaire cancellation never manufactures a human answer', async () => {
  const result = await tool.execute('integration-cancel', { question: 'Which port?' }, undefined, undefined,
    context(async () => undefined));
  if (!isQuestionReply(result)) throw new Error('Invalid questionnaire result');
  expect(result.details.cancelled).toBe(true);
  expect(result.details.answers).toEqual([]);
});
