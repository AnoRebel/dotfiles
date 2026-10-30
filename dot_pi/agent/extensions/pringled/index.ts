import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import helpers from './helpers.js';
import polish from './polish.js';
import feedback from './feedback.js';

export default async function pringledIntegration(pi: ExtensionAPI): Promise<void> {
  helpers(pi);
  await polish(pi);
  feedback(pi);
}
