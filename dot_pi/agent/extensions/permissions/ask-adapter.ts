import type { QuestionReply, QuestionAnswer } from './bridge.ts';

export interface AskOption { title?: string; label?: string; description?: string; preview?: string }
export interface AskInput {
  question?: string; questions?: AskInput[]; options?: (string | AskOption)[];
  allowComment?: boolean; contextExpanded?: boolean; allowMultiple?: boolean;
  multiSelect?: boolean; allowFreeform?: boolean; context?: string; header?: string;
  displayMode?: 'inline' | 'overlay'; singleSelectLayout?: 'auto' | 'list'; timeout?: number;
  collectGlobalNote?: boolean;
}
// Preserve the legacy one-question batch spelling while exposing the new
// native schema. Markdown previews remain available in expandable context.
export function askParams(input: AskInput): AskInput {
  const entry = (q: AskInput): AskInput => {
    const options = (q.options ?? []).map((o: any) => typeof o === 'string' ? o : { ...o, title: o.title ?? o.label });
    const previews = options.filter((o: any) => o.preview).map((o: any) => `${o.title}\n${o.preview}`).join('\n\n');
    return { ...q, options, allowMultiple: q.allowMultiple ?? q.multiSelect ?? false,
      allowFreeform: q.allowFreeform ?? true, context: previews && q.context?.includes(previews) ? q.context : [q.context, previews].filter(Boolean).join('\n\n') || undefined };
  };
  const result = { ...input, allowComment: input.allowComment ?? true, contextExpanded: input.contextExpanded ?? false };
  if (Array.isArray(input.questions)) {
    const questions = input.questions.map(entry);
    if (questions.length === 1) { delete result.questions; return { ...result, ...questions[0] }; }
    return { ...result, questions };
  }
  return { ...result, ...entry(input) };
}

export function askReply(result: any, params: AskInput): QuestionReply {
  const details = result?.details;
  if (!details || typeof details.cancelled !== 'boolean') throw new Error('Invalid native question result');
  const questions = Array.isArray(params.questions) ? params.questions : [params];
  const responses = details.kind === 'batch' ? details.answers : [{ status: 'answered', response: details.response }];
  if (!Array.isArray(responses)) throw new Error('Invalid question batch answers');
  const answers: QuestionAnswer[] = [];
  if (!details.cancelled) for (const [index, item] of responses.entries()) {
    if (item?.status === 'skipped') continue;
    const response = item?.response;
    const question = questions[index];
    if (!question || typeof question.question !== 'string' || !response) throw new Error('Missing human answer');
    if (response.kind === 'freeform' && typeof response.text === 'string') {
      answers.push({ questionIndex: index, question: question.question, kind: 'custom', answer: response.text });
    } else if (response.kind === 'selection' && Array.isArray(response.selections) && response.selections.every((x: any) => typeof x === 'string')) {
      const selected: string[] = response.selections;
      const multi = question.allowMultiple === true;
      const preview = question.options?.find((o): o is AskOption => typeof o === 'object' && o !== null && o.title === selected[0])?.preview;
      answers.push({ questionIndex: index, question: question.question, kind: multi ? 'multi' : 'option',
        answer: multi ? null : selected[0] ?? null, ...(multi ? { selected } : {}),
        ...(typeof response.comment === 'string' ? { notes: response.comment } : {}), ...(preview ? { preview } : {}) });
    } else throw new Error('Invalid human answer');
  }
  return { content: result.content, details: { answers, cancelled: details.cancelled,
    ...(typeof details.globalNote === 'string' ? { globalNote: details.globalNote } : {}), native: details } };
}
