import test from 'node:test';
import assert from 'node:assert/strict';
import { Gateway, GatewayError, digest, loadJSON, startSession, validateMapping, validateSession, validateFeedback, previewFeedback, selectMockRoute } from '../src/engine.js';

const fixture = name => loadJSON(new URL(`../framework/v0.1/${name}`, import.meta.url));
const mapping = () => fixture('visitor.mapping.json');
const session = () => fixture('visitor.session.json');
const feedback = () => fixture('feedback.example.json');
const p = (method = 'user_statement') => [{ evidence_id: 'statement', method, locator: 'fictional_test' }];
const fails = (run, code) => assert.throws(run, error => error instanceof GatewayError && (!code || error.code === code));
function ready(options) {
  const engine = new Gateway(mapping(), session(), options);
  engine.recordCandidate('accommodation', 'Fictional Mock Hotel', p());
  engine.confirmAnswer('accommodation');
  return engine;
}

test('approved baseline fixtures pass schema and semantic checks', () => {
  validateMapping(mapping()); validateSession(mapping(), session()); validateFeedback(mapping(), feedback());
});
test('missing accommodation prompts without guessing or changing the fixture', () => {
  const s = session(), before = structuredClone(s), engine = new Gateway(mapping(), s);
  assert.equal(engine.snapshot().state, 'blocked');
  assert.deepEqual(engine.snapshot().unresolved, [{ question_id: 'accommodation', reason: 'missing', prompt: 'What are your intended accommodation arrangements?' }]);
  assert.deepEqual(s, before);
});
test('candidate requires confirmation; review requires trusted human interface', async () => {
  const engine = new Gateway(mapping(), session());
  engine.recordCandidate('accommodation', 'Fictional Mock Hotel', p());
  assert.equal(engine.snapshot().unresolved[0].reason, 'unconfirmed');
  await assert.rejects(engine.requestReview(), { code: 'REVIEW_BLOCKED' });
  engine.confirmAnswer('accommodation');
  assert.equal(engine.snapshot().state, 'ready_for_review');
  await assert.rejects(engine.requestReview(), { code: 'HUMAN_INTERFACE_REQUIRED' });
});
test('human approval binds to exact revision; edits invalidate it', async () => {
  let packet;
  const engine = ready({ requestHumanApproval: async value => { packet = value; return true; } });
  const reviewed = await engine.requestReview();
  assert.equal(reviewed.state, 'reviewed');
  assert.equal(reviewed.review.approved_revision, packet.revision);
  assert.equal(packet.mapping_digest, engine.mappingDigest);
  engine.recordCandidate('accommodation', 'Fictional Mock Hotel', p());
  assert.equal(engine.snapshot().review.status, 'pending');
  assert.equal(engine.snapshot().state, 'blocked');
});
test('decline does not approve; truthy text does not impersonate approval', async () => {
  for (const response of [false, 'true', { approved: true }]) {
    const engine = ready({ requestHumanApproval: async () => response });
    assert.equal((await engine.requestReview()).state, 'ready_for_review');
  }
});
test('edits during an outstanding review fail stale approval', async () => {
  let release;
  const engine = ready({ requestHumanApproval: () => new Promise(resolve => { release = resolve; }) });
  const review = engine.requestReview();
  engine.recordCandidate('accommodation', 'Fictional Mock Hotel', p()); release(true);
  await assert.rejects(review, { code: 'REVIEW_STALE' });
  assert.equal(engine.snapshot().review.status, 'pending');
});
test('imported reviewed state and fake findings cannot bypass evaluation', () => {
  const s = session(); s.state = 'reviewed'; s.review = { status: 'approved', approved_revision: 1 }; s.unresolved = []; s.findings = [];
  const result = new Gateway(mapping(), s).snapshot();
  assert.equal(result.state, 'blocked'); assert.equal(result.review.status, 'pending');
  assert.equal(result.findings[0].result, 'pass');
});
test('conflicting values are preserved and block; correction is explicit and audited', () => {
  const engine = ready();
  engine.recordCandidate('arrival', '2027-03-11', p());
  let a = engine.snapshot().answers.find(a => a.question_id === 'arrival');
  assert.equal(a.status, 'conflict'); assert.equal(a.value, null); assert.equal(a.observations.length, 2);
  assert.equal(engine.snapshot().findings[0].result, 'not_evaluated');
  fails(() => engine.correctAnswer('arrival', '2027-03-01', p()), 'CORRECTION_PROVENANCE_REQUIRED');
  engine.correctAnswer('arrival', '2027-03-01', p('human_correction')); engine.confirmAnswer('arrival');
  assert.equal(engine.snapshot().state, 'ready_for_review');
  assert.ok(engine.history().some(s => s.answers.some(a => a.status === 'conflict')));
});
test('reversed dates fail; null input is not_evaluated; correction passes', () => {
  const s = session(); s.answers.find(a => a.question_id === 'departure').value = '2027-02-28';
  const engine = new Gateway(mapping(), s);
  assert.equal(engine.snapshot().findings[0].result, 'fail');
  engine.setAnswerState('departure', 'missing'); assert.equal(engine.snapshot().findings[0].result, 'not_evaluated');
  engine.recordCandidate('departure', '2027-03-10', p()); engine.confirmAnswer('departure');
  assert.equal(engine.snapshot().findings[0].result, 'pass');
});
for (const [label, change, code] of [
  ['unknown property', s => { s.secret = 'not permitted'; }, 'SCHEMA_INVALID'],
  ['unknown question', s => { s.answers[0].question_id = 'not_known'; }, 'UNKNOWN_QUESTION'],
  ['duplicate answer', s => { s.answers.push(structuredClone(s.answers[0])); }, 'DUPLICATE_ID'],
  ['duplicate evidence', s => { s.evidence.push(structuredClone(s.evidence[0])); }, 'DUPLICATE_ID'],
  ['missing provenance', s => { s.answers[0].provenance = []; }, 'SCHEMA_INVALID'],
  ['unknown evidence', s => { s.answers[0].provenance[0].evidence_id = 'absent'; }, 'EVIDENCE_MISMATCH'],
  ['wrong evidence type', s => { s.answers[0].provenance[0].evidence_id = 'statement'; }, 'EVIDENCE_MISMATCH'],
  ['wrong value type', s => { s.answers[0].value = 13; }, 'ANSWER_TYPE_INVALID'],
  ['invalid date', s => { s.answers[4].value = '2027-02-30'; }, 'ANSWER_TYPE_INVALID'],
  ['invalid country', s => { s.answers[1].value = 'ZZ'; }, 'ANSWER_TYPE_INVALID'],
  ['sentinel', s => { s.answers[0].value = 'N/A'; }, 'ANSWER_TYPE_INVALID'],
  ['stale version', s => { s.mapping_version = '0.0.1'; }, 'MAPPING_MISMATCH'],
  ['invalid not applicable', s => { Object.assign(s.answers[0], { status: 'not_applicable', value: null }); }, 'INVALID_NOT_APPLICABLE']
]) test(`rejects ${label}`, () => { const s = session(); change(s); fails(() => new Gateway(mapping(), s), code); });

