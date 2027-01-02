"""Watcher's motion pass. One job: measure how much the picture changes, five times a second, for the whole recording.

  python motion_engine.py run --input recording.mp4 --out layers/motion.json [--max-seconds 150]

The result is one number per fifth of a second. A spike is the game cutting to a new shot; a burst is something
happening on screen. Story Board uses it to start a clip where the action starts, not where the talking starts.
It can be stopped and run again: it carries on from where it got to. Prints one JSON object per line.
"""
import argparse
import json
import os
import sys
import time

STEP = 0.2
ENGINE_VERSION = "0.1.0"


def say(event, **kw):
    kw["event"] = event
    print(json.dumps(kw, ensure_ascii=False), flush=True)


def main():
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run")
    r.add_argument("--input", required=True); r.add_argument("--out", required=True); r.add_argument("--max-seconds", type=float, default=0)
    a = p.parse_args()
    import av
    import numpy as np
    src = av.open(a.input)
    v = src.streams.video[0]
    v.codec_context.thread_type = "AUTO"
    length = float(src.duration or 0) / 1e6
    name = os.path.basename(a.input)
    m = []
    try:
        old = json.load(open(a.out, encoding="utf-8"))
        if old.get("source") == name and old.get("step") == STEP and not old.get("done"):
            m = list(old.get("m") or [])
    except Exception:  # noqa: BLE001 - no earlier run, or one we cannot use
        m = []

    def save(done):
        os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
        tmp = a.out + ".part"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump({"formatVersion": 1, "layer": "motion", "addedBy": "watcher", "engineVersion": ENGINE_VERSION, "source": name,
                       "step": STEP, "duration": round(length, 2), "done": done, "upto": round(len(m) * STEP, 1),
                       "note": "m[i] is how much the picture changed in the fifth of a second ending at i * step seconds. 0 to 255.", "m": m}, f)
        os.replace(tmp, a.out)

    began = time.time()
    start_at = len(m) * STEP
    if start_at > 1:
        src.seek(int(max(0.0, start_at - 1.0) * 1e6), backward=True, any_frame=False)
    say("start", seconds=round(length, 1), fromSeconds=round(start_at, 1))
    prev = None
    last_note = time.time()
    stopped = False
    for fr in src.decode(v):
        if fr.pts is None:
            continue
        t = float(fr.pts * v.time_base)
        if t < len(m) * STEP - 1e-3:
            if t >= len(m) * STEP - STEP - 1e-3:      # the picture just before where we carry on from
                prev = fr.reformat(width=96, height=54, format="gray").to_ndarray().astype(np.int16)
            continue
        g = fr.reformat(width=96, height=54, format="gray").to_ndarray().astype(np.int16)
        idx = int(t / STEP + 1e-6)
        while len(m) < idx:          # a gap in the recording: nothing changed that we saw
            m.append(0.0)
        m.append(0.0 if prev is None else round(float(np.abs(g - prev).mean()), 1))
        prev = g
        now = time.time()
        if now - last_note > 2:
            last_note = now
            say("progress", done=round(min(1.0, t / length), 4) if length else 0)
        if a.max_seconds and now - began > a.max_seconds:
            stopped = True
            break
    src.close()
    save(not stopped)
    say("done", finished=not stopped, upto=round(len(m) * STEP, 1), took=round(time.time() - began, 1))
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as e:  # noqa: BLE001
        say("error", text=str(e)); sys.exit(1)
