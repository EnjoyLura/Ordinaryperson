"""Render 《凌风引》, a 102.4 second, 75 BPM stereo loop.

Requires Python with numpy, scipy and soundfile, plus an ffmpeg build with
libmp3lame. Supply VSCO 2 CE samples by basename in work/sounds or use --fetch.
The distributed game uses just the resulting compressed music.
"""
from pathlib import Path
from functools import lru_cache
from argparse import ArgumentParser
from urllib.request import urlretrieve
from urllib.parse import quote
import subprocess
import numpy as np
import scipy.signal as sig
import soundfile as sf

parser=ArgumentParser(description=__doc__)
parser.add_argument('--samples',type=Path,default=Path('work/sounds'))
parser.add_argument('--fetch',action='store_true')
parser.add_argument('--ffmpeg',default='ffmpeg')
args=parser.parse_args()

instruments={
    'c':('Strings/Cello Section/susvib','susvib_{}_v1_1.wav','C1 E1 G1 B1 D2 F2 A2 C3 B3',2),
    'v':('Strings/Violin Section/susVib','VlnEns_susVib_{}_v1.wav','G2 A2 D3 A3 C4 E4 G4',2),
    'r':('Brass/F Horn/sus','MOHorn_sus_{}_v1_1.wav','G1 D2 A2 C3',2),
    'h':('Strings/Harp','KSHarp_{}_mf.wav','F2 A2 C3 E3 G3 B3 D4 F4 A4 C5 E5 G5 B5 D6',1),
    'f':('Woodwinds/Flute/susvib','LDFlute_susvib_{}_v1_1.wav','C3',2)
}
banks={k:{} for k in instruments}
for inst,(folder,template,notes,octave) in instruments.items():
    for note in notes.split():
        midi=12*(int(note[1])+octave)+(0,2,4,5,7,9,11)['CDEFGAB'.index(note[0])]
        path=args.samples/template.format(note)
        if args.fetch and not path.exists():
            path.parent.mkdir(exist_ok=True,parents=True)
            url='https://raw.githubusercontent.com/sgossner/VSCO-2-CE/master/'+quote(folder+'/'+path.name)
            urlretrieve(url,path)
        banks[inst][midi]=path
rng=np.random.default_rng(9401)
S=44100
eighth=.4
length=round(S*32*8*eighth)
orchestra=np.zeros((length,2),np.float32)
zither=np.zeros_like(orchestra)
reed=np.zeros_like(orchestra)
def filt(x,cutoff,order=2):
    kind='bandpass' if isinstance(cutoff,tuple) else 'lowpass'
    return sig.sosfilt(sig.butter(order,cutoff,kind,fs=S,output='sos'),x,axis=0).astype('f')
def rms(x):
    return np.sqrt(np.mean(x*x))
def ease(x):
    x=np.clip(x,0,1)
    return x*x*(3-2*x)
def write(track,x,at,level,pan):
    if x.ndim==1: x=x[:,None]
    stereo=x*level*np.sqrt(np.array([1-pan,1+pan],dtype='f'))
    start=round(at*S)%length
    cut=min(len(stereo),length-start)
    track[start:start+cut]+=stereo[:cut]
    if cut<len(stereo):track[:len(stereo)-cut]+=stereo[cut:]
@lru_cache(None)
def raw(inst,n):
    x,r=sf.read(banks[inst][n],dtype='float32',always_2d=True)
    if inst=='h':
        skip=max(0,np.argmax(np.max(abs(x),axis=1)>np.max(abs(x))*.07)-round(r*.006))
        x=x[skip:]
    if inst=='f':x=x[round(.143*r):].mean(1,keepdims=True)
    return x,r
