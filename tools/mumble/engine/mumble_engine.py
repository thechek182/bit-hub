#!/usr/bin/env python3
"""Mumble engine - the part of Mumble that does the heavy work.

BiT Hub runs this in the background. Claude (or anyone) can run it by hand too:

  mumble_engine.py check
  mumble_engine.py probe      --input FILE
  mumble_engine.py sample     --input FILE --track N --out FILE.wav
  mumble_engine.py transcribe --input FILE --tracks "1:brandon,2:trevor" --out transcript.json
                              [--model small.en] [--memory FILE]
                              [--start SECONDS] [--duration SECONDS] [--by NAME]

Every line it prints is one JSON object, so a program can follow along.
Track numbers count audio tracks from 0, in the order they are in the file.
"""
import argparse, datetime, json, os, re, sys, time

ENGINE_VERSION = "0.12.0"
SR = 16000


def say(event, **data):
    data["event"] = event
    sys.stdout.write(json.dumps(data) + "\n")
    sys.stdout.flush()


def add_gpu_libraries():
    """On Windows the NVIDIA libraries installed by pip are not found unless we point at them."""
    try:
        import site
        roots = list(site.getsitepackages()) + [site.getusersitepackages()]
    except Exception:
        roots = []
    for root in roots:
        nv = os.path.join(root, "nvidia")
        if not os.path.isdir(nv):
            continue
        for name in os.listdir(nv):
            for sub in ("bin", "lib"):
                d = os.path.join(nv, name, sub)
                if os.path.isdir(d):
                    os.environ["PATH"] = d + os.pathsep + os.environ.get("PATH", "")
                    if hasattr(os, "add_dll_directory"):
                        try:
                            os.add_dll_directory(d)
                        except OSError:
                            pass


# ---------- reading audio ----------

def open_audio(path, track):
    import av
    c = av.open(path)
    streams = list(c.streams.audio)
    if track < 0 or track >= len(streams):
        raise SystemExit("There is no audio track %d in this file." % track)
    return c, streams[track]


def decode(path, track, start=0.0, duration=None, progress=None):
    """Return (mono 16 kHz float32 samples, time of the first sample in seconds)."""
    import av
    import numpy as np
    c, st = open_audio(path, track)
    total = float(c.duration / av.time_base) if c.duration else 0.0
    if start > 0:
        c.seek(int(max(0.0, start - 1.0) * av.time_base))
    res = av.AudioResampler(format="s16", layout="mono", rate=SR)
    end = None if duration is None else start + duration
    span = (end if end is not None else total) - start
    chunks, first, last_report = [], None, 0.0
    for frame in c.decode(st):
        t = float(frame.pts * st.time_base) if frame.pts is not None else None
        if t is not None and t < start - 0.03:
            continue
        if end is not None and t is not None and t >= end:
            break
        if first is None:
            first = t if t is not None else start
        for f in res.resample(frame):
            chunks.append(f.to_ndarray().reshape(-1))
        if progress and t is not None and t - last_report >= 60:
            last_report = t
            progress(min(1.0, (t - start) / span) if span > 0 else 0.0)
    for f in res.resample(None):
        chunks.append(f.to_ndarray().reshape(-1))
    c.close()
    if not chunks:
        return np.zeros(0, dtype=np.float32), start
    audio = np.concatenate(chunks).astype(np.float32) / 32768.0
    return audio, (first if first is not None else start)


def rms_db(x):
    import numpy as np
    if len(x) == 0:
        return -120.0
    v = float(np.sqrt(np.mean(np.square(x))))
    return 20.0 * float(np.log10(v)) if v > 1e-9 else -120.0


