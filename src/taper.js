// Locate open ends of narrow bright strokes. Thin a copy only, retaining
// the original footprint for the printable ramp. Closed contours have no tips.
function brightTips(){
 const base=state.base*100,[k,,w]=state.ends;
 const levels=plane(),bright=plane(),skeleton=plane();
 const cutoff=Math.max(k+4,w-Math.round((w-k)*.17));
 for(let i=0;i<area;i++){
  levels[i]=Math.round((zmap[i]-base)/80);
  if(!seg[i]&&levels[i]>=cutoff)bright[i]=skeleton[i]=1;
 }
 const offsets=[-N,1-N,1,N+1,N,N-1,-1,-1-N];
 // Zhang-Suen thinning. Wide interiors are left intact.
 const erase=new Uint32Array(area);
 for(let step=0;step<18;step++){
  let changed=0;
  for(let pass=0;pass<2;pass++){
   let num=0;
   for(let i=N+1;i<area-N-1;i++){
    if(!skeleton[i]||i%N===0||i%N===N-1)continue;
    const a=skeleton[i-N],b=skeleton[i-N+1],c=skeleton[i+1],d=skeleton[i+N+1],
          e=skeleton[i+N],f=skeleton[i+N-1],g=skeleton[i-1],h=skeleton[i-N-1];
    if(pass?(a*c*g||a*e*g):(a*c*e||c*e*g))continue;
    const n=a+b+c+d+e+f+g+h;
    if(n<2||n>6)continue;
    if((a<b)+(b<c)+(c<d)+(d<e)+(e<f)+(f<g)+(g<h)+(h<a)===1)erase[num++]=i;
   }
   for(let j=0;j<num;j++)skeleton[erase[j]]=0;
   changed+=num;
  }
  if(!changed)break;
 }
 const tips=[],mm=60/(N-1);
 const index=(x,y)=>x<0||y<0||x>=N||y>=N?-1:y*N+x;
 const canEdit=i=>bright[i]&&!locallyFixed(i)&&!hiddenPixel(i)&&regionIds[i]===activeRegion;
 function oneNext(i,prev){
  let next=0;
  for(const d of offsets)if(i+d!==prev&&skeleton[i+d]){
   if(next)return 0;
   next=i+d;
  }
  return next;
 }
 for(let i=0;i<area;i++){
  if(!skeleton[i]||!canEdit(i))continue;
  const x=i%N,y=(i/N)|0;
  if(Math.min(x,y,N-1-x,N-1-y)<5)continue;
  let prev=0,j=i,span=0;
  // Follow the stroke until the first junction, turn or protected pixel.
  for(let count=0;count<40;count++){
   const next=oneNext(j,prev);
   if(!next||!canEdit(next)||Math.abs(next%N-j%N)>1)break;
   prev=j;j=next;
   span=Math.hypot(j%N-x,Math.floor(j/N)-y);
   if(span>=22)break;
  }
  if(span<6)continue;
  const dx=(j%N-x)/span,dy=(Math.floor(j/N)-y)/span;
  const at=(d,s)=>index(Math.round(x+d*dx-s*dy),Math.round(y+d*dy+s*dx));
  let nose=0;
  while(nose<12&&bright[at(-nose-1,0)])nose++;
  if(nose>=11)continue;
  let radius=0,floor=k+2,valid=true;
  for(const d of [0,Math.min(5,span*.5),Math.min(10,span*.85)]){
   if(!canEdit(at(d,0))){valid=false;break}
   for(const sign of [-1,1]){
    let r=1;
    while(r<13&&bright[at(d,r*sign)])r++;
    if(r>=13){valid=false;break}
    radius=Math.max(radius,r);
    let low=w;
    for(let s=r;s<=r+3;s++){
     const p=at(d,s*sign);
     if(p>=0&&!seg[p])low=Math.min(low,levels[p]);
    }
    floor=Math.max(floor,low+1);
   }
  }
  if(!valid||floor>levels[i]-3||radius>10)continue;
  // Assign each cross section only up to the first break in the stroke.
  const patch=new Map();
  for(let d=-nose;d<=span;d+=.5){
   if(!canEdit(at(d,0)))break;
   for(const sign of [-1,1]){
    for(let s=0;s<=Math.min(12,radius+2);s+=.5){
     const p=at(d,s*sign);
     if(!canEdit(p)||Math.abs(p%N-x)>45)break;
     const dist=(p%N-x)*dx+(Math.floor(p/N)-y)*dy+nose;
     patch.set(p,Math.max(0,dist));
    }
   }
  }
  if(patch.size<12)continue;
  const limit=span+nose;
  const long=limit>=17&&limit>=radius*3;
  tips.push({x:x-nose*dx,y:y-nose*dy,limit,floor,patch,long,enabled:long});
 }
 return {tips,levels,mm};
}
function setupTaper(){
 $('taperOpen').onclick=()=>{
  closeTone();flush();
  if(currentRegion()?.locked){toast('请先解锁当前区域');return}
  if(currentRegion()?.part==='solid'){toast('线尾渐变适用于人物亮线，请切到人物色盘');return}
  const {tips,levels,mm}=brightTips(),base=state.base*100;
  dialog('线尾渐变','<div id="tipLayout"><canvas id="tipMap" width="1024" height="1024" aria-label="点击线尾切换选择"></canvas>'+
   '<div id="tipSide"><div class="row"><strong id="tipScope"></strong><button id="tipLong" class="tint">只选长线</button><button id="tipAll">全选</button><button id="tipNone">清空</button></div>'+
   '<div id="tipCrops"><div><canvas width="240" height="180"></canvas>原始</div><div><canvas width="240" height="180"></canvas>渐变后</div></div>'+
   '<label for="tipLength" class="row">渐变长度 <output id="tipLengthText"></output></label><input id="tipLength" type="range" min="0.3" max="1.5" step="0.1" value="0.8">'+
   '<label class="row"><input id="tipMarks" type="checkbox" checked> 标出识别到的线尾</label>'+
   '<div id="tipStats" role="status"></div><p>默认只选长线。点击圆点切换，青色为已选。短线自动缩短过渡，保留纯色和已固定的层。应用后可撤销。</p>'+
   '<div class="row tipActions"><button class="outline" id="tipCancel">取消</button><button class="primary" id="tipApply">应用渐变</button></div></div></div>');
  $('dialog').className='tipWindow';
  $('tipScope').textContent=currentRegion()?.name||'人物';
  const map=$('tipMap'),ctx=map.getContext('2d'),range=$('tipLength');
  const before=document.createElement('canvas'),after=document.createElement('canvas');
  before.width=before.height=after.width=after.height=N;
  const img=new ImageData(N,N),next=zmap.slice();
  paintBuffer(img.data,zmap);before.getContext('2d').putImageData(img,0,0);
  let focus=tips.slice().sort((a,b)=>Number(b.long)-Number(a.long)||b.patch.size-a.patch.size)[0],result;
  function draw(){
   ctx.drawImage(after,0,0);
   if($('tipMarks').checked)for(const t of tips){
    ctx.globalAlpha=t.enabled||t===focus?1:.48;
    ctx.beginPath();ctx.arc(t.x,t.y,t===focus?14:t.enabled?9:6,0,Math.PI*2);
    ctx.strokeStyle='#152537';ctx.lineWidth=6;ctx.stroke();
    ctx.strokeStyle=t.enabled?'#24efc7':'#bcc1c6';ctx.lineWidth=3;ctx.stroke();
    if(t.enabled){ctx.fillStyle='#0da98766';ctx.fill()}
    ctx.globalAlpha=1;
   }
   const x=clamp((focus?.x??512)-40,0,N-80),y=clamp((focus?.y??512)-30,0,N-60);
   all('#tipCrops canvas').forEach((c,i)=>{
    const context=c.getContext('2d');context.imageSmoothingEnabled=false;
    context.drawImage(i?after:before,x,y,80,60,0,0,240,180);
   });
  }
  function preview(){
   slider(range);$('tipLengthText').textContent=(+range.value).toFixed(1)+' mm';
   next.set(zmap);result=state.local?.slice()||plane();
   let changes=0;
   for(const t of tips)if(t.enabled){
    const length=Math.min(t.limit,+range.value/mm);
    for(const [p,d] of t.patch){
     if(d>=length||levels[p]<=t.floor)continue;
     const l=Math.round(t.floor+(levels[p]-t.floor)*d/length);
     if(l>=levels[p]||base+80*l>=next[p])continue;
     if(next[p]===zmap[p])changes++;
     result[p]=l;next[p]=base+80*l;
    }
   }
   $('tipStats').textContent=tips.length?'已选 '+tips.filter(t=>t.enabled).length+' / '+tips.length+' 处 · 改动 '+changes.toLocaleString()+' 像素':'当前区域没有可渐变的亮线末端';
   $('tipApply').disabled=!changes;
   paintBuffer(img.data,next);after.getContext('2d').putImageData(img,0,0);draw();
  }
  function nearest(e){
   const b=map.getBoundingClientRect(),x=(e.clientX-b.left)*N/b.width,y=(e.clientY-b.top)*N/b.height;
   let best=16*N/b.width,hit;
   for(const t of tips){const d=Math.hypot(t.x-x,t.y-y);if(d<best){best=d;hit=t}}
   return hit;
  }
  map.onpointermove=e=>{const t=nearest(e);if(t&&t!==focus){focus=t;draw()}};
  map.onclick=e=>{const t=nearest(e);if(t){focus=t;t.enabled=!t.enabled;preview()}};
  range.oninput=preview;$('tipMarks').onchange=draw;
  $('tipLong').onclick=()=>{tips.forEach(t=>t.enabled=t.long);preview()};
  $('tipAll').onclick=()=>{tips.forEach(t=>t.enabled=true);preview()};
  $('tipNone').onclick=()=>{tips.forEach(t=>t.enabled=false);preview()};
  $('tipCancel').onclick=closeDialog;
  $('tipApply').onclick=()=>{
   save();state.local=result;closeDialog();
   if(view==='model')slices.reset();else setView('flat');
   setTool('inspect');render();toast('已写入局部层，可用 Ctrl+Z 撤销');
  };
  preview();
 };
}
