# 真车录音 → 转速音库。segs: [(文件, 起, 止, 点火频率下限, 上限)]，N 缸数
import sys,json,subprocess,struct,numpy as np
from scipy.signal import butter,sosfiltfilt,stft
FS=48000;OUT=24000
def load(f,a,b):return np.frombuffer(subprocess.run(['ffmpeg','-v','error','-ss',str(a),'-t',str(b-a),'-i',f'raw/{f}.opus','-ac','1','-ar',str(FS),'-f','f32le','-'],capture_output=True).stdout,np.float32).astype(float)
def track(x,anc,t0,N,half=.35,jump=.05,band=.16,comb=None):
    """谐波和 + 维特比：每 10 ms 一个点火频率"""
    n=8192;hop=480;F,T,Z=stft(x,FS,nperseg=n,noverlap=n-hop,nfft=n*2);S=np.log1p(np.abs(Z)/(np.median(np.abs(Z))+1e-9));S=S-np.array([np.convolve(c,np.ones(61)/61,'same') for c in S.T]).T
    A=np.array(anc,float);G0=np.exp(np.interp(T+t0,A[:,0],np.log(A[:,1])));lo=G0.min()*(1-band);hi=G0.max()*(1+band)
    g=np.geomspace(lo,hi,300);df=F[1];C=np.zeros((len(g),S.shape[1]))
    for h,w in(comb or((1,1.),(2,.8),(3,.5),(4,.35),(.5,-half),(1.5,-half))):C+=w*np.stack([np.interp(g*h,F,S[:,i]) for i in range(S.shape[1])],1)
    C=C-60*np.maximum(0,np.abs(np.log(g[:,None]/G0[None]))-band)
    D=np.full_like(C,-1e9);B=np.zeros(C.shape,int);D[:,0]=C[:,0];lg=np.log(g);st=lg[1]-lg[0];w=max(1,int(jump/st))
    for i in range(1,C.shape[1]):
        best=None
        P=np.stack([np.roll(D[:,i-1],k)-(abs(k)*st*22) for k in range(-w,w+1)]);
        for k in range(-w,w+1):
            if k>0:P[k+w,:k]=-1e9
            if k<0:P[k+w,k:]=-1e9
        a=P.argmax(0);D[:,i]=P[a,np.arange(len(g))]+C[:,i];B[:,i]=np.arange(len(g))-(a-w)
    p=np.zeros(C.shape[1],int);p[-1]=D[:,-1].argmax()
    for i in range(C.shape[1]-1,0,-1):p[i-1]=B[p[i],i]
    q=C[p,np.arange(len(p))];return T,g[p],q
def lock(x,T,f,H=1):
    """相位锁到点火基频：返回每个样本的点火相位（圈）"""
    t=np.arange(len(x))/FS;fi=np.interp(t,T,np.convolve(np.pad(f,8,'edge'),np.ones(17)/17,'valid'));ph=np.cumsum(fi)/FS
    for win in(.12,.06,.035):
        k=int(win*FS)|1;z=np.zeros(len(x),complex)
        w=np.hanning(k);w/=w.sum();z=np.convolve(x*np.exp(-2j*np.pi*H*ph),w,'same')
        ph=ph+np.unwrap(np.angle(z))/(2*np.pi*H)
    fi=np.gradient(ph)*FS;return ph,fi
