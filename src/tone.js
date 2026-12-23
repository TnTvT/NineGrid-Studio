// Each gesture is evaluated against the curve at pick time, so changing the
// range or dragging back and forth never accumulates intermediate edits.
let toneEdit=null;
const toneBar=$('toneBar'),toneRange=$('toneRange'),toneScope=$('toneScope');
const toneMask=$('toneMask'),toneHighlight=$('toneHighlight');
const connectedSwitch=$('toneConnected'),onlyConnected=()=>connectedSwitch.ariaChecked==='true';
let maskImage,maskTimer;
function showToneMask(){
 clearTimeout(maskTimer);
 toneMask.hidden=!toneEdit||toneHighlight.ariaChecked!=='true'||toneEdit.sliding;
}
function peekTone(){
 clearTimeout(maskTimer);
 toneMask.hidden=true;
 if(toneEdit&&!toneEdit.sliding&&toneHighlight.ariaChecked==='true')maskTimer=setTimeout(showToneMask,850);
}
// Flood only eligible neighbors of the clicked pixel. The queue is shared
// across selections and each pixel is added at most once.
let floodQueue;
function toneSelection(t,lo,hi){
 const connected=onlyConnected();
 if(t.lo===lo&&t.hi===hi&&t.connected===connected)return false;
 t.lo=lo;t.hi=hi;t.connected=connected;
 const region=Number(t.offset>0),mask=t.mask=plane();
 const matches=i=>seg[i]===region&&regionIds[i]===activeRegion&&(!connected||!hiddenPixel(i))&&gray[i]>=lo&&gray[i]<=hi;
 if(!connected){
  for(let i=0;i<area;i++)mask[i]=Number(matches(i));
 }else{
  floodQueue??=new Uint32Array(area);
  let head=0,tail=0;
  const visit=i=>{
   if(!mask[i]&&matches(i)){mask[i]=1;floodQueue[tail++]=i}
  };
  visit(t.y*N+t.x);
  while(head<tail){
   const i=floodQueue[head++],x=i%N;
   if(x>0)visit(i-1);
   if(x<N-1)visit(i+1);
   if(i>=N)visit(i-N);
   if(i<area-N)visit(i+N);
  }
 }
 return true;
}
function updateToneMask(t,lo,hi){
 if(!toneSelection(t,lo,hi))return;
 // Use the same inclusive input range and segmentation as the edited curve.
 // This separate canvas never enters the preview raster or the exported mesh.
 maskImage??=new ImageData(N,N);
 const buf=maskImage.data;
 const [r,g,b]=RGB(palette(state.codes[codeOf(t.offset+t.initial)]).hex);
 const mark=g-r>45&&b-r>25?[255,72,164]:[14,226,230];
 let pixels=0,hasLocal=false;
 for(let i=0,j=0;i<area;i++,j+=4){
  if(t.mask[i]){
   const layer=t.originalLocal?.[i];
   if(layer&&(layer>localOffset)===!!t.offset)hasLocal=true;
   buf[j]=mark[0];buf[j+1]=mark[1];buf[j+2]=mark[2];buf[j+3]=211;pixels++;
  }else{
   buf[j]=9;buf[j+1]=20;buf[j+2]=33;buf[j+3]=42;
  }
 }
 $('toneClear').hidden=!hasLocal;
 toneMask.getContext('2d').putImageData(maskImage,0,0);
 const label=$('toneArea'),pct=pixels*100/area;
 label.style.setProperty('--mark-color','rgb('+mark.join(',')+')');
 const range=lo===0&&hi===255?'全部灰度':'灰度 '+lo+(lo===hi?'':'–'+hi);
 label.textContent=range+' · 占全图 '+(pct<.01?'<0.01':pct.toFixed(2))+'%';
 label.title='选中 '+pixels.toLocaleString('zh-CN')+' 个像素';
 showToneMask();
}
function positionTone(){
 if(!toneEdit)return;
 const box=$('workspace').getBoundingClientRect(),r=art.getBoundingClientRect();
 const x=r.left-box.left+(toneEdit.x+.5)*r.width/N,y=r.top-box.top+(toneEdit.y+.5)*r.height/N;
 if(x<0||y<0||x>box.width||y>box.height){closeTone();return}
 const pin=$('tonePin'),w=toneBar.offsetWidth,h=toneBar.offsetHeight;
 pin.style.left=x+'px';pin.style.top=y+'px';
 // Prefer the side with more space to keep the selected feature visible.
 const left=x>w+24,right=x+w+24<box.width;
 const side=left&&(!right||x<box.width/2)?x-w-16:right?x+16:null;
 const top=side===null?(y+h+24<box.height?y+16:y-h-16):y-h/2;
 toneBar.style.left=clamp(toneEdit.left??side??x-w/2,8,box.width-w-8)+'px';
 toneBar.style.top=clamp(toneEdit.top??top,8,box.height-h-8)+'px';
}
function toneBounds(t,scope){
 if(scope==='all')return [0,255];
 if(scope==='band'){
  let a=t.g,b=t.g;
  const band=Math.round(t.lut[t.g]/80);
  const same=i=>Math.round(t.lut[i]/80)===band;
  while(a>0&&same(a-1))a--;
  while(b<255&&same(b+1))b++;
  return [a,b];
 }
 return [Math.max(0,t.g-Number(scope)),Math.min(255,t.g+Number(scope))];
}
function toneCurve(points,lo,hi,g,y){
 if(lo===0&&hi===255)return [[0,y],[255,y]];
 // Anchor the interpolation at the immediately adjacent gray values.
 const sample=x=>{
  const j=points.findIndex(p=>p[0]>=x);
  if(points[j][0]===x)return points[j][1];
  const a=points[j-1],b=points[j];
  return a[1]+(b[1]-a[1])*((x-a[0])/(b[0]-a[0]));
 };
 const result=points.filter(p=>p[0]<lo-1);
 if(lo>0)result.push([lo-1,sample(lo-1)]);
 for(const x of new Set([lo,g,hi]))result.push([x,y]);
 if(hi<255)result.push([hi+1,sample(hi+1)]);
 return result.concat(points.filter(p=>p[0]>hi+1));
}
function toneLabel(){
 const t=toneEdit,l=+toneRange.value,global=t.offset+l,material=palette(state.codes[codeOf(global)]);
 const color=t.colors[l-1],name=material.name;
 $('toneTo').style.background=color;
 $('toneName').textContent=name;
 $('toneName').title=material.series+' · '+name+' '+material.code;
 toneRange.style.setProperty('--tone',color);
 $('tonePin').style.background=color;
 const risk=global===state.ends[0]+1,level=$('toneLevel');
 level.classList.toggle('warn',risk);
 level.textContent=(risk?'单层灰 · ':'')+'第 '+l+' / '+t.count+' 层';
 level.title='浮雕第 '+global+' 层 · '+((state.base*100+80*global)/1000).toFixed(2)+' mm';
 toneRange.setAttribute('aria-valuetext',name+' '+level.textContent);
 const [lo,hi]=toneBounds(t,toneScope.value);
 toneScope.title='当前色盘内，原图灰度 '+lo+'–'+hi;
 updateToneMask(t,lo,hi);
}
function openTone(x,y){
 if(view!=='flat'||riskView)setView('flat');
 flush();
 const i=y*N+x,g=gray[i],solid=!!seg[i];
 if(hiddenPixel(i)){toast('请先在区域管理中启用此区域');return}
 const zone=state.regions.find(r=>r.id===regionIds[i]);
 if(zone?.locked){toast('「'+zone.name+'」已锁定，请先在区域管理中解锁');return}
 activeRegion=regionIds[i];
 part=solid?'solid':'person';
 const offset=solid?state.ends[2]:0,count=partCount();
 const initial=Math.round((zmap[i]-state.base*100)/80)-offset;
 const colors=toneColors(false).slice(offset+1,offset+1+count).map(rgb=>'rgb('+rgb.join(',')+')');
 const distance=pts().map(p=>Math.abs(p[0]-g));
 selected=distance.indexOf(Math.min(...distance));showCurve();
 toneEdit={x,y,g,offset,count,initial,colors,selected,points:pts(),preset:curveOwner()[curveKey()],originalLocal:state.local,
  key:solid?'solidCurve':'curve',lut:makeLUT(pts(),80,80*count),history:null};
 $('pixel').hidden=true;
 $('toneSource').textContent=(zone?.name||(solid?'纯色':'人物'))+' · 灰度 '+g;
 $('toneRegion').hidden=!!zone;
 $('toneFrom').style.background='rgb('+sourcePix.slice(i*3,i*3+3).join(',')+')';
 toneScope.options[0].hidden=toneScope.options[0].disabled=!solid;
 toneScope.value=solid?'all':'3';
 toneRange.max=count;toneRange.value=initial;toneRange.disabled=toneScope.disabled=count===1;
 $('toneScale').innerHTML=colors.map(c=>'<span style="background:'+c+'"></span>').join('');
 // The slider thumb travels from 10.5px to width - 10.5px. Put each
 // boundary halfway between the two neighboring thumb positions.
 $('toneScale').style.setProperty('--steps',Math.max(1,count-1));
 toneBar.hidden=$('tonePin').hidden=false;
 toneLabel();positionTone();
 if(count===1)toast('当前只有一层纯色，可在耗材分层中增加层数');
 else toneRange.focus({preventScroll:true});
}
function applyLocal(t,level){
 if(!level&&!t.originalLocal)return null;
 const result=t.originalLocal?.slice()??plane();
 const encoded=level?(t.offset?localOffset:0)+level:0;
 for(let i=0;i<area;i++){
   if(t.mask[i]&&(!state.regionMap||state.regionMap[i]===activeRegion)&&
      (encoded||(result[i]>localOffset)===!!t.offset))result[i]=encoded;
 }
 return result;
}
function adjustTone(clear=false){
 const t=toneEdit;if(!t||(!clear&&t.count===1))return;
 const [lo,hi]=toneBounds(t,toneScope.value);
 const globalEdit=!onlyConnected()&&!clear;
 const points=globalEdit?toneCurve(t.points,lo,hi,t.g,(+toneRange.value-1)/(t.count-1)):t.points;
 if(points.length>maxCurvePoints){
  toneRange.value=t.level??t.initial;toneScope.value=t.scope??(t.offset?'all':'3');
  connectedSwitch.ariaChecked=String(t.connected);
  toast('曲线最多 '+maxCurvePoints+' 个控制点，请先删除多余的点');return;
 }
 if(!t.history){
  t.history={undo:undoStack.slice(),redo:redoStack.slice()};
  save();
 }else scheduleDraft();
 t.level=+toneRange.value;t.scope=toneScope.value;
 toneLabel();
 // Always rebuild from the pre-gesture state. Changing scope after dragging
 // must restore both the old global curve and any now-excluded pixels.
 state.local=applyLocal(t,t.connected&&!clear?t.level:0);
 curveOwner()[t.key]=points;curveOwner()[curveKey()]=globalEdit?'自定义':t.preset;
 selected=globalEdit?Math.max(0,points.findIndex(p=>p[0]===t.g)):t.selected;
 drawNodes();render();
}
function closeTone(cancel=false){
 const t=toneEdit;if(!t)return;
 toneEdit=null;toneBar.hidden=$('tonePin').hidden=true;
 showToneMask();
 if(cancel&&t.history){
  scheduleDraft();
  state.local=t.originalLocal;
  curveOwner()[t.key]=t.points;curveOwner()[curveKey()]=t.preset;selected=t.selected;
  undoStack.splice(0,undoStack.length,...t.history.undo);
  redoStack.splice(0,redoStack.length,...t.history.redo);
  updateHistory();drawNodes();render();
 }
}
function setupTone(){
 connectedSwitch.onclick=()=>{
  connectedSwitch.ariaChecked=String(!onlyConnected());
  if(toneEdit.history)adjustTone();else toneLabel();
 };
 $('toneClear').onclick=()=>{adjustTone(true);closeTone()};
 toneHighlight.onclick=()=>{
  toneHighlight.ariaChecked=toneHighlight.ariaChecked==='true'?'false':'true';
  showToneMask();
 };
 toneRange.onpointerdown=e=>{
  if(e.button!==0)return;
  toneEdit.sliding=true;toneEdit.sliderPointer=e.pointerId;peekTone();
 };
 const endSlide=e=>{
  if(toneEdit?.sliderPointer!==e.pointerId)return;
  toneEdit.sliding=false;delete toneEdit.sliderPointer;peekTone();
 };
 window.addEventListener('pointerup',endSlide,true);
 window.addEventListener('pointercancel',endSlide,true);
 toneRange.oninput=()=>{adjustTone();peekTone()};
 const header=$('toneHeader');
 header.onpointerdown=e=>{
  if(e.button!==0||e.target.closest('button'))return;
  e.preventDefault();
  header.setPointerCapture(e.pointerId);
  toneEdit.drag={x:e.clientX-toneBar.offsetLeft,y:e.clientY-toneBar.offsetTop};
 };
 header.onpointermove=e=>{
  if(!toneEdit?.drag||!header.hasPointerCapture(e.pointerId))return;
  toneEdit.left=e.clientX-toneEdit.drag.x;toneEdit.top=e.clientY-toneEdit.drag.y;
  positionTone();
 };
 header.onlostpointercapture=()=>{if(toneEdit)delete toneEdit.drag};
 toneScope.onchange=()=>toneEdit.history?adjustTone():toneLabel();
 $('toneDone').onclick=()=>closeTone();
 $('toneCancel').onclick=()=>closeTone(true);
 const outside=e=>{if(toneEdit&&!toneBar.contains(e.target))closeTone()};
 document.addEventListener('pointerdown',outside,true);
 document.addEventListener('focusin',outside,true);
 document.addEventListener('keydown',e=>{
  if(!toneEdit)return;
  const k=e.key.toLowerCase(),ctrl=e.ctrlKey||e.metaKey;
  if(ctrl&&['z','y','s'].includes(k)){
   closeTone();e.preventDefault();e.stopPropagation();
   $(k==='s'?'saveProject':e.shiftKey||k==='y'?'redo':'undo').click();
  }else if(k==='escape'||(k==='enter'&&e.target===toneRange)){
   e.preventDefault();e.stopPropagation();closeTone(k==='escape');
  }
 },true);
}
