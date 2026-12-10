# R01 implementation report

10 December 2026. Local development branch: `dev/r01-framework-engine`. Development baseline approved in Ryan's shared chat; publication, merging and live use remain separate decisions.

## Delivered

The local Node.js prototype loads the original JSON Schema Draft 2020-12 and validates mappings, fictional sessions and aggregate feedback. It adds reference integrity, duplicate detection, strict value types, calendar dates, country codes, finite check operators and ordered applicability predicates. No values are coerced or inferred. Required here means required by the mock workflow.

Answers move from missing to candidate to confirmed. Disagreeing candidates become a conflict with separate provenance observations; correction is explicit, leaves a local history snapshot and needs confirmation. The engine recomputes unresolved questions and check results after each edit. Unsupported sources and routes block preparation. Optional missing values block if an applicable blocking check needs them.

The human-review packet includes values, evidence references, source authority, proposed checks, route assumptions, revision and canonical mapping SHA-256. Imported approvals are discarded. Only an injected trusted host-interface callback can approve a review. The terminal host requires interactive input and an exact revision phrase; no command-line approval flag or agent-facing approval tool exists. Answer, evidence, route and mapping edits invalidate approval. Changes during an outstanding approval are rejected as stale.

Feedback is an explicit opt-in preview of synthetic aggregate fixtures. It rejects unknown fields, targets and mappings, duplicate groups, unsafe counts and groups below five. Nothing is transmitted. R03 will implement local grouping, consent lifecycle, retention and collection controls; R01 does not claim these are already deployed.

The visitor demonstration starts with missing accommodation and stops at a reviewable fictional draft. A small library-membership fixture exercises string, integer and boolean fields plus nonempty, positive and equality checks without changing the engine. This is a portability smoke test, not completion of the full R04 milestone.

## Validation

Run `npm test`, `npm run validate`, and `npm run demo`. Tests cover schema/semantic rejection, provenance, date failures, conflicts, applicability, human review, imported approval forgery, stale approval, snapshot isolation, mutation atomicity, feedback privacy, CLI boundaries and the second mapping. The original Python validator and its historical TEST-RESULTS.txt are preserved for provenance; the Node validation command is the current executable check and needs no Python installation.

Final automated run: 56 tests passed, zero failed. Baseline fixture validation and the fictional demonstration also passed. The final npm dependency audit reported zero known vulnerabilities. See `R01-TEST-RESULTS.txt`, `DEMO-OUTPUT.txt` and `DEPENDENCY-AUDIT.json` for captured evidence. `BASELINE-MANIFEST.json` records hashes checked directly against the downloaded ZIP.

The lockfile pins dependencies. Ajv was updated to 8.20.0 after npm audit identified GHSA-2g4f-4pwh-qvx6 in the initially selected version. The runtime does not enable `$data`.

## Boundaries and unresolved issues

- No MCP protocol server or SDK, live portal access, uploads, declarations, payment, submission, hosting or release. These are later milestones.
- All visitor questions are proposed. A source's `verified_official` declaration can be checked for structural metadata, but the engine cannot establish government authority or factual correctness. Source authenticity and freshness require human verification before live use.
- `selectMockRoute` matches destination and activity only and validates supplied nationality/location codes. It does not implement real visa, ETA, passport ambiguity or application-location rules. `supported_mock` never means eligible. The host must not treat an imported route status as official verification.
- The engine trusts the host process. JavaScript callback injection and an interactive terminal are a prototype boundary, not authentication against malicious code in the same process or an agent with unrestricted shell access. No agent adapter should receive authority to construct an approval callback. Production needs a separately authenticated human interface.
- Sessions and history live only in memory. There is no encrypted vault, persisted approval, identity verification, storage retention, multi-user authorisation, export/delete service or production security claim. Re-import requires new review. CLI details disappear on exit, although the terminal itself may retain scrollback.
- The JSON baseline has no mapping-digest field in session documents. Runtime review binds to the canonical mapping digest. Persisted canonical digest pinning and signed release manifests are deferred; immutable mapping files and Git commits provide local change history.
- The schema's generic route object assumes a destination country. The second mapping uses a fictional location; broader non-geographic forms may require a future schema revision.
- Feedback counts cannot prove distinct participants, consent or anonymity; R01 has no live collection. No mathematical anonymity guarantee is made.
- Licence, brand terms, production permissions and support ownership are unresolved. `private: true` prevents accidental npm publication and is not an access-control setting for GitHub.

## Review and rollback

Keep `main` at its existing commit until Ryan approves the development changes. The original seven files in `framework/v0.1` are byte-preserved. Working mappings and sessions live in `mappings` and `examples`; changes to them do not silently rewrite an active engine's private mapping copy.

For local rollback, check out the prior development commit in a separate checkout or revert a specific implementation commit after reviewing the diff. Do not rewrite main or force-push. To change a running mapping, call `migrateMapping` explicitly: it validates the new mapping atomically, increments the revision, discards approval and requires answer reconfirmation. A different mapping ID requires a new session. No release has been approved or published, so no release manifest claims an approver or production status.