if __name__=='__main__':
    cfg=json.load(open(sys.argv[1]));N=cfg['N'];ff=lambda rpm:rpm/60*N/2;chunks=[]
    for s in cfg['segs']:
        x=load(*s[:3]);x=sosfiltfilt(butter(2,35,'high',fs=FS,output='sos'),x);o=s[5] if len(s)>5 else {};T,f,q=track(x,s[3],s[1],N,o.get('half',cfg.get('half',.35)),cfg.get('jump',.05),o.get('band',.16),o.get('comb'));ph,fi=lock(x,T,f,s[4] if len(s)>4 else cfg.get('lock',1));chunks.append((s,x,ph,fi,q));print(s[:3],'rpm %d→%d 最低%d 最高%d 清晰度%.2f'%(f[5]*120/N,f[-5]*120/N,f.min()*120/N,f.max()*120/N,q.mean()))
    LIM=cfg.get('lim',.13);lv=np.geomspace(cfg['lo'],cfg['hi'],cfg.get('K',14));out=[];meta=[];ref=None
    for rpm in lv:
        f0=ff(rpm);best=None
        for s,x,ph,fi,q in chunks:
            if cfg.get('skip') and False:continue
            t=np.arange(len(x));sm=np.convolve(fi,np.ones(4801)/4801,'same');e=np.abs(np.log(np.maximum(sm,1)/f0));e[:5000]=9;e[-5000:]=9
            L=int(cfg.get('len',.5)*FS)
            # 在频率最接近处取一段，尽量长，段内偏差 < 9%
            for c in np.argsort(e)[:1]:
                a=b=c
                while a>3000 and b-a<L and e[a-1]<max(LIM,e[c]+.06):a-=1
                while b<len(x)-3000 and b-a<L*1.0 and e[b+1]<max(LIM,e[c]+.06):b+=1
                if a>3000 and b-a<L:
                    while a>3000 and b-a<L and e[a-1]<max(LIM,e[c]+.06):a-=1
                sc=(b-a)/L-6*e[c]+.25*np.interp((a+b)/2/FS,np.arange(len(q))*.01,q)
                if best is None or sc>best[0]:best=(sc,a,b,e[c],s,x,ph,fi)
        _,a,b,er,s,x,ph,fi=best
        while ph[b]-ph[a]<N*9 and (a>3000 or b<len(x)-3000):a=max(3000,a-400);b=min(len(x)-3000,b+400)
        cyc0=np.ceil(ph[a]/N)*N;nc=int((ph[b]-cyc0)//N);
        if nc<3:print('太短',rpm,nc);
        P=int(round(OUT*120/rpm));P-=P%2;os_=FS/OUT
        want=cyc0+np.arange(nc*P)*N/P;pos=np.interp(want,ph[a-1500:b+1500],np.arange(a-1500,b+1500))
        y0=sosfiltfilt(butter(6,min(.95,OUT/2*.92/(FS/2)),output='sos'),x);y=np.interp(pos,np.arange(len(x)),y0)
        # 气缸对齐：和上一档的平均周期做相关，错开整数个点火间隔
        avg=y.reshape(nc,P).mean(0)
        if ref is not None:
            r=np.interp(np.arange(P)/P,np.arange(len(ref))/len(ref),ref);k=max(range(N),key=lambda k:np.dot(np.roll(avg,-round(k*P/N)),r));sh=round(k*P/N)
            if sh:y=y[sh:sh+(nc-1)*P];nc-=1
        env=np.sqrt(np.convolve(y*y,np.ones(P)/P,'same'))+1e-6;y=y/env*env.mean();rms=np.sqrt((y*y).mean());y=y/rms;ref=y.reshape(nc,P).mean(0)
        per=y.reshape(nc,P);coh=(per.mean(0)**2).mean()/(per**2).mean()
        if coh<cfg.get('min',0):print('丢弃一致度低的档',round(rpm));continue
        meta.append([round(float(rpm)),P,nc]);out.append(y);print('%5d rpm 用 %s %.2fs 偏差%.0f%% 周期%d 一致度%.2f 源响度%.3f'%(rpm,s[0],a/FS+s[1],er*100,nc,coh,rms))
    G=.16;pcm=np.concatenate(out)*G;print('峰值',np.abs(pcm).max());pcm=np.tanh(pcm*1.0)
    h=json.dumps({'fs':OUT,'cyl':N,'lv':meta,'peak':1},separators=(',',':')).encode();h+=b' '*(-len(h)%4)
    open(sys.argv[2],'wb').write(struct.pack('<I',len(h))+h+(np.clip(pcm,-1,1)*32767).astype('<i2').tobytes());print('KB',(len(h)+pcm.size*2)//1024)
