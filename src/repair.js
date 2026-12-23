// Work on the rounded printable top layer. Never merge across a palette or
// named region boundary. Only components smaller than the limit are candidates.
function islandTargets(layers,limit,protectedMask){
 const seen=plane(),out=plane(),queue=new Uint32Array(area),small=plane();
 const votes=new Uint32Array(maxLayer()+1);
 const firstGray=state.ends[0]+1;
 for(let start=0;start<area;start++){
  if(seen[start])continue;
  const l=layers[start],zone=regionIds[start],paletteId=seg[start];
  let head=0,tail=1,frozen=false;
  seen[start]=1;queue[0]=start;
  const visit=i=>{
   if(regionIds[i]!==zone||seg[i]!==paletteId)return;
   if(layers[i]!==l)return;
   if(!seen[i]){seen[i]=1;queue[tail++]=i}
  };
  while(head<tail){
   const i=queue[head++],x=i%N;
   if(protectedMask[i])frozen=true;
   if(x)visit(i-1);if(x<N-1)visit(i+1);
   if(i>=N)visit(i-N);if(i<area-N)visit(i+N);
  }
  if(!frozen&&tail<=limit)for(let j=0;j<tail;j++)small[queue[j]]=1;
 }
 // Vote only for stable neighbours. Two adjacent specks must never swap
 // their heights or form a chain into a different region.
 for(let start=0;start<area;start++){
  if(small[start]!==1)continue;
  const l=layers[start],zone=regionIds[start],paletteId=seg[start];
  let head=0,tail=1;
  queue[0]=start;small[start]=2;votes.fill(0);
  const visit=i=>{
   if(regionIds[i]!==zone||seg[i]!==paletteId)return;
   if(!small[i])votes[layers[i]]++;
   else if(small[i]===1&&layers[i]===l){small[i]=2;queue[tail++]=i}
  };
  while(head<tail){
   const i=queue[head++],x=i%N;
   if(x)visit(i-1);if(x<N-1)visit(i+1);
   if(i>=N)visit(i-N);if(i<area-N)visit(i+N);
  }
  let best=0;
  for(let j=1;j<votes.length;j++){
   if(j===firstGray||!votes[j])continue;
   if(votes[j]>votes[best]||(votes[j]===votes[best]&&Math.abs(j-l)<Math.abs(best-l)))best=j;
  }
  if(best)for(let j=0;j<tail;j++)out[queue[j]]=best;
 }
 return out;
}
function setupRepair(){
 $('repairOpen').onclick=()=>{
  closeTone();flush();
  dialog('打印修复','<div id="fixGrid"><canvas width="1024" height="1024" id="fixPreview"></canvas><div id="fixOptions">'+
   '<label>单层深灰<select id="fixGray"><option value="up">提升到第二层深灰</option><option value="down">降到黑色末层</option><option value="keep">不修改</option></select></label>'+
   '<label>合并同区域内的细碎色块<select id="fixSize"><option value="0">不合并</option><option value="4">不超过 4 像素</option><option value="12">不超过 12 像素</option><option value="32">不超过 32 像素</option><option value="64">不超过 64 像素</option></select></label>'+
   '<label><input id="fixProtect" type="checkbox" checked> 保留局部固定层</label>'+
   '<div id="fixStats" role="status"></div><div class="miniTabs" id="fixViews"><button data-fix="before">修复前</button><button data-fix="after">修复后</button><button data-fix="delta">变化位置</button></div>'+
   '<p>按全图处理，跳过锁定区域。小色块按相邻边界最长的色阶合并，请检查眼睛和发丝。应用后修改处固定为局部层，可撤销。</p>'+
   '<div class="row"><button class="outline" id="fixCancel">取消</button><button id="fixApply" class="primary">应用修复</button></div></div></div>');
  $('dialog').className='repairWindow';
  const base=state.base*100,[k,,w]=state.ends,first=k+1;
  const layers=plane(),next=zmap.slice(),protect=plane(),frame=new ImageData(N,N);
  const locked=new Set(state.regions.filter(r=>r.locked||!r.visible).map(r=>r.id));
  for(let i=0;i<area;i++)layers[i]=Math.round((zmap[i]-base)/80);
  let tab='delta',result=null;
  function draw(){
   paintBuffer(frame.data,tab==='before'?zmap:next);
   if(tab==='delta'){
    for(let i=0,j=0;i<area;i++,j+=4){
     if(next[i]!==zmap[i]){
      frame.data[j]=18;frame.data[j+1]=231;frame.data[j+2]=221;
     }else for(let c=0;c<3;c++)frame.data[j+c]*=.48;
    }
   }
   $('fixPreview').getContext('2d').putImageData(frame,0,0);
   for(const b of all('[data-fix]'))b.classList.toggle('active',b.dataset.fix===tab);
  }
  function preview(){
   const keep=$('fixProtect').checked,mode=$('fixGray').value,limit=+$('fixSize').value;
   for(let i=0;i<area;i++)protect[i]=Number(locked.has(state.regionMap?.[i])||!!(keep&&locallyFixed(i)));
   const islands=limit?islandTargets(layers,limit,protect):null;
   result=state.local?.slice()||plane();next.set(zmap);
   let remaining=0,changes=0,small=0;
   for(let i=0;i<area;i++){
    const l=layers[i];
    let dest=l;
    if(!protect[i]){
     if(l===first&&mode!=='keep')dest=mode==='up'?k+2:k;
     else if(islands?.[i]){dest=islands[i];small++}
    }
    if(dest===first)remaining++;
    if(l===dest)continue;
    next[i]=base+dest*80;result[i]=seg[i]?localOffset+dest-w:dest;changes++;
   }
   $('fixStats').innerHTML='<b>单层灰 '+grayRisk.toLocaleString()+' → '+remaining.toLocaleString()+' 像素</b><br>修改 '+changes.toLocaleString()+' 像素，含碎色 '+small.toLocaleString()+' 像素';
   $('fixApply').disabled=!changes;draw();
  }
  for(const id of ['fixGray','fixSize','fixProtect'])$(id).onchange=preview;
  for(const b of all('[data-fix]'))b.onclick=()=>{tab=b.dataset.fix;draw()};
  $('fixCancel').onclick=closeDialog;
  $('fixApply').onclick=()=>{
   save();state.local=result;closeDialog();setView('flat');setTool('inspect');render();
   toast('修复已应用，可用 Ctrl+Z 撤销');
  };
  preview();
 };
}
