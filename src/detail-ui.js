function setupDetail(){
 $('detailOpen').onclick=()=>{
  closeTone();flush();
  if(currentRegion()?.locked||currentRegion()?.part==='solid'){
   toast('请先切换到可编辑的人物区域');return;
  }
  dialog('局部可打印性优化',`
   <div id="detailLayout">
    <div id="detailLeft">
     <div class="row"><strong>框选细节</strong><span id="detailScope"></span></div>
     <canvas id="detailMap" width="1024" height="1024" tabindex="0" aria-label="点击定位或拖动框选，方向键微调"></canvas>
     <label class="row">范围 <input type="range" id="detailSide" min="32" max="384" step="1"><output id="detailSize"></output></label>
     <p>点击定位或拖动框选，方向键微调。移动选框会清空本次手绘。</p>
     <p id="detailHint"></p>
    </div>
    <div id="detailRight">
     <div class="row detailTop"><div id="detailTabs" class="miniTabs">
      <button data-detail="model">模型</button><button data-detail="risk">风险</button><button data-detail="paths">模拟走线</button>
     </div><label>线宽 <select id="detailWidth" aria-label="检查线宽">
      <option value="0.32">0.32 mm</option><option value="0.36">0.36 mm</option><option value="0.40">0.40 mm</option>
      <option selected value="0.42">0.42 mm</option><option value="0.48">0.48 mm</option>
     </select></label></div>
     <div id="detailPair">
      <div><canvas id="detailBefore" width="512" height="512"></canvas><span>原始</span></div>
      <div><canvas id="detailAfter" width="512" height="512" aria-label="优化结果，启用画笔后可手动修整"></canvas><i id="detailCursor" hidden></i><span>优化后</span></div>
     </div>
     <div id="detailKey"><span>暗缝易粘连</span><span>亮线易丢失</span><span>孤岛放不下线宽</span></div>
     <label class="row" id="detailZ">检查层 <input id="detailLayer" type="range"><output id="detailHeight"></output></label>
     <div class="row detailEdit">
      <select id="detailMode" aria-label="局部优化方式">
       <option value="islands">保留小亮块</option>
       <option value="gap">拓宽亮缝</option><option value="bold">加粗暗线</option><option value="light">细化暗线</option>
       <option value="smooth">简化细节</option><option value="manual">仅手绘</option>
      </select>
      <label class="row">强度 <input type="range" min="1" max="4" value="1" id="detailSteps"><output id="detailAmount"></output></label>
     </div>
     <div class="row" id="detailBrush">
      <select id="detailPen" aria-label="在右图修整">
       <option value="off">手绘关闭</option><option value="dark">补黑</option><option value="white">补白</option><option value="restore">恢复原状</option>
      </select>
      <label class="row">笔径 <input id="detailRadius" type="range" min="1" max="18" value="7"><output id="detailMM"></output></label>
      <button id="detailUndo" title="撤回上一笔">撤笔</button>
     </div>
     <label id="detailReplaceLabel"><input type="checkbox" id="detailReplace">允许修改手动固定层</label>
     <div id="detailStats" role="status"></div>
     <div class="row detailActions"><small>仅修改框内人物，支持撤销</small><button id="detailCancel" class="outline">取消</button><button id="detailApply" class="primary">应用优化</button></div>
    </div>
   </div>`);
  $('dialog').className='detailWindow';
  const map=$('detailMap'),ctx=map.getContext('2d'),pen=$('detailPen'),after=$('detailAfter');
  const layer=$('detailLayer'),range=$('detailSide'),steps=$('detailSteps'),width=$('detailWidth'),radius=$('detailRadius');
  const op=$('detailMode'),replace=$('detailReplace'),undo=$('detailUndo');
  const mm=60/N,base=state.base-1,[black,gray,white]=state.ends;
  const before=document.createElement('canvas');before.width=before.height=N;
  const img=new ImageData(N,N);paintBuffer(img.data,zmap);before.getContext('2d').putImageData(img,0,0);
  const saved=state.detailBox;
  const valid=saved&&[saved.x,saved.y,saved.side].every(Number.isInteger)&&
   saved.side>=32&&saved.side<=384&&saved.x>=0&&saved.y>=0&&saved.x+saved.side<=N&&saved.y+saved.side<=N;
  let box=valid?{x:saved.x,y:saved.y,side:saved.side}:{x:432,y:432,side:160};
  let mode=valid?'model':'risk',crop,next,oldRisk,risk,brush=new Map(),history=[],drag,stroke,raf=0;
  const colors=toneColors(false),flags=[null,[251,52,93],[255,148,0],[0,201,234]];
  layer.min=black+1;layer.max=white;layer.value=gray+1;
  range.value=box.side;
  $('detailScope').textContent=currentRegion()?.name||'未分区人物';
  $('detailReplaceLabel').hidden=!state.local;
  function drawMap(){
   const {x,y,side}=box;
   ctx.drawImage(before,0,0);
   ctx.fillStyle='#0a192a77';ctx.beginPath();ctx.rect(0,0,N,N);ctx.rect(x,y,side,side);ctx.fill('evenodd');
   ctx.strokeStyle='#072c36';ctx.lineWidth=7;ctx.strokeRect(x,y,side,side);
   ctx.strokeStyle='#3effd2';ctx.lineWidth=4;ctx.strokeRect(x,y,side,side);
   $('detailSize').textContent=(side*mm).toFixed(1)+' mm';
   range.value=side;slider(range);
  }
  function drawCrop(canvas,levels,marks){
   const c=canvas.getContext('2d'),{size,pad}=crop,side=box.side,L=+layer.value;
   if(mode==='paths'){
    const absolute=levels.map(v=>v?v+base:0);
    const lines=estimatePaths(absolute,L+base,+width.value,crop);
    c.save();c.fillStyle='#334152';c.fillRect(0,0,512,512);
    const scale=512/(side*mm);c.scale(scale,scale);c.translate(-pad*mm,-pad*mm);
    c.lineCap=c.lineJoin='round';
    for(const factor of [1,.77]){
     c.lineWidth=+width.value*factor;c.strokeStyle=factor===1?'#94a5af':'#fff';
     c.beginPath();
     for(let j=0;j<lines.length;j+=5)if(lines[j+4]){
      c.moveTo(lines[j],lines[j+1]);c.lineTo(lines[j+2],lines[j+3]);
     }
     c.stroke();
    }
    c.restore();return;
   }
   const small=document.createElement('canvas');small.width=small.height=side;
   const b=small.getContext('2d'),image=b.createImageData(side,side);
   for(let j=0,k=0;j<side;j++)for(let i=0,p=(pad+j)*size+pad;i<side;i++,k+=4,p++){
    const col=mode==='risk'&&crop.editable[p]&&marks[p]?flags[marks[p]]:colors[levels[p]];
    image.data[k]=col[0];image.data[k+1]=col[1];image.data[k+2]=col[2];image.data[k+3]=255;
   }
   b.putImageData(image,0,0);c.imageSmoothingEnabled=false;c.drawImage(small,0,0,512,512);
  }
  function update(){
   if(raf)cancelAnimationFrame(raf);raf=0;
   const L=+layer.value,W=+width.value;
   if(!crop)crop=detailCrop(box,replace.checked);
   const {levels,editable,size}=crop;
   oldRisk??=detailRisk(levels,size,L,W);
   next=detailChange(crop,L,oldRisk,op.value,+steps.value,brush,state.ends,W);
   risk=detailRisk(next,size,L,W);
   let a=0,b=0,changes=0,allowed=0;
   for(let p=0;p<levels.length;p++)if(editable[p]){
    allowed++;if(oldRisk[p])a++;if(risk[p])b++;if(levels[p]!==next[p])changes++;
   }
   for(const el of [steps,layer,radius])slider(el);
   steps.disabled=op.value==='manual';radius.disabled=pen.value==='off';
   $('detailHeight').textContent='第 '+(base+L)+' 层 · '+palette(state.codes[codeOf(L)]).name;
   $('detailMM').textContent=(radius.value*mm).toFixed(2)+' mm';
   $('detailAmount').textContent=steps.value+' 级';
   $('detailApply').disabled=!changes;undo.disabled=!history.length;
   $('detailStats').textContent=allowed?'预计风险面积 '+(a*mm*mm).toFixed(2)+' → '+(b*mm*mm).toFixed(2)+' mm² · 改动 '+changes.toLocaleString()+' 点':'框内没有可编辑点，请检查分区与固定层';
   $('detailHint').textContent=mode==='paths'?'模拟按固定线宽估算，细节可能与变线宽切片不同。线宽设置仅用于检查和优化。':
    pen.value!=='off'?'在优化后画面上涂抹，可补黑、补白或恢复原状。检查层用于分析，画笔修改实际高度。':
    op.value==='islands'?'沿小亮块的长边留出一段走线。青色标记适用此操作。没有青色时，可切换优化方式。':'按检查层区分亮暗。风险面积按线宽估算，请同时检查笔画是否完整。';
   $('detailStats').classList.toggle('warn',b>a||!allowed);
   $('detailKey').hidden=mode!=='risk';
   for(const btn of all('[data-detail]')){
    const on=btn.dataset.detail===mode;btn.classList.toggle('active',on);btn.setAttribute('aria-pressed',on);
   }
   drawCrop($('detailBefore'),levels,oldRisk);drawCrop(after,next,risk);
  }
  function request(){if(!raf)raf=requestAnimationFrame(update)}
  function locate(cx,cy,side){
   const x=clamp(Math.round(cx-side/2),0,N-side),y=clamp(Math.round(cy-side/2),0,N-side);
   if(x===box.x&&y===box.y&&side===box.side)return;
   box={x,y,side};crop=oldRisk=null;history=[];brush.clear();drawMap();request();
  }
  const position=(e,el,n)=>{
   const b=el.getBoundingClientRect();
   return [clamp((e.clientX-b.left)*n/b.width,0,n-1),clamp((e.clientY-b.top)*n/b.height,0,n-1)];
  };
  map.onpointerdown=e=>{
   if(e.button!==0||drag)return;
   map.setPointerCapture(e.pointerId);map.focus({preventScroll:true});drag=position(e,map,N);
  };
  map.onpointermove=e=>{
   if(!drag)return;
   const [x,y]=position(e,map,N),[a,b]=drag,delta=Math.max(Math.abs(a-x),Math.abs(b-y));
   if(delta>6)locate((a+x)/2,(b+y)/2,clamp(Math.round(delta),32,384));
  };
  map.onpointerup=e=>{
   if(!drag)return;
   const [x,y]=position(e,map,N);
   if(Math.max(Math.abs(drag[0]-x),Math.abs(drag[1]-y))<=6)locate(x,y,box.side);
   else map.onpointermove(e);
   drag=null;
  };
  map.onlostpointercapture=()=>drag=null;
  map.onkeydown=e=>{
   if(!e.key.startsWith('Arrow'))return;
   e.preventDefault();const delta=e.shiftKey?8:1;
   locate(box.x+box.side/2+delta*((e.key==='ArrowRight')-(e.key==='ArrowLeft')),
    box.y+box.side/2+delta*((e.key==='ArrowDown')-(e.key==='ArrowUp')),box.side);
  };
  range.oninput=()=>locate(box.x+box.side/2,box.y+box.side/2,+range.value);
  for(const el of [width,layer])el.oninput=()=>{oldRisk=null;request()};
  for(const btn of all('[data-detail]'))btn.onclick=()=>{mode=btn.dataset.detail;update()};
  replace.onchange=()=>{crop=null;update()};
  steps.oninput=radius.oninput=request;
  op.onchange=()=>{if(op.value==='manual'&&pen.value==='off')pen.value='white';pen.onchange()};
  pen.onchange=()=>{
   after.classList.toggle('painting',pen.value!=='off');
   if(pen.value!=='off'&&mode==='paths')mode='model';
   update();
  };
  function dab(e){
   if(!stroke||!crop)return;
   const [x,y]=position(e,after,box.side),[u,v]=stroke,diam=+radius.value,r=diam/2;
   const value=pen.value==='dark'?1:pen.value==='white'?white:0;
   const length=Math.max(1,Math.ceil(Math.hypot(x-u,y-v)));
   for(let k=1;k<=length;k++){
    const cx=Math.round(u+(x-u)*k/length),cy=Math.round(v+(y-v)*k/length);
    for(let j=-Math.floor(r);j<=r;j++)for(let i=-Math.floor(r);i<=r;i++){
     if(i*i+j*j>r*r)continue;
     const p=(cy+j+crop.pad)*crop.size+cx+i+crop.pad;
     if(crop.editable[p])brush.set(p,value);
    }
   }
   stroke=[x,y];request();
  }
  after.onpointerdown=e=>{
   if(e.button!==0||stroke||pen.value==='off')return;
   if(raf)update();
   after.setPointerCapture(e.pointerId);history.push(new Map(brush));if(history.length>20)history.shift();
   stroke=position(e,after,box.side);dab(e);
  };
  after.onpointermove=e=>{
   const cursor=$('detailCursor');
   if(pen.value==='off'){cursor.hidden=true;return}
   cursor.hidden=false;
   const b=after.getBoundingClientRect();
   cursor.style.width=cursor.style.height=radius.value*b.width/box.side+'px';
   cursor.style.left=(e.clientX-b.left)+'px';cursor.style.top=(e.clientY-b.top)+'px';
   dab(e);
  };
  after.onpointerleave=()=>$('detailCursor').hidden=true;
  after.onpointerup=e=>{dab(e);stroke=null};
  after.onlostpointercapture=()=>stroke=null;
  undo.onclick=()=>{if(history.length)brush=history.pop();update()};
  $('detailCancel').onclick=closeDialog;
  $('dialog').addEventListener('close',()=>{if(raf)cancelAnimationFrame(raf)},{once:true});
  $('detailApply').onclick=()=>{
   update();if($('detailApply').disabled)return;
   save();state.detailBox={...box};state.local=detailCommit(crop,next);closeDialog();
   slices.reset();setView('flat');setTool('inspect');render();
   toast('局部优化已写入工程 · Ctrl+Z 撤销');
  };
  drawMap();update();
 };
}
