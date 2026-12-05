# Spec: final-UI conversion

Date: 2026-12-05. Tier 2. Branch `final-ui/convert`; deliver as a draft PR, never merge without the owner's go.

## What and for whom

Bring `ai-gateway-client-LAB` onto `docs/specs/2026-11-29-final-ui-standard.md` for colleagues running its offline OAuth-PKCE / dynamic-client-registration walkthrough. Preserve the application's existing Mock and Live features, gateway hops, sequence, labels, flow geometry and trace evidence. This is a presentation and shared-component conversion, not a protocol or tenant change.

The shared oracle is meta-repo commit `da1b968c1eb3b4824cc2a685fb261a6a5669a052`, plus only merged #913's TopMenu accessible-label correction. Exclude shared PRs #865, #868, #874 and #887.

## Acceptance criteria

- All files the lab adopts from `standalone-ui`, `top-menu`, `mode-modal`, `diagram-kit`, `floating-dialog`, `th-bridge`, `privilege-check`, `gateway-trace`, `agent-run` and `evidence` are byte-for-byte against the selected snapshot; TopMenu also carries #913. Record pins. Keep the existing compatible CommonJS Shelf adapter and lab JsonPane; do not introduce unwired `json` or `run-observability` endpoints.
- Shared TopMenu and mode-modal share correct mode and use their canonical `mode-modal`, `mode-modal-ok` and existing `talk-track-list` ids; this lab has no separate onboarding controls and does not invent `onboarding-*` ids in vendored code. The View menu owns theme and text size; Present sits in the header and phone sheet; external smaller/larger actions still update them.
- Shelf link is a server-provided, always-visible item in both menu forms. App-owned duplicate theme/text-size controls are gone. Old story ids and hex colours are removed from app-owned files.
- Catalog-preset theme, text size, copy JSON, Run and the existing diagram/hop/evidence workflows still work. The Agent run Sequence shows this lab's own hops; Flow remains opt-in and disabled for this lab. Keep the extra Present-item slot free because the shell's Help/About works.
- Mock remains fully offline. No Real run, tenant call, deployment, k8s manifest, Docker rebuild or meta/submodule pin. #20 and #34 remain open, documented as likely superseded.
- Dependency additions are limited to `motion` exactly `14.14.0`; `@xyflow/react` already exists at `12.12.0` and remains compatible with the canonical agent-run imports.
- `npm test --prefix server`, `npm test --prefix web`, `npm run build`, CSS, pins, UI-standard, conformance and drift checks pass. Production Chromium exercises desktop, compact and phone in light and dark; screenshots are inspected and the Present jump lands on its anchor.
- A separate independent reviewer sees the exact committed head and complete diff. P0–P3 findings get failing-first coverage and re-review. CI on the exact pushed head is green; a pre-existing inner gate mismatch is reported separately, not hidden.

## Unhappy paths

- Switching theme while a menu or phone sheet is open, at 375 px, and then using an external theme/text-size action must keep both View-menu rows current.
- Closing menus with Escape, resizing across breakpoints, missing Shelf-link data and disabled Flow must not strand controls or change mode.
- Mock dial fails without changing the rendered hop/sequence labels or evidence. Copy JSON has a safe fallback. No adopted shared CSS is app-edited; the retained lab-owned JsonPane is styled as part of this lab.

## Out of scope / parked

- Final-UI L6 Story parity is not a full story-mode implementation; preserve the existing talk-track/read-me content honestly. Any remaining Story gap will be named in the PR.
- No unrelated labs or shared source edits, no fixes to #20/#34 branches, no Live tenant test and no deployment.
- `npm ci` cannot run with the current checked-in lockfiles: `server/package-lock.json` lacks `lockfileVersion` and `packages`. Use Node 26's `npm install --no-audit --no-fund` locally and document this pre-existing bootstrap issue unless CI proves otherwise.
- Baseline: shared drift is 9 behind + 1 missing; app CSS drift is P10, P23 and P24; `main` CI run 46134328136 fails `scripts/check-ui-standard.sh` (job 140946141370) after all test/build jobs pass.

## Verification plan

Capture before/after screenshots at desktop and 375 px in both themes. Run the baseline and final local gates under Node 26; use the immutable snapshot file as `STANDALONE_UI_CANONICAL`. Test production output against an isolated Mock port with real Chromium, exercise the named controls, inspect console/network, and attach the exact browser commands/results to the draft PR.
