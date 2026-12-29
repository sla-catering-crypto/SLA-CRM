import { createDecipheriv, createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const directory = resolve(process.argv[2] ?? "");
const key = Buffer.from(process.env.BACKUP_ENCRYPTION_KEY ?? "", "base64");
if (!process.argv[2] || key.length !== 32) throw new Error("Provide a backup directory and 32-byte backup key.");
const complete = JSON.parse(await readFile(join(directory, "complete.json"), "utf8"));
if (![1, 2].includes(complete.format)) throw new Error("Unsupported backup format.");

async function decrypt(file, info) {
  const cipherText = await readFile(join(directory, file));
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(info.iv, "base64"));
  decipher.setAuthTag(Buffer.from(info.tag, "base64"));
  const plain = Buffer.concat([decipher.update(cipherText), decipher.final()]);
  if (createHash("sha256").update(plain).digest("hex") !== info.sha256) throw new Error("Backup hash mismatch.");
  return plain;
}

const manifest = JSON.parse((await decrypt("manifest.enc", complete.manifest)).toString("utf8"));
await decrypt("database.dump.enc", manifest.database);
for (const object of manifest.objects) await decrypt(object.file, object);
if (manifest.objects.length !== complete.objectCount) throw new Error("Backup count mismatch.");
if (complete.format === 2 && (!Array.isArray(manifest.privateBuckets)
  || manifest.privateBuckets.length !== complete.privateBucketCount
  || manifest.objects.some((object) => !manifest.privateBuckets.includes(object.bucketId)))) {
  throw new Error("Private Storage bucket manifest mismatch.");
}
process.stdout.write(`Encrypted backup verified: ${manifest.objects.length} private objects.\n`);
