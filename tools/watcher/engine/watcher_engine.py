"""Watcher engine. One job: look at the picture. Where the scene changes, how much the screen is moving, and a still of every moment that matters.

It does not understand what it sees. It measures the picture and saves stills, so a person (or Claude, or a vision model later) can.
Everything stays in the project folder on this PC.

  python watcher_engine.py scan --input VIDEO --out layers/watcher.json --stills layers/.cache/watcher [--transcript T] [--listener L]
"""
import argparse
import json
import os
import sys
import time

ENGINE_VERSION = "0.3.0"
FROZEN = 0.01         # below this, nothing on screen changed since the last look
EVERY = 30.0          # a backstop still at least this often
STILL_WIDTH = 960


def say(event, **kw):
    kw["event"] = event
    print(json.dumps(kw, ensure_ascii=False), flush=True)


def write_jpeg(frame, path):
    """Save one picture as a JPEG using the video library itself, so nothing extra has to be installed."""
    import av
    from fractions import Fraction
    cc = av.CodecContext.create("mjpeg", "w")
    cc.width, cc.height, cc.pix_fmt = frame.width, frame.height, "yuvj420p"
    cc.time_base = Fraction(1, 25)
    cc.options = {"qmin": "3", "qmax": "3"}
    cc.open()
    frame.pts = 0
    frame.time_base = cc.time_base
    data = b"".join(bytes(p) for p in cc.encode(frame)) + b"".join(bytes(p) for p in cc.encode(None))
    with open(path, "wb") as f:
        f.write(data)


