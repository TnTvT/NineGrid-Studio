// View-only selection feedback. The original binary seg array remains the
// sole input to the height map. Neither outlines nor change markers print.
const hueBins=new Uint32Array(181),chromaBins=new Uint32Array(101);
let maskDrag=null,deltaTimer=0,heldMaskKey='',monoMask=false;
function maskBars(id,bins){
 const canvas=$(id+'Bins'),ctx=canvas.getContext('2d'),height=canvas.height;
 const scale=height/Math.max(1,Math.log1p(Math.max(...bins)));
 ctx.clearRect(0,0,bins.length,height);
 for(let i=0;i<bins.length;i++){
  if(!bins[i])continue;
  const inside=id==='tolerance'?i<=state.tolerance:i>state.threshold;
  ctx.fillStyle=inside?'#54b4a2':'#b3c0c7';
  ctx.fillRect(i,height,1,-Math.max(3,Math.round(scale*Math.log1p(bins[i]))));
 }
}
function endMaskPreview(){
 clearTimeout(deltaTimer);
 if(!maskDrag)return;
 maskDrag=null;$('maskDelta').hidden=true;
 if(view==='mask')render();
}
function releaseMask(){
 heldMaskKey='';
 clearTimeout(deltaTimer);
 if(maskDrag)deltaTimer=setTimeout(endMaskPreview,1500);
}
function setupMaskSliders(){
 for(const k of ['hue','tolerance','threshold']){
  const el=$(k);
  el.onpointerdown=()=>{endMaskPreview();heldMaskKey=k};
  el.onkeydown=e=>{
   const key=e.key.toLowerCase();
   if((e.ctrlKey||e.metaKey)&&['z','y','s'].includes(key)){
    e.preventDefault();endMaskPreview();
    $(key==='s'?'saveProject':key==='y'||e.shiftKey?'redo':'undo').click();
   }
  };
  el.oninput=()=>{
   clearTimeout(deltaTimer);
   if(!maskDrag||maskDrag.key!==k||maskDrag.released){
    flush();
    if(view!=='mask'){setView('mask');setTool('inspect')}
    maskDrag={key:k,before:seg.slice()};
    save();
   }
   state[k]=+el.value;
   if(k!=='threshold')estimateChroma();
   syncMask();render(true);
   if(heldMaskKey!==k)releaseMask();
  };
  el.onblur=()=>{if(maskDrag?.key===k)endMaskPreview()};
 }
 const finish=()=>{
  if(!heldMaskKey)return;
  if(maskDrag)maskDrag.released=true;
  releaseMask();
 };
 window.addEventListener('pointerup',finish,true);
 window.addEventListener('pointercancel',finish,true);
 window.addEventListener('blur',finish);
 document.addEventListener('pointerdown',e=>{
  if(maskDrag&&e.target.id!==maskDrag.key)endMaskPreview();
 },true);
 $('monoMask').onclick=()=>{
  monoMask=!monoMask;$('monoMask').setAttribute('aria-pressed',monoMask);render();
 };
}
function selectionStats(){
 $('maskLegend').hidden=view!=='mask';
 if(view!=='mask')return;
 $('maskOn').style.background=monoMask?'white':palette(state.codes[3]).hex;
 $('maskOff').style.background=monoMask?'black':'';
 $('selectedArea').textContent=(100*maskCount/area).toFixed(2)+'%';
 $('excludedArea').textContent=(100*(area-maskCount)/area).toFixed(2)+'%';
 $('maskLegend').title='选中 '+maskCount.toLocaleString('zh-CN')+' 像素，未选 '+(area-maskCount).toLocaleString('zh-CN')+' 像素';
}
function paintMask(buffer){
 const [r,g,b]=RGB(palette(state.codes[3]).hex);
 const rim=r*.299+g*.587+b*.114>155?26:255;
 const before=maskDrag?.before;
 let added=0,removed=0;
 for(let i=0,j=0;i<area;i++,j+=4){
  const x=i%N;
  if(monoMask){
   buffer[j]=buffer[j+1]=buffer[j+2]=seg[i]*255;
  }else if(seg[i]){
   buffer[j]=r;buffer[j+1]=g;buffer[j+2]=b;
  }else if((x>0&&seg[i-1])||(x<N-1&&seg[i+1])||(i>=N&&seg[i-N])||(i<area-N&&seg[i+N])){
   buffer[j]=buffer[j+1]=buffer[j+2]=rim;
  }else{
   // Preserve facial features while clearly marking the excluded region.
   const y=Math.floor(i/N),shade=20+gray[i]*.32+(((x+y)%18)<3?16:0);
   buffer[j]=shade;buffer[j+1]=shade+5;buffer[j+2]=shade+13;
  }
  buffer[j+3]=255;
  if(before&&before[i]!==seg[i]){if(seg[i])added++;else removed++}
 }
 selectionStats();
 if(!before)return;
 const badge=$('maskDelta'),key=maskDrag.key;
 const name={hue:'色相',tolerance:'容差',threshold:'阈值'}[key];
 const caption=name+' '+$(key+'Text').textContent;
 badge.hidden=false;
 badge.innerHTML=caption+(added||removed?
  '<span>新增 '+added.toLocaleString('zh-CN')+'</span><span class="lost">移出 '+removed.toLocaleString('zh-CN')+'</span>':
  '　选区未变');
 if(monoMask||!(added||removed))return;
 // Give tiny differences a two-pixel halo so they survive a zoomed-out view.
 const radius=added+removed<32000?clamp(Math.ceil(N/(displaySize*zoom)),1,4):0;
 for(let i=0;i<area;i++){
  if(before[i]===seg[i])continue;
  const add=seg[i],x=i%N;
  for(let row=i-radius*N;row<=i+radius*N;row+=N){
   if(row<0||row>=area)continue;
   const last=row+Math.min(radius,N-1-x);
   for(let p=row-Math.min(radius,x);p<=last;p++){
    if(p!==i&&before[p]!==seg[p])continue;
    const j=p*4;
    buffer[j]=add?23:255;buffer[j+1]=add?229:178;buffer[j+2]=add?234:38;
   }
  }
 }
}
