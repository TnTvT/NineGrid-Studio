/* Portable JSON project with the working raster for imported images. */
function validProject(p){
 const s=p.settings,isInt=(n,lo,hi)=>Number.isInteger(n)&&n>=lo&&n<=hi;
 const checkCurve=points=>Array.isArray(points)&&points.length>=2&&points.length<=maxCurvePoints&&
  points[0][0]===0&&points.at(-1)[0]===255&&points.every(([x,y],i)=>Number.isFinite(x)&&Number.isFinite(y)&&
  x>=0&&x<=255&&y>=0&&y<=1.0000001&&(!i||x>points[i-1][0]));
 const grid=v=>typeof v==='string'&&v.length===4*Math.ceil(area/3);
 if(p.format==='NineGrid/3'){
  if(!grid(p.regionMap)||(p.local!=null&&!grid(p.local))||!Array.isArray(s.regions)||s.regions.length>255)return false;
  const ids=new Set();
  for(const r of s.regions){
   if(!isInt(r.id,1,255)||ids.has(r.id)||typeof r.name!=='string'||r.name.length>24||
     !['person','solid'].includes(r.part)||typeof r.visible!=='boolean'||typeof r.locked!=='boolean'||
     !checkCurve(r.curve)||!checkCurve(r.solidCurve))return false;
   ids.add(r.id);
  }
 }
 return (p.format==='NineGrid/1'||(p.format==='NineGrid/2'&&grid(p.local))||p.format==='NineGrid/3')&&
  typeof p.title==='string'&&p.title.length<=200&&
  Array.isArray(s.ends)&&s.ends.length===4&&isInt(s.ends[0],1,37)&&isInt(s.ends[1],s.ends[0]+2,39)&&
  isInt(s.ends[2],s.ends[1]+1,40)&&isInt(s.ends[3],1,20)&&isInt(s.base,2,50)&&
  isInt(s.hue,0,359)&&isInt(s.threshold,0,100)&&isInt(s.tolerance,0,180)&&
  Array.isArray(s.codes)&&s.codes.length===4&&s.codes.every(c=>palette(c))&&
  checkCurve(s.curve)&&checkCurve(s.solidCurve)&&Array.isArray(s.paint)&&
  s.paint.every(st=>['add','erase'].includes(st.mode)&&isInt(st.size,2,120)&&Array.isArray(st.path)&&
   st.path.length&&st.path.every(([x,y])=>Number.isFinite(x)&&Number.isFinite(y)));
}
function encodeBytes(bytes){
 let raw='';
 for(let i=0;i<bytes.length;i+=16384)raw+=String.fromCharCode(...bytes.subarray(i,i+16384));
 return btoa(raw);
}
function saveProject(){
 const title=$('title').textContent;
 const {local,regionMap,...settings}=state;
 const data={format:'NineGrid/1',title,settings,pixels:demo?null:encodeBytes(sourcePix)};
 if(local?.some(Boolean)){data.format='NineGrid/2';data.local=encodeBytes(local)}
 if(regionMap){data.format='NineGrid/3';data.regionMap=encodeBytes(regionMap)}
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/octet-stream'}));
 a.download=title+'.ninegrid';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
 toast('已下载 .ninegrid 文件，点「打开工程」可继续编辑');
}
async function openProject(file){
 try{
  if(file.size>32*1024*1024)throw Error();
  const p=JSON.parse(await file.text());
  if(!validProject(p))throw Error();
  const local=p.format!=='NineGrid/1'&&p.local?Uint8Array.from(atob(p.local),c=>c.charCodeAt(0)):null;
  if(local&&(local.length!==area||local.some(v=>v>localOffset+20)))throw Error();
  p.settings.local=local;
  p.settings.regionMap=null;
  if(p.format==='NineGrid/3'){
   const map=Uint8Array.from(atob(p.regionMap),c=>c.charCodeAt(0)),ids=new Set(p.settings.regions.map(r=>r.id));
   if(map.length!==area||map.some(id=>id&&!ids.has(id)))throw Error();
   p.settings.regionMap=map;
  }else p.settings.regions=[];
  const raster=p.pixels===null?demoPixels:Uint8Array.from(atob(p.pixels),c=>c.charCodeAt(0));
  if(raster.length!==area*3)throw Error();
  loadArtwork(raster,p.title,p.pixels===null,p.settings);toast('已载入工程');
 }catch{toast('工程数据不完整或版本不兼容')}
}
