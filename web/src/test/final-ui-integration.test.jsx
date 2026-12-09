import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

const gatewayState = (authenticated) => ({ mode: { current: 'mock' }, gatewayMode: 'privilege', config: { mcpUrl: 'https://mock-gateway.invalid/opensearch' }, gatewayConfigs: {}, oauth: { authenticated }, presets: [], mockSample: 'standard' });

vi.mock('../lib/api', () => ({ api: {
  get: vi.fn(async (path) => path === '/api/gateway/mode'
    ? { ok: true, data: { mode: 'mock', source: 'mock', realAvailable: false, realHint: 'Owner-run only' } }
    : path === '/api/gateway/state'
    ? { ok: true, data: gatewayState(globalThis.__authenticated === true) }
    : path === '/api/shelf'
      ? { ok: true, data: { shelfUrl: 'https://local.ping-devops.com:8443/demo-shelf' } }
      : path === '/api/gateway/catalog'
        ? { ok: true, data: { tools: [], resources: [], resourceTemplates: [], prompts: [], lists: {} } }
      : { ok: true, data: { action: null, exchanges: [], obsRun: 'act-0001' } }),
  post: vi.fn(async () => ({ ok: true, data: {} })),
  put: vi.fn(), del: vi.fn(),
} }));

vi.mock('../top-menu/TopMenu.jsx', async () => {
  const actual = await vi.importActual('../top-menu/TopMenu.jsx');
  const TopMenu = actual.default;
  return { ...actual, default: (props) => { globalThis.__topMenuMode = props.mode; globalThis.__topMenuHelp = props.help; return <TopMenu {...props} />; } };
});

vi.mock('../components/TalkTrackPanel.jsx', () => ({ default: () => <div data-testid="talk-track-list">Run the gateway flow.</div> }));
vi.mock('../components/RunObs.jsx', () => ({ default: ({ runId, source }) => <div data-testid="run-obs">{`${runId || 'none'}:${source}`}</div> }));
vi.mock('../help-dialog/HelpDialog.jsx', () => ({ default: ({ isOpen, onClose }) => isOpen
  ? <div role="dialog" aria-label="Help"><button onClick={onClose}>Close help</button></div>
  : null }));

import App from '../App.jsx';
import { api } from '../lib/api.js';
import ModeModal from '../mode-modal/ModeModal.jsx';
import { ThemeProvider } from '../context/ThemeContext.jsx';

function resetBrowserUrl() {
  const url = new URL(window.location.href);
  if (url.origin === 'http://localhost:3000') window.history.replaceState({}, '', '/');
  else {
    delete window.location;
    window.location = new URL('http://localhost:3000/');
  }
}

function restoreHistoryOnFirstCleanup() {
  vi.spyOn(window.history, 'replaceState').mockImplementation((data, unused, url) => {
    window.history.replaceState.mockRestore();
    window.history.replaceState(data, unused, url);
  });
}