def cmd_probe(a):
    import av
    import numpy as np
    c = av.open(a.input)
    total = float(c.duration / av.time_base) if c.duration else 0.0
    n = len(c.streams.audio)
    video = [{"width": v.width, "height": v.height} for v in c.streams.video][:1]
    meta = [{"index": i, "channels": s.channels, "sampleRate": s.rate, "title": (s.metadata or {}).get("title", "")}
            for i, s in enumerate(c.streams.audio)]
    c.close()
    # Listen to three one-minute stretches of each track to guess what it is.
    points = [total * p for p in (0.2, 0.5, 0.8)] if total > 240 else [0.0]
    for m in meta:
        quiet_frames = frames = 0
        best = (-200.0, 0.0)
        for p in points:
            audio, t0 = decode(a.input, m["index"], p, min(60.0, total or 60.0))
            step = SR // 2
            for k in range(0, max(0, len(audio) - step), step):
                db = rms_db(audio[k:k + step])
                frames += 1
                if db < -45:
                    quiet_frames += 1
            win = SR * 6
            for k in range(0, max(0, len(audio) - win), SR * 2):
                db = rms_db(audio[k:k + win])
                if db > best[0]:
                    best = (db, t0 + k / SR)
        quiet = quiet_frames / frames if frames else 1.0
        m["quietShare"] = round(quiet, 2)
        m["sampleAt"] = round(best[1], 1)
        m["guess"] = "silent" if quiet > 0.97 else ("voice" if quiet >= 0.25 else "constant")
    say("probe", duration=round(total, 2), tracks=meta, video=video, audioTracks=n)


def cmd_sample(a):
    import wave
    import numpy as np
    audio, _ = decode(a.input, a.track, a.start, a.duration or 6.0)
    peak = float(np.max(np.abs(audio))) if len(audio) else 0.0
    if peak > 0:
        audio = audio * min(4.0, 0.89 / peak)
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    with wave.open(a.out, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes())
    say("sample", out=a.out, seconds=round(len(audio) / SR, 2))


def copy_track(path, track, out):
    """Copy one audio track into its own file, untouched, so it can be played alone."""
    import av
    src = av.open(path)
    st = list(src.streams.audio)[track]
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    tmp = out + ".part"
    dst = av.open(tmp, "w", format="mp4")
    try:
        o = dst.add_stream_from_template(st)
    except AttributeError:
        o = dst.add_stream(template=st)
    for packet in src.demux(st):
        if packet.dts is None:
            continue
        packet.stream = o
        dst.mux(packet)
    dst.close(); src.close()
    os.replace(tmp, out)


def cmd_voices(a):
    done = {}
    for part in a.tracks.split(","):
        idx = int(part)
        out = os.path.join(a.outdir, "voice-%d.m4a" % idx)
        if not os.path.exists(out):
            say("stage", text="Preparing track %d so it can be played alone" % (idx + 1))
            copy_track(a.input, idx, out)
        done[str(idx)] = out
    say("voices", files=done)


# ---------- cleaning up what the model returns ----------

LAUGH = {"ha", "haha", "hahaha", "hah", "heh", "hehe", "hehehe", "hee"}
NOISE = {"la", "da", "na", "ba", "doo", "do", "dun", "dum", "bum", "boom", "dint", "ding", "dee", "mm", "hmm", "ooh", "oh",
         "ah", "uh", "woo", "whoo", "bah", "pa", "ta", "tsk", "sh", "shh", "brr", "ugh", "ow", "bop", "bap", "tss"}


FILLER = {"ugh", "uh", "um", "umm", "uhh", "er", "erm", "oh", "ooh", "oof", "ah", "ahh", "aw", "aww", "eh", "ew", "eww", "hm", "hmm", "mm", "mhm", "huh",
          "okay", "ok", "yeah", "yep", "yup", "yes", "no", "nope", "nah", "whoa", "woah", "wow", "hey", "yo", "geez", "jeez", "gosh", "damn", "dang",
          "oops", "whoops", "ow", "ouch", "boom", "bam", "yikes", "welp", "well", "so", "like", "right", "alright", "what"}


def bare(w):
    return re.sub(r"[^a-z']", "", w.lower())


NOISY = re.compile(r"^(?:(ha|he|ho|hee|heh)+h?|o+h+|a+h+|u+h+|e+w+|m+|h+m+|w+o+a*h*|y+e+a+h*|n+o+|a+w+|o+o+h*|u+g+h+|d[uo]+|la+|na+|da+|bo+m+|ba+m+)$")
LAUGHY = re.compile(r"^(ha|he|ho|hee|heh)+h?$")
# Phrases speech models are known to invent when they hear noise or silence.
PHANTOM = re.compile(r"(thanks? (you )?for watching|see you (in the )?next (time|video|one)|(please )?(like and )?subscribe|thank you for listening)[.!]*$", re.I)