for (const [label, change, code] of [
  ['duplicate question', m => m.questions.push(structuredClone(m.questions[0])), 'DUPLICATE_ID'],
  ['duplicate check', m => m.checks.push(structuredClone(m.checks[0])), 'DUPLICATE_ID'],
  ['unknown source', m => { m.questions[0].source_id = 'unknown'; }, 'UNKNOWN_SOURCE'],
  ['unknown evidence type', m => { m.questions[0].evidence_types = ['unknown']; }, 'UNKNOWN_EVIDENCE_TYPE'],
  ['forward predicate', m => { m.questions[0].applicable_if = { question_id: 'purpose', equals: 'tourism' }; }, 'INVALID_APPLICABILITY'],
  ['wrong predicate type', m => { m.questions[2].applicable_if = { question_id: 'nationality', equals: true }; }, 'INVALID_APPLICABILITY'],
  ['unknown check question', m => { m.checks[0].question_ids[0] = 'unknown'; }, 'UNKNOWN_QUESTION'],
  ['operator arity', m => { m.checks[0].question_ids = ['arrival']; }, 'INVALID_CHECK_ARITY'],
  ['operator types', m => { m.checks[0].question_ids = ['name', 'departure']; }, 'INVALID_CHECK_TYPE'],
  ['arbitrary operator', m => { m.checks[0].operator = 'eval'; }, 'SCHEMA_INVALID'],
  ['unapproved official source', m => { m.sources[0].status = 'verified_official'; }, 'SCHEMA_INVALID']
]) test(`rejects mapping ${label}`, () => { const m = mapping(); change(m); fails(() => validateMapping(m), code); });

