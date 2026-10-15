import { test, expect } from 'bun:test';
const adapter = await import('./ask-adapter.ts').catch(() => ({} as any));

test('legacy questions preserve options, previews and comments through pi-ask-user', () => {
  const input = { questions: [{ question: 'Which approach?', header: 'Approach', options: [{ label: 'A', description: 'Simple', preview: '```ts\nconst a = 1;\n```' }, { label: 'B', description: 'Other' }] }] };
  const converted = adapter.askParams?.(input);
  expect(converted?.question).toBe('Which approach?');
  expect(converted?.options[0].title).toBe('A');
  expect(converted?.context).toContain('const a = 1;');
  expect(converted?.allowComment).toBe(true);
  const result = adapter.askReply?.({ content: [{ type: 'text', text: 'Selected A' }], details: { question: 'Which approach?', options: [], response: { kind: 'selection', selections: ['A'], comment: 'Keep this small' }, cancelled: false } }, converted);
  expect(result?.details.answers[0].answer).toBe('A');
  expect(result?.details.answers[0].notes).toBe('Keep this small');
});

test('batch, multi-select, freeform and cancellation remain structured human answers', () => {
  const params = { questions: [{ question: 'One?' }, { question: 'Two?', allowMultiple: true }] };
  const reply = adapter.askReply?.({ content: [{ type: 'text', text: 'Answers' }], details: { kind: 'batch', questions: params.questions, answers: [{ status: 'answered', response: { kind: 'freeform', text: 'My own option' } }, { status: 'answered', response: { kind: 'selection', selections: ['A', 'B'], comment: 'Both' } }], cancelled: false } }, params);
  expect(reply?.details.answers[0].kind).toBe('custom');
  expect(reply?.details.answers[0].answer).toBe('My own option');
  expect(reply?.details.answers[1].selected).toEqual(['A', 'B']);
  expect(reply?.details.answers[1].notes).toBe('Both');
  const cancelled = adapter.askReply?.({ content: [{ type: 'text', text: 'Cancelled' }], details: { response: null, cancelled: true } }, { question: 'One?' });
  expect(cancelled?.details.cancelled).toBe(true);
  expect(cancelled?.details.answers).toEqual([]);
});
