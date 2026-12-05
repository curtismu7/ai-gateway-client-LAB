// The "What Privilege did" files (rule 25) are vendored byte for byte from the family's shared/gateway-trace (curtismu7/AI-DEMO-Standalone)
// and pinned by sha256: a hand-edited or stale copy fails here. Re-vendor (copy, never edit), then re-pin:
//   cd web/src/gateway-trace && shasum -a 256 GatewayTrace.jsx gateway-trace.css gateway-trace.test.jsx
// The server copy server/src/gatewayTrace.js is pinned by the same file, listed there as plain gatewayTrace.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const WEB = 'web/src/gateway-trace';
const WHERE = { 'GatewayTrace.jsx': WEB, 'gateway-trace.css': WEB, 'gateway-trace.test.jsx': WEB, 'gatewayTrace.js': 'server/src' };
const sha = (rel) => createHash('sha256').update(readFileSync(join(root, rel))).digest('hex');
const pins = readFileSync(join(root, WEB, 'gateway-trace.sha256'), 'utf8').split('\n').filter((l) => /^[0-9a-f]{64}\s/.test(l)).map((l) => l.split(/\s+/));
// The canonical hashes from the selected immutable shared snapshot (da1b968c). Re-vendor, then update this table and the pins together.
const CANONICAL = {
  'GatewayTrace.jsx': '61ed40fe6b470460e821b56497fc31a4a529996325090abc946bf5100659e3b0',
  'gateway-trace.css': '945c779062e2e4bcbfd9a1f225b9f506fa2eb7ac28af61b6f5e110c44f5aa4d8',
  'gatewayTrace.js': '62c497b4b00cf5fd44687429bc266049d2cee96eba90384583a1d15304d68f9a',
  'gateway-trace.test.jsx': 'd0a15dbb7d9b14d3bc7244946f01b7d2691ab17c5ba79913b683c57b1b57d62d',
};

test('every vendored gateway-trace file matches its pinned sha256 and the canonical hash, and all four are pinned', () => {
  assert.deepEqual(pins.map(([, f]) => f).sort(), Object.keys(WHERE).sort());
  for (const [hash, file] of pins) {
    const actual = sha(`${WHERE[file]}/${file}`);
    assert.equal(actual, hash, `${file} differs from gateway-trace.sha256 (hand-edited, or re-vendored without re-pinning)`);
    assert.equal(actual, CANONICAL[file], `${file} differs from the canonical shared/gateway-trace`);
  }
});

test('the shared trace builder is vendored as server/src/gatewayTrace.js (trace.js is the W3C traceparent helper, a different file)', () => {
  assert.ok(existsSync(join(root, 'server/src/gatewayTrace.js')));
});

test("the panel imports the lab's own Rule 24 JsonPane, which exports setJsonView (the vendored test needs it)", () => {
  assert.match(readFileSync(join(root, WEB, 'GatewayTrace.jsx'), 'utf8'), /from "\.\.\/components\/JsonPane"/);
  assert.match(readFileSync(join(root, 'web/src/components/JsonPane.jsx'), 'utf8'), /export const setJsonView/);
});
