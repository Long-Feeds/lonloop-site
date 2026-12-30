import sys,subprocess,numpy as np
from PIL import Image,ImageDraw
from scipy.signal import stft
# zoom.py out.png 名 起 止 [fmax] …
out=sys.argv[1];rows=[]
for a in sys.argv[2:]:
    f,s,e,fm=(a.split(',')+['700'])[:4];s=float(s);e=float(e);fm=float(fm)
    x=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-ss',str(s),'-t',str(e-s),'-i',f'raw/{f}.opus','-ac','1','-ar','12000','-f','f32le','-'],capture_output=True).stdout,np.float32)
    F,T,Z=stft(x,12000,nperseg=2048,noverlap=1800,nfft=8192);k=int(fm/F[1]);S=20*np.log10(np.abs(Z[:k])+1e-6);S-=np.median(S,0);S=np.clip((S+3)/35,0,1)
    im=Image.fromarray((S[::-1]*255).astype('u1')).resize((1600,420));d=ImageDraw.Draw(im)
    for t in np.arange(np.ceil(s),e,1 if e-s<25 else 5):X=(t-s)/(e-s)*1600;d.line([X,410,X,420],fill=255);d.text((X+2,400),f'{t:g}',fill=255)
    for h in range(0,int(fm),50):Y=420-h/fm*420;d.line([0,Y,8 if h%100 else 16,Y],fill=255);h%100 or d.text((18,Y-6),str(h),fill=255)
    d.text((60,2),a,fill=255);rows.append(im)
I=Image.new('L',(1600,424*len(rows)))
for i,r in enumerate(rows):I.paste(r,(0,424*i))
I.save(out)
