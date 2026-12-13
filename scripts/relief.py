from pathlib import Path
import numpy as np
from scipy.ndimage import map_coordinates as mapc,gaussian_filter as blur
from PIL import Image
import zlib,json
N=2304
rg=np.random.default_rng(995)
d=np.arange(N,dtype='f')*4-4608
z,x=np.meshgrid(d,d,indexing='ij')
def noise(n,x=x,z=z,k=1):
    p=rg.standard_normal((int(n*k),n),dtype='f')
    return mapc(p,[z*(int(n*k)/9216),x*(n/9216)],order=3,mode='grid-wrap')
def sat(a):return np.clip(a,0,1)
def smooth(l,r,t):
    t=sat((t-l)/(r-l))
    return t*t*(3-2*t)
def bell(x0,z0,rx,rz):return np.exp(-((x-x0)/rx)**2-((z-z0)/rz)**2)
def quant(a):return np.uint8(sat(a)*255+.5)
def save(t,name,quality=92):
    Image.fromarray(np.dstack([quant(a) for a in t])).save('assets/'+name+'.webp',quality=quality,method=5)
w=np.pi/4608
a=noise(10)
b=noise(17)
u=noise(28)
v=noise(73)
j=noise(143)
g=noise(311)
f=noise(715)
l=noise(1200)
print("fields",flush=True)
warp=x+a*135+u*33+v*10+g*2.0
wz=z+b*80+j*7
# The broad meandering south river flows into the lake and through a narrow ravine.
rx=190*np.sin(4*w*z)+100*np.sin(8*w*z-.5)+60*np.sin(2*w*z+.3)
# Floodplain width and local curvature influence the two banks independently.
# Keep an unbroken navigation channel through the valley. Smaller anabranches
# pinch out into reed beds or wrap around bars in the broad lower reaches.
width=75+26*np.sin(3*w*z+.4)+14*np.sin(11*w*z)+smooth(-800,900,z)*16
border=a*8+u*9+v*5.4+j*2.55+g*1.37+f*.72+l*.26
width+=b*11+9*np.sin(20*w*z+u*.33)
bed=x-rx
river=abs(bed+9*u+6*v)-width+border
arm=rx+560*np.sin(np.pi*sat((z-440)/2160))**2
tributary=abs(x-arm+12*v+9*a)-26+border*.71+10*np.sin(z*.021)
river=np.minimum(river,tributary)
edge=(v*6.4+j*3.+g*2+f*.74+l*.3)
lake=(np.hypot(x-40,(z-235)*1.23)-597)+border*2.34+51*u+14*v
lake2=np.hypot((x+2100)*.85,(z+1570)*1.16)-430+border*3.4+u*36
lake3=np.hypot((x-2320)*1.23,(z-1850)*.8)-590+border*3.4+u*40
shore=np.minimum.reduce([river,lake,lake2,lake3])
arcs=[
  (rx,2320,775,-176,16,.5),(rx,1680,565,155,15,.2),
  (rx,2830,382,169,17,1.3),(rx,3100,518,-203,18,.3),
  (rx,940,532,153,11,2.7),(rx,1350,480,-131,10,2.7),
  (arm,1510,713,98,12,.73),(arm,1040,502,-102,10,.46),
  (rx,-873,606,113,11,1.54),(rx,-1630,461,-96,9,1.42)]
for channel,at,length,reach,radius,phase in arcs:
    t=sat((z-at)/length+.5)
    lobes=sat(np.sin(np.pi*t))**1.4
    branch=channel+lobes*(reach+22*np.sin(4*np.pi*t+phase)+13*u+8*v)
    cut=abs(x-branch)+edge*.68-radius*(1+.31*np.sin(17*t+phase))
    shore=np.minimum(shore,cut+np.maximum(0,abs(z-at)-length*.5))
