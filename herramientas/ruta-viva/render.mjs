// node render.mjs salida=x.png modo=dia cuadros=0 N=16 W=1920 H=1080 enc=escritorio
import http from 'node:http';import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import {spawn} from 'node:child_process';
const a=Object.fromEntries(process.argv.slice(2).map(s=>{const i=s.indexOf('=');return [s.slice(0,i),s.slice(i+1)]}));
const W=+(a.W||1920),H=+(a.H||1080),raiz=process.cwd();const video=!/\.(png|jpg)$/.test(a.salida);
const tipos={'.js':'text/javascript','.html':'text/html','.wasm':'application/wasm','.jpg':'image/jpeg'};
let ff,ch,n=0,t0;const perfil=fs.mkdtempSync(path.join(os.tmpdir(),'hero3d-'));
const args=['-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgba','-s',`${W}x${H}`,'-r','30','-i','-','-vf','vflip'];
ff=spawn('ffmpeg',video?[...args,'-c:v','libx264','-preset','veryfast','-tune','zerolatency','-threads','4','-qp','8','-pix_fmt','yuv444p','-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-vf','vflip,scale=out_color_matrix=bt709:out_range=tv',a.salida]:[...args,...(a.salida.includes('%')?[]:['-frames:v','1']),a.salida],{stdio:['pipe','inherit','inherit']});
const srv=http.createServer((q,r)=>{const u=new URL(q.url,'http://x');
 if(q.method==='POST'){const c=[];q.on('data',d=>c.push(d));q.on('end',()=>{const b=Buffer.concat(c);
  if(u.pathname==='/log')console.log(b.toString());
  if(u.pathname==='/cuadro'){t0??=Date.now();n++;if(n%40===0)console.log(`cuadro ${n} a ${((Date.now()-t0)/(n-1)/1000).toFixed(2)} s/cuadro`);
    if(!ff.stdin.write(b)){ff.stdin.once('drain',()=>r.end());return}}
  r.end(); if(u.pathname==='/fin'){ff.stdin.end();ch.kill();ff.on('close',()=>{srv.closeAllConnections();srv.close();setTimeout(()=>{try{fs.rmSync(perfil,{recursive:true,force:true})}catch{}process.exit(0)},600)})}});return}
 const f=path.join(raiz,decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname));if(!f.startsWith(raiz)||!fs.existsSync(f)){r.statusCode=404;return r.end()}
 r.setHeader('content-type',tipos[path.extname(f)]||'application/octet-stream');fs.createReadStream(f).pipe(r)});
srv.listen(0,'127.0.0.1',()=>{const p=srv.address().port;const qs=new URLSearchParams({modo:'dia',cuadros:'0',N:'16',enc:'escritorio',...a,W,H});
 ch=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new',`--user-data-dir=${perfil}`,'--no-first-run','--enable-gpu','--ignore-gpu-blocklist','--use-angle=d3d11','--force_high_performance_gpu','--disable-background-timer-throttling',`http://127.0.0.1:${p}/?${qs}`],{stdio:'ignore'})});
