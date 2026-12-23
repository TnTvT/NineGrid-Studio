// Group neighboring surface levels by pixel-weighted squared distance.
// Only the editable palette participates. The print schedule is unchanged.
let merge=null;
const mergeBox=$('mergeDialog'),mergeSlider=$('mergeCount');
function groupLevels(levels,weights,groups,avoid){
 const n=levels.length,targets=levels.filter(l=>l!==avoid);
 const costs=Array.from({length:n},()=>Array(n));
 for(let a=0;a<n;a++){
  let sum=0,sum2=0,mass=0;
  for(let b=a;b<n;b++){
   const l=levels[b],w=weights[l];
   mass+=w;sum+=w*l;sum2+=w*l*l;
   let best=Infinity,target;
   for(const v of targets){
    // Retain the darkest and brightest printable levels with two or more groups.
    if(groups>1&&((a===0&&v!==targets[0])||(b===n-1&&v!==targets.at(-1))))continue;
    const cost=sum2-2*v*sum+v*v*mass;
    if(cost<best){best=cost;target=v}
   }
   costs[a][b]={cost:best,target};
  }
 }
 const dp=Array.from({length:groups+1},()=>Array(n+1).fill(Infinity));
 const splitAt=dp.map(row=>row.slice());
 dp[0][0]=0;
 for(let k=1;k<=groups;k++)for(let end=k;end<=n;end++){
  for(let a=k-1;a<end;a++){
   const cost=dp[k-1][a]+costs[a][end-1].cost;
   if(cost<dp[k][end]){dp[k][end]=cost;splitAt[k][end]=a}
  }
 }
 const map=[];
 for(let k=groups,end=n;k>0;k--){
  const a=splitAt[k][end];
  for(let i=a;i<end;i++)map[levels[i]]=costs[a][end-1].target;
  end=a;
 }
 return map;
}
function mergeCurve(m){
 // Flatten merged bands to exact layer heights, including the destination
 // band. Leave the original interpolation outside those bands untouched.
 const touched=new Set();
 for(const l of m.levels)if(m.map[l]!==l){touched.add(l);touched.add(m.map[l])}
 const output=m.source.map(l=>touched.has(l)?m.map[l]||l:0);
 let points=m.points;
 for(let i=0;i<256;i++){
  const l=output[i];if(!l)continue;
  const lo=i;
  while(i<255&&output[i+1]===l)i++;
  points=toneCurve(points,lo,i,lo,(l-1)/(m.count-1));
 }
 // Adjacent bands may have introduced redundant anchors.
 const compact=[];
 for(const p of points){
  const a=compact.at(-2),b=compact.at(-1);
  if(a&&a[1]===b[1]&&b[1]===p[1])compact.pop();
  compact.push(p);
 }
 if(compact.length<=maxCurvePoints)return compact;
 // A densely hand-edited curve can have fractional input anchors. The
 // raster has only 256 discrete gray values, so sampling those is lossless.
 return Array.from(makeLUT(compact,0,(m.count-1)*80),(z,g)=>[g,z/((m.count-1)*80)]);
}
function mergeColor(l){return 'rgb('+merge.colors[l-1].join(',')+')'}
function drawMerge(){
 const m=merge,viewMode=m.view;
 const data=m.image.data,changed=viewMode==='changes';
 for(let i=0,j=0;i<area;i++,j+=4){
  const before=Math.round((zmap[i]-m.base)/80);
  const after=m.editable[i]?Math.round((m.result[gray[i]]-m.base)/80):before;
  const color=m.palette[viewMode==='before'?before:after];
  if(changed&&before!==after){data[j]=14;data[j+1]=226;data[j+2]=230}
  else{
   const gain=changed ? .55 : 1;
   data[j]=color[0]*gain;data[j+1]=color[1]*gain;data[j+2]=color[2]*gain;
  }
  data[j+3]=255;
 }
 $('mergePreview').getContext('2d').putImageData(m.image,0,0);
 for(const b of all('[data-merge-view]')){
  const active=b.dataset.mergeView===viewMode;
  b.classList.toggle('active',active);b.setAttribute('aria-pressed',active);
 }
}
function updateMerge(manual=false){
 const m=merge;
 m.next=mergeCurve(m);
 m.result=makeLUT(m.next,m.base+80*(m.offset+1),m.base+80*(m.offset+m.count));
 let changed=0,shifted=0,risk=0;
 const dest=new Set();
 for(let g=0;g<256;g++){
  if(!m.hist[g])continue;
  const layer=Math.round((m.result[g]-m.base)/80);
  dest.add(layer);
  if(m.result[g]!==m.heights[g])changed+=m.hist[g];
  if(layer!==m.source[g]+m.offset)shifted+=m.hist[g];
  if(layer===state.ends[0]+1)risk+=m.hist[g];
 }
 for(const l of m.levels){
  const v=m.map[l],el=$('mergeLayer'+l);
  el.value=v;el.parentElement.querySelector('i').style.background=mergeColor(v);
  el.parentElement.classList.toggle('warn',v+m.offset===state.ends[0]+1);
  el.closest('.mergeMapRow').classList.toggle('mapped',v!==l);
 }
 $('mergeNumber').textContent=manual?'手动':mergeSlider.value+' 档';
 $('mergeSummary').textContent='表面色阶 '+m.levels.length+' → '+dest.size+' 档';
 $('mergeDetail').textContent='色阶变化 '+(100*shifted/area).toFixed(2)+'% · 高度变化 '+(100*changed/area).toFixed(2)+'%';
 $('mergeDetail').title='按全图像素计算。归到同一层时，部分像素的高度会微调，显示色阶保持不变。';
 $('mergeHint').classList.toggle('warn',risk>0);
 $('mergeHint').textContent=(risk?'单层灰占全图 '+(risk/area*100).toFixed(2)+'%。':'')+
  '可逐行指定目标层。保留局部调色，耗材分层不变。';
 $('mergeApply').disabled=!changed;
 drawMerge();
}
function autoMerge(){
 const m=merge,avoid=!m.offset&&$('mergeAvoid').checked?state.ends[0]+1:0;
 const max=m.levels.filter(l=>l!==avoid).length;
 mergeSlider.max=max;mergeSlider.disabled=max===1;
 mergeSlider.value=Math.min(+mergeSlider.value,max);
 if(max===1)mergeSlider.style.setProperty('--val','100%');else slider(mergeSlider);
 m.map=groupLevels(m.levels,m.weights,+mergeSlider.value,avoid);
 updateMerge();
}
function openMerge(){
 closeTone();flush();
 const offset=part==='person'?0:state.ends[2],count=partCount(),base=state.base*100;
 const heights=makeLUT(pts(),base+80*(offset+1),base+80*(offset+count));
 const source=Array.from(heights,z=>Math.round((z-base)/80)-offset);
 const weights=new Uint32Array(count+1),hist=new Uint32Array(256),editable=plane();
 let total=0;
 for(let i=0;i<area;i++){
  if(!editablePixel(i))continue;
  if(locallyFixed(i))continue;
  editable[i]=1;hist[gray[i]]++;weights[source[gray[i]]]++;total++;
 }
 const levels=Array.from({length:count},(_,i)=>i+1).filter(l=>weights[l]);
 if(levels.length<2){toast((offset?'纯色':'人物')+'的全局曲线不足两个可合并的色阶');return}
 const palette=toneColors(false),colors=palette.slice(offset+1,offset+1+count);
 merge={base,count,offset,points:pts(),heights,source,weights,levels,hist,editable,palette,colors,
  view:'after',image:new ImageData(N,N)};
 $('mergePart').textContent=currentRegion()?.name||(offset?'纯色':'人物');
 $('mergeSafe').hidden=!!offset;
 const options=colors.map((_,i)=>'<option value="'+(i+1)+'">第 '+(i+1)+' 层</option>').join('');
 $('mergeRows').innerHTML=levels.map(l=>{
  const parts=[];
  for(let g=0;g<256;g++){
   if(source[g]!==l)continue;
   const start=g;while(g<255&&source[g+1]===l)g++;
   parts.push(start===g?String(g):start+'–'+g);
  }
  const percent=weights[l]/total*100;
  return '<div class="mergeMapRow"><span><i class="swatch" style="background:'+mergeColor(l)+'"></i>'+l+'</span>'+
   '<span title="'+parts.join('、')+'">'+(parts.length>1?parts.length+' 段':parts[0])+'</span>'+
   '<span title="'+weights[l]+' 个像素">'+(percent<.01?'&lt;0.01':percent.toFixed(2))+'%</span>'+
   '<span><i class="swatch"></i><select aria-label="第 '+l+' 色阶的目标层" id="mergeLayer'+l+'">'+options+'</select></span></div>';
 }).join('');
 for(const l of levels)$('mergeLayer'+l).onchange=e=>{
  merge.map[l]=+e.target.value;updateMerge(true);
 };
 mergeSlider.max=levels.length;mergeSlider.value=Math.min(4,levels.length-1);
 autoMerge();mergeBox.showModal();$('mergeRows').scrollTop=mergeBox.scrollTop=0;
}
function setupMerge(){
 $('mergeOpen').onclick=openMerge;
 $('mergeCancel').onclick=$('mergeClose').onclick=()=>mergeBox.close();
 mergeBox.onclose=()=>{merge=null};
 mergeSlider.oninput=$('mergeAvoid').onchange=autoMerge;
 $('mergeRestore').onclick=()=>{
  for(const l of merge.levels)merge.map[l]=l;
  updateMerge(true);
 };
 for(const b of all('[data-merge-view]'))b.onclick=()=>{merge.view=b.dataset.mergeView;drawMerge()};
 $('mergeApply').onclick=()=>{
  const m=merge;
  save();curveOwner()[pointsKey()]=m.next;
  curveOwner()[curveKey()]='自定义';selected=0;
  mergeBox.close();showCurve();setView('flat');setTool('inspect');
  toast('已合并灰度，可用 Ctrl+Z 撤销');
 };
}