def flag_phantoms(words):
    text = " ".join(w["w"] for w in words)
    m = PHANTOM.search(text)
    if not m:
        return 0
    n = len(m.group(0).split())
    for w in words[-n:]:
        w["phantom"] = True
    return n


def kind_of(words):
    toks = [bare(w["w"]) for w in words]
    toks = [t for t in toks if t]
    if not toks:
        return "sound"
    if all(t in LAUGH or LAUGHY.match(t) for t in toks):
        return "laugh"
    if len(toks) <= 4 and all(t in FILLER or NOISY.match(t) for t in toks):
        return "reaction"
    run = best = 1
    for i in range(1, len(toks)):
        run = run + 1 if toks[i] == toks[i - 1] else 1
        best = max(best, run)
    if best >= 4:
        return "sound"
    if len(toks) >= 3 and all(t in NOISE for t in toks) and len(set(toks)) <= 2:
        return "sound"
    return "speech"


def split_lines(words):
    """Break a run of words into lines at pauses and sentence ends, so no line runs on."""
    lines, cur = [], []
    for w in words:
        if cur:
            gap = w["start"] - cur[-1]["end"]
            length = cur[-1]["end"] - cur[0]["start"]
            ended = cur[-1]["w"][-1:] in ".?!"
            if gap > 0.7 or (ended and length > 1.0 and gap > 0.12) or (length > 12 and gap > 0.2) or length > 20:
                lines.append(cur)
                cur = []
        cur.append(w)
    if cur:
        lines.append(cur)
    return lines


def apply_corrections(words, corrections):
    """Apply learned word fixes.

    A fix marked "always" came from the word check, where every place was changed the same way.
    Any other fix is only a hint: it is used where the model itself was unsure, never on a word it heard clearly.
    """
    fixed = 0
    for w in words:
        key = bare(w["w"])
        fix = corrections.get(key)
        if not fix:
            continue
        if isinstance(fix, str):
            fix = {"to": fix, "always": False}
        if not fix.get("always") and w["p"] >= 0.5:
            continue
        lead = re.match(r"^[^A-Za-z0-9']*", w["w"]).group(0)
        tail = re.search(r"[^A-Za-z0-9']*$", w["w"]).group(0)
        w["was"] = w["w"]
        w["w"] = lead + fix["to"] + tail
        w["auto"] = True
        fixed += 1
    return fixed


def speech_clips(audio, gap=1.0):
    """Find where this person is actually talking, and group it into clips of up to about 28 seconds.

    Each clip is transcribed on its own, so a word can never be stamped far from where it was said.
    """
    from faster_whisper.vad import VadOptions, get_speech_timestamps
    regions = get_speech_timestamps(audio, VadOptions(min_silence_duration_ms=300, speech_pad_ms=150))
    clips, cur = [], None
    for r in regions:
        s, t = int(r["start"]), int(r["end"])
        if cur and s - cur[1] <= int(gap * SR) and t - cur[0] <= 28 * SR:
            cur[1] = t
        else:
            if cur:
                clips.append(cur)
            cur = [s, t]
    if cur:
        clips.append(cur)
    return clips


def frame_levels(audio, hop=320):
    """Loudness of every 20 ms of the track, in dB, and the level above which we call it sound."""
    import numpy as np
    n = len(audio) // hop
    if n == 0:
        return np.zeros(0), -45.0
    x = audio[:n * hop].reshape(n, hop)
    db = 20.0 * np.log10(np.maximum(1e-6, np.sqrt((x * x).mean(axis=1))))
    floor = float(np.percentile(db, 20))
    return db, min(-38.0, max(-56.0, floor + 14.0))