@lru_cache(None)
def voice(inst,n):
    k=min(banks[inst],key=lambda key:abs(key-n))
    x,r=raw(inst,k)
    detune=.072 if inst=='h' else 0
    ratio=r/S*2**((n-k+detune)/12)
    idx=np.arange(min(len(x)/ratio,5.25*S))*ratio
    y=np.stack([np.interp(idx,np.arange(len(x)),ch) for ch in x.T],axis=1)
    y=filt(y,(38,{'h':7800,'c':3550,'v':4900,'r':2100}[inst]))
    return y/max(.0001,rms(y[:round(S*1.8)]))
def bow(inst,n,at,level,pan,attack=.96,sustain=3.36,release=1.05):
    x=voice(inst,n)[:int((sustain+release)*S)]
    t=np.arange(len(x))/S
    env=ease(t/attack)*ease((len(x)/S-t)/release)
    write(orchestra,x*env[:,None],at+rng.normal(-.54,.047),level,pan)

# Pluck harmonics bend and sharpen at the instant of attack. The sampled harp
# adds a natural wooden resonance below the synthetic moving bridge.
def qin(n,at,level,pan=.23,bend=0,duration=2.44):
    x=voice('h',n)[:round(S*duration)]
    t=np.arange(len(x))/S
    f=440*2**((n-69)/12)
    pressure=bend*ease((t-.14)/.212)*ease((.89-t)/.31)
    tension=.103*np.exp(-t*30)+pressure+.036*np.sin(29*t)*ease((t-.27)/.28)
    roll=np.cumsum(2**(tension/12))
    phase=2*np.pi*f*roll/S
    string=np.zeros_like(t)
    for k,amp in enumerate((.49,.322,.289,.185,.11,.081,.05,.035,.026)):
        m=k+1
        string+=amp*np.sin(m*phase*(1+.000027*m*m))*np.exp(-t*(1.05+.42*k+.57*f/770))
    string+=rng.normal(size=len(t))*.084*np.exp(-t*85)
    env=ease(t/.004)*ease((len(t)/S-t)/.61)
    if bend:x=np.stack([np.interp(roll,np.arange(len(x)),ch) for ch in x.T],axis=1)
    write(zither,(x*.32+string[:,None]*2.49)*env[:,None],at+rng.normal(0,.012),level,pan)
def xiao(n,at,dur,level,bend=0):
    # Legato breath with finger slides, different vibrato attacks and air noise.
    t=np.arange(round((dur+.054)*S))/S
    f=440*2**((n-69)/12)
    vib=ease((t-.13)/.38)*np.sin((rng.uniform(28.2,33.1)+.65*t)*t)
    cents=vib*.114-(.22-bend)*np.exp(-t/(.052 if bend==0 else .092))-.089*ease((t-dur+.17)/.17)
    roll=np.cumsum(2**(cents/12))
    ph=2*np.pi*f*roll/S
    sample,r=raw('f',60)
    offset=rng.uniform(.03,.28)*r
    pipe=np.interp(offset+roll*r/S*2**((n-59.96)/12),np.arange(len(sample)),sample[:,0])
    pipe=pipe/max(.00001,rms(pipe))
    air=filt(rng.normal(size=len(t)),(1750,5370))
    tone=np.sin(ph)+.207*np.sin(2*ph+1.7)+.092*np.sin(3*ph+.52)+.026*np.sin(4*ph+.37)
    tone+=pipe*(.232 if n<72 else .132)+air*(.090+.358*np.exp(-20*t))
    env=ease(t/min(.096,dur*.32))*ease((dur+.054-t)/min(.173,dur*.48))
    env*=.87+.119*np.sin(np.pi*t/dur)+.038*vib
    write(reed,tone*env,at,level*1.33,-.115)

