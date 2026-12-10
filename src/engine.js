import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const schema = JSON.parse(readFileSync(new URL('../framework/v0.1/framework.schema.json', import.meta.url), 'utf8'));
const ajv = new Ajv2020({ allErrors: true, strict: false, coerceTypes: false, removeAdditional: false });
addFormats(ajv);
const validate = ajv.compile(schema);
const copy = value => structuredClone(value);
const canonical = value => Array.isArray(value) ? value.map(canonical) :
  value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])])) : value;
export const digest = value => createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');

export class GatewayError extends Error {
  constructor(code) { super(code); this.name = 'GatewayError'; this.code = code; }
}
const requireThat = (condition, code) => { if (!condition) throw new GatewayError(code); };

export function validateDocument(document, kind) {
  requireThat(validate(document) && (!kind || document.kind === kind), 'SCHEMA_INVALID');
  return copy(document);
}
export function loadJSON(path) {
  try { return JSON.parse(readFileSync(path, 'utf8')); }
  catch { throw new GatewayError('JSON_LOAD_FAILED'); }
}
function index(items, key = 'id') {
  const result = new Map(items.map(item => [item[key], item]));
  requireThat(result.size === items.length, 'DUPLICATE_ID');
  return result;
}
const countries = new Set(('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW').split(' '));
function typed(value, type) {
  if (type === 'boolean') return typeof value === 'boolean';
  if (type === 'integer') return Number.isSafeInteger(value);
  if (typeof value !== 'string' || !value.trim() || /^(n\/?a|unknown|null|not applicable)$/i.test(value.trim())) return false;
  if (type === 'country') return countries.has(value);
  if (type === 'date') return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  return type === 'string';
}

export function validateMapping(input) {
  const mapping = validateDocument(input, 'mapping');
  const questions = index(mapping.questions), sources = index(mapping.sources), types = index(mapping.evidence_types);
  index(mapping.checks);
  requireThat(questions.size > 0, 'EMPTY_MAPPING');
  const previous = new Set();
  for (const question of mapping.questions) {
    requireThat(sources.has(question.source_id), 'UNKNOWN_SOURCE');
    requireThat(question.evidence_types.length > 0 && new Set(question.evidence_types).size === question.evidence_types.length && question.evidence_types.every(id => types.has(id)), 'UNKNOWN_EVIDENCE_TYPE');
    if (question.applicable_if) {
      const predicate = question.applicable_if;
      requireThat(previous.has(predicate.question_id), 'INVALID_APPLICABILITY');
      requireThat(typed(predicate.equals, questions.get(predicate.question_id).type), 'INVALID_APPLICABILITY');
    }
    previous.add(question.id);
  }
  for (const source of mapping.sources) {
    if (source.status === 'verified_official') {
      // The schema checks the declaration, not whether a host is a government authority.
      requireThat(new Date(source.verified_on).getTime() <= Date.now(), 'FUTURE_VERIFICATION');
    }
  }
  for (const check of mapping.checks) {
    requireThat(sources.has(check.source_id), 'UNKNOWN_SOURCE');
    requireThat(check.question_ids.every(id => questions.has(id)), 'UNKNOWN_QUESTION');
    const operands = check.question_ids.map(id => questions.get(id));
    const arity = ['date_order', 'equals'].includes(check.operator) ? 2 : 1;
    requireThat(operands.length === arity && new Set(check.question_ids).size === arity, 'INVALID_CHECK_ARITY');
    requireThat(check.operator !== 'date_order' || operands.every(q => q.type === 'date'), 'INVALID_CHECK_TYPE');
    requireThat(check.operator !== 'positive' || operands[0].type === 'integer', 'INVALID_CHECK_TYPE');
    requireThat(check.operator !== 'equals' || operands[0].type === operands[1].type, 'INVALID_CHECK_TYPE');
  }
  return mapping;
}

function assertPinned(mapping, document) {
  requireThat(['schema_version', 'mapping_id', 'mapping_version'].every(key => document[key] === mapping[key]), 'MAPPING_MISMATCH');
}
function applicable(question, answers, questions) {
  if (!question.applicable_if) return true;
  const parent = questions.get(question.applicable_if.question_id);
  if (applicable(parent, answers, questions) !== true) return null;
  const answer = answers.get(parent.id);
  if (!answer || answer.status !== 'confirmed') return null;
  return answer.value === question.applicable_if.equals;
}

