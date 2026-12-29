import { Buffer } from "node:buffer";

export type BoundedBodyResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: "too_large" | "invalid" };

export function isSameOriginRequest(request: Pick<Request, "headers" | "url">): boolean {
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

async function readBoundedBody(request: Request, maxBytes: number): Promise<BoundedBodyResult<Buffer>> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) return { ok: false, reason: "invalid" };
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) return { ok: false, reason: "invalid" };
    if (Number(contentLength) > maxBytes) return { ok: false, reason: "too_large" };
  }
  const reader = request.body?.getReader();
  if (!reader) return { ok: false, reason: "invalid" };
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const item = await reader.read();
      if (item.done) break;
      total += item.value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return { ok: false, reason: "too_large" };
      }
      chunks.push(item.value);
    }
  } catch {
    return { ok: false, reason: "invalid" };
  } finally {
    reader.releaseLock();
  }
  return { ok: true, value: Buffer.concat(chunks, total) };
}

export async function readBoundedFormData(request: Request, maxBytes: number): Promise<BoundedBodyResult<FormData>> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!/^multipart\/form-data\s*;/i.test(contentType)) return { ok: false, reason: "invalid" };
  const body = await readBoundedBody(request, maxBytes);
  if (!body.ok) return body;
  try {
    const bytes = new Uint8Array(body.value);
    const value = await new Response(bytes, { headers: { "content-type": contentType } }).formData();
    return { ok: true, value };
  } catch {
    return { ok: false, reason: "invalid" };
  }
}

export async function readBoundedJson(request: Request, maxBytes: number): Promise<BoundedBodyResult<unknown>> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) return { ok: false, reason: "invalid" };
  const body = await readBoundedBody(request, maxBytes);
  if (!body.ok) return body;
  try {
    return { ok: true, value: JSON.parse(body.value.toString("utf8")) as unknown };
  } catch {
    return { ok: false, reason: "invalid" };
  }
}