# Chord voicing from bass to soprano. The middle eight ascend above the clouds,
# then release into a lower-register answer and a plucked reprise.
harmony={
'D':(38,45,54,57,64),'G':(31,43,50,59,62),'B':(35,42,50,57,66),'A':(33,45,52,59,62),
'E':(40,47,55,59,66),'F':(30,42,50,57,64),'H':(33,40,49,57,64),'J':(38,45,52,59,66),
'L':(43,50,57,62,71),'N':(35,47,54,62,69),'P':(37,45,52,57,64),'Q':(38,45,50,57,62)}
changes='DGBADGBA EGJHGLAH BFGADPBN EGAJGLAQ'.replace(' ','')
levels=[
 .26,.32,.4,.49,.55,.53,.62,.65,
 .71,.73,.79,.82,.9,.96,1.0,.78,
 .65,.63,.74,.81,.87,.91,.96,.92,
 .82,.94,.93,.69,.45,.39,.32,.23]
# Durations in eighths. A zero pitch is a breath. The optional third value is
# the number of semitones to scoop from at the beginning of a note.
melody=[
 [],[(0,6),(62,1),(64,1)],
 [(69,3,-1.4),(71,1),(69,2),(66,1),(64,1)],
 [(62,3),(64,2.6),(0,1.4),(59,1)],
 [(62,2,-.9),(66,1),(69,1),(74,3,-1.1),(71,1)],
 [(69,1.5),(66,.5),(64,1),(62,1),(59,2.8),(0,1.2)],
 [(66,1),(69,1),(71,3,-1),(74,1),(71,1),(69,1)],
 [(64,3.2),(0,1.8),(62,1),(64,1),(69,1)],
 [(71,3,-1.5),(74,1),(76,3),(74,1)],
 [(71,1),(69,2),(71,1),(66,1),(64,1),(62,2)],
 [(69,2,-.8),(74,2),(71,3,-1),(69,1)],
 [(64,4),(0,2),(66,1),(69,1)],
 [(71,3,-1),(74,1),(76,2),(78,1),(76,1)],
 [(74,2),(71,2),(69,1),(71,1),(74,2)],
 [(76,3,-1.6),(81,2.7),(78,.3),(76,1),(74,1)],
 [(76,2,-1),(73,1),(69,3),(0,2)],
 [(59,1),(62,1),(66,4,-1.7),(64,1),(62,1)],
 [(57,3),(59,1),(62,2),(0,2)],
 [(64,1),(62,1),(59,2),(62,2,-.6),(64,1),(66,1)],
 [(69,4,-1.2),(0,2),(69,1),(71,1)],
 [(74,3,-1),(76,1),(78,3,-.8),(76,1)],
 [(74,1),(73,1),(69,3,-.7),(64,1),(66,1),(69,1)],
 [(71,3,-1.7),(74,1),(71,2),(69,1),(66,1)],
 [(62,3),(66,2),(0,3)],
 [(64,1),(66,1),(69,2),(71,3,-1),(74,1)],
 [(76,2),(78,2,-1.3),(76,1),(74,1),(71,1),(69,1)],
 [(71,3),(69,1),(64,3.5),(0,.5)],
 [(62,5,-1),(0,3)],
 [],[],[(0,1),(59,1),(62,1),(64,1),(69,2,-1.5),(64,1),(62,1)],[(62,5),(0,3)]]
for i,key in enumerate(changes):
    bass,low,mid,high,top=harmony[key]
    at=i*3.2
    a=levels[i]
    bow('c',bass,at,.345*a,.085,attack=.84)
    bow('c',low,at,.173*a,.31)
    bow('v',mid+12,at,.104*a,-.37)
    bow('v',high,at,.138*a,-.21,attack=1.33)
    bow('v',top,at,.105*a,.34,attack=1.24)
    if 7<=i<=15 or 18<=i<=26:
        bow('r',mid,at,.207*a,.14,attack=1.19)
        bow('v',high+12,at,.087*a,-.46,attack=1.35)
    t=0
    for note in melody[i]:
        n,d=note[:2]
        if n:
            amount=(.29+.342*a)*(1. if n<72 else .818)*(.912 if d<=1 else 1.)
            xiao(n,at+t*eighth,eighth*d,amount,note[2] if len(note)>2 else 0)
        t+=d
    assert t in (0,8)
    qin(bass+12,at,.196+.095*a,-.11,duration=2.96)
    if i in (0,1,16,17,23,27,28,29,30,31):continue
    arp=[low+12,mid+12,high+12,top+12,high+12,mid+12,top+12,high+12]
    if i%2:arp=[low+12,high,mid+12,high+12,mid+12,top,high+12,mid+12]
    for j,k in enumerate(arp):
        if a<.72 and (j%2==0 or j==7):continue
        qin(k,at+j*eighth,.124*(.62+a)*(.78 if j%2 else 1.),.21+.066*(j%4))
    if i in (9,12,14,19,21,25,26):
        bow('c',mid,at+1.65,.161*a,.26,.44,1.28,.68)
