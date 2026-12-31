"""Text Tool engine. One job: turn a folder of numbered pictures into a short video file.

  python text_engine.py make --frames DIR --fps 30 --out card.mp4

The pictures are drawn by the Text Tool window. Prints one JSON object per line.
"""
import argparse
import json
import os
import sys
from fractions import Fraction


def say(event, **kw):
    kw["event"] = event
    print(json.dumps(kw, ensure_ascii=False), flush=True)


def main():
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="cmd", required=True)
    m = sub.add_parser("make")
    m.add_argument("--frames", required=True); m.add_argument("--fps", type=int, default=30); m.add_argument("--out", required=True)
    a = p.parse_args()
    import av
    import numpy as np
    names = sorted(f for f in os.listdir(a.frames) if f.lower().endswith(".jpg"))
    if not names:
        say("error", text="There was nothing to make the card from."); return 2
    tmp = a.out + ".part.mp4"
    out = av.open(tmp, "w", format="mp4", options={"movflags": "+faststart"})
    vout = None
    aout = out.add_stream("aac", rate=48000)
    aout.codec_context.layout = "stereo"
    n = 0
    for name in names:
        with av.open(os.path.join(a.frames, name)) as c:
            fr = next(c.decode(video=0))
        if vout is None:
            w, h = fr.width - fr.width % 2, fr.height - fr.height % 2
            vout = out.add_stream("libx264", rate=a.fps)
            cc = vout.codec_context
            cc.width, cc.height, cc.pix_fmt = w, h, "yuv420p"
            cc.options = {"preset": "medium", "crf": "16"}
        of = fr.reformat(width=vout.codec_context.width, height=vout.codec_context.height, format="yuv420p")
        of.pts = n; of.time_base = Fraction(1, a.fps); n += 1
        for pk in vout.encode(of):
            out.mux(pk)
    for pk in vout.encode():
        out.mux(pk)
    # a silent sound track, so the card joins cleanly with clips that have sound
    total = int(round(n / a.fps * 48000)); done = 0; size = aout.codec_context.frame_size or 1024
    while done < total:
        k = min(size, total - done)
        s = av.AudioFrame.from_ndarray(np.zeros((2, k), dtype=np.float32), format="fltp", layout="stereo")
        s.sample_rate = 48000; s.pts = done; s.time_base = Fraction(1, 48000); done += k
        for pk in aout.encode(s):
            out.mux(pk)
    for pk in aout.encode():
        out.mux(pk)
    out.close()
    if os.path.exists(a.out):
        os.remove(a.out)
    os.replace(tmp, a.out)
    say("done", out=a.out, seconds=round(n / a.fps, 2), frames=n)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as e:  # noqa: BLE001
        say("error", text=str(e)); sys.exit(1)
