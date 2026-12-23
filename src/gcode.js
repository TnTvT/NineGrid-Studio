// This reader runs in a disposable worker. Only numeric motion data leaves it.
// No commands from the input are executed or forwarded to a printer.
function toolpathReader(){
 const limit=48*1024*1024;
 const fail=msg=>{throw Error(msg)};
 async function read(file){
  if(file.size>160*1024*1024)fail('切片文件超过 160 MB');
  if(!/\.3mf$/i.test(file.name)){
   if(file.size>limit)fail('G-code 超过 48 MB');
   return file.text();
  }
  // Consult the central directory so entries using data descriptors also work.
  const tail=new DataView(await file.slice(-65557).arrayBuffer());
  let end=tail.byteLength-22;
  while(end>=0&&tail.getUint32(end,true)!==0x06054b50)end--;
  if(end<0)fail('无法识别 3MF 压缩包');
  const offset=tail.getUint32(end+16,true),size=tail.getUint32(end+12,true);
  if(size>4*1024*1024||offset+size>file.size)fail('不支持此 3MF 目录');
  const dir=new DataView(await file.slice(offset,offset+size).arrayBuffer());
  const plates=[];
  for(let at=0;at<size;){
   if(dir.getUint32(at,true)!==0x02014b50)fail('3MF 目录损坏');
   const u16=i=>dir.getUint16(at+i,true),u32=i=>dir.getUint32(at+i,true);
   const name=new TextDecoder().decode(new Uint8Array(dir.buffer,at+46,u16(28)));
   if(/^(?:Metadata\/)?plate_\d+\.gcode$/i.test(name))plates.push({method:u16(10),length:u32(20),bytes:u32(24),pos:u32(42)});
   at+=46+u16(28)+u16(30)+u16(32);
  }
  if(!plates.length)fail('这个 3MF 没有走线。请在 Bambu Studio 切片后导出单盘切片文件');
  if(plates.length>1)fail('请在 Bambu Studio 中单独导出需要查看的打印盘');
  const {method,length,bytes,pos}=plates[0];
  const local=new DataView(await file.slice(pos,pos+30).arrayBuffer());
  if(local.getUint32(0,true)!==0x04034b50||![0,8].includes(method))fail('不支持此压缩方式');
  const start=pos+30+local.getUint16(26,true)+local.getUint16(28,true);
  if(bytes>limit||start+length>file.size)fail('G-code 太大或文件不完整');
  let stream=file.slice(start,start+length).stream();
  if(method===8)stream=stream.pipeThrough(new DecompressionStream('deflate-raw'));
  const chunks=[],reader=stream.getReader();
  let count=0;
  for(;;){
   const {value,done}=await reader.read();if(done)break;
   count+=value.length;if(count>bytes)fail('解压数据超出声明长度');
   chunks.push(value);
  }
  if(count!==bytes)fail('切片数据不完整');
  return new Blob(chunks).text();
 }
 function parse(text){
  const colors=(/^; filament_colour\s*=\s*(.*)$/mi.exec(text)?.[1]||'').split(';').map(s=>/^#[\da-f]{6}$/i.test(s.trim())?s.trim().toUpperCase():null);
  const settings=key=>Number(new RegExp('^; '+key+'\\s*=\\s*([\\d.]+)','mi').exec(text)?.[1]);
  const fallback=settings('line_width')||settings('nozzle_diameter')||.42;
  const frames=[],objects=new Set();
  let frame,parts=[],x=0,y=0,e=0,relative=false,relativeE=true,tool=0,extruding=false;
  let width=fallback,feature=false,object=false,started=false,segments=0,arcs=0,explicit=false;
  let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity;
  function finish(){
   if(!frame)return;
   if(!parts.length)fail('此层没有可识别的模型路径，请使用单个九宫格模型的 Bambu 切片');
   frame.data=new Float32Array(parts);parts=[];frames.push(frame);
  }
  function add(a,b,c,d,w){
   if(![a,b,c,d,w].every(Number.isFinite)||Math.max(Math.abs(a),Math.abs(b),Math.abs(c),Math.abs(d))>1e4)fail('无效坐标');
   if(a===c&&b===d)return;
   if(++segments>1200000)fail('走线过多，请单独切片一件模型');
   if(w){
    if(w<.01||w>3)fail('异常挤出线宽');
    if(frame.tool!==undefined&&frame.tool!==tool)fail('暂不支持同一层多种耗材');
    frame.tool=tool;
    if(frames.length===0){
     xmin=Math.min(xmin,a,c);xmax=Math.max(xmax,a,c);
     ymin=Math.min(ymin,b,d);ymax=Math.max(ymax,b,d);
    }
   }
   parts.push(a,b,c,d,w);
  }
  // A Bambu file has one Z_HEIGHT record per actual layer. Ignore the
  // purge tower, machine macros, retracts and wipe moves outside the object.
  for(let i=0;i<text.length;){
   let end=text.indexOf('\n',i);if(end<0)end=text.length;
   const line=text.slice(i,end).trim();i=end+1;
   if(!line)continue;
   if(line.startsWith(';')){
    if(line.startsWith('; MACHINE_END_GCODE_START'))break;
    if(line.startsWith('; Z_HEIGHT:')){
     finish();
     const z=Number(line.slice(11));
     if(!(z>0&&z<100)||frames.length>=256||(frames.length&&z<=frames.at(-1).z))fail('不支持此层高顺序');
     frame={z};started=feature=object=false;width=fallback;
    }else if(line.startsWith('; OBJECT_ID:')){
     objects.add(line.slice(12).trim());object=true;feature=started=false;
     if(objects.size>1)fail('请选择只有一个模型的切片文件');
    }else if(line.startsWith('; FEATURE:')){
     feature=!/Prime tower|Custom|Skirt|Brim|Support/i.test(line);
     if(!feature)started=false;
    }else if(line.startsWith('; LINE_WIDTH:')){
     width=Number(line.slice(13));explicit=true;
    }else if(line==='; CHANGE_LAYER'||line==='; WIPE_TOWER_START'){object=feature=started=false}
    continue;
   }
   const code=line.split(';',1)[0].trim(),cmd=code.split(/\s+/,1)[0];
   if(/^T\d+$/.test(cmd)){const n=+cmd.slice(1);if(n<64)tool=n;continue}
   if(cmd==='M82'||cmd==='M83'){relativeE=cmd==='M83';continue}
   if(cmd==='G90'||cmd==='G91'){relative=cmd==='G91';continue}
   if(!['G0','G1','G2','G3','G92'].includes(cmd))continue;
   const args={};
   for(const m of code.matchAll(/([XYEIJR])\s*(-?(?:\d+(?:\.\d*)?|\.\d+))/g))args[m[1]]=Number(m[2]);
   if(cmd==='G92'){x=args.X??x;y=args.Y??y;e=args.E??e;continue}
   const X=args.X===undefined?x:args.X+(relative?x:0),Y=args.Y===undefined?y:args.Y+(relative?y:0);
   const delta=args.E===undefined?0:args.E-(relativeE?0:e);
   e+=delta;extruding=delta>0;
   const arc=cmd==='G2'||cmd==='G3';
   if(frame&&object&&feature&&(started||extruding)&&(X!==x||Y!==y||arc)){
    const w=extruding?width:0;
    if(arc&&(args.I!==undefined||args.J!==undefined)){
     const cx=x+(args.I||0),cy=y+(args.J||0),r=Math.hypot(x-cx,y-cy);
     const start=Math.atan2(y-cy,x-cx),tau=Math.PI*2;
     let span=(Math.atan2(Y-cy,X-cx)-start+tau)%tau;
     if(cmd==='G2')span-=tau;else if(!span)span=tau;
     const steps=Math.max(2,Math.ceil(Math.abs(span)*Math.sqrt(r/.032)));
     if(steps>8192)fail('圆弧半径异常');
     for(let s=1;s<=steps;s++){
      const angle=start+span*s/steps;
      const a=s===steps?X:cx+r*Math.cos(angle),b=s===steps?Y:cy+r*Math.sin(angle);
      add(x,y,a,b,w);x=a;y=b;
     }
     arcs++;
    }else if(arc&&extruding)fail('仅支持带 I/J 圆心的挤出圆弧');
    else add(x,y,X,Y,w);
    if(extruding)started=true;
   }
   x=X;y=Y;
  }
  finish();
  if(!frames.length||!objects.size)fail('需要含 Z_HEIGHT 和 OBJECT_ID 的 Bambu Studio 切片文件');
  if(Math.abs(xmax-xmin-60)>2||Math.abs(ymax-ymin-60)>2)fail('请使用单件 60 × 60 mm 的九宫格切片');
  const left=(xmin+xmax)/2-30,top=(ymin+ymax)/2+30;
  for(const f of frames){
   const a=f.data;
   if(f.tool===undefined)fail('缺少挤出数据');
   f.color=colors[f.tool]||'#79D8C4';
   for(let i=0;i<a.length;i+=5){
    a[i]-=left;a[i+1]=top-a[i+1];a[i+2]-=left;a[i+3]=top-a[i+3];
    if(a[i+4]&&[a[i],a[i+1],a[i+2],a[i+3]].some(v=>v< -1||v>61))fail('走线超出单个模型范围');
   }
  }
  return {frames,arcs,segments,explicit};
 }
 onmessage=async e=>{
  try{
   const result=parse(await read(e.data));
   postMessage(result,result.frames.map(f=>f.data.buffer));
  }catch(error){postMessage({error:error.message})}
 };
}
