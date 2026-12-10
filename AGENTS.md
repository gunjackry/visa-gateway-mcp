# Visa Gateway development

R01 implements the approved development baseline in framework/v0.1, imported from Ryan's shared chat on 10 December 2026. Preserve those seven original files as received; record clarifications in docs rather than silently changing the baseline.

- Work on dev/r01-framework-engine, separately from main. Merge, release and deployment require Ryan's review and approval.
- Use fictional data exclusively. Never contact live government portals or add declaration, submission or payment actions.
- Public mappings contain no private sessions. All supplied visitor requirements remain proposed and mock-only.
- Reject unknown properties, IDs, operators, invalid provenance, stale versions and invalid applicability. Never guess or coerce answers.
- Recompute findings. Human approval must originate from a trusted interface and bind to exact session and mapping content. Edits invalidate approval.
- Feedback is disabled by default, allowlisted and aggregate-only. No network transport in R01.
- Keep the framework independent of Move Up accounts, software and services.
- Run npm test, npm run validate and npm run demo before presenting changes. Keep implementation limits explicit.
