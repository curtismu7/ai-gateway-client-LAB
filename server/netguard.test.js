'use strict';
// Netguard and mock-mode proof: zero outbound attempts in mock mode, the self-test passes,
// and the policy refuses what it should. Runs in its own process, so MODE is set before load.
process.env.MODE = 'mock';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

process.env.DOOR_STORE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-gateway-client-netguard-'));
process.env.GATEWAY_ENV_PATH = path.join(process.env.DOOR_STORE_DIR, 'gateway.env');

const express = require('express');
const relay = require('./lib/relay');
const netguard = require('./lib/netguard');
const mode = require('./lib/mode');

// Node's fetch replaces Host with the loopback address. Simulate the proxy
// with raw HTTP so the configured upstream name actually reaches the guard.
const raw = (port, { method = 'GET', pathname = '/', headers = {}, body } = {}) => new Promise((resolve, reject) => {
  const request = http.request({ host: '127.0.0.1', port, path: pathname, method, headers }, (response) => {
    let text = '';
    response.on('data', (chunk) => { text += chunk; });
    response.on('end', () => resolve({
      status: response.statusCode,
      headers: { get: (name) => response.headers[name.toLowerCase()] || null },
      json: async () => JSON.parse(text),
    }));
  });
  request.on('error', reject);
  request.end(body);
});

test('mode defaults to mock and live needs a confirm at runtime', () => {
  assert.equal(mode.currentMode(), 'mock');
  assert.equal(mode.setMode('live', {}), 'confirm_required');
  assert.equal(mode.currentMode(), 'mock');
  assert.equal(mode.setMode('bogus', { confirm: true }), 'bad_mode');
});

test('netguard self-test passes every policy case', () => {
  const report = netguard.selfTest();
  assert.equal(report.ok, true, JSON.stringify(report.checks.filter((c) => !c.ok)));
  assert.ok(report.checks.length >= 8);
});

test('guardedFetch refuses a real origin in mock mode without calling fetch', async () => {
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('real fetch must not run in mock mode'); };
  const before = netguard.stats.outbound;
  try {
    await assert.rejects(netguard.guardedFetch('https://gateway.example.invalid/x'), (err) => err.code === 'blocked_mock');
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(calls, 0);
  assert.equal(netguard.stats.outbound, before);
});

test('a full mock sign-in, discovery and tool call makes zero outbound attempts', async () => {
  const realFetch = globalThis.fetch;
  const violations = [];
  // The test's own requests go to 127.0.0.1; anything else reaching globalThis.fetch is an outbound attempt.
  globalThis.fetch = (input, init) => {
    const url = new URL(String(input && input.url ? input.url : input));
    if (url.hostname !== '127.0.0.1') violations.push(url.origin);
    return realFetch(input, init);
  };
  const app = express();
  app.use('/api/gateway', relay);
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const outboundBefore = netguard.stats.outbound;
  try {
    const state = await (await realFetch(`${base}/api/gateway/state`)).json();
    assert.equal(state.mode.current, 'mock');
    assert.match(state.config.mcpUrl, /^https:\/\/mock-gateway\.invalid\//);

    const start = await (await realFetch(`${base}/api/gateway/auth/start`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnTo: '/' }),
    })).json();
    assert.match(start.authUrl, /\/api\/gateway\/mock-idp\/authorize\?/);

    const authorize = await realFetch(start.authUrl, { redirect: 'manual' });
    assert.equal(authorize.status, 302);
    const callback = await realFetch(authorize.headers.get('location'), { redirect: 'manual' });
    assert.equal(callback.status, 302);
    assert.equal(callback.headers.get('location'), '/?auth=success');

    const tools = await (await realFetch(`${base}/api/gateway/tools/list`, { method: 'POST' })).json();
    assert.equal(tools.tools.length, 4);
    assert.equal(tools.policy.filtered, 2);

    const call = await (await realFetch(`${base}/api/gateway/tools/call`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'search_documents', arguments: { index: 'support-articles', query: 'password' } }),
    })).json();
    assert.match(call.result.content[0].text, /KB-101/);

    const denied = await realFetch(`${base}/api/gateway/tools/call`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'delete_index', arguments: { index: 'orders-2026' } }),
    });
    assert.equal(denied.status, 403);
  } finally {
    globalThis.fetch = realFetch;
    await new Promise((resolve) => server.close(resolve));
  }
  assert.deepEqual(violations, [], 'no request may leave for a non-loopback origin');
  assert.equal(netguard.stats.outbound, outboundBefore, 'the real network was never used');
  assert.ok(netguard.stats.mockServed > 0, 'the flow was served by the in-process mock');
});

