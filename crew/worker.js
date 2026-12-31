// BiT Hub Crew service. Runs on Cloudflare.
// Only someone holding one of the three crew passes gets past the first check.
import { DurableObject } from "cloudflare:workers";

const PEOPLE = ["trevor", "brandon", "amanda"];
const MAX_BODY = 4096;      // bytes per request
const MAX_VOCAB_BODY = 65536;
const MAX_TEXT = 1000;      // characters per message
const KEEP_MESSAGES = 500;  // older messages are dropped

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function whoIs(request, env) {
  const header = request.headers.get("Authorization") || "";
  const pass = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (pass.length < 16) return null;
  let found = null;
  for (const p of PEOPLE) {
    const real = env["PASS_" + p.toUpperCase()];
    if (real && safeEqual(pass, real)) found = p;
  }
  return found;
}

export default {
  async fetch(request, env) {
    if (request.method !== "POST") return json({ error: "not found" }, 404);
    const user = whoIs(request, env);
    if (!user) return json({ error: "pass not recognised" }, 401);
    const body = await request.text();
    const path = new URL(request.url).pathname;
    if (body.length > (path === "/vocab/sync" ? MAX_VOCAB_BODY : MAX_BODY)) return json({ error: "too large" }, 413);
    const room = env.ROOM.get(env.ROOM.idFromName("crew"));
    return room.fetch(new Request(request.url, { method: "POST", headers: { "x-user": user, "content-type": "application/json" }, body }));
  }
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY AUTOINCREMENT, sender TEXT NOT NULL, body TEXT NOT NULL, at INTEGER NOT NULL)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS presence (name TEXT PRIMARY KEY, seen INTEGER NOT NULL, version TEXT)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS vocab (id TEXT PRIMARY KEY, body TEXT NOT NULL, at INTEGER NOT NULL, stored INTEGER NOT NULL, sender TEXT NOT NULL)");
  }

  async fetch(request) {
    const user = request.headers.get("x-user");
    const path = new URL(request.url).pathname;
    let data = {};
    try { data = JSON.parse(await request.text() || "{}"); } catch (e) { return json({ error: "bad request" }, 400); }
    const now = Date.now();

    if (path === "/sync") {
      const version = String(data.version || "").slice(0, 20);
      this.sql.exec("INSERT INTO presence (name, seen, version) VALUES (?, ?, ?) ON CONFLICT(name) DO UPDATE SET seen = excluded.seen, version = excluded.version", user, now, version);
      const seen = {};
      for (const row of this.sql.exec("SELECT name, seen, version FROM presence").toArray()) seen[row.name] = row;
      const people = PEOPLE.map((p) => ({ name: p, lastSeen: seen[p] ? seen[p].seen : null, version: seen[p] ? seen[p].version : null }));
      const since = Number(data.since) || 0;
      const rows = since > 0
        ? this.sql.exec("SELECT id, sender, body, at FROM messages WHERE id > ? ORDER BY id LIMIT 200", since).toArray()
        : this.sql.exec("SELECT id, sender, body, at FROM (SELECT id, sender, body, at FROM messages ORDER BY id DESC LIMIT 100) ORDER BY id").toArray();
      return json({ me: user, now, people, messages: rows.map((r) => ({ id: r.id, from: r.sender, text: r.body, at: r.at })) });
    }

    if (path === "/send") {
      const text = String(data.text || "").trim();
      if (!text) return json({ error: "empty message" }, 400);
      if (text.length > MAX_TEXT) return json({ error: "message too long" }, 400);
      this.sql.exec("INSERT INTO messages (sender, body, at) VALUES (?, ?, ?)", user, text, now);
      const id = this.sql.exec("SELECT MAX(id) AS id FROM messages").one().id;
      this.sql.exec("DELETE FROM messages WHERE id <= ?", id - KEEP_MESSAGES);
      return json({ message: { id, from: user, text, at: now } });
    }

    // What Mumble has learned about how each of us talks. Newest version of each entry wins.
    if (path === "/vocab/sync") {
      const incoming = Array.isArray(data.entries) ? data.entries.slice(0, 100) : [];
      for (const e of incoming) {
        if (!e || typeof e.id !== "string" || e.id.length > 120 || typeof e.at !== "number") continue;
        const body = JSON.stringify(e);
        if (body.length > 1200) continue;
        const have = this.sql.exec("SELECT at FROM vocab WHERE id = ?", e.id).toArray()[0];
        if (!have || e.at > have.at) this.sql.exec("INSERT INTO vocab (id, body, at, stored, sender) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET body = excluded.body, at = excluded.at, stored = excluded.stored, sender = excluded.sender", e.id, body, e.at, now, user);
      }
      const count = this.sql.exec("SELECT COUNT(*) AS n FROM vocab").one().n;
      if (count > 20000) this.sql.exec("DELETE FROM vocab WHERE id IN (SELECT id FROM vocab ORDER BY at LIMIT ?)", count - 20000);
      const since = Number(data.since) || 0;
      const rows = this.sql.exec("SELECT body FROM vocab WHERE stored > ? ORDER BY stored LIMIT 2000", since).toArray();
      return json({ now, entries: rows.map((r) => JSON.parse(r.body)) });
    }

    return json({ error: "not found" }, 404);
  }
}
