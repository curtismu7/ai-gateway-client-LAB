import React, { useEffect, useRef, useState } from 'react';
import SharedAgentColumn from './agent-run/AgentColumn.jsx';
import SharedEvidenceColumn from './agent-run/EvidenceColumn.jsx';
import AgentRunLayout from './agent-run/AgentRunLayout.jsx';
import useRevealedHops from './agent-run/useRevealedHops.js';
import { nowOf } from './agent-run/nowLine.js';
import { Json } from './components/JsonPane.jsx';
import { api } from './lib/api.js';

// This lab is a protocol runner, not a conversational agent (standard criterion 21). Run repeats the existing
// sign-in / catalog action, then every view reads the exchanges the server really recorded for that action.
const plainTitles = {
  initialize: 'Initialize the MCP session',
  'notifications/initialized': 'Confirm the MCP session',
  'tools/list': 'List available tools',
  'tools/call': 'Call the selected tool',
  'resources/list': 'List available resources',
  'resources/templates/list': 'List resource templates',
  'prompts/list': 'List available prompts',
  'resources/read': 'Read the selected resource',
  'prompts/get': 'Get the selected prompt',
};

export function agentHops(data = {}) {
  return ((data || {}).exchanges || []).map((exchange, index) => {
    const trace = exchange.trace || {};
    const status = trace.response?.status ?? exchange.status;
    const failure = trace.error || status == null || status >= 400 || trace.response?.body?.error;
    const tool = trace.request?.body?.params?.name || trace.request?.body?.method;
    return {
      n: index + 1,
      from: 'browser',
      to: exchange.door === 'direct' ? 'mcp' : 'privilege',
      title: plainTitles[trace.request?.body?.method] || exchange.title || 'Send the MCP request',
      summary: failure ? 'The request was refused or did not complete.' : 'The MCP server answered.',
      verdict: failure ? 'deny' : 'ok',
      kind: tool ? 'tool-dispatched' : undefined,
      tool,
      arguments: trace.request?.body?.params?.arguments,
      status: status == null || trace.error ? 'no-answer' : status,
      source: trace.source || 'mock',
      call: trace.request,
      response: trace.response,
      request: trace.request,
      outcome: failure ? 'DENY' : 'PERMIT',
      detail: { decisions: trace.decisions || [], record: trace.record || null },
      at: trace.at,
    };
  });
}

export default function AgentRunTab({ authenticated, busy, onRun, refreshKey, source }) {
  const [run, setRun] = useState(null);
  const [selected, setSelected] = useState(null);
  const [runKey, setRunKey] = useState('');
  const loadedKey = useRef(null);
  const hops = agentHops(run);
  const live = useRevealedHops({ hops, runKey, holds: 'terminal' });
  useEffect(() => {
    const request = {};
    loadedKey.current = request;
    api.get('/api/gateway/trace').then(({ ok, data }) => {
      if (loadedKey.current !== request || !ok) return;
      setRun(data?.action ? data : null);
      setSelected(null);
      setRunKey(data?.action ? `${data.action.id}` : '');
    });
    return () => { loadedKey.current = null; };
  }, [refreshKey]);

  async function runNow() {
    const beforeRun = run?.action?.id ?? null;
    const request = {};
    loadedKey.current = request;
    setRun(null); setSelected(null);
    const result = await onRun();
    // A failed action can have recorded a new gateway refusal. A redirect or a
    // sign-in start failure has not; neither may restore the older action.
    if (result === null) return;
    const { ok, data } = await api.get('/api/gateway/trace');
    const nextId = data?.action?.id ?? null;
    // A Reset or mode change during this Run owns the newer trace read.
    if (loadedKey.current === request && ok && (result === true || nextId !== beforeRun)) {
      setRun(data?.action ? data : null); setSelected(null);
      setRunKey(data?.action ? `${data.action.id}` : '');
    }
  }
  const failed = hops.some((hop) => hop.verdict === 'deny');
  const agent = <SharedAgentColumn
    agent={{ initials: 'MCP', name: 'Gateway protocol runner', actingFor: source === 'mock' ? 'the simulated gateway' : 'the configured gateway' }}
    status={busy ? 'running' : run ? (failed ? 'refused' : 'done') : 'ready'}
    now={run ? nowOf(live) : null}
    starter={{ title: 'Run the OAuth-PKCE gateway flow', blurb: 'Sign in if needed, discover the selected door, then inspect its actual exchanges. No model or chat agent is called.' }}
    turns={run ? [{ id: runKey, text: failed ? 'The run completed with a refusal. Select a hop for the exact request and response.' : 'The gateway answered. Select a hop for the exact request and response.', outcome: failed ? 'DENY' : 'PERMIT' }] : []}
    composer={{ kind: 'run', onSubmit: runNow, running: busy, label: authenticated ? 'Refresh the gateway run' : 'Run the gateway flow', disabledReason: busy ? 'The current run is still in progress.' : undefined }}
  />;
  const evidence = <SharedEvidenceColumn hops={hops} shown={live.shown} started={Boolean(run)} selected={selected} onSelect={setSelected}
    onCloseDetail={() => setSelected(null)} decision={run && live.done ? { outcome: failed ? 'DENY' : 'PERMIT', text: failed ? 'At least one recorded exchange was refused or unanswered.' : 'Every recorded exchange answered successfully.' } : null}
    views={['sequence', 'reel', 'topology', 'tokens']} defaultView="sequence"
    JsonView={Json} working={busy || live.playing} onReplay={live.replay} onSkip={live.skip} runKey={runKey}
    saveTurns={run ? [{ id: runKey, text: 'Run the gateway flow', outcome: failed ? 'DENY' : 'PERMIT' }] : []}
    count={run ? `${live.shown.length} of ${hops.length} hops` : undefined} starterCast={['browser', 'privilege', 'mcp']}
    hint="Select a hop for its request, response and gateway decision." tokenKinds={['access_token', 'authorization']} />;
  return <AgentRunLayout agent={agent} evidence={evidence} />;
}