export function validateSession(mappingInput, input) {
  const mapping = validateMapping(mappingInput), session = validateDocument(input, 'session');
  assertPinned(mapping, session);
  requireThat(Number.isSafeInteger(session.revision), 'REVISION_INVALID');
  const questions = index(mapping.questions), types = index(mapping.evidence_types), evidence = index(session.evidence);
  const answers = index(session.answers, 'question_id');
  for (const ref of session.evidence) requireThat(types.has(ref.type_id), 'UNKNOWN_EVIDENCE_TYPE');
  const provenanceValid = (q, provenance) => {
    const ref = evidence.get(provenance.evidence_id);
    requireThat(ref && q.evidence_types.includes(ref.type_id), 'EVIDENCE_MISMATCH');
  };
  for (const answer of session.answers) {
    const question = questions.get(answer.question_id);
    requireThat(question, 'UNKNOWN_QUESTION');
    if (['candidate', 'confirmed'].includes(answer.status)) requireThat(typed(answer.value, question.type), 'ANSWER_TYPE_INVALID');
    for (const record of answer.provenance) provenanceValid(question, record);
    for (const observation of answer.observations ?? []) {
      requireThat(typed(observation.value, question.type), 'ANSWER_TYPE_INVALID');
      provenanceValid(question, observation.provenance);
    }
    if (answer.status === 'not_applicable') requireThat(applicable(question, answers, questions) === false, 'INVALID_NOT_APPLICABLE');
  }
  const checkIds = new Set(mapping.checks.map(c => c.id));
  for (const entry of session.unresolved) requireThat(questions.has(entry.question_id), 'UNKNOWN_QUESTION');
  for (const entry of session.findings) requireThat(checkIds.has(entry.check_id), 'UNKNOWN_CHECK');
  return session;
}

export function startSession(mappingInput) {
  const mapping = validateMapping(mappingInput);
  return evaluate(mapping, {
    schema_version: mapping.schema_version, mapping_id: mapping.mapping_id, mapping_version: mapping.mapping_version,
    kind: 'session', fictional: true, revision: 1, route_status: 'unknown', state: 'collecting', evidence: [],
    answers: mapping.questions.map(q => ({ question_id: q.id, status: 'missing', value: null, provenance: [] })),
    unresolved: [], findings: [], review: { status: 'pending', approved_revision: null }
  });
}

// A parent edit clears previous not-applicable assertions before re-evaluation.
function clearStaleApplicability(mapping, session) {
  const answers = index(session.answers, 'question_id'), questions = index(mapping.questions);
  for (const answer of session.answers) {
    requireThat(questions.has(answer.question_id), 'UNKNOWN_QUESTION');
    if (answer.status === 'not_applicable' && applicable(questions.get(answer.question_id), answers, questions) !== false) {
      answer.status = 'missing'; answer.value = null; answer.provenance = [];
    }
  }
  return session;
}

// Selection covers a synthetic mock scenario only. It never infers visa/ETA eligibility.
export function selectMockRoute(mappingInput, input) {
  const mapping = validateMapping(mappingInput);
  requireThat(input && Object.keys(input).sort().join(',') === 'activity,application_location,destination,nationality', 'ROUTE_INPUT_INVALID');
  requireThat(['nationality', 'application_location', 'destination'].every(k => typed(input[k], 'country')) && typeof input.activity === 'string', 'ROUTE_INPUT_INVALID');
  return mapping.route.destination === input.destination && mapping.route.activities.includes(input.activity)
    ? { status: 'supported_mock', mapping_id: mapping.mapping_id, notice: 'Mock mapping match only; no visa eligibility determination.' }
    : { status: 'unsupported', notice: 'No supported mock mapping. Human review required.' };
}

