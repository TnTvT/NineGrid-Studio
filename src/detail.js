// Work on the selected print layer, retaining a halo for neighbouring
// geometry. Only the inner square can be committed to the project.
function detailCrop(box,replace=false){
 const pad=28,size=box.side+2*pad,x=box.x-pad,y=box.y-pad;
 const levels=new Uint8Array(size*size),editable=new Uint8Array(levels.length);
 const base=state.base*100;
 for(let j=0,p=0;j<size;j++)for(let i=0;i<size;i++,p++){
  if(i+x<0||i+x>=N||j+y<0||j+y>=N)continue;
  const k=(y+j)*N+x+i;
  levels[p]=Math.round((zmap[k]-base)/80);
  if(i<pad||i>=size-pad||j<pad||j>=size-pad)continue;
  editable[p]=!seg[k]&&regionIds[k]===activeRegion&&!hiddenPixel(k)&&
   !currentRegion()?.locked&&(replace||!state.local?.[k]);
 }
 return {x,y,size,pad,levels,editable};
}
// A disk that fits entirely inside a feature represents a possible bead
// centre. Reconstruct reachable pixels and separate isolated islands.
function detailRisk(levels,size,layer,width){
 const high=levels.map(l=>Number(l>=layer)),risk=new Uint8Array(high.length);
 const radius=width*N/120,r=Math.floor(radius),disk=[0];
 for(let y=-r;y<=r;y++)for(let x=-r;x<=r;x++){
  if((x||y)&&x*x+y*y<=radius*radius)disk.push(y*size+x);
 }
 const queue=new Uint32Array(high.length),visited=new Uint8Array(high.length);
 let count=0;
 for(let y=r;y<size-r;y++)for(let x=r,p=y*size+r;x<size-r;x++,p++){
  const value=high[p];
  let fits=true;
  for(const d of disk)if(high[p+d]!==value){fits=false;break}
  if(!fits)continue;
  for(const d of disk)risk[p+d]=1;
  if(value){queue[count++]=p;visited[p]=1}
 }
 const four=[1,-1,size,-size];
 for(let j=0;j<count;j++){
  const p=queue[j];
  if(p<size||p>=high.length-size||p%size===0||p%size===size-1)continue;
  for(const d of four)if(high[p+d]&&!visited[p+d]){
   visited[p+d]=1;queue[count++]=p+d;
  }
 }
 for(let p=0;p<high.length;p++)risk[p]=risk[p]?0:!high[p]?1:visited[p]?2:3;
 return risk;
}
// Fit a bead in isolated highlights without merging them with neighbours.
// Score possible centres by overlap, preferring clearance from other ink.
function fitIslands(crop,layer,risk,steps,width,next,firstGray){
 const {size:s,levels,editable}=crop;
 const labels=new Uint32Array(levels.length),queue=new Uint32Array(levels.length);
 const disk=[],border=[],r=width*N/120+.35*(steps-1),r2=r+3;
 for(let j=-Math.floor(r2);j<=r2;j++)for(let i=-Math.floor(r2);i<=r2;i++){
  const d=Math.hypot(i,j);
  if(d<=r)disk.push(j*s+i);else if(d<=r2)border.push(j*s+i);
 }
 const four=[-s,1,s,-1];
 for(let seed=0;seed<levels.length;seed++){
  if(risk[seed]!==3||!editable[seed]||labels[seed])continue;
  const id=seed+1;
  let count=1,inside=true;
  labels[seed]=id;queue[0]=seed;
  for(let i=0;i<count;i++){
   const p=queue[i];
   if(!editable[p]){inside=false;continue}
   for(const d of four)if(risk[p+d]===3&&!labels[p+d]){
    queue[count++]=p+d;labels[p+d]=id;
   }
  }
  if(!inside||count<4)continue;
  // A round point can disappear even at nominal line width. Extend
  // along the principal axis so the slicer has room for a short run.
  let sx=0,sy=0,xx=0,yy=0,xy=0;
  for(let i=0;i<count;i++){
   const x=queue[i]%s,y=Math.floor(queue[i]/s);
   sx+=x;sy+=y;xx+=x*x;yy+=y*y;xy+=x*y;
  }
  const angle=.5*Math.atan2(2*(xy-sx*sy/count),xx-yy-(sx*sx-sy*sy)/count);
  const dx=Math.cos(angle),dy=Math.sin(angle),len=steps+1;
  const run=new Set();
  for(let t=-len;t<=len;t++)run.add(Math.round(t*dx)+Math.round(t*dy)*s);
  const footprint=new Set(),margin=new Set();
  for(const offset of run){
   for(const d of disk)footprint.add(d+offset);
   for(const d of border)margin.add(d+offset);
  }
  for(const d of footprint)margin.delete(d);
  let best=-Infinity,center=-1;
  for(let i=0;i<count;i++){
   const p=queue[i];
   let score=0,ok=true;
   for(const d of footprint){
    if(labels[p+d]===id)score++;
    else if(!editable[p+d]||next[p+d]>=layer){ok=false;break}
   }
   if(!ok)continue;
   for(const d of margin)if(labels[p+d]!==id&&next[p+d]>=layer){
    score-=.85;
    if(four.some(k=>footprint.has(d+k))){ok=false;break}
   }
   if(!ok)continue;
   if(score>best){best=score;center=p}
  }
  if(center<0||best<0)continue;
  const value=levels[center]===firstGray?firstGray+1:levels[center];
  for(const d of footprint)if(next[center+d]<layer)next[center+d]=value;
 }
}
function detailChange(crop,layer,risk,op,steps,brush,ends,width){
 const {size:s,levels,editable}=crop;
 const around=[-s,1-s,1,1+s,s,s-1,-1,-1-s];
 const next=levels.slice();
 const safe=l=>l===ends[0]+1?ends[0]:l;
 // Restrict growth to one pixel per pass. Consecutive neighbours are
 // checked on the live contour to avoid cutting a stroke or joining holes.
 if(op==='islands')fitIslands(crop,layer,risk,steps,width,next,ends[0]+1);
 for(let pass=0;pass<steps&&op!=='manual'&&op!=='islands';pass++){
  const old=next.slice();
  for(let j=0;j<old.length;j++){
   const p=pass%2?old.length-1-j:j;
   if(!editable[p])continue;
   const bright=old[p]>=layer;
   if((op==='bold'&&!bright)||((op==='light'||op==='gap')&&bright))continue;
   let n=0,candidate=0,transitions=0,near=false;
   for(let k=0;k<8;k++){
    const q=p+around[k];
    if((next[q]>=layer)!==(next[p+around[(k+1)%8]]>=layer))transitions++;
    if((old[q]>=layer)===bright||!editable[q])continue;
    n++;
    if(k%2===0||op==='smooth'){
     const v=safe(old[q]);
     if((v>=layer)===bright)continue;
     if(!candidate||Math.abs(v-layer)<Math.abs(candidate-layer))candidate=v;
    }
    if(risk[q]===2||risk[q]===3||old[q]!==levels[q])near=true;
   }
   if(!candidate)continue;
   if(op==='smooth'){
    if(n<5)continue;
   }else if(op==='gap'){
    if(!near||transitions!==2)continue;
    // Avoid consuming a narrow dark stroke to rescue a white opening.
    if(risk[p]===1&&n>=3)continue;
   }
   next[p]=candidate;
  }
 }
 for(const [p,value] of brush)if(editable[p])next[p]=value||levels[p];
 return next;
}
function detailCommit(crop,next){
 const result=state.local?.slice()||plane(),{levels,editable,size,x,y}=crop;
 for(let p=0;p<levels.length;p++)if(editable[p]&&levels[p]!==next[p]){
  result[(y+Math.floor(p/size))*N+x+p%size]=next[p];
 }
 return result;
}
