"""Mix the game's score and flight Foley for a 60 s, 48 kHz stereo film."""
import sys
from pathlib import Path

import numpy as np
import scipy.signal as sig
from scipy.ndimage import maximum_filter1d, uniform_filter1d
import soundfile as sf

SR = 48000
N = 60 * SR
TAU = 2 * np.pi
rng = np.random.default_rng(28195)
fx = np.zeros((N, 2), dtype='f')


def n(s):
    return round(SR*s)


def time(duration):
    return np.arange(n(duration))/SR


def ease(x):
    a = np.clip(x, 0, 1)
    return a*a*(3-2*a)


def score():
    path = Path('work/flight.wav')
    if not path.exists():
        path = Path('assets/flight.mp3')
    original, rate = sf.read(path, dtype='float32')
    if rate != 44100 or original.shape != (4515840, 2):
        raise ValueError('Expected the stereo 102.4 s music loop')
    # Twenty intact bars of 凌风引, 75 -> 80 BPM. One beat = 45 video frames.
    src = sig.resample_poly(original, 50, 49, axis=0)
    music = src[n(24):n(84)].copy()
    music[:n(.024)] *= ease(time(.024)/.024)[:, None]
    # The last sustained D opens into its own reverb tail. Do not start
    # another phrase over the final pullback.
    start = n(56.4)
    tail = music[start:].copy()
    t = time(3.6)
    for i in range(2):
        rt = time(2.85)
        room = noise(len(rt), (190, 4097))*ease((rt-.06)/.19)*np.exp(-rt/.683)
        room /= np.linalg.norm(room)
        wet = sig.oaconvolve(tail[:, i], room)[:len(tail)]
        music[start:, i] += .39*wet*ease((t-.187)/1.23)
    print('Music:', path, 'at 80 BPM')
    return music


def put(at, x, pan=0):
    a = n(at)
    if a < 0:
        x = x[-a:]
        a = 0
    if a >= N:
        return
    if x.ndim == 1:
        x = x[:, None]
    y = x*np.sqrt([1-pan, 1+pan])
    count = min(len(y), N-a)
    fx[a:a+count] += y[:count]


def noise(count, band, stereo=False):
    sos = sig.butter(2, band, fs=SR, btype='bandpass', output='sos')
    shape = (count, 2) if stereo else count
    y = sig.sosfilt(sos, rng.standard_normal(shape, dtype='f'), axis=0)
    return y / np.sqrt(np.mean(y*y))


def air(at, end, band, level, attack, release, pan=0, rate=1.):
    t = time(end-at)
    env = ease(t/attack)*ease((end-at-t)/release)
    sound = noise(len(t), band, True)
    for k in range(2):
        phase = rng.uniform(-3, 3)
        amp = .94 + .19*np.sin(4.31*rate*t+phase) + .08*np.sin(9.5*rate*t+k)
        sound[:, k] *= amp*env*level
    put(at, sound, pan)


def bell(at, note, level, pan=0, seconds=2.26):
    # Partial frequencies for a struck piece of jade, with a stereo return.
    t = time(seconds)
    hz = 440*2**((note-69)/12)*16/15
    wave = np.zeros_like(t)
    for k, strength in [(1, 1), (1.004, .36), (2.01, .32), (2.964, .17), (4.13, .048), (6.3, .019)]:
        wave += strength*np.sin(t*TAU*hz*k)*np.exp(-t*(3.5+2*k)/seconds)
    x = wave*ease(t/.005)*ease((seconds-t)/.18)*level
    put(at, x, pan)
    put(at+.1875, .26*x, -.8*pan)
    put(at+.375, .14*x, .5*pan)


def drum(at, hz, level, pan=0, length=1.32):
    t = time(length)
    head = np.zeros_like(t)
    for k, strength in [(1, 1), (1.582, .43), (2.13, .26), (2.75, .14), (3.91, .079)]:
        phase = TAU*k*hz*(t+.012*(1-np.exp(-t*21))+.003*(1-np.exp(-t*228)))
        head += np.sin(phase)*strength*np.exp(-t*(3.48+2.32*k)/length)
    body = head*ease(t/.003)
    body += .132*noise(len(t), (92, 792))*np.exp(-t*43)*ease(t/.0018)
    body += .057*noise(len(t), (1330, 5720))*np.exp(-t*114)*ease(t/.0009)
    put(at, body*level*ease((length-t)/.15), pan)


def streak(at, amp, direction, duration=.28):
    # A blade or a spray passes from one side of the audience to the other.
    t = time(duration)
    u = t/duration
    signal = .66*noise(len(t), (163, 729))+.46*noise(len(t), (815, 5827))
    signal *= amp*np.sin(np.pi*u)**2.4
    x = direction*np.tanh(6*(u-.5))
    put(at-duration*.5, signal[:, None]*np.sqrt(np.stack((1-x, 1+x), axis=1)))