def scan(a):
    import av
    import numpy as np
    os.makedirs(a.stills, exist_ok=True)
    for f in os.listdir(a.stills):
        if f.endswith(".jpg"):
            try:
                os.remove(os.path.join(a.stills, f))
            except OSError:      # a folder that does not allow deleting: old stills stay, new ones overwrite by name
                pass

    # Moments other tools already flagged. Each gets a still.
    wanted = []   # (time, reason)
    gaps = []
    if a.listener and os.path.exists(a.listener):
        with open(a.listener, encoding="utf-8") as f:
            L = json.load(f)
        for e in L.get("events", []):
            if e["type"] == "deadair":
                gaps.append({"start": e["start"], "end": e["end"]})
                n = 2 if e["end"] - e["start"] < 8 else 3
                for k in range(n):
                    wanted.append((e["start"] + (e["end"] - e["start"]) * (k + 0.5) / n, "quiet"))
            elif e["type"] in ("loud", "laugh"):
                wanted.append((e["start"], e["type"]))
    if a.transcript and os.path.exists(a.transcript):
        with open(a.transcript, encoding="utf-8") as f:
            T = json.load(f)
        # must-keep and tagged lines are found by the screen, not here: only the raw times are needed
    wanted.sort()

    src = av.open(a.input)
    v = src.streams.video[0]
    v.codec_context.skip_frame = "NONKEY"      # one picture a second or so is plenty, and it is very fast
    v.codec_context.thread_type = "AUTO"
    total = float(src.duration or 0) / 1e6
    say("stage", text="Watching the recording")

    times, change = [], []
    stills = []
    prev = None
    wi = 0
    next_regular = 0.0
    last_say = 0.0
    last_cut_still = -99.0
    was_frozen = False

    saved = set()

    def save(frame, t, reasons):
        name = "s%06d.jpg" % int(round(t * 10))
        path = os.path.join(a.stills, name)
        if name not in saved:
            saved.add(name)
            h = int(round(frame.height * STILL_WIDTH / frame.width / 2) * 2)
            write_jpeg(frame.reformat(width=STILL_WIDTH, height=h, format="yuvj420p"), path)
            stills.append({"t": round(t, 2), "file": name, "why": list(reasons)})
        else:
            for s in stills:
                if s["file"] == name:
                    s["why"] = sorted(set(s["why"]) | set(reasons))

    for frame in src.decode(v):
        if frame.pts is None:
            continue
        t = float(frame.pts * v.time_base)
        g = frame.reformat(width=96, height=54, format="gray").to_ndarray().astype(np.float32) / 255.0
        d = float(np.mean(np.abs(g - prev))) if prev is not None else 0.0
        prev = g
        times.append(t); change.append(d)
        reasons = []
        while wi < len(wanted) and wanted[wi][0] <= t + 0.01:
            reasons.append(wanted[wi][1]); wi += 1
        if t >= next_regular:
            reasons.append("regular"); next_regular = t + EVERY
        frozen_now = d < FROZEN
        if len(times) > 1 and frozen_now != was_frozen and t - last_cut_still > 4.0:   # the screen froze, or came back to life
            reasons.append("changed"); last_cut_still = t
        was_frozen = frozen_now
        if reasons:
            save(frame, t, sorted(set(reasons)))
        now = time.time()
        if now - last_say > 1.0 and total:
            last_say = now
            say("progress", done=round(min(1.0, t / total), 3))
    src.close()
    if not times:
        say("error", text="No picture could be read from this recording.")
        return 2
    times = np.array(times); change = np.array(change)
    total = total or float(times[-1])

    # Stretches: where the screen was frozen (a menu, a pause, a loading screen) and where it was moving.
    scenes = []
    state = change < FROZEN
    state[0] = state[1] if len(state) > 1 else False
    i = 0
    while i < len(times):
        j = i
        while j + 1 < len(times) and state[j + 1] == state[i]:
            j += 1
        end = float(times[j + 1]) if j + 1 < len(times) else total
        scenes.append({"start": round(float(times[i]), 2), "end": round(end, 2), "kind": "frozen" if state[i] else "moving", "motion": round(float(np.mean(change[i:j + 1])), 4)})
        i = j + 1
    # a frozen blip of one look is noise: fold stretches shorter than 6 seconds into their neighbour
    folded = []
    for s in scenes:
        if folded and (s["end"] - s["start"] < 6.0 or folded[-1]["kind"] == s["kind"]):
            folded[-1]["end"] = s["end"]
        else:
            folded.append(s)
    scenes = folded
    looks = float(np.median(np.diff(times))) if len(times) > 1 else 0.0

    # For every stretch where nobody talks: what was the picture doing?
    for gp in gaps:
        sel = (times >= gp["start"]) & (times <= gp["end"])
        if not sel.any():      # no look landed inside: use the looks just before and after
            sel = (times >= gp["start"] - 3.0) & (times <= gp["end"] + 3.0)
        seg = change[sel]
        m = float(np.mean(seg)) if len(seg) else 0.0
        still_share = float(np.mean(seg < FROZEN)) if len(seg) else 1.0
        gp["motion"] = round(m, 4)
        gp["looks"] = int(len(seg))
        gp["picture"] = "unknown" if not len(seg) else ("frozen" if still_share >= 0.99 else ("mostly frozen" if still_share >= 0.6 else "moving"))
        gp["stills"] = [s["file"] for s in stills if gp["start"] - 0.01 <= s["t"] <= gp["end"] + 1.2]
    count = {}
    for gp in gaps:
        count[gp["picture"]] = count.get(gp["picture"], 0) + 1
    # a coarse motion curve for the timeline: one number every 5 seconds
    step = 10.0
    curve = []
    for b in range(int(total / step) + 1):
        sel = (times >= b * step) & (times < (b + 1) * step)
        curve.append(round(float(np.mean(change[sel])), 4) if sel.any() else (curve[-1] if curve else 0.0))
    out = {"formatVersion": 1, "layer": "watcher", "addedBy": "watcher", "engineVersion": ENGINE_VERSION, "created": time.strftime("%Y-%m-%dT%H:%M:%S"), "runBy": a.by,
           "source": os.path.basename(a.input), "duration": round(total, 2), "picturesRead": int(len(times)), "curveStep": step, "curve": curve,
           "scenes": scenes, "quiet": gaps, "stills": stills,
           "summary": {"scenes": len(scenes), "stills": len(stills), "quietByPicture": count, "frozenSeconds": round(sum(s["end"] - s["start"] for s in scenes if s["kind"] == "frozen"), 1), "secondsBetweenLooks": round(looks, 2)}}
    tmp = a.out + ".part"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False)
    os.replace(tmp, a.out)
    say("stage", text="Making contact sheets")
    stills.sort(key=lambda s: s["t"])
    over = []
    for b in range(0, int(total) + 30, 30):
        c = [s for s in stills if b <= s["t"] < b + 30]
        if c:
            over.append(sorted(c, key=lambda s: (0 if "regular" in s["why"] else 1, s["t"]))[0])
    n1 = make_sheets(a.stills, over, "overview")
    n2 = make_sheets(a.stills, [s for s in stills if "quiet" in s["why"]], "quiet")
    say("done", out=a.out, scenes=len(scenes), stills=len(stills), quiet=count, pictures=int(len(times)), sheets=n1 + n2)
    return 0


FONT = {"0": "111101101101111", "1": "010110010010111", "2": "111001111100111", "3": "111001111001111", "4": "101101111001001", "5": "111100111001111",
        "6": "111100111101111", "7": "111001001001001", "8": "111101111101111", "9": "111101111001111", ":": "000010000010000"}