# Short lateral streams crossing the river terraces.
for xx,zz,dx,dz,rad in [(-151,1830,-660,365,16),(478,1395,535,356,12),
                        (-352,421,-611,312,17),(586,383,642,238,19),
                        (-235,45,-935,-402,17),(362,2648,726,532,12)]:
    t=sat((x-xx)/dx)
    line=zz+t*dz+82*np.sin(t*6.28)+26*np.sin(14.7*t+1)+11*u+9*v
    cut=abs(z-line)+edge*.79-rad*(1.21-t**1.46)
    shore=np.minimum(shore,cut+np.maximum(0,abs(x-xx-dx*.5)-abs(dx*.5)))
# Uneven crescent bars breaking up the large uninterrupted water surfaces.
for ix,iz,rx0,rz0,lean in [(-338,347,48,135,.12),(374,453,83,49,-.63),
                           (-446,127,59,38,.3),(268,79,39,30,-.2),
                           (124,641,93,27,-.42),(-182,478,40,17,.5),
                           (2312,1934,101,94,.56),(2072,2059,58,83,-.7),(-2060,-1390,74,64,.3)]:
    bar=1-np.hypot((x-ix+lean*(z-iz))/rx0,(z-iz)/rz0)
    shore=np.maximum(shore,bar*min(rx0,rz0)+edge*1.16+u*6)
# Side-cutting eddies and asymmetrical point bars. Cross-stream variation
# changes the apparent depth gradient without closing the main channel.
flowEast=sat(.5+.28*np.sin(z*.009+a)+.22*b+.23*(bed/116))
shoal=sat(.44+.28*v+.19*j+.1*g+.12*u+.09*b)
shore+=(1.25*g+.82*f+.36*l+3.7*j)*(.31+shoal*1.66)
shore=np.minimum(shore,abs(bed)-24)
assert np.isfinite(shore).all()
dist=np.maximum(shore,0)
plains=sat(.48+.245*a+.109*b+.115*u)
# Barbels of fine silt on inner bends, exposed terraces on the opposite side.
shelf=sat(.31+.17*u+.09*b+.16*v+.122*j+.24*flowEast)
feature=v*.56+j*.29+g*.19+f*.09+l*.038
h=(4.7+5*plains+.82*abs(u)+feature)*smooth(-4,41+19*shelf,shore)
h+=sat(shore/31)*(1.7+.7*a)-.39-.68*shelf
h+=np.minimum(shore*(.72-.58*shelf),0).clip(-59,0)
h+=smooth(-1,350,dist)*(plains**1.7*98+6*b+3.6*u+.97*v+.51*j+.27*g+.11*f+.045*l+8)
# Submerged undulations and emergent alluvial tongues.
h+=smooth(1,-9,h)*(2.64*v+1.48*j+.46*g+.11*f)*(.6+.4*shelf)
h+=smooth(-70,-23,shore)*(1-smooth(9,38,shore))*(shelf-.41)*3.76
h+=smooth(-33,-3,shore)*(1-smooth(2,36,shore))*(.52*j+.376*g+.19*f+.088*l)
h+=smooth(-53,-16,shore)*smooth(19,5,shore)*((.5-shelf)*.9+np.cos(shore*.28+.6*v)*.311)
h+=1.43*(np.exp(-((shore-26-14*shelf)/10)**2)+.46*np.exp(-((shore-61)/12)**2))*shelf
# Weathered, folded rock ridges over large-scale uplift.
rim=smooth(1830,4070,np.maximum(abs(x),abs(z))+a*210)
forest=smooth(-210,-1250,z+b*125)*(1-smooth(-2750,-3500,z))
spine=smooth(700,2500,abs(x)+a*240+u*65)
rises=forest*.74+spine*.72+rim*1.8
rises+=bell(-1190,1450,410,640)*.69+bell(1460,1090,480,720)*.85+bell(1140,-2210,520,600)*1.19+bell(-990,-2100,410,740)*.88
mass=sat(.44+.206*noise(9,warp,wz)+.145*noise(16,warp,wz))
ridge=np.zeros_like(x)
pp=1
for n,amp in [(17,1),(35,.5),(72,.25),(145,.145),(288,.072),(604,.032),(1300,.016)]:
    val=noise(n,warp,wz,.76)
    shape=1-sat(abs(val)*.52)
    ridge+=amp*(shape**2-.34)*pp
    pp=.4+.6*shape