def tighten(words, db, gate, t0, hop=320):
    """Fit each word's start and end to where there is actually sound on this person's track.

    The speech model's word times are rough. The audio itself says exactly when sound starts and stops, so:
    - a word is pulled in to the sound inside its window,
    - a word stamped in silence is moved to unclaimed sound between its neighbours, if there is any,
    - a word with no sound anywhere near it is flagged, because it may not have been said,
    - a word's edges are grown over sound that no other word claims.
    """
    step = hop / SR
    n = len(db)
    fr = lambda t: max(0, min(n, int(round((t - t0) / step))))
    tm = lambda k: round(t0 + k * step, 2)
    quiet = 0
    for i, w in enumerate(words):
        lo = fr(words[i - 1]["end"]) if i > 0 else max(0, fr(w["start"]) - 75)
        hi = fr(words[i + 1]["start"]) if i + 1 < len(words) else min(n, fr(w["end"]) + 75)
        a, b = fr(w["start"]), max(fr(w["start"]) + 1, fr(w["end"]))
        on = [k for k in range(a, min(b, n)) if db[k] > gate]
        if not on:
            near = [k for k in range(max(lo, a - 75), min(hi, b + 75)) if db[k] > gate]
            if not near:
                w["quiet"] = True
                quiet += 1
                continue
            # take the run of sound closest to where the model put the word
            mid = (a + b) / 2.0
            k0 = min(near, key=lambda k: abs(k - mid))
            on = [k0]
        s, t = on[0], on[-1] + 1
        while s - 1 >= lo and s - 1 >= 0 and db[s - 1] > gate and (on[0] - s) < 60:
            s -= 1
        while t < hi and t < n and db[t] > gate and (t - on[-1]) < 60:
            t += 1
        if t - s >= 2:
            w["start"], w["end"] = tm(s), tm(t)
    for i in range(1, len(words)):   # keep words in order and not overlapping
        if words[i]["start"] < words[i - 1]["start"]:
            words[i]["start"] = words[i - 1]["start"]
        if words[i - 1]["end"] > words[i]["start"]:
            words[i - 1]["end"] = max(words[i - 1]["start"], words[i]["start"])
        if words[i]["end"] < words[i]["start"]:
            words[i]["end"] = words[i]["start"]
    return quiet


def mark_bleed(tracks, louder_by=8.0, hop=320, phrase_words=3, phrase_by=6.0):
    """Find words that are really the other person, picked up faintly by this person's mic.

    tracks: list of dicts with "words", "db" (loudness every 20 ms) and "t0".
    A word is bleed when another mic is clearly louder at that moment AND that other person said the same word then.
    """
    import numpy as np
    step = hop / SR
    def level(tr, a, b):
        i0 = max(0, int((a - tr["t0"]) / step)); i1 = min(len(tr["db"]), int((b - tr["t0"]) / step) + 1)
        if i1 <= i0:
            return -120.0
        return float(10.0 * np.log10(np.mean(np.power(10.0, tr["db"][i0:i1] / 10.0))))
    total = 0
    for ti, tr in enumerate(tracks):
        others = [o for oi, o in enumerate(tracks) if oi != ti]
        if not others:
            continue
        for o in others:
            o.setdefault("starts", [w["start"] for w in o["words"]])
        import bisect
        for w in tr["words"]:
            key = bare(w["w"])
            if len(key) < 2:
                continue
            own = level(tr, w["start"], w["end"])
            for o in others:
                if level(o, w["start"], w["end"]) - own < louder_by:
                    continue
                j = bisect.bisect_left(o["starts"], w["start"] - 1.0)
                while j < len(o["words"]) and o["words"][j]["start"] < w["end"] + 0.3:
                    if bare(o["words"][j]["w"]) == key:
                        w["bleed"] = True
                        break
                    j += 1
                if w.get("bleed"):
                    total += 1
                    break
    # Second pass: whole phrases. The same three or more words, in order, on two mics at the same moment (within half a second) is one person heard twice.
    # The quieter copy is the leak. This catches leaks the word-by-word pass misses because word times are a little off.
    import bisect as _b
    for ti, tr in enumerate(tracks):
        for oi, o in enumerate(tracks):
            if oi == ti:
                continue
            mine = [w for w in tr["words"] if bare(w["w"])]
            theirs = [w for w in o["words"] if bare(w["w"])]
            starts = [w["start"] for w in theirs]
            i = 0
            while i < len(mine):
                best, bj = 0, -1
                j = _b.bisect_left(starts, mine[i]["start"] - 0.5)
                while j < len(theirs) and theirs[j]["start"] < mine[i]["start"] + 0.5:
                    k = 0
                    # a leak is the same sound on both mics, so the two copies line up in time. People repeating each other do not.
                    while i + k < len(mine) and j + k < len(theirs) and bare(mine[i + k]["w"]) == bare(theirs[j + k]["w"]) and abs(mine[i + k]["start"] - theirs[j + k]["start"]) < 0.5:
                        k += 1
                    if k > best:
                        best, bj = k, j
                    j += 1
                if best >= phrase_words:
                    lo, hi = mine[i]["start"], mine[i + best - 1]["end"]      # judged over this mic's own copy only
                    if level(o, lo, hi) - level(tr, lo, hi) >= phrase_by:
                        for k in range(best):
                            if not mine[i + k].get("bleed"):
                                mine[i + k]["bleed"] = True
                                total += 1
                    i += best
                else:
                    i += 1
    return total


