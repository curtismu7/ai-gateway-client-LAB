import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import AgentRunTab from '../AgentRunTab.jsx';
import { api } from '../lib/api.js';

vi.mock('../lib/api', () => ({ api: { get: vi.fn() } }));

const reply = (id, status, label) => ({ ok: true, data: {
  action: { id, label }, exchanges: [{ step: 1, title: 'tools/call', status, door: 'privilege', trace: {
    request: { method: 'POST', url: 'https://mock-gateway.invalid/mcp', headers: {}, body: { method: 'tools/call', params: { name: 'delete_index', arguments: {} } } },
    response: { status, headers: {}, body: { error: status === 403 ? 'denied by gateway policy' : null } },
    decisions: [{ id: 'grant', label: 'Grant', outcome: 'fail', basis: 'checked', evidence: 'denied by gateway policy' }],
  } }],
} });

describe('AgentRunTab recorded evidence', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.get.mockResolvedValue({ ok: true, data: { action: null, exchanges: [] } });
  });

  it('clears recorded evidence and its verdict when reset or a mode change empties the trace', async () => {
    api.get.mockResolvedValueOnce(reply(2, 403, 'request'));
    const { rerender } = render(<AgentRunTab authenticated busy={false} refreshKey={0} source="mock" onRun={vi.fn()} />);
    expect(await screen.findByTestId('verdict-banner')).toHaveTextContent('REFUSED');
    expect(screen.getByTestId('evidence-count')).toHaveTextContent('1 of 1 hops');
    rerender(<AgentRunTab authenticated busy={false} refreshKey={1} source="real" onRun={vi.fn()} />);
    await waitFor(() => expect(screen.getByTestId('evidence-count')).toHaveTextContent('nothing run yet'));
    expect(screen.queryByTestId('row-1')).toBeNull();
    expect(screen.queryByTestId('verdict-banner')).toBeNull();
    expect(screen.getByTestId('evidence-starter')).toBeInTheDocument();
  });

  it('does not represent a run with no recorded exchanges as successfully completed', async () => {
    api.get.mockResolvedValueOnce(reply(1, 200, 'catalog'));
    api.get.mockResolvedValueOnce({ ok: true, data: { action: null, exchanges: [] } });
    render(<AgentRunTab authenticated busy={false} refreshKey={0} source="mock" onRun={vi.fn(async () => true)} />);
    await screen.findByTestId('composer-run');
    fireEvent.click(screen.getByTestId('composer-run'));
    await waitFor(() => expect(screen.getByTestId('evidence-count')).toHaveTextContent('nothing run yet'));
    expect(screen.queryByTestId('verdict-banner')).toBeNull();
    expect(screen.getByTestId('evidence-starter')).toBeInTheDocument();
  });

  it('shows a later recorded refusal rather than discarding it for the originally loaded action', async () => {
    let finishInitialLoad;
    api.get.mockImplementationOnce(() => new Promise((resolve) => {
      finishInitialLoad = () => resolve(reply(1, 200, 'catalog'));
    }));
    api.get.mockResolvedValueOnce(reply(2, 403, 'request'));
    render(<AgentRunTab authenticated busy={false} refreshKey={0} source="mock" onRun={vi.fn(async () => true)} />);
    fireEvent.click(screen.getByTestId('composer-run'));
    await waitFor(() => expect(screen.getByTestId('verdict-banner')).toHaveTextContent('REFUSED'));
    await act(async () => {
      finishInitialLoad();
      await Promise.resolve();
    });
    expect(screen.getByTestId('verdict-banner')).toHaveTextContent('REFUSED');
    fireEvent.click(await screen.findByTestId('row-1'));
    await waitFor(() => expect(screen.getByTestId('step-detail')).toHaveTextContent('denied by gateway policy'));
  });
});