def break_air(at, amp, note):
    air(at-.342, at+.22, (130, 1188), .024*amp, .31, .248, .16, 1.36)
    drum(at, 55, .243*amp, length=1.53)
    drum(at+.039, 91, .102*amp, -.136, .78)
    # A short upper impact keeps the launch audible on small speakers.
    t = time(.31)
    attack = np.sin(TAU*(134*t+3.7*(1-np.exp(-28*t))))
    attack += .398*np.sin(TAU*(215*t+3.57*(1-np.exp(-37*t))))
    put(at+.009, .12*amp*attack*ease(t/.0019)*np.exp(-t*21)*ease((.31-t)/.094))
    air(at+.003, at+.96, (52, 259), .052*amp, .049, .84)
    air(at+.02, at+.63, (613, 4492), .022*amp, .036, .528)
    streak(at+.142, .046*amp, -.78, .34)
    bell(at+.065, note, .056*amp, .24, 1.42)


def landscape():
    # Opening launch, flowers against the lens, two wakes across the lake.
    break_air(.14, 1.02, 83)
    air(-.32, 3.41, (67, 498), .018, .52, .42)
    air(.2, 2.87, (970, 5971), .0086, .164, .423)
    for j, at in enumerate([.475, .68, 1.1, 1.45, 1.825, 2.33, 2.69, 2.866]):
        streak(at, .019, .9*(-1)**j, .172+j*.01)
    # Match the rushing petals with spray, without a second boom.
    air(2.85, 3.91, (226, 2243), .027, .232, .699, -.08)
    air(2.89, 5.68, (77, 560), .026, .301, .62)
    air(3.109, 5.61, (417, 2818), .023, .132, .58)
    air(3.153, 5.63, (2521, 11070), .0156, .15, .58)
    for j in range(12):
        streak(3.217+j*.174, .025, (-1)**j*.72, .271)
    # The same pair of swords banks up from the lake.
    drum(5.25, 59, .124)
    bell(5.9, 78, .044, -.46)
    bell(6.053, 83, .039, .51)
    air(5.12, 9.38, (75, 397), .025, .46, .72)
    streak(6.21, .034, .65, .75)
    streak(8.84, .043, -.87, .89)

    # Rain and the stone arch. Keep a bed of water until the rainbow is clear.
    air(8.61, 14.92, (1230, 7901), .0122, .62, 2.44, .06, .42)
    air(8.74, 14.48, (220, 1000), .0158, .49, 2.27, -.11, .34)
    for j in range(112):
        at = rng.uniform(8.97, 13.76)
        t = time(.083)
        drop = noise(len(t), (2197, 9219))*np.exp(-t*77)*ease(t/.0018)
        put(at, drop*rng.uniform(.0043, .0163), rng.uniform(-.91, .91))
    streak(10.86, .048, .41, .674)
    drum(10.965, 66, .091, length=.93)
    air(10.438, 12.236, (1200, 7462), .009, .54, .42)
    air(12.09, 14.86, (168, 614), .012, .86, .79)
    for at, note, pan in [(13.48, 71, -.38), (13.844, 76, .127), (14.21, 78, .46)]:
        bell(at, note, .047, pan, 2.68)
    # Closely spaced wing beats pass the camera over the water.
    air(14.6, 20.03, (126, 517), .011, 1.79, .71, -.182)
    air(16.3, 19.7, (627, 3657), .005, .848, .83)
    for j in range(5):
        streak(16.64+.632*j, .0169, .55*(-1)**j, .396)
    # Drop into the valley, then let the rush recede into the night.
    streak(19.585, .029, -.56, .54)
    air(19.17, 24.15, (71, 321), .031, 1.11, .99)
    air(19.47, 23.84, (357, 1702), .0149, 1.05, 1.1)
    streak(22.256, .039, -.78, .946)
    bell(22.378, 81, .037, -.24)

    # Moonlight on the bridge, then drifting snow over the orchard.
    air(23.57, 27.31, (395, 2848), .011, .576, .58, .14, .57)
    bell(24.018, 71, .044, .423, 2.58)
    bell(24.719, 78, .022, .576, 1.81)
    air(26.57, 30.38, (243, 1592), .0096, .66, .65, -.28, .51)
    air(26.46, 30.6, (66, 360), .0153, .75, .492, .14)
    streak(28.616, .013, .571, .85)
    air(29.68, 34.8, (79, 300), .023, .68, 1.31)
    air(29.57, 33.81, (397, 2492), .0159, .96, .78, .238, .69)
    air(29.67, 33.58, (2274, 7842), .0082, .47, 1.24)
    air(31.74, 34.76, (493, 1356), .011, 1.56, .765)

    # The peak at 36 s follows the first frame out of the cloud bank.
    air(32.08, 36.21, (97, 280), .0256, .7, .244)
    air(34.37, 36.04, (229, 1201), .026, 1.27, .212)
    air(34.95, 35.997, (1660, 6044), .013, .94, .087)
    drum(36, 52, .251, length=2.12)
    bell(36.013, 74, .074, -.34, 3.4)
    bell(36.124, 81, .041, .21, 3.12)
    bell(36.34, 86, .044, .43, 3.6)
    air(36, 38.83, (1510, 9441), .012, .075, 2.47)
    air(36.01, 38.98, (197, 931), .0116, .246, 2.41)
    streak(39.14, .027, .32, .615)
    air(39, 46.81, (47, 214), .031, .923, .81)
    air(39.16, 45.64, (315, 1520), .017, .91, 1.58)
    air(40.459, 43.97, (1777, 4587), .0092, .771, .51, .042, 1.93)
    for j in range(6):
        streak(40.22+.561*j, .024, .91*(-1)**j, .626)
    streak(43.55, .038, .51, 1.29)
    bell(46.195, 78, .046, .218, 2.65)
    air(46.27, 52.89, (114, 739), .01, 1.59, .87)
    air(48.07, 52.58, (1132, 3754), .0046, 1.39, .876)
    # Clear the last ridge and keep moving together through the sunset.
    air(50.78, 59.49, (89, 442), .012, 1.56, 2.854, -.038, .472)
    air(51.07, 59.16, (742, 2949), .0048, 1.61, 2.94, .14, .31)
    bell(51.13, 78, .024, .36, 2.42)
    bell(57.025, 74, .044, -.184, 2.851)
    bell(57.179, 81, .018, .223, 2.71)


