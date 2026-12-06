# Visa Gateway MCP

Visa Gateway is a proposed free application framework and Model Context Protocol (MCP) reference implementation from Move Up. Its aim is to make application preparation easier, with answers that can be reviewed and traced to their sources.

## Project status

Concept stage, based on the project brief dated 4 December 2026. This repository is a starting point for public development. No working MCP server, installation package or live applicant service is available here yet.

## Planned scope

- A versioned specification for form questions, evidence sources, required checks, unresolved answers and human handoff.
- A first reference implementation for the UK Standard Visitor route, designed for travellers globally.
- Versioned instructions for compatible agents operating in a user-authorised browser environment, subject to official portal permissions.
- Fictional test cases that demonstrate preparation, missing-answer handling and stopping at human review.
- A structured feedback process to identify recurring friction without collecting applicant information.

The framework is intended to be independently implementable without requiring Move Up software.

## Design principles

- Show where answers come from; ask about missing or conflicting information instead of guessing.
- Keep sensitive documents and case information out of public discovery, repositories and feedback.
- Require human review before declarations, submission or payment.
- Distinguish supported routes from unsupported cases and official alternatives.
- Record instruction versions, review changes before release and preserve a rollback path.
- Guide applicants without implying government affiliation or guaranteed visa outcomes.

## First milestones

1. Publish a draft framework specification.
2. Demonstrate one fictional visitor case in a mock form.
3. Test route selection with fictional passports and application locations.
4. Test feedback grouping and release approval with fictional reports.
5. Demonstrate portability by mapping a second form.

Live use requires further verification of portal permissions, official requirements, privacy, security, maintenance and support.

## Public discussion

Use fictional examples only. Do not post passports, application documents, names, email addresses, identifiers, actual answers, case IDs, transcripts or credentials in issues, pull requests or commits.

## Licence

A reuse licence has not yet been selected. Public visibility alone does not grant an open-source licence. Brand assets will need separate usage terms.