def make_sheets(stills_dir, stills, prefix, per=25, cols=5, tw=384, th=216):
    """Contact sheets: many stills on one picture, each with its time burned in, so a reader (Claude) can take in a whole stretch at once."""
    import av
    import numpy as np
    out_dir = os.path.join(stills_dir, "sheets")
    os.makedirs(out_dir, exist_ok=True)
    for f in os.listdir(out_dir):
        if f.startswith(prefix):
            try:
                os.remove(os.path.join(out_dir, f))
            except OSError:
                pass
    index = []
    bar = 18
    for k in range(0, len(stills), per):
        chunk = stills[k:k + per]
        rows = (len(chunk) + cols - 1) // cols
        sheet = np.full((rows * (th + bar), cols * tw, 3), 10, dtype=np.uint8)
        name = "%s-%02d.jpg" % (prefix, k // per + 1)
        for i, s in enumerate(chunk):
            x, y = (i % cols) * tw, (i // cols) * (th + bar)
            try:
                with av.open(os.path.join(stills_dir, s["file"])) as c:
                    fr = next(c.decode(video=0))
                sheet[y + bar:y + bar + th, x:x + tw] = fr.reformat(width=tw, height=th, format="rgb24").to_ndarray()
            except Exception:  # noqa: BLE001 - a missing still leaves a dark tile
                pass
            t = int(s["t"])
            label = "%d:%02d" % (t // 60, t % 60)
            for n, ch in enumerate(label):
                g = FONT.get(ch)
                if not g:
                    continue
                for p, bit in enumerate(g):
                    if bit == "1":
                        px, py = x + 5 + n * 12 + (p % 3) * 3, y + 2 + (p // 3) * 3
                        sheet[py:py + 3, px:px + 3] = (120, 255, 150)
            index.append({"sheet": name, "row": i // cols + 1, "column": i % cols + 1, "t": s["t"], "file": s["file"], "why": s.get("why", [])})
        h = sheet.shape[0] - sheet.shape[0] % 2
        write_jpeg(av.VideoFrame.from_ndarray(np.ascontiguousarray(sheet[:h]), format="rgb24").reformat(format="yuvj420p"), os.path.join(out_dir, name))
    with open(os.path.join(out_dir, prefix + "-index.json"), "w", encoding="utf-8") as f:
        json.dump({"note": "Each sheet is a grid of stills, left to right then top to bottom. The time of each still is printed above it.", "tiles": index}, f, indent=1)
    return len(set(i["sheet"] for i in index))


def look(a):
    """Go back for a closer look: save a still at each exact time asked for. Used when a scene was not understood the first time."""
    import av
    os.makedirs(a.stills, exist_ok=True)
    want = sorted(float(x) for x in a.times.split(",") if x.strip())
    src = av.open(a.input)
    v = src.streams.video[0]
    v.codec_context.thread_type = "AUTO"
    made = []
    for t in want:
        src.seek(int(max(0.0, t - 0.2) * 1e6), backward=True, any_frame=False)
        for frame in src.decode(v):
            if frame.pts is None:
                continue
            ft = float(frame.pts * v.time_base)
            if ft >= t - 0.02:
                name = "c%06d.jpg" % int(round(t * 10))
                h = int(round(frame.height * STILL_WIDTH / frame.width / 2) * 2)
                write_jpeg(frame.reformat(width=STILL_WIDTH, height=h, format="yuvj420p"), os.path.join(a.stills, name))
                made.append({"t": round(ft, 2), "file": name, "why": ["closer look"]})
                break
    src.close()
    if a.out and os.path.exists(a.out):       # add them to the layer so the screen shows them
        with open(a.out, encoding="utf-8") as f:
            layer = json.load(f)
        have = {s["file"] for s in layer.get("stills", [])}
        layer["stills"] = sorted(layer.get("stills", []) + [m for m in made if m["file"] not in have], key=lambda s: s["t"])
        layer.setdefault("summary", {})["stills"] = len(layer["stills"])
        with open(a.out + ".part", "w", encoding="utf-8") as f:
            json.dump(layer, f, ensure_ascii=False)
        os.replace(a.out + ".part", a.out)
    closer = sorted([{"t": int(f[1:7]) / 10.0, "file": f, "why": ["closer look"]} for f in os.listdir(a.stills) if f.startswith("c") and f.endswith(".jpg")], key=lambda s: s["t"])
    sheets = make_sheets(a.stills, closer, "closer")
    say("done", stills=len(made), sheets=sheets)
    return 0


def main():
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("scan")
    s.add_argument("--input", required=True); s.add_argument("--out", required=True); s.add_argument("--stills", required=True)
    s.add_argument("--transcript"); s.add_argument("--listener"); s.add_argument("--by", default="unknown")
    k = sub.add_parser("look")
    k.add_argument("--input", required=True); k.add_argument("--stills", required=True); k.add_argument("--times", required=True); k.add_argument("--out")
    a = p.parse_args()
    try:
        sys.exit(look(a) if a.cmd == "look" else scan(a))
    except Exception as e:  # noqa: BLE001
        say("error", text="%s: %s" % (type(e).__name__, e))
        sys.exit(1)


if __name__ == "__main__":
    main()
