// place.mjs <dir>: model corners in venue metres (w.f32), and where it lies off the scan
import {readFileSync,writeFileSync} from 'node:fs';import {f32,u32,W0,go,scanPoints,grid} from './lib.mjs';
const D=process.argv[2],p=f32(D+'/p.f32'),T=JSON.parse(readFileSync(D+'/T.json')),o=new Float32Array(p.length);for(let i=0;i<p.length;i+=3)o.set(go(T,[p[i],-p[i+2],p[i+1]]),i);writeFileSync(D+'/w.f32',Buffer.from(o.buffer));
const nn=grid(scanPoints('MDS',1),3);const I=u32(D+'/i.u32');const {x0,y0,w,h}=W0;const H=350,W=300,X0=-300,Y0=-150;const c={};
const bx=new Map();for(let k=0;k<I.length;k+=3){const i=I[k];const x=o[3*i],y=o[3*i+1],z=o[3*i+2];const d=Math.min(20,nn(x,y,z,4)[1]);const s=Math.floor(x/25)+','+Math.floor(y/25);const b=bx.get(s)||[];b.push(d);bx.set(s,b)}
let xs=[],ys=[];for(const s of bx.keys()){const [a,b]=s.split(',').map(Number);xs.push(a);ys.push(b)}
console.log('columns east from',Math.min(...xs)*25,'rows north');for(let b=Math.max(...ys);b>=Math.min(...ys);b--){let l=String(b*25).padStart(5)+' ';for(let a=Math.min(...xs);a<=Math.max(...xs);a++){const v=bx.get(a+','+b);if(!v||v.length<8){l+='    .';continue}v.sort((x,y)=>x-y);l+=v[v.length*.7|0].toFixed(1).padStart(5)}console.log(l)}
