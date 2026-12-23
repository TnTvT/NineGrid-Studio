const N=1024, area=N*N, maxCurvePoints=256, $=id=>document.getElementById(id), all=s=>Array.from(document.querySelectorAll(s));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const RGB=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const palette=code=>DATA.colors.find(item=>item.code===code);
const endDefaults=[1,5,14,4], colorDefaults=['10101','10105','10100','10200'];
const plane=()=>new Uint8Array(area);
const gray=plane(),chroma=plane(),hues=new Uint16Array(area),seg=plane(),zmap=new Uint16Array(area);
const histogram=new Uint32Array(256),accentHistogram=new Uint32Array(256);
let firstHue=0,sourcePix,refZ,demoPixels,baseChroma=220,chromaFloor=40;
const imageOut=new ImageData(N,N), original=new ImageData(N,N), refOut=new ImageData(N,N);
const fresh=()=>({hue:firstHue,tolerance:30,threshold:75,base:12,ends:[...endDefaults],
 codes:[...colorDefaults],preset:'校准曲线',curve:structuredClone(DATA.curves['校准曲线']),
 solidPreset:'纯色置顶',solidCurve:[[0,1],[255,1]],paint:[],local:null,regions:[],regionMap:null});
let state=fresh(),demo=true,view='flat',tool='inspect',part='person',compare=false,
   split=50,zoom=1,dx=0,dy=0,brush=22,selected=0,grid=false,displaySize=0;
