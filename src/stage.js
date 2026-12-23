const vp=$('viewport'),art=$('art'),modelWrap=$('modelWrap');
let gesture=null;
function layout(){
 const w=vp.clientWidth,h=vp.clientHeight,small=w<520;
 const space=w<400?105:small?125:185;
 const fit=Math.max(120,Math.min(w-space,h-(small?152:h<710?184:206)));
 displaySize=Math.round(view==='model'&&paths.active?Math.max(95,Math.min(w-90,h-($('slicePanel').offsetHeight+100))):fit);
 const shift=view==='model'?0:small?15:0;
 for(const el of [art,modelWrap]){
  const dim=(el===art||paths.active?1:1.33)*displaySize*zoom;
  el.style.width=el.style.height=dim+'px';
  const lift=view==='model'?(paths.active?$('slicePanel').offsetHeight/2-20:42):6;
  el.style.transform='translate(-50%,-50%) translate('+(dx+shift)+'px,'+(dy-lift)+'px)';
 }
 $('scale').textContent=Math.round(zoom*100)+'%';
 $('measureX').hidden=$('measureY').hidden=zoom>1.05||compare;
 $('art').classList.toggle('grid',grid);
 $('grid').classList.toggle('active',grid);
 positionTone();
 if(view==='model')relief.update(imageOut,zmap);
}
function fitView(){dx=dy=0;zoom=1;relief.reset();layout()}
function zoomBy(f,x=0,y=0){
 const z=clamp(zoom*f,.35,6),k=z/zoom;
 dx=(dx-x)*k+x;dy=(dy-y)*k+y;zoom=z;layout();
}
function comparison(){
 $('reference').hidden=$('split').hidden=$('compareTags').hidden=!compare;
 $('split').style.left=split+'%';
 $('reference').style.clipPath='inset(0 '+(100-split)+'% 0 0)';
 $('compare').classList.toggle('active',compare);$('compare').setAttribute('aria-pressed',compare);
 $('leftTag').textContent=demo?'优化原版':'原图';layout();
}
function setView(v){
 if(v!=='model'&&paths.active)slices.leavePaths();
 closeTone();
 endMaskPreview();
 $('maskLegend').hidden=v!=='mask';
 if(v!==view&&[v,view].includes('model')){zoom=1;dx=dy=0}
 view=v;compare=false;riskView=false;$('risk').classList.remove('active');$('risk').setAttribute('aria-pressed','false');
 art.hidden=v==='model';modelWrap.style.display=v==='model'?'block':'none';
 $('workspace').classList.toggle('modelView',v==='model');
 $('slicePanel').hidden=v!=='model';$('pixel').hidden=true;
 for(const b of all('[data-view]')){
  const chosen=b.dataset.view===v;b.classList.toggle('active',chosen);b.setAttribute('aria-pressed',chosen)
 }
 if(v==='model'||v==='original')tool='inspect';
 comparison();toolStyle();render();
 if(v==='model')flush();
}
function toolStyle(){
 stopRegionPick();
 for(const b of all('[data-tool]')){
  b.classList.toggle('active',tool===b.dataset.tool);
  b.setAttribute('aria-pressed',tool===b.dataset.tool);
 }
 const painting=['add','erase'].includes(tool);
 vp.style.cursor=view==='model'||tool==='pan'?'grab':tool==='pick'?'crosshair':painting?'crosshair':'default';
 $('brushCursor').hidden=true;
 const hint=$('toolHint');hint.hidden=!painting&&tool!=='pick';
 if(painting){
  hint.innerHTML=(tool==='add'?'添加纯色':'还原人物')+'<input aria-label="笔刷大小" type="range" min="2" max="120" value="'+brush+'"><span>'+brush+' px</span>';
  const b=hint.querySelector('input');slider(b);
  b.oninput=()=>{brush=+b.value;slider(b);hint.querySelector('span').textContent=brush+' px'};
 }else hint.textContent='点击图片上的纯色区域取样';
}
function setTool(t){
 closeTone();
 if(['pick','erase','add'].includes(t)){
  setView(t==='pick'?'original':'mask');
 }
 tool=t;toolStyle();
}
function point(e){
 const r=art.getBoundingClientRect();
 return [Math.floor((e.clientX-r.left)*N/r.width),Math.floor((e.clientY-r.top)*N/r.height)];
}
function inspect(x,y){
 const i=y*N+x;
 if(view==='mask'){
  $('pixel').hidden=false;
  $('pixel').textContent=(seg[i]?'已选 · 纯色':'未选 · 人物')+'　灰度 '+gray[i]+' · 色相 '+hues[i]+'°';
  return;
 }
 const z=zmap[i],l=Math.round((z-state.base*100)/80);
 $('pixel').hidden=false;
 $('pixel').textContent='灰度 '+gray[i]+'  ·  '+palette(state.codes[codeOf(l)]).name+'  ·  第 '+l+' 层  ·  '+(z/1000).toFixed(3)+' mm'+(tool==='inspect'?'  ·  点击调色':'');
}
function setupStage(){
 setupTone();
 $('risk').onclick=()=>{
  if(view!=='flat'||compare)setView('flat');
  setTool('inspect');riskView=!riskView;
  $('risk').classList.toggle('active',riskView);$('risk').setAttribute('aria-pressed',riskView);
  if(riskView)toast('黄色标出只覆盖一层深灰的位置，按网格估算');
  render();
 };
 all('[data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view));
 all('[data-tool]').forEach(b=>b.onclick=()=>setTool(b.dataset.tool));
 $('grid').onclick=()=>{if(view==='model')setView('flat');grid=!grid;layout()};
 $('compare').onclick=()=>{
  if(view!=='flat'||riskView)setView('flat');setTool('inspect');compare=!compare;split=50;comparison();render();
 };
 $('split').querySelector('button').onkeydown=e=>{
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){split=clamp(split+(e.key==='ArrowLeft'?-3:3),2,98);comparison()}
 };
 $('plus').onclick=()=>zoomBy(1.25);$('minus').onclick=()=>zoomBy(.8);
 $('scale').onclick=$('fit').onclick=fitView;
 vp.addEventListener('wheel',e=>{
  e.preventDefault();const b=vp.getBoundingClientRect();
  const lift=paths.active?$('slicePanel').offsetHeight/2-20:0;
  zoomBy(Math.exp(-e.deltaY*.0015),e.clientX-b.left-b.width/2,e.clientY-b.top-b.height/2+lift)
 },{passive:false});
 vp.onpointerdown=e=>{
  if(gesture||e.button>1)return;
  const [x,y]=point(e);
  const onArt=x>=0&&x<N&&y>=0&&y<N;
  let mode=tool;
  if(e.target.closest('#split'))mode='split';
  else if(tool==='pan'||e.button===1||e.shiftKey)mode='pan';
  else if(view==='model')mode=paths.active?'pan':'rotate';
  else if(!onArt)mode='pan';
  else if(tool==='pick'){
   const i=y*N+x;
   if(chroma[i]<10){toast('这里接近灰色，请点击彩色区域');return}
   save();state.hue=hues[i];estimateChroma();syncMask();setView('mask');setTool('inspect');render(true);return
  }else if(tool==='inspect'){
   if(compare&&x/N*100<split){toast('左侧为参考图，请在右侧调整颜色');return}
   if(creatingRegion){
    if(state.regionMap?.[y*N+x]){toast('此处已有区域，请点其他位置或按 Esc 取消');return}
    connectedSwitch.ariaChecked='true';toolStyle();
   }
   e.preventDefault();openTone(x,y);
   return;
  }
  gesture={mode,x:e.clientX,y:e.clientY};
  vp.setPointerCapture(e.pointerId);
  if(mode==='add'||mode==='erase'){
   save();const stroke={mode,size:brush,path:[[x,y]]};state.paint.push(stroke);
   paintPath(stroke);strokes=painter.getImageData(0,0,N,N).data;render(true);syncMask();
  }
 };
 vp.onpointermove=e=>{
  const [x,y]=point(e),over=x>=0&&x<N&&y>=0&&y<N&&view!=='model';
  const cur=$('brushCursor'),painting=['add','erase'].includes(tool);
  cur.hidden=!(over&&painting);
  if(!cur.hidden){
   const r=vp.getBoundingClientRect();
   cur.style.width=cur.style.height=(brush*art.getBoundingClientRect().width/N)+'px';
   cur.style.left=e.clientX-r.left+'px';cur.style.top=e.clientY-r.top+'px';
  }
  if(over&&!gesture&&!compare&&!toneEdit)inspect(x,y);else $('pixel').hidden=true;
  if(!gesture)return;
  const deltaX=e.clientX-gesture.x,deltaY=e.clientY-gesture.y;
  gesture.x=e.clientX;gesture.y=e.clientY;
  if(gesture.mode==='split'){split=clamp(x/N*100,2,98);comparison()}
  else if(gesture.mode==='pan'){dx+=deltaX;dy+=deltaY;layout()}
  else if(gesture.mode==='rotate')relief.rotate(deltaX,deltaY);
  else{
   const stroke=state.paint.at(-1),p=[x,y];
   paintPath({...stroke,path:[stroke.path.at(-1),p]});stroke.path.push(p);
   strokes=painter.getImageData(0,0,N,N).data;render(true);
  }
 };
 vp.onlostpointercapture=()=>gesture=null;
 vp.onpointerleave=()=>{$('pixel').hidden=$('brushCursor').hidden=true};
 $('model').onkeydown=e=>{
  if(!paths.active&&e.key.startsWith('Arrow')){
   e.preventDefault();relief.rotate(10*((e.key==='ArrowRight')-(e.key==='ArrowLeft')),10*((e.key==='ArrowDown')-(e.key==='ArrowUp')));
  }
 };
 new ResizeObserver(layout).observe(vp);
}
