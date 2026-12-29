// node shot.mjs <out.jpg> "car=su7&v=fl,side" [port]
import {createRequire} from 'module';const r=createRequire(process.env.PW||'/Users/lon/workspace/daily-tools/package.json');const {chromium}=r('playwright-core');
const [,,out,q,port='8931']=process.argv,p=new URLSearchParams(q),n=(p.get('v')||'a,b,c,d').split(',').length,c=+(p.get('cols')||2);
const b=await chromium.launch({headless:true,args:['--headless=new','--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist']});
const pg=await b.newPage({viewport:{width:+(p.get('w')||800)*c,height:+(p.get('h')||500)*Math.ceil(n/c)}});pg.on('console',m=>console.log(m.text()));pg.on('pageerror',e=>console.log('ERR',e.message));
await pg.goto(`http://127.0.0.1:${port}/scripts/sundown/preview.html?${q}`);await pg.waitForFunction('window.DONE',{timeout:20000}).catch(()=>console.log('timeout'));
await pg.screenshot(out.endsWith('.png')?{path:out,omitBackground:true}:{path:out,type:'jpeg',quality:88});await b.close();
