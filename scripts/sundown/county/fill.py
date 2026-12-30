# 临街补楼：路边 4–22 米内影像像屋顶、但匹配滤波没放下的地方，沿街排一排底商楼
import numpy as np,math,pickle
from scipy import ndimage as nd
from PIL import Image
from shapely.geometry import Point,Polygon
from shapely.strtree import STRtree
S0=3330;HALF=3250
def rect(x,z,a,w,h):
    c,s=math.cos(a),math.sin(a);return Polygon([(x+u*w/2*c-v*h/2*s,z+u*w/2*s+v*h/2*c) for u,v in((-1,-1),(1,-1),(1,1),(-1,1))])
def fill(st,B,ban,rng):
    sat=np.asarray(Image.open('sat.jpg').convert('RGB')).astype(np.float32);r,g,b=sat[...,0],sat[...,1],sat[...,2];sm=nd.gaussian_filter(sat.mean(-1),.7)
    green=np.clip((g-r-1)/10,0,1)*(b<g-7);R=nd.uniform_filter(np.clip((sm-50)/34,0,1)*(1-green)*(1-.8*np.clip((r-b-42)/20,0,1)*((r-g)<32)),5);cls=st['cls'];NC=cls.shape[0]
    red=nd.uniform_filter(((r-g>25)&(r>95)).astype(np.float32),5)
    P=[rect(q[0],q[1],math.radians(q[2]),q[3],q[4]) for q in B];T=STRtree(P+ban);new=[];newP=[]
    hard=[L.buffer(q['w']/2+{'city4':5.2,'town':3.9,'lane2':4.6,'lane':1.2,'county':2.5,'g105':5}[q['kind']]) for L,q in zip(st['G'],st['roads'])];TH=STRtree(hard);wat=st['river'].buffer(12)
    for L,q in sorted(zip(st['G'],st['roads']),key=lambda t:-t[1]['w']):
        if q['kind'] not in('city4','town','lane'):continue
        for sd in(1,-1):
            s=8.
            while s<L.length-8:
                w=float(rng.choice([11,14.5,18,22,25,29]) if q['kind']!='lane' else rng.choice([10,11,13]));d=12. if q['kind']!='lane' else 10.
                p0=L.interpolate(s);p1=L.interpolate(min(L.length,s+w));a=math.atan2(p1.y-p0.y,p1.x-p0.x);m=L.interpolate(s+w/2);ok=False
                for gap in((6.2,9,13) if q['kind']=='city4' else (4.4,7) if q['kind']=='town' else (1.8,4)):
                    o=(q['w']/2+gap+d/2)*sd;x,z=m.x-math.sin(a)*o,m.y+math.cos(a)*o
                    if max(abs(x),abs(z))>HALF-30 or cls[int((z+HALF)/20),int((x+HALF)/20)] in(5,7):continue
                    X,Y=int((x+S0)/2),int((z+S0)/2);v=[R[int((z+(u*w*math.sin(a)+t*d*math.cos(a))+S0)/2),int((x+(u*w*math.cos(a)-t*d*math.sin(a))+S0)/2)] for u in(-.33,0,.33) for t in(-.25,.25)]
                    if np.mean(v)<.47 or min(v)<.12:continue
                    pl=rect(x,z,a,w+.3,d+1.5);
                    if any((P+ban)[k].intersects(pl) for k in T.query(pl)) or any(e.intersects(pl) for e in newP[-60:]) or any(hard[k].intersects(pl) for k in TH.query(pl)) or wat.intersects(pl):continue
                    if any(e.intersects(pl) for e in newP):continue
                    new.append([x,z,math.degrees(a)%180,w,d,float(rng.integers(7,14)),float(red[Y,X]),0,3,130+rng.random()*40,130,120,.7]);newP.append(pl);ok=True;break
                s+=w+(.4 if ok else 0) if ok else 6
    print('临街补',len(new));return np.concatenate([B,np.array(new)]) if new else B
