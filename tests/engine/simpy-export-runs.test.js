// The exported SimPy script is RUN here and compared with Flow's own engine.
//
// The string-matching tests in simpy-export.test.js only check that certain text
// appears in the script. They all passed while scripts gave wrong answers (first
// arrival a step late, one-off events turned into endless arrivals, queue limits
// and give-up times ignored). This file checks the answers instead.
//
// The rule: a script labelled Category 1 (complete) must agree with Flow. Anything
// the script cannot reproduce must make it Category 2 with a NOT SUPPORTED warning.
//
// Needs Python with SimPy (`pip install simpy`). Locally the tests skip without it;
// in CI (CI=true) a missing SimPy is a failure, not a skip.
import { describe, expect, test } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { exportToSimPy } from '../../src/engine/simpy-export.js';
import { runReplicationPayload } from '../../src/engine/worker.js';
import { EXACT_MODELS, THEORY_MODELS } from '../fixtures/known-answer-models.js';

const PY = process.env.PYTHON || 'python3';
// Each test starts Python and runs many replications; on a busy CI runner that can pass the default 15 s.
const SPAWN_TIMEOUT_MS = 120000;
const hasSimpy = spawnSync(PY, ['-I', '-c', 'import simpy'], { encoding: 'utf8' }).status === 0;
if (!hasSimpy && process.env.CI) throw new Error('SimPy is not installed: run `pip install simpy` (the SimPy export tests need it).');
const suite = hasSimpy ? describe : describe.skip;

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'simpy-export-'));
// Lives outside the script folder so `python -I` never imports anything from it.
const driver = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'simpy-driver-')), 'driver.py');
fs.writeFileSync(driver, `
import importlib.util, json, sys
path, reps, base_seed = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
spec = importlib.util.spec_from_file_location("exported", path)
mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
print(json.dumps([mod.run_replication(base_seed + i) for i in range(reps)]))
`);

/** Export with the run settings of the known-answer model, run the Python, return one result per replication. */
function runPython(entry, reps) {
  const model = { ...entry.model, experimentDefaults: { ...(entry.model.experimentDefaults || {}), ...entry.run } };
  const { script, category, warnings } = exportToSimPy(model);
  const file = path.join(work, `${entry.id}.py`);
  fs.writeFileSync(file, script);
  const out = spawnSync(PY, ['-I', driver, file, String(reps), '1000'], { encoding: 'utf8', maxBuffer: 1 << 26, timeout: 120000 });
  return { category, warnings, script, out, results: out.status === 0 ? JSON.parse(out.stdout) : null };
}

function runFlow(entry, reps) {
  const { maxSimTime, warmupPeriod = 0 } = entry.run;
  return [...Array(reps)].map((_, i) => runReplicationPayload({
    replicationIndex: i, model: entry.model, seed: 1000 + i, warmupPeriod, maxSimTime, maxCycles: 1e7, maxCPasses: 1000,
  }).result.summary);
}

const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
const sd = xs => Math.sqrt(xs.reduce((a, x) => a + (x - mean(xs)) ** 2, 0) / Math.max(1, xs.length - 1));

suite('SimPy export: Category 1 scripts give the answers Flow gives (fixed times, exact)', () => {
  for (const entry of EXACT_MODELS) {
    test(entry.name, () => {
      const py = runPython(entry, 1);
      if (py.category === 2) {
        // Honest about a gap: it must say why.
        expect(py.warnings.some(w => /NOT SUPPORTED/.test(w))).toBe(true);
        return;
      }
      expect(py.out.stderr).toBe('');
      expect(py.out.status).toBe(0);
      const flow = runFlow(entry, 1)[0];
      const r = py.results[0];
      expect(r.served).toBe(flow.served);
      expect(r.reneged).toBe(flow.reneged ?? 0);
      expect(r.balked).toBe(flow.balked ?? 0);
      expect(r.avg_sojourn).toBeCloseTo(flow.avgSojourn ?? 0, 3);
      // Utilisation leaves out the warm-up, as Flow's does.
      for (const [name, u] of Object.entries(r.util)) {
        expect(u, `${name} utilisation`).toBeCloseTo(flow.perResource?.[name]?.utilisation ?? 0, 3);
      }
    }, SPAWN_TIMEOUT_MS);
  }
});

// These must stay fully translated: they are the core of what the export promises.
const MUST_BE_COMPLETE = new Set(['mm1', 'mm3', 'md1', 'mm1-loss', 'erlang-a']);

