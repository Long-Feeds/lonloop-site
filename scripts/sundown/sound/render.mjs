import fs from 'fs';const W=new URL('../../../games/sundown/',import.meta.url).pathname;
const {EngineSim,ENGINES}=await import(W+'js/engine.js');const [,,key,out,real='1',mode='drive']=process.argv;const fs_=48000;const s=new EngineSim(fs_,key);
if(real==='1'){const b=fs.readFileSync(W+'sounds/'+key+'.bin');s.addBank(key,b.buffer.slice(b.byteOffset,b.byteOffset+b.length));}
const B=128,D=mode==='steady'?9:15,n=Math.floor(D*fs_/B),O=new Float32Array(n*B*2);let rpm=.1,sh=0;const l=new Float32Array(B),r=new Float32Array(B);let c=0;
for(let i=0;i<n;i++){const t=i*B/fs_;let thr=0,on=1;
 if(mode==='steady'){rpm=t<3?.12:t<6?.45:.85;thr=t<3?0:.6;}
 else{ // 怠速 → 轰一脚 → 起步拉到红线换两挡 → 收油
  if(t<2)rpm=.1;else if(t<2.5){thr=1;rpm+=.0032;}else if(t<4)rpm=Math.max(.1,rpm-.0016);else if(t<11.5){thr=1;const g=[4,6.2,8.7];if(sh<2&&t>g[sh+1]){sh++;s.shift();rpm*=.66;}rpm+=[.0011,.00045,.00031][sh]*(B/128);rpm=Math.min(1,rpm);}else rpm=Math.max(.1,rpm-.0006);}
 Object.assign(s.t,{rpm,thr,on,open:1});const a=process.hrtime.bigint();s.render(l,r,B);c+=Number(process.hrtime.bigint()-a);for(let k=0;k<B;k++){O[(i*B+k)*2]=l[k];O[(i*B+k)*2+1]=r[k];}}
fs.writeFileSync('/tmp/r.f32',Buffer.from(O.buffer));let e=0,p=0;for(const v of O){e+=v*v;p=Math.max(p,Math.abs(v));}
console.log(key,real,'rms',Math.sqrt(e/O.length).toFixed(3),'peak',p.toFixed(2),'CPU占比',(c/1e9/D*100).toFixed(1)+'%');
const {execSync}=await import('child_process');execSync(`ffmpeg -v error -y -f f32le -ar 48000 -ac 2 -i /tmp/r.f32 ${out}`);
