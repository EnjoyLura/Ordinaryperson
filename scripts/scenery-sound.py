"""Score and environmental sound for the 60 s landscape cut. Run from project root."""
from pathlib import Path

import numpy as np
import scipy.signal as sig
import soundfile as sf


RATE = 48000
LENGTH = 60 * RATE
rng = np.random.default_rng(224481)
bed = np.zeros((LENGTH, 2), dtype=np.float32)


def n(seconds):
    return round(RATE * seconds)


def smooth(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def filt(sound, band, order=2):
    sos = sig.butter(order, band, btype="bandpass", fs=RATE, output="sos")
    return sig.sosfilt(sos, sound, axis=0).astype("f")


def diffuse(sound, duration, onset, decay, band):
    result = np.zeros_like(sound)
    t = np.arange(n(duration)) / RATE
    for i in range(2):
        ir = filt(rng.standard_normal(len(t)), band)
        ir *= smooth((t - onset) / .08) * np.exp(-t / decay)
        ir /= np.linalg.norm(ir)
        result[:, i] = sig.oaconvolve(.79 * sound[:, i] + .21 * sound[:, 1 - i], ir)[:len(sound)]
    return result


def arrangement():
    # Resolve the first 16 bars onto the original two-bar closing phrase.
    # Leave the reverb ringing in the gap between the end of the loop and black.
    path = Path("work/flight.wav")
    if not path.exists():
        path = Path("assets/flight.mp3")
    src, sr = sf.read(path, dtype="float32")
    if sr != 44100 or src.shape != (4515840, 2):
        raise ValueError("Expected the complete 102.4 s stereo music loop")
    src = sig.resample_poly(src, 160, 147, axis=0)
    music = np.zeros_like(bed)
    a, b = n(50.61), n(51.34)
    music[:b] = src[:b]
    join = smooth(np.linspace(0, 1, b - a))[:, None]
    music[a:b] *= np.cos(join * np.pi / 2)
    tail = src[n(44.8) + a:]
    tail[:b-a] *= np.sin(join * np.pi / 2)
    music[a:a+len(tail)] += tail
    end = n(57.6)
    music[end-n(.42):end] *= smooth(np.linspace(1, 0, n(.42)))[:, None]
    start = n(52.4)
    decay = diffuse(music[start:], 4., .085, .9, (170, 4580))
    rise = smooth((np.arange(len(decay)) / RATE - 1.8) / 2.6)
    music[start:] += decay * (.395 * rise)[:, None]
    music[:n(.22)] *= smooth(np.linspace(0, 1, n(.22)))[:, None]
    print("Scoring from", path)
    return music


def add(at, x, pan=0):
    first = n(at)
    length = min(len(x), LENGTH-first)
    stereo = np.sqrt([1-pan, 1+pan])
    if x.ndim == 1:
        x = x[:, None]
    bed[first:first+length] += x[:length] * stereo


def air(a, b, band, rms, attack, release, pan=0, gust=.7):
    count = n(b-a)
    t = np.arange(count)/RATE
    x = filt(rng.standard_normal((count, 2), dtype=np.float32), band)
    x /= np.sqrt(np.mean(x*x))
    amp = smooth(t / attack) * smooth((b-a-t) / release)
    for c in range(2):
        flutter = (.87 + .19*np.sin(gust*2.53*t+c*.4)
                   + .093*np.sin(gust*6.81*t+c) + .062*np.cos(gust*13.26*t+c))
        x[:, c] *= amp * rms * flutter
    add(a, x, pan)


def resonator(at, hz, amplitude, pan, length=2.7):
    # High, gently beating partials for the hanging chimes and the shooting star.
    t = np.arange(n(length))/RATE
    s = np.zeros_like(t)
    for k, vol in [(1, 1), (1.004, .36), (1.994, .29), (2.971, .121), (4.34, .054)]:
        tail = np.exp(-t*(4.4+1.84*k)/length)
        s += vol * np.sin(t*2*np.pi*hz*k) * tail
    add(at, amplitude*s*smooth(t/.012)*smooth((length-t)/.23), pan)


def bird(at, pan, pitch):
    # A chirp comprises a slide and two short chirrups. Use continuous phases.
    for dt, dur, start, end, level in [(0,.184,1.,1.36,.009),(.249,.097,1.33,1.04,.006),
                                      (.434,.114,1.08,1.3,.0064)]:
        t = np.arange(n(dur))/RATE
        u = t/dur
        freq = pitch*(start+(end-start)*smooth(u)+.075*np.sin(4*np.pi*u)+.06*np.sin(np.pi*u))
        phase = np.cumsum(freq)*(2*np.pi/RATE)
        voice = np.sin(phase) + .16*np.sin(2*phase)
        add(at+dt, voice*np.sin(np.pi*u)**1.45*level, pan)


# A soft breeze changes timbre and stereo width at each elevation.
air(0, 7.7, (47, 268), .014, 1.6, 2.4)
air(1.3, 7.1, (326, 1367), .0048, 2.1, 1.55, -.28)
air(5.72, 10.08, (2100, 8140), .004, .83, .92, -.21, 1.22)
air(5.98, 15.35, (145, 749), .0067, .85, 2., .17)
bird(6.74, -.53, 2338)
bird(8.73, .53, 1955)
air(8.9, 14.9, (653, 4220), .0053, 1.7, 1.39, .14, 1.22)
air(13.79, 20.4, (94, 419), .012, 1.36, 1.7, 0, 1.26)
for i in range(6):
    at = 14.72 + .676*i
    air(at, at+.423, (195, 1698), .0078, .145, .248, -.43+.14*i)

# The waterfall arrives slightly before the cut, then recedes as we climb.
air(18.38, 24.8, (52, 296), .024, 1.33, 1.65)
air(18.61, 24.53, (312, 2240), .015, 1.25, 1.53, -.06, .415)
air(18.65, 24.23, (2891, 9860), .0062, 1.31, 1.52, .08, .32)
air(23.11, 29.7, (69, 480), .0146, 1.01, 1.25)
air(24.4, 29.84, (412, 1744), .0054, 1.37, 1.73, .14)
air(28.13, 29.71, (38, 138), .037, .68, .84)
air(28.31, 29.76, (340, 3350), .017, .52, .9, -.33, 1.36)
air(28.5, 33.63, (153, 1510), .0186, .45, 1.11)
air(28.59, 33.36, (2067, 9370), .012, .27, 1.28, .14, 2.45)
for i in range(8):
    at = 28.69 + i*.473
    air(at, at+.7, (551, 4775), .0097, .193, .478, .44*(-1)**i, 2.14)

# Rising out of the valley and riding over the cloud sea.
air(32.85, 38.83, (97, 528), .0141, 1.43, 1.33)
air(34.8, 38.65, (1346, 5485), .0037, .78, 1.2, -.27, 1.71)
air(37.51, 46.97, (58, 288), .023, 1.18, 1.59)
air(37.89, 41.91, (321, 1163), .0112, .68, .98, .31)
air(40.81, 42.39, (47, 154), .0332, .785, .77)
air(41.08, 46.83, (454, 2830), .0105, .573, 1.07, -.16, .96)
air(44.31, 46.92, (198, 1492), .015, .673, 1.056, .36)
air(46.18, 55.83, (105, 471), .0084, 1.085, 1.54)
air(46.81, 55.53, (713, 4331), .0032, 1.452, 1.21, -.087)
resonator(51.22, 880, .018, .38)
resonator(51.58, 1318.5, .012, .44)
air(54.28, 60, (49, 392), .009, 1.86, 2.54)
resonator(58.04, 1174.66, .0095, .21, 2.25)
bed += .377*diffuse(bed, 2.5, .045, .44, (176, 5647))
music = arrangement()
mix = (music + bed) * 1.18
mix[-n(1.27):] *= smooth(np.linspace(1, 0, n(1.27)))[:, None]
mix *= min(.83/np.max(np.abs(mix)), 1)
if not np.isfinite(mix).all():
    raise ValueError("Non-finite samples")
print("Peak dBFS", round(20*np.log10(np.max(np.abs(mix))), 2))
print("Duration", len(mix)/RATE, "s")
Path("work/scenery").mkdir(exist_ok=True, parents=True)
sf.write("work/scenery/score.wav", mix, RATE, subtype="PCM_24")
