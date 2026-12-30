import pickle,math,json,base64,numpy as np
from shapely.geometry import Point,Polygon,LineString
from shapely.strtree import STRtree
from roads import osm,xz,HALF
st=pickle.load(open('stage.pkl','rb'));B=np.load('bld.npy');G=st['G'];roads=st['roads'];rng=np.random.default_rng(3)
ban=[];ind=[];sch=[]
for e in osm:
    t=e.get('tags',{})
    if e['type']!='way' or len(e.get('geometry',[]))<4:continue
    q=Polygon([xz(p) for p in e['geometry']]).buffer(0)
    if t.get('leisure') in('park','pitch','stadium','track') or t.get('place')=='square':ban.append(q)
    if t.get('landuse')=='industrial':ind.append(q)
    if t.get('amenity')=='school':sch.append(q)
P=lambda x,y:(x/1900*6660-3330,y/1900*6660-3330)
TRACK=[(2753,-619,0,47,90,0),(-1016,-1004,-5,45,86,0),(-1379,-2825,21.5,39,76,0),(1990,-2880,0,42,87,1)] # x z 朝向(度) 半宽 半长：影像上的跑道
for x,z,a,w,h,_ in TRACK:
    from shapely import affinity
    from shapely.geometry import box
    ban.append(affinity.translate(affinity.rotate(box(-w-6,-h-6,w+6,h+6),-a,origin=(0,0)),x,z))
ban.append(Point(1560,2760).buffer(235))
T=STRtree(ban);keep=[]
for i,q in enumerate(B):
    p=Point(q[0],q[1])
    if any(ban[k].contains(p) for k in T.query(p)):continue
    keep.append(i)
B=B[keep];print('剔除公园球场后',len(B))
from fill import fill
B=fill(st,B,ban,rng)
# 老城里判成一大块的其实是连片自建房：拆开
IND=lambda x,z:(x>1950 and z<-1650) or (x<-1500 and z<-1500) or (x<-2650 and z<-100 and z>-450) or any(k.contains(Point(x,z)) for k in ind)
rows=[]
for q in B:
    x,z,a,w,h=q[:5]
    if w>=54 and (h>=28 or w>=90) and q[7]<.25 and not IND(x,z) and q[5]<26:
        nu=max(2,round(w/17));nv=2 if h>=28 else 1;th=math.radians(a)
        for i in range(nu):
            for j in range(nv):
                u=-w/2+w*(i+.5)/nu;v=-h/2+h*(j+.5)/nv;p=q.copy();p[0]=x+u*math.cos(th)-v*math.sin(th);p[1]=z+u*math.sin(th)+v*math.cos(th);p[3]=w/nu-.6;p[4]=min(13,h/nv-1.2);p[5]=7+rng.random()*6;p[6]=q[6]+(rng.random()-.5)*.5
                if rng.random()<.93:rows.append(p)
    elif h>=28 and q[7]<.25 and q[5]>=26:
        nu=max(1,round(w/40));th=math.radians(a)
        for i in range(nu):
            for v in(-h/2+7.5,h/2-7.5):
                u=-w/2+w*(i+.5)/nu;p=q.copy();p[0]=x+u*math.cos(th)-v*math.sin(th);p[1]=z+u*math.sin(th)+v*math.cos(th);p[3]=w/nu-5;p[4]=14;rows.append(p)
    else:rows.append(q)