test('the configured lab-proxy origin survives mock OAuth authorize and callback', async () => {
  const allowed = process.env.LAB_ALLOWED_HOSTS;
  process.env.LAB_ALLOWED_HOSTS = 'ai-gateway-client.lab.example';
  relay.__test.reset();
  const { makeGuard, allowedHostsFrom } = require('./lib/safety');
  const app = express();
  app.use(express.json());
  app.use(makeGuard(allowedHostsFrom()));
  app.use('/api/gateway', (req, _res, next) => { if (req.path === '/auth/start') forwardedReturns.push(req.body?.returnTo); next(); });
  app.use('/api/gateway', relay);
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const outboundBefore = netguard.stats.outbound;
  const realFetch = globalThis.fetch;
  const violations = [];
  const forwardedReturns = [];
  const proxy = 'https://agc-proxy.example:8443';
  const forwarded = { host: 'ai-gateway-client.lab.example:6880', 'x-forwarded-host': 'agc-proxy.example:8443', 'x-forwarded-proto': 'https' };
  const throughProxy = (url, init = {}) => {
    const target = new URL(url, proxy);
    if (target.origin !== new URL(proxy).origin) violations.push(target.origin);
    return raw(server.address().port, { ...init, pathname: `${target.pathname}${target.search}`, headers: { 'content-length': Buffer.byteLength(init.body || ''), ...forwarded, ...init.headers } });
  };
  globalThis.fetch = (input, init) => {
    const url = new URL(String(input && input.url ? input.url : input));
    if (url.hostname !== '127.0.0.1') violations.push(url.origin);
    return realFetch(input, init);
  };
  try {
    // A direct registration must not be reused for the proxied callback.
    const direct = await (await realFetch(`${base}/api/gateway/auth/start`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnTo: '/' }),
    })).json();
    const directAuth = new URL(direct.authUrl);
    assert.equal(directAuth.origin, base);
    assert.equal(directAuth.searchParams.get('redirect_uri'), `${base}/api/gateway/auth/callback`);
    const directClient = directAuth.searchParams.get('client_id');
    const started = await throughProxy('/api/gateway/auth/start', {
      method: 'POST', headers: { 'Content-Type': 'application/json', origin: proxy },
      body: JSON.stringify({ returnTo: '/ai-gateway-client/' }),
    });
    const start = await started.json();
    assert.equal(started.status, 200, JSON.stringify(start));
    const auth = new URL(start.authUrl);
    assert.equal(auth.origin, proxy);
    assert.equal(auth.searchParams.get('redirect_uri'), `${proxy}/api/gateway/auth/callback`);
    assert.notEqual(auth.searchParams.get('client_id'), directClient, 'each callback origin has its own registration');
    const directAgain = await (await realFetch(`${base}/api/gateway/auth/start`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnTo: '/' }),
    })).json();
    const directAgainAuth = new URL(directAgain.authUrl);
    assert.equal(directAgainAuth.searchParams.get('client_id'), directClient, 'the direct registration is still reusable');
    const finalStart = await throughProxy('/api/gateway/auth/start', {
      method: 'POST', headers: { 'Content-Type': 'application/json', origin: proxy },
      body: JSON.stringify({ returnTo: '/ai-gateway-client/' }),
    });
    const finalAuth = new URL((await finalStart.json()).authUrl);
    assert.deepEqual(forwardedReturns, ['/', '/ai-gateway-client/', '/', '/ai-gateway-client/']);
    assert.equal(finalAuth.searchParams.get('client_id'), auth.searchParams.get('client_id'), 'the proxy registration is reusable too');
    const authorize = await throughProxy(finalAuth, { redirect: 'manual' });
    assert.equal(authorize.status, 302);
    const callback = await throughProxy(authorize.headers.get('location'), { redirect: 'manual' });
    assert.equal(callback.headers.get('location'), '/ai-gateway-client/?auth=success');
    const tools = await throughProxy('/api/gateway/tools/list', { method: 'POST', headers: { origin: proxy } });
    assert.equal(tools.status, 200);
    assert.equal((await tools.json()).tools.length, 4);
  } finally {
    globalThis.fetch = realFetch;
    if (allowed === undefined) delete process.env.LAB_ALLOWED_HOSTS; else process.env.LAB_ALLOWED_HOSTS = allowed;
    relay.__test.reset();
    await new Promise((resolve) => server.close(resolve));
  }
  assert.deepEqual(violations, []);
  assert.equal(netguard.stats.outbound, outboundBefore);
});

