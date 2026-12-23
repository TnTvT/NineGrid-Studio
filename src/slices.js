// Print positions are absolute (including the backplate). The editing mesh
// always stays at full height, even during export from a single-layer view.
const slices=(()=>{
 const levels=plane(),range=$('sliceRange');
 let baseLayers=0,total=0,current=0,only=false,coverage=[];
 const zAt=n=>n<=baseLayers?(n+1)*100:state.base*100+(n-baseLayers)*80;
 const material=n=>codeOf(Math.max(0,n-baseLayers));
 function sync(highest){
  paths.invalidate();
  const atTop=current===0||current===total;
  baseLayers=state.base-1;
  total=baseLayers+Math.round((highest-state.base*100)/80);
  coverage=new Uint32Array(total+1);
  for(let i=0;i<area;i++){
   const n=baseLayers+Math.floor((zmap[i]-state.base*100+40)/80);
   levels[i]=n;coverage[n]++;
  }
  for(let i=total-1;i>0;i--)coverage[i]+=coverage[i+1];
  if(!paths.frames)current=atTop?total:Math.min(total,current);
  update();
 }
 function update(){
  const frames=paths.frames,count=frames?.length||total,f=frames?.[current-1];
  range.max=count;
  const stops=[];
  for(let n=1;n<=count;n++){
   const color=frames?frames[n-1].color:palette(state.codes[material(n)]).hex;
   stops.push(color+' '+(100*(n-1)/count)+'% '+(100*n/count)+'%');
  }
  range.style.setProperty('--rail','linear-gradient(90deg,'+stops.join(',')+')');
  const stock=f?{hex:f.color,name:DATA.colors.find(c=>c.hex.toUpperCase()===f.color)?.name||'T'+f.tool}:palette(state.codes[material(current)]);
  const z=f?f.z.toFixed(Math.round(f.z*1000)%10?3:2):(zAt(current)/1000).toFixed(2);
  const pct=coverage[current]*100/area;
  range.value=current;
  $('sliceNumber').textContent='第 '+current+' / '+count+' 层';
  $('sliceZ').textContent=z+' mm';
  $('sliceChip').style.background=stock.hex;
  const [r,g,b]=RGB(stock.hex);
  $('workspace').classList.toggle('lightSlice',only&&.299*r+.587*g+.114*b>160);
  $('sliceLabel').textContent=stock.name;
  $('sliceStock').title=f?'T'+f.tool+' · '+f.color:stock.series+' · '+stock.name+' '+stock.code;
  const segment=f?'切片':current<=baseLayers?'背板':current<=baseLayers+state.ends[2]?'人物':'纯色';
  $('sliceStats').textContent=segment+' · 覆盖 '+(pct<.01?'<0.01':+pct.toFixed(2))+'%';
  range.setAttribute('aria-valuetext',$('sliceNumber').textContent+'，'+segment+'，'+z+' mm，'+stock.name);
  $('slicePrev').disabled=current===1;$('sliceNext').disabled=current===count;
  $('sliceFull').disabled=current===total&&!only&&!paths.active;
  $('sliceHelpText').textContent=f?'切片回放':paths.active?'模拟说明':'按模型估算';
  if(paths.active)paths.layer(current,stock.hex,!f||(current<=total&&Math.abs(f.z*1000-zAt(current))<.5));
  for(const b of [$('sliceStack'),$('sliceOnly'),$('slicePaths')]){
   const selected=paths.active?b.id==='slicePaths':b.id===(only?'sliceOnly':'sliceStack');
   b.classList.toggle('active',selected);b.setAttribute('aria-pressed',selected);
  }
 }
 function move(n,single=only){
  current=clamp(n,1,paths.frames?.length||total);only=single;update();relief.update();
 }
 function mode(active,single=false,n=current){
  paths.setActive(active);move(n,single);layout();
 }
 function setup(){
  paths.setup();
  range.oninput=()=>move(+range.value);
  $('slicePrev').onclick=()=>move(current-1);
  $('sliceNext').onclick=()=>move(current+1);
  $('sliceStack').onclick=()=>mode(false);
  $('sliceOnly').onclick=()=>mode(false,true);
  $('slicePaths').onclick=()=>mode(true);
  $('sliceFull').onclick=()=>mode(false,false,total);
  $('sliceHelp').onclick=()=>paths.active?paths.help():dialog('逐层预览','<p>累积显示打印到当前层的形状和近似混色。单层只显示这层有材料的位置，颜色取自当前耗材。覆盖率按整张 60 mm 方板计算。</p><p>首层 0.20 mm，背板其余层 0.10 mm，浮雕每层 0.08 mm。选中滑块后可用方向键逐层查看，Home 和 End 跳到首层和末层。</p><p>点「走线」可按线宽模拟或导入 Bambu Studio 切片。导出始终包含当前工程的完整模型。</p>');
 }
 return {setup,sync,levels,showPaths:()=>mode(true),leavePaths:()=>mode(false),
  reset(){paths.reset();current=total=0;only=false},
  frame(){
   const colors=toneColors(false);
   return {current,only,baseLayers,z:zAt(current),bottom:current===1?0:zAt(current-1),
    colors,ink:RGB(palette(state.codes[material(current)]).hex)};
  }
 };
})();
