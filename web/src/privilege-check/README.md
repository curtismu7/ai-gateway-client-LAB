# privilege-check: the family's one "through the Privilege gateway" card

A vendored React card that calls the lab's own `POST /api/gateway-check` and shows the live
Privilege-gateway hop: the door called, the agent-key caller, the tool count and round-trip
time from the live `tools/list`, and the gateway's own refusal shape for a tool no policy
grants. The server side is the shared `gatewayReal.js` hop (see `../gateway-real/README.md`).

## Vendor it

1. Copy `PrivilegeCheck.jsx` and `privilege-check.css` into `web/src/privilege-check/`.
2. Render it on the page's settings/about area:

```jsx
import PrivilegeCheck from "./privilege-check/PrivilegeCheck";

<PrivilegeCheck />
```

No props needed for the default wiring. Optional props:

| Prop | Default | Meaning |
|---|---|---|
| `apiBase` | `""` | prefix for the API calls (the lab's own origin by default) |
| `title` | `"Privilege gateway"` | the card's heading |
| `primaryRetry` | `false` | render the retry as the page's one primary button (P9: pass it only on a page with no other primary action) |
| `onResult` | none | called once per completed check with the same object the card renders, so a lab can use the answer instead of calling `POST /api/gateway-check` again (see below) |
| `skipInMock` | `false` | for a lab whose `/api/gateway-check` refuses in Mock and that shows this card in Mock: when `/api/info` says `source: "mock"` the card makes no call and shows a Mock note (`onResult` gets `{ phase: 'mock' }`). Leave it off where `source` is the auth mode or the check runs in any mode |
| `headers` | none | extra request headers for both calls: an object, or a function read at call time (so a per-tab token that appears after mount is picked up by the next check). `content-type` and `accept` are never replaced (any case); a throwing function, or anything but a plain object, adds nothing |

`onResult(result)` receives `{ phase: 'done', ...reply }` (the lab's `/api/gateway-check` reply, including a
gateway refusal, which is still a completed check: read `result.listing.ok` and `result.refusal`),
`{ phase: 'error', reason }`, `{ phase: 'not-configured', reason }` or `{ phase: 'mock', reason }` (only with `skipInMock`: Real is set up but `/api/info` says `source: "mock"`, so no gateway call is made; treat any phase you do not know as "not a completed check"). It is not called while a check is
running, and again for each new check (the retry button). A new function each render does not re-run the
check, and a callback that throws never changes the card. Without `onResult` nothing changes.

What the card does with `GET /api/info`:

| `/api/info` says | The card |
|---|---|
| no `realAvailable` key | renders **nothing** (the lab has no Real run mode); `onResult` still gets `not-configured` |
| `realAvailable: false` | one honest line: `realReason`, else `realHowTo`, else "Real is not available here." (put the lab's real reason in `realReason`: a lab with no Real mode should say so there) |
| `realAvailable: true`, `source: "mock"`, `skipInMock` set | a Mock note, and **no** call to `/api/gateway-check` |
| `realAvailable: true`, anything else | runs the check |

Keys are never displayed: the server scrubs every message.

`PrivilegeCheck.test.jsx` (vitest + Testing Library) is vendored with the card and runs where the folder is vendored.
