import math,json
import numpy as np
from shapely.geometry import LineString,Point,box
from shapely.ops import nearest_points
from roads import ways,LIM,HALF
AREA=box(-LIM,-LIM,LIM,LIM)
W=[w for w in ways if not w['link'] and not w['ra'] and not(w['name']=='祥和大道' and w['k']==3)]
def ang(p,q):return math.atan2(q[1]-p[1],q[0]-p[0])
def dif(a,b):return abs((a-b+math.pi)%(2*math.pi)-math.pi)
def strokes(L):
    S=[dict(w,n=list(w['n']),p=list(w['p'])) for w in L]
    def ends(s):return [(s['n'][0],ang(s['p'][0],s['p'][min(2,len(s['p'])-1)]),0),(s['n'][-1],ang(s['p'][-1],s['p'][-min(3,len(s['p']))]),1)]
    while True:
        idx={}
        for i,s in enumerate(S):
            if s['n'][0]==s['n'][-1]:continue
            for n,a,e in ends(s):idx.setdefault(n,[]).append((i,a,e))
        best=None
        for n,l in idx.items():
            for x in range(len(l)):
                for y in range(x):
                    (i,a,e),(j,b,f)=l[x],l[y]
                    if i==j:continue
                    s,t=S[i],S[j]
                    if s['one']!=t['one'] or (s['one'] and e==f):continue
                    d=dif(a,b+math.pi)
                    if d>.7:continue
                    nm=(s['name'] or s['ref'])==(t['name'] or t['ref'])
                    c=d+(0 if nm else .25)+(.3*abs(s['k']-t['k']))
                    if (s['name'] and t['name'] and s['name']!=t['name']) or abs(s['k']-t['k'])>1:continue
                    if best is None or c<best[0]:best=(c,i,e,j,f)
        if not best:return S
        _,i,e,j,f=best;s,t=S[i],S[j]
        sn,sp=(s['n'],s['p']) if e==1 else (s['n'][::-1],s['p'][::-1]);tn,tp=(t['n'],t['p']) if f==0 else (t['n'][::-1],t['p'][::-1])
        if s['one'] and e==0:sn,sp,tn,tp=t['n'],t['p'],s['n'],s['p']
        m=dict(s,n=sn+tn[1:],p=sp+tp[1:],k=min(s['k'],t['k']),name=s['name'] or t['name'],ref=s['ref'] or t['ref']);S=[q for k,q in enumerate(S) if k not in(i,j)]+[m]
S=strokes(W)
# 双线合一
res=[];used=set();S.sort(key=lambda s:-LineString(s['p']).length)
def dens(L,st=8):n=max(2,int(L.length/st)+1);return [L.interpolate(L.length*i/(n-1)) for i in range(n)]
for i,s in enumerate(S):
    if i in used:continue
    L=LineString(s['p']);wid={0:15,1:16,2:14,3:9,4:6.5,5:6.5}[s['k']]
    if s['one']:
        P=dens(L);out=[];gap=[]
        T=[(j,LineString(t['p'])) for j,t in enumerate(S) if j!=i and t['one'] and j not in used]
        for k,p in enumerate(P):
            q=P[min(k+1,len(P)-1)];r=P[max(k-1,0)];a=ang((r.x,r.y),(q.x,q.y));b=None
            for j,l in T:
                if l.distance(p)>26:continue
                u=l.project(p);x,y=l.interpolate(max(0,u-4)),l.interpolate(min(l.length,u+4))
                if dif(ang((x.x,x.y),(y.x,y.y)),a+math.pi)<.5 and l.distance(p)>3:
                    m=l.interpolate(u);d=p.distance(m)
                    if b is None or d<b[0]:b=(d,m,j)
            gap.append(b)
        ok=[g for g in gap if g]
        if len(ok)>len(P)*.5:
            md=float(np.median([g[0] for g in ok]));cnt={}
            for g in ok:cnt[g[2]]=cnt.get(g[2],0)+1
            pts=[];off=(0,0)
            for p,g in zip(P,gap):
                if g:off=((g[1].x-p.x)/2,(g[1].y-p.y)/2)
                pts.append((p.x+off[0],p.y+off[1],bool(g)))
            # 开头没配对的用第一段偏移
            f=next(k for k,x in enumerate(pts) if x[2]);o=(pts[f][0]-P[f].x,pts[f][1]-P[f].y);pts=[(P[k].x+o[0],P[k].y+o[1]) if k<f else (x[0],x[1]) for k,x in enumerate(pts)]
            for j,l in T:
                if sum(1 for p in dens(l,20) if L.distance(p)<27)>.6*len(dens(l,20)):used.add(j)
            s=dict(s,p=pts,one=False);wid=min(20,md+8)
    used.add(i);res.append(dict(name=s['name'],ref=s['ref'],k=s['k'],one=s['one'],w=round(wid,1),p=s['p']))
# 裁剪到范围
R=[]
for s in res:
    g=LineString(s['p']).intersection(AREA)
    for h in (g.geoms if hasattr(g,'geoms') else [g]):
        if h.length>70:R.append(dict(s,p=list(h.simplify(1).coords)))
# 端点接到最近的路
for i,s in enumerate(R):
    for e in(0,-1):
        p=Point(s['p'][e]);b=None
        if max(abs(p.x),abs(p.y))>LIM-5:continue
        for j,t in enumerate(R):
            if i==j:continue
            L=LineString(t['p']);d=L.distance(p)
            if d<32 and (b is None or d<b[0]):b=(d,L)
        if b and b[0]>.5:
            q=b[1].interpolate(b[1].project(p));s['p']=[(q.x,q.y)]+s['p'] if e==0 else s['p']+[(q.x,q.y)]
        s['dead'+str(e)]=b is None
R.sort(key=lambda s:(s['k'],-LineString(s['p']).length))
json.dump(R,open('roads.json','w'),ensure_ascii=False)
if __name__=='__main__':
    from PIL import Image,ImageDraw,ImageFont
    im=Image.open('sat.jpg').point(lambda v:v*.55).convert('RGB');g=ImageDraw.Draw(im);f=ImageFont.truetype('/System/Library/Fonts/STHeiti Medium.ttc',34);X=lambda p:((p[0]+3330)/2,(p[1]+3330)/2)
    C=['#ff4040','#ff9a30','#ffe040','#60ff90','#60c8ff','#c090ff']
    for i,s in enumerate(R):g.line([X(p) for p in s['p']],fill=C[s['k']],width=max(3,int(s['w']/2)))
    for i,s in enumerate(R):
        L=LineString(s['p']);q=L.interpolate(L.length*.4);g.text(X((q.x,q.y)),f"{i}{s['name'] or s['ref'] or ''}",font=f,fill='#fff',stroke_width=3,stroke_fill='#000')
        print(i,s['name'],s['ref'],s['k'],'单' if s['one'] else '',s['w'],round(L.length),'断头' if s.get('dead0') or s.get('dead-1') else '')
    im.resize((1900,1900)).save('roads.jpg',quality=88)