function evaluate(mapping, session) {
  const result = copy(session), answers = index(result.answers, 'question_id'), questions = index(mapping.questions);
  const sources = index(mapping.sources);
  result.unresolved = [];
  let blocked = result.route_status !== 'supported_mock';
  for (const question of mapping.questions) {
    const answer = answers.get(question.id), applies = applicable(question, answers, questions);
    let reason;
    if (answer?.status === 'conflict') reason = 'conflict';
    else if (applies === null) reason = 'applicability_unknown';
    else if (applies && sources.get(question.source_id).status === 'unsupported') reason = 'invalid';
    else if (applies && question.required && (!answer || answer.status === 'missing')) reason = 'missing';
    else if (applies && question.required && answer.status !== 'confirmed') reason = 'unconfirmed';
    if (reason) {
      result.unresolved.push({ question_id: question.id, reason, prompt: question.missing_prompt });
      blocked = true;
    }
  }
  result.findings = mapping.checks.map(check => {
    const applies = check.question_ids.map(id => applicable(questions.get(id), answers, questions));
    const entries = check.question_ids.map(id => answers.get(id));
    let status = 'not_evaluated';
    if (applies.every(x => x === true) && sources.get(check.source_id).status !== 'unsupported' && entries.every(a => a?.status === 'confirmed')) {
      const values = entries.map(a => a.value);
      const passed = check.operator === 'nonempty' ? values[0] !== null && (typeof values[0] !== 'string' || !!values[0].trim()) :
        check.operator === 'positive' ? values[0] > 0 : check.operator === 'equals' ? values[0] === values[1] : values[0] <= values[1];
      status = passed ? 'pass' : 'fail';
    }
    // A false applicability predicate disables the check. Unknown inputs do not pass it.
    if (check.severity === 'blocking' && !applies.includes(false) && status !== 'pass') blocked = true;
    return { check_id: check.id, result: status };
  });
  result.state = blocked ? 'blocked' : 'ready_for_review';
  result.review = { status: 'pending', approved_revision: null };
  return result;
}