test('direct HTTPS remains valid without forwarding and loopback ignores forwarded headers', () => {
  const allowed = process.env.LAB_ALLOWED_HOSTS;
  process.env.LAB_ALLOWED_HOSTS = 'ai-gateway-client.lab.example';
  try {
    const auth = relay.__test.browserAuthUrl({
      protocol: 'https',
      get: (name) => ({ host: 'ai-gateway-client.lab.example:6880' })[name],
    }, new URL('https://ai-gateway-client.lab.example:6880/api/gateway/mock-idp/authorize'));
    assert.equal(auth, 'https://ai-gateway-client.lab.example:6880/api/gateway/mock-idp/authorize');
  } finally {
    if (allowed === undefined) delete process.env.LAB_ALLOWED_HOSTS; else process.env.LAB_ALLOWED_HOSTS = allowed;
  }
});

test('default-port forwarding and direct HTTPS retain the right browser origin', () => {
  const allowed = process.env.LAB_ALLOWED_HOSTS;
  process.env.LAB_ALLOWED_HOSTS = 'ai-gateway-client.lab.example';
  try {
    for (const [proto, forwardedHost, expected] of [
      ['https', 'agc-proxy.example:443', 'https://agc-proxy.example'],
      ['http', 'agc-proxy.example:80', 'http://agc-proxy.example'],
    ]) {
      const auth = relay.__test.browserAuthUrl({
        protocol: 'http',
        get: (name) => ({
          host: 'ai-gateway-client.lab.example:6880',
          'x-forwarded-proto': proto,
          'x-forwarded-host': forwardedHost,
        })[name],
      }, new URL('http://ai-gateway-client.lab.example:6880/api/gateway/mock-idp/authorize'));
      assert.equal(auth, `${expected}/api/gateway/mock-idp/authorize`);
    }
  } finally {
    if (allowed === undefined) delete process.env.LAB_ALLOWED_HOSTS; else process.env.LAB_ALLOWED_HOSTS = allowed;
  }
});

test('a loopback request cannot select an arbitrary forwarded public origin', () => {
  const auth = relay.__test.browserAuthUrl({
    get: (name) => ({ host: '127.0.0.1:6880', 'x-forwarded-host': 'attacker.example', 'x-forwarded-proto': 'https' })[name],
  }, new URL('http://127.0.0.1:6880/api/gateway/mock-idp/authorize'));
  assert.equal(auth, 'http://127.0.0.1:6880/api/gateway/mock-idp/authorize');
});

test('a live gateway typed in mock mode is refused with a clear reason', async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/gateway', relay);
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fetch(`${base}/api/gateway/config`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gatewayMode: 'direct', mcpUrl: 'https://gateway.example.invalid/mcp' }),
    });
    const res = await fetch(`${base}/api/gateway/auth/start`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnTo: '/' }),
    });
    const body = await res.json();
    assert.equal(res.status, 500);
    assert.match(body.error, /Mock mode: https:\/\/gateway\.example\.invalid is not a mock endpoint/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('the mock issuer refuses a wrong PKCE verifier', async () => {
  const mock = require('./lib/mockGateway');
  mock.reset();
  const reg = await mock.handle(new URL('https://mock-idp.invalid/register'), {
    method: 'POST', body: JSON.stringify({ redirect_uris: ['http://127.0.0.1:1/cb'] }),
  });
  const client = await reg.json();
  const verifier = 'a'.repeat(50);
  const challenge = require('crypto').createHash('sha256').update(verifier).digest('base64url');
  const auth = mock.authorize({
    client_id: client.client_id, redirect_uri: 'http://127.0.0.1:1/cb', response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256', state: 'x',
  });
  const code = new URL(auth.location).searchParams.get('code');
  const token = await mock.handle(new URL('https://mock-idp.invalid/token'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code', code, client_id: client.client_id, client_secret: client.client_secret,
      redirect_uri: 'http://127.0.0.1:1/cb', code_verifier: 'wrong-verifier',
    }),
  });
  assert.equal(token.status, 400);
  assert.equal((await token.json()).error, 'invalid_grant');
});
