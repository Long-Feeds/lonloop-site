import json,math,sys,base64
import numpy as np
from scipy import ndimage as nd
from shapely.geometry import LineString,Point,Polygon,box,MultiPolygon
from shapely.ops import unary_union,linemerge
from shapely.strtree import STRtree
from shapely import affinity
from PIL import Image,ImageDraw
from roads import osm,xz,HALF,LIM
import warnings;warnings.filterwarnings('ignore')
rng=np.random.default_rng(7);S0=3330
R=json.load(open('roads.json'))
LS=lambda s:LineString(s['p'])
# ---------- 路网修整 ----------
def take(i):return R[i]['p']
def join(*L):
    out=[]
    for q in L:out+=list(map(tuple,q))
    r=[out[0]]
    for p in out[1:]:
        if math.dist(p,r[-1])>3:r.append(p)
    return r
def join_old(*L):
    out=list(map(tuple,L[0]))
    for q in L[1:]:
        q=list(map(tuple,q))
        best=min([(math.dist(out[-1],q[0]),0),(math.dist(out[-1],q[-1]),1),(math.dist(out[0],q[0]),2),(math.dist(out[0],q[-1]),3)])
        if best[1]==1 or best[1]==2:q=q[::-1]
        if best[1]>1:out=q+out if best[1]==3 else q+out
        else:out+=q
    r=[out[0]]
    for p in out[1:]:
        if math.dist(p,r[-1])>3:r.append(p)
    return r
P=lambda x,y:(x/1900*2*S0-S0,y/1900*2*S0-S0) # 影像缩略图像素 → 米
a=[p for p in take(1)[::-1] if math.dist(p,take(2)[0])>70 and p[1]<take(2)[0][1]]
g319=join(a,take(2),take(4)[::-1],take(3))
def snap(i,e,j):
    L=LS(R[j]);p=Point(R[i]['p'][e]);q=L.interpolate(L.project(p));R[i]['p']=[(q.x,q.y)]+list(R[i]['p']) if e==0 else list(R[i]['p'])+[(q.x,q.y)]
snap(21,-1,11);snap(31,-1,17);R[48]['p']=join(R[44]['p'],R[48]['p'])
# 双向分幅被接成一圈来回的：对折取中线
def fold(i):
    P0=np.array(R[i]['p'],float);L=LineString(P0);f=max(np.linspace(0,1,400),key=lambda t:Point(P0[0]).distance(L.interpolate(t,normalized=True)));A=[L.interpolate(t,normalized=True) for t in np.linspace(0,f,160)];B=LineString([L.interpolate(t,normalized=True) for t in np.linspace(1,f,300)])
    M=[];D=[]
    for p in A:
        q=B.interpolate(B.project(p));M.append(((p.x+q.x)/2,(p.y+q.y)/2));D.append(p.distance(q))
    md=float(np.median(D));print('对折',i,R[i]['name'],'间距',round(md,1),round(max(D),1),'长',round(LineString(M).length));R[i]['p']=M;R[i]['w']=min(18,max(14,md+8))
for i,s in enumerate(R):
    L=LS(s);hf=L.length/2
    if math.dist(s['p'][0],s['p'][-1])<14 and L.length>600:
        far=max(Point(s['p'][0]).distance(Point(p)) for p in s['p'])
        if far>hf*.8:fold(i)
        else:print('真环',i,s['name'],round(far),round(hf))
