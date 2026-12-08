import * as ort from 'onnxruntime-node'; import fs from 'fs';
import { separate, SEG } from '../../web/js/tools/demucs-core.js';
const S=(process.env.DEMUCS_DIR||'.')+'/'; // cần models/htdemucs_embedded.onnx, ref_in.f32, ref_vocals.f32 (xem tests/README.md)
const sess=await ort.InferenceSession.create(S+'models/htdemucs_embedded.onnx');
const inp=new Float32Array(fs.readFileSync(S+'ref_in.f32').buffer.slice(0)); const ref=new Float32Array(fs.readFileSync(S+'ref_vocals.f32').buffer.slice(0));
const pcm=[inp.subarray(0,SEG),inp.subarray(SEG,2*SEG)];
const run=async(mix,spec)=>{const o=await sess.run({input:new ort.Tensor('float32',Float32Array.from([...mix[0],...mix[1]]),[1,2,SEG]),x:new ort.Tensor('float32',spec,[1,4,2048,336])});return {freq:o.output.data,time:o.add_67.data};};
let t=Date.now();
const r=await separate(pcm,run);
console.log('1 segment',(Date.now()-t)/1000,'s');
let e=0,p=0; for(let c=0;c<2;c++)for(let i=0;i<SEG;i++){const d=r.vocals[c][i]-ref[c*SEG+i];e+=d*d;p+=ref[c*SEG+i]**2;}
console.log('vocals JS vs Python: error',(10*Math.log10(e/p)).toFixed(1),'dB');
let e2=0,p2=0; for(let c=0;c<2;c++)for(let i=0;i<SEG;i++){const d=r.vocals[c][i]+r.other[c][i]-pcm[c][i];e2+=d*d;p2+=pcm[c][i]**2;}
console.log('recon (vocals+other vs mix):',(10*Math.log10(e2/p2)).toFixed(1),'dB');
// nhiều đoạn: 20 s
const long=[0,1].map(c=>{const o=new Float32Array(SEG*2+50000);for(let i=0;i<o.length;i++)o[i]=pcm[c][i%SEG];return o;});
let segs=0; const rl=await separate(long,async(m,s)=>{segs++;return run(m,s);});
let e3=0,p3=0; for(let c=0;c<2;c++)for(let i=0;i<long[0].length;i++){const d=rl.vocals[c][i]+rl.other[c][i]-long[c][i];e3+=d*d;p3+=long[c][i]**2;}
console.log('multi-seg',segs,'segments recon',(10*Math.log10(e3/p3)).toFixed(1),'dB');
// 4 nguồn
const r4=await separate(pcm,run,{stems:true});
let e4=0,p4=0,ev=0; for(let c=0;c<2;c++)for(let i=0;i<SEG;i++){const sum=r4.drums[c][i]+r4.bass[c][i]+r4.other[c][i]+r4.vocals[c][i];const d=sum-pcm[c][i];e4+=d*d;p4+=pcm[c][i]**2;const dv=r4.vocals[c][i]-r.vocals[c][i];ev+=dv*dv;}
console.log('4 stems recon:',(10*Math.log10(e4/p4)).toFixed(1),'dB; vocals same as 2-stem:',ev<1e-6, Object.keys(r4).join(','));
