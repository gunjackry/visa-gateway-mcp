# R01 local API and architecture

## Installation

Use Node.js 22 or newer, then `npm ci --ignore-scripts` from the project directory. `npm test` runs Node's built-in test runner. Ajv's Draft 2020-12 class validates the original schema; `ajv-formats` checks dates and URIs. Coercion and additional-property removal are disabled. The schema is loaded locally; source URLs and local evidence refs are never fetched or executed.

## Core contracts

`loadJSON(path)` reads UTF-8 JSON. `validateDocument(document, kind)` enforces the closed schema and expected document kind. Failures throw `GatewayError` with stable codes, never input values. `validateMapping` adds semantic checks. `validateSession` checks version pinning, typed answers, provenance and applicability; supplied cached findings and review status are never authoritative.

```js
import { Gateway, loadJSON, startSession } from './src/engine.js';
const mapping = loadJSON('./mappings/visitor.mapping.json');
const engine = new Gateway(mapping, startSession(mapping));
// Starts blocked with no evidence or answers and route_status unknown.
```

`selectMockRoute(mapping, {nationality, application_location, destination, activity})` validates country codes and returns a mock mapping match or unsupported. It is not a visa/ETA decision service. The host must obtain and validate route context; `setRouteStatus` changes only the preparation workflow's mock status.

`recordEvidence({id, type_id, local_ref})` adds an opaque local reference. Replacing evidence invalidates review and changes dependent confirmed answers to candidates. `recordCandidate(questionId, value, provenance[])` checks typed values and records disagreements as conflicts. `confirmAnswer(questionId)` confirms a candidate without inventing values. `correctAnswer(questionId, value, provenance[])` requires human-correction provenance, preserves history and returns a candidate requiring confirmation. Provenance is declarative traceability, not proof of human identity.

`setAnswerState(questionId, 'missing' | 'not_applicable')` supports explicit absence; not-applicable requires a false predicate. When a parent changes, stale not-applicable assertions become missing. `snapshot()` and `history()` return copies. Invalid mutations are atomic. History contains synthetic values only and is private process memory, never feedback.

`reviewPacket()` returns the local private review view, including source classifications, mapping SHA-256, revision, values and findings. `requestReview()` calls the trusted host callback supplied at construction, only when blockers clear. The callback must return literal `true`. The engine rejects approval if content changed while the callback was pending. Imported approvals are stripped. No approval callback exists by default.

The CLI's callback displays the packet and accepts an exact revision-specific phrase in a TTY. This is a trusted local interface for fictional testing, not a remote authentication service. Future MCP tools must never accept a model-supplied callback or boolean as evidence of human approval.

`migrateMapping(mapping)` is explicit, preserves prior session history, clears approval and requires reconfirmation. A changed mapping ID requires a new session. Canonical `digest(mapping)` sorts object keys and preserves array order; it is a prototype pinning function, not a signed release protocol or RFC 8785 implementation.

`validateFeedback(mapping, payload)` rejects unknown keys, versions, targets, unsafe counts, duplicate groups and counts below five. `previewFeedback(mapping, payload, {consent: true})` returns the exact synthetic payload and `transported: false`. It has no network side effects. Aggregation and retention are R03 work.

## State and errors

The engine computes `blocked` while required answers, applicability, conflicts, unsupported source/route status or blocking checks are unresolved. It computes `ready_for_review` once applicable required answers are confirmed and blocking checks pass. Only the trusted review path produces a `reviewed` snapshot. This means preparation was reviewed; it never means submitted. The original `collecting` input state is normalised by evaluation.

Representative codes: `SCHEMA_INVALID`, `MAPPING_MISMATCH`, `DUPLICATE_ID`, `UNKNOWN_QUESTION`, `EVIDENCE_MISMATCH`, `ANSWER_TYPE_INVALID`, `INVALID_APPLICABILITY`, `INVALID_NOT_APPLICABLE`, `REVIEW_BLOCKED`, `HUMAN_INTERFACE_REQUIRED`, `REVIEW_STALE`, `FEEDBACK_CONSENT_REQUIRED`. CLI output contains only stable error codes. Libraries should avoid logging private snapshots in a future real-data implementation.

## Dependencies and provenance

Ajv Draft 2020-12 usage follows [Ajv's JSON Schema documentation](https://ajv.js.org/json-schema.html#draft-2020-12-breaking). R01 loads only the project's fixed schema, with `strict: false` to accept its union-type and conditional definitions, and no `$data` or remote schema loading.

Baseline source: [approved shared chat](https://chatgpt.com/share/e/6b1a96d9-a88c-8011-b956-be7faad20215?ogimg=plain), retrieved 10 December 2026. The seven files in `framework/v0.1` retain their original content. Development approval in that chat does not establish official verification, an open-source licence or permission for a public service launch.
