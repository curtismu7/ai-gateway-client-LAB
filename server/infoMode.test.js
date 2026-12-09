'use strict';
// Rule 19 endpoints on the app itself: GET /api/info {source, realAvailable}; POST /api/mode {source}.
// Runs the real server as a child on an ephemeral port so the app wiring (dotenv, express, guards) is covered.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const http = require('node:http');
const path = require('node:path');

function withServer(env, fn) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(__dirname, 'index.js')], {
      env: { ...process.env, ...env, PORT: '6879' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let url = '';
    let out = '';
    child.stdout.on('data', (d) => {
      out += d;
      const m = /listening on (http:\S+)/.exec(out);
      if (m && !url) { url = m[1]; fn(url).then(resolve, reject).finally(() => child.kill()); }
    });
    child.stderr.on('data', (d) => { out += d; });
    child.on('exit', (code) => { if (!url) reject(new Error(`server exited ${code}: ${out.slice(-300)}`)); });
    setTimeout(() => { if (!url) { child.kill(); reject(new Error(`no listen line: ${out.slice(-300)}`)); } }, 8000);
  });
}

const post = (url, body) => fetch(`${url}/api/mode`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: url }, body: JSON.stringify(body) });
const info = async (url) => (await (await fetch(`${url}/api/info`)).json());

function relayEvents(url) {
  return new Promise((resolve, reject) => {
    const request = http.get(`${url}/api/gateway/events`, (response) => {
      const events = [];
      response.setEncoding('utf8');
      response.on('data', (chunk) => {
        for (const part of chunk.split('\n\n')) {
          const event = /^event: (.+)$\ndata: (.+)$/m.exec(part);
          if (event) events.push({ type: event[1], data: JSON.parse(event[2]) });
        }
      });
      response.on('error', reject);
      resolve({ events, response, request });
    });
    request.on('error', reject);
  });
}

test('GET /api/info: mock by default; realAvailable reflects a configured gateway host', async () => {
  await withServer({ MODE: 'mock', STANDALONE_ENV: path.join(__dirname, 'missing-test-settings.env'), PRIVILEGE_GATEWAY_HOST: '', HOSTED_MCPGW_URL: '', HOSTED_HOSTILE_MCP_URL: '' }, async (url) => {
    const j = await info(url);
    assert.equal(j.source, 'mock'); assert.equal(j.realAvailable, false);
  });
  await withServer({ PRIVILEGE_GATEWAY_HOST: 'https://gw.example.invalid' }, async (url) => {
    assert.equal((await info(url)).realAvailable, true);
  });
});

test('POST /api/mode: exact body, Real refused 409 without a host, switch both ways with one', async () => {
  await withServer({ MODE: 'mock', STANDALONE_ENV: path.join(__dirname, 'missing-test-settings.env'), PRIVILEGE_GATEWAY_HOST: '', HOSTED_MCPGW_URL: '', HOSTED_HOSTILE_MCP_URL: '' }, async (url) => {
    const bad = await post(url, { source: 'sideways' }); assert.equal(bad.status, 400);
    const extra = await post(url, { source: 'mock', extra: 1 }); assert.equal(extra.status, 400);
    const refused = await post(url, { source: 'real' }); assert.equal(refused.status, 409);
    assert.equal((await info(url)).source, 'mock', 'a refused switch changes nothing');
    const ok = await post(url, { source: 'mock' }); assert.equal(ok.status, 200);
  });
  await withServer({ MODE: 'mock', STANDALONE_ENV: path.join(__dirname, 'missing-test-settings.env'), HOSTED_MCPGW_URL: '', HOSTED_HOSTILE_MCP_URL: '', PRIVILEGE_GATEWAY_HOST: 'https://gw.example.invalid' }, async (url) => {
    const up = await post(url, { source: 'real' }); assert.equal(up.status, 200); assert.equal((await up.json()).source, 'real');
    assert.equal((await info(url)).source, 'real');
    const down = await post(url, { source: 'mock' }); assert.equal(down.status, 200); assert.equal((await info(url)).source, 'mock');
  });
});

test('POST /api/mode clears the previous mode session and trace without contacting a gateway', async () => {
  await withServer({ MODE: 'mock', STANDALONE_ENV: path.join(__dirname, 'missing-test-settings.env'), PRIVILEGE_GATEWAY_HOST: '', HOSTED_MCPGW_URL: '', HOSTED_HOSTILE_MCP_URL: '' }, async (url) => {
    const start = await (await fetch(`${url}/api/gateway/auth/start`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: url }, body: JSON.stringify({ returnTo: '/' }),
    })).json();
    const authorize = await fetch(start.authUrl, { redirect: 'manual' });
    assert.equal(authorize.status, 302);
    assert.equal((await fetch(authorize.headers.get('location'), { redirect: 'manual' })).status, 302);
    assert.equal((await (await fetch(`${url}/api/gateway/state`)).json()).oauth.authenticated, true);
    const catalog = await fetch(`${url}/api/gateway/catalog`);
    assert.equal(catalog.status, 200);
    assert.ok((await (await fetch(`${url}/api/gateway/trace`)).json()).exchanges.length > 0);
    const switched = await post(url, { source: 'mock' });
    assert.equal(switched.status, 200);
    assert.equal((await (await fetch(`${url}/api/gateway/state`)).json()).oauth.authenticated, false);
    assert.deepEqual(await (await fetch(`${url}/api/gateway/trace`)).json(), { action: null, exchanges: [] });
    const mode = await (await fetch(`${url}/api/gateway/mode`)).json();
    assert.equal(mode.netguard.outbound, 0, 'the whole scenario stayed inside the in-process Mock');
  });
});

test('POST /api/mode clears evidence without dropping the existing relay event stream', async () => {
  await withServer({ MODE: 'mock', STANDALONE_ENV: path.join(__dirname, 'missing-test-settings.env'), PRIVILEGE_GATEWAY_HOST: '', HOSTED_MCPGW_URL: '', HOSTED_HOSTILE_MCP_URL: '' }, async (url) => {
    const stream = await relayEvents(url);
    try {
      assert.equal((await post(url, { source: 'mock' })).status, 200);
      const response = await fetch(`${url}/api/gateway/mock/sample`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json', Origin: url }, body: JSON.stringify({ sample: 'large' }),
      });
      assert.equal(response.status, 200);
      const deadline = Date.now() + 2000;
      while ((!stream.events.some((event) => event.type === 'config' && event.data.mode === 'mock')
        || !stream.events.some((event) => event.type === 'config' && event.data.sample === 'large')) && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      assert.ok(stream.events.some((event) => event.type === 'config' && event.data.mode === 'mock'), 'the switch announces its new mode to already-connected SSE clients');
      assert.ok(stream.events.some((event) => event.type === 'config' && event.data.sample === 'large'), 'the new mode emits relay events on the already-connected SSE client');
      assert.deepEqual(await (await fetch(`${url}/api/gateway/trace`)).json(), { action: null, exchanges: [] });
    } finally {
      stream.request.destroy();
      stream.response.destroy();
    }
  });
});
