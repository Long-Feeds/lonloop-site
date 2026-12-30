# 频谱总览：每段画 0-2500Hz 的谱图，找干净的发动机段
import sys,subprocess,numpy as np
from scipy.signal import stft
from PIL import Image,ImageDraw
fs=16000;rows=[]
for f in sys.argv[2:]:
    a=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-t','300','-i',f'raw/{f}.opus','-ac','1','-ar',str(fs),'-f','f32le','-'],capture_output=True).stdout,np.float32)
    F,T,Z=stft(a,fs,nperseg=4096,noverlap=4096-1024);S=20*np.log10(np.abs(Z[:640])+1e-6);n=1700;d=len(a)/fs
    ix=np.linspace(0,S.shape[1]-1,n).astype(int);w=max(1,S.shape[1]//n);S=np.stack([S[:,i:i+w].max(1) for i in ix],1)
    m=np.clip((S-np.percentile(S,30))/(S.max()-np.percentile(S,30)),0,1)**.8*255
    im=Image.fromarray(m[::-1].astype(np.uint8)).resize((n,330)).convert('RGB');D=ImageDraw.Draw(im)
    for t in range(0,int(d),5 if d<70 else 10 if d<200 else 20):D.line([(t/d*n,322),(t/d*n,330)],fill=(255,80,80));D.text((t/d*n+2,316),str(t),fill=(255,200,0))
    for h in(500,1000,2000):D.text((2,330-h/2500*330),str(h),fill=(0,255,255))
    D.text((30,4),f'{f} {d:.0f}s rms{np.sqrt((a**2).mean()):.3f}',fill=(255,255,0));rows.append(np.array(im))
Image.fromarray(np.concatenate(rows)).save(sys.argv[1])