def percussion():
    # Answer the flute in phrases. Leave the quiet bridge and last cadence open.
    for bar in [0, 1, 2, 4, 5, 6, 7, 10, 11, 12, 13, 14, 15, 16, 17]:
        a = 3*bar
        strength = .86 if bar < 8 else 1.
        if bar not in (0, 1, 12, 13):
            drum(a, 66, .106*strength, -.075, 1.1)
        if bar not in (6, 10, 15, 17):
            drum(a+1.491, 81, .074*strength, .118, .86)
        if bar in (0, 2, 5, 10, 13, 14):
            drum(a+.747, 111, .043, .24, .623)
            drum(a+2.251, 108, .066, -.33, .571)
        if bar in (1, 5, 10, 13, 15):
            drum(a+2.622, 93, .067, .29, .687)
            drum(a+2.812, 118, .049, -.17, .561)


def master():
    music = score()
    landscape()
    percussion()
    # A short, decorrelated return on the flight effects.
    rt = time(2.28)
    for c in range(2):
        impulse = noise(len(rt), (179, 5401))*ease((rt-.033)/.052)*np.exp(-rt/.371)
        impulse /= np.linalg.norm(impulse)
        fx[:, c] += .237*sig.oaconvolve(fx[:, c], impulse)[:N]
    keys = [
        (0, 1.13), (2, 1.1), (5.17, 1.19), (8.55, 1.08), (9.2, .79),
        (11.26, .83), (12.8, 1.01), (14.16, 1.14), (18, 1.1), (21.6, 1.04),
        (23.67, .91), (24.19, .709), (26.79, .734), (28.52, .93), (29.39, 1.13),
        (32.1, 1.05), (34.53, .846), (35.68, .551), (35.934, .51), (36.09, 1.24),
        (37.55, 1.19), (40.13, 1.1), (42, 1.02), (46.68, 1.01), (48.16, 1.136),
        (51.74, 1.108), (52.86, .918), (55.17, .963), (57.11, .961), (58.81, .822), (60, .635)]
    for (a, v), (b, w) in zip(keys, keys[1:]):
        k = n(b)-n(a)
        music[n(a):n(b)] *= (v+(w-v)*ease(np.arange(k)/k))[:, None]
    # Only the opening acceleration pushes the strings into the background.
    t = time(.447)
    i = n(.14-.084)
    music[i:i+len(t)] *= (1-.173*ease(t/.085)*ease((.447-t)/.353))[:, None]
    mix = (music + fx)*1.14
    mix[:n(.019)] *= ease(time(.019)/.019)[:, None]
    mix[-n(2.314):] *= (1-ease(time(2.314)/2.254))[:, None]
    # Linked stereo limiter with a small look-ahead, retaining transient shape.
    peaks = maximum_filter1d(np.abs(mix).max(axis=1), size=n(.037), mode='wrap')
    gain = np.minimum(1, .81/np.maximum(peaks, .00001))
    mix *= uniform_filter1d(gain, size=n(.024), mode='wrap')[:, None]
    if mix.shape != (N, 2) or not np.isfinite(mix).all():
        raise ValueError('Invalid master')
    print('60 s, peak', round(20*np.log10(np.abs(mix).max()), 2), 'dBFS')
    folder = Path(sys.argv[1] if len(sys.argv) > 1 else 'work/soar')
    folder.mkdir(parents=True, exist_ok=True)
    sf.write(folder/'score.wav', mix, SR, subtype='PCM_24')


if __name__ == '__main__':
    master()
