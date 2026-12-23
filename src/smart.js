const smartModes=['智能标准','高对比','极简四阶','打印优化'];
const modeNotes=['保留主要明暗，收拢主峰附近的杂色','加深暗部，提亮亮部','保留最多四个主要表面色阶','避开第一层深灰，合并稀少色阶'];
function samplesToPoints(values,tolerance){
 // Simplify the continuous modes for manual editing. Keep exact steps in
 // quantized modes so interpolation cannot reintroduce the first gray.
 const points=[[0,values[0]]];
 function segment(a,b){
  let worst=tolerance,split=0;
  for(let i=a+1;i<b;i++){
   const err=Math.abs(values[i]-(values[a]+(values[b]-values[a])*(i-a)/(b-a)));
   if(err>worst){worst=err;split=i}
  }
  if(split){segment(a,split);segment(split,b)}
  else points.push([b,values[b]]);
 }
 segment(0,255);
 return points;
}
function smartChoices(bins){
 const n=state.ends[2],avoid=state.ends[0]+1;
 const total=bins.reduce((a,b)=>a+b,0);
 if(!total)return [];
 // Smooth the histogram, then locate dominant modes separated by at least
 // eight gray levels. Only pull samples close to a mode toward its center.
 const dense=Array.from(bins,(_,g)=>{
  let weight=0;
  for(let x=Math.max(0,g-3);x<=Math.min(255,g+3);x++)weight+=bins[x]*(4-Math.abs(x-g));
  return weight;
 });
 const peaks=[];
 for(const g of Array.from(bins.keys()).sort((a,b)=>dense[b]-dense[a])){
  if(dense[g]<total*.015||peaks.length>=14)break;
  if(peaks.every(x=>Math.abs(x-g)>8))peaks.push(g);
 }
 const percentile=q=>{let sum=0;return bins.findIndex(v=>(sum+=v)>=q*total)};
 const lo=percentile(.01),hi=percentile(.99);
 const prior=makeLUT(DATA.curves['校准曲线'],0,10000);
 const standard=Array.from(bins,(_,g)=>{
  const p=peaks.find(x=>Math.abs(x-g)<=4);
  const x=p===undefined?g:Math.round(g+(p-g)*(1-Math.abs(p-g)/5));
  const spread=hi-lo>60?clamp((x-lo)/(hi-lo),0,1):x/255;
  const pos=Math.round(.8*x+.2*spread*255);
  return prior[pos]/10000;
 });
 const contrast=standard.map(y=>clamp((y-.42)*1.35+.42,0,1));
 const layers=standard.map(y=>1+Math.round(y*(n-1)));
 const weights=new Uint32Array(n+1);
 layers.forEach((l,g)=>weights[l]+=bins[g]);
 const used=Array.from(weights.keys()).filter(l=>weights[l]);
 function quantize(k){
  const eligible=used.filter(l=>l!==avoid);
  if(!eligible.length)return layers.map(()=>avoid/(n-1));
  const mapping=groupLevels(used,weights,Math.min(k,eligible.length),avoid);
  const nearest=l=>used.reduce((a,b)=>Math.abs(b-l)<Math.abs(a-l)?b:a);
  return layers.map(l=>(mapping[nearest(l)]-1)/(n-1));
 }
 const keep=used.filter(l=>l!==avoid&&weights[l]>=total*.006).length;
 return [standard,contrast,quantize(4),quantize(Math.max(2,keep))].map((v,i)=>({
  name:smartModes[i],points:samplesToPoints(v,i<2 ? .10/(n-1) : 1e-9),note:modeNotes[i],peaks
 }));
}
function setupSmart(){
 $('smartOpen').onclick=()=>{
  closeTone();flush();
  const options=smartChoices(regionHistogram());
  if(!options.length){toast('当前区域没有可调整的灰度，请先清除局部固定层或选择其他区域');return}
  dialog('智能曲线','<p id="smartInfo"></p><div id="smartChoices"></div><p>预览只更新当前区域，保留手动固定的层。单层灰按全图估算。</p><div class="row"><button class="outline" id="cancelSmart">取消</button><button class="primary" id="applySmart">应用曲线</button></div>');
  $('dialog').className='smartWindow';
  $('smartInfo').textContent=(currentRegion()?.name||'人物')+' · 主要灰度峰 '+(options[0].peaks.slice(0,6).sort((a,b)=>a-b).join(' / ')||'分布均匀');
  let choice=0;
  const base=state.base*100,w=state.ends[2],temp=new Uint16Array(area);
  const img=new ImageData(N,N);
  for(const [index,opt] of options.entries()){
   const lut=makeLUT(opt.points,base+80,base+w*80);
   let risk=0;
   for(let i=0;i<area;i++){
    temp[i]=editablePixel(i)&&!locallyFixed(i)?lut[gray[i]]:zmap[i];
    if(Math.round((temp[i]-base)/80)===state.ends[0]+1)risk++;
   }
   paintBuffer(img.data,temp);
   const b=document.createElement('button');b.dataset.mode=index;
   b.innerHTML='<canvas width="1024" height="1024"></canvas><strong>'+opt.name+'</strong><small>单层灰 '+(risk/area*100).toFixed(2)+'%</small><span>'+opt.note+'</span>';
   b.querySelector('canvas').getContext('2d').putImageData(img,0,0);
   b.setAttribute('aria-pressed',index===0);
   b.onclick=()=>{choice=index;for(const el of all('#smartChoices button'))el.setAttribute('aria-pressed',el===b)};
   $('smartChoices').append(b);
  }
  $('cancelSmart').onclick=closeDialog;
  $('applySmart').onclick=()=>{
   save();curveOwner()[pointsKey()]=options[choice].points;curveOwner()[curveKey()]=options[choice].name;
   selected=0;closeDialog();showCurve();setView('flat');setTool('inspect');
  };
 };
}
