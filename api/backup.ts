// ---------------------------------------------------------------------------
// /api/backup — the cloud side of "גיבוי אוטומטי".
//
// It stores one opaque blob per backup code and hands it back. The blob is
// encrypted on the phone before it is sent (AES-GCM, key derived from the
// backup code, which never leaves the device), so what is stored here is
// unreadable without the code — and the store itself is private on top of it.
//
// The id is SHA-256 of the code, so the server never sees the code either.
// ---------------------------------------------------------------------------
import { get, put } from "@vercel/blob";

// Node's globals, without pulling in @types/node for one variable.
declare const process: { env: Record<string, string | undefined> };

const ID = /^[0-9a-f]{64}$/;
const MAX_BYTES = 3 * 1024 * 1024;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

const pathFor = (id: string) => `backups/${id}.json`;

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  // Lets the app hide the feature until the storage is connected.
  if (url.searchParams.has("ping")) {
    return json({ configured: !!process.env.BLOB_READ_WRITE_TOKEN });
  }
  const id = url.searchParams.get("id") ?? "";
  if (!ID.test(id)) return json({ error: "bad id" }, 400);
  try {
    const found = await get(pathFor(id), { access: "private", useCache: false });
    if (!found || found.statusCode !== 200) return json({ error: "not found" }, 404);
    const text = await new Response(found.stream).text();
    return new Response(text, {
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  } catch {
    return json({ error: "not found" }, 404);
  }
}

export async function PUT(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const id = url.searchParams.get("id") ?? "";
  if (!ID.test(id)) return json({ error: "bad id" }, 400);

  const body = await request.text();
  if (body.length > MAX_BYTES) return json({ error: "too large" }, 413);

  // Only our encrypted envelope is accepted — this is not general storage.
  let envelope: { v?: unknown; iv?: unknown; data?: unknown };
  try {
    envelope = JSON.parse(body);
  } catch {
    return json({ error: "bad body" }, 400);
  }
  if (envelope.v !== 1 || typeof envelope.iv !== "string" || typeof envelope.data !== "string") {
    return json({ error: "bad body" }, 400);
  }

  await put(pathFor(id), body, {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
  });
  return json({ ok: true, at: Date.now() });
}
