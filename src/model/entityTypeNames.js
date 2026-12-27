// Entity type names must be unique: macros, conditions and filters refer to a type by name,
// so two types with one name would be mixed up in a run. Case and surrounding spaces do not
// make a name different ("Server" and "server " clash).

const key = (name) => String(name ?? "").trim().toLowerCase();

/** The other entity type that already uses `name`, or undefined. `exceptId` is the type being renamed. */
export function findNameClash(types, name, exceptId) {
  const k = key(name);
  if (!k) return undefined;
  return (Array.isArray(types) ? types : []).find((t) => t && t.id !== exceptId && key(t.name) === k);
}

export const clashMessage = (name) =>
  `There is already an entity type called "${String(name).trim()}". Names must be different, so choose another.`;