B=np.array(rows);print('拆分后',len(B));# 县政府：市民公园北面那栋带天井的方楼，四面拼起来
gx,gz,ga=2381,-779,25.;keepg=[q for q in B if math.hypot(q[0]-gx,q[1]-gz)>62 and not(math.hypot(q[0]-2145,q[1]+880)<0)];th=math.radians(ga)
for u,v,w,h,r_ in [(0,-27,68,14,0),(0,27,68,14,0),(-27,0,38,14,90),(27,0,38,14,90)]:keepg.append([gx+u*math.cos(th)-v*math.sin(th),gz+u*math.sin(th)+v*math.cos(th),(ga+r_)%180,w,h,-1,0,0,3,200,200,200,1])
B=np.array(keepg);X=B[:,:2];big=(B[:,4]>=13)&(B[:,3]>=24)
from scipy.spatial import cKDTree
K=cKDTree(X[big]);bs=B[big]
ti=STRtree(ind) if ind else None;ts=STRtree(sch)
main=[i for i,r in enumerate(roads) if r['kind'] in('city4','town','lane2','lane')];tr=STRtree([G[i] for i in main])
# 精确避让：楼脚伸进路面（或主路人行道）的，先往外挪，挪不开就缩小，再不行就去掉
WK={'city4':3.4,'lane2':2.8,'town':2.4};buf=[g.buffer(r['w']/2+WK.get(r['kind'],1.2)) for g,r in zip(G,roads)];bt=STRtree(buf)
def foot(q):
    th=math.radians(q[2]);c,s_=math.cos(th),math.sin(th);return Polygon([(q[0]+u*c-v*s_,q[1]+u*s_+v*c) for u,v in((-q[3]/2,-q[4]/2),(q[3]/2,-q[4]/2),(q[3]/2,q[4]/2),(-q[3]/2,q[4]/2))])
ok=[];mv=cut=gone=0
for q in B:
    q=np.array(q,float).copy();P=foot(q);h=[k for k in bt.query(P) if buf[k].intersection(P).area>.05]
    if not h:ok.append(q);continue
    done=False
    for tr_ in range(14):
        k=max(h,key=lambda k:buf[k].intersection(P).area);p=Point(q[0],q[1]);m=G[k].interpolate(G[k].project(p));d=math.hypot(p.x-m.x,p.y-m.y) or 1;q[0]+=(p.x-m.x)/d*.6;q[1]+=(p.y-m.y)/d*.6
        if tr_>5:q[3]=max(6,q[3]*.93);q[4]=max(6,q[4]*.93)
        P=foot(q);h=[k for k in bt.query(P) if buf[k].intersection(P).area>.05]
        if not h:done=True;break
    if done:ok.append(q);mv+=1
    else:gone+=1
print('避让 挪',mv,'去',gone);B=np.array(ok)
out=bytearray();stat=[]
for q in B:
    x,z,a,w,h,sh,red,bl,c,rr,gg,bb,sc=q;p=Point(x,z)
    inds=ti is not None and any(ind[k].contains(p) for k in ti.query(p));ins=any(sch[k].contains(p) for k in ts.query(p))
    if w>=24 and h>=13:
        n=K.query_ball_point((x,z),75);s=[bs[k][5] for k in n if abs(bs[k][3]*bs[k][4]-w*h)<w*h*.7]
        s=max(sh,np.percentile(s,65)) if s else sh
    else:s=sh
    f=s/2.35
    lum=(rr+gg+bb)/3
    street=q[7]==0 and q[8]==3 and h==12
    if q[5]==-1:fl=7;style=4
    elif street:fl=int(rng.choice([3,4,4,5,5,6]));style=1 if w>17 else 0
    elif w<=20 and h<=13:fl=int(np.clip(round(f*.8+rng.random()*1.4),2,6));style=0
    elif bl>.35 or (IND(x,z) and s<14 and w>=30):fl=2 if w<40 else 3;style=3
    elif ins or c==7:fl=int(np.clip(round(f),3,6));style=5
    elif f>9.5:fl=int(np.clip(round(f*.92),10,24));style=2
    else:fl=int(np.clip(round(f),4,8));style=1
    if style==1 and w>=26 and fl>=5 and rng.random()<.05:style=4
    if w>=54 and h>=28 and style in(1,2) and fl<9:fl=min(fl,5)
    roof=2 if bl>.35 or (style==3 and red<.3 and rng.random()<.45) or (style==3 and bl>.1) else 1 if red>.3 and fl<8 else 0
    # 临街面
    shop=0;side=0;best=None
    for k in tr.query(p.buffer(60)):
        r=roads[main[k]];L=G[main[k]];d=L.distance(p)-r['w']/2
        if best is None or d<best[0]:best=(d,L,r)
    if best:
        d,L,r=best;m=L.interpolate(L.project(p));vx,vz=m.x-x,m.y-z;th=math.radians(a);u=vx*math.cos(th)+vz*math.sin(th);v=-vx*math.sin(th)+vz*math.cos(th)
        side=(0 if v>0 else 1) if abs(v)/h>abs(u)/w*.8 else (2 if u>0 else 3);reach=d-(h/2 if side<2 else w/2)
        shop=int(reach<20 and r['kind'] in('city4','town') and style in(0,1) or (reach<7 and r['kind']=='lane' and style==0 and rng.random()<.35))
        if reach>30:side=0
    tint=int(np.clip((lum-60)/110,0,1)*7)|(int(rng.integers(0,8))<<3)
    out+=np.array([round(x*8),round(z*8)],'<i2').tobytes()+bytes([int((a%180)/2),int(w*2) if w*2<256 else 255,int(h*2),fl,style|roof<<3|side<<5|shop<<7,tint]);stat.append((style,fl,shop,roof))