uplift=(mass*.67+ridge*.34+.24)
mount=(rises**1.34*433)*np.maximum(.125,uplift)
mount=mount*(1-.135*smooth(1120,2470,mount))
wall=smooth(-9,680-forest*346,dist)**(1-.423*forest)
h+=mount*wall*smooth(0,34,dist)
h+=np.minimum(mount*.08,14)*(j*.36+g*.25+f*.14+l*.08)*wall
# Folded, dipping joints in exposed granite. Preserve the low fields.
upland=smooth(74,340,h)
foliation=.11*x+.038*z+v*2.14+j*.82+g*.53
h+=upland*(np.sin(foliation)*2.27+np.sin(foliation*1.89)*.83)*(1.+.23*g)
h=blur(h,.48,mode='wrap')
# Subdue talus spikes on very high ridges, conserving the large-scale drainage.
large=blur(h,11,mode='reflect')
k=smooth(395,1190,large)
h=h*(1-k)+k*(blur(h,2.2,mode='reflect')*.18+blur(h,5,mode='reflect')*.37+large*.45+v*6+j*3+g*1.2+f*.42)

# D8 flow accumulation by pointer doubling. A sink drains to a sentinel,
# so a converging valley collects each upstream cell exactly once.
def flow(height):
    idx=np.arange(height.size,dtype=np.int32).reshape(height.shape)
    down=np.full(idx.shape,height.size,dtype=np.int32)
    grade=np.zeros_like(height)
    for dx,dz in [(0,1),(0,-1),(1,0),(-1,0),(1,1),(1,-1),(-1,1),(-1,-1)]:
        drop=(height-np.roll(height,(dz,dx),axis=(0,1)))/np.sqrt(np.float32(dx*dx+dz*dz))
        take=drop>grade
        down[take]=np.roll(idx,(dz,dx),axis=(0,1))[take]
        np.maximum(grade,drop,out=grade)
    down[height<.1]=height.size
    nxt=np.append(down,np.int32(height.size))
    count=np.ones(height.size+1,dtype=np.float32)
    count[-1]=0
    for k in range(13):
        count+=np.bincount(nxt,weights=count,minlength=count.size)
        count[-1]=0
        nxt=nxt[nxt]
        if nxt.min()==height.size:break
    return np.log1p(count[:-1].reshape(height.shape)),grade*.25

def smear(field,k):
    return blur(field,k,mode='reflect')

for phase in [1.,.51]:
    flowmap,steep=flow(smear(h,1.16))
    run=smooth(1.8,7.4,flowmap)
    creek=smear(run,1.03)*1.78+smear(run,3.8)*4.6+smear(run,7.6)*5.24
    heightmask=smooth(2.4,20,h)*(1-.43*smooth(611,1390,h))
    h-=phase*heightmask*(.61+upland*3.8)*(creek-.46)
    h=smear(h,.391)
    print('carving tributaries',phase,flush=True)
# Round only the tallest needles. Preserve gullies, weathered spurs and
# exposed rock ribs at human scale rather than a uniform Gaussian polish.
smoothed=smear(h,7.)
peaks=smooth(680,1760,h)*smooth(6,110,h-smoothed)
h-=peaks*(h-smoothed)*.68
massif=smooth(550,1330,h)
h+=(j*9.4+g*4.1+f*1.68+l*.74)*massif
slopeMask=smooth(.47,1.24,steep)
scarps=slopeMask*smooth(21,253,h)*(1-.6*massif)
strata=.092*h+.036*x-.027*z+.52*v+.45*j
h+=scarps*(np.sin(strata)*4.36+np.sin(strata*2.887)*1.97+g*3.57+f*2.44+l*1.06)
# Incise joints and intermittent ledges where the gorge cuts through the
# bedding. Broad shelves carry soil and scattered pines. The vertical bands
# are irregular split lines continued across several adjacent strata.
def ledges(h, az, period, phase):
    layer=(h+az)/period+phase
    f=layer-np.floor(layer)
    return (smooth(.16,.79,f)-f)*period

