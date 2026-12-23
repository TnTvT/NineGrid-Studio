function icon(name){
 const path=ICONS[name].map(([tag,attrs])=>'<'+tag+' '+Object.entries(attrs).map(([k,v])=>k+'="'+v+'"').join(' ')+'/>').join('');
 return '<svg class="icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+path+'</svg>';
}
function icons(){
 for(const el of all('[data-i]')){
  if(el.tagName==='I')el.outerHTML=icon(el.dataset.i);
  else{el.innerHTML=icon(el.dataset.i);el.setAttribute('aria-label',el.title)}
 }
 for(const b of all('.fold')){
  b.insertAdjacentHTML('beforeend',icon('ChevronDown'));
  b.onclick=()=>{
   const group=b.closest('section').querySelector('.controls');
   group.hidden=!group.hidden;b.setAttribute('aria-expanded',!group.hidden);
  }
 }
}
let toastTimer;
function toast(s){
 $('toast').textContent=s;$('toast').hidden=false;clearTimeout(toastTimer);
 toastTimer=setTimeout(()=>$('toast').hidden=true,3000);
}
function dialog(title,html){
 $('dialog').className='';
 $('dialogTitle').textContent=title;$('dialogBody').innerHTML=html;$('dialog').showModal();
}
const closeDialog=()=>$('dialog').close();
const undoStack=[],redoStack=[];
function updateHistory(){
 $('undo').disabled=!undoStack.length;$('redo').disabled=!redoStack.length;
}
let lastKey='',stamp=0;
function save(key=''){
 scheduleDraft();
 const now=performance.now();
 if(!key||key!==lastKey||now-stamp>400){
  undoStack.push(structuredClone(state));if(undoStack.length>40)undoStack.shift();
 }
 lastKey=key;stamp=now;redoStack.length=0;updateHistory();
}
function restore(from,to){
 if(!from.length)return;
 to.push(state);state=from.pop();lastKey='';selected=0;refresh();scheduleDraft();
}
function refresh(){
 rebuildPaint();estimateChroma();syncMask();syncLayers();showCurve();render(true);updateHistory();
}
function slider(el){
 el.style.setProperty('--val',(el.value-el.min)/(el.max-el.min)*100+'%');
}
function syncMask(){
 for(const k of ['hue','tolerance','threshold']){
  const input=$(k);input.value=state[k];slider(input);
  $(k+'Text').textContent=(k==='tolerance'?'±':'')+state[k]+(k==='threshold'?'%':'°');
 }
 $('sample').style.background='hsl('+state.hue+' 78% 48%)';
 $('hue').style.setProperty('--h',$('sample').style.background);
 $('maskExtra').hidden=!state.paint.length;
 $('paintNote').textContent=state.paint.length+' 笔手动修正';
}
function setupMask(){
 setupMaskSliders();
 $('auto').onclick=()=>{
  save();Object.assign(state,{hue:firstHue,tolerance:30,threshold:75,paint:[]});
  refresh();setView('mask');toast('已按主色相 '+firstHue+'° 重新分色');
 };
 $('picker').onclick=()=>setTool('pick');
 $('backgroundColor').onclick=()=>library(3);
 $('clearPaint').onclick=()=>{save();state.paint=[];refresh()};
}
const titles=['黑色段','深灰段','白色段','纯色背景'];
function library(i){
 dialog('选择耗材 · '+titles[i],['PLA Basic','PLA Matte'].map(series=>{
  const colors=DATA.colors.filter(c=>c.series===series);
  return '<b>'+series+'　'+colors.length+' 色</b><div class="library">'+colors.map(c=>
   '<button class="'+(state.codes[i]===c.code?'selected':'')+'" data-code="'+c.code+'" title="'+c.code+' · '+c.hex+'"><i class="swatch" style="background:'+c.hex+'"></i>'+c.name+'</button>'
  ).join('')+'</div>';
 }).join('')+'<p>预览采用近似混色。更换耗材后请在 Bambu Studio 重新计算冲刷量。</p>');
 all('[data-code]').forEach(b=>b.onclick=()=>{
  save();state.codes[i]=b.dataset.code;closeDialog();syncLayers();render();
  if(view==='original')setView('flat');
 });
}
function limits(i){
 const [k,g,w]=state.ends;
 return [[1,g-2],[k+2,w-1],[g+1,40],[1,20]][i];
}
function setEnd(i,v,record=true){
 const [min,max]=limits(i);
 if(!Number.isFinite(v)||v<min||v>max){
  toast((i<2?'深灰至少 2 层，':'')+'允许范围 '+min+'–'+max+' 层');syncLayers();return;
 }
 if(record)save();
 state.ends[i]=Math.round(v);syncLayers();showCurve();render();
}
function syncLayers(){
 const counts=countLayers(),total=maxLayer();
 const bg=palette(state.codes[3]);
 $('backgroundSwatch').style.background=bg.hex;
 $('backgroundName').textContent=bg.name;
 $('backgroundSeries').textContent=bg.series;
 $('backgroundColor').title='更换纯色区域耗材 · '+bg.code+' · '+bg.hex;
 let last=0,gradient=[];
 all('.matEntry').forEach((row,i)=>{
  const color=palette(state.codes[i]),value=state.ends[i],range=limits(i);
  row.querySelector('.swatch').style.background=color.hex;
  row.querySelector('.matSelect span').textContent=color.name;
  row.querySelector('.matSelect').title=color.series+' · '+color.code+' · '+color.hex;
  row.querySelector('.qty').textContent=counts[i]+' 层';
  const input=row.querySelector('input');
  input.value=value;input.min=range[0];input.max=range[1];
  row.querySelector('.dec').disabled=value<=range[0];row.querySelector('.inc').disabled=value>=range[1];
  const end=i===3?100:value/total*100;
  gradient.push(color.hex+' '+last+'% '+end+'%');last=end;
  if(i<3){
   const b=$('stop'+i);b.style.left=end+'%';b.title=titles[i]+' · 第 '+value+' 层结束';
   b.setAttribute('aria-valuenow',value);b.setAttribute('aria-valuemin',range[0]);b.setAttribute('aria-valuemax',range[1]);
  }
 });
 $('bar').style.background='linear-gradient(90deg,'+gradient.join(',')+')';
 $('base').value=(state.base/10).toFixed(2);
 $('dims').textContent='60 × 60 × '+(maxZ()/1000).toFixed(2)+' mm';
 $('count').textContent='共 '+(state.base-1+total)+' 层';
 $('formula').textContent='人物 '+state.ends[2]+' 层 + 纯色 '+state.ends[3]+' 层';
 $('total').textContent='总厚 '+(maxZ()/1000).toFixed(2)+' mm';
}
function setupLayers(){
 titles.forEach((name,i)=>{
  const row=document.createElement('div');row.className='matRow matEntry';
  row.innerHTML='<button class="matSelect"><i class="swatch"></i><span></span>'+icon('ChevronDown')+'</button><span class="qty"></span><div class="stepper"><button class="dec" title="减少'+name+'结束层">'+icon('Minus')+'</button><input type="number" aria-label="'+name+'截止层"><button class="inc" title="增加'+name+'结束层">'+icon('Plus')+'</button></div>';
  row.querySelector('.matSelect').onclick=()=>library(i);
  row.querySelector('.dec').onclick=()=>setEnd(i,state.ends[i]-1);
  row.querySelector('.inc').onclick=()=>setEnd(i,state.ends[i]+1);
  row.querySelector('input').onchange=e=>setEnd(i,e.target.valueAsNumber);
  if(i===3)row.title='纯色单独从第 1 层起算，叠在人物上方';
  $('materials').append(row);
  if(i===3)return;
  const b=document.createElement('button');b.id='stop'+i;b.className='stop';
  b.setAttribute('role','slider');b.setAttribute('aria-label',name+'分界点');
  $('bar').append(b);
  let start,total;
  b.onpointerdown=e=>{save();b.setPointerCapture(e.pointerId);start=e.clientX;total=[...state.ends,maxLayer()]};
  b.onpointermove=e=>{
   if(!b.hasPointerCapture(e.pointerId))return;
   const delta=Math.round((e.clientX-start)/$('bar').clientWidth*total[4]);
   setEnd(i,clamp(total[i]+delta,...limits(i)),false);
  };
  b.onkeydown=e=>{
   if(['ArrowRight','ArrowLeft'].includes(e.key)){e.preventDefault();setEnd(i,state.ends[i]+(e.key==='ArrowRight'?1:-1))}
  };
 });
 const base=n=>{
  if(!Number.isFinite(n)||n<2||n>50){toast('背板范围 0.2–5.0 mm');syncLayers();return}
  save();state.base=Math.round(n);syncLayers();render();
 };
 $('base').onchange=e=>base(e.target.valueAsNumber*10);
 all('[data-base]').forEach(b=>b.onclick=()=>base(state.base+Number(b.dataset.base)));
 $('restoreLayers').onclick=()=>{
  save();state.ends=[...originalSettings.ends];state.base=originalSettings.base;state.codes=[...originalSettings.codes];syncLayers();showCurve();render();
 };
}
