import json,math,time,urllib.request
LAT,LON=26.7982,114.89515;KX,KY=111320*math.cos(math.radians(LAT)),110574;N=75;ST=90;H=(N-1)*ST/2
P=[(LAT-(-H+j*ST)/KY,LON+(-H+i*ST)/KX) for j in range(N) for i in range(N)];E=[]
for k in range(0,len(P),100):
    body=json.dumps({"locations":"|".join("%.6f,%.6f"%p for p in P[k:k+100])}).encode()
    for t in range(5):
        try:
            r=json.load(urllib.request.urlopen(urllib.request.Request("https://api.opentopodata.org/v1/srtm30m",body,{"Content-Type":"application/json","User-Agent":"terrain-tool/1.0"}),timeout=20));break
        except Exception as e:time.sleep(2+t*2)
    E+=[x["elevation"] for x in r["results"]];time.sleep(1.02)
json.dump({"lat":LAT,"lon":LON,"n":N,"st":ST,"e":E},open("dem.json","w"));print(len(E),min(E),max(E))
