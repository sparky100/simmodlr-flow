// Does a proposed change fit the model it is meant to change? Three plain checks, none of which
// need the AI: it must not build a second model beside the existing one, it must reuse staff that
// already exist (by name), and "each service" must mean every service.

const effectText = (effect) => (Array.isArray(effect) ? effect.join(" ") : String(effect || ""));
const norm = (name) => String(name || "").toLowerCase().replace(/[\s_\-()]+/g, "").replace(/\d+$/, "").replace(/s$/, "");

const hasArrive = (b) => /ARRIVE\s*\(/i.test(effectText(b.effect));

/** The arguments of every call to a macro like ASSIGN(...), reading balanced brackets so a name such as "Room (Adults)" stays whole. */
export function macroCalls(text, names = ["ASSIGN", "COSEIZE"]) {
  const out = [];
  const re = new RegExp(`\\b(${names.join("|")})\\s*\\(`, "gi");
  let m;
  while ((m = re.exec(text))) {
    let depth = 1; let i = re.lastIndex; let cur = ""; const args = [];
    for (; i < text.length && depth > 0; i++) {
      const ch = text[i];
      if (ch === "(") depth++;
      else if (ch === ")") { depth--; if (depth === 0) break; }
      if (ch === "," && depth === 1) { args.push(cur.trim()); cur = ""; } else cur += ch;
    }
    args.push(cur.trim());
    out.push({ name: m[1].toUpperCase(), args: args.map(a => a.replace(/^["']|["']$/g, "")).filter(Boolean) });
    re.lastIndex = i;
  }
  return out;
}

/** Staff named in a service rule: the ASSIGN or COSEIZE arguments after the queue. */
export function staffInRule(rule) {
  const out = new Set();
  for (const call of macroCalls(effectText(rule.effect))) {
    const staff = call.name === "COSEIZE" ? call.args.slice(1) : call.args.slice(1, 2);
    for (const s of staff) if (!/^ANY$/i.test(s)) out.add(s);
  }
  return out;
}

const serviceRules = (model) => (model.cEvents || []).filter(c => staffInRule(c).size > 0);

/** @returns {{level: "warn"|"error", title: string, text: string}[]} */
export function checkFit(before, after, changes) {
  const findings = [];
  // Staff must be staff: a service run by something set up as a customer never gets served.
  const roleOf = new Map((after.entityTypes || []).map(t => [t.name, t.role]));
  const wrongRole = [...new Set(serviceRules(after).flatMap(r => [...staffInRule(r)]))].filter(n => roleOf.has(n) && roleOf.get(n) !== "server");
  for (const name of wrongRole) {
    findings.push({
      level: "error", title: `${name} is set up as a customer`,
      text: `A service needs ${name} to be staff, but ${name} is a type of customer who arrives and queues, so nobody would ever be served.`,
    });
  }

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

  // 2b. Who ran the service before is no longer in it (and nobody asked).
  for (const r of replacedStaff(before, after)) {
    findings.push({
      level: "warn", title: `${r.service} no longer uses ${r.existing.join(" and ")}`,
      text: `${r.added.join(" and ")} replace${r.added.length === 1 ? "s" : ""} it. If ${r.existing.length > 1 ? "they are" : "it is"} one of them, say so and it will be renamed instead, keeping its numbers and shifts.`,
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


const idByName = (model) => new Map((model.entityTypes || []).map(t => [t.name, t.id]));

/**
 * Who runs each existing service, and does the proposal still use any of them? A service whose existing
 * staff are all gone from it, replaced by newly added staff, is a guess about who the existing server is.
 * Staff are compared by id, so renaming the Server to Nurse (same id) counts as still using it.
 * @returns {{service: string, existing: string[], added: string[]}[]}
 */
export function replacedStaff(before, after) {
  const beforeIds = idByName(before);
  const afterIds = idByName(after);
  const beforeTypeIds = new Set(beforeIds.values());
  const out = [];
  for (const rule of serviceRules(before)) {
    const existing = [...staffInRule(rule)];
    const existingIds = existing.map(n => beforeIds.get(n)).filter(Boolean);
    if (!existingIds.length) continue;
    const now = (after.cEvents || []).find(c => c.id === rule.id);
    if (!now) continue;
    const nowNames = [...staffInRule(now)];
    const nowIds = nowNames.map(n => afterIds.get(n)).filter(Boolean);
    if (nowIds.some(id => existingIds.includes(id))) continue; // an existing member of staff still runs it
    const added = nowNames.filter(n => !beforeTypeIds.has(afterIds.get(n)));
    if (added.length) out.push({ service: rule.name, existing, added });
  }
  return out;
}

const joinOr = (list) => (list.length > 1 ? `${list.slice(0, -1).join(", ")} or ${list[list.length - 1]}` : list[0]);

/**
 * The one question to ask before replacing who runs a service: "is the Server the nurse, the doctor, or someone else?".
 * Asked at most once per conversation; null when nothing was replaced or it has been asked.
 */
export function staffQuestion(before, after, turns = []) {
  if (turns.some(t => t?.role === "assistant" && t.asked === "staff")) return null;
  const replaced = replacedStaff(before, after);
  if (!replaced.length) return null;
  const existing = [...new Set(replaced.flatMap(r => r.existing))];
  const added = [...new Set(replaced.flatMap(r => r.added))];
  const running = existing.length > 1 ? `${existing.join(" and ")}` : existing[0];
  return `Your ${replaced.length > 1 ? "services are" : "service is"} run by ${running}. Is that the ${joinOr(added.map(n => n.toLowerCase()))}, or someone else?`;
}
