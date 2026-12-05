import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

vi.mock('../lib/api', () => ({ api: {
  get: vi.fn(async (path) => path === '/api/gateway/mode'
    ? { ok: true, data: { mode: 'mock', source: 'mock', realAvailable: false, realHint: 'Owner-run only' } }
    : path === '/api/gateway/state'
    ? { ok: true, data: { mode: { current: 'mock' }, gatewayMode: 'privilege', config: { mcpUrl: 'https://mock-gateway.invalid/opensearch' }, gatewayConfigs: {}, oauth: { authenticated: false }, presets: [], mockSample: 'standard' } }
    : path === '/api/shelf'
      ? { ok: true, data: { shelfUrl: 'https://local.ping-devops.com:8443/demo-shelf' } }
      : { ok: true, data: { action: null, exchanges: [], obsRun: 'act-0001' } }),
  post: vi.fn(async () => ({ ok: true, data: {} })),
  put: vi.fn(), del: vi.fn(),
} }));

vi.mock('../top-menu/TopMenu.jsx', async () => {
  const actual = await vi.importActual('../top-menu/TopMenu.jsx');
  const TopMenu = actual.default;
  return { ...actual, default: (props) => { globalThis.__topMenuMode = props.mode; return <TopMenu {...props} />; } };
});

vi.mock('../components/TalkTrackPanel.jsx', () => ({ default: () => <div data-testid="talk-track-list">Run the gateway flow.</div> }));
vi.mock('../components/RunObs.jsx', () => ({ default: ({ runId, source }) => <div data-testid="run-obs">{`${runId || 'none'}:${source}`}</div> }));
vi.mock('../help-dialog/HelpDialog.jsx', () => ({ default: ({ isOpen, onClose }) => isOpen
  ? <div role="dialog" aria-label="Help"><button onClick={onClose}>Close help</button></div>
  : null }));

import App from '../App.jsx';
import ModeModal from '../mode-modal/ModeModal.jsx';
import { ThemeProvider } from '../context/ThemeContext.jsx';

describe('final UI integration contract', () => {
  beforeEach(() => {
    sessionStorage.clear(); localStorage.clear(); window.__modeSeen = undefined;
    vi.stubGlobal('EventSource', class { close() {} addEventListener() {} });
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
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
  });

  it('retains main Help and Layers features in the converted Agent-run shell', async () => {
    render(<ThemeProvider><App /></ThemeProvider>);
    await screen.findByTestId('mode-modal-ok');
    fireEvent.click(document.querySelector('.shell-bar button.help-btn'));
    expect(await screen.findByRole('dialog', { name: 'Help' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close help' }));
    fireEvent.click(document.querySelector('.shell-nav--desktop button'));
    await screen.findByTestId('evtab-sequence');
    fireEvent.click(document.querySelector('.shell-nav--desktop button:last-child'));
    fireEvent.click(screen.getByRole('tab', { name: 'Layers' }));
    expect(await screen.findByTestId('run-obs')).toHaveTextContent('act-0001:mock');
    expect(screen.getByRole('tab', { name: 'Flow' })).toBeInTheDocument();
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
