import React, { useLayoutEffect } from 'react';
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
    api.get.mockReset();
    api.get.mockResolvedValue({ ok: true, data: { action: null, exchanges: [] } });
  });

  it('clears recorded evidence and its verdict when reset or a mode change empties the trace', async () => {
    api.get.mockResolvedValueOnce(reply(2, 403, 'request'));
    const { rerender } = render(<AgentRunTab authenticated busy={false} backgroundBusy={false} refreshKey={0} source="mock" onRun={vi.fn()} />);
    expect(await screen.findByTestId('verdict-banner')).toHaveTextContent('REFUSED');
    expect(screen.getByTestId('evidence-count')).toHaveTextContent('1 of 1 hops');
    rerender(<AgentRunTab authenticated busy={false} backgroundBusy={false} refreshKey={1} source="real" onRun={vi.fn()} />);
    await waitFor(() => expect(screen.getByTestId('evidence-count')).toHaveTextContent('nothing run yet'));
    expect(screen.queryByTestId('row-1')).toBeNull();
    expect(screen.queryByTestId('verdict-banner')).toBeNull();
    expect(screen.getByTestId('evidence-starter')).toBeInTheDocument();
  });

  it('does not restore the same older action after a failed run', async () => {
    api.get.mockResolvedValueOnce(reply(2, 403, 'request'));
    api.get.mockResolvedValueOnce(reply(2, 403, 'request'));
    render(<AgentRunTab authenticated busy={false} backgroundBusy={false} refreshKey={0} source="mock" onRun={vi.fn(async () => false)} />);
    expect(await screen.findByTestId('verdict-banner')).toHaveTextContent('REFUSED');
    fireEvent.click(screen.getByTestId('composer-run'));
    await waitFor(() => expect(screen.getByTestId('evidence-count')).toHaveTextContent('nothing run yet'));
    expect(screen.queryByTestId('verdict-banner')).toBeNull();
  });

  it('shows a newly recorded refusal after a failed run', async () => {
    api.get.mockResolvedValueOnce(reply(2, 200, 'catalog'));
    api.get.mockResolvedValueOnce(reply(3, 403, 'initialize'));
    render(<AgentRunTab authenticated busy={false} backgroundBusy={false} refreshKey={0} source="mock" onRun={vi.fn(async () => false)} />);
    await waitFor(() => expect(screen.getByTestId('evidence-count')).toHaveTextContent('1 of 1 hops'));
    fireEvent.click(screen.getByTestId('composer-run'));
    expect(await screen.findByTestId('verdict-banner')).toHaveTextContent('REFUSED');
    fireEvent.click(screen.getByTestId('row-1'));
    expect(await screen.findByTestId('step-detail')).toHaveTextContent('denied by gateway policy');
  });

  it('does not restore the same action after a second failed run', async () => {
    api.get.mockResolvedValue(reply(2, 403, 'request'));
    render(<AgentRunTab authenticated busy={false} backgroundBusy={false} refreshKey={0} source="mock" onRun={vi.fn(async () => false)} />);
    expect(await screen.findByTestId('verdict-banner')).toHaveTextContent('REFUSED');
    for (let attempt = 0; attempt < 2; attempt += 1) {
      fireEvent.click(screen.getByTestId('composer-run'));
      await waitFor(() => expect(screen.getByTestId('evidence-count')).toHaveTextContent('nothing run yet'));
      expect(screen.queryByTestId('verdict-banner')).toBeNull();
    }
    expect(api.get).toHaveBeenCalledTimes(3);
  });

  it('does not represent a recorded action with no exchanges as successfully completed', async () => {
    api.get.mockResolvedValueOnce(reply(1, 200, 'catalog'));
    api.get.mockResolvedValueOnce({ ok: true, data: { action: { id: 2, label: 'Catalog in progress' }, exchanges: [] } });
    render(<AgentRunTab authenticated busy={false} backgroundBusy={false} refreshKey={0} source="mock" onRun={vi.fn(async () => true)} />);
    await screen.findByTestId('composer-run');
    fireEvent.click(screen.getByTestId('composer-run'));
    await waitFor(() => expect(screen.getByTestId('evidence-count')).toHaveTextContent('nothing run yet'));
    expect(screen.queryByTestId('verdict-banner')).toBeNull();
    expect(screen.queryByText('The gateway answered. Select a hop for the exact request and response.')).toBeNull();
    expect(screen.getByTestId('evidence-starter')).toBeInTheDocument();
  });

  it('does not represent a run with no recorded exchanges as successfully completed', async () => {
    api.get.mockResolvedValueOnce(reply(1, 200, 'catalog'));
    api.get.mockResolvedValueOnce({ ok: true, data: { action: null, exchanges: [] } });
    render(<AgentRunTab authenticated busy={false} backgroundBusy={false} refreshKey={0} source="mock" onRun={vi.fn(async () => true)} />);
    await screen.findByTestId('composer-run');
    fireEvent.click(screen.getByTestId('composer-run'));
    await waitFor(() => expect(screen.getByTestId('evidence-count')).toHaveTextContent('nothing run yet'));
    expect(screen.queryByTestId('verdict-banner')).toBeNull();
    expect(screen.getByTestId('evidence-starter')).toBeInTheDocument();
  });

  it('does not let a slow run trace overwrite a newer reset or mode change', async () => {
    let finishRunTrace;
    api.get.mockResolvedValueOnce(reply(1, 200, 'catalog'));
    api.get.mockImplementationOnce(() => new Promise((resolve) => {
      finishRunTrace = () => resolve(reply(1, 200, 'catalog'));
    }));
    api.get.mockResolvedValueOnce({ ok: true, data: { action: null, exchanges: [] } });
    const { rerender } = render(<AgentRunTab authenticated busy={false} backgroundBusy={false} refreshKey={0} source="mock" onRun={vi.fn(async () => true)} />);
    expect(await screen.findByTestId('row-1')).toBeInTheDocument();
    expect(screen.getByTestId('evidence-count')).toHaveTextContent('1 of 1 hops');
    fireEvent.click(screen.getByTestId('composer-run'));
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
    rerender(<AgentRunTab authenticated busy={false} backgroundBusy={false} refreshKey={1} source="mock" onRun={vi.fn()} />);
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(screen.getByTestId('evidence-count')).toHaveTextContent('nothing run yet'));
    await act(async () => {
      finishRunTrace();
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.getByTestId('evidence-count')).toHaveTextContent('nothing run yet'));
    expect(screen.queryByTestId('verdict-banner')).toBeNull();
  });

  it('never announces a partial action as done while its settled reread is pending', async () => {
    const first = reply(7, 200, 'catalog');
    const refusal = reply(7, 403, 'catalog');
    refusal.data.exchanges = [structuredClone(first.data.exchanges[0]), ...refusal.data.exchanges];
    let finishSettledRead;
    api.get.mockResolvedValueOnce(first);
    const frames = [];
    function CaptureSettledFrame({ children }) {
      useLayoutEffect(() => {
        frames.push({ verdict: screen.queryByTestId('verdict-announce')?.textContent, status: screen.getByTestId('agent-status').textContent, now: screen.queryByTestId('now-announce')?.textContent });
      });
      return children;
    }
    const { rerender } = render(<CaptureSettledFrame><AgentRunTab authenticated busy={true} backgroundBusy={true} refreshKey={0} source="mock" onRun={vi.fn()} /></CaptureSettledFrame>);
    await waitFor(() => expect(screen.getByTestId('evidence-count')).toHaveTextContent('1 of 1 hops'));
    expect(screen.queryByTestId('verdict-banner')).toBeNull();
    api.get.mockImplementationOnce(() => new Promise((resolve) => { finishSettledRead = () => resolve(refusal); }));
    rerender(<CaptureSettledFrame><AgentRunTab authenticated busy={false} backgroundBusy={false} refreshKey={0} source="mock" onRun={vi.fn()} /></CaptureSettledFrame>);
    expect(frames.at(-1)).toEqual({ verdict: '', status: 'Ready', now: '' });
    expect(screen.queryByTestId('verdict-banner')).toBeNull();
    expect(screen.queryByText('The gateway answered. Select a hop for the exact request and response.')).toBeNull();
    expect(screen.getByTestId('composer-run')).toHaveAttribute('aria-disabled', 'true');
    expect(api.get).toHaveBeenCalledTimes(2);
    await act(async () => { finishSettledRead(); await Promise.resolve(); });
    await waitFor(() => expect(screen.getByTestId('verdict-banner')).toHaveTextContent('REFUSED'));
    await waitFor(() => expect(screen.getByTestId('evidence-count')).toHaveTextContent('2 of 2 hops'));
    expect(screen.getByTestId('row-2')).toBeInTheDocument();
  });

  it('does not accept a previously in-flight action as a later failed Run outcome', async () => {
    const finished = reply(8, 200, 'tools action');
    api.get.mockResolvedValueOnce({ ok: true, data: { action: { id: 8 }, exchanges: [] } });
    api.get.mockResolvedValueOnce(finished);
    const onRun = vi.fn(async () => false);
    const { rerender } = render(<AgentRunTab authenticated busy={true} backgroundBusy={true} refreshKey={0} source="mock" onRun={onRun} />);
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(1));
    rerender(<AgentRunTab authenticated busy={false} backgroundBusy={false} refreshKey={0} source="mock" onRun={onRun} />);
    await waitFor(() => expect(screen.getByTestId('evidence-count')).toHaveTextContent('1 of 1 hops'));
    fireEvent.click(screen.getByTestId('composer-run'));
    await waitFor(() => expect(onRun).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(3));
    expect(screen.getByTestId('evidence-count')).toHaveTextContent('nothing run yet');
    expect(screen.queryByTestId('verdict-banner')).toBeNull();
  });

  it('loads the complete action after returning during an in-flight Tools action', async () => {
    const partial = reply(9, 200, 'tools action');
    const complete = reply(9, 200, 'tools action');
    complete.data.exchanges.push(structuredClone(partial.data.exchanges[0]));
    api.get.mockResolvedValueOnce(partial);
    api.get.mockResolvedValueOnce(complete);
    const { rerender } = render(<AgentRunTab authenticated busy={true} backgroundBusy={true} refreshKey={0} source="mock" onRun={vi.fn()} />);
    await waitFor(() => expect(screen.getByTestId('evidence-count')).toHaveTextContent('1 of 1 hops'));
    expect(screen.queryByTestId('verdict-banner')).toBeNull();
    rerender(<AgentRunTab authenticated busy={false} backgroundBusy={false} refreshKey={0} source="mock" onRun={vi.fn()} />);
    await waitFor(() => expect(screen.getByTestId('evidence-count')).toHaveTextContent('2 of 2 hops'));
    expect(screen.getByTestId('row-2')).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it('does not replace an explicit Run with a reread when its catalog settles', async () => {
    api.get.mockResolvedValue(reply(10, 200, 'catalog'));
    const { rerender } = render(<AgentRunTab authenticated busy={true} backgroundBusy={false} refreshKey={0} source="mock" onRun={vi.fn()} />);
    await screen.findByTestId('row-1');
    expect(api.get).toHaveBeenCalledTimes(1);
    rerender(<AgentRunTab authenticated busy={false} backgroundBusy={false} refreshKey={0} source="mock" onRun={vi.fn()} />);
    expect(api.get).toHaveBeenCalledTimes(1);
    await screen.findByTestId('verdict-banner');
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it('keeps Run disabled when the initial trace baseline cannot be read', async () => {
    api.get.mockResolvedValueOnce({ ok: false, data: { error: 'Trace unavailable.' } });
    const onRun = vi.fn(async () => false);
    render(<AgentRunTab authenticated busy={false} backgroundBusy={false} refreshKey={0} source="mock" onRun={onRun} />);
    await screen.findByTestId('composer-run');
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId('composer-run')).toHaveAttribute('aria-disabled', 'true'));
    fireEvent.click(screen.getByTestId('composer-run'));
    expect(onRun).not.toHaveBeenCalled();
    expect(screen.getByTestId('now-announce')).toHaveTextContent('Evidence unavailable');
    expect(document.getElementById(screen.getByTestId('composer-run').getAttribute('aria-describedby'))).toHaveTextContent('Evidence unavailable');
    expect(screen.getByTestId('evidence-count')).toHaveTextContent('nothing run yet');
  });

  it('waits for the initial baseline before allowing Run', async () => {
    let finishInitialLoad;
    api.get.mockImplementationOnce(() => new Promise((resolve) => {
      finishInitialLoad = () => resolve(reply(1, 200, 'catalog'));
    }));
    const onRun = vi.fn(async () => false);
    render(<AgentRunTab authenticated busy={false} backgroundBusy={false} refreshKey={0} source="mock" onRun={onRun} />);
    await screen.findByTestId('composer-run');
    await waitFor(() => expect(screen.getByTestId('composer-run')).toHaveAttribute('aria-disabled', 'true'));
    fireEvent.click(screen.getByTestId('composer-run'));
    expect(onRun).not.toHaveBeenCalled();
    await act(async () => {
      finishInitialLoad();
      await Promise.resolve();
    });
    expect(await screen.findByTestId('verdict-banner')).toHaveTextContent('ALLOWED');
    expect(screen.getByTestId('composer-run')).not.toHaveAttribute('aria-disabled');
    fireEvent.click(screen.getByTestId('composer-run'));
    await waitFor(() => expect(onRun).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId('evidence-count')).toHaveTextContent('nothing run yet'));
    expect(screen.queryByTestId('verdict-banner')).toBeNull();
  });
});