/** In-memory mock session. The approval callback belongs to the trusted host UI, never an agent tool argument. */
export class Gateway {
  #mapping; #session; #approvedDigest = null; #requestApproval; #history = [];
  constructor(mapping, session, { requestHumanApproval } = {}) {
    this.#mapping = validateMapping(mapping);
    this.#session = evaluate(this.#mapping, validateSession(this.#mapping, session));
    this.#requestApproval = requestHumanApproval;
    // Imported JSON cannot assert that a human approved it; approval is process-local.
  }
  get mappingDigest() { return digest(this.#mapping); }
  #contentDigest() { return digest({ mapping: this.#mapping, session: this.#session }); }
  snapshot() {
    const result = copy(this.#session);
    if (this.#approvedDigest === this.#contentDigest()) {
      result.state = 'reviewed';
      result.review = { status: 'approved', approved_revision: result.revision };
    }
    return result;
  }
  #replace(next) {
    next.revision = this.#session.revision + 1;
    requireThat(Number.isSafeInteger(next.revision), 'REVISION_INVALID');
    clearStaleApplicability(this.#mapping, next);
    const checked = evaluate(this.#mapping, validateSession(this.#mapping, next));
    this.#history.push(copy(this.#session));
    this.#session = checked;
    this.#approvedDigest = null;
    return this.snapshot();
  }
  history() { return copy(this.#history); }
  recordEvidence(ref) {
    const next = copy(this.#session), i = next.evidence.findIndex(e => e.id === ref.id);
    if (i < 0) next.evidence.push(copy(ref)); else next.evidence[i] = copy(ref);
    // Replaced evidence must be confirmed again before review.
    if (i >= 0) for (const answer of next.answers) {
      if (answer.status === 'confirmed' && answer.provenance.some(p => p.evidence_id === ref.id)) answer.status = 'candidate';
    }
    return this.#replace(next);
  }
  recordCandidate(questionId, value, provenance) {
    const next = copy(this.#session), old = next.answers.find(a => a.question_id === questionId);
    const proposed = { question_id: questionId, status: 'candidate', value, provenance: copy(provenance) };
    // Validate the incoming observation before putting it into a conflict record.
    const check = copy(next);
    check.answers = check.answers.filter(a => a.question_id !== questionId).concat(proposed);
    clearStaleApplicability(this.#mapping, check);
    validateSession(this.#mapping, check);
    if (old?.status === 'conflict' || (old && ['confirmed', 'candidate'].includes(old.status) && old.value !== value)) {
      proposed.status = 'conflict'; proposed.value = null; proposed.provenance = [];
      proposed.observations = [
        ...(old.observations ?? old.provenance.map(p => ({ value: old.value, provenance: p }))),
        ...provenance.map(p => ({ value, provenance: copy(p) }))
      ];
    }
    next.answers = next.answers.filter(a => a.question_id !== questionId).concat(proposed);
    return this.#replace(next);
  }
  confirmAnswer(questionId) {
    const next = copy(this.#session), answer = next.answers.find(a => a.question_id === questionId);
    requireThat(answer?.status === 'candidate', 'ANSWER_NOT_CANDIDATE');
    answer.status = 'confirmed';
    return this.#replace(next);
  }
  correctAnswer(questionId, value, provenance) {
    requireThat(provenance.length > 0 && provenance.every(p => p.method === 'human_correction'), 'CORRECTION_PROVENANCE_REQUIRED');
    const next = copy(this.#session);
    next.answers = next.answers.filter(a => a.question_id !== questionId).concat({ question_id: questionId, status: 'candidate', value, provenance: copy(provenance) });
    return this.#replace(next);
  }
  setAnswerState(questionId, status) {
    requireThat(['missing', 'not_applicable'].includes(status), 'ANSWER_STATE_INVALID');
    const next = copy(this.#session);
    next.answers = next.answers.filter(a => a.question_id !== questionId).concat({ question_id: questionId, status, value: null, provenance: [] });
    validateSession(this.#mapping, next);
    return this.#replace(next);
  }
  setRouteStatus(status) {
    const next = copy(this.#session); next.route_status = status;
    return this.#replace(next);
  }
  reviewPacket() {
    const snapshot = this.snapshot();
    return {
      label: 'FICTIONAL MOCK ONLY — proposed questions, not official completeness or eligibility',
      mapping_id: this.#mapping.mapping_id, mapping_version: this.#mapping.mapping_version,
      mapping_digest: this.mappingDigest, revision: snapshot.revision,
      route: copy(this.#mapping.route), route_status: snapshot.route_status,
      sources: copy(this.#mapping.sources), questions: copy(this.#mapping.questions), checks: copy(this.#mapping.checks),
      session: snapshot, can_review: this.#session.state === 'ready_for_review'
    };
  }
  async requestReview() {
    requireThat(this.#session.state === 'ready_for_review', 'REVIEW_BLOCKED');
    requireThat(typeof this.#requestApproval === 'function', 'HUMAN_INTERFACE_REQUIRED');
    const revisionDigest = this.#contentDigest(), packet = this.reviewPacket();
    const approved = await this.#requestApproval(copy(packet));
    requireThat(revisionDigest === this.#contentDigest(), 'REVIEW_STALE');
    if (approved === true) this.#approvedDigest = revisionDigest;
    return this.snapshot();
  }
  // Mapping migration is explicit and always strips approval. Sessions never auto-fetch updates.
  migrateMapping(nextMapping) {
    const mapping = validateMapping(nextMapping);
    requireThat(mapping.mapping_id === this.#mapping.mapping_id, 'MAPPING_MISMATCH');
    const next = copy(this.#session);
    next.mapping_version = mapping.mapping_version;
    next.revision++;
    next.review = { status: 'pending', approved_revision: null };
    next.unresolved = []; next.findings = [];
    for (const answer of next.answers) if (answer.status === 'confirmed') answer.status = 'candidate';
    clearStaleApplicability(mapping, next);
    const checked = evaluate(mapping, validateSession(mapping, next));
    this.#history.push(copy(this.#session));
    this.#mapping = mapping; this.#session = checked; this.#approvedDigest = null;
    return this.snapshot();
  }
}

export function validateFeedback(mappingInput, input) {
  const mapping = validateMapping(mappingInput), feedback = validateDocument(input, 'feedback');
  assertPinned(mapping, feedback);
  const targets = new Set([...mapping.questions.map(q => q.id), ...mapping.checks.map(c => c.id), mapping.route.id]);
  const seen = new Set();
  for (const group of feedback.groups) {
    requireThat(targets.has(group.target_id), 'UNKNOWN_FEEDBACK_TARGET');
    requireThat(Number.isSafeInteger(group.count), 'FEEDBACK_COUNT_INVALID');
    const key = JSON.stringify([group.category, group.target_id, group.stage]);
    requireThat(!seen.has(key), 'DUPLICATE_FEEDBACK_GROUP'); seen.add(key);
  }
  return feedback;
}
export function previewFeedback(mapping, feedback, { consent = false } = {}) {
  requireThat(consent === true, 'FEEDBACK_CONSENT_REQUIRED');
  return { payload: validateFeedback(mapping, feedback), transported: false,
    notice: 'Synthetic aggregate preview only. No transport or collection endpoint exists.' };
}
