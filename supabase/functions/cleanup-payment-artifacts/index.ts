import { createClient } from "npm:@supabase/supabase-js@2";

const bucket = "payment-artifacts";
const billBucket = "sla-private-bills";
const maxAgeMs = 7 * 24 * 60 * 60 * 1000;

function tokenMatches(actual: string | null, expected: string) {
  if (!actual?.startsWith("Bearer ")) return false;
  const provided = new TextEncoder().encode(actual.slice("Bearer ".length));
  const configured = new TextEncoder().encode(expected);
  if (provided.length !== configured.length) return false;
  let difference = 0;
  for (let index = 0; index < provided.length; index += 1) difference |= provided[index] ^ configured[index];
  return difference === 0;
}

Deno.serve(async (request) => {
  const expectedToken = Deno.env.get("PAYMENT_ARTIFACT_CLEANUP_TOKEN");
  if (!expectedToken || !tokenMatches(request.headers.get("authorization"), expectedToken)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const url = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceRoleKey) return Response.json({ error: "storage cleanup is not configured" }, { status: 503 });

  const supabase = createClient(url, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const [upiResult, proofResult, expenseBillsResult] = await Promise.all([
    supabase.from("upi_payment_accounts").select("qr_image_path").neq("qr_image_path", ""),
    supabase.from("money_movement_payment_details").select("proof_path").neq("proof_path", ""),
    supabase.from("expense_attachments").select("object_path"),
  ]);
  if (upiResult.error || proofResult.error || expenseBillsResult.error) return Response.json({ error: "could not read artifact references" }, { status: 503 });

  const referenced = new Set([
    ...(upiResult.data ?? []).map((row) => row.qr_image_path),
    ...(proofResult.data ?? []).map((row) => row.proof_path),
    ...(expenseBillsResult.data ?? []).map((row) => row.object_path),
  ]);
  const cutoff = Date.now() - maxAgeMs;
  const removed: string[] = [];
  const owners: string[] = [];

  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.storage.from(bucket).list("", { limit: 1000, offset });
    if (error) return Response.json({ error: "could not list artifact owners" }, { status: 503 });
    owners.push(...(data ?? []).filter((item) => !item.id).map((item) => item.name));
    if (!data || data.length < 1000) break;
  }

  for (const ownerId of owners) {
    for (const kind of ["upi", "proofs"]) {
      const stalePaths: string[] = [];
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await supabase.storage.from(bucket).list(`${ownerId}/${kind}`, { limit: 1000, offset });
        if (error) return Response.json({ error: "could not list private artifacts" }, { status: 503 });
        stalePaths.push(...(data ?? []).filter((item) => {
          const path = `${ownerId}/${kind}/${item.name}`;
          const created = item.created_at ? Date.parse(item.created_at) : Number.NaN;
          return Number.isFinite(created) && created < cutoff && !referenced.has(path);
        }).map((item) => `${ownerId}/${kind}/${item.name}`));
        if (!data || data.length < 1000) break;
      }
      for (let offset = 0; offset < stalePaths.length; offset += 1000) {
        const stale = stalePaths.slice(offset, offset + 1000);
        const { error: removeError } = await supabase.storage.from(bucket).remove(stale);
        if (removeError) return Response.json({ error: "could not remove stale artifacts" }, { status: 503 });
        removed.push(...stale);
      }
    }
  }

  const billOwners: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.storage.from(billBucket).list("", { limit: 1000, offset });
    if (error) return Response.json({ error: "could not list bill owners" }, { status: 503 });
    billOwners.push(...(data ?? []).filter((item) => !item.id).map((item) => item.name));
    if (!data || data.length < 1000) break;
  }
  for (const ownerId of billOwners) {
    const expenseFolders: string[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase.storage.from(billBucket).list(ownerId, { limit: 1000, offset });
      if (error) return Response.json({ error: "could not list bill folders" }, { status: 503 });
      expenseFolders.push(...(data ?? []).filter((item) => !item.id).map((item) => item.name));
      if (!data || data.length < 1000) break;
    }
    const stalePaths: string[] = [];
    for (const expenseId of expenseFolders) {
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await supabase.storage.from(billBucket).list(`${ownerId}/${expenseId}`, { limit: 1000, offset });
        if (error) return Response.json({ error: "could not list bill attachments" }, { status: 503 });
        stalePaths.push(...(data ?? []).filter((item) => {
          const path = `${ownerId}/${expenseId}/${item.name}`;
          const created = item.created_at ? Date.parse(item.created_at) : Number.NaN;
          return Boolean(item.id) && Number.isFinite(created) && created < cutoff && !referenced.has(path);
        }).map((item) => `${ownerId}/${expenseId}/${item.name}`));
        if (!data || data.length < 1000) break;
      }
    }
    for (let offset = 0; offset < stalePaths.length; offset += 1000) {
      const stale = stalePaths.slice(offset, offset + 1000);
      const { error: removeError } = await supabase.storage.from(billBucket).remove(stale);
      if (removeError) return Response.json({ error: "could not remove stale bill files" }, { status: 503 });
      removed.push(...stale);
    }
  }

  return Response.json({ ok: true, removed_count: removed.length });
});
