// Each segment stores x0, y0, x1, y1, extrusion width (0 for travel), in mm.
const paths=(()=>{
 const seek=$('pathSeek'),diff=$('pathDiff'),travel=$('pathTravel'),width=$('pathWidth');
 let active=false,recording=null,worker,url,playing=0,previous=0,progress=1;
 let index=0,data,ink,edge,ends,drawn=0,overlay;
 const surface=document.createElement('canvas'),size=1800;
 surface.width=surface.height=size;
 const pen=surface.getContext('2d');
 pen.scale(size/60,size/60);
 const frames=()=>active?recording?.frames:null;
 function cancelLoad(){
  worker?.terminate();worker=null;
  if(url)URL.revokeObjectURL(url);url=null;
  $('pathLoad').textContent='导入切片';
 }
 function load(file){
  if(!file)return;
  cancelLoad();pause();
  $('pathLoad').textContent='读取中…';
  const fail=message=>{cancelLoad();toast(message)};
  try{
   url=URL.createObjectURL(new Blob(['"use strict";('+toolpathReader.toString()+')()'],{type:'text/javascript'}));
   worker=new Worker(url);
   worker.onerror=()=>fail('读取失败，请用新版浏览器打开单盘切片');
   worker.onmessage=e=>{
    if(e.target!==worker)return;
    const result=e.data;
    if(result.error)return fail(result.error);
    cancelLoad();setView('model');
    recording={...result,name:file.name};diff.checked=false;
    slices.showPaths();
    toast('正在回放独立切片 · 修改工程后需重新切片');
   };
   worker.postMessage(file);
  }catch(e){fail('无法读取切片 · '+e.message)}
 }
 function pause(){
  if(playing)cancelAnimationFrame(playing);
  playing=0;$('pathPlay').textContent='播放';
 }
 function invalidate(){index=0;overlay=null;pause()}
 function setActive(value){
  invalidate();active=value;
  $('workspace').classList.toggle('pathView',active);
  $('pathControls').hidden=!active;
  $('model').setAttribute('aria-label',active?'走线俯视图，可拖动平移、滚轮缩放':'可旋转的三维浮雕');
  $('export').disabled=!!frames();
  $('export').title=frames()?'回到模型后可导出当前工程':'导出当前工程';
  if(!value){data=ends=null;diff.checked=false}
 }
 function clear(){
  drawn=0;pen.clearRect(0,0,60,60);
 }
 function layer(n,hex,aligned){
  const f=frames()?.[n-1];
  $('pathSource').textContent=f?'切片 · '+recording.name:'模拟线宽';
  $('pathSource').title=f?recording.name+' · 独立回放，不随工程修改':'按当前模型估算，单位 mm';
  $('pathClear').hidden=!f;width.hidden=!!f;
  if(index!==n){
   pause();clear();overlay=null;index=n;ink=hex;
   edge='rgb('+RGB(hex).map(v=>Math.round(v*.64)).join(',')+')';
   try{data=f?f.data:estimatePaths(slices.levels,n,+width.value)}
   catch(e){toast(e.message);data=new Float32Array()}
   ends=new Float64Array(data.length/5+1);
   for(let i=0,j=0;i<data.length;i+=5,j++){
    ends[j+1]=ends[j]+Math.hypot(data[i+2]-data[i],data[i+3]-data[i+1]);
   }
   progress=1;
  }
  let distance=0;
  for(let j=0;j<ends.length-1;j++)if(data[j*5+4])distance+=ends[j+1]-ends[j];
  $('sliceStats').textContent=distance?'挤出路径 '+Math.round(distance)+' mm':'无可铺设路径';
  if(!aligned)diff.checked=false;
  diff.disabled=!aligned;
  diff.parentNode.title=aligned?'对照当前工程，请确认图案、朝向和层高一致':'与当前工程层高不同，无法对照';
  controls();
 }
 function controls(){
  $('pathLegend').hidden=!diff.checked;
  seek.disabled=$('pathPlay').disabled=diff.checked||!data.length;
  seek.value=Math.round(progress*1000);
  seek.style.setProperty('--val',(progress*100)+'%');
  $('pathPct').textContent=Math.floor(progress*100)+'%';
  relief.update();
 }
 function tick(now){
  progress=Math.min(1,progress+Math.min(100,now-previous)/18000);
  previous=now;controls();
  if(progress===1)pause();else playing=requestAnimationFrame(tick);
 }
 function setup(){
  $('pathLoad').onclick=()=>$('pathFile').click();
  $('pathFile').onchange=e=>{load(e.target.files[0]);e.target.value=''};
  $('pathClear').onclick=()=>{cancelLoad();recording=null;diff.checked=false;slices.showPaths()};
  width.onchange=()=>slices.showPaths();
  travel.onchange=()=>{clear();relief.update()};
  diff.onchange=()=>{
   pause();progress=1;
   if(recording&&diff.checked)toast('请确认切片与当前工程为同一图案、同一朝向');
   controls();layout();
  };
  seek.oninput=()=>{pause();progress=+seek.value/1000;controls()};
  $('pathPlay').onclick=()=>{
   if(playing)return pause();
   if(progress>=1)progress=0;
   previous=performance.now();playing=requestAnimationFrame(tick);
   $('pathPlay').textContent='暂停';controls();
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
 }
 // Draw all edges before the core of each continuous extrusion so width
 // changes don't leave artificial round seams in a single bead.
 function stroke(ctx,start,end,mask=false){
  ctx.lineCap=ctx.lineJoin='round';
  function band(first,last,scale,color){
   ctx.strokeStyle=color;
   for(let i=first;i<last;){
    const w=data[i+4];
    ctx.beginPath();ctx.moveTo(data[i],data[i+1]);
    do{
     ctx.lineTo(data[i+2],data[i+3]);i+=5;
    }while(i<last&&data[i+4]===w);
    ctx.lineWidth=w?scale*w:.085;ctx.stroke();
   }
  }
  for(let i=start*5;i<end*5;){
   const first=i,printing=!!data[i+4];
   do{i+=5}while(i<end*5&&!!data[i+4]===printing&&data[i]===data[i-3]&&data[i+1]===data[i-2]);
   if(!printing){
    if(mask||!travel.checked)continue;
    ctx.setLineDash([.35,.22]);band(first,i,1,'#f59b37');ctx.setLineDash([]);
   }else{
    band(first,i,1,mask?'black':edge);
    if(!mask){
     band(first,i,.76,ink);band(first,i,.35,'#ffffff3b');
    }
   }
  }
 }
 function compareMask(){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=N;
  const ctx=canvas.getContext('2d');ctx.scale(N/60,N/60);
  stroke(ctx,0,data.length/5,true);
  const image=ctx.getImageData(0,0,N,N),a=image.data;
  for(let i=0,k=0;i<area;i++,k+=4){
   const target=slices.levels[i]>=index,filled=a[k+3]>=128;
   if(target===filled){a[k+3]=0;continue}
   a[k]=target?0:255;a[k+1]=target?216:66;a[k+2]=target?240:110;a[k+3]=255;
  }
  ctx.putImageData(image,0,0);return canvas;
 }
 function paint(ctx){
  if(!index||!data)return;
  const canvas=ctx.canvas;
  if(canvas.width!==size)canvas.width=canvas.height=size;
  const target=ends.at(-1)*progress,count=ends.length-1;
  if(ends[drawn]>target||(progress===1&&drawn<count&&drawn>0))clear();
  let end=drawn;
  while(end<count&&ends[end+1]<=target)end++;
  if(end>drawn)stroke(pen,drawn,end);
  drawn=end;
  ctx.save();ctx.scale(size/60,size/60);
  const [r,g,b]=RGB(ink);
  ctx.fillStyle=(r*.299+g*.587+b*.114)>150?'#344352':'#dbe3e8';
  ctx.fillRect(0,0,60,60);
  ctx.drawImage(surface,0,0,60,60);
  if(diff.checked){
   overlay??=compareMask();ctx.drawImage(overlay,0,0,60,60);
  }else if(end<count){
   const i=end*5,t=(target-ends[end])/(ends[end+1]-ends[end]);
   const x=data[i]+t*(data[i+2]-data[i]),y=data[i+1]+t*(data[i+3]-data[i+1]),w=data[i+4];
   if(w||travel.checked){
    ctx.beginPath();ctx.moveTo(data[i],data[i+1]);ctx.lineTo(x,y);
    ctx.lineWidth=w||.085;ctx.strokeStyle=w?ink:'#f59b37';ctx.stroke();
   }
   const radius=clamp(360/(displaySize*zoom),.22,1.6);
   ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);
   ctx.fillStyle='#ff811a';ctx.fill();
   ctx.lineWidth=radius*.34;ctx.strokeStyle='#fff';ctx.stroke();
   ctx.beginPath();ctx.arc(x,y,radius*.34,0,Math.PI*2);ctx.fillStyle='#412512';ctx.fill();
  }
  ctx.restore();
 }
 function help(){
  dialog('喷嘴走线 · 俯视图','<p>上方选层，下方按本层路径长度播放。橙点标记喷嘴，橙色虚线表示空移。拖动画面平移，滚轮缩放。播放速度与打印时间无关。</p><p>模拟按选定线宽估计两道轮廓和交替斜向填充。很窄的线条可能消失，切片器的变线宽和补缝策略会改变结果。</p><p>在 Bambu Studio 对单个 60 mm 方板切片并导出单盘切片文件，导入 .gcode 或含 G-code 的 .3mf 可独立回放模型路径。每层限一种耗材，线宽优先读取切片注释。修改工程后需重新切片。</p><p>查缝隙按整层线宽和当前工程对照。请确认图案和方向一致。颜色标记包含网格误差，未模拟熔料流动、收缩或机器偏差。</p>');
 }
 return {setup,load,paint,layer,help,invalidate,setActive,
  get active(){return active},get frames(){return frames()},
  reset(){cancelLoad();recording=null;setActive(false)}
 };
})();
