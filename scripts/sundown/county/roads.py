import json,math,collections
import numpy as np
from shapely.geometry import LineString,Point,Polygon,box
LAT,LON=26.7982,114.89515;KX,KY=111320*math.cos(math.radians(LAT)),110574;HALF=3250;LIM=HALF-30
osm=json.load(open('osm.json'))['elements']
xz=lambda p:((p['lon']-LON)*KX,-(p['lat']-LAT)*KY)
RANK={'trunk':0,'primary':1,'secondary':2,'tertiary':3,'unclassified':4,'residential':5}
ways=[]
for e in osm:
    t=e.get('tags',{});h=t.get('highway')
    if e['type']!='way' or not h:continue
    link=h.endswith('_link');k=h.replace('_link','')
    if k not in RANK or t.get('junction')=='roundabout':
        if t.get('junction')!='roundabout':continue
    ways.append(dict(id=e['id'],k=RANK.get(k,2),link=link,name=t.get('name'),ref=t.get('ref'),one=t.get('oneway')=='yes',br=bool(t.get('bridge')),ra=t.get('junction')=='roundabout',n=e['nodes'],p=[xz(q) for q in e['geometry']]))
if __name__=='__main__':
    c=collections.Counter((w['k'],w['link'],w['one'],w['ra']) for w in ways);print(c)
    # 成对的单行道间距
    for w in ways:
        if w['one'] and not w['link']:
            L=LineString(w['p']);
            if L.length<60:continue
            m=L.interpolate(.5,True);best=(1e9,None)
            for v in ways:
                if v is w or not v['one'] or v['link']:continue
                d=LineString(v['p']).distance(m)
                a=np.subtract(w['p'][-1],w['p'][0]);b=np.subtract(v['p'][-1],v['p'][0]);cs=np.dot(a,b)/(np.linalg.norm(a)*np.linalg.norm(b)+1e-9)
                if cs<-.8 and d<best[0]:best=(d,v['id'],v['name'])
            print(w['id'],w['name'] or w['ref'],w['k'],round(L.length),'间距',round(best[0],1),best[1:])
