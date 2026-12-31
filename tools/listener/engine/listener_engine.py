"""Listener engine. One job: find the laughs, the dead air, the loud moments and the swears in a recording.

Reads the recording's voice tracks and Mumble's transcript. Writes one layer file. Never changes the recording.

  python listener_engine.py scan --input VIDEO --transcript layers/transcript.json --out layers/listener.json [--settings settings.json]

Prints one JSON object per line as it works, so a screen (or Claude) can follow along.
"""
import argparse
import json
import os
import re
import sys
import time

ENGINE_VERSION = "0.1.0"
SR = 16000
HOP = 800            # 50 ms
STEP = HOP / SR

DEFAULTS = {
    "deadAirSeconds": 4.0,        # nobody talking for at least this long
    "loudAboveTalkingDb": 9.0,    # this much louder than that person's normal talking
    "loudKeep": 40,               # keep the strongest N loud moments
    "laughJoinSeconds": 1.5,      # laughs this close together are one laugh
    "swearsStrong": ["fuck", "fucks", "fucking", "fuckin", "fucked", "fucker", "fuckers", "motherfucker", "motherfucking", "shit", "shits", "shitty",
                     "shitting", "bullshit", "bitch", "bitches", "asshole", "assholes", "dick", "dicks", "cock", "pussy", "cunt", "goddamn", "goddamnit"],
    "swearsMild": ["damn", "damnit", "dammit", "hell", "crap", "crappy", "ass", "piss", "pissed", "bastard", "tits", "boobs"],
}
LAUGH = re.compile(r"^(ha|he|ho|hee|heh)+h?$")


def say(event, **kw):
    kw["event"] = event
    print(json.dumps(kw, ensure_ascii=False), flush=True)


def bare(w):
    return re.sub(r"[^a-z0-9']", "", w.lower())


def track_levels(path, track, total, label):
    """Loudness of one audio track, one number (dB) every 50 ms. The audio itself is not kept."""
    import av
    import numpy as np
    out, left, done, last = [], np.zeros(0, dtype=np.float32), 0, 0.0
    with av.open(path) as c:
        st = c.streams.audio[track]
        rs = av.AudioResampler(format="s16", layout="mono", rate=SR)
        for packet in c.demux(st):
            for frame in packet.decode():
                for f in rs.resample(frame):
                    x = f.to_ndarray().reshape(-1).astype(np.float32) / 32768.0
                    x = np.concatenate([left, x]) if len(left) else x
                    n = len(x) // HOP
                    if n:
                        blk = x[: n * HOP].reshape(n, HOP)
                        out.append(10.0 * np.log10(np.mean(blk * blk, axis=1) + 1e-12))
                        done += n
                    left = x[n * HOP:]
            now = time.time()
            if now - last > 1.0 and total:
                last = now
                say("progress", label=label, done=round(min(1.0, done * STEP / total), 3))
    return np.concatenate(out) if out else np.zeros(0, dtype=np.float32)


def runs(mask):
    """[(first index, one past last index)] for every stretch of True."""
    import numpy as np
    if not len(mask):
        return []
    d = np.diff(np.concatenate([[0], mask.astype(np.int8), [0]]))
    return list(zip(np.where(d == 1)[0].tolist(), np.where(d == -1)[0].tolist()))


