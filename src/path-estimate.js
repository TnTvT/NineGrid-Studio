// Approximate a 60 mm slice from its mask. Distances are in sample pitches.
// Extract inset contours using marching squares, then fill diagonally.
function estimatePaths(levels,layer,width,crop){
 const pitch=60/N;
 return estimateSquare(levels,layer,width,pitch,crop?.size||N,crop?.x||0,crop?.y||0);
}
function estimateSquare(levels,layer,width,step,N,originX,originY){
 const stride=N+2,space=width/step;
 const d=new Float32Array(stride*stride),diag=Math.SQRT2;
 for(let y=1;y<=N;y++)for(let x=1,p=y*stride+1,i=(y-1)*N;x<=N;x++,p++,i++){
  if(levels[i]>=layer)d[p]=Math.min(d[p-1]+1,d[p-stride]+1,d[p-stride-1]+diag,d[p-stride+1]+diag);
 }
 for(let y=N;y>=1;y--)for(let x=N,p=y*stride+N;x>=1;x--,p--){
  if(d[p])d[p]=Math.min(d[p],d[p+1]+1,d[p+stride]+1,d[p+stride-1]+diag,d[p+stride+1]+diag);
 }
 const out=[];
 let lastX,lastY;
 function move(x,y,w=0){
  if(lastX!==undefined&&(lastX!==x||lastY!==y))out.push(lastX,lastY,x,y,w);
  lastX=x;lastY=y;
 }
 function contour(offset){
  // Each crossing is keyed by a grid edge, not by a rounded coordinate.
  const links=new Map();
  function connect(a,b){
   if(links.size>220000)throw Error('轮廓过多，请先合并细碎色块，或导入切片');
   if(!links.has(a))links.set(a,[]);
   if(!links.has(b))links.set(b,[]);
   links.get(a).push(b);links.get(b).push(a);
  }
  for(let y=0;y<=N;y++)for(let x=0,i=y*stride;x<=N;x++,i++){
   const a=d[i]>=offset,b=d[i+1]>=offset,c=d[i+stride+1]>=offset,f=d[i+stride]>=offset;
   if(a===b&&b===c&&c===f)continue;
   const t=i*2,r=t+3,s=t+2*stride,l=t+1;
   if(a===c&&b===f){
    if(a){connect(t,l);connect(s,r)}else{connect(t,r);connect(s,l)}
   }else{
    const list=[];
    if(a!==b)list.push(t);if(b!==c)list.push(r);if(c!==f)list.push(s);if(f!==a)list.push(l);
    connect(list[0],list[1]);
   }
  }
  const seen=new Set();
  for(const start of links.keys()){
   if(seen.has(start))continue;
   let key=start,prev=-1;
   for(;;){
    const p=key>>1,v=key&1;
    const fract=(offset-d[p])/(d[p+(v?stride:1)]-d[p]);
    move((p%stride-.5+(v?0:fract))*step,((p/stride|0)-.5+(v?fract:0))*step,prev<0?0:width);
    if(seen.has(key))break;
    seen.add(key);
    const [a,b]=links.get(key);
    const next=a===prev?b:a;
    prev=key;key=next;
   }
  }
 }
 // Keep a one-bead ridge when its centre falls on an integer sample.
 contour(.5+space*1.45);contour(Math.min(.5+space*.5,Math.floor(space*.5)+.96));
 let reverse=false;
 const inset=space*2.20+.5;
 const full=Math.round(60/step),phase=layer%2?originX-originY:N-full+originX+originY;
 for(let intercept=-full;intercept<=full;intercept+=space*diag*.94){
  const off=Math.round(intercept)+phase,left=Math.max(0,-off),right=Math.min(N,N-off);
  let drawing=false,ax,ay,bx,by;
  for(let i=left;i<=right;i++){
   const x=reverse?right-1-(i-left):i,y=layer%2?x+off:N-1-x-off;
   if(i===right||d[(y+1)*stride+x+1]<inset){
    if(drawing&&(ax!==bx||ay!==by)){move(ax,ay);move(bx,by,width)}
    drawing=false;continue;
   }
   bx=(x+.5)*step;by=(y+.5)*step;
   if(!drawing){ax=bx;ay=by;drawing=true}
  }
  reverse=!reverse;
 }
 return new Float32Array(out);
}
