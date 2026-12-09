import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import ShellBar from './components/shared/InspectorShell';
import SheetNavigation from './components/SheetNavigation';
import InspectorTabs from './components/shared/InspectorTabs';
import TopMenu, { applyFontSize } from './top-menu/TopMenu';
import ModeModal from './mode-modal/ModeModal';
import AgentRunTab from './AgentRunTab';
import HelpDialog from './help-dialog/HelpDialog';
import { HELP_SECTIONS } from './helpContent';
import RunObs from './components/RunObs';
import VerifyMark from './components/VerifyMark.jsx';
import { useThemeOptional } from './context/ThemeContext';
import FlowDiagram from './components/FlowDiagram';
import TalkTrackPanel from './components/TalkTrackPanel';
import CatalogPanel, { CATALOG_TABS, itemId } from './components/CatalogPanel';
import CatalogBar from './components/CatalogBar';
import { HiddenNotice, PromptDetail, ResourceDetail, TemplateDetail, ToolDetails, ToolSchema } from './components/ItemDetail';
import { fromDoorCounts, summarise } from './lib/catalog';
import Json from './components/JsonPane';
import TracePanel from './components/TracePanel';
import { api } from './lib/api';

const OUTPUT_TABS = [
  { key: 'response', label: 'Response' },
  { key: 'request', label: 'Request' },
  { key: 'log', label: 'Relay log' },
  { key: 'trace', label: 'Trace' },
  { key: 'obs', label: 'Layers' },
  { key: 'flow', label: 'Flow' },
  { key: 'talk', label: 'Talk track' },
];

// The parts of each JSON pane a reader looks for first (JsonPane `hot`): what was called and whether it failed,
// and for a relay event which step it was and which way it went.
const RPC_HOT = ['method', 'name', 'uri', 'isError', 'code', 'message'];
const RELAY_HOT = ['phase', 'direction', 'method', 'status'];


function coerceParam(raw, type) {
  if (raw === '') return undefined;
  if (type === 'number' || type === 'integer') {
    const n = Number(raw);
    return Number.isNaN(n) ? raw : n;
  }
  if (type === 'boolean') return raw === 'true' || raw === '1';
  if (type === 'object' || type === 'array') {
    try { return JSON.parse(raw); } catch { return raw; }
  }
  return raw;
}

function readAndClearReturnPage() {
  try {
    const saved = JSON.parse(sessionStorage.getItem('ai-gateway-client-page') || 'null');
    sessionStorage.removeItem('ai-gateway-client-page');
    return saved?.page === 'agent' && Date.now() - saved.at < 10 * 60 * 1000 ? 'agent' : null;
  } catch {
    return null;
  }
}

function readAndClearAuthResult() {
  const params = new URLSearchParams(window.location.search);
  const auth = params.get('auth');
  const reason = params.get('reason');
  if (!auth) return null;
  window.history.replaceState({}, '', window.location.pathname);
  return { auth, reason };
}