const paintLayer=document.createElement('canvas');paintLayer.width=paintLayer.height=N;
const painter=paintLayer.getContext('2d',{willReadFrequently:true});
let strokes=null, maskCount=0, grayRisk=0, matching=0,riskView=false;
function countLayers(){
 const [k,g,w,r]=state.ends;return [k,g-k,w-g,r];
}
const maxLayer=()=>state.ends[2]+state.ends[3];
const maxZ=()=>state.base*100+maxLayer()*80;
const partCount=()=>part==='person'?state.ends[2]:state.ends[3];
let activeRegion=0;
const currentRegion=()=>activeRegion?state.regions.find(r=>r.id===activeRegion):null;
const curveOwner=()=>currentRegion()||state;
const pointsKey=()=>part==='person'?'curve':'solidCurve';
const pts=()=>curveOwner()[pointsKey()];
const regionIds=plane();
const editablePixel=i=>seg[i]===Number(part==='solid')&&regionIds[i]===activeRegion;
const hiddenPixel=i=>state.regionMap?.[i]&&!regionIds[i];
const locallyFixed=i=>state.local?.[i]&&!hiddenPixel(i)&&(state.local[i]>localOffset)===!!seg[i];
const codeOf=(l)=>l<=state.ends[0]?0:l<=state.ends[1]?1:l<=state.ends[2]?2:3;
async function unpack(str){
 const bin=Uint8Array.from(atob(str),c=>c.charCodeAt(0));
 return new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
}
function analyze(pixels){
 sourcePix=pixels;
 const freq=new Uint32Array(360),sat=new Uint32Array(256);
 for(let i=0,j=0;i<area;i++,j+=3){
  const r=pixels[j],g=pixels[j+1],b=pixels[j+2],mx=Math.max(r,g,b),mn=Math.min(r,g,b),c=mx-mn;
  gray[i]=(19595*r+38470*g+7471*b+32768)>>16;chroma[i]=c;
  const a=c===0?0:mx===r?(g-b)/c:mx===g?2+(b-r)/c:4+(r-g)/c;
  const h=Math.floor((a*60+360)%360);hues[i]=h;
  if(c>40){freq[h]++;sat[c]++}
  const p=i*4;original.data[p]=r;original.data[p+1]=g;original.data[p+2]=b;original.data[p+3]=255;
 }
 // Muted swatches can be the only non-gray color in a six-tone print.
 chromaFloor=freq.some(Boolean)?40:18;
 if(chromaFloor<40)for(let i=0;i<area;i++){
  if(chroma[i]>chromaFloor){freq[hues[i]]++;sat[chroma[i]]++}
 }
 firstHue=freq.indexOf(Math.max(...freq));baseChroma=medianBin(sat);
}
function medianBin(a){
 const half=a.reduce((s,x)=>s+x,0)/2;
 if(!half)return 255;
 let n=0;for(let i=0;i<a.length;i++){n+=a[i];if(n>=half)return i}return 255;
}
function estimateChroma(){
 const a=new Uint32Array(256);
 for(let i=0;i<area;i++){
  let d=Math.abs(hues[i]-state.hue);
  if(chroma[i]>chromaFloor && (d<=state.tolerance||d>=360-state.tolerance))a[chroma[i]]++;
 }
 baseChroma=medianBin(a);
}
function paintPath(s){
 painter.fillStyle=painter.strokeStyle=s.mode==='add'?'#ff0000':'#0000ff';
 painter.lineCap=painter.lineJoin='round';painter.lineWidth=s.size;
 painter.beginPath();painter.arc(s.path[0][0],s.path[0][1],s.size/2,0,Math.PI*2);painter.fill();
 if(s.path.length>1){painter.beginPath();for(const [x,y] of s.path)painter.lineTo(x,y);painter.stroke()}
}
function rebuildPaint(){
 painter.clearRect(0,0,N,N);state.paint.forEach(paintPath);
 strokes=state.paint.length?painter.getImageData(0,0,N,N).data:null;
}
function separate(){
 const t=state.threshold*baseChroma/100,h=state.hue,tol=state.tolerance;
 histogram.fill(0);accentHistogram.fill(0);maskCount=0;
 hueBins.fill(0);chromaBins.fill(0);
 const enabled=new Uint8Array(256),solid=new Uint8Array(256);
 for(const r of state.regions)if(r.visible){enabled[r.id]=r.id;solid[r.id]=Number(r.part==='solid')}
 for(let i=0;i<area;i++){
  const delta=Math.abs(hues[i]-h),p=i*4;
  const id=regionIds[i]=state.regionMap?enabled[state.regionMap[i]]:0;
  const distance=Math.min(delta,360-delta),fixed=id||(strokes&&strokes[p+3]>=128);
  const flag=id?solid[id]:fixed?strokes[p]>strokes[p+2]:chroma[i]>t&&distance<=tol;
  if(!fixed){
   if(chroma[i]>t)hueBins[distance]++;
   if(distance<=tol&&chroma[i])chromaBins[Math.min(100,Math.ceil(chroma[i]*100/baseChroma))]++;
  }
  seg[i]=Number(flag); maskCount+=seg[i];(flag?accentHistogram:histogram)[gray[i]]++;
 }
 maskBars('tolerance',hueBins);maskBars('threshold',chromaBins);
}
function makeLUT(points,start,last){
 const table=new Uint16Array(256);let j=0;
 for(let i=0;i<256;i++){
  while(j<points.length-2&&points[j+1][0]<i)j++;
  const a=points[j],b=points[j+1],k=(i-a[0])/(b[0]-a[0]);
  table[i]=Math.round(start+(a[1]+(b[1]-a[1])*k)*(last-start));
 }
 return table;
}
// 0 follows the curve. Local layers 1–40 belong to the person, 41–60
// to the solid palette. Ignore a layer if the pixel has been reclassified.
const localOffset=40;
function calculate(){
 const [k,g,w,r]=state.ends,base=state.base*100;
 const f=makeLUT(state.curve,base+80,base+80*w),s=makeLUT(state.solidCurve,base+80*(w+1),maxZ());
 const regionLUT=[];
 for(const r of state.regions)if(r.visible)regionLUT[r.id]=r.part==='solid'
  ?makeLUT(r.solidCurve,base+80*(w+1),maxZ()):makeLUT(r.curve,base+80,base+80*w);
 grayRisk=matching=0;let highest=0;
 for(let i=0;i<area;i++){
  const override=state.local?.[i]||0;
  const table=regionIds[i]?regionLUT[regionIds[i]]:seg[i]?s:f;
  let z=table[gray[i]];
  if(override&&locallyFixed(i)){
   z=base+80*(seg[i]?w+Math.min(override-localOffset,r):Math.min(override,w));
  }
  zmap[i]=z;
  highest=Math.max(highest,z);
  const l=Math.floor((z-base+40)/80);
  if(l===k+1)grayRisk++;
  if(demo&&Math.floor((refZ[i]-1200+40)/80)===l)matching++;
 }
 if(view==='model')slices.sync(highest);
 $('risk').querySelector('span').textContent='单层灰 '+(grayRisk/area*100).toFixed(2)+'%';
 $('dims').textContent='60 × 60 × '+(highest/1000).toFixed(highest%10?3:2)+' mm';
 $('count').textContent='共 '+(state.base-1+Math.round((highest-base)/80))+' 层';
 $('total').textContent='最高 '+(highest/1000).toFixed(highest%10?3:2)+' mm';
}
function mix(a,b,t){return a.map((v,i)=>Math.round(v+(b[i]-v)*clamp(t,0,1)))}
function toneColors(ref){
 const [k,g,w,r]=ref?endDefaults:state.ends, colors=(ref?colorDefaults:state.codes).map(c=>RGB(palette(c).hex));
 const dark=colors[0].map(v=>Math.max(14,v)),white=colors[2].map(v=>Math.min(249,v));
 const table=[dark];
 for(let l=1;l<=w+r;l++){
  if(l<=k)table.push(dark);
  else if(l<=g)table.push(mix(dark,colors[1],(l-k)/(g-k)));
  else if(l<=w)table.push(mix(colors[1],white,(l-g)/(w-g)));
  else table.push(mix(white,colors[3],(l-w)/r));
 }
 return table;
}
function paintBuffer(buffer,z,ref=false){
 const lut=toneColors(ref),base=ref?1200:state.base*100;
 for(let i=0,j=0;i<area;i++,j+=4){
  const c=lut[Math.floor((z[i]-base+40)/80)];
  buffer[j]=c[0];buffer[j+1]=c[1];buffer[j+2]=c[2];buffer[j+3]=255;
 }
}
let dirtyMask=false,dirtyHeight=false,frame=0;
function drawPreview(){
 frame=0;
 if(dirtyMask){separate();drawHistogram();dirtyMask=false}
 if(dirtyHeight){calculate();dirtyHeight=false}
 if(view==='mask')paintMask(imageOut.data);
 else if(view!=='original')paintBuffer(imageOut.data,zmap);
 if(riskView&&view==='flat'){
  const start=state.base*100+state.ends[0]*80+40;
  for(let i=0;i<area;i++)if(zmap[i]>=start&&zmap[i]<start+80){
   const j=i*4;imageOut.data[j]=255;imageOut.data[j+1]=182;imageOut.data[j+2]=0;
  }
 }
 $('surface').getContext('2d').putImageData(view==='original'?original:imageOut,0,0);
 if(view==='model')relief.update(imageOut,zmap);
 $('info').innerHTML='<i class="led"></i>'+(compare&&demo?'同层 '+(matching/area*100).toFixed(2)+'%':view==='mask'?'纯色 '+(maskCount/area*100).toFixed(2)+'%':view==='model'?'拖动旋转 · 滚轮缩放':'实时预览');
}
function render(mask=false){
 dirtyMask||=mask;dirtyHeight=true;
 if(!frame)frame=requestAnimationFrame(drawPreview);
}
function flush(){if(frame){cancelAnimationFrame(frame);drawPreview()}}
