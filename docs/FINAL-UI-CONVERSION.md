# Final UI conversion: ai-gateway-client-LAB

Date: 2026-12-05
Standard: `docs/specs/2026-11-29-final-ui-standard.md` @ `da1b968c1eb3b4824cc2a685fb261a6a5669a052`; TopMenu also carries merged #913's accessible-label correction. #865/#868/#874/#887/#888/#893/#902/#918 and later TopMenu changes are excluded.
PR: this draft conversion on branch `final-ui/convert`
Classification: agent run **runner (no agent)** · business story **no** · Story mode **no (existing talk track only)** · take **no**
State at the end: **NOT COMPLETE: parked shared-package items and pending owner acceptance below**

- [x] **2 Palette and shared packages** — the selected snapshot is byte-for-byte across all adopted shared source files (generated test caches excluded); pins regenerated and pin tests pass; no divergence. The existing compatible CommonJS Shelf adapter and lab-owned JsonPane remain rather than adding unwired endpoints. Dependencies are `motion@14.14.0` (MIT) and existing `@xyflow/react@12.12.0`; `jsdom@26.1.0` is pinned because jsdom 31 changed transform serialization and broke the unchanged vendored topology test. Lockfile audit reported zero vulnerabilities.
- [x] **3 Header** — shared TopMenu, one View menu, neutral Mock/Real control, Present, Shelf, Talk track, Help, About and Reset; old app-owned theme/text-size controls removed. Production checks cover 1600/900/375 in both themes, large text, phone-sheet navigation, Present and Shelf. Headers measure at most 63px at 1600/900 and 57px at 375, with no page overflow. `check-shelf-link` passes.
- [x] **4 Mode modal** — shared ModeModal supplies `mode-modal` and `mode-modal-ok`; Mock and Real lines describe this app's actual network behavior. Real availability comes from existing `GET /api/gateway/mode`, fails closed when unknown, and was not exercised.
- [x] **5 Agent run** — this is a protocol runner, not a chat agent. Sequence is default; Flow is absent; Sequence, Movie reel, Topology and Tokens read the actual recorded exchanges. The actual `403` fixture renders `REFUSED` and one hop with its request/response and Grant denial. Refresh obtains the newest recorded action and supersedes an older in-flight read. Reset and mode changes clear the action, hops, selected detail and verdict; an action with no exchanges is never reported as completed. A failed catalog request shows its shared error and reads the trace: successful runs display the newest action, while failed ones display it only when its recorded action ID differs from the previously accepted action, including across repeated retries. An unchanged action cannot restore an old verdict. The first Run waits for the initial trace baseline. Sign-in starts/redirects skip the evidence read. Initial/OAuth-return catalog loads refresh Agent run after the action settles, so a successful return displays its completed exchanges and a failed return displays the complete new refusal. A newer Reset or mode-change read supersedes an outstanding Run read. Unrelated Inspector actions do not trigger Agent-run reads. Component and integration regression tests cover these cases, including failing-first mutation evidence for the Run/Reset race.
- [x] **6 Story** — N/A: the lab has an existing talk-track/read-me, not Story mode. No fabricated onboarding ids or take was added.
- [x] **7 Ping names** — lab-owned text uses Agent Privilege / Privilege gateway where applicable. No release-label names were added. Any remaining shared generic actor labels await the owner decision already named by the conversion runbook.
- [x] **8 Airline default** — N/A: no business-story verticals.
- [x] **9 Take and e2e** — N/A: no video take or existing browser e2e. Production Chromium checks replace no existing selector check.
- [x] **10 README, CLAUDE.md, content-pack, shelf entry** — functionality, modes, limit and Shelf URL remain accurate; no API or tenant-facing behavior was intentionally changed. No content-pack regeneration or registry change was needed.
- [x] **11 Local gates** — final rerun under local Node `v26.8.2`, the documented fallback after `air-test` again exited 3 because the Air was unreachable. Fresh rebased server suite: **111 passed**, run with the production build temporarily absent because `server/shelf.test.js` deliberately enforces a no-build precondition; the build was restored and rebuilt afterward. Fresh rebased web suite: **39 Node tests + 560 Vitest tests passed**. Production Vite build: **677 modules transformed**, exit 0 (only its existing chunk-size warning). `check-pins.sh`, `check-motion-version.mjs web`, `check-shelf-link.mjs`, `check-ui-standard.sh` with the immutable canonical sheet, `check-no-ai-attribution.sh`, and conformance pass (`0 failed, 1 advisory warning` for the known k8s advisory). CI explicitly supplies the selected immutable stylesheet URL to `check-ui-standard.sh`; a fresh `HOME=/nonexistent/none` invocation passed against that snapshot, rather than mutable shared `main`. `check-ui-patterns --strict --canonical <immutable-snapshot>` enforces the six page classifications and passes; advisory `VerifyMark` type-floor findings remain listed below. Running it without `--canonical` compares against mutable shared main and is not this conversion's gate. The adopted-source cmp loop prints `vendored mismatches=0`.
- [x] **Browser** — final production Chromium, run sequentially with all six scenario scripts and all four closed-sheet axe walks passing: six-cell desktop/compact/phone light/dark matrix plus four populated evidence cells; no page errors, unexplained console errors or non-font external requests. Empty/long tool catalog, large text, Shelf, Present, phone nav, Sequence, Movie reel, Topology, Tokens and actual refusal evidence exercised. Separate production checks verified Agent-run sign-in failure feedback (the intentionally intercepted 503 is the only excluded console message), actual Mock OAuth return to Agent run with its completed seven-hop catalog evidence, Reset clearing evidence, the retained main Help dialog and a keyless keyboard event. The lost-session scenario kept its 401 notice and `nothing run yet` across two consecutive Runs; each issued exactly a catalog `401` then a trace `200`, and the unchanged action ID prevented restoring older evidence. A separate genuine Mock invalid-bearer caused a catalog `401` followed by a `200` trace read and displayed the newly recorded `REFUSED` action, its exact request/response and a checked token-failure decision; neither contacted a tenant. All four closed-sheet axe cells (1600/375 × light/dark) and two open-phone-sheet axe cells (375 × light/dark) report **0 serious/critical violations** and no console findings; the open-sheet checks also assert that both navigation buttons are exposed by role and no `aria-hidden` hides them. The optional Google font stylesheet was locally stubbed during axe to avoid counting its network probe. Affected desktop, compact and phone screenshots were inspected. The isolated Mock server used a nonexistent settings file and reported `realAvailable:false`; it was stopped afterwards.

