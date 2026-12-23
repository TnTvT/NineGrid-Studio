// Print positions are absolute (including the backplate). The editing mesh
// always stays at full height, even during export from a single-layer view.
const slices=(()=>{
 const levels=plane(),range=$('sliceRange');
 let baseLayers=0,total=0,current=0,only=false,coverage=[];
 const zAt=n=>n<=baseLayers?(n+1)*100:state.base*100+(n-baseLayers)*80;
 const material=n=>codeOf(Math.max(0,n-baseLayers));
 function sync(highest){
  const atTop=current===0||current===total;
  baseLayers=state.base-1;
  total=baseLayers+Math.round((highest-state.base*100)/80);
  coverage=new Uint32Array(total+1);
  for(let i=0;i<area;i++){
   const n=baseLayers+Math.floor((zmap[i]-state.base*100+40)/80);
   levels[i]=n;coverage[n]++;
  }
  for(let i=total-1;i>0;i--)coverage[i]+=coverage[i+1];
  current=atTop?total:Math.min(total,current);
  range.max=total;
  const stops=[];
  for(let n=1;n<=total;n++){
   const color=palette(state.codes[material(n)]).hex;
   stops.push(color+' '+(100*(n-1)/total)+'% '+(100*n/total)+'%');
  }
  range.style.setProperty('--rail','linear-gradient(90deg,'+stops.join(',')+')');
  update();
 }
 function update(){
  const stock=palette(state.codes[material(current)]),z=(zAt(current)/1000).toFixed(2);
  const pct=coverage[current]*100/area;
  range.value=current;
  $('sliceNumber').textContent='第 '+current+' / '+total+' 层';
  $('sliceZ').textContent=z+' mm';
  $('sliceChip').style.background=stock.hex;
  const [r,g,b]=RGB(stock.hex);
  $('workspace').classList.toggle('lightSlice',only&&.299*r+.587*g+.114*b>160);
  $('sliceLabel').textContent=stock.name;
  $('sliceStock').title=stock.series+' · '+stock.name+' '+stock.code;
  const segment=current<=baseLayers?'背板':current<=baseLayers+state.ends[2]?'人物':'纯色';
  $('sliceStats').textContent=segment+' · 覆盖 '+(pct<.01?'<0.01':+pct.toFixed(2))+'%';
  range.setAttribute('aria-valuetext',$('sliceNumber').textContent+'，'+segment+'，'+z+' mm，'+stock.name);
  $('slicePrev').disabled=current===1;$('sliceNext').disabled=current===total;
  $('sliceFull').disabled=current===total&&!only;
  for(const b of [$('sliceStack'),$('sliceOnly')]){
   const selected=only===(b.id==='sliceOnly');
   b.classList.toggle('active',selected);b.setAttribute('aria-pressed',selected);
  }
 }
 function move(n,single=only){
  current=clamp(n,1,total);only=single;update();relief.update();
 }
 function setup(){
  range.oninput=()=>move(+range.value);
  $('slicePrev').onclick=()=>move(current-1);
  $('sliceNext').onclick=()=>move(current+1);
  $('sliceStack').onclick=()=>move(current,false);
  $('sliceOnly').onclick=()=>move(current,true);
  $('sliceFull').onclick=()=>move(total,false);
  $('sliceHelp').onclick=()=>dialog('逐层预览','<p>累积显示打印到当前层的形状和近似混色。单层只显示这层有材料的位置，颜色取自当前耗材。覆盖率按整张 60 mm 方板计算。</p><p>首层 0.20 mm，背板其余层 0.10 mm，浮雕每层 0.08 mm。选中滑块后可用方向键逐层查看，Home 和 End 跳到首层和末层。</p><p>按模型高度估算，未模拟喷嘴宽度、走线和细缝合并。导出始终包含完整模型，实际路径请用 Bambu Studio 确认。</p>');
 }
 return {setup,sync,levels,reset(){current=total=0;only=false},
  frame(){
   const colors=toneColors(false);
   return {current,only,baseLayers,z:zAt(current),bottom:current===1?0:zAt(current-1),
    colors,ink:RGB(palette(state.codes[material(current)]).hex)};
  }
 };
})();