def scan(a):
    import av
    import numpy as np
    cfg = dict(DEFAULTS)
    if a.settings and os.path.exists(a.settings):
        with open(a.settings, encoding="utf-8") as f:
            cfg.update({k: v for k, v in json.load(f).items() if k in DEFAULTS})
    with open(a.transcript, encoding="utf-8") as f:
        tr = json.load(f)
    speakers = {int(k): v for k, v in (tr.get("speakers") or {}).items()}
    if not speakers:
        say("error", text="The transcript does not say who is on which track. Run Mumble on this project first.")
        return 2
    with av.open(a.input) as c:
        total = float(c.duration or 0) / 1e6
    segs = tr.get("segments", [])
    events = []

    # ---- loudness of every voice track ----
    levels = {}
    for n, (idx, who) in enumerate(sorted(speakers.items())):
        say("stage", text="Listening to %s's mic (%d of %d)" % (who.capitalize(), n + 1, len(speakers)))
        levels[idx] = track_levels(a.input, idx, total, who)
    frames = min(len(v) for v in levels.values())
    total = total or frames * STEP

    # A mic counts as "talking" when it is well above that mic's own quiet level.
    talking, normal = {}, {}
    for idx, db in levels.items():
        db = db[:frames]
        quiet, loud = float(np.percentile(db, 20)), float(np.percentile(db, 97))
        gate = max(quiet + 10.0, loud - 24.0)
        talking[idx] = db > gate
        normal[idx] = float(np.median(db[talking[idx]])) if talking[idx].any() else gate
    # Mumble's words also count as talking (and bleed never does).
    spoken = np.zeros(frames, dtype=bool)
    for s in segs:
        if s.get("kind") in ("speech", "reaction", "laugh"):
            for w in s["words"]:
                if not w.get("bleed"):
                    spoken[max(0, int(w["start"] / STEP)): min(frames, int(w["end"] / STEP) + 1)] = True

    # ---- dead air: nobody talking ----
    say("stage", text="Finding dead air")
    anyone = spoken.copy()
    for idx in talking:
        anyone |= talking[idx]
    # ignore blips shorter than 0.3 s (a click, a breath)
    for a0, a1 in runs(anyone):
        if (a1 - a0) * STEP < 0.3 and not spoken[a0:a1].any():
            anyone[a0:a1] = False
    for a0, a1 in runs(~anyone):
        length = (a1 - a0) * STEP
        if length >= float(cfg["deadAirSeconds"]):
            events.append({"type": "deadair", "start": round(a0 * STEP, 2), "end": round(a1 * STEP, 2), "who": [], "strength": round(length, 1),
                           "text": "Nobody talks for %d seconds" % round(length)})

    # ---- loud moments: someone far above their normal talking level ----
    say("stage", text="Finding the loud moments")
    loud = []
    for idx, db in levels.items():
        db = db[:frames]
        hot = db > normal[idx] + float(cfg["loudAboveTalkingDb"])
        # the other mic must not be the louder one, or this is just bleed
        for o, odb in levels.items():
            if o != idx:
                hot &= db >= odb[:frames]
        rs = runs(hot)
        merged = []
        for r in rs:
            if merged and (r[0] - merged[-1][1]) * STEP < 0.6:
                merged[-1] = (merged[-1][0], r[1])
            else:
                merged.append(r)
        for a0, a1 in merged:
            if (a1 - a0) * STEP < 0.2:
                continue
            t0, t1 = a0 * STEP, a1 * STEP
            line = next((s for s in segs if s.get("track") == idx and s.get("kind") != "bleed" and s["start"] < t1 + 0.3 and s["end"] > t0 - 0.3), None)
            loud.append({"type": "loud", "start": round(t0, 2), "end": round(t1, 2), "who": [speakers[idx]],
                         "strength": round(float(db[a0:a1].max()) - normal[idx], 1), "text": line["text"][:160] if line else "(no words: a shout, a bang or a laugh)"})
    loud.sort(key=lambda e: -e["strength"])
    events += loud[: int(cfg["loudKeep"])]

    # ---- laughs: from Mumble's transcript ----
    say("stage", text="Finding the laughs")
    hits = []
    for s in segs:
        if s.get("kind") == "bleed":
            continue
        ws = [w for w in s["words"] if LAUGH.match(bare(w["w"])) and not w.get("bleed")]
        if s.get("kind") == "laugh":
            ws = [w for w in s["words"] if not w.get("bleed")]
        if ws:
            hits.append((ws[0]["start"], ws[-1]["end"], s.get("speaker")))
    hits.sort()
    groups = []
    for h in hits:
        if groups and h[0] - groups[-1][1] <= float(cfg["laughJoinSeconds"]):
            groups[-1][1] = max(groups[-1][1], h[1]); groups[-1][2].add(h[2])
        else:
            groups.append([h[0], h[1], {h[2]}])
    for g in groups:
        who = sorted(x for x in g[2] if x)
        length = max(0.2, g[1] - g[0])
        events.append({"type": "laugh", "start": round(g[0], 2), "end": round(g[1], 2), "who": who, "strength": round(length * (2 if len(who) > 1 else 1), 1),
                       "text": ("Both laugh" if len(who) > 1 else "%s laughs" % (who[0].capitalize() if who else "Someone")) + " for %.1f seconds" % length})

    # ---- swears: from Mumble's transcript ----
    say("stage", text="Finding the swears")
    strong, mild = set(cfg["swearsStrong"]), set(cfg["swearsMild"])
    for s in segs:
        if s.get("kind") != "speech":
            continue
        for w in s["words"]:
            if w.get("bleed"):
                continue
            b = bare(w["w"]).replace("'", "")
            if b in strong or b in mild:
                events.append({"type": "swear", "start": round(w["start"], 2), "end": round(w["end"], 2), "who": [s.get("speaker")], "strength": 2 if b in strong else 1,
                               "word": b, "text": s["text"][:160]})

    events.sort(key=lambda e: (e["start"], e["type"]))
    for i, e in enumerate(events):
        e["id"] = "e%04d" % i
    count = {}
    for e in events:
        count[e["type"]] = count.get(e["type"], 0) + 1
    dead = sum(e["end"] - e["start"] for e in events if e["type"] == "deadair")
    words = {}
    for e in events:
        if e["type"] == "swear":
            words[e["word"]] = words.get(e["word"], 0) + 1
    out = {"formatVersion": 1, "layer": "listener", "addedBy": "listener", "engineVersion": ENGINE_VERSION, "created": time.strftime("%Y-%m-%dT%H:%M:%S"),
           "runBy": a.by, "source": os.path.basename(a.input), "duration": round(total, 2), "speakers": {str(k): v for k, v in speakers.items()}, "settings": cfg,
           "summary": {"counts": count, "deadAirSeconds": round(dead, 1), "deadAirShare": round(dead / total, 3) if total else 0, "swearWords": words,
                       "strongSwears": sum(1 for e in events if e["type"] == "swear" and e["strength"] == 2),
                       "firstStrongSwear": next((e["start"] for e in events if e["type"] == "swear" and e["strength"] == 2), None)},
           "events": events}
    tmp = a.out + ".part"
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False)
    os.replace(tmp, a.out)
    say("done", out=a.out, counts=count, deadAirSeconds=round(dead, 1))
    return 0


def main():
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("scan")
    s.add_argument("--input", required=True); s.add_argument("--transcript", required=True); s.add_argument("--out", required=True)
    s.add_argument("--settings"); s.add_argument("--by", default="unknown")
    a = p.parse_args()
    try:
        sys.exit(scan(a))
    except Exception as e:  # noqa: BLE001 - report, never a bare traceback on the screen
        say("error", text="%s: %s" % (type(e).__name__, e))
        sys.exit(1)


if __name__ == "__main__":
    main()
