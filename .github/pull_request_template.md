<!--
PR target rules:
- Feature work → target `dev`
- Hotfix → target `main` (then back-merge `main` → `dev`)
- Release promotion → `dev` → `main`

CI must pass (lint-and-typecheck, test, build) AND a CODEOWNER approval is required before merge.
-->

## Summary

<!-- What changed and why. 2–4 sentences. Reference issue/ticket if any. -->

## Test plan

<!-- How you verified this works. Be specific. Examples:
- `npm test` passes locally
- Manual: signed in as student, joined course X, completed assessment Y, saw expected confetti
- Hit /api/health on local dev — returns 200 with all checks green
-->

- [ ]
- [ ]

## Risks & rollback

<!-- What's the blast radius if this is wrong? How do we roll back?
For DB migrations: include the schema diff and whether it's backward-compatible.
For env-var changes: list new/changed vars and where they need to be set (Secret Manager prefixes: atlas-* prod, atlas-staging-* staging). -->

## Linked issues

<!-- Closes #123, Refs #456 -->