test('conditional questions: false predicate skips, unknown blocks, true requires value', () => {
  const m = mapping(), s = session();
  m.questions.find(q => q.id === 'accommodation').applicable_if = { question_id: 'purpose', equals: 'business' };
  let engine = new Gateway(m, s);
  assert.equal(engine.snapshot().state, 'ready_for_review');
  engine.setAnswerState('accommodation', 'not_applicable');
  const unknown = session(); unknown.answers.find(a => a.question_id === 'purpose').status = 'candidate';
  engine = new Gateway(m, unknown); assert.ok(engine.snapshot().unresolved.some(u => u.reason === 'applicability_unknown'));
  s.answers.find(a => a.question_id === 'purpose').value = 'business';
  assert.equal(new Gateway(m, s).snapshot().unresolved[0].reason, 'missing');
});
test('unsupported source and route fail closed', () => {
  const m = mapping(); m.sources[0].status = 'unsupported';
  assert.equal(new Gateway(m, session()).snapshot().state, 'blocked');
  const engine = ready(); engine.setRouteStatus('unsupported'); assert.equal(engine.snapshot().state, 'blocked');
  engine.setRouteStatus('unknown'); assert.equal(engine.snapshot().state, 'blocked');
});
test('route selection is explicit mock matching, with no inferred eligibility', () => {
  const input = { nationality: 'ZA', application_location: 'ZA', destination: 'GB', activity: 'tourism' };
  assert.equal(selectMockRoute(mapping(), input).status, 'supported_mock');
  assert.equal(selectMockRoute(mapping(), { ...input, destination: 'AU' }).status, 'unsupported');
  assert.equal(selectMockRoute(mapping(), { ...input, activity: 'work' }).status, 'unsupported');
  fails(() => selectMockRoute(mapping(), { ...input, nationality: 'ZZ' }), 'ROUTE_INPUT_INVALID');
  fails(() => selectMockRoute(mapping(), { ...input, passports: ['ZA', 'GB'] }), 'ROUTE_INPUT_INVALID');
});
test('evidence changes invalidate approval and require answer reconfirmation', async () => {
  const engine = ready({ requestHumanApproval: async () => true }); await engine.requestReview();
  engine.recordEvidence({ id: 'statement', type_id: 'statement', local_ref: 'local:replacement' });
  assert.equal(engine.snapshot().state, 'blocked');
  assert.equal(engine.snapshot().answers.find(a => a.question_id === 'purpose').status, 'candidate');
});
test('mapping edits require explicit migration and reconfirmation, even at same version', async () => {
  const engine = ready({ requestHumanApproval: async () => true }); await engine.requestReview();
  const m = mapping(); m.questions[0].prompt = 'Revised mock prompt';
  const oldDigest = engine.mappingDigest; engine.migrateMapping(m);
  assert.notEqual(engine.mappingDigest, oldDigest); assert.equal(engine.snapshot().state, 'blocked');
  assert.equal(engine.snapshot().review.status, 'pending');
});
test('failed mutations are atomic and returned snapshots do not mutate engine', () => {
  const engine = ready(), before = engine.snapshot();
  fails(() => engine.recordCandidate('arrival', 7, p()));
  assert.deepEqual(engine.snapshot(), before);
  engine.snapshot().answers[0].value = 'tampered';
  assert.deepEqual(engine.snapshot(), before);
  const m = mapping(), s = session(), independent = new Gateway(m, s);
  m.questions[0].prompt = 'tampered'; s.answers[0].value = 'tampered';
  assert.notEqual(independent.snapshot().answers[0].value, 'tampered');
});