def track_level(tr, a, b, hop=320):
    import numpy as np
    step = hop / SR
    i0 = max(0, int((a - tr["t0"]) / step)); i1 = min(len(tr["db"]), int((b - tr["t0"]) / step) + 1)
    if i1 <= i0:
        return -120.0
    return float(10.0 * np.log10(np.mean(np.power(10.0, tr["db"][i0:i1] / 10.0))))


def load_model(name):
    from faster_whisper import WhisperModel
    import numpy as np
    device = "cpu"
    try:
        import ctranslate2
        if ctranslate2.get_cuda_device_count() > 0:
            device = "cuda"
    except Exception:
        device = "cpu"
    if device == "cuda":
        try:
            model = WhisperModel(name, device="cuda", compute_type="float16")
            list(model.transcribe(np.zeros(SR, dtype=np.float32), beam_size=1)[0])  # prove the graphics card works
            return model, "cuda"
        except Exception as e:
            say("note", text="The graphics card could not be used, so Mumble is using the processor. (%s)" % str(e).splitlines()[0][:160])
    threads = max(1, min(8, (os.cpu_count() or 4)))
    return WhisperModel(name, device="cpu", compute_type="int8", cpu_threads=threads), "cpu"


def cmd_check(a):
    info = {"engine": ENGINE_VERSION, "python": "%d.%d" % sys.version_info[:2]}
    import faster_whisper, ctranslate2, av
    info["fasterWhisper"] = faster_whisper.__version__
    try:
        info["gpuCount"] = ctranslate2.get_cuda_device_count()
    except Exception:
        info["gpuCount"] = 0
    say("check", **info)


