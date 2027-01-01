// Plain-text wording for parts of a model (distributions, capacity over time, breakdowns,
// timings). One place, so the printed definition, the reports, the AI description and the
// AI export all describe the same things the same way.

export function fmtDist(dist, params = {}) {
  if (!dist) return null;
  const p = params || {};
  const d = String(dist).toLowerCase();
  if (d === 'exponential' || d === 'exp') {
    const mean = p.mean ?? (p.rate != null ? (1 / p.rate) : null);
    return mean != null ? `Exponential, mean ${mean}` : 'Exponential';
  }
  if (d === 'uniform') {
    if (p.min != null && p.max != null) return `Uniform ${p.min}–${p.max}`;
    return 'Uniform';
  }
  if (d === 'normal' || d === 'gaussian') {
    if (p.mean != null && p.std != null) return `Normal, mean ${p.mean} SD ${p.std}`;
    return 'Normal';
  }
  if (d === 'triangular' || d === 'triangle') {
    if (p.min != null && p.mode != null && p.max != null) return `Triangular (${p.min}, ${p.mode}, ${p.max})`;
    return 'Triangular';
  }
  if (d === 'lognormal' || d === 'log-normal') {
    if (p.mean != null && p.std != null) return `Log-normal, mean ${p.mean} SD ${p.std}`;
    return 'Log-normal';
  }
  if (d === 'fixed' || d === 'constant' || d === 'deterministic') {
    return p.value != null ? `Fixed ${p.value}` : 'Fixed';
  }
  if (d === 'erlang') {
    return p.k != null && p.mean != null ? `Erlang-${p.k}, mean ${p.mean}` : 'Erlang';
  }
  if (d === 'piecewise') {
    const periods = Array.isArray(p.periods) ? p.periods : [];
    if (!periods.length) return 'Time-varying';
    const descs = periods.map(period => {
      const t = period.startTime ?? period.time ?? 0;
      const pd = period.dist || period.distribution?.dist;
      const pp = period.distParams || period.params || period.distribution?.distParams || {};
      return `t=${t}: ${pd ? fmtDist(pd, pp) : 'Fixed'}`;
    });
    return `Time-varying (${periods.length} period${periods.length !== 1 ? 's' : ''}): ${descs.join('; ')}`;
  }
  if (d === 'schedule' || d === 'plan') {
    const rows = p.rows || p.periods || [];
    return rows.length ? `Scheduled (${rows.length} period${rows.length !== 1 ? 's' : ''})` : 'Scheduled';
  }
  if (d === 'empirical') {
    const vals = Array.isArray(p.values) ? p.values : [];
    return vals.length ? `Empirical (${vals.length} values)` : 'Empirical';
  }
  if (d === 'serverattr' || d === 'server-attr' || d === 'server_attr') return p.attr ? `Server attr: ${p.attr}` : 'Server attribute';
  if (d === 'entityattr' || d === 'entity-attr' || d === 'entity_attr') return p.attr ? `Entity attr: ${p.attr}` : 'Entity attribute';
  return dist;
}


const DAY_NAMES = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// "Mon–Fri", "Mon, Wed, Sat" from a list of ISO day numbers (1 = Monday).
export function fmtDays(days = []) {
  const d = [...new Set(days)].filter(n => n >= 1 && n <= 7).sort((a, b) => a - b);
  if (!d.length) return '';
  const runs = [];
  for (const n of d) {
    const last = runs[runs.length - 1];
    if (last && last[1] === n - 1) last[1] = n; else runs.push([n, n]);
  }
  return runs.map(([a, b]) => (a === b ? DAY_NAMES[a] : b === a + 1 ? `${DAY_NAMES[a]}, ${DAY_NAMES[b]}` : `${DAY_NAMES[a]}–${DAY_NAMES[b]}`)).join(', ');
}