S=np.array(stat);print('类型',np.bincount(S[:,0]),'层数',np.bincount(S[:,1]),'临街',S[:,2].sum(),'屋顶',np.bincount(S[:,3]))
b64=lambda b:base64.b64encode(bytes(b)).decode()
def rle(a):
    o=bytearray();v=a[0];n=0
    for t in a:
        if t==v and n<32:n+=1
        else:o.append(int(v)<<5|n-1);v=t;n=1
    o.append(int(v)<<5|n-1);return o
F=np.round(st['F']*10).astype('<i2');rv=st['river'].simplify(3)
ring=lambda r:[round(v) for p in list(r.coords)[:-1] for v in p]
names=['泰和县人民政府','泰和市民公园','澄江广场','龙洲园','泰和中学','泰和县体育中心','泰和客运站','泰和县中医院','泰和县妇幼保健院','泰和县第四中学','泰和三中','泰和县实验小学','滨江小学','南方龙江实验学校','泰和县第二实验小学','泰和县第三实验小学','泰和县第四实验小学','澄江镇人民政府','塘洲镇人民政府','国兴家居建材城','国家税务总局泰和县税务局']
poi=[];seen=set()
for e in osm:
    t=e.get('tags',{});n=t.get('name')
    if not n or t.get('highway') or n in seen:continue
    if n in names or t.get('landuse')=='residential':
        if e['type']=='node':p=xz(e)
        elif 'geometry' in e:
            c=Polygon([xz(a) for a in e['geometry']]).centroid if len(e['geometry'])>3 else Point(xz(e['geometry'][0]));p=(c.x,c.y)
        else:continue
        if max(abs(p[0]),abs(p[1]))<HALF-60:seen.add(n);poi.append([n,round(p[0]),round(p[1]),1 if t.get('landuse')=='residential' else 0])
places=[[e['tags']['name'],round(xz(e)[0]),round(xz(e)[1])] for e in osm if e['type']=='node' and e['tags'].get('place') in('village','quarter','suburb','hamlet') and max(map(abs,xz(e)))<HALF-40]
R=[[r['name'],r['kind'],round(r['w'],1),1 if r.get('oneway') else 0,1 if r.get('gen') else 0,[round(v) if r['kind']!='x' else v for p in r['p'] for v in p]] for r in roads]
J=lambda o:json.dumps(o,ensure_ascii=False,separators=(',',':'))
rail=[]
s='// 泰和县城数据（scripts/sundown/county/ 生成，勿手改）：道路、河岸、学校等 © OpenStreetMap contributors (ODbL)；高程 NASA SRTM；楼栋位置按卫星影像判读\n'
s+=f"export const ROADS={J(R)};\nexport const JUNC={J(st['junc'])};\nexport const RIVER={J([ring(rv.exterior)]+[ring(h) for h in rv.interiors])};\nexport const PONDS={J([ring(q.exterior) for q in st['ponds']])};\n"
s+=f"export const TRACK={J(TRACK)};\nexport const POI={J(poi)};\nexport const PLACES={J(places)};\n"
s+=f"export const DEM={{n:{F.shape[0]},st:90,d:'{b64(F.tobytes())}'}};\nexport const CLS={{n:{st['cls'].shape[0]},d:'{b64(rle(st['cls'].ravel()))}'}};\nexport const BLD='{b64(out)}';\n"
import sys;open(sys.argv[1],'w').write(s);print('字节',len(s),'楼',len(B),'poi',len(poi),'河岸点',len(rv.exterior.coords),[len(h.coords) for h in rv.interiors]);print(places);print([p[0] for p in poi])