for bar,notes in [
 (0,[(0,74),(1,69),(1.5,66),(2,64),(3,62),(5,69),(6,71),(7,74)]),
 (1,[(0,78),(2.7,76),(3,74),(4,71),(6,59)]),
 (16,[(0,71),(2,69),(3,66),(5,62),(6,59)]),
 (17,[(1,64),(3,69),(4,71),(5,74),(7,76)]),
 (23,[(0,66),(1,69),(3,71),(4,74),(5,76),(6,78),(7,81)]),
 (27,[(1,69),(3,74),(4,78),(5,81),(7,78)]),
 (28,[(0,76),(2,74),(3,71),(5,69),(7,64)]),
 (29,[(0,62),(2,64),(3,69),(4,71),(5,74),(7,69)]),
 (30,[(0,64),(2,69),(4,76)]),(31,[(0,74),(1,69),(3,62)])]:
    for j,(t,n) in enumerate(notes):
        qin(n,bar*3.2+t*eighth,.267 if j==0 else .217,.24,2 if j==1 and bar in (1,16,28) else 0)
for i in (4,8,12,14,20,25,27):
    for j,k in enumerate((50,54,57,59,62,64,66,69,71,74,76,78,81)):
        qin(k,i*3.2-.966+j*.079,.069+.005*j,-.48+j*.073,duration=1.94)
print('parts',rms(orchestra),rms(zither),rms(reed))
# Stereo hall with early reflections, cyclic convolution and a filtered tail.
def space(source):
    room=np.zeros_like(source)
    t=np.arange(round(S*5.8))/S
    for channel in range(2):
        ir=filt(rng.normal(size=len(t)),(190,6150),order=1)
        ir*=ease((t-.044)/.142)*np.exp(-t*1.25)
        ir/=np.linalg.norm(ir)
        for delay,gain in ((.059,.155),(.125,.16),(.273,.097),(.508,.116)):
            ir[round((delay+channel*.035)*S)]+=gain
        wet=sig.oaconvolve(.83*source[:,channel]+.17*source[:,1-channel],ir)
        room[:,channel]=wet[:length]
        room[:len(wet)-length,channel]+=wet[length:]
    return filt(np.concatenate((room[-S:],room)),(132,5230))[S:]
orchestra*=.725
dry=orchestra+zither+reed
wet=space(orchestra*.68+zither*1.05+reed*1.09)
echo=np.roll(reed[:,::-1],round(S*.593),axis=0)
summed=dry+.57*wet+.127*echo
mix=filt(np.concatenate((summed[-S:],summed)),(36,13400))[S:]
mix=.949*np.tanh(.113*mix/rms(mix))
print('peak',np.max(abs(mix)),'rms',rms(mix),'seconds',len(mix)/S)
print('levels by bar',np.round([rms(frame) for frame in np.split(mix,32)],3))
Path('work').mkdir(exist_ok=True)
Path('assets').mkdir(exist_ok=True)
sf.write('work/flight.wav',mix,S,subtype='PCM_24')
subprocess.run([args.ffmpeg,'-v','error','-y','-i','work/flight.wav','-codec:a','libmp3lame','-b:a','128k','-metadata','title=凌风引','assets/flight.mp3'],check=True)