// A weekly pattern as readable lines, grouping days that share the same hours and capacity.
export function fmtWeeklyPattern(pattern, { perHour = false } = {}) {
  if (!pattern || !Array.isArray(pattern.periods) || !pattern.periods.length) return null;
  const multiplier = pattern.mode === 'multiplier';
  const groups = new Map();
  for (const per of pattern.periods) {
    const cap = multiplier ? `${Math.round(Number(per.capacity) * 100)}% of ${pattern.baseCapacity ?? '?'}` : `${per.capacity}${perHour ? ' per hour' : ''}`;
    const key = `${per.start}–${per.end}: ${cap}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(Number(per.dayOfWeek));
  }
  const lines = [...groups.entries()].map(([k, days]) => `${fmtDays(days)} ${k}`);
  const other = pattern.defaultCapacity != null && pattern.defaultCapacity !== '' ? `otherwise ${pattern.defaultCapacity}` : null;
  const ex = Array.isArray(pattern.exceptions) && pattern.exceptions.length ? `${pattern.exceptions.length} exception date${pattern.exceptions.length !== 1 ? 's' : ''}` : null;
  return [...lines, other, ex].filter(Boolean).join('; ');
}

export function fmtDistTime(dist, params, unit) {
  const d = fmtDist(dist, params);
  return d ? `${d} ${unit}` : null;
}

// A resource's capacity over time: fixed count, timed or condition-triggered shifts, or a weekly pattern.
export function fmtServerCapacity(e) {
  if (e.schedulePattern?.type === 'weekly') {
    const txt = fmtWeeklyPattern(e.schedulePattern);
    return `Weekly pattern${txt ? `: ${txt}` : ''}`;
  }
  const shifts = Array.isArray(e.shiftSchedule) ? e.shiftSchedule : [];
  if (shifts.length) {
    return 'Shifts: ' + shifts.map(s => {
      if (s.when) {
        const v = String(s.when.variable || '').replace(/^entity\./i, '');
        return `${s.capacity} when ${v} ${s.when.operator || s.when.op || '='} ${s.when.value}`;
      }
      return `${s.capacity} from t=${s.time}`;
    }).join('; ');
  }
  return `Fixed at ${e.count ?? 1}`;
}

// Breakdowns: how often a resource fails, how long repairs take, and what fails.
export function fmtBreakdown(e, timeUnit) {
  if (!e.mtbfDist) return null;
  const every = fmtDistTime(e.mtbfDist, e.mtbfDistParams, timeUnit);
  const fix = e.mttrDist ? fmtDistTime(e.mttrDist, e.mttrDistParams, timeUnit) : null;
  const scope = (e.failureScope || 'unit') === 'pool'
    ? 'the whole pool fails together'
    : 'one server at a time fails';
  return { every, fix, scope };
}

export function fmtAttrDefs(attrDefs = []) {
  return (attrDefs || []).filter(a => a && a.name).map(a => {
    const bits = [a.valueType || 'number'];
    if (a.defaultValue != null && a.defaultValue !== '') bits.push(`default ${a.defaultValue}`);
    if (a.dist) bits.push(fmtDist(a.dist, a.distParams) || a.dist);
    return `${a.name} (${bits.join(', ')})`;
  }).join('; ');
}

// How one timing entry on an event is driven: a distribution, a weekly pattern, a
// list of planned times or rows, or a stored timetable.
export function fmtTiming(schedules = [], unit = '') {
  const parts = [];
  for (const s of schedules || []) {
    let t = null;
    if (s.dist) t = fmtDistTime(s.dist, s.distParams, s.unit || unit);
    else if (s.schedulePattern?.type === 'weekly') t = `Weekly pattern: ${fmtWeeklyPattern(s.schedulePattern, { perHour: true }) || 'no periods'}`;
    else if (s.scheduleRef) t = 'Stored timetable';
    else if (Array.isArray(s.rows) && s.rows.length) t = `Planned timetable (${s.rows.length} row${s.rows.length !== 1 ? 's' : ''})`;
    else if (Array.isArray(s.times) && s.times.length) t = `Planned times (${s.times.length})`;
    if (t) parts.push(s.isRenege ? `${t} (patience timer)` : t);
  }
  return parts.join('; ');
}


// Waiting rules on a queue (balking, patience, overflow) as short phrases.
export function fmtQueueRules(q, timeUnit = 'mins') {
  const rules = [];
  const bp = Number(q.balkProbability);
  if (Number.isFinite(bp) && bp > 0) rules.push(`${Math.round(bp * 1000) / 10}% decline to join`);
  if (q.balkCondition) {
    const c = q.balkCondition;
    const text = typeof c === 'string' ? c : `${String(c.variable || '').replace(/^Queue\./, '')} ${c.operator || ''} ${c.value ?? ''}`.trim();
    rules.push(`decline to join when ${text}`);
  }
  if (q.renegeDist) rules.push(`give up after ${fmtDistTime(q.renegeDist, q.renegeDistParams, timeUnit)}`);
  if (q.overflowDestination) rules.push(`overflow to ${q.overflowDestination}`);
  return rules;
}

// What the model says about its resources, queues and sections, in plain words,
// for the AI description and the AI export. Only what is set is included.
export function modelFacts(model = {}) {
  const unit = model.timeUnit || 'mins';
  const resources = (model.entityTypes || []).filter(e => e.role === 'server').map(e => {
    const out = { name: e.name, servers: e.count ?? 1, capacity: fmtServerCapacity(e) };
    const b = fmtBreakdown(e, unit);
    if (b) out.breakdowns = `fails about every ${b.every}${b.fix ? `, repair takes ${b.fix}` : ''}; ${b.scope}`;
    if (e.turnaroundDist) out.unavailableAfterEachUse = fmtDistTime(e.turnaroundDist, e.turnaroundDistParams, unit);
    if (Array.isArray(e.skills) && e.skills.length) out.skills = e.skills;
    return out;
  });
  const queueRules = (model.queues || []).map(q => ({ name: q.name, rules: fmtQueueRules(q, unit) })).filter(q => q.rules.length);
  const sections = (model.sections || []).filter(s => s.name).map(s => ({ name: s.name, ...(s.description ? { description: s.description } : {}) }));
  return { resources, queueRules, sections };
}
