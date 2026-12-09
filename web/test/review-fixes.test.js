import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

test('the vendored AgentColumn bytes match agent-run.sha256', () => {
  const dir = resolve(repo, 'web/src/agent-run');
  const pins = readFileSync(resolve(dir, 'agent-run.sha256'), 'utf8').split('\n')
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => line.trim().split(/\s+/));
  for (const [expected, file] of pins) {
    const actual = createHash('sha256').update(readFileSync(resolve(dir, file))).digest('hex');
    assert.equal(actual, expected, file);
  }
});

test('the lab-owned JsonPane stylesheet uses hairline vertical accent edges and stays pinned', () => {
  const css = readFileSync(resolve(repo, 'web/src/components/JsonPane.css'), 'utf8');
  const widths = [...css.matchAll(/border-(?:left|right):\s*(\d+)px\b/g)].map((match) => Number(match[1]));
  assert.ok(widths.length > 0, 'the static check must actually cover the lab-owned stylesheet');
  assert.ok(widths.every((width) => width <= 1), `vertical edge widths: ${widths.join(', ')}`);
  const expected = readFileSync(resolve(repo, 'web/src/components/JsonPane.css.sha256'), 'utf8').trim().split(/\s+/)[0];
  assert.equal(expected, 'cd1c492ae729cc398759847153fbd102a8344e7437b9711f53ebf38fd84d6468', 'the lab-owned JSON stylesheet pin is explicit');
  assert.equal(createHash('sha256').update(css).digest('hex'), expected);
});

test('README carries the complete Layers logging contract beside the converted output tabs', () => {
  const readme = readFileSync(resolve(repo, 'README.md'), 'utf8');
  const start = readme.indexOf('## What each layer logged for this run (rule 27)');
  const end = readme.indexOf('\n## Tests', start);
  const section = start >= 0 && end > start ? readme.slice(start, end) : '';
  for (const sentence of [
    'The **Layers** tab (beside Trace) shows the shared panel for one action: the decisions its gateway exchanges left, across the six layers. Rows are what the lab computed or received; nothing is read from a product log.',
    '- **Where the lines live.** The lab process\'s stdout: one line per decision, `<time> ai-gateway-client-lab decision step=... layer=... actor=... result=passed|stopped|unclear run=<id>`. Every value passes the masker and the line sanitiser; no field names a matcher word, an access token or a session id.',
    '- **What is a decision.** The access-token check and the grant check are the Authorize layer: a refused grant is a policy refusal, while a refused access-token check is a credential state and counts as information. The gateway\'s list filter (what it hid from this caller) is the Agent gateway layer; the MCP server\'s JSON-RPC answer is the Resource server row: information, never a second decision. In Mock the decisions are what the mock gateway computed (checked); in Real they are what the lab read from your gateway\'s answers (inferred or observed - a real gateway reports no per-check detail).',
    '- **The chain.** Person is the mock token\'s subject (decoded locally) or the workload token in live mode; Scopes are the token\'s scope claim. The lab has no OBO exchange in the gateway path, so the agent step is empty.',
    '- **No run, no record.** An action that made no gateway call recorded nothing. The lab keeps the last 12 runs; Reset clears them. The run id rides the answer in `X-Obs-Run` and in the trace answer\'s `obsRun`.',
  ]) assert.ok(section.includes(sentence), sentence.slice(0, 70));
});
