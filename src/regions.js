// Named, disjoint selections share the two existing physical palettes.
// The map is stable across edits. Hiding a region exposes the base curve.
let creatingRegion=false;
function regionHistogram(){
 const bins=new Uint32Array(256);
 for(let i=0;i<area;i++)if(editablePixel(i)&&!locallyFixed(i))bins[gray[i]]++;
 return bins;
}
function chooseRegion(r){
 activeRegion=r?.id||0;
 if(r)part=r.part;
 selected=0;showCurve();setView('flat');setTool('inspect');
 const fold=$('curveControls').closest('section').querySelector('.fold');
 if($('curveControls').hidden)fold.click();
}
function syncRegions(){
 const current=currentRegion();
 if(!current?.visible)activeRegion=0;
 else part=current.part;
 const r=currentRegion(),locked=!!r?.locked;
 $('curveControls').inert=locked;
 $('curveControls').classList.toggle('readOnly',locked);
 $('smartOpen').disabled=locked||part==='solid';
 $('smartOpen').title=part==='solid'?'智能曲线适用于人物灰度色盘':'根据所选区域的灰度分布生成四种方案';
 $('zoneCaption').hidden=!r;
 $('zoneCaption').textContent=r?(r.locked?'已锁定 · ':'独立曲线 · ')+r.name+' · '+(r.part==='person'?'人物色盘':'纯色色盘'):'';
 $('regionCount').textContent=state.regions.length||'';
 const list=$('regionList');list.replaceChildren();
 for(const item of state.regions){
  const row=document.createElement('div');
  row.className='regionRow'+(activeRegion===item.id?' chosen':'');
  row.dataset.zone=item.id;
  const add=(key,label,content,action)=>{
   const b=document.createElement('button');
   b.className=key;b.title=label;b.setAttribute('aria-label',label);b.innerHTML=content;b.onclick=action;
   row.append(b);return b;
  };
  const eye=add('zoneEye',item.visible?'停用区域并恢复底层曲线':'启用区域曲线',icon(item.visible?'Eye':'EyeOff'),()=>{
   save();item.visible=!item.visible;if(!item.visible&&activeRegion===item.id)activeRegion=0;
   showCurve();render(true);
  });
  eye.setAttribute('aria-pressed',item.visible);
  const name=add('zoneName','编辑 '+item.name,'<i></i><span></span><small></small>',()=>{
   if(!item.visible){toast('请先点眼睛启用区域');return}chooseRegion(item);
  });
  name.querySelector('span').textContent=item.name;
  name.querySelector('small').textContent=item.part==='solid'?'纯色':'人物';
  name.querySelector('i').style.background=item.part==='solid'?palette(state.codes[3]).hex:'linear-gradient(135deg,#20232b,#ddd)';
  const lock=add('zoneLock',item.locked?'解锁区域':'锁定区域',item.locked?'已锁定':'锁定',()=>{
   save();item.locked=!item.locked;showCurve();
  });
  lock.setAttribute('aria-pressed',item.locked);
  add('zoneEdit','重命名或更换色盘',icon('Pencil'),()=>editRegion(item)).disabled=item.locked;
  add('zoneDelete','删除区域',icon('Trash2'),()=>{
   save();
   for(let i=0;i<area;i++)if(state.regionMap[i]===item.id)state.regionMap[i]=0;
   state.regions=state.regions.filter(z=>z.id!==item.id);
   if(!state.regions.length)state.regionMap=null;
   if(activeRegion===item.id)activeRegion=0;
   showCurve();render(true);toast('已删除区域，可用 Ctrl+Z 恢复');
  }).disabled=item.locked;
  list.append(row);
 }
}
function editRegion(item,mask,output=null){
 const from=part;
 const choices=state.regions.filter(z=>!z.locked&&z.visible);
 dialog(item?'编辑区域':'保存选区','<form id="zoneForm"><label>区域名称<input type="text" id="zoneName" maxlength="24" required></label>'+
  '<label>共用耗材<select id="zonePalette"><option value="person">人物 · 前三种耗材</option><option value="solid">纯色 · 第四种耗材</option></select></label>'+
  (!item&&choices.length?'<label>保存到<select id="zoneTarget"><option value="0">新区域</option></select></label>':'')+
  (output!==null?'<p>新区域沿用刚才选择的输出层。改换色盘或追加到已有区域时，跟随目标曲线。</p>':'')+
  '<p>每个区域可单独调曲线。关闭眼睛会恢复底层效果，导出以当前预览为准。</p><button class="primary">确定</button></form>');
 const input=$('zoneName'),target=$('zoneTarget'),paletteSelect=$('zonePalette');
 input.value=item?.name||'区域 '+(state.regions.length+1);paletteSelect.value=item?.part||from;
 if(target){
  for(const r of choices)target.add(new Option('追加到「'+r.name+'」',r.id));
  target.onchange=()=>{input.disabled=paletteSelect.disabled=+target.value!==0};
 }
 input.select();
 $('zoneForm').onsubmit=e=>{
  e.preventDefault();
  const append=choices.find(z=>z.id===Number(target?.value)),name=input.value.trim();
  if(!append&&!name)return;
  const id=append?.id||item?.id||Array.from({length:255},(_,i)=>i+1).find(i=>!state.regions.some(r=>r.id===i));
  if(!id){input.setCustomValidity('区域数已达上限');input.reportValidity();return}
  save();
  const p=append?.part||paletteSelect.value;
  const zone=append||item||{id,visible:true,locked:false,curve:structuredClone(state.curve),preset:state.preset,
   solidCurve:structuredClone(state.solidCurve),solidPreset:state.solidPreset};
  if(!item){
   state.regionMap??=plane();
   if(output!==null&&!append&&p===from){
    zone[pointsKey()]=[[0,output],[255,output]];
    zone[curveKey()]='自定义';
   }
   for(let i=0;i<area;i++)if(mask[i]&&!state.regionMap[i]){
    state.regionMap[i]=id;
    if(output!==null&&state.local)state.local[i]=0;
   }
   if(!append)state.regions.push(zone);
  }
  if(!append){zone.name=name;zone.part=p}
  zone.visible=true;closeDialog();chooseRegion(zone);render(true);
 };
}
function setupRegions(){
 $('newRegion').onclick=()=>{
  setView('flat');setTool('inspect');creatingRegion=true;
  $('newRegion').textContent='请点选画面';
  $('toolHint').hidden=false;$('toolHint').textContent='点选要独立调整的色块，按 Esc 取消';
  vp.style.cursor='crosshair';
 };
 $('toneRegion').onclick=()=>{
  const mask=toneEdit.mask;
  let available=false;
  for(let i=0;i<area;i++)if(mask[i]&&!state.regionMap?.[i]){available=true;break}
  if(!available){toast('选区已有归属，请在区域管理中编辑或删除原区域');return}
  // Transfer a slider preview to the new curve without leaving a global
  // edit or a fixed local layer behind.
  const output=toneEdit.history?(toneEdit.level-1)/Math.max(1,toneEdit.count-1):null;
  closeTone(true);editRegion(null,mask,output);
 };
}
function stopRegionPick(){
 if(!creatingRegion)return;
 creatingRegion=false;
 $('newRegion').innerHTML=icon('Plus')+'新建区域';
}
