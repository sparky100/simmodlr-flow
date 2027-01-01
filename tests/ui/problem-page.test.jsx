// The question-first page: a model with a question opens on it, levers rerun
// the engine, and the plain settings page stays one click away.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { StakeholderView } from '../../src/ui/StakeholderView.jsx';
import { ThemeProvider } from '../../src/ui/shared/ThemeContext.jsx';
import { runReplications } from '../../src/engine/replication-runner.js';

const mockFetchModelSchedules = vi.hoisted(() => vi.fn());
vi.mock('../../src/db/models.js', async () => {
  const actual = await vi.importActual('../../src/db/models.js');
  return { ...actual, fetchModelSchedules: mockFetchModelSchedules };
});
vi.mock('../../src/engine/replication-runner.js', () => ({ runReplications: vi.fn() }));

import { createSampleMm1Model } from '../../src/App.jsx';

const base = createSampleMm1Model();
const srv = base.entityTypes.find(e => e.id === 'et_srv');

const model = {
  ...base,
  id: 'm1',
  name: 'Bank Branch',
  experimentDefaults: { replications: 3, maxSimTime: 100, warmupPeriod: 0 },
  problem: {
    question: 'Can nine in ten customers be through in 10 minutes?',
    caveat: 'Staffing is a guess nobody has checked.',
    levers: [{ label: 'Number of tellers', paths: ['entityTypes.et_srv.count'], min: 1, max: 6 }],
    measures: [{ label: 'Through in 10 minutes', kind: 'within', limit: 10, goal: { operator: '>=', percent: 90 } }],
  },
  backingLinks: [{ recordType: 'assumption', recordId: 'a1', targetType: 'entity_type', targetId: 'et_srv' }],
  assumptions: [{ id: 'a1', name: 'Teller numbers', contested: true }],
  owner_id: 'owner-1',
  access: { 'viewer-1': 'viewer' },
};

// Replications whose finished stays are `values` long.
const reps = values => values.map((vals, i) => ({
  replicationIndex: i, seed: i,
  result: { finalTime: 100, summary: { total: 20, served: 18, avgWait: 2, avgSvc: 4, avgSojourn: 6, servedRatio: 0.9 }, sojournDist: { values: vals }, waitDist: { 'Customer Queue': { n: 18, mean: 3 } } },
}));

function renderView() {
  return render(<ThemeProvider><StakeholderView model={model} plan="pro" onBack={vi.fn()} /></ThemeProvider>);
}

describe('question-first page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetchModelSchedules.mockResolvedValue([]);
    runReplications.mockImplementation(opts => {
      const tellers = opts.model.entityTypes.find(e => e.id === 'et_srv').count;
      // More tellers, quicker stays: tellers=srv count -> 3 of 4 in time, more -> all in time.
      const done = tellers > srv.count ? reps([[1, 2, 3, 4], [2, 3, 4, 5]]) : reps([[1, 2, 3, 40], [2, 3, 4, 50]]);
      setTimeout(() => opts.onComplete(done), 0);
      return { cancel: vi.fn() };
    });
  });
  afterEach(() => vi.useRealTimers());

  it('opens on the question with its settings, today\'s real answer and the caveat', async () => {
    renderView();
    expect(await screen.findByRole('heading', { name: /nine in ten customers/i })).toBeTruthy();
    expect(screen.getByLabelText(/Number of tellers/)).toBeTruthy();
    await waitFor(() => expect(screen.getByText('75%')).toBeTruthy());
    expect(screen.getByText(/Not met/)).toBeTruthy();
    expect(screen.getByText(/Staffing is a guess/)).toBeTruthy();
    expect(screen.getByText('Assumed')).toBeTruthy();
    expect(screen.getByText(/Contested: Teller numbers/)).toBeTruthy();
    expect(runReplications).toHaveBeenCalledTimes(1);
    expect(runReplications.mock.calls[0][0].model.entityTypes.find(e => e.id === 'et_srv').count).toBe(srv.count);
  });

  it('warns that the answer is partial when a run stopped at a safety limit', async () => {
    runReplications.mockImplementation(opts => {
      const done = reps([[1, 2, 3, 4], [2, 3, 4, 5]]);
      done[0].result.cycleLimitReached = true;
      setTimeout(() => opts.onComplete(done), 0);
      return { cancel: vi.fn() };
    });
    renderView();
    expect(await screen.findByText(/1 of 2 runs stopped early, so these results are partial/i)).toBeTruthy();
  });

  it('reruns the model with the moved setting and says the answer is for the change', async () => {
    renderView();
    await waitFor(() => expect(screen.getByText('75%')).toBeTruthy());
    fireEvent.change(screen.getByLabelText(/Number of tellers/), { target: { value: String(srv.count + 1) } });
    expect(screen.getByText(/updating/)).toBeTruthy();
    await waitFor(() => expect(screen.getByText('100%')).toBeTruthy(), { timeout: 3000 });
    expect(screen.getByText(/What happens with your changes/)).toBeTruthy();
    expect(screen.getByText(/Met/)).toBeTruthy();
    expect(screen.getByText(/\+25 points vs today/)).toBeTruthy();
    const lastRun = runReplications.mock.calls.at(-1)[0];
    expect(lastRun.model.entityTypes.find(e => e.id === 'et_srv').count).toBe(srv.count + 1);

    fireEvent.click(screen.getByRole('button', { name: 'Back to today' }));
    await waitFor(() => expect(screen.getByText(/What happens today/)).toBeTruthy());
    expect(screen.getByText('75%')).toBeTruthy();
  });

  it('keeps the plain settings page one click away', async () => {
    renderView();
    fireEvent.click(await screen.findByRole('button', { name: /Open the settings and run it myself/ }));
    expect(await screen.findByRole('button', { name: /Run the simulation/ })).toBeTruthy();
  });

  it('uses the plain page when the model has no question', async () => {
    render(<ThemeProvider><StakeholderView model={{ ...model, problem: undefined }} plan="pro" onBack={vi.fn()} /></ThemeProvider>);
    expect(await screen.findByRole('button', { name: /Run the simulation/ })).toBeTruthy();
    expect(runReplications).not.toHaveBeenCalled();
  });

  it('says so, and shows no number, when the run fails', async () => {
    runReplications.mockImplementation(opts => { setTimeout(() => opts.onError(new Error('boom')), 0); return { cancel: vi.fn() }; });
    renderView();
    expect(await screen.findByText(/Something went wrong while running the model/)).toBeTruthy();
    expect(screen.queryByText('75%')).toBeNull();
  });
});
