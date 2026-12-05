# Final UI conversion: ai-gateway-client-LAB

Date: 2026-12-05
Standard: `docs/specs/2026-11-29-final-ui-standard.md` @ `da1b968c1eb3b4824cc2a685fb261a6a5669a052`; TopMenu also carries merged #913's accessible-label correction. #865/#868/#874/#887 are excluded.
PR: this draft conversion on branch `final-ui/convert`
Classification: agent run **runner (no agent)** · business story **no** · Story mode **no (existing talk track only)** · take **no**
State at the end: **NOT COMPLETE: parked shared-package items and pending owner acceptance below**

- [x] **2 Palette and shared packages** — the selected snapshot is byte-for-byte across all adopted shared source files (generated test caches excluded); pins regenerated and pin tests pass; no divergence. The existing compatible CommonJS Shelf adapter and lab-owned JsonPane remain rather than adding unwired endpoints. Dependencies are `motion@14.14.0` (MIT) and existing `@xyflow/react@12.12.0`; `jsdom@26.1.0` is pinned because jsdom 31 changed transform serialization and broke the unchanged vendored topology test. Lockfile audit reported zero vulnerabilities.
- [x] **3 Header** — shared TopMenu, one View menu, neutral Mock/Real control, Present, Shelf, Talk track, Help, About and Reset; old app-owned theme/text-size controls removed. Production checks cover 1600/900/375 in both themes, large text, phone-sheet navigation, Present and Shelf. Headers measure at most 63px at 1600/900 and 57px at 375, with no page overflow. `check-shelf-link` passes.
- [x] **4 Mode modal** — shared ModeModal supplies `mode-modal` and `mode-modal-ok`; Mock and Real lines describe this app's actual network behavior. Real availability comes from existing `GET /api/gateway/mode`, fails closed when unknown, and was not exercised.
- [x] **5 Agent run** — this is a protocol runner, not a chat agent. Sequence is default; Flow is absent; Sequence, Movie reel, Topology and Tokens read the actual recorded exchanges. The actual `403` fixture renders `REFUSED` and one hop with its request/response and Grant denial. Refresh now obtains the newest recorded action, covered by a failing-first regression test.
- [x] **6 Story** — N/A: the lab has an existing talk-track/read-me, not Story mode. No fabricated onboarding ids or take was added.
- [x] **7 Ping names** — lab-owned text uses Agent Privilege / Privilege gateway where applicable. No release-label names were added. Any remaining shared generic actor labels await the owner decision already named by the conversion runbook.
- [x] **8 Airline default** — N/A: no business-story verticals.
- [x] **9 Take and e2e** — N/A: no video take or existing browser e2e. Production Chromium checks replace no existing selector check.
- [x] **10 README, CLAUDE.md, content-pack, shelf entry** — functionality, modes, limit and Shelf URL remain accurate; no API or tenant-facing behavior was intentionally changed. No content-pack regeneration or registry change was needed.
- [x] **11 Local gates** — run under local Node `v26.8.2` as the documented fallback because the Air was unreachable. Fresh server suite: **104 passed**. Fresh web suite: **39 Node tests + 513 Vitest tests passed**. Production Vite build: **672 modules transformed**, exit 0 (only its existing chunk-size warning). `check-css.sh`, strict `check-pins.sh`, `check-motion-version.mjs web`, `check-shelf-link.mjs`, `check-ui-standard.sh` with the immutable canonical sheet, `check-no-ai-attribution.sh`, and conformance pass (`0 failed, 1 advisory warning` for the known k8s advisory). CI explicitly supplies the selected immutable stylesheet URL to `check-ui-standard.sh`; the no-local-meta invocation passes against that snapshot, rather than mutable shared `main`. `check-ui-patterns --strict --canonical <immutable-snapshot>` enforces the six page classifications and passes; advisory `VerifyMark` type-floor findings remain listed below. Running it without `--canonical` compares against mutable shared main and is not this conversion's gate. The adopted-source cmp loop prints `vendored mismatches=0`.
- [x] **Browser** — production Chromium: six-cell desktop/compact/phone light/dark matrix plus four populated evidence cells; no page errors, console errors or non-font external requests. Empty/long tool catalog, large text, Shelf, Present, phone nav, Sequence, Movie reel, Topology, Tokens and actual refusal evidence exercised. All four axe cells (1600/375 × light/dark) report **0 serious/critical violations**; the optional Google font stylesheet was locally stubbed during axe to avoid counting its network probe. Screenshots were inspected at desktop and phone sizes.
- [x] **Independent review** — the separate read-only review of implementation head `9d2a581af81a1a6ae9c53c0d240ad8ee5b823b08` and its complete diff reported **no P0–P3 actionable findings**. The only subsequent delta pins CI's stylesheet check to the already-accepted immutable snapshot. Owner merge/visual acceptance remains required.

## Parked

- **Shared VerifyMark:** its `0.8rem`/`0.7rem` labels remain below the shared 13px advisory type floor. The vendored component was not edited; a canonical shared-package fix is needed.
- **Shared TopMenu phone sheet:** Escape does not close the sheet (`sheetEscape=false` measured in production). In-sheet navigation does close it. This is parked for the canonical shared package, not patched in this lab.
- **Existing bootstrap:** `npm ci` cannot use the pre-existing server lockfile because it lacks `lockfileVersion` and `packages`; local installation used `npm install --no-audit --no-fund`. Web `npm ci` remains supported and CI will verify it.
- **Story / video:** not implemented; preserves the existing talk track honestly.

## Blocked

None. No Real/tenant call, Docker rebuild, deployment, shared/meta edit, submodule pin, PR #20/#34 modification or merge was made. Those two open non-conversion PRs are expected to be superseded by this conversion.

## Expected red / baseline

Baseline shared drift was 9 behind + 1 missing; app CSS drift was P10/P23/P24. Main CI was red only at `check-ui-standard.sh`; its test/build jobs passed. This conversion uses the immutable selected snapshot rather than mutable shared `main`.