roads=[]
def add(name,kind,w,p,**k):roads.append(dict(name=name,kind=kind,w=w,p=p,**k))
named={10:'滨江大道',48:'胜利北路',11:'白凤大道',7:'澄江大道',9:'泰和大道',8:'工农兵大道',13:'钦顺路',14:'龙潭大道',15:'嘉禾大道',16:'官溪路',17:'白口城路',18:'中山路',19:'澄江广场东路',20:'胜利路',12:'晓渡路',21:'X806 县道',24:'月池路',25:'泰鑫路',26:'士奇路',27:'盟欧路',28:'龙洲路',29:'子章路',30:'康复路',22:'上田路',42:'工业大道',47:'永泰路',62:'永泰西路',35:'解放路',38:'晓渡南路',41:'澄心路',34:'杏岭路',36:'官溪北路',40:'桔园路',37:'江南东路',39:'塘洲路',43:'塘洲东路',45:'塘洲西路',49:'官溪村路',55:'永昌路',51:'永昌西街'}
# 岛上旧任务按编号取路：0 长直道 1 环道 4 山路 5 出生点 6 越野旁 7 北路
order=[10,8,7,9,34,11,6,14,13,5]
done=set([44,1,2,3,4,23,31,32,33,0]+list(range(107,112))+[106,112,96,97,98,65,71,93,95,90])
for i in order:
    s=R[i];k={'oneway':1} if i in(5,6) else {}
    add({6:"祥和大道南侧",5:"祥和大道北侧"}.get(i,named.get(i)),'lane2' if i in(5,6) else 'county' if i==34 else 'city4',11 if i in(5,6) else s['w'] if i!=34 else 9,s['p'],**k);done.add(i)
add('319 国道 · 泰和大桥','city4',18,g319,bridge=1)
add('105 国道','g105',15,R[0]['p'])
add('国道连接线','g105',13,[P(34,621),P(26,700),P(33,806)])
for i,s in enumerate(R):
    if i in done or (s['k']>=4 and LS(s).length<170):continue
    w=s['w'];kind='city4' if w>=13.5 else 'town' if s['k']<=3 else 'lane'
    if i in(34,36,40,37,39,43,45,72,73):kind='county';w=min(w,8.5) if i<72 else 6.5
    if kind=='city4':w=max(14,w)
    add(named.get(i),kind,w,s['p'])
places=[(e['tags']['name'],xz(e)) for e in osm if e['type']=='node' and e['tags'].get('place') in('village','quarter','suburb','hamlet')]
cnt={}
for r in roads:
    if r['name'] is None:
        L=LineString(r['p']);m=L.interpolate(L.length/2);n=min(places,key=lambda q:math.dist(q[1],(m.x,m.y)))[0].replace('社区','').replace('村','');cnt[n]=cnt.get(n,0)+1;r['name']=n+'巷' if r['kind']=='lane' else n+'街';c=cnt[n]
        r['gen']=1
        if c>1:r['name']+=['','','二','三','四','五','六','七','八','九','十','十一','十二','十三','十四','十五','十六','十七','十八','十九','二十'][c] if c<21 else str(c)
for r in roads:r['p']=[(round(x,1),round(z,1)) for x,z in LineString(r['p']).simplify(.8).coords]
G=[LineString(r['p']) for r in roads]
# ---------- 路口 ----------
pts=[]
for i in range(len(G)):
    for j in range(i):
        if not G[i].intersects(G[j].buffer(1.5)):continue
        q=G[i].intersection(G[j]);qs=[]
        if q.is_empty:
            for e in(0,-1):
                for a,b in((i,j),(j,i)):
                    p=Point(G[a].coords[e])
                    if G[b].distance(p)<2:qs.append(p)
        else:qs=[g.centroid for g in(q.geoms if hasattr(q,'geoms') else [q])]
        for p in qs:pts.append((p.x,p.y,i,j))
cl=[]
for x,z,i,j in pts:
    if roads[i].get('bridge') and j==0 or roads[j].get('bridge') and i==0:continue # 滨江大道从泰和大桥下面过
    for c in cl:
        if math.dist((x,z),(c[0]/c[2],c[1]/c[2]))<24:c[0]+=x;c[1]+=z;c[2]+=1;c[3]|={i,j};break
    else:cl.append([x,z,1,{i,j}])
