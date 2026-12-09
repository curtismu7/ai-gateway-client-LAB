# Proxy-path mock OAuth spec

**Status:** draft **Owner:** Curtis

## Goal
Mock sign-in works when the lab is served through the shared public hostname,
without trusting an anonymous forwarded Host header or changing Real mode.

## Acceptance criteria
1. A request with a `Host` accepted by the existing allowed-host guard plus matching `X-Forwarded-Host: local.ping-devops.com:8443` and `X-Forwarded-Proto: https` returns a mock OAuth URL (and callback URI) on that public origin, not on upstream port 6880.
2. The sign-in start endpoint's existing tests pass with the forwarded request headers, pinning the regression. Direct loopback operation keeps its current own-origin behavior.
3. A matching proto with a non-matching Host is refused; a forwarded public authority cannot create credentials in the URL or use non-http(s). Existing host/same-origin checks remain in force.
4. The full suite passes; a production Docker Mock flow through `/ai-gateway-client/` completes authorization and loads tools with no console errors.
5. The UI sends its own sanitized pathname as `returnTo`, so a proxy-path callback returns to `/ai-gateway-client/?auth=success` rather than the shared shelf at `/`. A direct `/` sign-in still returns to `/?auth=success`; hashes, queries, absolute URLs and scheme-relative URLs remain refused by the server.

## Unhappy paths
- Direct loopback and direct HTTPS retain own-origin behavior without forwarding. Invalid or untrusted forwarded headers are ignored, leaving the existing own-origin/host guards in force.
- Public-host/proxy-host mismatches are refused for writes.
- Forwarded public origins may use only HTTP or HTTPS; the public origin must not carry credentials.
- Direct requests cannot choose an arbitrary forwarded authority.

## Out of scope
- Real or tenant access, proxy/nginx edits, merge/deploy authorization, hosted or SE builds, shared/meta/submodule updates.