describe('final UI integration contract', () => {
  beforeEach(() => {
    sessionStorage.clear(); localStorage.clear(); window.__modeSeen = undefined;
    vi.clearAllMocks();
    vi.restoreAllMocks();
    api.get.mockImplementation(async (path) => path === '/api/gateway/mode'
      ? { ok: true, data: { mode: 'mock', source: 'mock', realAvailable: false, realHint: 'Owner-run only' } }
      : path === '/api/gateway/state'
      ? { ok: true, data: gatewayState(globalThis.__authenticated === true) }
      : path === '/api/shelf'
        ? { ok: true, data: { shelfUrl: 'https://local.ping-devops.com:8443/demo-shelf' } }
        : path === '/api/gateway/catalog'
          ? { ok: true, data: { tools: [], resources: [], resourceTemplates: [], prompts: [], lists: {} } }
          : { ok: true, data: { action: null, exchanges: [] } });
    api.post.mockResolvedValue({ ok: true, data: {} });
    resetBrowserUrl();
    globalThis.__authenticated = false;
    delete globalThis.__topMenuHelp;
    vi.stubGlobal('EventSource', class { close() {} addEventListener() {} });
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('has one shared View menu and no old bare controls or duplicate shell theme picker', async () => {
    render(<ThemeProvider><App /></ThemeProvider>);
    expect(await screen.findByTestId('mode-seg')).toBeInTheDocument();
    expect(document.querySelectorAll('.shell-bar')).toHaveLength(1);
    expect(document.querySelector('.shell-bar')).toHaveClass('inspector-shell-topbar');
    expect(screen.getByTestId('presenter')).toBeInTheDocument();
    expect(screen.queryByTestId('mode-select')).toBeNull();
    await waitFor(() => expect(globalThis.__topMenuMode).toMatchObject({ realAvailable: false }));
    expect(screen.queryByTestId('theme-select')).toBeNull();
    expect(screen.queryByLabelText('Switch this page between auto, light and dark')).toBeNull();
    expect(screen.queryByText(/Sign-in, the MCP gateway/)).toBeNull();
    expect(screen.getByRole('dialog')).toHaveTextContent('MOCK');
    expect(document.querySelector('.shell-nav button[aria-current="page"]')).toHaveAttribute('aria-current', 'page');
    fireEvent.click(document.querySelector('.shell-nav--desktop button'));
    await waitFor(() => expect(screen.getByTestId('evtab-sequence')).toHaveAttribute('aria-pressed', 'true'));
    // TopMenu repeats its children in its phone sheet. Only that copy invokes the canonical Menu close control.
    fireEvent.click(screen.getByTestId('menu-button'));
    expect(screen.getByTestId('menu-button')).toHaveAttribute('aria-expanded', 'true');
    expect(document.querySelector('.shell-bar .sheet .top-menu__sheet-nav')).not.toHaveAttribute('aria-hidden');
    const sheetNav = within(document.querySelector('.shell-bar .sheet .top-menu__sheet-nav'));
    expect(sheetNav.getByRole('button', { name: 'Agent run', exact: true })).toBeVisible();
    expect(sheetNav.getByRole('button', { name: 'Tools', exact: true })).toBeVisible();
    expect(sheetNav.getByRole('navigation', { name: 'Lab views', exact: true })).toBeInTheDocument();
    const menuClose = vi.spyOn(HTMLButtonElement.prototype, 'click').mockImplementation(function () {
      if (this.dataset.testid !== 'menu-button') HTMLElement.prototype.click.call(this);
    });
    fireEvent.click(document.querySelector('.shell-bar .sheet .top-menu__sheet-nav button'));
    expect(menuClose).toHaveBeenCalledTimes(1);
    menuClose.mockRestore();
    expect(screen.queryByTestId('evtab-flow')).toBeNull();
    await waitFor(() => expect(screen.getByTestId('shelf-link')).toHaveAttribute('href', 'https://local.ping-devops.com:8443/demo-shelf'));
    expect(document.querySelector('.inspector-shell-col-middle > .work')).toBeInTheDocument();
    expect(document.querySelector('main')).toHaveClass('inspector-shell-grid--single');
    expect(document.querySelector('.inspector-shell-col-left')).toBeNull();
    expect(document.querySelector('.inspector-shell-col-right')).toBeNull();
    fireEvent.click(screen.getByTestId('view-menu'));
    fireEvent.click(screen.getByTestId('view-theme-dark'));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    fireEvent.click(screen.getByTestId('view-pop').querySelector('[aria-label="A−, smaller text"]'));
    expect(document.documentElement.style.getPropertyValue('--fs')).toBe('14px');
    expect(readFileSync(resolve(repo, 'web/src/standalone-ui.css'), 'utf8')).toContain('--fs-sm: 0.875rem');
    expect(readFileSync(resolve(repo, 'web/src/App.css'), 'utf8')).toContain('--font-size-xs: var(--fs-sm)');
    expect(readFileSync(resolve(repo, 'web/src/App.css'), 'utf8')).not.toMatch(/border(?:-left|-right):\s*[2-9]px/);
    expect(readFileSync(resolve(repo, 'web/src/App.jsx'), 'utf8')).not.toMatch(/^\+/m);
  });

  it('retains main Layers and Help dialog features in the converted Agent-run shell', async () => {
    api.get.mockImplementation(async (path) => path === '/api/gateway/mode'
      ? { ok: true, data: { mode: 'mock', source: 'mock', realAvailable: false } }
      : path === '/api/gateway/state'
        ? { ok: true, data: gatewayState(false) }
        : path === '/api/shelf'
          ? { ok: true, data: { shelfUrl: 'https://local.ping-devops.com:8443/demo-shelf' } }
          : { ok: true, data: { action: null, exchanges: [], obsRun: 'act-0001' } });
    render(<ThemeProvider><App /></ThemeProvider>);
    await screen.findByTestId('mode-modal-ok');
    fireEvent.click(screen.getByTitle('What this lab is, and what is simulated'));
    expect(await screen.findByRole('dialog', { name: 'Help' })).toBeInTheDocument();
    expect(globalThis.__topMenuHelp.href).toBeUndefined();
    fireEvent.click(screen.getByRole('button', { name: 'Close help' }));
    fireEvent.click(document.querySelector('.shell-nav--desktop button'));
    await screen.findByTestId('evtab-sequence');
    fireEvent.click(document.querySelector('.shell-nav--desktop button:last-child'));
    fireEvent.click(screen.getByRole('button', { name: 'Trace' }));
    await screen.findByTestId('trace-panel');
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    expect(await screen.findByTestId('run-obs')).toHaveTextContent('none:mock');
    expect(screen.getByRole('button', { name: 'Flow' })).toBeInTheDocument();
  });

  it('ignores keyless shortcut events and keeps Help on the Guide item', async () => {
    render(<ThemeProvider><App /></ThemeProvider>);
    expect(await screen.findByTestId('help-link')).toBeInTheDocument();
    const errors = vi.fn();
    window.addEventListener('error', errors);
    fireEvent(document, new Event('keydown', { bubbles: true }));
    expect(errors).not.toHaveBeenCalled();
    window.removeEventListener('error', errors);
    expect(globalThis.__topMenuHelp.href).toBeUndefined();
    expect(globalThis.__topMenuHelp.onClick).toBeTypeOf('function');
  });

  it('never labels Live as Mock while the separate header metadata request is pending or failed', async () => {
    let finishHeader;
    api.get.mockImplementation(async (path) => {
      if (path === '/api/gateway/state') return { ok: true, data: { ...gatewayState(false), mode: { current: 'live' } } };
      if (path === '/api/gateway/mode') {
        if (!finishHeader) return new Promise((resolve) => { finishHeader = () => resolve({ ok: true, data: { realAvailable: true, version: '1.0.0' } }); });
        return { ok: false, data: null };
      }
      if (path === '/api/shelf') return { ok: true, data: {} };
      return { ok: true, data: { action: null, exchanges: [] } };
    });
    const page = render(<ThemeProvider><App /></ThemeProvider>);
    await waitFor(() => expect(screen.getByTestId('mode-real')).toHaveAttribute('aria-pressed', 'true'));
    expect(screen.getByRole('dialog')).toHaveTextContent('REAL');
    await act(async () => { finishHeader(); await Promise.resolve(); });
    await waitFor(() => expect(globalThis.__topMenuMode).toMatchObject({ value: 'real', realAvailable: true }));
    page.unmount();
    api.get.mockImplementation(async (path) => path === '/api/gateway/state'
      ? { ok: true, data: { ...gatewayState(false), mode: { current: 'live' } } }
      : path === '/api/gateway/mode' ? { ok: false, data: null }
        : path === '/api/shelf' ? { ok: true, data: {} }
          : { ok: true, data: { action: null, exchanges: [] } });
    render(<ThemeProvider><App /></ThemeProvider>);
    await waitFor(() => expect(screen.getByTestId('mode-real')).toHaveAttribute('aria-pressed', 'true'));
    expect(screen.getByTestId('mode-mock')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('mode-modal')).toHaveAttribute('data-mode', 'real');
  });

  it('reloads a partial Tools-owned catalog after returning to Agent run', async () => {
    globalThis.__authenticated = true;
    let finishCatalog;
    let complete = false;
    let refreshing = false;
    let finishSettledTrace;
    let settleTrace = false;
    const exchange = (step, status, error) => ({ step, title: `Recorded hop ${step}`, status, door: 'privilege', trace: { request: {}, response: { status, headers: {}, body: { error } }, decisions: [] } });
    api.get.mockImplementation(async (path) => {
      if (path === '/api/gateway/state') return { ok: true, data: gatewayState(true) };
      if (path === '/api/gateway/mode') return { ok: true, data: { mode: 'mock', source: 'mock', realAvailable: false } };
      if (path === '/api/shelf') return { ok: true, data: {} };
      if (path === '/api/gateway/catalog') {
        if (!refreshing) return { ok: true, data: { tools: [], resources: [], resourceTemplates: [], prompts: [], lists: {} } };
        return new Promise((resolve) => {
          finishCatalog = () => { complete = true; resolve({ ok: true, data: { tools: [], resources: [], resourceTemplates: [], prompts: [], lists: {} } }); };
        });
      }
      if (path === '/api/gateway/trace') {
        if (settleTrace) return new Promise((resolve) => {
          finishSettledTrace = () => resolve({ ok: true, data: { action: { id: 11, label: 'Catalog' }, exchanges: [exchange(1, 200, null), exchange(2, 403, 'late refusal')] } });
        });
        return { ok: true, data: { action: { id: 11, label: 'Catalog' }, exchanges: [exchange(1, 200, null)] } };
      }
      return { ok: true, data: {} };
    });
    render(<ThemeProvider><App /></ThemeProvider>);
    fireEvent.click(await screen.findByTestId('mode-modal-ok'));
    await screen.findByRole('button', { name: 'Refresh', exact: true });
    await screen.findByText('This server has no tools.');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled());
    refreshing = true;
    fireEvent.click(screen.getByRole('button', { name: 'Refresh', exact: true }));
    await waitFor(() => expect(finishCatalog).toBeTypeOf('function'));
    fireEvent.click(document.querySelector('.shell-nav--desktop button'));
    await waitFor(() => expect(screen.getByTestId('evidence-count')).toHaveTextContent('1 of 1 hops'));
    expect(screen.queryByTestId('verdict-banner')).toBeNull();
    expect(api.get.mock.calls.filter(([path]) => path === '/api/gateway/trace')).toHaveLength(1);
    settleTrace = true;
    await act(async () => { finishCatalog(); await Promise.resolve(); });
    await waitFor(() => expect(finishSettledTrace).toBeTypeOf('function'));
    await act(async () => { finishSettledTrace(); await Promise.resolve(); });
    expect(await screen.findByTestId('verdict-banner')).toHaveTextContent('REFUSED');
    expect(screen.getByTestId('evidence-count')).toHaveTextContent('2 of 2 hops');
    fireEvent.click(screen.getByTestId('row-2'));
    expect(await screen.findByTestId('step-detail')).toHaveTextContent('late refusal');
  });

  it('shows Agent-run sign-in and Reset feedback while preserving the selected page across OAuth', async () => {
    render(<ThemeProvider><App /></ThemeProvider>);
    fireEvent.click(await screen.findByTestId('mode-modal-ok'));
    fireEvent.click(document.querySelector('.shell-nav--desktop button'));
    await screen.findByTestId('composer-run');
    await waitFor(() => expect(screen.getByTestId('composer-run')).not.toHaveAttribute('aria-disabled'));
    api.post.mockResolvedValueOnce({ ok: false, data: { error: 'Sign-in unavailable for this test.' } });
    fireEvent.click(screen.getByTestId('composer-run'));
    expect(await screen.findByText('Sign-in unavailable for this test.')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/');
    expect(api.post).toHaveBeenLastCalledWith('/api/gateway/auth/start', { returnTo: '/' });
    expect(screen.getByTestId('composer-run')).toBeInTheDocument();
    expect(screen.getByTestId('evidence-count')).toHaveTextContent('nothing run yet');
    expect(screen.getByTestId('agent-status')).toHaveTextContent('Ready');
    await waitFor(() => expect(screen.getByTestId('composer-run')).toBeEnabled());

    api.post.mockResolvedValueOnce({ ok: true, data: { authUrl: 'https://mock-gateway.invalid/authorize' } });
    await act(async () => {
      vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, href: '' });
      fireEvent.click(screen.getByTestId('composer-run'));
      await Promise.resolve();
    });
    expect(window.location.href).toBe('https://mock-gateway.invalid/authorize');
    await waitFor(() => expect(JSON.parse(sessionStorage.getItem('ai-gateway-client-page') || '{}').page).toBe('agent'));
    expect(api.post).toHaveBeenLastCalledWith('/api/gateway/auth/start', { returnTo: '/' });

    vi.spyOn(window, 'location', 'get').mockRestore();
    api.post.mockResolvedValueOnce({ ok: false, data: {} });
    window.history.replaceState({}, '', '/ai-gateway-client/');
    fireEvent.click(screen.getByTestId('composer-run'));
    expect(api.post).toHaveBeenLastCalledWith('/api/gateway/auth/start', { returnTo: '/ai-gateway-client/' });

    await waitFor(() => expect(screen.getByTestId('composer-run')).toBeEnabled());

    fireEvent.click(screen.getByTestId('reset'));
    await waitFor(() => expect(screen.getByText(/Reset: the relay is cleared/)).toBeInTheDocument());
    expect(screen.getByTestId('composer-run')).toBeInTheDocument();
  });

  it('reports a failed gateway catalog read on Agent run without restoring the old action', async () => {
    globalThis.__authenticated = true;
    api.get.mockImplementation(async (path) => {
      if (path === '/api/gateway/catalog') return api.get.mock.calls.filter(([call]) => call === path).length === 1
        ? { ok: true, data: { tools: [], resources: [], resourceTemplates: [], prompts: [], lists: {} } }
        : { ok: false, data: { error: 'Sign in to list the tools.' } };
      if (path === '/api/gateway/state') return { ok: true, data: gatewayState(true) };
      if (path === '/api/gateway/mode') return { ok: true, data: { mode: 'mock', source: 'mock', realAvailable: false } };
      if (path === '/api/shelf') return { ok: true, data: { shelfUrl: 'https://local.ping-devops.com:8443/demo-shelf' } };
      if (path === '/api/gateway/trace') return { ok: true, data: { action: { id: 'earlier' }, exchanges: [{ step: 1, title: 'Privilege: tools/list', status: 403, door: 'privilege', trace: { request: { method: 'POST', url: 'https://mock-gateway.invalid/mcp', headers: {}, body: { method: 'tools/list' } }, response: { status: 403, headers: {}, body: { error: 'older refusal' } }, decisions: [] } }] } };
      return { ok: true, data: {} };
    });
    render(<ThemeProvider><App /></ThemeProvider>);
    fireEvent.click(await screen.findByTestId('mode-modal-ok'));
    await screen.findByText('This server has no tools.');
    fireEvent.click(document.querySelector('.shell-nav--desktop button'));
    expect(await screen.findByTestId('verdict-banner')).toHaveTextContent('REFUSED');
    fireEvent.click(await screen.findByTestId('composer-run'));
    expect(await screen.findByText('Sign in to list the tools.')).toBeInTheDocument();
    await waitFor(() => expect(api.get.mock.calls.filter(([path]) => path === '/api/gateway/trace')).toHaveLength(2));
    expect(screen.getByTestId('evidence-count')).toHaveTextContent('nothing run yet');
    expect(screen.queryByTestId('verdict-banner')).toBeNull();
  });

  it('does not restore older evidence after a late catalog failure follows a successful load', async () => {
    globalThis.__authenticated = true;
    api.get.mockImplementation(async (path) => {
      if (path === '/api/gateway/state') return { ok: true, data: gatewayState(true) };
      if (path === '/api/gateway/mode') return { ok: true, data: { mode: 'mock', source: 'mock', realAvailable: false } };
      if (path === '/api/shelf') return { ok: true, data: { shelfUrl: 'https://local.ping-devops.com:8443/demo-shelf' } };
      if (path === '/api/gateway/catalog') return api.get.mock.calls.filter(([call]) => call === path).length === 1
        ? { ok: true, data: { tools: [], resources: [], resourceTemplates: [], prompts: [], lists: {} } }
        : { ok: false, status: 401, data: { error: 'Not authenticated.' } };
      if (path === '/api/gateway/trace') return { ok: true, data: { action: { id: 'earlier' }, exchanges: [{ step: 1, title: 'Privilege: tools/list', status: 403, door: 'privilege', trace: { request: { method: 'POST', url: 'https://mock-gateway.invalid/mcp', headers: {}, body: { method: 'tools/list' } }, response: { status: 403, headers: {}, body: { error: 'older refusal' } }, decisions: [] } }] } };
      return { ok: true, data: {} };
    });
    render(<ThemeProvider><App /></ThemeProvider>);
    fireEvent.click(await screen.findByTestId('mode-modal-ok'));
    await screen.findByText('This server has no tools.');
    fireEvent.click(document.querySelector('.shell-nav--desktop button'));
    expect(await screen.findByTestId('verdict-banner')).toHaveTextContent('REFUSED');
    fireEvent.click(await screen.findByTestId('composer-run'));
    expect(await screen.findByText('Not authenticated.')).toBeInTheDocument();
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByTestId('evidence-count')).toHaveTextContent('nothing run yet');
    expect(screen.queryByTestId('verdict-banner')).toBeNull();
  });

  it('loads the completed catalog exchanges after a successful OAuth return to Agent run', async () => {
    window.history.replaceState({}, '', '/?auth=success');
    restoreHistoryOnFirstCleanup();
    sessionStorage.setItem('ai-gateway-client-page', JSON.stringify({ page: 'agent', at: Date.now() }));
    globalThis.__authenticated = true;
    let catalogComplete = false;
    api.get.mockImplementation(async (path) => {
      if (path === '/api/gateway/state') return { ok: true, data: gatewayState(true) };
      if (path === '/api/gateway/mode') return { ok: true, data: { mode: 'mock', source: 'mock', realAvailable: false } };
      if (path === '/api/shelf') return { ok: true, data: { shelfUrl: 'https://local.ping-devops.com:8443/demo-shelf' } };
      if (path === '/api/gateway/catalog') {
        catalogComplete = true;
        return { ok: true, data: { tools: [], resources: [], resourceTemplates: [], prompts: [], lists: {} } };
      }
      if (path === '/api/gateway/trace') return { ok: true, data: catalogComplete
        ? { action: { id: 4, label: 'Catalog' }, exchanges: [{ step: 1, title: 'Privilege: tools/list', status: 200, door: 'privilege', trace: { request: {}, response: { status: 200, headers: {}, body: {} }, decisions: [] } }] }
        : { action: { id: 4, label: 'Catalog' }, exchanges: [] } };
      return { ok: true, data: {} };
    });
    render(<ThemeProvider><App /></ThemeProvider>);
    fireEvent.click(await screen.findByTestId('mode-modal-ok'));
    expect(await screen.findByTestId('verdict-banner')).toHaveTextContent('ALLOWED');
    expect(screen.getByTestId('evidence-count')).toHaveTextContent('1 of 1 hops');
    expect(screen.getByTestId('agent-status')).not.toHaveTextContent('The gateway answered.');
    fireEvent.click(await screen.findByTestId('row-1'));
    expect(await screen.findByTestId('step-detail')).toBeInTheDocument();
  });

  it('continues revealing a partial OAuth-return action after the catalog settles', async () => {
    window.history.replaceState({}, '', '/?auth=success');
    restoreHistoryOnFirstCleanup();
    sessionStorage.setItem('ai-gateway-client-page', JSON.stringify({ page: 'agent', at: Date.now() }));
    globalThis.__authenticated = true;
    let catalogComplete = false;
    const exchange = (step, status, error) => ({ step, title: `Recorded hop ${step}`, status, door: 'privilege', trace: { request: {}, response: { status, headers: {}, body: { error } }, decisions: [] } });
    api.get.mockImplementation(async (path) => {
      if (path === '/api/gateway/state') return { ok: true, data: gatewayState(true) };
      if (path === '/api/gateway/mode') return { ok: true, data: { mode: 'mock', source: 'mock', realAvailable: false } };
      if (path === '/api/shelf') return { ok: true, data: { shelfUrl: 'https://local.ping-devops.com:8443/demo-shelf' } };
      if (path === '/api/gateway/catalog') {
        catalogComplete = true;
        return { ok: true, data: { tools: [], resources: [], resourceTemplates: [], prompts: [], lists: {} } };
      }
      if (path === '/api/gateway/trace') return { ok: true, data: { action: { id: 5, label: 'Catalog' }, exchanges: catalogComplete
        ? [exchange(1, 200, null), exchange(2, 403, 'new refusal')]
        : [exchange(1, 200, null)] } };
      return { ok: true, data: {} };
    });
    render(<ThemeProvider><App /></ThemeProvider>);
    fireEvent.click(await screen.findByTestId('mode-modal-ok'));
    expect(await screen.findByTestId('verdict-banner')).toHaveTextContent('REFUSED');
    expect(screen.getByTestId('evidence-count')).toHaveTextContent('2 of 2 hops');
    fireEvent.click(await screen.findByTestId('row-2'));
    expect(await screen.findByTestId('step-detail')).toHaveTextContent('new refusal');
  });

  it('reports an OAuth-return catalog failure and loads the complete refusal on Agent run', async () => {
    window.history.replaceState({}, '', '/?auth=success');
    restoreHistoryOnFirstCleanup();
    sessionStorage.setItem('ai-gateway-client-page', JSON.stringify({ page: 'agent', at: Date.now() }));
    globalThis.__authenticated = true;
    const failedCatalog = { ok: false, data: { error: 'The OAuth-return gateway refused initialization.' } };
    api.get.mockImplementation(async (path) => {
      if (path === '/api/gateway/state') return { ok: true, data: gatewayState(true) };
      if (path === '/api/gateway/mode') return { ok: true, data: { mode: 'mock', source: 'mock', realAvailable: false } };
      if (path === '/api/shelf') return { ok: true, data: { shelfUrl: 'https://local.ping-devops.com:8443/demo-shelf' } };
      if (path === '/api/gateway/catalog') return failedCatalog;
      if (path === '/api/gateway/trace') return { ok: true, data: { action: { id: 4, label: 'Catalog' }, exchanges: [{ step: 1, title: 'Privilege: initialize', status: 403, door: 'privilege', trace: { request: {}, response: { status: 403, headers: {}, body: { error: 'initialization denied' } }, decisions: [] } }] } };
      return { ok: true, data: {} };
    });
    render(<ThemeProvider><App /></ThemeProvider>);
    fireEvent.click(await screen.findByTestId('mode-modal-ok'));
    expect(window.history.replaceState).not.toHaveProperty('mock');
    expect(await screen.findByText('The OAuth-return gateway refused initialization.')).toBeInTheDocument();
    expect(await screen.findByTestId('verdict-banner')).toHaveTextContent('REFUSED');
    expect(screen.getByTestId('evidence-count')).toHaveTextContent('1 of 1 hops');
    fireEvent.click(await screen.findByTestId('row-1'));
    expect(await screen.findByTestId('step-detail')).toHaveTextContent('initialization denied');
    fireEvent.click(document.querySelectorAll('.shell-nav--desktop button')[1]);
    fireEvent.click(await screen.findByRole('button', { name: 'Trace', exact: true }));
    expect(await screen.findByTestId('trace-panel')).toHaveTextContent('Latest action: Catalog');
  });

  it('returns the open Direct catalog outcome instead of claiming a failed run succeeded', async () => {
    globalThis.__authenticated = false;
    api.post.mockResolvedValueOnce({ ok: true, data: { open: true } });
    api.get.mockImplementation(async (path) => {
      if (path === '/api/gateway/state') return { ok: true, data: gatewayState(path === '/api/gateway/state' && api.get.mock.calls.filter(([call]) => call === path).length > 1) };
      if (path === '/api/gateway/mode') return { ok: true, data: { mode: 'mock', source: 'mock', realAvailable: false } };
      if (path === '/api/shelf') return { ok: true, data: { shelfUrl: 'https://local.ping-devops.com:8443/demo-shelf' } };
      if (path === '/api/gateway/catalog') return { ok: false, data: { error: 'Open server refused discovery.' } };
      return { ok: true, data: {} };
    });
    render(<ThemeProvider><App /></ThemeProvider>);
    fireEvent.click(await screen.findByTestId('mode-modal-ok'));
    fireEvent.click(document.querySelector('.shell-nav--desktop button'));
    await screen.findByTestId('composer-run');
    await waitFor(() => expect(screen.getByTestId('composer-run')).not.toHaveAttribute('aria-disabled'));
    const tracesBeforeRun = api.get.mock.calls.filter(([path]) => path === '/api/gateway/trace').length;
    fireEvent.click(screen.getByTestId('composer-run'));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/api/gateway/auth/start', { returnTo: '/' }));
    expect(await screen.findByText('Open server refused discovery.')).toBeInTheDocument();
    await waitFor(() => expect(api.get.mock.calls.filter(([path]) => path === '/api/gateway/trace')).toHaveLength(tracesBeforeRun + 1));
    expect(screen.getByTestId('evidence-count')).toHaveTextContent('nothing run yet');
    expect(screen.queryByText('The gateway answered. Select a hop for the exact request and response.')).toBeNull();
  });

  it('refreshes the Tools Trace when a later catalog read fails', async () => {
    globalThis.__authenticated = true;
    let catalogReads = 0;
    const trace = (id) => ({ ok: true, data: { action: { id, label: `Action ${id}` }, exchanges: [{ step: 1, title: `Recorded action ${id}`, status: 403, door: 'privilege', trace: { request: {}, response: { status: 403, headers: {}, body: {} }, decisions: [] } }] } });
    api.get.mockImplementation(async (path) => {
      if (path === '/api/gateway/state') return { ok: true, data: gatewayState(true) };
      if (path === '/api/gateway/mode') return { ok: true, data: { mode: 'mock', source: 'mock', realAvailable: false } };
      if (path === '/api/shelf') return { ok: true, data: { shelfUrl: 'https://local.ping-devops.com:8443/demo-shelf' } };
      if (path === '/api/gateway/catalog') {
        catalogReads += 1;
        return catalogReads === 1 ? { ok: true, data: { tools: [], resources: [], resourceTemplates: [], prompts: [], lists: {} } } : { ok: false, data: { error: 'New gateway refusal.' } };
      }
      if (path === '/api/gateway/trace') return trace(catalogReads);
      return { ok: true, data: {} };
    });
    render(<ThemeProvider><App /></ThemeProvider>);
    fireEvent.click(await screen.findByTestId('mode-modal-ok'));
    await screen.findByText('This server has no tools.');
    fireEvent.click(await screen.findByRole('button', { name: 'Trace', exact: true }));
    expect(await screen.findByText(/Action 1/)).toBeInTheDocument();
    const callsBeforeFailure = api.get.mock.calls.filter(([path]) => path === '/api/gateway/trace').length;
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(api.get.mock.calls.filter(([path]) => path === '/api/gateway/trace')).toHaveLength(callsBeforeFailure + 1));
    expect(screen.getAllByText(/Action 2/).length).toBeGreaterThan(0);
  });

  it('shows a new recorded gateway refusal after the catalog request fails', async () => {
    globalThis.__authenticated = true;
    const oldTrace = { action: { id: 3 }, exchanges: [] };
    const refusal = { action: { id: 4 }, exchanges: [{ step: 1, title: 'Privilege: initialize', status: 403, door: 'privilege', trace: { request: { method: 'POST', url: 'https://mock-gateway.invalid/mcp', headers: {}, body: { method: 'initialize' } }, response: { status: 403, headers: {}, body: { error: 'initialization denied' } }, decisions: [] } }] };
    const traces = [oldTrace, refusal];
    api.get.mockImplementation(async (path) => {
      if (path === '/api/gateway/state') return { ok: true, data: gatewayState(true) };
      if (path === '/api/gateway/mode') return { ok: true, data: { mode: 'mock', source: 'mock', realAvailable: false } };
      if (path === '/api/shelf') return { ok: true, data: { shelfUrl: 'https://local.ping-devops.com:8443/demo-shelf' } };
      if (path === '/api/gateway/catalog') return { ok: false, data: { error: 'The gateway refused initialization.' } };
      if (path === '/api/gateway/trace') return { ok: true, data: traces.length > 1 ? traces.shift() : refusal };
      return { ok: true, data: {} };
    });
    render(<ThemeProvider><App /></ThemeProvider>);
    fireEvent.click(await screen.findByTestId('mode-modal-ok'));
    fireEvent.click(document.querySelector('.shell-nav--desktop button'));
    fireEvent.click(await screen.findByTestId('composer-run'));
    expect(await screen.findByText('The gateway refused initialization.')).toBeInTheDocument();
    expect(await screen.findByTestId('verdict-banner')).toHaveTextContent('REFUSED');
    expect(screen.getByTestId('evidence-count')).toHaveTextContent('1 of 1 hops');
    fireEvent.click(await screen.findByTestId('row-1'));
    expect(await screen.findByTestId('step-detail')).toHaveTextContent('initialization denied');
  });

  it('keeps Layers on the newest completed action when two tool calls settle out of order and Trace fails', async () => {
    globalThis.__authenticated = true;
    const tool = { name: 'search_documents', description: 'Search', inputSchema: { type: 'object', properties: { query: { type: 'string' } } } };
    let finishTool;
    let refreshed = false;
    api.get.mockImplementation(async (path) => {
      if (path === '/api/gateway/state') return { ok: true, data: gatewayState(true) };
      if (path === '/api/gateway/mode') return { ok: true, data: { mode: 'mock', source: 'mock', realAvailable: false } };
      if (path === '/api/shelf') return { ok: true, data: {} };
      if (path === '/api/gateway/catalog') return { ok: true, data: { tools: [tool], resources: [], resourceTemplates: [], prompts: [], lists: {} }, obsRun: refreshed ? 'catalog-latest' : 'catalog-initial' };
      if (path === '/api/gateway/trace') return { ok: false, data: null };
      return { ok: false, data: null };
    });
    api.post.mockImplementation(async (path, body) => {
      if (path !== '/api/gateway/tools/call') return { ok: true, data: {} };
      return new Promise((resolve) => { finishTool = () => resolve({ ok: true, data: { result: { query: body.arguments.query } }, obsRun: 'tool-first' }); });
    });
    render(<ThemeProvider><App /></ThemeProvider>);
    fireEvent.click(await screen.findByTestId('mode-modal-ok'));
    fireEvent.click(await screen.findByRole('button', { name: /search_documents/ }));
    fireEvent.change(screen.getByRole('textbox', { name: /query/ }), { target: { value: 'first' } });
    fireEvent.click(screen.getByRole('button', { name: 'Execute', exact: true }));
    await waitFor(() => expect(finishTool).toBeTypeOf('function'));
    refreshed = true;
    fireEvent.click(screen.getByRole('button', { name: 'Refresh', exact: true }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Trace', exact: true }));
    await screen.findByTestId('trace-panel');
    fireEvent.click(screen.getByRole('button', { name: 'Layers', exact: true }));
    expect(await screen.findByTestId('run-obs')).toHaveTextContent('catalog-latest:mock');
    await act(async () => { finishTool(); await Promise.resolve(); });
    expect(await screen.findByTestId('run-obs')).toHaveTextContent('catalog-latest:mock');
    fireEvent.click(screen.getByRole('button', { name: 'Trace', exact: true }));
    await act(async () => { await Promise.resolve(); });
    fireEvent.click(screen.getByRole('button', { name: 'Layers', exact: true }));
    expect(await screen.findByTestId('run-obs')).toHaveTextContent('catalog-latest:mock');
  });

  it('does not let an outstanding Trace response restore evidence after repeated tabs or Reset', async () => {
    globalThis.__authenticated = true;
    let finishTrace;
    api.get.mockImplementation(async (path) => {
      if (path === '/api/gateway/state') return { ok: true, data: gatewayState(true) };
      if (path === '/api/gateway/mode') return { ok: true, data: { mode: 'mock', source: 'mock', realAvailable: false } };
      if (path === '/api/shelf') return { ok: true, data: {} };
      if (path === '/api/gateway/catalog') return { ok: true, data: { tools: [], resources: [], resourceTemplates: [], prompts: [], lists: {} }, obsRun: 'catalog-current' };
      if (path === '/api/gateway/trace') return new Promise((resolve) => { finishTrace = () => resolve({ ok: true, data: { action: { id: 'before-reset', runId: 'catalog-current' }, exchanges: [], obsRun: 'catalog-current' } }); });
      return { ok: false, data: null };
    });
    render(<ThemeProvider><App /></ThemeProvider>);
    fireEvent.click(await screen.findByTestId('mode-modal-ok'));
    for (let cycle = 0; cycle < 2; cycle += 1) {
      fireEvent.click(screen.getByRole('button', { name: 'Layers', exact: true }));
      expect(await screen.findByTestId('run-obs')).toHaveTextContent('catalog-current:mock');
      fireEvent.click(screen.getByRole('button', { name: 'Trace', exact: true }));
      await screen.findByTestId('trace-panel');
      await waitFor(() => expect(finishTrace).toBeTypeOf('function'));
    }
    fireEvent.click(screen.getByRole('button', { name: 'Layers', exact: true }));
    fireEvent.click(screen.getByTestId('reset'));
    expect(await screen.findByTestId('run-obs')).toHaveTextContent('none:mock');
    await act(async () => { finishTrace(); await Promise.resolve(); });
    fireEvent.click(screen.getByRole('button', { name: 'Trace', exact: true }));
    await act(async () => { await Promise.resolve(); });
    fireEvent.click(screen.getByRole('button', { name: 'Layers', exact: true }));
    expect(await screen.findByTestId('run-obs')).toHaveTextContent('none:mock');
  });

  it('clears Layers on a successful mode transition, but not on refused Real selections', async () => {
    globalThis.__authenticated = true;
    let real = false;
    const mode = (extra) => ({ mode: real ? 'real' : 'mock', source: real ? 'real' : 'mock', realAvailable: true, ...extra });
    api.get.mockImplementation(async (path) => {
      if (path === '/api/gateway/state') return { ok: true, data: { ...gatewayState(true), mode: { current: real ? 'live' : 'mock' } } };
      if (path === '/api/gateway/mode') return { ok: true, data: mode() };
      if (path === '/api/shelf') return { ok: true, data: {} };
      if (path === '/api/gateway/catalog') return { ok: true, data: { tools: [], resources: [], resourceTemplates: [], prompts: [], lists: {} }, obsRun: 'catalog-current' };
      if (path === '/api/gateway/trace') return { ok: false, data: null };
      return { ok: false, data: null };
    });
    api.post.mockImplementation(async (path) => {
      if (path !== '/api/mode') return { ok: true, data: {} };
      if (!real) { real = true; return { ok: true, data: mode() }; }
      return { ok: false, data: { error: 'confirm_required' } };
    });
    render(<ThemeProvider><App /></ThemeProvider>);
    fireEvent.click(await screen.findByTestId('mode-modal-ok'));
    fireEvent.click(screen.getByRole('button', { name: 'Layers', exact: true }));
    expect(await screen.findByTestId('run-obs')).toHaveTextContent('catalog-current:mock');
    await act(async () => { fireEvent.click(screen.getByTestId('mode-real')); });
    fireEvent.click(screen.getByRole('button', { name: 'Layers', exact: true }));
    expect(await screen.findByTestId('run-obs')).toHaveTextContent('none:real');
    for (let cycle = 0; cycle < 2; cycle += 1) {
      fireEvent.click(screen.getByTestId('mode-mock'));
      fireEvent.click(screen.getByRole('button', { name: 'Layers', exact: true }));
      expect(await screen.findByTestId('run-obs')).toHaveTextContent('none:real');
      await screen.findByRole('button', { name: 'Stay in mock' });
      fireEvent.click(screen.getByRole('button', { name: 'Layers', exact: true }));
      expect(await screen.findByTestId('run-obs')).toHaveTextContent('none:real');
    }
    expect(api.post).toHaveBeenCalledTimes(3);
    expect(api.post).toHaveBeenNthCalledWith(1, '/api/mode', { source: 'real' });
    expect(api.post).toHaveBeenNthCalledWith(2, '/api/mode', { source: 'mock' });
    expect(api.post).toHaveBeenNthCalledWith(3, '/api/mode', { source: 'mock' });
  });

  it('preserves Layers across a refused door change and clears it after acceptance', async () => {
    globalThis.__authenticated = true;
    let refuse = true;
    api.get.mockImplementation(async (path) => {
      if (path === '/api/gateway/state') return { ok: true, data: gatewayState(true) };
      if (path === '/api/gateway/mode') return { ok: true, data: { mode: 'mock', source: 'mock', realAvailable: false } };
      if (path === '/api/shelf') return { ok: true, data: {} };
      if (path === '/api/gateway/catalog') return { ok: true, data: { tools: [], resources: [], resourceTemplates: [], prompts: [], lists: {} }, obsRun: 'catalog-current' };
      return { ok: false, data: null };
    });
    api.post.mockImplementation(async (path) => {
      if (path !== '/api/gateway/config') return { ok: true, data: {} };
      if (refuse) return { ok: false, data: { error: 'Door change refused.' } };
      return { ok: true, data: { gatewayMode: 'direct', config: { mcpUrl: 'https://direct.example/mcp' }, gatewayConfigs: {}, oauth: { authenticated: false } } };
    });
    render(<ThemeProvider><App /></ThemeProvider>);
    fireEvent.click(await screen.findByTestId('mode-modal-ok'));
    fireEvent.change(screen.getByRole('textbox', { name: 'MCP server URL' }), { target: { value: 'https://direct.example/mcp' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use this URL' }));
    expect(await screen.findByText('Door change refused.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Layers', exact: true }));
    expect(await screen.findByTestId('run-obs')).toHaveTextContent('catalog-current:mock');
    refuse = false;
    fireEvent.click(screen.getByRole('button', { name: 'Use this URL' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Use this URL' })).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Layers', exact: true }));
    expect(await screen.findByTestId('run-obs')).toHaveTextContent('none:mock');
  });

  it('keeps the newer of two resource reads in Layers when the older answer arrives last', async () => {
    globalThis.__authenticated = true;
    const resources = [
      { name: 'Older handbook', uri: 'https://docs.example/older.json', mimeType: 'application/json' },
      { name: 'Newer handbook', uri: 'https://docs.example/newer.json', mimeType: 'application/json' },
    ];
    const pending = new Map();
    api.get.mockImplementation(async (path) => {
      if (path === '/api/gateway/state') return { ok: true, data: gatewayState(true) };
      if (path === '/api/gateway/mode') return { ok: true, data: { mode: 'mock', source: 'mock', realAvailable: false } };
      if (path === '/api/shelf') return { ok: true, data: {} };
      if (path === '/api/gateway/catalog') return { ok: true, data: { tools: [], resources, resourceTemplates: [], prompts: [], lists: {} }, obsRun: 'catalog-initial' };
      if (path === '/api/gateway/trace') return { ok: true, data: { action: { id: 4, label: 'newer read' }, exchanges: [], obsRun: 'read-newer' } };
      return { ok: false, data: null };
    });
    api.post.mockImplementation(async (path, body) => {
      if (path !== '/api/gateway/request') return { ok: true, data: {} };
      const id = body.params.uri.includes('newer') ? 'newer' : 'older';
      return new Promise((resolve) => pending.set(id, () => resolve({ ok: true, data: { result: { contents: [] } }, obsRun: `read-${id}` })));
    });
    render(<ThemeProvider><App /></ThemeProvider>);
    fireEvent.click(await screen.findByTestId('mode-modal-ok'));
    fireEvent.click(await screen.findByRole('tab', { name: /Resources/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Older handbook/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Read', exact: true }));
    await waitFor(() => expect(pending.has('older')).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: /Newer handbook/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Read', exact: true }));
    await waitFor(() => expect(pending.has('newer')).toBe(true));
    await act(async () => { pending.get('newer')(); await Promise.resolve(); });
    await screen.findByText('The server returned no content.');
    fireEvent.click(screen.getByRole('button', { name: 'Trace', exact: true }));
    await screen.findByTestId('trace-panel');
    fireEvent.click(screen.getByRole('button', { name: 'Layers', exact: true }));
    expect(await screen.findByTestId('run-obs')).toHaveTextContent('read-newer:mock');
    await act(async () => { pending.get('older')(); await Promise.resolve(); });
    expect(await screen.findByTestId('run-obs')).toHaveTextContent('read-newer:mock');
  });

  it('keeps Layers evidence for a resource read while removing absent Trace run ids', async () => {
    globalThis.__authenticated = true;
    const resource = { name: 'Indexed handbook', uri: 'https://docs.example/handbook.json', mimeType: 'application/json' };
    api.get.mockImplementation(async (path) => {
      if (path === '/api/gateway/state') return { ok: true, data: gatewayState(true) };
      if (path === '/api/gateway/mode') return { ok: true, data: { mode: 'mock', source: 'mock', realAvailable: false } };
      if (path === '/api/shelf') return { ok: true, data: {} };
      if (path === '/api/gateway/catalog') return { ok: true, data: { tools: [], resources: [resource], resourceTemplates: [], prompts: [], lists: {} } };
      if (path === '/api/gateway/trace') return { ok: true, data: { action: { id: 3 }, exchanges: [] } };
      return { ok: false, data: null };
    });
    api.post.mockImplementation(async (path) => path === '/api/gateway/request'
      ? { ok: true, data: { result: { contents: [] } }, obsRun: 'resource-first' }
      : { ok: true, data: {} });
    render(<ThemeProvider><App /></ThemeProvider>);
    fireEvent.click(await screen.findByTestId('mode-modal-ok'));
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('/api/gateway/catalog'));
    fireEvent.click(await screen.findByRole('tab', { name: /Resources/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Indexed handbook/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Read', exact: true }));
    await screen.findByText('The server returned no content.');
    fireEvent.click(screen.getByRole('button', { name: 'Layers', exact: true }));
    expect(await screen.findByTestId('run-obs')).toHaveTextContent('resource-first:mock');
    fireEvent.click(screen.getByRole('button', { name: 'Trace', exact: true }));
    await screen.findByTestId('trace-panel');
    fireEvent.click(screen.getByRole('button', { name: 'Layers', exact: true }));
    expect(await screen.findByTestId('run-obs')).toHaveTextContent('resource-first:mock');
  });

  it('restores Agent run after the same-tab OAuth redirect', async () => {
    sessionStorage.setItem('ai-gateway-client-page', JSON.stringify({ page: 'agent', at: Date.now() }));
    globalThis.__authenticated = true;
    render(<ThemeProvider><App /></ThemeProvider>);
    expect(await screen.findByTestId('composer-run')).toBeInTheDocument();
    expect(sessionStorage.getItem('ai-gateway-client-page')).toBeNull();
  });

  it('uses the shared mode-modal ids and preserves the existing plain talk track', () => {
    const { rerender } = render(<ModeModal mode="mock" storageKey="test-mode" />);
    expect(screen.getByTestId('mode-modal')).toBeInTheDocument();
    expect(screen.getByTestId('mode-modal-ok')).toBeInTheDocument();
    expect(readFileSync(resolve(repo,'server/shelf.test.js'), 'utf8')).toContain('https:\\/\\/local\\.ping-devops\\.com:8443');
    expect(readFileSync(resolve(repo,'web/src/components/TalkTrackPanel.jsx'), 'utf8')).toContain('data-testid="talk-track-list"');
    fireEvent.click(screen.getByTestId('mode-modal-ok'));
    rerender(<ModeModal mode="real" storageKey="test-mode" />);
    expect(screen.getByText('This page runs against your real tenant.')).toBeInTheDocument();
    expect(screen.queryByTestId('mode-modal')).not.toHaveAttribute('data-mode', 'mock');
  });

  it('shows the real recorded gateway exchanges as agent-run hops without relabelling failures ALLOWED', async () => {
    const { agentHops } = await import('../AgentRunTab.jsx');
    const hops = agentHops({ action: { id: 4, label: 'Catalog' }, exchanges: [
      { step: 1, title: 'Privilege: tools/list', status: 403, door: 'privilege', trace: { request: { method: 'POST', url: 'https://mock-gateway.invalid/mcp', headers: {}, body: { method: 'tools/call' } }, response: { status: 403, headers: {}, body: { error: 'denied' } }, decisions: [] } },
      { step: 2, title: 'MCP initialize', status: null, door: 'privilege', trace: { request: { method: 'POST', url: 'https://mock-gateway.invalid/mcp', headers: {}, body: { method: 'initialize' } }, response: null, decisions: [] } },
    ] });
    expect(hops).toHaveLength(2);
    expect(hops[0]).toMatchObject({ n: 1, from: 'browser', to: 'privilege', verdict: 'deny', kind: 'tool-dispatched', title: 'Call the selected tool', outcome: 'DENY' });
    expect(hops[0].title).not.toContain('tools/call');
    expect(hops[1].title).toBe('Initialize the MCP session');
    expect(hops[1].status).toBe('no-answer');
  });
});