shelves=smooth(.34,1.15,steep)*(1-smooth(640,1390,h))*smooth(.4,21,h)
edgeMask=sat(.854+.39*u+.31*v+.13*j+.086*f)
cut=ledges(h,.054*x-.042*z+v*6+j*2.74+g*1.95,36,.28)
cut+=.47*ledges(h,-.034*x+.077*z-u*8+v*5.2+g*1.41,23,.78)
seam=np.sin(.071*z+.042*x+v*1.25+g*.61+j*.38)+.296*f+.11*l
scar=sat(1-abs(seam)*2.86)**1.23
shelfchange=shelves*edgeMask*(cut*1.12-7.32*scar+g*1.77+f*.99+l*.49)
h+=shelfchange
# Exposed shelves at the foot of the cliff receive fallen stone and soil.
siltBench=smooth(.53,1.114,steep)*(1-smooth(24.,141.,h))*smooth(.5,12,h)*sat(.4+.56*v+.13*u)
h+=siltBench*(5.2*j+2*g+1.33*f-3)
h=smear(h,.341)
flowmap,steep=flow(smear(h,.89))
# Local spillways. Each lip has a recessed rock face and a shallow pool
# before the next drop. The renderer uses the same height and width profile.
fallStream=np.zeros_like(h)
for loc in json.loads(Path('src/cascades.json').read_text('utf-8-sig')):
    px,pz,w0,offset=loc['x'],loc['z'],loc['width'],loc['origin']
    levels=loc['steps']
    top=levels[-1][1]
    side=loc['inward']
    crop=(abs(z-pz)<w0*5+12)&(abs(x-px)<top+91)
    S=(x[crop]-px)*side
    line=pz+w0*(.27*np.sin(S*.088+offset)+.14*np.sin(S*.168+offset))
    off=abs(z[crop]-line)
    width=w0*(.902+.119*np.cos(S*.203-offset)+.077*np.sin(S*.42))
    old=h[crop]
    normalized=off/width
    lip=np.zeros_like(S)-3.8
    y=0
    for i,(foot,edge,height) in enumerate(levels):
        progress=sat((S-foot)/(edge-foot))
        final=height-2.13
        lip=np.where(S>=foot,(lip if i==0 else y-2.12)+(final-(lip if i==0 else y-2.12))*progress**1.22,lip)
        if i+1<len(levels):
            section=sat((S-edge)/(levels[i+1][0]-edge))
            lip+=section*.94
        y=height
    lip+=loc['rise']*sat((S-top)/32)
    bank=smooth(.46,1.38,normalized)
    basin=lip+bank*(6.5+2.81*j[crop]+1.8*f[crop])+.27*g[crop]+.38*l[crop]
    throat=(1-smooth(.92,2.48+.28*v[crop],normalized))*smooth(-13,-3,S)*(1-smooth(top+34,top+65,S))
    floor=np.maximum(old,basin+8.1*f[crop]+18.7+11*j[crop])
    edge=smooth(.77,1.91,normalized)*(1-smooth(1.91,3.29,normalized))*smooth(2,17,S)*(1-smooth(top+23,top+61,S))
    old+=edge*.82*(floor-old)
    h[crop]=old+throat*(basin-old)
    fallStream[crop]=np.maximum(fallStream[crop],(1-smooth(.83,1.5,normalized))*smooth(-7,3,S)*(1-smooth(top+28,top+48,S)))
