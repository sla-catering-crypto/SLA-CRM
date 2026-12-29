// Encrypted, independent Supabase Cloud backup. Run only in a protected environment.
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";
import { pipeline } from "node:stream/promises";
import { createClient } from "@supabase/supabase-js";

const required = ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "PGDATABASE", "BACKUP_ENCRYPTION_KEY", "BACKUP_DIR"];
for (const name of required) if (!process.env[name]) throw new Error(`Missing backup environment variable: ${name}`);
const key = Buffer.from(process.env.BACKUP_ENCRYPTION_KEY, "base64");
if (key.length !== 32) throw new Error("BACKUP_ENCRYPTION_KEY must decode to 32 bytes.");
const destination = resolve(process.env.BACKUP_DIR);
await mkdir(destination, { recursive: true, mode: 0o700 });
const directory = await mkdtemp(join(destination, "sla-cloud-"));
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function metadata(data, iv, tag) {
  return { iv: iv.toString("base64"), tag: tag.toString("base64"), sha256: createHash("sha256").update(data).digest("hex") };
}

async function encryptBuffer(data, fileName) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(data), cipher.final()]);
  await writeFile(join(directory, fileName), ciphertext, { mode: 0o600 });
  return metadata(data, iv, cipher.getAuthTag());
}

async function databaseBackup() {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const digest = createHash("sha256");
  const dump = spawn("pg_dump", ["--format=custom", "--no-owner", "--no-privileges"], {
    env: process.env, stdio: ["ignore", "pipe", "pipe"],
  });
  dump.stderr.resume();
  dump.stdout.on("data", (chunk) => digest.update(chunk));
  const exit = new Promise((resolveExit, rejectExit) => {
    dump.on("error", rejectExit);
    dump.on("close", resolveExit);
  });
  await pipeline(dump.stdout, cipher, createWriteStream(join(directory, "database.dump.enc"), { mode: 0o600 }));
  const code = await exit;
  if (code !== 0) throw new Error(`pg_dump failed (exit ${code}).`);
  return { iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), sha256: digest.digest("hex") };
}

async function listObjects(bucketId, prefix = "") {
  const paths = [];
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await supabase.storage.from(bucketId).list(prefix, { limit: 100, offset });
    if (error) throw new Error("Private object listing failed.");
    for (const item of data ?? []) {
      const path = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id) paths.push(path);
      else paths.push(...await listObjects(bucketId, path));
    }
    if (!data || data.length < 100) break;
  }
  return paths;
}

try {
  const database = await databaseBackup();
  const { data: buckets, error: bucketError } = await supabase.storage.listBuckets();
  if (bucketError || !buckets) throw new Error("Private Storage bucket inventory failed.");
  const privateBuckets = buckets.filter((bucket) => bucket.public === false).map((bucket) => bucket.id).sort();
  const objects = [];
  for (const bucketId of privateBuckets) {
    for (const path of await listObjects(bucketId)) {
      const { data, error } = await supabase.storage.from(bucketId).download(path);
      if (error || !data) throw new Error("Private object download failed.");
      const file = `${randomBytes(16).toString("hex")}.enc`;
      const bytes = Buffer.from(await data.arrayBuffer());
      objects.push({ bucketId, path, file, ...await encryptBuffer(bytes, file) });
    }
  }
  const manifest = Buffer.from(JSON.stringify({ format: 2, createdAt: new Date().toISOString(), privateBuckets, database, objects }));
  const manifestMeta = await encryptBuffer(manifest, "manifest.enc");
  await writeFile(join(directory, "complete.json"), JSON.stringify({ format: 2, manifest: manifestMeta, privateBucketCount: privateBuckets.length, objectCount: objects.length }), { mode: 0o600 });
  // Output the directory path only; no credentials, object paths or business data.
  process.stdout.write(`${directory}\n`);
} catch (error) {
  await rm(directory, { recursive: true, force: true });
  throw error;
}
