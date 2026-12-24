let originalSettings;
function loadArtwork(pix,title,isDemo,settings=null,key=null){
 closeTone();writeDraft();slices.reset();
 draftKey=key||crypto.randomUUID();draftDirty=false;
 demo=isDemo;analyze(pix);state=fresh();selected=0;part='person';activeRegion=0;grid=false;
 if(!demo){
  strokes=null;estimateChroma();separate();
  const standard=smartChoices(histogram)[0];
  state.preset=standard?.name||'自动曲线';state.curve=standard?.points||structuredClone(DATA.curves['自动曲线']);
  let ar=0,ag=0,ab=0,n=0;
  for(let i=0;i<area;i++){
   const d=Math.abs(hues[i]-firstHue);if(chroma[i]<=chromaFloor||Math.min(d,360-d)>25)continue;
   ar+=pix[3*i];ag+=pix[3*i+1];ab+=pix[3*i+2];n++;
  }
  if(n){
   const diff=c=>{const [r,g,b]=RGB(c.hex);return (r-ar/n)**2+(g-ag/n)**2+(b-ab/n)**2};
   const swatch=[ar,ag,ab].map(sum=>Math.round(sum/n)).join(',');
   const known={'122,202,191':'10605','170,209,201':'11601','59,26,90':'10701'};
   state.codes[3]=known[swatch]||[...DATA.colors].sort((a,b)=>diff(a)-diff(b))[0].code;
  }
 }
 originalSettings=structuredClone(state);
 if(settings)state=settings;
 $('title').textContent=title;undoStack.length=redoStack.length=0;lastKey='';
 $('compare').title=demo?'拖动分界线对比优化原版 (C)':'与导入原图对比 (C)';
 $('reference').getContext('2d').putImageData(demo?refOut:original,0,0);
 setView('flat');setTool('inspect');fitView();refresh();
 if(!key&&draftDB)scheduleDraft();
}
async function importImage(file){
 if(!file)return;
 if(/\.(3mf|gcode)$/i.test(file.name))return paths.load(file);
 if(/\.ninegrid$/i.test(file.name))return openProject(file);
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)){toast('请选择 PNG、JPEG 或 WebP 图片');return}
 try{
  const image=await createImageBitmap(file);
  const side=Math.min(image.width,image.height),canvas=document.createElement('canvas');
  canvas.width=canvas.height=N;const ctx=canvas.getContext('2d');
  ctx.fillStyle='white';ctx.fillRect(0,0,N,N);
  ctx.drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,N,N);
  const data=ctx.getImageData(0,0,N,N).data,pixels=new Uint8Array(area*3);
  for(let i=0;i<area;i++)for(let c=0;c<3;c++)pixels[i*3+c]=data[i*4+c];
  loadArtwork(pixels,file.name.replace(/\.[^.]+$/,''),false);
  if(image.width!==image.height)toast('已按中心正方形取景，原文件保持不变');
  image.close();
 }catch{toast('无法读取图片，请检查文件')}
}
function setupApp(){
 $('dialog').setAttribute('aria-labelledby','dialogTitle');
 $('close').onclick=closeDialog;
 $('dialog').onclick=e=>{
  const box=$('dialog').getBoundingClientRect();
  if(e.target===$('dialog')&&(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom))closeDialog()
 };
 $('saveProject').onclick=saveProject;
 $('openProject').onclick=()=>$('projectFile').click();
 $('projectFile').onchange=e=>{
  const file=e.target.files[0];e.target.value='';
  if(!file)return;
  if(!/\.ninegrid$/i.test(file.name)){
   toast('请选择 .ninegrid 工程。切片文件请在「3D 视图 → 走线」中导入。');return;
  }
  openProject(file);
 };
 $('name').onclick=()=>{
  dialog('作品名称','<form><input aria-label="作品名称" type="text" maxlength="55" required><button class="primary">确定</button></form>');
  const el=$('dialogBody').querySelector('input');el.value=$('title').textContent;el.select();
  el.form.onsubmit=e=>{e.preventDefault();if(el.value.trim())$('title').textContent=el.value.trim();scheduleDraft();closeDialog()};
 };
 $('undo').onclick=()=>restore(undoStack,redoStack);
 $('redo').onclick=()=>restore(redoStack,undoStack);
 $('reset').onclick=()=>{
  if(!demo){
   dialog('恢复初始参数','<p>重置当前图片的分色、曲线和耗材，或重新载入黑死牟示例。</p><button class="outline" id="demoBtn">载入黑死牟示例</button><button class="primary" id="resetBtn">重置当前图片</button>');
   $('demoBtn').onclick=()=>{closeDialog();loadArtwork(demoPixels,'黑死牟',true)};
   $('resetBtn').onclick=()=>{closeDialog();save();state=structuredClone(originalSettings);activeRegion=0;part='person';selected=0;refresh();setView('flat');setTool('inspect');fitView()};
   return;
  }
  save();state=fresh();selected=0;part='person';grid=false;refresh();setView('flat');setTool('inspect');fitView();toast('已恢复黑死牟的校准参数，可撤销');
 };
 $('import').onclick=()=>$('file').click();
 $('file').onchange=e=>{importImage(e.target.files[0]);e.target.value=''};
 document.ondragover=e=>{e.preventDefault();if(!document.querySelector('dialog[open]'))$('drop').hidden=false};
 $('drop').ondragleave=()=>$('drop').hidden=true;
 document.ondrop=e=>{e.preventDefault();$('drop').hidden=true;if(!document.querySelector('dialog[open]'))importImage(e.dataTransfer.files[0])};
 $('export').onclick=exportModel;
 document.addEventListener('keydown',e=>{
  if($('dialog').open||$('mergeDialog').open)return;
  if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey&&e.key.toLowerCase()==='o'){
   e.preventDefault();if(!e.repeat)$('openProject').click();return;
  }
  if(e.target.matches('input,select,textarea')){if(e.key==='Enter')e.target.blur();return}
  const k=e.key.toLowerCase();
  if(e.ctrlKey||e.metaKey){
   if(k==='s'){e.preventDefault();saveProject()}
   if(['z','y'].includes(k)){e.preventDefault();$(e.shiftKey||k==='y'?'redo':'undo').click()}
   return;
  }
  const toolKey={v:'inspect',h:'pan',i:'pick',e:'erase',b:'add',escape:'inspect'}[k];
  if(toolKey)setTool(toolKey);
  if(k==='c')$('compare').click();if(k==='g')$('grid').click();if(k==='f')fitView();
 });
}
async function start(){
 icons();setupMask();setupLayers();setupCurve();setupStage();setupRegions();setupSmart();setupRepair();setupMerge();setupTaper();setupDetail();slices.setup();setupApp();
 const [pix,ref]=await Promise.all([unpack(DATA.pixels),unpack(DATA.reference)]);
 demoPixels=new Uint8Array(pix);refZ=new Uint16Array(ref);paintBuffer(refOut.data,refZ,true);
 loadArtwork(demoPixels,'黑死牟',true);await setupDrafts();flush();$('busy').hidden=true;
}
start().catch(e=>{$('busy').textContent='载入失败，请使用新版 Chrome 或 Edge 打开。'+e.message;console.error(e)});