# Watercourse safety applies only to the centreline.
h=np.where(abs(bed)<18,np.minimum(h,-1.8),h)
scree=sat(.49+(smear(h,2.1)-smear(h,6.31))/(1+steep*12))
channels=sat((.61*smear(run,.71)+.44*smear(run,2.4)+.54*smear(run,5.6)))
wet=sat(channels*1.31+.31*shelf+.19*(1-scree)+.05*g)
bands=.5+.26*np.sin(shore*.183+j*.9)+.17*np.sin(shore*.055+v*1.6)+.1*g
deposits=sat(.32*wet+.4*shelf+.28*bands+.084*j+.049*f)
save([wet,scree,deposits],'basin',92)

assert np.isfinite(h).all() and h.min()>-80 and h.max()<3196
print('relief',h.min(),h.max(),flush=True)
# Soft valley occlusion and sun visibility from the northwest
dim=np.zeros_like(h)
oc=np.zeros_like(h)
for i in [1,2,4,8,16,32,64,125,225,320]:
    dd=np.roll(h,(i,i),axis=(0,1))-h
    dim=np.maximum(dim,smooth(.875,1.35,dd/(4*i)))
    if i<65:oc+=np.maximum(0,(blur(h,i,mode='wrap')-h)/(4*i))
light=1-sat(dim*.62+oc*.25)
trees=smooth(-480,-890,z+u*113)*(1-smooth(-2650,-3200,z))
isles=smooth(.06,1.39,(u*.56+b*.36+a*.42+j*.081+v*.26+wet*.25))
bankgrove=smooth(.07,.83,.53+.32*u+.24*j+.34*v)*smooth(1,9,h)*(1-smooth(16,49,h))
isles=np.maximum(isles,bankgrove*(.6+.61*wet))
flowers=sat(1.45*bell(-510,1110,492,330)+1.31*bell(756,1950,530,480)+1.85*bell(-2040,-815,550,279)+1.5*bell(1880,-1500,450,360)+1.5*bell(-1280,2760,450,328))
flora=sat((flowers*1.53-.42+v*.093+j*.125+g*.076+u*.185))*smooth(2,7,h)*smooth(240,125,h)
flora*=1-.71*smooth(.61,.93,wet)
ff=sat((trees*.82+isles*.91+v*.082+smooth(90,310,h)*.37+wet*.15-.26)*1.61)
bench=.46*shelves*(1-smooth(.45,.96,steep))*sat(.59+.4*j+.36*g)
ff=sat(ff+bench)*(1-fallStream)
ff*=smooth(.48,5.5,h)*smooth(924,546,h)*(1-flora)*(1-.9*smooth(.84,1.61,steep))
tone=sat(.52+noise(120)*.21+noise(44)*.15+noise(320)*.086+noise(717)*.046)
shade=1-smooth(-.55,1.22,noise(14)*.9+noise(25)*.39+u*.11+v*.07+j*.026)*.46
save([ff,flora,tone],'biomes',96)
save([shade,light,sat(.50+v*.073+b*.069+a*.089+j*.057+g*.036+f*.029+l*.021-.32*channels)],'sun',95)
H=np.uint16(np.clip((h+80)*20+.5,0,65535))
p=np.diff(H,axis=1,prepend=np.zeros((N,1),dtype=np.uint16))
p=np.uint16((p<<1)^(p.view('int16')>>15))
Path('assets/relief.bin').write_bytes(zlib.compress(p.view('uint8').reshape(N,N,2).transpose(2,0,1).tobytes(),8))
dy,dx=np.gradient(h,4)
c=sat((.65+.53*(dx+dy))/np.sqrt(1+dx*dx+dy*dy))*.84+.34
col=np.where(h[:,:,None]<=0,np.array([.04,.34,.56]),np.array([.45,.65,.20])*c[:,:,None]*light[:,:,None]**.51*(1-ff[:,:,None]*.52)+np.maximum(h[:,:,None]-760,0)*.001)
col+=np.array([.61,-.28,.51])*flora[:,:,None]
Image.fromarray(quant(col)).resize((1050,1050)).save('work/top.jpg',quality=94)