junc=[[round(c[0]/c[2]),round(c[1]/c[2]),sorted(c[3])] for c in cl]
print('路',len(roads),'公里',round(sum(g.length for g in G)/1000,1),'路口',len(junc))
# ---------- 水 ----------
wat=[e for e in osm if e.get('tags',{}).get('natural')=='water']
rel=next(e for e in wat if e['type']=='relation');lines=[LineString([xz(p) for p in m['geometry']]) for m in rel['members'] if m['role']=='outer' and len(m.get('geometry',[]))>1]
from shapely.ops import polygonize
sat=np.asarray(Image.open('sat.jpg').convert('RGB')).astype(np.float32);r,g,b=sat[...,0],sat[...,1],sat[...,2];lum=sat.mean(-1)
# 江面用影像里的江水颜色连通域兜底（OSM 外环在范围外才闭合）
merged=unary_union([linemerge(lines)]+[box(-9000,-9000,9000,9000).boundary]);polys=list(polygonize(merged))
seed=Point(*P(1000,1560));river=[p for p in polys if p.contains(seed)]
print('江面多边形',len(polys),[round(p.area/1e6,2) for p in river]);river=river[0]
inner=[Polygon([xz(p) for p in m['geometry']]) for m in rel['members'] if m['role']=='inner' and len(m.get('geometry',[]))>3]
river=river.intersection(box(-3600,-3600,3600,3600))
for q in inner:river=river.difference(q.buffer(0))
river=river.difference(unary_union([G[k].buffer(roads[k]['w']/2+7) for k in range(len(G)) if not roads[k].get('bridge')]))
for t,wd in(([(1490,1470),(1535,1520),(1576,1560),(1590,1640),(1598,1720),(1572,1770),(1545,1830),(1540,1890),(1535,1960)],34),([(1545,1835),(1600,1850)],20),([(1850,1330),(1930,1420),(1960,1590),(1890,1640),(1790,1665),(1740,1700),(1725,1760),(1760,1840),(1800,1880),(1830,1960)],52)):river=river.union(LineString([P(*p) for p in t]).buffer(wd))
river=river.intersection(box(-3600,-3600,3600,3600))
river=river.buffer(-3).buffer(3)
if hasattr(river,'geoms'):river=max(river.geoms,key=lambda q:q.area)
ponds=[]
for e in wat:
    if e['type']=='way':
        q=Polygon([xz(p) for p in e['geometry']]).buffer(0).intersection(box(-LIM,-LIM,LIM,LIM)).difference(unary_union([x.buffer(12) for x in G])).simplify(3)
        for h in(q.geoms if hasattr(q,'geoms') else [q]):
            if h.area>500:ponds.append(h)
for poly in [[(-5,410),(60,395),(100,400),(150,495),(120,520),(60,540),(0,530)],[(600,310),(640,305),(652,330),(620,352),(603,335)]]:ponds.append(Polygon([P(*p) for p in poly]).intersection(box(-LIM,-LIM,LIM,LIM)))
def raster(poly,st,n):
    im=Image.new('L',(n,n));d=ImageDraw.Draw(im)
    for q in(poly.geoms if hasattr(poly,'geoms') else [poly]):
        d.polygon([((x+HALF)/st,(z+HALF)/st) for x,z in q.exterior.coords],fill=1)
        for h in q.interiors:d.polygon([((x+HALF)/st,(z+HALF)/st) for x,z in h.coords],fill=0)
    return np.asarray(im)
hi=raster(river,5,1301);sd=(nd.distance_transform_edt(hi)-nd.distance_transform_edt(1-hi))*5
ST=26;NS=251;ii=np.clip(np.round(np.arange(NS)*ST/5).astype(int),0,1300);sdf=np.clip(sd[np.ix_(ii,ii)],-127,127).astype(np.int8)
# ---------- 高程：江面挖掉补平，再抹平 ----------
D=json.load(open('dem.json'));N=D['n'];E=np.array(D['e'],float).reshape(N,N);H=(N-1)*D['st']/2
gx=np.arange(N)*D['st']-H;inr=np.zeros((N,N),bool);rb=river.buffer(60)
for a in range(N):
    for c in range(N):inr[a,c]=rb.contains(Point(gx[c],gx[a]))
E1=nd.median_filter(E,3);w=(~inr).astype(float);num=nd.gaussian_filter(E1*w,1.25);den=nd.gaussian_filter(w,1.25);F=np.where(den>.02,num/np.maximum(den,1e-6),0)
idx=nd.distance_transform_edt(den<=.02,return_distances=False,return_indices=True);F=F[tuple(idx)]
city=nd.gaussian_filter(F,2.2);urban=np.zeros((N,N))
up=Polygon([P(*p) for p in [(30,760),(330,610),(520,590),(1250,690),(1500,600),(1880,870),(1850,970),(1650,1150),(900,1480),(420,1390),(330,1200),(30,1240)]]).buffer(80)
for a in range(N):
    for c in range(N):urban[a,c]=up.contains(Point(gx[c],gx[a]))
