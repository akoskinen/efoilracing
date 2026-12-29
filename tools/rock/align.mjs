// align.mjs <dir> : multi-start similarity fit of a model to the scan, from one anchor.
import {writeFileSync} from 'node:fs';import {f32,scanPoints,grid,fit,go} from './lib.mjs';
const [,,D,anchorM,anchorS,scales,rots,sel='1']=process.argv;const p=f32(D+'/p.f32');const aM=JSON.parse(anchorM),aS=JSON.parse(anchorS);const ok=new Function('x','y','z','return '+sel);
const A=[];for(let i=0;i<p.length;i+=3){const q=[p[i],-p[i+2],p[i+1]];if(ok(...q))A.push(q)}
const S=scanPoints('MDS',2).filter(q=>q[0]>-330&&q[0]<(+process.env.E||60)&&q[1]>-250&&q[1]<(+process.env.N||330));const nn=grid(S,4);console.log(A.length,'corners',S.length,'scan');
const best=[];for(const s of JSON.parse(scales))for(const r of JSON.parse(rots)){const a=r*Math.PI/180,c=Math.cos(a),n=Math.sin(a);const R=[[c,-n,0],[n,c,0],[0,0,1]];let T={s,R,t:[0,1,2].map(k=>aS[k]-s*(R[k][0]*aM[0]+R[k][1]*aM[1]+R[k][2]*aM[2]))};
 for(let it=0;it<40;it++){const cap=it<10?14:it<25?8:5;const pr=[];for(let k=it%9;k<A.length;k+=9){const q=go(T,A[k]);const [j,e]=nn(q[0],q[1],q[2],3);if(j>=0&&e<cap)pr.push([A[k],S[j]])}if(pr.length<300)break;T=fit(pr.map(x=>x[0]),pr.map(x=>x[1]))}
 const e=[];for(let k=0;k<A.length;k+=7){const q=go(T,A[k]);e.push(Math.min(20,nn(q[0],q[1],q[2],3)[1]))}e.sort((x,y)=>x-y);const med=f=>e[Math.floor(f*e.length)];best.push([med(.5),med(.75),T,s,r])}
best.sort((a,b)=>a[0]-b[0]);for(const b of best.slice(0,4))console.log(b[0].toFixed(2),b[1].toFixed(2),'from',b[3],b[4],'scale',b[2].s.toFixed(1),'up',b[2].R[2].map(v=>v.toFixed(3)).join(' '));
writeFileSync(D+'/T.json',JSON.stringify(best[0][2]));console.log('tower',go(best[0][2],aM).map(v=>v.toFixed(1)))
