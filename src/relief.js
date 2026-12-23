/* Orthographic height field. Project front-to-back columns, hiding spans behind the near surface.
   All coordinates are derived from the same micrometre grid used for 3MF export. */
const relief=(()=>{
 let yaw=-.32,tilt=.72,raf;
 const canvas=$('model'),ctx=canvas.getContext('2d');
 function paint(){
  raf=0;if(view!=='model')return;
  if(paths.active){paths.paint(ctx);return}
  const {current,only,baseLayers,z:ceiling,bottom,colors,ink}=slices.frame();
  if(!current)return;
  const levels=slices.levels;
  const n=clamp(Math.round(displaySize*1.55*devicePixelRatio*zoom),540,1580);
  if(canvas.width!==n)canvas.width=canvas.height=n;
  const out=ctx.createImageData(n,n),buf=out.data;
  const cs=Math.cos(yaw),sn=Math.sin(yaw),ct=Math.cos(tilt),st=Math.sin(tilt);
  const span=1.48,ppu=n/span,sx=cs*N,sy=sn*N;
  const top=new Int32Array(n);top.fill(n);
  const base=state.base*100,center=maxZ()/2;
  // Each scan line advances by at most 0.7 output pixels.
  const step=.68/Math.max(ppu,N);
  for(let v=.715;v>=-.715;v-=step){
   let x0=N*.5+v*sy-sx*span*.5,y0=N*.5+v*sx+sy*span*.5;
   const yMid=n*.5+v*ct*ppu,foot=Math.round(yMid+(center-(only?bottom:0))/60000*st*ppu);
   for(let col=0;col<n;col++,x0+=sx/ppu,y0-=sy/ppu){
    if(x0<0||x0>=N||y0<0||y0>=N)continue;
    const j=(y0|0)*N+(x0|0),level=levels[j];
    if(only&&level<current)continue;
    const z=level>=current?ceiling:base+80*(level-baseLayers);
    const edge=Math.round(yMid-(z-center)/60000*st*ppu);
    if(edge>=top[col])continue;
    const stop=Math.min(Math.max(foot,edge+1),top[col]);
    const grad=(Math.min(current,level)-Math.min(current,levels[Math.max(0,j-N-1)]))*.018;
    const light=only?1:clamp(.98+grad,.7,1.16);
    const surface=only?ink:colors[Math.max(0,Math.min(current,level)-baseLayers)];
    for(let row=edge;row<stop;row++){
     const k=(row*n+col)*4;
     const side=row>edge+1,depth=z-(row-edge)*60000/(ppu*st);
     const color=side&&!only?colors[Math.max(0,Math.ceil((depth-base)/80))]:surface;
     const l=side?.65:light;
     buf[k]=color[0]*l;buf[k+1]=color[1]*l;buf[k+2]=color[2]*l;buf[k+3]=255;
    }
    top[col]=edge;
   }
  }
  ctx.putImageData(out,0,0);
 }
 const queue=()=>{if(!raf)raf=requestAnimationFrame(paint)};
 return {
  update:queue,
  rotate(x,y){yaw+=x*.009;tilt=clamp(tilt+y*.009,.04,1.49);queue()},
  reset(){yaw=-.32;tilt=.72;queue()}
 };
})();