## Main integration (2026-12-06)

The original approved conversion was rebased onto `fffb39216a93b9a68b80820b47fb7702e3c3b69d`. The immutable palette, TopMenu (with only #913's labels), floating-dialog and diagram-kit bytes match the previously reviewed `740e0d5` head. Main's Help, shared Layers panel and run-observability additions are retained. Catalog actions and tool/raw/probe responses already expose the `X-Obs-Run` header through the API wrapper's `obsRun`; the existing Trace response supplies the same id to Layers. There is no additional App-wide trace request competing with Agent-run evidence. Four desktop/phone light/dark Layers checks each loaded one real run record, kept exactly one explicit Trace request, and reported no page or console errors.

## Independent review

The separate read-only review of `9d2a581af81a1a6ae9c53c0d240ad8ee5b823b08` found **2 P2 and 4 P3 findings** (no P0/P1). It did not run tests. Its supplied attachment covered only the implementation commits, so the final re-review receives the complete `origin/main..HEAD` diff.

| Initial finding | Resolution and coverage |
| --- | --- |
| P2 stale evidence after Reset/mode change, including an empty-run false completion | Empty trace responses now clear all evidence state. Reset/mode changes trigger that refresh; Run supersedes an outstanding initial read. Failing-first component tests cover clearing, empty runs and a delayed older response losing to a later refusal; production Reset verified. |
| P2 Help opened a nonexistent `#readme` target | Restored the repository README `href`; integration and production target checks cover it. |
| P3 Agent-run sign-in/Reset feedback hidden; OAuth returned to Tools | Notices render on every page. Sign-in returns explicit success/failure to the runner. A lazily consumed, same-tab, ten-minute page marker restores Agent run without adding a hash to the server redirect. The combined feedback/return integration test and separate return test pass; production failed-start feedback and actual Mock OAuth return verified. |
| P3 copied but unused `web/src/json` package | Removed all seven newly added files. The existing lab-owned `components/JsonPane` remains wired and its other existing tests and vitest coverage remain. |
| P3 keyless Present shortcut could throw | Guard `event.key` before lowercasing; an integration test dispatches the keyless event and the production error listener remained empty. |
| P3 App 900px breakpoint coverage removed | Restored the App 900px assertion and included App in the no-768px check. Mutation check: 768px failed the restored assertion and 900px passed. |

The second read-only review of `b2a0814728988d40df274b18dd1e0bb6668183f2` confirmed all six resolutions and found **two new P3 findings**, no P0/P1/P2. It did not run tests.

| Second finding | Resolution and coverage |
| --- | --- |
| P3 TopMenu included #888/#893 as well as the permitted #913 labels | Re-copied TopMenu from `da1b968c` and applied only the two #913 label changes; regenerated its SHA-256 pin. Direct comparison against the selected commit shows exactly two changed lines. |
| P3 failed catalog reads had no Agent-run feedback and could show an older action | `loadCatalog` returns an explicit result and Agent run shows the shared error. A failed Run reads the trace but accepts it only when its action ID differs from the previously displayed action; a changed action is a newly recorded refusal, not older evidence. Both regression tests fail against the pre-fix App. Production covers both a lost-session failure retaining `nothing run yet` and a genuine Mock catalog `401 invalid_token` displaying the new `REFUSED` action and checked token decision. |

The final source correction also sequences a Run's trace read against a newer Reset or mode change, and limits Agent-run refreshes to relevant actions rather than unrelated Inspector calls. Its race regression passes with the guard and fails when the ownership check is temporarily removed.

The review of `dacfe05caf15d4fac88397e4936c557f63d3cf07` found **three P3 findings**, no P0/P1/P2. It ran no tests and could not independently compare the supplied external diff or shared checkout. Follow-up commit `fe57835f74334820403c510408ed6fea8f19ee3f` addresses all three and a fourth success-return gap caught by the final production browser pass:

| `dacfe05` finding | Resolution and coverage |
| --- | --- |
| P3 repeated failed Runs could restore an older action; early Run had no baseline; failed sign-in and open-server paths returned incorrect outcomes | The last accepted action ID is retained across a cleared Run; Run waits for baseline. Sign-in start/redirect returns `null`, and open-server sign-in returns its catalog result. Two failed production attempts each retain `nothing run yet` after exactly `catalog 401 → trace 200`. |
| P3 Tools Refresh did not refresh Trace after a failed catalog read | Every catalog outcome refreshes the Inspector trace; an explicit failed Run still owns its own Agent trace read, so unrelated Inspector loads do not disturb Agent run. Component/integration coverage passes. |
| P3 in-flight actions could look successful, and OAuth-return failures could omit their error and completed refusal | Zero-exchange actions are not completed. Initial/OAuth-return failures show their notice and refresh both evidence owners; the production/focused tests cover the complete refusal. |
| Production Chromium: successful OAuth return read only the initial in-flight action and stayed empty | Initial/OAuth-return success refreshes after the catalog settles. A failing-first success-return regression passes, and production OAuth return shows the completed seven-hop catalog action before Reset. |

With the final test text, six regressions fail against `dacfe05`; the additional success-return regression fails against the implementation immediately before its final initialization correction and passes at `fe57835`.

The read-only review of `70107dd7e100bde6037b7beda43e8b56742909d9` confirmed the exact clean head, byte-identical binary diff and shared-source compliance apart from the two permitted #913 labels. It found **one P2 and two P3 findings**, no P0/P1, and ran no tests:

| `70107dd` finding | Resolution and coverage |
| --- | --- |
| P2 phone navigation was wrapped in `aria-hidden` | Removed the attribute. The open-sheet integration assertion checks both navigation buttons by role; production axe at 375px with the sheet open reports zero serious/critical violations in both themes. |
| P3 a one-hop OAuth-return trace could stop revealing under the same action ID | The reveal key includes both action ID and recorded hop count. One-hop-then-complete component and App OAuth-return regressions show the second hop and its final refusal. |
| P3 mounting Agent run during a Tools action could retain partial evidence, forget a zero-exchange baseline ID, or accept that unrelated action after a later failed Run | The mount read retains the action ID even at zero exchanges and a Tools-busy transition causes one settled reread. Partial traces show no verdict while busy. Component coverage proves the settled completion replaces the partial view and a later unchanged failed Run does not restore the unrelated Tools action. |

With the final source restored from `70107dd` and only the new tests retained, exactly **four intended regressions failed** (the three Agent cases and the open-sheet navigation assertion) while the other 21 focused tests passed. The fixed source passes all 25 focused tests and the full suite.

The read-only review of `0addcda72406a0c65945336a3349519c2250534c` confirmed the complete diff and exact vendoring and found **three new P3 findings**, one older server bug exposed by the conversion, and two minor documentation/accessibility points. It ran no tests. The follow-up addresses all six:

| Finding | Resolution and coverage |
| --- | --- |
| P3 Tools-owned catalog completion did not reread Agent evidence when `busy=true` but `backgroundBusy=false` | App tracks whether explicit Run owns its catalog. Other catalog completion transitions now produce one settled evidence read; Run retains ownership and causes no extra read. The integrated Tools Refresh regression fails three times against `0addcda` and passes afterward, ending with the late refusal and both hops. A focused Run regression verifies one trace read only. |
| P3 Header labeled Live as Mock while mode metadata was pending or failed | TopMenu value is derived from the same state as the rest of the app; metadata supplies only availability and version. Integration covers pending and failed metadata against a Live state without tenant access. |
| P3 Failed initial trace read enabled Run without a baseline | Failed reads leave Run disabled with an accessible explanation and Now-line error; Reset retries the baseline. Failing-first coverage proves no Run callback or stale evidence. |
| Older `POST /api/mode` preserved the previous session and trace | Successful switches now clear the relay like the older route. The Mock-only server regression creates a session and trace, switches and asserts both clear, with zero outbound attempts. The browser also confirms a refused Real selection preserves the current Mock session/trace and sends no outbound traffic. |
| Minor JsonPane ownership wording and nested unnamed phone landmark | Spec/test explicitly retain the lab-owned pinned JsonPane; nested navigation is labeled `Lab views`. Full tests and production open-sheet accessibility checks pass. |

Against only the `0addcda` product source, the final focused set has **3 failed / 26 passed web tests** and **1 failed / 2 passed server tests**; the corrected integrated Tools case fails three additional times deterministically. The fixed set passes **29 focused web + 3 mode-server tests**, the full suites/build/gates, and the repeated production matrix. A separate browser check proves the Tools-owned catalog settles at **4 of 4 hops** after exactly one additional trace read.

The read-only review of `3f40896848239a8750f0b072ac212297d909eb5f` confirmed scope, the clean exact head, complete binary diff and vendoring, and all six earlier resolutions. It found one new actionable P3 evidence-integrity issue and one optional P3 relay-stream issue. It ran no tests. The follow-up addresses both:

| `3f40896` finding | Resolution and coverage |
| --- | --- |
| P3 one painted frame could announce `ALLOWED` / `Done` from partial Tools-owned evidence before its settled-reread effect began | The first read retains `traceLoading` while `backgroundBusy` is true, synchronously suppressing verdict, turns and Now completion. A layout-effect regression captures the exact pre-passive-effect frame: before the fix it showed `ALLOWED. Every recorded exchange answered successfully.`, `Done` and `Done: 1 step ran`; afterward all completion output is empty until the delayed settled response. The focused 29 web tests and full suite pass. Production DOM-frame recording shows no verdict or Done announcement before all four settled hops, then exactly one additional trace read and four of four hops. |
| Optional P3 successful `POST /api/mode` dropped SSE clients, leaving Relay log stale | It now uses the same `resetSession()` as the established `PUT /api/gateway/mode`, clearing session/evidence while retaining connected relay streams. A Mock-only regression failed first because no post-switch event reached an existing stream and now passes; production Relay log verification also passes. Full Reset still uses `resetAll()` and is unchanged. |

The read-only review of `3a2727cc9242fb31070ff0cb430dffbad29f193d` accepted both fixes above and reported one remaining P3 parity gap plus an optional P3 cleanup. It ran no tests and could not independently execute shell hash/status commands; those checks remain separately evidenced by the implementer.

| `3a2727c` finding | Resolution and coverage |
| --- | --- |
| P3 successful `POST /api/mode` retained SSE clients but did not announce the mode to other tabs, unlike `PUT /api/gateway/mode` | Both routes now call the same `resetSessionAnnounceMode()` helper: clear session/evidence, retain clients, emit config `{ mode }`. A Mock-only SSE regression failed first on the missing mode event and now passes, as does the full 106-test server suite. The focused production Relay log shows the new mode and subsequent sample event. Full Reset still uses `resetAll()`. |
| Optional P3 the conversion left superseded `ModeToggle.jsx`, `ModeToggle.css` and `ShelfLink.jsx` unreferenced | The three dead lab-owned components are removed; repository-wide import checks find no remaining consumer. Shared TopMenu Shelf and mode controls remain intact. The web suites and production build pass. |

The read-only review of `926f6208b5cefe97d6d9bb41666c52072d382d1f` confirmed the exact clean head, byte-for-byte binary diff, complete scope/vendoring and both fixes above. It found no behavioral defects and two optional P3 cleanups: the now-unused public `resetSession` export and README's stale server test count. The unused export is removed so future callers cannot bypass the mode announcement; the README describes the suite without a brittle numeric count. The full suites/build and relevant gates pass afterward. The reviewer ran no tests or browser checks.

- [x] **Pre-rebase final review** — `740e0d534c3717602c760f8dfd678312667a01ef` had a completed bounded read-only review: “No actionable findings. Verdict: CLEAN.” It ran no tests.
- [ ] **Rebased exact-head review** — the integration of current `main` and the approved conversion requires a fresh independent read-only review of the complete final binary diff. Owner merge/visual acceptance remains required.

## Parked

- **Shared VerifyMark:** its `0.8rem`/`0.7rem` labels remain below the shared 13px advisory type floor. The vendored component was not edited; a canonical shared-package fix is needed.
- **Shared TopMenu phone sheet:** Escape does not close the sheet (`sheetEscape=false` measured in production). In-sheet navigation does close it. This is parked for the canonical shared package, not patched in this lab.
- **Existing bootstrap:** `npm ci` cannot use the pre-existing server lockfile because it lacks `lockfileVersion` and `packages`; local installation used `npm install --no-audit --no-fund`. Web `npm ci` remains supported and CI will verify it.
- **Story / video:** not implemented; preserves the existing talk track honestly.
- **Inherited discretionary CSS scan:** `check-css.sh` reports the unchanged `web/src/run-observability/run-observability.css:86` `.ro-chain-missing` italic, identical on the integrated `origin/main`. The later shared-package correction is deliberately outside this rebase's immutable scope; no scanner was bypassed or canonical/shared file edited. Required PR CI does not run this discretionary scan.

## Blocked

None. No Real/tenant call, Docker rebuild, deployment, shared/meta edit, submodule pin, PR #20/#34 modification or merge was made. Those two open non-conversion PRs are expected to be superseded by this conversion.

## Expected red / baseline

Baseline shared drift was 9 behind + 1 missing; app CSS drift was P10/P23/P24. Main CI was red only at `check-ui-standard.sh`; its test/build jobs passed. This conversion uses the immutable selected snapshot rather than mutable shared `main`.
