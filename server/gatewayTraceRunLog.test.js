'use strict';
// App-owned run finalization and per-action chain isolation. The delayed loader in the first test is deterministic:
// exchanges can finish before the vendored ESM observability core is ready.
const test = require('node:test');
const assert = require('node:assert/strict');

const runObs = require('./lib/runObs');
const createRunLog = runObs.createRunLog;
runObs.createRunLog = (...args) => new Promise((resolve) => {
  setTimeout(() => resolve(createRunLog(...args)), 40);
});
const gatewayTrace = require('./lib/gatewayTraceLog');
const mockGateway = require('./lib/mockGateway');

function exchange(ticket, label) {
  gatewayTrace.setChain({ user: label, scopes: [`scope-${label}`] });
  gatewayTrace.record({
    sess: { oauth: {}, config: {}, mcpSession: {}, gatewayMode: 'privilege' }, ticket,
    targetUrl: new URL(`${mockGateway.MOCK_GATEWAY_ORIGIN}/opensearch/mcp`),
    headers: {}, rpc: { jsonrpc: '2.0', id: ticket.step, method: 'tools/list' },
    checks: [{ id: 'grant', label: `Grant ${label}`, outcome: 'pass', basis: 'checked', evidence: 'the mock computed this exchange' }],
    response: { status: 200, headers: { get: () => null } }, text: '{"result":{}}', parsed: { result: {} },
  });
}

function action(label) {
  let sent;
  let resolveSent;
  const finished = new Promise((resolve) => { resolveSent = resolve; });
  const req = {};
  const res = {
    headers: {},
    set(name, value) { this.headers[name.toLowerCase()] = value; },
    json(body) { sent = { body, headers: this.headers }; resolveSent(); return this; },
  };
  const invoke = gatewayTrace.traced(label, (_req, response) => {
    const first = gatewayTrace.begin();
    exchange(first, `${label}-first`);
    const second = gatewayTrace.begin();
    exchange(second, `${label}-second`);
    response.json({ ok: true });
  });
  return { finish: () => { invoke(req, res, () => {}); return finished; }, get sent() { return sent; } };
}

test('a cold-start response waits for the logger and retains every exchange in the run it identifies', async () => {
  const first = action('cold');
  await first.finish();
  const id = first.sent.headers['x-obs-run'];
  assert.ok(id, 'the first response cannot be sent before its run id exists');
  const log = await gatewayTrace.runLogOf();
  const run = log.get(id);
  assert.ok(run, 'the identified run exists');
  assert.deepEqual(run.events.map((event) => event.detail.requestId), ['1', '2']);
  assert.deepEqual(run.events.map((event) => event.detail.user), ['cold-first', 'cold-second']);
});

test('parallel actions append their own two exchanges and retain their own chain when they settle out of order', async () => {
  await gatewayTrace.runLogOf();
  gatewayTrace.clear();
  const a = action('parallel-a');
  const b = action('parallel-b');
  const bResponse = b.finish();
  const aResponse = a.finish();
  await Promise.all([aResponse, bResponse]);
  const aId = a.sent.headers['x-obs-run'];
  const bId = b.sent.headers['x-obs-run'];
  assert.ok(aId && bId && aId !== bId);
  const log = await gatewayTrace.runLogOf();
  for (const [label, id] of [['a', aId], ['b', bId]]) {
    const run = log.get(id);
    assert.ok(run, `run ${label} was recorded`);
    assert.deepEqual(run.events.map((event) => event.detail.requestId), ['1', '2']);
    assert.deepEqual(run.events.map((event) => event.detail.user), [`parallel-${label}-first`, `parallel-${label}-second`], 'each exchange keeps its own chain, never another action’s or exchange’s');
  }
});

test.after(async () => {
  gatewayTrace.clear();
  runObs.createRunLog = createRunLog;
});
