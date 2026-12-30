import pickle,math,json,numpy as np
from scipy import ndimage as nd
from PIL import Image,ImageDraw
from shapely.geometry import Point
from concurrent.futures import ProcessPoolExecutor
st=pickle.load(open('stage.pkl','rb'));S0=3330;HALF=3250
sat=np.asarray(Image.open('sat.jpg').convert('RGB')).astype(np.float32);r,g,b=sat[...,0],sat[...,1],sat[...,2];lum=sat.mean(-1)
n=lum.shape[0]
sm=nd.gaussian_filter(lum,.7);green=np.clip((g-r-1)/10,0,1)*(b<g-7)
soil=np.clip((r-b-42)/20,0,1)*((r-g)<32)
R=np.clip((sm-50)/34,0,1)*(1-green)*(1-.8*soil)   # 像屋顶
K=np.clip((56-sm)/20,0,1)                           # 像影子
# 不许占的地方：路、水、公园、球场
im=Image.new('L',(n,n));d=ImageDraw.Draw(im);X=lambda p:((p[0]+S0)/2,(p[1]+S0)/2)
def thick(L,w):
    B=L.buffer(w)
    for q in(B.geoms if hasattr(B,'geoms') else [B]):
        d.polygon([X(p) for p in q.exterior.coords],fill=1)
        for h in q.interiors:d.polygon([X(p) for p in h.coords],fill=0)
im2=np.zeros((n,n),bool)
SIDE={'city4':5.5,'town':4,'lane2':5,'lane':1.6,'county':3,'g105':6}
for L,q in zip(st['G'],st['roads']):
    im=Image.new('L',(n,n));d=ImageDraw.Draw(im);thick(L,q['w']/2+SIDE[q['kind']]);im2|=np.asarray(im)>0
im=Image.new('L',(n,n));d=ImageDraw.Draw(im)
for q in [st['river'].buffer(16)]+[p.buffer(4) for p in st['ponds']]:
    for q in(q.geoms if hasattr(q,'geoms') else [q]):d.polygon([X(p) for p in q.exterior.coords],fill=1)
im2|=np.asarray(im)>0
# 祥和大道中间的水渠、铁路
canal=np.zeros((n,n),bool)
from shapely.geometry import LineString
from roads import osm,xz
im=Image.new('L',(n,n));d=ImageDraw.Draw(im);A,B=st['G'][6],st['G'][9]
for t in np.linspace(0,1,700):
    p=A.interpolate(t,True);q=B.interpolate(B.project(p));d.line([X((p.x,p.y)),X((q.x,q.y))],fill=1,width=6)
for e in osm:
    if e['type']=='way' and e.get('tags',{}).get('railway')=='rail':d.line([X(xz(p)) for p in e['geometry']],fill=1,width=11)
im2|=np.asarray(im)>0
np.save('forbid.npy',im2);
F=im2.astype(np.float32)
SZ=[(44,15),(60,14),(28,14),(13,11),(20,11),(54,28),(24,20),(92,14),(70,40),(34,24)]
def run(a):
    rot=lambda q,o=1:nd.rotate(q,-a,reshape=True,order=o,mode='constant',cval=0)
    # 图像坐标 y 向下；rotate(-a) 后屋长边与 x 轴平行
    Rr,Kr,Fr=rot(R),rot(K),rot(F);out=[];m=Rr.shape[0];c=(m-1)/2;th=math.radians(a)
    for k,(w,h) in enumerate(SZ):
        W,HH=max(3,round(w/2)),max(3,round(h/2));u=lambda q,x,y:nd.uniform_filter(q,(y,x))
        inn=u(Rr,W,HH);var=np.sqrt(np.maximum(u(Rr*Rr,W,HH)-inn**2,0))
        sgn=-1 if math.cos(th)>0 else 1
        strip=nd.shift  # 北侧 5 px 影子带
        ks=u(Kr,W,3);kn=np.roll(ks,(HH//2+3),0)   # 上方（北）的影子
        ed=(np.roll(u(Rr,W,3),(HH//2+3),0)+np.roll(u(Rr,3,HH),W//2+3,1)+np.roll(u(Rr,3,HH),-(W//2+3),1)+np.roll(u(Rr,W,3),-(HH//2+3),0))/4
        sc=inn-.55*ed+.45*kn-.28*var;sc[u(Fr,W,HH)>.03]=0
        pk=(sc==nd.maximum_filter(sc,5))&(sc>.5)&(inn>.5)
        ys,xs=np.nonzero(pk);s=sc[ys,xs];i=inn[ys,xs]
        # 转回原图
        dx,dy=xs-c,ys-c;ox=dx*math.cos(th)+dy*math.sin(th)+(n-1)/2;oy=-dx*math.sin(th)+dy*math.cos(th)+(n-1)/2
        out.append(np.stack([ox,oy,np.full(len(s),-a),np.full(len(s),k),s,i],1))
    return np.concatenate(out)
if __name__=='__main__':
    ang=list(range(-90,90,10))
    with ProcessPoolExecutor(6) as ex:C=np.concatenate(list(ex.map(run,ang)))
    print('候选',len(C));np.save('cand.npy',C)