suite('SimPy export: Category 1 scripts give the answers Flow gives (random times, means)', () => {
  for (const entry of THEORY_MODELS) {
    test(entry.name, () => {
      const reps = entry.run.replications;
      const py = runPython(entry, reps);
      if (!MUST_BE_COMPLETE.has(entry.id)) {
        // Allowed to be partial, but only if it says so.
        if (py.category === 2) { expect(py.warnings.some(w => /NOT SUPPORTED/.test(w))).toBe(true); return; }
      }
      expect(py.category).toBe(1);
      expect(py.out.stderr).toBe('');
      const flow = runFlow(entry, reps);
      for (const [label, a, b] of [
        ['served', py.results.map(r => r.served), flow.map(s => s.served)],
        ['balked', py.results.map(r => r.balked), flow.map(s => s.balked ?? 0)],
        ['reneged', py.results.map(r => r.reneged), flow.map(s => s.reneged ?? 0)],
        // Flow averages time in system over everyone who left, those who gave up included; so does the script.
        ['avg time in system', py.results.map(r => r.avg_sojourn), flow.map(s => s.avgSojourn)],
        ['Clerk utilisation', py.results.map(r => r.util.Clerk), flow.map(s => s.perResource.Clerk.utilisation)],
      ]) {
        // Two independent samples of the same thing: allow four standard errors of the gap.
        const se = Math.sqrt(sd(a) ** 2 / a.length + sd(b) ** 2 / b.length);
        const gap = Math.abs(mean(a) - mean(b));
        expect(gap, `${label}: SimPy ${mean(a).toFixed(3)} vs Flow ${mean(b).toFixed(3)}`).toBeLessThanOrEqual(4 * se + 1e-9);
      }
    }, SPAWN_TIMEOUT_MS);
  }
});

suite('SimPy export: what used to go wrong silently', () => {
  const byId = id => [...EXACT_MODELS, ...THEORY_MODELS].find(m => m.id === id);

  test('a job that arrives once at t=0 arrives once, and the first repeating arrival is at its start time', () => {
    // KA 01 (first arrival at 0, then every 10: ten jobs by t=99) and KA 03 (two jobs at t=0, once).
    for (const id of ['single-server', 'two-stages']) {
      const py = runPython(byId(id), 1);
      expect(py.category).toBe(1);
      expect(py.results[0].served).toBe(id === 'single-server' ? 10 : 2);
    }
  });

  test('a queue with a limit turns jobs away instead of holding them back', () => {
    const py = runPython(byId('mm1-loss'), 24);
    expect(py.category).toBe(1);
    expect(mean(py.results.map(r => r.balked))).toBeGreaterThan(100);
    expect(py.script).not.toMatch(/simpy\.Store\(env, capacity/);
  });

  test('a queue with a give-up time lets jobs give up', () => {
    const py = runPython(byId('erlang-a'), 24);
    expect(py.category).toBe(1);
    expect(mean(py.results.map(r => r.reneged))).toBeGreaterThan(1000);
  });

  test('a routing condition the script cannot translate gives valid Python, a warning and Category 2', () => {
    const entry = byId('round-robin');
    const py = runPython(entry, 1);
    expect(py.out.status, py.out.stderr).toBe(0);
    expect(py.category).toBe(2);
    expect(py.warnings.some(w => /NOT SUPPORTED: routing condition/.test(w))).toBe(true);
  });

  test('breakdowns that the script leaves out are flagged, not silently dropped', () => {
    const model = {
      ...byId('single-server').model,
      entityTypes: byId('single-server').model.entityTypes.map(e => e.role === 'server'
        ? { ...e, mtbfDist: 'Exponential', mtbfDistParams: { mean: '50' }, mttrDist: 'Fixed', mttrDistParams: { value: '5' } } : e),
    };
    const { category, warnings } = exportToSimPy(model);
    expect(category).toBe(2);
    expect(warnings.some(w => /NOT SUPPORTED: breakdowns on "Clerk"/.test(w))).toBe(true);
  });

  test('a duration read from the job (EntityAttr) is translated, not replaced by 1.0', () => {
    const base = byId('single-server').model;
    const model = {
      ...base,
      entityTypes: base.entityTypes.map(e => e.role === 'customer' ? { ...e, attrDefs: [{ id: 'hours', name: 'hours', valueType: 'number', dist: 'Fixed', distParams: { value: '2' } }] } : e),
      cEvents: base.cEvents.map(c => ({ ...c, cSchedules: (c.cSchedules || []).map(s => ({ ...s, dist: 'EntityAttr', distParams: { attr: 'hours' } })) })),
    };
    const { script, warnings } = exportToSimPy(model);
    expect(script).toContain('_entity_attr(entity, "hours")');
    expect(warnings.some(w => /EntityAttr/.test(w))).toBe(false);
  });
});
