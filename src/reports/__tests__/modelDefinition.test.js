import { describe, test, expect } from 'vitest';
import { buildModelDefinitionHtml } from '../reportGenerator.js';
import { modelFacts, fmtServerCapacity, fmtBreakdown } from '../modelText.js';
import { buildModelDescriptionPrompt } from '../../llm/prompts.js';

const model = {
  name: 'Plant',
  timeUnit: 'hours',
  experimentDefaults: { maxSimTime: 43800, warmupPeriod: 100, replications: 10 },
  entityTypes: [
    { id: 'Order', name: 'Order', role: 'customer', attrDefs: [{ name: 'tonnes', valueType: 'number', defaultValue: 3 }] },
    { id: 'Drawer', name: 'Drawer', role: 'server', count: 2,
      mtbfDist: 'Exponential', mtbfDistParams: { mean: '200' },
      mttrDist: 'Triangular', mttrDistParams: { min: '2', mode: '6', max: '20' }, failureScope: 'unit' },
    { id: 'Crew', name: 'Crew', role: 'server', count: 3,
      schedulePattern: { type: 'weekly', mode: 'absolute', defaultCapacity: 0, periods: [
        { dayOfWeek: 1, start: '09:00', end: '17:00', capacity: 3 },
        { dayOfWeek: 2, start: '09:00', end: '17:00', capacity: 3 },
        { dayOfWeek: 3, start: '09:00', end: '17:00', capacity: 3 } ] },
      turnaroundDist: 'Fixed', turnaroundDistParams: { value: '10' } },
    { id: 'Press', name: 'Press', role: 'server', count: 1,
      shiftSchedule: [{ time: '0', capacity: 1 }, { when: { variable: 'Queue.Q.length', operator: '>=', value: 5 }, capacity: 2 }] },
  ],
  queues: [{ id: 'Q', name: 'Q', customerType: 'Order', balkProbability: 0.1, renegeDist: 'Fixed', renegeDistParams: { value: '30' }, overflowDestination: 'Q2' }],
  bEvents: [
    { id: 'A', name: 'Arrive', effect: ['ARRIVE(Order, Q)'], schedules: [{ eventId: 'A', rows: [{ time: 1 }, { time: 2 }] }] },
    { id: 'A2', name: 'Arrive weekly', effect: ['ARRIVE(Order, Q)'], schedules: [{ eventId: 'A2', schedulePattern: { type: 'weekly', periods: [{ dayOfWeek: 1, start: '08:00', end: '12:00', capacity: 4 }] } }] },
  ],
  cEvents: [],
  sections: [{ id: 's1', name: 'Drawing', description: 'Rod is drawn to wire.', memberIds: ['Q', 'Drawer'] }],
};

describe('model definition covers breakdowns and the rest of the model', () => {
  const html = buildModelDefinitionHtml(model);

  test('breakdowns are listed with frequency, repair time and scope', () => {
    expect(html).toContain('Breakdowns and turnaround');
    expect(html).toContain('Exponential, mean 200 hours');
    expect(html).toContain('Triangular (2, 6, 20) hours');
    expect(html).toContain('one server at a time fails');
  });

  test('a resource with no breakdown is not listed as breaking down', () => {
    const only = buildModelDefinitionHtml({ ...model, entityTypes: model.entityTypes.filter(e => e.id !== 'Drawer' && e.id !== 'Crew') });
    expect(only).not.toContain('Breakdowns and turnaround');
  });

  test('turnaround, weekly pattern and condition-based shifts are shown', () => {
    expect(html).toContain('Fixed 10 hours');
    expect(html).toContain('Mon–Wed 09:00–17:00: 3');
    expect(html).toContain('2 when Queue.Q.length &gt;= 5');
    expect(html).not.toContain('undefined');
  });

  test('overview reads the run settings from experimentDefaults', () => {
    expect(html).toContain('43800 hours');
    expect(html).toContain('>10<');
  });

  test('queue waiting rules, planned arrivals and sections appear', () => {
    expect(html).toContain('10% decline to join');
    expect(html).toContain('give up after Fixed 30 hours');
    expect(html).toContain('overflow to Q2');
    expect(html).toContain('Planned timetable (2 rows)');
    expect(html).toContain('Weekly pattern: Mon 08:00–12:00: 4 per hour');
    expect(html).toContain('Rod is drawn to wire.');
  });
});

describe('shared wording', () => {
  test('pool scope reads as the whole pool', () => {
    expect(fmtBreakdown({ mtbfDist: 'Exponential', mtbfDistParams: { mean: 5 }, failureScope: 'pool' }, 'mins').scope).toContain('whole pool');
  });
  test('fixed capacity', () => {
    expect(fmtServerCapacity({ count: 4 })).toBe('Fixed at 4');
  });
  test('AI description prompt carries breakdown figures', () => {
    const facts = modelFacts(model);
    expect(facts.resources.find(r => r.name === 'Drawer').breakdowns).toContain('Exponential, mean 200 hours');
    const prompt = buildModelDescriptionPrompt(model);
    const text = JSON.stringify(prompt.messages);
    expect(text).toContain('Exponential, mean 200 hours');
    expect(text).toContain('Rod is drawn to wire.');
  });
});