urban=nd.gaussian_filter(urban,1.6);F=F*(1-urban)+city*urban
sh=[Point(gx[c],gx[a]).distance(river) for a in range(N) for c in range(N)];sh=np.array(sh).reshape(N,N);bank=F[(sh>60)&(sh<250)];lv=np.percentile(bank,3)-5.2
print('水位',round(lv,1),'岸',np.percentile(bank,[0,3,50,97]).round(1));F=np.maximum(F-lv,4.6)
# ---------- 地类 20 米一格 ----------
def box_(a,k):return nd.uniform_filter(a.astype(np.float32),k)
st=np.sqrt(np.maximum(box_(lum**2,45)-box_(lum,45)**2,0));bg=box_(b-g,45);rb_=box_(r-b,45);lm=box_(lum,45);tex=np.sqrt(np.maximum(box_(lum**2,9)-box_(lum,9)**2,0))
redroof=(r-g>22)&(r>95)&(b>55);blue=(b>r+18)&(b>g+4)&(lum>80);built=((st>35)&(bg>-19.5)).astype(np.float32);shadow=box_(lum<48,31);roof=redroof|blue
pix=lambda x,z:(int(np.clip((z+S0)/2,0,3329)),int(np.clip((x+S0)/2,0,3329)))
NC=325;cls=np.zeros((NC,NC),np.uint8);wm=raster(river.buffer(25),20,NC)
for a in range(NC):
    for c in range(NC):
        y,x=pix(-HALF+(c+.5)*20,-HALF+(a+.5)*20);S=st[y,x]
        cls[a,c]=0 if wm[a,c] else 3 if built[y,x] else 4 if lm[y,x]>108 and rb_[y,x]>38 else 1 if S<33 and lm[y,x]<60 and bg[y,x]>-27 else 2
cls[:]=nd.median_filter(cls,5)
for e in osm: # 公园、学校、球场以 OSM 为准
    t=e.get('tags',{})
    if e['type']=='way' and (t.get('leisure')=='park' or t.get('amenity')=='school') and len(e['geometry'])>3:
        q=raster(Polygon([xz(p) for p in e['geometry']]).buffer(0),20,NC);cls[q>0]=5 if t.get('leisure') else 7
print('地类',np.bincount(cls.ravel()))
json.dump(dict(roads=roads,junc=junc),open('net.json','w'),ensure_ascii=False)
import pickle;pickle.dump(dict(G=G,roads=roads,junc=junc,river=river,ponds=ponds,sdf=sdf,F=F,cls=cls,built=built,shadow=shadow,redroof=box_(redroof,9),blue=box_(blue,15),roofm=box_(roof,7),tex=tex,lum=lum,lv=lv),open('stage.pkl','wb'))
im=Image.new('P',(NC,NC));im.putdata(cls.ravel().tolist());im.putpalette([120,150,80, 40,90,45, 170,170,80, 200,190,180, 210,150,100, 90,200,90, 60,130,150, 250,220,120]+[0]*744)
im=im.convert('RGB').resize((1300,1300),0);d=ImageDraw.Draw(im);Q=lambda p:((p[0]+HALF)/5,(p[1]+HALF)/5)
for q in ponds:d.polygon([Q(p) for p in q.exterior.coords],fill=(60,120,220))
d.polygon([Q(p) for p in river.exterior.coords],fill=(60,120,220))
for k,l in enumerate(G):d.line([Q(p) for p in l.coords],fill=(30,30,30),width=max(1,int(roads[k]['w']/5)))
for x,z,l in junc:d.ellipse([Q((x-9,z-9)),Q((x+9,z+9))],outline=(255,0,0))
im.save('cls.jpg',quality=88)
for i,s in enumerate(roads):print(i,s['name'],s['kind'],round(s['w'],1),round(G[i].length),end=' | ')
