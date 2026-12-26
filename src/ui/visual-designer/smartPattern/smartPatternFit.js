// Does a proposed change fit the model it is meant to change? Three plain checks, none of which
// need the AI: it must not build a second model beside the existing one, it must reuse staff that
// already exist (by name), and "each service" must mean every service.

const effectText = (effect) => (Array.isArray(effect) ? effect.join(" ") : String(effect || ""));
const norm = (name) => String(name || "").toLowerCase().replace(/[\s_\-()]+/g, "").replace(/\d+$/, "").replace(/s$/, "");

const hasArrive = (b) => /ARRIVE\s*\(/i.test(effectText(b.effect));

/** Staff named in a service rule: the ASSIGN or COSEIZE arguments after the queue. */
export function staffInRule(rule) {
  const text = effectText(rule.effect);
  const out = new Set();
  for (const m of text.matchAll(/\b(ASSIGN|COSEIZE)\s*\(([^)]*)\)/gi)) {
    const args = m[2].split(",").map(a => a.trim().replace(/^["']|["']$/g, "")).filter(Boolean);
    const staff = m[1].toUpperCase() === "COSEIZE" ? args.slice(1) : args.slice(1, 2);
    for (const s of staff) if (!/^ANY$/i.test(s)) out.add(s);
  }
  return out;
}

const serviceRules = (model) => (model.cEvents || []).filter(c => staffInRule(c).size > 0);

/** @returns {{level: "warn"|"error", title: string, text: string}[]} */
export function checkFit(before, after, changes) {
  const findings = [];
  const hadModel = (before?.queues?.length || 0) + (before?.cEvents?.length || 0) + (before?.bEvents?.length || 0) > 0;
  if (!hadModel) return findings;

  const added = (section) => changes.added.filter(c => c.section === section);
  const changed = (section) => changes.changed.filter(c => c.section === section);

  // 1. A second model built beside the first, touching nothing in it.
  const addedArrivals = (after.bEvents || []).filter(b => added("bEvents").some(a => a.name === b.name) && hasArrive(b));
  const hadArrivals = (before.bEvents || []).some(hasArrive);
  const touchedExisting = changed("queues").length + changed("cEvents").length + changed("bEvents").length;
  if (hadArrivals && addedArrivals.length && added("queues").length && added("cEvents").length && !touchedExisting) {
    findings.push({
      level: "warn", title: "Built beside your model",
      text: "This adds new arrivals, a queue and a service next to what you already have, and changes none of it. That is right if you asked for a separate stream (a pharmacy with its own arrivals, say). If you meant your existing service, ask again.",
    });
  }

  // 2. New staff that are really the staff already in the model.
  const existing = (before.entityTypes || []).filter(t => t.role === "server");
  for (const type of (after.entityTypes || []).filter(t => t.role === "server" && added("entityTypes").some(a => a.name === t.name))) {
    const same = existing.find(e => norm(e.name) === norm(type.name));
    if (same) findings.push({
      level: "warn", title: `${type.name} may already exist`,
      text: `You already have ${same.name}. Using it keeps its numbers and shifts; a second one starts again from scratch.`,
    });
  }

  // 3. "Each service" means all of them: staff the change starts using in some services should be in all.
  const rules = serviceRules(after);
  if (rules.length > 1) {
    const countUsing = (model, staff) => serviceRules(model).filter(r => staffInRule(r).has(staff)).length;
    const everyStaff = new Set(rules.flatMap(r => [...staffInRule(r)]));
    for (const staff of everyStaff) {
      if (countUsing(after, staff) <= countUsing(before, staff)) continue; // not newly used by this change
      const missing = rules.filter(r => !staffInRule(r).has(staff)).map(r => r.name);
      if (missing.length) findings.push({
        level: "warn", title: `Not every service uses ${staff}`,
        text: `${missing.join(", ")} still ${missing.length === 1 ? "doesn't" : "don't"} need ${staff}. If you meant every service, ask again; if you meant only some, that's fine.`,
      });
    }
  }
  return findings;
}
