// BiT Hub Crew service. Runs on Cloudflare.
// Only someone holding one of the three crew passes gets past the first check.
import { DurableObject } from "cloudflare:workers";

const PEOPLE = ["trevor", "brandon", "amanda"];
const MAX_BODY = 4096;      // bytes per request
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
    if (body.length > MAX_BODY) return json({ error: "too large" }, 413);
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

    return json({ error: "not found" }, 404);
  }
}