export default function App() {
  const [state, setState] = useState(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [shelfUrl, setShelfUrl] = useState(null);
  useEffect(() => { api.get('/api/shelf').then(({ ok, data }) => { if (ok) setShelfUrl(data?.shelfUrl || null); }); }, []);
  const [pageTab, setPageTab] = useState(() => readAndClearReturnPage() || 'inspector');
  const [fontSize, setFontSize] = useState('M');
  const [headerMode, setHeaderMode] = useState(null);
  const [present, setPresent] = useState(false);
  useEffect(() => applyFontSize(fontSize), [fontSize]);
  useEffect(() => {
    document.body.classList.toggle('is-presenting', present);
    document.querySelector('.inspector-shell-topbar')?.setAttribute('data-present', String(present));
    return () => document.body.classList.remove('is-presenting');
  }, [present]);
  useEffect(() => {
    const key = (event) => {
      if (typeof event.key === 'string' && event.key.toLowerCase() === 'p' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.target.closest?.('[role="dialog"]')) {
        if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName)) { event.preventDefault(); setPresent((value) => !value); }
      }
      if (event.key === 'Escape') setPresent(false);
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, []);
  const [banner, setBanner] = useState(null);
  const [doorUrlInput, setDoorUrlInput] = useState('');
  const [events, setEvents] = useState([]);
  const [showConsoleForm, setShowConsoleForm] = useState(false);
  const [consoleToken, setConsoleToken] = useState('');
  const [probeResults, setProbeResults] = useState(null);
  const [modeConfirm, setModeConfirm] = useState(false);
  const { theme, setTheme } = useThemeOptional();

  // What the server offers on the active door, loaded from /catalog.
  const [catalog, setCatalog] = useState(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState(null);
  const [tab, setTab] = useState('tools');
  const [selected, setSelected] = useState(null);
  // Mock samples (mock mode only) and what each door was last seen to serve (for the comparison).
  const [mockSamples, setMockSamples] = useState(null);
  const [sampleBusy, setSampleBusy] = useState(false);
  const [doorSummaries, setDoorSummaries] = useState({});
  const [hiddenSeen, setHiddenSeen] = useState({ tools: [], resources: [], prompts: [] });
  const [paramValues, setParamValues] = useState({});
  const [busy, setBusy] = useState(false);
  const [lastInvoke, setLastInvoke] = useState(null);
  const [lastTiming, setLastTiming] = useState(null);
  const [outputTab, setOutputTab] = useState('response');
  // Bumped after every action that talks to a door, so the What Privilege did tab reloads the newest exchanges.
  const [traceRev, setTraceRev] = useState(0);
  const [agentTraceRev, setAgentTraceRev] = useState(0);
  const [runOwnsCatalog, setRunOwnsCatalog] = useState(false);
  const [obsRun, setObsRun] = useState(null);
  // Every user action shares one ordering policy. Only the newest started action may finish into Layers;
  // late responses retain their own result trace for that action but cannot replace another action's evidence.
  const runAction = useRef({ revision: 0, pending: 0, runId: null });
  const traceRevision = useRef(traceRev);
  traceRevision.current = traceRev;
  const beginRunAction = useCallback(() => {
    const current = runAction.current;
    current.revision += 1;
    current.pending += 1;
    setObsRun(null);
    return current.revision;
  }, []);
  const finishRunAction = useCallback((revision, runId) => {
    const current = runAction.current;
    if (revision !== current?.revision) return false;
    current.pending = Math.max(0, current.pending - 1);
    if (runId) {
      current.runId = runId;
      setObsRun(runId);
    }
    return true;
  }, []);
  const clearRunEvidence = useCallback(() => {
    runAction.current = { revision: runAction.current.revision + 1, pending: 0, runId: null };
    setObsRun(null);
  }, []);
  const acceptTraceRun = useCallback((runId, revision) => {
    const current = runAction.current;
    if (!runId || revision !== traceRevision.current || current.pending > 0 || current.runId !== runId) return;
    setObsRun(runId);
  }, []);
  useEffect(() => { setTraceRev((n) => n + 1); }, [lastInvoke, lastTiming, probeResults]);

  const [rawMethod, setRawMethod] = useState('resources/list');
  const [rawParams, setRawParams] = useState('{}');

  const loadState = useCallback(async () => {
    const { data } = await api.get('/api/gateway/state');
    setState(data);
    setDoorUrlInput(data?.config?.mcpUrl || '');
    if (data?.mockSample) {
      const samples = await api.get('/api/gateway/mock/sample');
      setMockSamples(samples.ok ? samples.data.samples : null);
    } else {
      setMockSamples(null);
    }
    return data;
  }, []);

  const clearCatalog = useCallback(() => {
    clearRunEvidence();
    setCatalog(null);
    setCatalogError(null);
    setSelected(null);
    setLastInvoke(null);
  }, [clearRunEvidence]);

  // Loads tools, resources, templates and prompts for the door the caller says is active.
  const loadCatalog = useCallback(async (door, { refreshAgent = false } = {}) => {
    const action = beginRunAction();
    setCatalogLoading(true);
    setCatalogError(null);
    const { data, ok, obsRun: runId } = await api.get('/api/gateway/catalog');
    finishRunAction(action, runId);
    setCatalogLoading(false);
    if (!ok) {
      const error = data?.error || 'Failed to load.';
      setCatalog(null);
      setCatalogError(error);
      setTraceRev((n) => n + 1);
      if (refreshAgent) {
        setBanner({ message: error });
        setAgentTraceRev((n) => n + 1);
      }
      return { ok: false, error };
    }
    setCatalog(data);
    setDoorSummaries((prev) => ({ ...prev, [door]: summarise(data) }));
    if (door === 'privilege') {
      const names = (key) => (data.lists?.[key]?.hidden || []).map((h) => h.name || h.uri);
      setHiddenSeen({ tools: names('tools'), resources: names('resources'), prompts: names('prompts') });
    }
    // The Inspector always follows the latest catalog outcome. An explicit Run
    // owns its own read; an initial/OAuth-return load refreshes after the action
    // settles so its first (possibly in-flight) read cannot leave Agent run empty.
    setTraceRev((n) => n + 1);
    if (refreshAgent) setAgentTraceRev((n) => n + 1);
    return { ok: true };
  }, [beginRunAction, finishRunAction]);

  useEffect(() => {
    (async () => {
      const result = readAndClearAuthResult();
      const data = await loadState();
      if (result?.auth === 'success') {
        setBanner(null);
        if (data?.oauth?.authenticated) loadCatalog(data.gatewayMode, { refreshAgent: true });
      } else if (result?.auth === 'error') {
        setBanner({ message: `Sign-in failed: ${result.reason || 'unknown error'}` });
      } else if (data?.oauth?.authenticated) {
        loadCatalog(data.gatewayMode, { refreshAgent: true });
      }
    })();
  }, [loadState, loadCatalog]);

  useEffect(() => {
    api.get('/api/gateway/mode').then(({ ok, data }) => { if (ok) setHeaderMode(data); });
  }, [state?.mode?.current]);

  useEffect(() => {
    const es = new EventSource('/api/gateway/events');
    es.onmessage = () => {};
    ['oauth', 'relay', 'mcp', 'config', 'subscription', 'error'].forEach((type) => {
      es.addEventListener(type, (e) => {
        let payload = {};
        try { payload = JSON.parse(e.data); } catch { /* ignore */ }
        setEvents((prev) => [...prev.slice(-199), { type, ...payload }]);
      });
    });
    return () => es.close();
  }, []);

  const switchMode = useCallback(async (mode, url) => {
    const { ok, data } = await api.post('/api/gateway/config', { gatewayMode: mode, mcpUrl: url });
    if (!ok) { setBanner({ message: data?.error || 'Door change refused.' }); return; }
    clearRunEvidence();
    setState((prev) => ({ ...prev, gatewayMode: data.gatewayMode, config: data.config, gatewayConfigs: data.gatewayConfigs, oauth: { ...prev.oauth, authenticated: data.oauth.authenticated } }));
    setDoorUrlInput(data.config.mcpUrl || '');
    clearCatalog();
    if (data.oauth.authenticated) loadCatalog(data.gatewayMode);
  }, [loadCatalog, clearCatalog, clearRunEvidence]);

  const signIn = useCallback(async () => {
    if (doorUrlInput !== state?.config?.mcpUrl) {
      await api.post('/api/gateway/config', { gatewayMode: state.gatewayMode, mcpUrl: doorUrlInput });
    }
    // A proxied lab's root is its /<lab>/ path, not the shared shelf at /.
    // The server's existing sanitizer keeps this a local path without a query or hash.
    const { data, ok } = await api.post('/api/gateway/auth/start', { returnTo: window.location.pathname || '/' });
    if (!ok) { setBanner({ message: data?.error || 'Failed to start sign-in.' }); return null; }
    // An open Direct-mode server has no OAuth: nothing to sign in to, and no redirect reloads the page,
    // so refresh the state and list the tools here.
    if (data.open) {
      const next = await loadState();
      if (next?.oauth?.authenticated) return loadCatalog(next.gatewayMode);
      return true;
    }
    // The gateway sanitizer deliberately removes URL hashes. Keep the selected lab view only in this tab,
    // only for this short-lived OAuth round trip, without adding it to the server's redirect state.
    if (pageTab === 'agent') {
      try { sessionStorage.setItem('ai-gateway-client-page', JSON.stringify({ page: 'agent', at: Date.now() })); } catch { /* Sign-in still proceeds. */ }
    }
    window.location.href = data.authUrl;
    return null;
  }, [doorUrlInput, state, loadState, loadCatalog, pageTab]);

  const signOut = useCallback(async () => {
    clearRunEvidence();
    await api.post('/api/gateway/auth/logout');
    await loadState();
    clearCatalog();
  }, [loadState, clearCatalog, clearRunEvidence]);

  // Reset (rule 3): the server drops every relay session and its OAuth state; the shell reloads what it shows.
  const reset = useCallback(async () => {
    clearRunEvidence();
    const { ok, data } = await api.post('/api/reset');
    setBanner(ok ? { message: 'Reset: the relay is cleared — sessions, tokens and the relay log start over.' } : { message: data?.message || 'Reset failed.' });
    await loadState();
    clearCatalog();
    setTraceRev((n) => n + 1);
    setAgentTraceRev((n) => n + 1);
  }, [loadState, clearCatalog, clearRunEvidence]);

  // The catalog item the user picked, and the tool the existing argument form is built from.
  const selectedItem = useMemo(() => {
    if (!selected || !catalog) return null;
    const spec = CATALOG_TABS.find((t) => t.key === selected.kind);
    const pool = selected.hidden ? (catalog.lists?.[spec.listKey]?.hidden || []) : (catalog[spec.listKey] || []);
    return pool.find((item) => itemId(selected.kind, item) === selected.id) || null;
  }, [selected, catalog]);
  const selectedTool = selected?.kind === 'tools' && !selected.hidden ? selectedItem : null;

  const selectItem = useCallback((next) => {
    // On a phone the columns stack, so bring the detail into view.
    if (window.matchMedia('(max-width: 900px)').matches) {
      setTimeout(() => document.querySelector('.inspector-shell-col-middle')?.scrollIntoView({ block: 'start' }), 0);
    }
    setSelected(next);
    setParamValues({});
    setLastInvoke(null);
    setLastTiming(null);
  }, []);

  const recordResponse = useCallback((data, ok, ms, runId, action) => {
    const ownsLayers = finishRunAction(action, runId);
    setLastInvoke(data);
    setLastTiming({ ms, error: !ok });
    if (ownsLayers) setOutputTab('response');
  }, [finishRunAction]);

  const changeSample = useCallback(async (id) => {
    setSampleBusy(true);
    const { ok, data } = await api.put('/api/gateway/mock/sample', { sample: id });
    setSampleBusy(false);
    if (!ok) { setBanner({ message: data?.message || 'Could not switch sample.' }); return; }
    clearCatalog();
    setDoorSummaries({});
    setHiddenSeen({ tools: [], resources: [], prompts: [] });
    const fresh = await loadState();
    if (fresh?.oauth?.authenticated) loadCatalog(fresh.gatewayMode);
  }, [clearCatalog, loadState, loadCatalog]);

  const schemaProps = useMemo(() => selectedTool?.inputSchema?.properties || {}, [selectedTool]);
  const requiredParams = useMemo(() => new Set(selectedTool?.inputSchema?.required || []), [selectedTool]);

  const handleExecute = useCallback(async () => {
    if (!selectedTool) return;
    const missing = [...requiredParams].filter((k) => !String(paramValues[k] ?? '').trim());
    if (missing.length) { setBanner({ message: `Required: ${missing.join(', ')}` }); return; }
    const params = {};
    for (const [key, schema] of Object.entries(schemaProps)) {
      const coerced = coerceParam(paramValues[key] ?? '', schema?.type);
      if (coerced !== undefined) params[key] = coerced;
    }
    const action = beginRunAction();
    setBusy(true);
    const t0 = Date.now();
    const { data, ok, obsRun: runId } = await api.post('/api/gateway/tools/call', { name: selectedTool.name, arguments: params });
    const ownsLayers = finishRunAction(action, runId);
    setBusy(false);
    setLastInvoke(data);
    setLastTiming({ ms: Date.now() - t0, error: !ok });
    if (ownsLayers) setOutputTab('response');
    if (!ok) setBanner({ message: data?.error || 'Tool call failed.' });
  }, [selectedTool, paramValues, schemaProps, requiredParams, beginRunAction, finishRunAction]);

  const sendRaw = useCallback(async () => {
    let params;
    try { params = JSON.parse(rawParams || '{}'); } catch { setBanner({ message: 'Params must be valid JSON.' }); return; }
    const action = beginRunAction();
    setBusy(true);
    const t0 = Date.now();
    const { data, ok, obsRun: runId } = await api.post('/api/gateway/request', { method: rawMethod, params });
    const ownsLayers = finishRunAction(action, runId);
    setBusy(false);
    setLastInvoke(data);
    setLastTiming({ ms: Date.now() - t0, error: !ok });
    if (ownsLayers) setOutputTab('response');
    if (!ok) setBanner({ message: data?.error || 'Request failed.' });
  }, [rawMethod, rawParams, beginRunAction, finishRunAction]);

  const runProbe = useCallback(async () => {
    const urls = (state?.presets || []).map((p) => p.url).filter((u) => u && u !== state?.config?.mcpUrl);
    if (urls.length === 0) return;
    const action = beginRunAction();
    const { data, obsRun: runId } = await api.post('/api/gateway/doors/probe', { urls });
    finishRunAction(action, runId);
    setProbeResults(data?.results || []);
  }, [state, beginRunAction, finishRunAction]);

  const changeMode = useCallback(async (next, confirm = false) => {
    // Rule 19: the shared /api/mode endpoint (the older PUT /api/gateway/mode stays for the confirm flow).
    const { ok, data } = await api.post('/api/mode', { source: next === 'real' || next === 'live' ? 'real' : 'mock' });
    if (!ok) {
      if (data?.error === 'conflict' || data?.error === 'confirm_required') { setModeConfirm(true); return; }
      setBanner({ message: data?.message || 'Mode change refused.' });
      return;
    }
    clearRunEvidence();
    setModeConfirm(false);
    setEvents([]);
    setLastInvoke(null);
    clearCatalog();
    setDoorSummaries({});
    setHiddenSeen({ tools: [], resources: [], prompts: [] });
    await loadState();
    setTraceRev((n) => n + 1);
    setAgentTraceRev((n) => n + 1);
  }, [loadState, clearCatalog, clearRunEvidence]);

  const connectConsole = useCallback(async () => {
    const { data, ok } = await api.post('/api/gateway/console/connect', { authToken: consoleToken });
    if (!ok) { setBanner({ message: data?.error || 'Console connect failed.' }); return; }
    setShowConsoleForm(false);
    setConsoleToken('');
    await loadState();
  }, [consoleToken, loadState]);

  const outputValue = useMemo(() => {
    if (outputTab === 'log') return null;
    if (outputTab === 'response') return lastInvoke ?? null;
    if (outputTab === 'request') {
      if (selectedTool) return { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: selectedTool.name, arguments: paramValues } };
      if (selectedItem && !selected.hidden && selected.kind === 'resources') return { jsonrpc: '2.0', id: 1, method: 'resources/read', params: { uri: selectedItem.uri } };
      if (selectedItem && !selected.hidden && selected.kind === 'prompts') return { jsonrpc: '2.0', id: 1, method: 'prompts/get', params: { name: selectedItem.name } };
      let params = {};
      try { params = JSON.parse(rawParams || '{}'); } catch { /* shown as empty until the JSON is valid */ }
      return { jsonrpc: '2.0', id: 1, method: rawMethod, params };
    }
    return null;
  }, [outputTab, lastInvoke, selectedTool, selectedItem, selected, paramValues, rawMethod, rawParams]);

  // Items the Privilege door hides, so the Direct door can mark them. In mock mode the sample says
  // which they are; in live mode it is what a Privilege load reported earlier in this session.
  const knownHidden = useMemo(() => {
    const active = mockSamples?.find((smp) => smp.id === state?.mockSample);
    const source = active ? active.hidden : hiddenSeen;
    return {
      tools: new Set(source?.tools || []),
      resources: new Set(source?.resources || []),
      prompts: new Set(source?.prompts || []),
    };
  }, [mockSamples, state, hiddenSeen]);

  if (!state) return <div style={{ padding: 20 }}>Loading…</div>;

  const isMock = state.mode?.current !== 'live';
  const doorLabel = state.gatewayMode === 'privilege' ? 'Privilege — straight at the Agent Privilege' : 'Direct — no Privilege in the path';

  const gatewayMode = state.gatewayMode;
  const doorName = gatewayMode === 'privilege' ? 'Privilege' : 'Direct';
  const otherMode = gatewayMode === 'privilege' ? 'direct' : 'privilege';
  const otherName = otherMode === 'privilege' ? 'Privilege' : 'Direct';
  const summary = catalog ? summarise(catalog) : null;
  let otherSummary = null;
  const activeSample = mockSamples?.find((smp) => smp.id === state.mockSample);
  if (activeSample) {
    const hiddenAnywhere = activeSample.counts.privilege.hiddenTools + activeSample.counts.privilege.hiddenResources + activeSample.counts.privilege.hiddenPrompts > 0;
    if (hiddenAnywhere) otherSummary = fromDoorCounts(activeSample.counts[otherMode]);
  } else if (doorSummaries[otherMode] && summary && JSON.stringify(doorSummaries[otherMode]) !== JSON.stringify(summary)) {
    otherSummary = doorSummaries[otherMode];
  }
  const directPreset = (state.presets || []).find((p) => p.mode === 'direct');

  const pageNotices = (
    <>
      {modeConfirm && (
        <div className="page-notice">
          Switch to Live? It contacts the gateway URL you enter and the sign-in server it advertises, with real sign-in.
          <button type="button" className="btn" onClick={() => changeMode('live', true)}>Switch to live</button>
          <button type="button" className="btn" onClick={() => setModeConfirm(false)}>Stay in mock</button>
        </div>
      )}
      {banner && (
        <div className="page-notice">
          {banner.message}
          <button type="button" className="btn" onClick={() => setBanner(null)}>Dismiss</button>
        </div>
      )}
    </>
  );

  const toolsBanner = (
    <>
  <div className="source-bar">
    <select
      aria-label="MCP server preset"
      value={`${state.gatewayMode}::${state.config.mcpUrl || ''}`}
      onChange={(e) => {
        const [mode, url] = e.target.value.split('::');
        switchMode(mode, url);
      }}
    >
      {(state.presets || []).map((p) => (
        <option key={`${p.mode}::${p.url}`} value={`${p.mode}::${p.url}`}>{p.label}</option>
      ))}
      {!(state.presets || []).some((p) => p.url === doorUrlInput) && doorUrlInput && (
        <option value={`${state.gatewayMode}::${doorUrlInput}`}>Custom — {doorUrlInput}</option>
      )}
    </select>
    <input className="wide" value={doorUrlInput} onChange={(e) => setDoorUrlInput(e.target.value)} placeholder="MCP server URL" aria-label="MCP server URL" />
    {doorUrlInput !== state.config.mcpUrl && (
      <button type="button" className="btn" onClick={() => switchMode(state.gatewayMode, doorUrlInput)}>Use this URL</button>
    )}
    {state.oauth.authenticated ? (
      <button type="button" className="btn btn--danger" onClick={signOut}>Sign out</button>
    ) : (
      <button type="button" className="btn" onClick={signIn}>Sign in</button>
    )}
    <button type="button" className="btn" onClick={() => loadCatalog(gatewayMode)} disabled={!state.oauth.authenticated || catalogLoading}>Refresh</button>
    <button type="button" className="btn" onClick={runProbe} disabled={!state.oauth.authenticated}>Probe other doors</button>
    {!isMock && <button type="button" className="btn" onClick={() => setShowConsoleForm((v) => !v)}>Connect Privilege console</button>}
  </div>
  <CatalogBar
    mockSamples={mockSamples}
    activeSample={state.mockSample}
    onSample={changeSample}
    busy={sampleBusy}
    doorLabel={doorName}
    summary={summary}
    otherLabel={otherName}
    otherSummary={otherSummary}
  />
  {showConsoleForm && (
    <div className="add-server-form">
      <input className="wide" type="password" placeholder="Paste the console's auth_token cookie value" value={consoleToken} onChange={(e) => setConsoleToken(e.target.value)} aria-label="Privilege console auth_token cookie value" />
      <button type="button" className="btn" onClick={connectConsole}>Connect</button>
      <button type="button" className="btn" onClick={() => setShowConsoleForm(false)}>Cancel</button>
    </div>
  )}
  {probeResults && (
    <div className="page-notice">
      Probe: {probeResults.map((r) => `${new URL(r.url).pathname.split('/')[1]} → ${r.ok ? `${r.tools} tools` : `denied (${r.status})`}`).join(' · ')}
      <button type="button" className="btn" onClick={() => setProbeResults(null)}>Dismiss</button>
    </div>
  )}

    </>
  );

  const left = (
    <CatalogPanel
      tab={tab}
      onTab={setTab}
      catalog={catalog}
      authed={state.oauth.authenticated}
      loading={catalogLoading}
      loadError={catalogError}
      onRetry={() => loadCatalog(gatewayMode)}
      selected={selected}
      onSelect={selectItem}
      knownHidden={knownHidden}
    />
  );

  const rawForm = (
    <>
      <h2>Raw MCP request</h2>
      <p className="tool-form__desc">For anything that isn't tools/call, such as completion or tasks. Pick an item on the left to use it directly.</p>
      <label className="tool-form__field">
        <span>method</span>
        <input value={rawMethod} onChange={(e) => setRawMethod(e.target.value)} placeholder="resources/list" />
      </label>
      <label className="tool-form__field">
        <span>params (JSON)</span>
        <textarea rows={5} value={rawParams} onChange={(e) => setRawParams(e.target.value)} />
      </label>
      <button type="button" className="btn btn--primary" onClick={sendRaw} disabled={busy || !state.oauth.authenticated}>{busy ? 'Sending…' : 'Send'}</button>
    </>
  );

  let detail = null;
  if (selected && selectedItem) {
    const kindWord = { tools: 'tool', resources: 'resource', templates: 'template', prompts: 'prompt' }[selected.kind];
    if (selected.hidden) {
      detail = (
        <HiddenNotice
          key={`hidden:${selected.id}`}
          kind={kindWord}
          item={selectedItem}
          canUseDirect={gatewayMode === 'privilege' && Boolean(directPreset)}
          onUseDirect={() => switchMode('direct', directPreset.url)}
        />
      );
    } else if (selected.kind === 'tools') {
      detail = (
        <div key={`tool:${selected.id}`} className="item-detail">
          <h2 className="item-detail__title">{selectedItem.name}</h2>
          <ToolDetails tool={selectedItem} hiddenOnPrivilege={knownHidden.tools.has(selectedItem.name)} />
          {Object.entries(schemaProps).map(([key, schema]) => (
            <label key={key} className="tool-form__field">
              <span>{key}{requiredParams.has(key) ? ' *' : ''}{schema?.type ? ` (${schema.type})` : ''}</span>
              <input value={paramValues[key] ?? ''} placeholder={schema?.description || ''} onChange={(e) => setParamValues((p) => ({ ...p, [key]: e.target.value }))} />
            </label>
          ))}
          <button type="button" className="btn" onClick={handleExecute} disabled={busy}>{busy ? 'Running…' : 'Execute'}</button>
          <ToolSchema tool={selectedItem} />
        </div>
      );
    } else if (selected.kind === 'resources') {
      detail = <ResourceDetail key={`resource:${selected.id}`} resource={selectedItem} onResponse={recordResponse} onRunStart={beginRunAction} />;
    } else if (selected.kind === 'templates') {
      detail = <TemplateDetail key={`template:${selected.id}`} template={selectedItem} onResponse={recordResponse} onRunStart={beginRunAction} />;
    } else if (selected.kind === 'prompts') {
      detail = <PromptDetail key={`prompt:${selected.id}`} prompt={selectedItem} onResponse={recordResponse} onRunStart={beginRunAction} />;
    }
  }

  const middle = (
    <div className="tool-form">
      {detail ? (
        <>
          <button type="button" className="item-detail__close" onClick={() => setSelected(null)}>Back to raw request</button>
          {detail}
        </>
      ) : rawForm}
    </div>
  );

  const right = (
    <div className="tool-output">
      <InspectorTabs tabs={OUTPUT_TABS} activeKey={outputTab} onChange={setOutputTab} />
      {outputTab === 'talk' ? (
        <TalkTrackPanel />
      ) : outputTab === 'obs' ? (
        <RunObs runId={obsRun} source={isMock ? 'mock' : 'real'} />
      ) : outputTab === 'flow' ? (
        <FlowDiagram name="auth-code-pkce" />
      ) : outputTab === 'trace' ? (
        <TracePanel source={isMock ? 'mock' : 'real'} refreshKey={traceRev} onRun={acceptTraceRun} />
      ) : outputTab === 'log' ? (
        <div className="relay-log">
          {events.length === 0 && <div className="tool-tree__empty">No relay activity yet.</div>}
          {events.slice().reverse().map((ev, i) => (
            <div key={i} className={`relay-log__row relay-log__row--${ev.type}`}>
              <span className="relay-log__type">{ev.type}{ev.phase ? `:${ev.phase}` : ''}</span>
              <Json value={ev} label={`Relay event ${ev.type}`} hot={RELAY_HOT} />
            </div>
          ))}
        </div>
      ) : (
        outputValue === null || outputValue === undefined
          ? <pre className="tool-output__json">—</pre>
          : <Json value={outputValue} label={outputTab === 'request' ? 'Request' : 'Response'} testId="tool-output" hot={RPC_HOT} />
      )}
      {lastTiming && (outputTab === 'response' || outputTab === 'request') && (
        <div className={lastTiming.error ? 'tool-output__timing tool-output__timing--error' : 'tool-output__timing'}>
          {lastTiming.error ? 'Failed' : 'OK'} in {lastTiming.ms}ms
        </div>
      )}
    </div>
  );

  const navigation = <>
    <button type="button" aria-current={pageTab === 'agent' ? 'page' : undefined} onClick={() => setPageTab('agent')}>Agent run</button>
    <button type="button" aria-current={pageTab === 'inspector' ? 'page' : undefined} onClick={() => setPageTab('inspector')}>Tools</button>
  </>;

  return (
    <>
    <ModeModal mode={isMock ? 'mock' : 'real'} storageKey="ai-gateway-client-mode" lines={{
      mock: 'Sign-in, the gateway and tool results are simulated locally. No sign-in, gateway or tool traffic leaves this server; the page may load its fonts from Google Fonts.',
      real: `Requests go to the gateway URL ${state.config.mcpUrl || 'you enter'} and to the sign-in server that gateway advertises. Sign-in and tool calls are real.`,
    }} />
    <ShellBar
      title="Agent Privilege Client"
      statusOn={state.oauth.authenticated}
      statusText={doorLabel}
      actions={
        <TopMenu
          mode={{ value: isMock ? 'mock' : 'real', realAvailable: headerMode?.realAvailable === true, realHint: 'Real needs a configured gateway host. Mock keeps working.', onChange: (m) => changeMode(m === 'real' ? 'live' : m) }}
          theme={{ value: theme, onChange: setTheme }}
          fontSize={{ value: fontSize, onChange: setFontSize }}
          present={{ active: present, onToggle: () => setPresent((value) => !value) }}
          shelfUrl={shelfUrl}
          extra={<VerifyMark id="ai-gateway-client" />}
          talkTrack={{ active: pageTab === 'inspector' ? outputTab === 'talk' : false, onToggle: () => { setPageTab('inspector'); setOutputTab('talk'); } }}
          help={{ onClick: () => setHelpOpen(true), title: 'What this lab is, and what is simulated' }}
          version={headerMode?.version || null}
          onReset={reset}
        >
          <SheetNavigation sheetOnly>{navigation}</SheetNavigation>
        </TopMenu>
      }
      left={pageTab === 'inspector' ? left : null}
      middle={pageTab === 'agent'
        ? <AgentRunTab authenticated={state.oauth.authenticated} busy={busy || catalogLoading} backgroundBusy={busy || (catalogLoading && !runOwnsCatalog)} refreshKey={agentTraceRev} source={isMock ? 'mock' : 'real'} onRun={async () => {
          setRunOwnsCatalog(true);
          let result;
          try {
            result = !state.oauth.authenticated ? await signIn() : await loadCatalog(gatewayMode);
          } finally {
            setRunOwnsCatalog(false);
          }
          if (result && typeof result === 'object') {
            if (!result.ok) setBanner({ message: result.error });
            return result.ok;
          }
          return result;
        }} />
        : middle}
      right={pageTab === 'inspector' ? right : null}
      banner={pageTab === 'inspector' ? <>{pageNotices}{toolsBanner}</> : pageNotices}
      hideThemeToggle
      navigation={navigation}
    />
    <HelpDialog isOpen={helpOpen} onClose={() => setHelpOpen(false)} sections={HELP_SECTIONS} docsUrl="https://github.com/curtismu7/ai-gateway-client-LAB#readme" />
    </>
  );
}