def cmd_transcribe(a):
    pairs = []
    for part in a.tracks.split(","):
        idx, who = part.split(":")
        pairs.append((int(idx), who.strip().lower()))
    # What Mumble has learned: fixes and known words, for everyone and for each person.
    memory = {"fixes": {}, "known": {}}
    if a.memory and os.path.exists(a.memory):
        memory = json.load(open(a.memory, encoding="utf-8"))
    base = memory.get("leadIn") or "Okay, here we go. Two friends are playing a video game and talking over it. Whoa, what was that?"
    for f in memory.get("fillers", []):
        FILLER.add(f)

    def prompt_for(who):
        words = []
        for w in (memory.get("known", {}).get("all", []) + memory.get("known", {}).get(who, [])):
            if w and w not in words:
                words.append(w)
        return base + (" Names and words that come up: " + ", ".join(words[:60]) + "." if words else "")

    def fixes_for(who):
        f = dict(memory.get("fixes", {}).get("all", {}))
        f.update(memory.get("fixes", {}).get(who, {}))
        return f

    say("stage", text="Loading the speech model. The first time, this downloads it.")
    model, device = load_model(a.model)
    say("device", device=device, model=a.model)

    lines, t_begin = [], time.time()
    done_tracks = []
    for n, (idx, who) in enumerate(pairs):
        say("stage", text="Reading %s's audio" % who.capitalize(), track=idx, who=who)
        audio, t0 = decode(a.input, idx, a.start, a.duration,
                           progress=lambda f, i=idx: say("progress", phase="read", track=i, share=round(f, 3)))
        total = len(audio) / SR
        say("stage", text="Transcribing %s" % who.capitalize(), track=idx, who=who)
        words = []
        # Tight clips are the most accurate. On a processor they are slow, so Fast quality there uses looser ones.
        gap = float(os.environ.get("MUMBLE_GAP") or (1.0 if (device == "cuda" or a.model != "small.en") else 2.0))
        clips = speech_clips(audio, gap)
        beam = 5 if device == "cuda" else 2
        prompt = prompt_for(who)
        corrections = fixes_for(who)
        for c, (cs, ce) in enumerate(clips):
            segs, _ = model.transcribe(audio[cs:ce], language="en", beam_size=beam, word_timestamps=True, vad_filter=False,
                                       condition_on_previous_text=False, initial_prompt=prompt)
            off = t0 + cs / SR
            limit = t0 + ce / SR + 0.3
            for s in segs:
                for w in (s.words or []):
                    text = w.word.strip()
                    if text and w.start + off < limit:
                        words.append({"w": text, "start": round(w.start + off, 2), "end": round(min(w.end + off, limit), 2), "p": round(float(w.probability), 2)})
            if c % 8 == 0 or c == len(clips) - 1:
                say("progress", phase="transcribe", track=idx, who=who, share=round(min(1.0, ce / max(1, len(audio))), 3),
                    trackNumber=n + 1, trackCount=len(pairs))
        db, gate = frame_levels(audio)
        quiet = tighten(words, db, gate, t0)
        fixed = apply_corrections(words, corrections) if corrections else 0
        done_tracks.append({"who": who, "idx": idx, "words": words, "db": db, "t0": t0})
        say("trackDone", track=idx, who=who, words=len(words), autoFixed=fixed, quiet=quiet, clips=len(clips))

    bleed_cfg = memory.get("bleed", {})
    bled = mark_bleed(done_tracks, float(bleed_cfg.get("otherMicLouderByDb", 8.0)), phrase_words=int(bleed_cfg.get("phraseMinWords", 3)), phrase_by=float(bleed_cfg.get("phraseLouderByDb", 6.0)))
    share = float(bleed_cfg.get("lineShare", 0.6))
    faint_by = float(bleed_cfg.get("lineFaintByDb", 10.0))
    auto_by = float(bleed_cfg.get("lineAutoByDb", 25.0))
    for tr in done_tracks:
        for ws in split_lines(tr["words"]):
            flag_phantoms(ws)
            kind = kind_of(ws)
            if sum(1 for w in ws if w.get("bleed")) >= max(1, share * len(ws)):
                kind = "bleed"
            elif kind == "speech" and len(ws) >= 4 and len(ws) / max(0.05, ws[-1]["end"] - ws[0]["start"]) > 12:
                kind = "sound"   # nobody talks at 12 words a second: the model made up words for a short noise
            elif any(re.search(r"[^\x00-\x7f]", w["w"]) and not re.search(r"[\u2018\u2019\u201c\u201d\u2014\u2013\u2026]", w["w"]) for w in ws):
                kind = "sound"   # the model drifted into another alphabet: it is noise, not speech
            other_by = None
            if kind == "speech":
                # The other mic is far louder for this whole line while that person is talking: probably their voice leaking in.
                own = track_level(tr, ws[0]["start"], ws[-1]["end"])
                for o in done_tracks:
                    louder = track_level(o, ws[0]["start"], ws[-1]["end"]) - own
                    if o is tr or louder < faint_by:
                        continue
                    if any(x["start"] < ws[-1]["end"] and x["end"] > ws[0]["start"] for x in o["words"]):
                        other_by = round(louder, 1)
                        if louder >= auto_by:
                            # Far louder on the other mic: on Ultimate Drummer every such line was a leak. Mark it without asking.
                            kind = "bleed"
                            for w in ws:
                                w["bleed"] = True
                        else:
                            # Somewhat louder: usually real quiet talking under the other person. Ask, do not decide.
                            for w in ws:
                                if not w.get("bleed"):
                                    w["faint"] = True
                        break
            lines.append({"speaker": tr["who"], "track": tr["idx"], "start": ws[0]["start"], "end": ws[-1]["end"],
                          "kind": kind, "text": " ".join(w["w"] for w in ws), "words": ws})
            if other_by is not None:
                lines[-1]["otherMicLouderBy"] = other_by
    if bled:
        say("note", text="Found %d words that were the other person's voice leaking into a mic. They are marked as mic bleed." % bled)

    lines.sort(key=lambda s: (s["start"], s["track"]))
    for i, s in enumerate(lines, 1):
        s["id"] = "m-%05d" % i
    # mark lines where someone else is talking at the same time
    for i, s in enumerate(lines):
        for j in range(max(0, i - 6), min(len(lines), i + 7)):
            o = lines[j]
            if o["speaker"] != s["speaker"] and min(s["end"], o["end"]) - max(s["start"], o["start"]) > 0.4:
                s["overlap"] = True
                break

    out = {
        "formatVersion": 2, "layer": "transcript", "addedBy": "mumble", "engineVersion": ENGINE_VERSION,
        "runBy": a.by or "unknown", "created": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
        "source": os.path.basename(a.input), "model": a.model, "device": device,
        "range": {"start": a.start, "duration": a.duration},
        "speakers": {str(i): w for i, w in pairs}, "segments": lines,
    }
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    tmp = a.out + ".part"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False)
    os.replace(tmp, a.out)
    all_words = [w for s in lines for w in s["words"]]
    unsure = 0
    for s in lines:
        if s["kind"] != "speech":
            continue
        for i, w in enumerate(s["words"]):
            b = bare(w["w"])
            if not b or b in FILLER or NOISY.match(b):
                continue
            chk = memory.get("check", {})
            if w.get("bleed"):
                continue
            if w.get("faint") or (len(s["words"]) == 1 and w["p"] < chk.get("oneWordLineBelow", 0)):
                unsure += 1
                continue
            if w.get("phantom") or w["p"] < (chk.get("firstWordBelow", 0.08) if i == 0 else chk.get("otherWordsBelow", 0.15)) or (w.get("quiet") and w["p"] < chk.get("quietUnlessAbove", 0.5)):
                unsure += 1
    say("done", out=a.out, lines=len(lines), words=len(all_words), unsure=unsure,
        seconds=round(time.time() - t_begin), device=device)


