import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const BASE = 'fffb39216a93b9a68b80820b47fb7702e3c3b69d';
export const CANONICAL_AGENT_COLUMN_SHA256 = 'f007101b17c70f6a6eab388ac6e8bf1c4d0afbe19ba82b529db5042240d5949b';
export const CANONICAL_EOF_DIAGNOSTIC = 'web/src/agent-run/AgentColumn.jsx:442: new blank line at EOF.';

/** Fail every whitespace diagnostic except the frozen canonical AgentColumn EOF blank line.
 * @param {{diff?: string, agentColumn?: Buffer, sha256?: (bytes: Buffer) => string}} input
 */
export function checkWhitespace({ diff, agentColumn, sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex') } = {}) {
  if (diff === undefined) {
    // Node runs the tests from web/, but git diagnostics must use the repository root's paths.
    process.chdir(fileURLToPath(new URL('../..', import.meta.url)));
    let exit = 0;
    try { diff = execFileSync('git', ['diff', '--check', BASE], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); }
    catch (error) { exit = error.status; diff = `${error.stdout || ''}${error.stderr || ''}`; }
    assert.ok(exit === 0 || exit === 2, `git diff --check could not run (exit ${exit})\n${diff}`);
  }
  if (agentColumn === undefined) agentColumn = readFileSync(new URL('../src/agent-run/AgentColumn.jsx', import.meta.url));
  const diagnostics = diff.split('\n').map((line) => line.trim()).filter(Boolean);
  const canonicalSha = sha256(agentColumn);
  if (diagnostics.includes(CANONICAL_EOF_DIAGNOSTIC)) {
    assert.equal(canonicalSha, CANONICAL_AGENT_COLUMN_SHA256, 'the EOF diagnostic is permitted only for the exact canonical AgentColumn bytes');
  }
  const unexpected = diagnostics.filter((line) => line !== CANONICAL_EOF_DIAGNOSTIC);
  assert.deepEqual(unexpected, [], `unexpected whitespace diagnostics:\n${unexpected.join('\n')}`);
  const canonical = diagnostics.includes(CANONICAL_EOF_DIAGNOSTIC);
  console.log(canonical
    ? 'WARN canonical-required AgentColumn EOF blank line; its exact SHA is pinned. Other whitespace errors=0 (1 scoped exception)'
    : 'Whitespace gate: no diagnostics.');
  return { canonical, unexpected };
}

test('only the exact canonical AgentColumn EOF diagnostic may be disclosed without failing', () => {
  const result = checkWhitespace({ diff: `${CANONICAL_EOF_DIAGNOSTIC}\n`, agentColumn: Buffer.alloc(0), sha256: () => CANONICAL_AGENT_COLUMN_SHA256 });
  assert.deepEqual(result, { canonical: true, unexpected: [] });
});

test('a different AgentColumn EOF diagnostic is a failure', () => {
  assert.throws(() => checkWhitespace({ diff: `${CANONICAL_EOF_DIAGNOSTIC}\n`, agentColumn: Buffer.from('changed') }), /exact canonical AgentColumn bytes/);
});

test('additional file and other whitespace diagnostics fail', () => {
  assert.throws(() => checkWhitespace({
    diff: `${CANONICAL_EOF_DIAGNOSTIC}\nREADME.md:12: trailing whitespace.\n`,
    agentColumn: Buffer.alloc(0), sha256: () => CANONICAL_AGENT_COLUMN_SHA256,
  }), /unexpected whitespace diagnostics:\nREADME.md:12: trailing whitespace\./);
});

test('the recorded-base worktree enforces every diagnostic except the pinned canonical EOF line', () => checkWhitespace());
