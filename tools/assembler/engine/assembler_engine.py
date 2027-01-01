"""Assembler engine. One job: turn the kept parts in the edit plan into one finished video file.

Reads the recording and plan.json. Writes a new file in the project's renders folder. Never changes the recording.

  python assembler_engine.py render --input VIDEO --plan plan.json --out renders/cut.mp4 [--audio 0] [--quality 20] [--no-gpu]

Prints one JSON object per line as it works.
"""
import argparse
import json
import os
import sys
import time
from fractions import Fraction

ENGINE_VERSION = "0.5.0"
GAME_UNDER = 12.0     # the game's sound sits at least this many dB under the voices
GAME_ALONE = -26.0    # and no louder than this when nobody is talking
FADE = int(0.03 * 48000)   # 30 thousandths of a second: too short to hear as a fade, long enough to stop a click
AUDIO_RATE = 48000


def say(event, **kw):
    kw["event"] = event
    print(json.dumps(kw, ensure_ascii=False), flush=True)


def open_video_encoder(out, fps, width, height, quality, use_gpu):
    """The graphics card encoder when there is one (much faster), otherwise the processor."""
    tries = (["h264_nvenc"] if use_gpu else []) + ["libx264"]
    last = None
    for name in tries:
        try:
            st = out.add_stream(name, rate=fps)
            cc = st.codec_context
            cc.width, cc.height, cc.pix_fmt = width, height, "yuv420p"
            if name == "h264_nvenc":
                cc.options = {"preset": "p5", "rc": "vbr", "cq": str(quality + 3), "b": "0"}
            else:
                cc.options = {"preset": "veryfast", "crf": str(quality)}
            cc.open()
            return st, name
        except Exception as e:  # noqa: BLE001 - try the next encoder
            last = e
            try:
                out.streams.remove(st)  # not supported everywhere; a fresh output is made by the caller instead
            except Exception:  # noqa: BLE001
                pass
            raise_retry = name != tries[-1]
            if raise_retry:
                raise RetryWithoutGpu(str(e))
    raise RuntimeError("No video encoder could be started: %s" % last)


class RetryWithoutGpu(Exception):
    pass