def main():
    p = argparse.ArgumentParser(description="Mumble engine")
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("check")
    s = sub.add_parser("probe"); s.add_argument("--input", required=True)
    s = sub.add_parser("sample"); s.add_argument("--input", required=True); s.add_argument("--track", type=int, required=True)
    s.add_argument("--start", type=float, default=0.0); s.add_argument("--duration", type=float, default=6.0); s.add_argument("--out", required=True)
    s = sub.add_parser("voices"); s.add_argument("--input", required=True); s.add_argument("--tracks", required=True); s.add_argument("--outdir", required=True)
    s = sub.add_parser("transcribe"); s.add_argument("--input", required=True); s.add_argument("--tracks", required=True)
    s.add_argument("--out", required=True); s.add_argument("--model", default="small.en"); s.add_argument("--memory", default="")
    s.add_argument("--start", type=float, default=0.0)
    s.add_argument("--duration", type=float, default=None); s.add_argument("--by", default="")
    a = p.parse_args()
    add_gpu_libraries()
    try:
        {"check": cmd_check, "probe": cmd_probe, "sample": cmd_sample, "transcribe": cmd_transcribe, "voices": cmd_voices}[a.cmd](a)
    except SystemExit:
        raise
    except Exception as e:
        say("error", text=str(e).splitlines()[0][:300] if str(e) else e.__class__.__name__)
        sys.exit(1)


if __name__ == "__main__":
    main()
