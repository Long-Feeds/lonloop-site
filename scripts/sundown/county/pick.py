import pickle,math,json,numpy as np
from PIL import Image,ImageDraw
from shapely.geometry import Point
from shapely.strtree import STRtree

import warnings;warnings.filterwarnings("ignore")
from scipy import ndimage as nd
S0=3330;HALF=3250
sat=np.asarray(Image.open("sat.jpg").convert("RGB")).astype(np.float32);r,g,b=sat[...,0],sat[...,1],sat[...,2];lum=sat.mean(-1);n=len(lum);sm=nd.gaussian_filter(lum,.7)
SZ=[(44,15),(60,14),(28,14),(13,11),(20,11),(54,28),(24,20),(92,14),(70,40),(34,24)]
C=np.load('cand.npy');area=np.array([w*h for w,h in SZ],float)
rank=C[:,4]*np.power(area[C[:,3].astype(int)]/200,.30)
C=C[np.argsort(-rank)]
F=np.load('forbid.npy')
st=pickle.load(open('stage.pkl','rb'));cls=st['cls'];NC=cls.shape[0]
# 田、林、裸土里的亮斑不算房（只留确实像房子的）
cx=np.clip(((C[:,0]*2-S0+HALF)/20).astype(int),0,NC-1);cz=np.clip(((C[:,1]*2-S0+HALF)/20).astype(int),0,NC-1);kl=cls[cz,cx]
thr=np.array([.66,.95,.90,.60,1.0,2,.66,.62])[kl];k=C[:,3].astype(int)
thr=thr+np.where((kl==3)&(k==3),.03,0)+np.where(k==8,.08,0)
C=C[C[:,4]>thr];print('过阈',len(C))
occ=np.zeros((n,n),np.uint8);out=[]
def cells(x,y,a,w,h,grow=0):
    th=math.radians(a);cw,sw=math.cos(th),math.sin(th);W,H=w/4+grow,h/4+grow;R=int(math.hypot(W,H))+2
    yy,xx=np.mgrid[int(y)-R:int(y)+R+1,int(x)-R:int(x)+R+1];dx,dy=xx-x,yy-y;u=dx*cw+dy*sw;v=-dx*sw+dy*cw
    m=(np.abs(u)<=W)&(np.abs(v)<=H);return yy[m],xx[m]
X,Y=C[:,0].tolist(),C[:,1].tolist();oc=occ
for i in range(len(C)):
    x,y=X[i],Y[i]
    if not(60<x<n-60 and 60<y<n-60) or occ[int(y),int(x)]:continue
    a,k=C[i,2],int(C[i,3]);w,h=SZ[k];yy,xx=cells(x,y,a,w,h)
    if occ[yy,xx].any():continue
    X2,Z2=x*2-S0,y*2-S0
    if abs(X2)>HALF-40 or abs(Z2)>HALF-40:continue
    yy2,xx2=cells(x,y,a,w+2,h+4);occ[yy2,xx2]=1
    out.append((X2,Z2,a,w,h,C[i,4],int(cls[min(NC-1,int((Z2+HALF)/20)),min(NC-1,int((X2+HALF)/20))])))
print('楼',len(out),'分类',np.bincount([SZ.index((o[3],o[4])) for o in out]))
# 影长 → 层数：太阳在南偏东，影子朝北略偏西
dark=sm<46;UX,UY=-.22,-.975
B=[]
for x,z,a,w,h,s,c in out:
    th=math.radians(a);px,py=(x+S0)/2,(z+S0)/2;L=[]
    for u in np.linspace(-.38,.38,7):
        ex=px+u*w/2*math.cos(th)-(-h/4)*(-math.sin(th))*-1;ey=py+u*w/2*math.sin(th)-h/4*math.cos(th)
        run=0;miss=0
        for q in range(1,60):
            X1,Y1=int(ex+UX*q),int(ey+UY*q)
            if not(0<=X1<n and 0<=Y1<n):break
            if dark[Y1,X1]:run=q;miss=0
            else:
                miss+=1
                if miss>(3 if run==0 else 1):break
        L.append(run)
    sh=float(np.percentile(L,60))*2
    yy,xx=cells(px,py,a,w,h);rr,gg,bb=r[yy,xx].mean(),g[yy,xx].mean(),b[yy,xx].mean()
    red=((r[yy,xx]-g[yy,xx]>25)&(r[yy,xx]>95)).mean();bl=((b[yy,xx]>r[yy,xx]+15)&(b[yy,xx]>g[yy,xx])).mean()
    B.append([x,z,a,w,h,sh,red,bl,c,rr,gg,bb,s])
B=np.array(B);np.save('bld.npy',B);print('影长分位',np.percentile(B[:,5],[10,50,75,90,97,99]))
im=Image.open('sat.jpg').convert('RGB');d=ImageDraw.Draw(im)
for q in B:
    x,z,a,w,h=q[:5];th=math.radians(a);px,py=(x+S0)/2,(z+S0)/2;c,s=math.cos(th),math.sin(th)
    P=[(px+u*w/4*c-v*h/4*s,py+u*w/4*s+v*h/4*c) for u,v in((-1,-1),(1,-1),(1,1),(-1,1))]
    sh=q[5];d.polygon(P,outline=(255,255,0) if sh<16 else (0,255,255) if sh<34 else (255,80,255))
im.save('pick.jpg',quality=90)
o=Image.new('RGB',(1600,1600));kk=3330/1900
for i,(x,y) in enumerate([(1120,1310),(700,830),(1050,1090),(1480,600)]):o.paste(im.crop((int(x*kk-130),int(y*kk-130),int(x*kk+130),int(y*kk+130))).resize((790,790)),((i%2)*800,(i//2)*800))
o.save('c2.jpg',quality=88)
