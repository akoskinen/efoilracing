// Heights round the old town from IGN's laser scan, 0.5 m: surface and ground, and the photo.
import { writeFileSync } from 'node:fs';
const V={lat:43.777603,lng:7.508421},M=111320,C=Math.cos(V.lat*Math.PI/180);
export const W={x0:-420,y0:-260,w:1000,h:1400,st:0.5};
const box=(a,b,c,d)=>[V.lat+b/M,V.lng+a/(M*C),V.lat+d/M,V.lng+c/(M*C)].join(',');
const u='https://data.geopf.fr/wms-r/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&STYLES=&CRS=EPSG:4326';
const get=async(url)=>{for(let i=0;i<12;i++){const r=await fetch(url,{headers:{'User-Agent':'venue-bake/1.0'},signal:AbortSignal.timeout(120000)}).catch(e=>({ok:0,e}));if(r.ok&&!/xml/.test(r.headers.get('content-type')||''))return Buffer.from(await r.arrayBuffer());await new Promise(r=>setTimeout(r,3000));console.log('retry',r.status||r.e?.message,r.ok?(await r.text()).slice(0,300):'')}throw 0};
const h=W.st/2;const TW=500,TH=350;
for(const l of ['MNS','MNT']){const o=new Float32Array(W.w*W.h);
 for(const k of Array(8).keys()){const ti=(k%2)*TW,tj=(k>>1)*TH,X=W.x0+ti*W.st,Y=W.y0+tj*W.st;const b=box(X-h,Y-h,X+(TW-1)*W.st+h,Y+(TH-1)*W.st+h);
  const d=await get(`${u}&LAYERS=IGNF_LIDAR-HD_${l}_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93&BBOX=${b}&WIDTH=${TW}&HEIGHT=${TH}&FORMAT=${encodeURIComponent('image/x-bil;bits=32')}`);
  const s=new Float32Array(d.buffer.slice(d.byteOffset,d.byteOffset+d.length));for(let j=0;j<TH;j++)for(let i=0;i<TW;i++){const v=s[(TH-1-j)*TW+i];o[(tj+j)*W.w+ti+i]=v>-20&&v<4000?v:-1}console.log(l,k)}
 writeFileSync(`${l==="MNS"?"MDS":"MDT"}.f32`,Buffer.from(o.buffer));let m=[1e9,-1e9];for(const v of o){m[0]=Math.min(m[0],v);m[1]=Math.max(m[1],v)}console.log(l,m)}