test('feedback is consent-gated, synthetic and never transported', () => {
  fails(() => previewFeedback(mapping(), feedback()), 'FEEDBACK_CONSENT_REQUIRED');
  const result = previewFeedback(mapping(), feedback(), { consent: true });
  assert.equal(result.transported, false); assert.deepEqual(result.payload, feedback());
});
for (const [label, change] of [
  ['free text', f => { f.groups[0].text = 'sensitive'; }],
  ['applicant value', f => { f.groups[0].answer = 'sensitive'; }],
  ['session ID', f => { f.session_id = 'secret'; }],
  ['low count', f => { f.groups[0].count = 4; }],
  ['unknown mapping', f => { f.mapping_id = 'unknown'; }],
  ['unknown target', f => { f.groups[0].target_id = 'unknown'; }],
  ['duplicate group', f => { f.groups.push(structuredClone(f.groups[0])); }]
]) test(`feedback rejects ${label}`, () => { const f = feedback(); change(f); fails(() => validateFeedback(mapping(), f)); });

test('generic operators work in a second non-visa mock mapping', () => {
  const m = loadJSON(new URL('../mappings/library.mapping.json', import.meta.url));
  const s = loadJSON(new URL('../examples/library.session.json', import.meta.url));
  const engine = new Gateway(m, s);
  assert.equal(engine.snapshot().state, 'ready_for_review');
  assert.deepEqual(engine.snapshot().findings.map(f => f.result), ['pass', 'pass', 'pass']);
  engine.recordCandidate('books_requested', 0, [{ evidence_id: 'statement', method: 'user_statement', locator: 'quantity' }]);
  engine.correctAnswer('books_requested', 0, p('human_correction')); engine.confirmAnswer('books_requested');
  assert.equal(engine.snapshot().findings.find(f => f.check_id === 'positive_quantity').result, 'fail');
});
test('canonical mapping digest ignores JSON object key order', () => {
  assert.equal(digest({ a: 1, b: 2 }), digest({ b: 2, a: 1 }));
});
test('blank sessions invent no answers, evidence or route support', () => {
  const blank = startSession(mapping());
  assert.equal(blank.route_status, 'unknown'); assert.equal(blank.state, 'blocked');
  assert.ok(blank.answers.every(a => a.value === null && a.provenance.length === 0));
  assert.deepEqual(blank.evidence, []);
});
test('changing a predicate parent clears stale not-applicable state', () => {
  const m = mapping(); m.questions[6].applicable_if = { question_id: 'purpose', equals: 'business' };
  const engine = new Gateway(m, session()); engine.setAnswerState('accommodation', 'not_applicable');
  engine.correctAnswer('purpose', 'business', p('human_correction')); engine.confirmAnswer('purpose');
  assert.equal(engine.snapshot().answers.find(a => a.question_id === 'accommodation').status, 'missing');
  assert.equal(engine.snapshot().state, 'blocked');
});
test('an explicit false claim of not-applicable is rejected atomically', () => {
  const engine = ready(), before = engine.snapshot();
  fails(() => engine.setAnswerState('name', 'not_applicable'), 'INVALID_NOT_APPLICABLE');
  assert.deepEqual(engine.snapshot(), before);
});
