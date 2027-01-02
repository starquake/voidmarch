"""Makes the boss captains' babble (#417): one file of 50 syllables a fleet.

A syllable is one of 10 onsets and one of 5 vowels. Each starts at a whole
slot of its fleet's file, in the order of ONSETS and then VOWELS. The game
strings them together along a line's text: frontend/src/sim/babble.ts has the
same order and slots. Needs only Python and ffmpeg, and gives the same files
each time:

    python3 tools/captain-voices.py internal/web/static/audio/captains
"""

import array
import math
import pathlib
import random
import subprocess
import sys
import tempfile
import wave

RATE = 32000

# Each vowel's formants in Hz.
VOWELS = {
    "a": (730, 1090, 2440),
    "e": (530, 1840, 2480),
    "i": (290, 2250, 3000),
    "o": (570, 860, 2410),
    "u": (320, 900, 2240),
}
# Each onset's noise (center in Hz, seconds, level) and the formants it slides from.
ONSETS = {
    "": (None, None),
    "p": ((900, 0.010, 0.9), (300, 900, 2200)),
    "t": ((4200, 0.012, 0.8), (300, 1750, 2700)),
    "k": ((1900, 0.016, 0.9), (300, 2000, 2400)),
    "s": ((5800, 0.045, 0.5), (320, 1700, 2600)),
    "f": ((3500, 0.035, 0.28), (300, 1100, 2200)),
    "m": (None, (260, 1100, 2200)),
    "l": (None, (360, 1150, 2100)),
    "w": (None, (300, 700, 2200)),
    "j": (None, (280, 2200, 3000)),
}
# Each fleet's voice: pitch in Hz, formant scale, seconds of voice, roughness,
# the pitch's bend over a syllable, its seconds of slot, and its effect.
FLEETS = {
    "klaed": {"f0": 88, "scale": 0.86, "length": 0.105, "rough": 0.5, "bend": -0.10, "slot": 0.20, "growl": 1.9, "echo": 0},
    "nairan": {"f0": 235, "scale": 1.17, "length": 0.110, "rough": 0, "bend": 0.07, "slot": 0.20, "growl": 0, "echo": 0},
    "nautolan": {"f0": 112, "scale": 0.95, "length": 0.190, "rough": 0.06, "bend": -0.16, "slot": 0.40, "growl": 0, "echo": 0.33},
}
# The Nautolan's echo comes this many seconds later.
ECHO_SECONDS = 0.11
PEAK = 0.7
FORMANTS = ((1, 80), (0.62, 110), (0.28, 170))


def resonator(freq: float, width: float) -> tuple[float, float]:
    """The feedback of a filter that rings at freq."""
    r = math.exp(-math.pi * width / RATE)
    return 2 * r * math.cos(2 * math.pi * freq / RATE), r


def syllable(voice: dict, onset: str, vowel: str) -> list[float]:
    """One syllable, its onset's noise first, its peak at 1."""
    rng = random.Random(f"{onset}{vowel}{voice['f0']}")
    n = int(voice["length"] * RATE)
    noise, start = ONSETS[onset]
    target = VOWELS[vowel]
    start = start or target
    ring = [[0.0, 0.0] for _ in FORMANTS]
    hiss = [0.0, 0.0]
    phase, period = 0.0, 1.0
    lead = int((noise[1] if noise else 0) * RATE)
    tail = 0.006 * RATE
    out = []
    for i in range(n + lead):
        x = 0.0
        t = (i - lead) / n
        if t >= 0:
            phase += voice["f0"] * (1 + voice["bend"] * t) * period / RATE
            if phase >= 1:
                phase -= 1
                period = 1 + voice["rough"] * rng.uniform(-0.22, 0.22)
            glottis = 3 * (phase / 0.6) ** 2 - 2 * (phase / 0.6) ** 3 if phase < 0.6 else max(0, 1 - ((phase - 0.6) / 0.12) ** 2)
            glottis += rng.uniform(-1, 1) * (0.05 + 0.16 * voice["rough"]) - 0.42
            slide = min(1, t * voice["length"] / 0.032)
            slide = slide * slide * (3 - 2 * slide)
            for j, (level, width) in enumerate(FORMANTS):
                a, r = resonator((start[j] + (target[j] - start[j]) * slide) * voice["scale"], width)
                y = glottis * (1 - r) * 2.2 + a * ring[j][0] - r * r * ring[j][1]
                ring[j] = [y, ring[j][0]]
                x += level * y
            x *= min(1, t / 0.06) * min(1, (1 - t) / 0.28)
            if onset == "m":
                x *= 0.55 + 0.45 * slide
        if noise and i < lead + tail:
            a, r = resonator(noise[0], 1400)
            y = rng.uniform(-1, 1) * (1 - r) + a * hiss[0] - r * r * hiss[1]
            hiss = [y, hiss[0]]
            x += noise[2] * y * math.sin(math.pi * i / (lead + tail)) * 1.2
        out.append(x)
    peak = max(map(abs, out))
    return [x / peak for x in out]


def sheet(voice: dict) -> list[float]:
    """All of a fleet's syllables, each at its slot."""
    slot = int(voice["slot"] * RATE)
    out = []
    for onset in ONSETS:
        for vowel in VOWELS:
            clip = syllable(voice, onset, vowel)
            clip += [0.0] * (slot - len(clip))
            if voice["growl"]:
                clip = [math.tanh(voice["growl"] * 0.8 * x) for x in clip]
            if voice["echo"]:
                delay = int(ECHO_SECONDS * RATE)
                clip = [x + (voice["echo"] * clip[i - delay] if i >= delay else 0) for i, x in enumerate(clip)]
            peak = max(map(abs, clip))
            out += [x / peak * PEAK for x in clip]
    return out


def main() -> None:
    folder = pathlib.Path(sys.argv[1])
    folder.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as work:
        for fleet, voice in FLEETS.items():
            raw = pathlib.Path(work) / f"{fleet}.wav"
            with wave.open(str(raw), "wb") as out:
                out.setnchannels(1)
                out.setsampwidth(2)
                out.setframerate(RATE)
                out.writeframes(array.array("h", (int(x * 32767) for x in sheet(voice))).tobytes())
            encode = ["ffmpeg", "-v", "error", "-y", "-i", str(raw), "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact"]
            subprocess.run([*encode, "-c:a", "libopus", "-b:a", "32k", str(folder / f"{fleet}.ogg")], check=True)
            subprocess.run([*encode, "-c:a", "libmp3lame", "-b:a", "48k", str(folder / f"{fleet}.mp3")], check=True)


if __name__ == "__main__":
    main()
