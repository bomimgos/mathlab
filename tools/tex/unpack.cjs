const fs=require('fs'),path=require('path');
function lz4(src,out){let i=0,o=0;while(i<src.length){const t=src[i++];let l=t>>4;if(l===15){let b;do{b=src[i++];l+=b}while(b===255)}for(let k=0;k<l;k++)out[o++]=src[i++];if(i>=src.length)break;const off=src[i++]|src[i++]<<8;let m=(t&15);if(m===15){let b;do{b=src[i++];m+=b}while(b===255)}m+=4;for(let k=0;k<m;k++){out[o]=out[o-off];o++}}return o}
const [,,name,dest]=process.argv;const js=fs.readFileSync(name+'.js','utf8'),data=fs.readFileSync(name+'.data');
const mark=js.indexOf('compressedData = ');const s=js.indexOf('{',mark);const e=js.indexOf('}',s);
const cd=JSON.parse(js.slice(s,e+1).replace(/'/g,'"').replace(/(\{|,)\s*([a-zA-Z]+)\s*:/g,'$1"$2":'));
const fl=js.lastIndexOf('loadPackage({');const m=JSON.parse(js.slice(fl+12,js.indexOf('});',fl)+1));
const C=2048,total=Math.max(...m.files.map(f=>f.end)),buf=Buffer.alloc(cd.offsets.length*C);
for(let k=0;k<cd.offsets.length;k++){const a=data.subarray(cd.offsets[k],cd.offsets[k]+cd.sizes[k]);if(cd.successes[k]){const t=new Uint8Array(C);lz4(a,t);buf.set(t,k*C)}else buf.set(a,k*C)}
for(const f of m.files){const p=path.join(dest,path.normalize('/'+f.filename));fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,buf.subarray(f.start,f.end))}
console.log(m.files.length,total,buf.length);
