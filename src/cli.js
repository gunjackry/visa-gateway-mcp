import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { Gateway, GatewayError, loadJSON, validateMapping, validateSession, validateFeedback, previewFeedback } from './engine.js';

const base = new URL('../', import.meta.url);
const mapping = loadJSON(new URL('mappings/visitor.mapping.json', base));
const session = loadJSON(new URL('examples/visitor.session.json', base));
const feedback = loadJSON(new URL('framework/v0.1/feedback.example.json', base));
const provenance = [{ evidence_id: 'statement', method: 'user_statement', locator: 'fictional_accommodation' }];
const show = value => stdout.write(JSON.stringify(value, null, 2) + '\n');

async function main() {
  const command = process.argv[2] ?? 'demo';
  if (command === 'validate') {
    validateMapping(mapping); validateSession(mapping, session); validateFeedback(mapping, feedback);
    for (const name of ['visitor.mapping.json', 'visitor.session.json', 'feedback.example.json']) {
      const doc = loadJSON(new URL(`framework/v0.1/${name}`, base));
      if (doc.kind === 'mapping') validateMapping(doc);
      else if (doc.kind === 'session') validateSession(mapping, doc);
      else validateFeedback(mapping, doc);
    }
    show({ status: 'pass', scope: 'Approved schema and all supplied fictional fixtures; semantic checks included.' });
    return;
  }
  if (command === 'demo') {
    const engine = new Gateway(mapping, session);
    show({ step: 'Missing accommodation', state: engine.snapshot().state, unresolved: engine.snapshot().unresolved });
    engine.recordCandidate('accommodation', 'Fictional Example Hotel, Mock Town', provenance);
    show({ step: 'Fictional answer supplied; confirmation still required', state: engine.snapshot().state });
    engine.confirmAnswer('accommodation');
    show({ step: 'Ready for human review', packet: engine.reviewPacket() });
    show({ step: 'Feedback disabled by default; explicit synthetic preview only', preview: previewFeedback(mapping, feedback, { consent: true }) });
    show({ stop: 'No human approval simulated. No declaration, submission, payment or network operation.' });
    return;
  }
  if (command === 'review') {
    if (!stdin.isTTY || !stdout.isTTY) throw new GatewayError('INTERACTIVE_TERMINAL_REQUIRED');
    const rl = createInterface({ input: stdin, output: stdout });
    try {
      stdout.write('FICTIONAL MOCK ONLY. Use invented details. Nothing is saved or transmitted.\n');
      const engine = new Gateway(mapping, session, { requestHumanApproval: async packet => {
        show(packet);
        const phrase = `APPROVE MOCK REVISION ${packet.revision}`;
        return (await rl.question(`Review all values, evidence and warnings above. Type ${phrase} or press Enter to decline: `)) === phrase;
      } });
      show({ state: engine.snapshot().state, unresolved: engine.snapshot().unresolved });
      const answer = await rl.question('Enter fictional accommodation arrangements (blank cancels): ');
      if (!answer.trim()) return;
      engine.recordCandidate('accommodation', answer, provenance);
      if ((await rl.question(`Confirm this fictional answer: ${JSON.stringify(answer)}? Type CONFIRM: `)) !== 'CONFIRM') return;
      engine.confirmAnswer('accommodation');
      const reviewed = await engine.requestReview();
      show({ state: reviewed.state, review: reviewed.review, notice: 'Preparation only. Session discarded on exit.' });
    } finally { rl.close(); }
    return;
  }
  throw new GatewayError('COMMAND_UNKNOWN');
}
main().catch(error => {
  // Deliberately omit raw exceptions, file paths, input values and stacks.
  show({ error: error instanceof GatewayError ? error.code : 'INTERNAL_ERROR' });
  process.exitCode = 1;
});