def render(a, use_gpu):
    import av
    import numpy as np
    with open(a.plan, encoding="utf-8") as f:
        plan = json.load(f)
    secs = [i for i in plan.get("instructions", []) if i.get("type") == "section" and float(i["end"]) - float(i["start"]) >= 0.1]
    # Story Board gives every part a place in the order. Without that, parts play in the order they were recorded.
    ordered = bool(secs) and all(i.get("order") is not None for i in secs)
    secs.sort(key=(lambda i: i["order"]) if ordered else (lambda i: float(i["start"])))
    parts = [(None, float(i["start"]), float(i["end"])) for i in secs]
    # Story Board can also name the sections in order ("parts") and add files that are not from the recording:
    # the brand intro, the outro, a scene that was shot separately. Each plays whole, in its section's place.
    here = os.path.dirname(os.path.abspath(a.plan))
    inserts = [i for i in plan.get("instructions", []) if i.get("type") == "insert" and i.get("file")]
    names = plan.get("parts") or []
    if names and (inserts or ordered):
        seq, used = [], set()
        for title in names:
            for i in inserts:
                if i.get("part") == title:
                    f = i["file"] if os.path.isabs(i["file"]) else os.path.join(here, i["file"])
                    if os.path.exists(f):
                        seq.append((f, 0.0, None))
                    else:
                        say("note", text="A file for \"%s\" could not be found, so it was left out: %s" % (title, i["file"]))
            for k, i in enumerate(secs):
                if i.get("part") == title and k not in used:
                    used.add(k); seq.append((None, float(i["start"]), float(i["end"])))
        seq += [(None, float(i["start"]), float(i["end"])) for k, i in enumerate(secs) if k not in used]
        parts = seq
    if not parts:
        say("error", text="Nothing is picked for this project yet. Send the board from Story Board, or mark parts in the Cutter.")
        return 2
    src = av.open(a.input)
    vin = src.streams.video[0]
    if a.audio >= len(src.streams.audio):
        say("error", text="The recording has no audio track number %d." % (a.audio + 1))
        return 2
    ain = src.streams.audio[a.audio]
    # Our own mix, when we know which tracks are the voices and which is the game: the recording's ready-made mix
    # lets the game drown the voices whenever the game gets loud.
    n_audio = len(src.streams.audio)
    voices = [int(x) for x in (a.voices or "").split(",") if x.strip().isdigit() and int(x) < n_audio]
    game = [int(x) for x in (a.game or "").split(",") if x.strip().isdigit() and int(x) < n_audio and int(x) not in voices]
    own_mix = bool(voices)
    fps = vin.average_rate or vin.guessed_rate or Fraction(30, 1)
    fps = Fraction(fps).limit_denominator(1001)   # 30.000006 becomes a clean 30
    length = float(src.duration or 0) / 1e6
    fixed = []
    for f, s, e in parts:
        if f is None:
            s, e = max(0.0, s), (min(e, length) if length else e)
        else:
            try:
                c = av.open(f); e = float(c.duration or 0) / 1e6; c.close()
            except Exception as err:  # noqa: BLE001 - a bad file is left out, the rest is still made
                say("note", text="A file could not be read, so it was left out: %s (%s)" % (os.path.basename(f), err)); continue
        if e - s >= 0.1:
            fixed.append((f, s, e))
    parts = fixed
    total = sum(e - s for f, s, e in parts)
    W, H = vin.codec_context.width, vin.codec_context.height
    tmp = a.out + ".part.mp4"
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    out = av.open(tmp, "w", format="mp4", options={"movflags": "+faststart"})
    try:
        vout, encoder = open_video_encoder(out, fps, vin.codec_context.width, vin.codec_context.height, a.quality, use_gpu)
    except RetryWithoutGpu:
        out.close(); src.close()
        try:
            os.remove(tmp)
        except OSError:
            pass
        raise
    aout = out.add_stream("aac", rate=AUDIO_RATE)
    aout.codec_context.layout = "stereo"
    aout.codec_context.bit_rate = 192000
    say("start", parts=len(parts), seconds=round(total, 2), encoder=encoder, fps=float(fps), size="%dx%d" % (vout.codec_context.width, vout.codec_context.height))

    vtb = Fraction(fps.denominator, fps.numerator)
    frames_out = 0          # video frames written
    samples_out = 0         # audio samples written
    fifo = av.AudioFifo()
    frame_size = aout.codec_context.frame_size or 1024
    t_begin = last = time.time()

    def push_audio(final=False):
        nonlocal samples_out
        while fifo.samples >= frame_size or (final and fifo.samples > 0):
            fr = fifo.read(min(frame_size, fifo.samples))
            fr.pts = samples_out
            fr.time_base = Fraction(1, AUDIO_RATE)
            samples_out += fr.samples
            for p in aout.encode(fr):
                out.mux(p)

    def write_silence(n):
        if n <= 0:
            return
        s = av.AudioFrame.from_ndarray(np.zeros((2, n), dtype=np.float32), format="fltp", layout="stereo")
        s.sample_rate = AUDIO_RATE
        fifo.write(s)

    def read_track(idx, start, want):
        """One sound track of the recording for one part, as stereo at our rate, exactly `want` samples long."""
        st = src.streams.audio[idx]
        src.seek(int(max(0.0, start - 0.5) * 1e6), backward=True, any_frame=False)
        rs = av.AudioResampler(format="fltp", layout="stereo", rate=AUDIO_RATE)
        got, have = [], 0
        for fr in src.decode(st):
            if fr.pts is None:
                continue
            t = float(fr.pts * st.time_base)
            if t + fr.samples / fr.sample_rate <= start:
                continue
            for r in rs.resample(fr):
                x = r.to_ndarray()
                head = max(0, int(round((start - t) * AUDIO_RATE)))
                x = x[:, head:]
                t += r.samples / AUDIO_RATE
                if x.shape[1]:
                    got.append(x); have += x.shape[1]
            if have >= want:
                break
        out_ = np.zeros((2, want), dtype=np.float32)
        if got:
            x = np.concatenate(got, axis=1)[:, :want]
            out_[:, :x.shape[1]] = x
        return out_

    def level(x):
        return 20.0 * np.log10(float(np.sqrt(np.mean(x * x))) + 1e-9)

    done_before = 0.0
    for n, (extra, start, end) in enumerate(parts):
        if extra is None:
            cs, cv, ca = src, vin, ain
            cs.seek(int(max(0.0, start - 0.5) * 1e6), backward=True, any_frame=False)
        else:   # a file that is not the recording: any size, any frame rate, with or without sound
            cs = av.open(extra); cv = cs.streams.video[0]; ca = cs.streams.audio[0] if cs.streams.audio else None
        part_frames = 0
        rs = av.AudioResampler(format="fltp", layout="stereo", rate=AUDIO_RATE)
        v_done = False
        mixing = extra is None and own_mix
        a_done = ca is None or mixing
        part_samples = 0
        want_samples = int(round((end - start) * AUDIO_RATE))
        for packet in cs.demux(*([cv] + ([ca] if ca is not None and not mixing else []))):
            if packet.dts is None:
                continue
            if packet.stream is cv and not v_done:
                for fr in packet.decode():
                    if fr.pts is None:
                        continue
                    t = float(fr.pts * cv.time_base)
                    if t < start - 1e-4:
                        continue
                    if t >= end:
                        v_done = True
                        break
                    if extra is None:
                        copies = 1
                        of = fr.reformat(format="yuv420p") if fr.format.name != "yuv420p" else fr
                    else:   # fit the picture to the video, and repeat or skip frames so it plays at the right speed
                        copies = int((t - start) * float(fps) + 0.5) + 1 - part_frames
                        if copies <= 0:
                            continue
                        of = fr.reformat(width=W, height=H, format="yuv420p")
                    for _ in range(copies):
                        of.pts = frames_out
                        of.time_base = vtb
                        of.pict_type = 0   # let the encoder choose frame types
                        frames_out += 1
                        part_frames += 1
                        for p in vout.encode(of):
                            out.mux(p)
                    now = time.time()
                    if now - last > 1.0:
                        last = now
                        made = done_before + (t - start)
                        rate = made / max(0.001, now - t_begin)
                        say("progress", done=round(made / total, 4), part=n + 1, parts=len(parts), secondsLeft=round((total - made) / rate) if rate > 0 else None)
            elif ca is not None and packet.stream is ca and not a_done:
                for fr in packet.decode():
                    if fr.pts is None:
                        continue
                    t = float(fr.pts * ca.time_base)
                    dur = fr.samples / fr.sample_rate
                    if t + dur <= start:
                        continue
                    if t >= end:
                        a_done = True
                        break
                    for r in rs.resample(fr):
                        x = r.to_ndarray()
                        head = max(0, int(round((start - t) * AUDIO_RATE)))
                        x = x[:, head:]
                        room = want_samples - part_samples
                        x = x[:, :max(0, room)]
                        if x.shape[1]:
                            idx = part_samples + np.arange(x.shape[1])
                            gain = np.clip(idx / FADE, 0.0, 1.0) * np.clip((want_samples - idx) / FADE, 0.0, 1.0)
                            x = (x * gain).astype(np.float32)
                        if x.shape[1]:
                            w = av.AudioFrame.from_ndarray(np.ascontiguousarray(x), format="fltp", layout="stereo")
                            w.sample_rate = AUDIO_RATE
                            fifo.write(w)
                            part_samples += x.shape[1]
                        t += r.samples / AUDIO_RATE
                    push_audio()
            if v_done and a_done:
                break
        if mixing and want_samples > 0:
            v = sum(read_track(i, start, want_samples) for i in voices)
            mix = v
            if game:
                g = sum(read_track(i, start, want_samples) for i in game)
                lv, lg = level(v), level(g)
                cut = min(0.0, (lv - GAME_UNDER) - lg) if lv > -50.0 else min(0.0, GAME_ALONE - lg)
                mix = v + g * (10.0 ** (max(cut, -40.0) / 20.0))
            idx = np.arange(want_samples)
            mix = np.clip(mix * (np.clip(idx / FADE, 0.0, 1.0) * np.clip((want_samples - idx) / FADE, 0.0, 1.0)), -1.0, 1.0).astype(np.float32)
            for k in range(0, want_samples, 48000):
                w = av.AudioFrame.from_ndarray(np.ascontiguousarray(mix[:, k:k + 48000]), format="fltp", layout="stereo")
                w.sample_rate = AUDIO_RATE
                fifo.write(w)
                push_audio()
        # keep sound and picture exactly together at every join
        target = int(round(frames_out * float(vtb) * AUDIO_RATE))
        have = samples_out + fifo.samples
        if have < target:
            write_silence(target - have)
        elif have > target and fifo.samples >= have - target:
            keep = fifo.samples - (have - target)
            kept = fifo.read(keep) if keep > 0 else None
            fifo.read(fifo.samples) if fifo.samples else None
            if kept is not None:
                fifo.write(kept)
        push_audio()
        done_before += end - start
        if extra is not None:
            cs.close()
    push_audio(final=True)
    for p in vout.encode():
        out.mux(p)
    for p in aout.encode():
        out.mux(p)
    out.close()
    src.close()
    if os.path.exists(a.out):
        os.remove(a.out)
    os.replace(tmp, a.out)
    say("done", out=a.out, seconds=round(frames_out * float(vtb), 2), took=round(time.time() - t_begin, 1), encoder=encoder, bytes=os.path.getsize(a.out))
    return 0


def main():
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("render")
    r.add_argument("--input", required=True); r.add_argument("--plan", required=True); r.add_argument("--out", required=True)
    r.add_argument("--voices", default=""); r.add_argument("--game", default="")
    r.add_argument("--audio", type=int, default=0); r.add_argument("--quality", type=int, default=20); r.add_argument("--no-gpu", action="store_true")
    a = p.parse_args()
    try:
        try:
            sys.exit(render(a, not a.no_gpu))
        except RetryWithoutGpu:
            say("note", text="No graphics card encoder here, so the processor does the work. It is slower but the result is the same.")
            sys.exit(render(a, False))
    except Exception as e:  # noqa: BLE001
        say("error", text="%s: %s" % (type(e).__name__, e))
        sys.exit(1)


if __name__ == "__main__":
    main()
