// What the AI analysis is sent must include what the run measured about breakdowns,
// who gave up where, and the waiting rules, arrivals and sections that explain them.
import { describe, it, expect } from 'vitest';
import { buildEngine } from '../../src/engine/index.js';
import { buildKpis, buildExplainResultsPrompt, buildSuggestionPrompt } from '../../src/llm/prompts.js';

const model = {
  name: 'Repair shop',
  timeUnit: 'mins',
  entityTypes: [
    { id: 'Job', name: 'Job', role: 'customer', attrDefs: [] },
    { id: 'Machine', name: 'Machine', role: 'server', count: 1,
      mtbfDist: 'Exponential', mtbfDistParams: { mean: '30' },
      mttrDist: 'Fixed', mttrDistParams: { value: '10' }, failureScope: 'unit' },
  ],
  queues: [
    { id: 'Q1', name: 'Short wait', customerType: 'Job', discipline: 'FIFO',
      renegeDist: 'Fixed', renegeDistParams: { value: '4' } },
    { id: 'Q2', name: 'Long wait', customerType: 'Job', discipline: 'FIFO' },
  ],
  bEvents: [
    { id: 'A', name: 'Arrive', scheduledTime: '0', effect: ['ARRIVE(Job, Short wait)'],
      schedules: [{ eventId: 'A', dist: 'Exponential', distParams: { mean: '3' } }] },
    { id: 'Done', name: 'Done', scheduledTime: '9999', effect: ['COMPLETE()'], schedules: [] },
  ],
  cEvents: [
    { id: 'S', name: 'Start repair', effect: ['ASSIGN(Short wait, Machine)'], condition: '',
      cSchedules: [{ eventId: 'Done', dist: 'Fixed', distParams: { value: '5' } }], priority: 1 },
  ],
  sections: [{ id: 's1', name: 'Repair', description: 'Jobs are repaired here.', memberIds: ['Short wait', 'Machine'] }],
  stateVariables: [],
};

describe('AI analysis input for a model with breakdowns and give-ups', () => {
  const results = buildEngine(model, 3, 0, 2000).runAll();
  const kpis = buildKpis(model, results);

  it('sends downtime and availability for a resource that breaks down', () => {
    const r = kpis.resources.find(x => x.name === 'Machine');
    expect(r.failureModel.mtbfDist).toBe('Exponential');
    expect(r.failureCount).toBeGreaterThan(0);
    expect(r.totalDowntime).toBeGreaterThan(0);
    expect(r.availabilityPct).toBeLessThan(100);
    expect(r.meanDowntimePerFailure).toBeGreaterThan(0);
  });

  it('counts give-ups in the queue people left, not the same rate everywhere', () => {
    const short = kpis.queues.find(q => q.name === 'Short wait');
    const long = kpis.queues.find(q => q.name === 'Long wait');
    expect(results.summary.reneged).toBeGreaterThan(0);
    expect(short.renegeCount).toBe(results.summary.reneged);
    expect(long.renegeCount).toBe(0);
    expect(short.renegeRate).toBeGreaterThan(0);
    expect(long.renegeRate).toBe(0);
  });

  it('sends waiting rules and the arrival timing', () => {
    const short = kpis.queues.find(q => q.name === 'Short wait');
    expect(short.waitingRules.join(' ')).toContain('give up after Fixed 4 mins');
    const payload = JSON.stringify(buildExplainResultsPrompt(model, {}, results).messages);
    expect(payload).toContain('give up after Fixed 4 mins');
    expect(payload).toContain('Exponential, mean 3 mins');
    expect(payload).toContain('Jobs are repaired here.');
  });

  it('the suggestion prompt carries the breakdown figures and waiting rules', () => {
    const payload = JSON.stringify(buildSuggestionPrompt(model, {}, results).messages);
    expect(payload).toContain('availabilityPct');
    expect(payload).toContain('give up after Fixed 4 mins');
  });

  it('a model with no breakdowns gets no downtime fields', () => {
    const plain = { ...model, entityTypes: model.entityTypes.map(e => ({ ...e, mtbfDist: undefined, mttrDist: undefined })) };
    const k = buildKpis(plain, buildEngine(plain, 3, 0, 500).runAll());
    expect(k.resources[0].availabilityPct).toBeUndefined();
  });
});
