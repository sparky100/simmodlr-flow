// Suspended users are locked out of Flow data by restrictive RLS; normal users
// are unaffected. Migration 20270102120000_suspended_users_locked_out.sql.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanupAccounts, createSignedInAccount, promoteToAdmin, serviceClient } from "./support/harness.js";

const service = serviceClient();
let normal, suspended, admin, suspendedModelId;

beforeAll(async () => {
  normal = await createSignedInAccount(service, "susp-normal", "Normal User");
  suspended = await createSignedInAccount(service, "susp-user", "Suspended User");
  const { data, error } = await suspended.client
    .from("des_models")
    .insert({ owner_id: suspended.id, name: "Before suspension", visibility: "private",
      model_json: { schemaVersion: 1, entityTypes: [], bEvents: [], cEvents: [], queues: [] } })
    .select("id").single();
  if (error) throw new Error(error.message);
  suspendedModelId = data.id;
  // The profiles guard trigger only lets an admin change `suspended`.
  admin = await createSignedInAccount(service, "susp-admin", "Admin");
  await promoteToAdmin(service, admin.id);
  const upd = await admin.client.from("profiles").update({ suspended: true }).eq("id", suspended.id);
  if (upd.error) throw new Error(upd.error.message);
}, 60000);

afterAll(async () => {
  await cleanupAccounts(service, [normal, suspended, admin]);
});

describe("suspended users", () => {
  it("cannot read their own models", async () => {
    const { data } = await suspended.client.from("des_models").select("id").eq("id", suspendedModelId);
    expect(data ?? []).toHaveLength(0);
  });
  it("cannot create or change models", async () => {
    const ins = await suspended.client.from("des_models")
      .insert({ owner_id: suspended.id, name: "After suspension", visibility: "private", model_json: {} });
    expect(ins.error).not.toBeNull();
    const upd = await suspended.client.from("des_models").update({ name: "renamed" }).eq("id", suspendedModelId).select("id");
    expect(upd.data ?? []).toHaveLength(0);
    const { data } = await service.from("des_models").select("name").eq("id", suspendedModelId).single();
    expect(data.name).toBe("Before suspension");
  });
  it("can still read their own profile (for the suspension screen)", async () => {
    const { data } = await suspended.client.from("profiles").select("suspended").eq("id", suspended.id).single();
    expect(data.suspended).toBe(true);
  });
  it("leaves a normal user unaffected", async () => {
    const ins = await normal.client.from("des_models")
      .insert({ owner_id: normal.id, name: "Normal model", visibility: "private",
        model_json: { schemaVersion: 1, entityTypes: [], bEvents: [], cEvents: [], queues: [] } })
      .select("id").single();
    expect(ins.error).toBeNull();
    const { data } = await normal.client.from("des_models").select("id").eq("id", ins.data.id);
    expect(data).toHaveLength(1);
  });
});
