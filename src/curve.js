const curveEl=$('curve'),curveKey=()=>part==='person'?'preset':'solidPreset';
const curveX=x=>7+x/255*306,curveY=y=>135-128*y;
const presets=()=>part==='person'?DATA.curves:{'纯色置顶':[[0,1],[255,1]],'线性':[[0,0],[255,1]]};
function drawHistogram(){
 const bins=state.regions.length?regionHistogram():part==='person'?histogram:accentHistogram;
 let d='M7 135';
 for(let i=0;i<256;i++){
  const ht=Math.min(125,Math.log(1+bins[i])*9.8);
  d+=' L'+curveX(i)+' '+(135-ht);
 }
 $('hist').setAttribute('d',d+' L313 135 Z');
}
function drawNodes(){
 const points=pts(),last=points.length-1;
 selected=clamp(selected,0,last);
 $('curvePath').setAttribute('d',points.map(([x,y],i)=>(i?'L':'M')+curveX(x)+' '+curveY(y)).join(' '));
 $('nodes').innerHTML=points.map(([x,y],i)=>'<circle cx="'+curveX(x)+'" cy="'+curveY(y)+'" r="'+(i===selected?5:3.6)+'" class="'+(i===selected?'chosen':'')+'"/>').join('');
 const [x,y]=points[selected],l=1+y*(partCount()-1);
 $('inX').value=+x.toFixed(2);$('inX').disabled=selected===0||selected===last;
 $('removePt').disabled=$('inX').disabled;
 $('outY').max=partCount();$('outY').value=+l.toFixed(2);$('outY').disabled=partCount()===1;
 $('preset').value=curveOwner()[curveKey()];
 curveEl.setAttribute('aria-label','灰度曲线，第 '+(selected+1)+' 个控制点，灰度 '+Math.round(x)+'，输出第 '+l.toFixed(2)+' 层');
}
function showCurve(){
 syncRegions();
 for(const b of all('[data-part]')){const on=!activeRegion&&b.dataset.part===part;b.classList.toggle('active',on);b.setAttribute('aria-pressed',on)}
 $('preset').innerHTML=Object.keys(presets()).map(k=>'<option>'+k+'</option>').join('')+
  (part==='person'?smartModes.map(k=>'<option>'+k+'</option>').join(''):'')+'<option disabled>自定义</option>';
 drawNodes();drawHistogram();
}
function editPoint(x,y){
 const c=pts(),p=c[selected];
 if(selected!==0&&selected<c.length-1)p[0]=clamp(x,c[selected-1][0]+.05,c[selected+1][0]-.05);
 p[1]=clamp(y,0,1);
 curveOwner()[curveKey()]='自定义';drawNodes();render();
}
function deletePoint(){
 if(selected===0||selected===pts().length-1)return;
 save();pts().splice(selected--,1);curveOwner()[curveKey()]='自定义';drawNodes();render();
}
function applyPreset(p){
 const points=presets()[p]||smartChoices(regionHistogram()).find(opt=>opt.name===p)?.points;
 if(!points){drawNodes();toast('此区域没有可调整的灰度');return}
 save();curveOwner()[curveKey()]=p;
 curveOwner()[pointsKey()]=structuredClone(points);
 selected=0;showCurve();render();
 if(view!=='model')setView('flat');
}
function graphCoord(e){
 const r=curveEl.getBoundingClientRect();
 return [clamp(((e.clientX-r.left)/r.width*320-7)/306*255,0,255),clamp((135-(e.clientY-r.top)/r.height*142)/128,0,1)];
}
function setupCurve(){
 let lines='';
 for(let i=1;i<8;i++)lines+='<path stroke="#dfe6e9" stroke-width=".8" d="M'+40*i+' 0V142 M0 '+17.75*i+'H320"/>';
 $('chartGrid').innerHTML=lines+'<path stroke="#bac5c9" stroke-dasharray="4 4" d="M7 135 L313 7"/>';
 for(const b of all('[data-part]'))b.onclick=()=>{activeRegion=0;part=b.dataset.part;selected=0;showCurve()};
 $('preset').onchange=e=>applyPreset(e.target.value);
 $('removePt').onclick=deletePoint;
 $('resetCurve').onclick=()=>{
  const source=activeRegion?state:originalSettings;
  save();curveOwner()[pointsKey()]=structuredClone(source[pointsKey()]);curveOwner()[curveKey()]=source[curveKey()];
  selected=0;showCurve();render();
 };
 $('curveHelp').onclick=()=>dialog('编辑灰度曲线','<p>横轴是输入灰度（0–255），纵轴是当前色盘的输出层。背景直方图显示各灰度的像素分布。</p><p>单击空白处添加点，拖动调整。选中后可输入精确值，双击或按 Delete 删除。首尾点只能上下移动。</p><p>键盘用 [ 和 ] 选择点，方向键微调。纯色默认在最顶层，独立计算。</p><p>表面颜色按层数近似显示，实际透光与混色取决于耗材和打印条件。</p>');
 for(const id of ['inX','outY'])$(id).onchange=e=>{
  const n=e.target.valueAsNumber;if(!Number.isFinite(n))return drawNodes();
  save();const [x,y]=pts()[selected];
  editPoint(id==='inX'?n:x,id==='outY'?(n-1)/Math.max(1,partCount()-1):y);
 };
 let moving=false,saved=false;
 curveEl.onpointerdown=e=>{
  if(e.button!==0)return;
  const [x,y]=graphCoord(e),p=pts();
  const dist=p.map(a=>Math.hypot(curveX(x)-curveX(a[0]),curveY(y)-curveY(a[1])));
  const nearest=dist.indexOf(Math.min(...dist));
  saved=false;
  if(dist[nearest]<=10)selected=nearest;
  else{
   if(p.length>=maxCurvePoints){toast('最多添加 '+maxCurvePoints+' 个点');return}
   selected=p.findIndex(q=>q[0]>x);
   if(selected<=0||x-p[selected-1][0]<.1||p[selected][0]-x<.1)selected=p.findIndex(q=>Math.abs(q[0]-x)<.11);
   else{save();saved=true;p.splice(selected,0,[x,y]);editPoint(x,y)}
  }
  moving=true;curveEl.focus();curveEl.setPointerCapture(e.pointerId);drawNodes();
  if(view!=='model'&&view!=='flat')setView('flat');
 };
 curveEl.onpointermove=e=>{
  if(!moving)return;
  if(!saved){save();saved=true}
  const [x,y]=graphCoord(e);editPoint(x,y);
 };
 curveEl.onlostpointercapture=()=>moving=false;
 curveEl.ondblclick=deletePoint;
 curveEl.onkeydown=e=>{
  if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();deletePoint();return}
  if(e.key==='['||e.key===']'){selected+=e.key==='['?-1:1;drawNodes();return}
  if(!e.key.startsWith('Arrow'))return;
  e.preventDefault();save('arrow');const [x,y]=pts()[selected];
  editPoint(x+(e.key==='ArrowRight')-(e.key==='ArrowLeft'),y+((e.key==='ArrowUp')-(e.key==='ArrowDown'))/Math.max(1,partCount()-1));
 };
}
