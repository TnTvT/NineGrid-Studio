/* Streaming local 3MF writer. This function runs inside a dedicated Web Worker. */
function exportWorker(){
 const enc=new TextEncoder();
 const bytes=s=>typeof s==='string'?enc.encode(s):s;
 const crcTable=Uint32Array.from({length:256},(_,n)=>{
  for(let i=0;i<8;i++)n=(n&1)?0xedb88320^(n>>>1):n>>>1;
  return n;
 });
 const u16=x=>[x&255,(x>>>8)&255],u32=x=>[...u16(x),...u16(x>>>16)];
 const chunks=[],central=[];let offset=0;
 async function add(path,text){
  const name=bytes(path),stream=new CompressionStream('deflate-raw'),writer=stream.writable.getWriter();
  let crc=-1,size=0;
  const compressed=new Response(stream.readable).blob();
  async function put(data){
   const block=bytes(data);size+=block.length;
   for(let i=0;i<block.length;i++)crc=(crc>>>8)^crcTable[(crc^block[i])&255];
   await writer.write(block);
  }
  if(typeof text==='function')await text(put);else await put(text);
  await writer.close();
  const raw=await compressed;
  const meta=[20,0,0,0,8,0,0,0,33,0,...u32(crc^-1),...u32(raw.size),...u32(size),...u16(name.length),0,0];
  const header=Uint8Array.from([...u32(0x04034b50),...meta,...name]);
  chunks.push(header,raw);
  central.push(Uint8Array.from([...u32(0x02014b50),20,0,...meta,0,0,0,0,0,0,...u32(0),...u32(offset),...name]));
  offset+=header.length+raw.size;
 }
 function finish(){
  const n=central.length,total=central.reduce((s,x)=>s+x.length,0);
  const end=Uint8Array.from([...u32(0x06054b50),...u32(0),...u16(n),...u16(n),...u32(total),...u32(offset),0,0]);
  return new Blob([...chunks,...central,end],{type:'model/3mf'});
 }
 const id=()=>crypto.randomUUID();
 const core='http://schemas.microsoft.com/3dmanufacturing/core/2015/02';
 const ns='http://schemas.bambulab.com/package/2021';
 const rel='http://schemas.openxmlformats.org/package/2006/relationships';
 const modelType='http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel';
 const head='<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="en-US" xmlns="'+core+'" xmlns:BambuStudio="'+ns+'" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" requiredextensions="p">';
 const metadata=obj=>Object.entries(obj).map(([k,v])=>'<metadata key="'+k+'" value="'+v+'"/>').join('');
 async function run(d){
  const n=1024,base=d.state.base*100,[b,g,w,a]=d.state.ends;
  const mid=(base+80*(w+a))/2000;
  const label=d.name.replace(/[<>&"'\x00-\x1f]/g,'_');
  const prog=x=>postMessage({progress:x});
  await add('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="config" ContentType="application/octet-stream"/></Types>');
  await add('_rels/.rels','<Relationships xmlns="'+rel+'"><Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="'+modelType+'"/><Relationship Target="/Metadata/plate_1.png" Id="rel-2" Type="'+rel+'/metadata/thumbnail"/><Relationship Target="/Metadata/plate_1.png" Id="rel-3" Type="'+ns+'/cover-thumbnail-middle"/><Relationship Target="/Metadata/plate_1_small.png" Id="rel-4" Type="'+ns+'/cover-thumbnail-small"/></Relationships>');
  await add('3D/_rels/3dmodel.model.rels','<Relationships xmlns="'+rel+'"><Relationship Target="/3D/Objects/object_1.model" Id="rel-1" Type="'+modelType+'"/></Relationships>');
  const version='<metadata name="BambuStudio:3mfVersion">1</metadata>';
  await add('3D/3dmodel.model',head+'<metadata name="Application">'+d.version+'</metadata>'+version+'<metadata name="Title">'+label+'</metadata><metadata name="Designer">NineGrid Studio</metadata><metadata name="Thumbnail_Middle">/Metadata/plate_1.png</metadata><metadata name="Thumbnail_Small">/Metadata/plate_1_small.png</metadata><resources><object id="2" type="model" p:UUID="'+id()+'"><components><component p:path="/3D/Objects/object_1.model" objectid="1" p:UUID="'+id()+'" transform="1 0 0 0 1 0 0 0 1 0 0 0"/></components></object></resources><build p:UUID="'+id()+'"><item objectid="2" p:UUID="'+id()+'" transform="1 0 0 0 1 0 0 0 1 128 128 '+mid+'" printable="1"/></build></model>');
  const cfg=d.profile;
  d.colors.forEach((c,i)=>{
   if(c.series==='PLA Matte')for(const [key,values] of Object.entries(d.matte)){
    const stride=values.length/4;
    for(let j=0;j<stride;j++)cfg[key][i*stride+j]=values[3*stride+j];
   }
   cfg.filament_colour[i]=cfg.filament_multi_colour[i]=c.hex;
  });
  if(d.flushMatrix)cfg.flush_volumes_matrix=d.flushMatrix;
  else delete cfg.flush_volumes_matrix;
  await add('Metadata/project_settings.config',JSON.stringify(cfg));
  const plate=metadata({plater_id:1,plater_name:label,locked:false,filament_map_mode:'Auto For Flush',thumbnail_file:'Metadata/plate_1.png',thumbnail_no_light_file:'Metadata/plate_no_light_1.png',top_file:'Metadata/top_1.png',pick_file:'Metadata/pick_1.png'});
  await add('Metadata/model_settings.config','<config><object id="2">'+metadata({name:label,...d.options})+'<metadata face_count="2105334"/><part id="1" subtype="normal_part" uuid="'+id()+'">'+metadata({name:label,matrix:'1 0 0 128 0 1 0 128 0 0 1 '+mid+' 0 0 0 1'})+'<mesh_stat face_count="2105334" edges_fixed="0" degenerate_facets="0" facets_removed="0" facets_reversed="0" backwards_edges="0"/></part></object><plate>'+plate+'<model_instance>'+metadata({object_id:2,instance_id:0,identify_id:95})+'</model_instance></plate></config>');
  let prev=0,ranges='';
  [0,b,g,w,w+a].forEach((l,i)=>{
   const next=(base+80*l)/1000;
   ranges+='<range min_z="'+prev+'" max_z="'+next+'"><option opt_key="extruder">'+Math.max(i,1)+'</option><option opt_key="layer_height">'+(i?0.08:0.1)+'</option></range>';
   prev=next;
  });
  await add('Metadata/layer_config_ranges.xml','<objects><object id="1">'+ranges+'</object></objects>');
  await add('Metadata/slice_info.config','<config><header><header_item key="X-BBL-Client-Type" value="slicer"/><header_item key="X-BBL-Client-Version" value="'+d.version.split('-')[1]+'"/></header></config>');
  await add('Metadata/filament_sequence.json','{"plate_1":{"nozzle_sequence":[],"optimal_assignment":[],"sequence":[]}}');
  for(const [key,png] of Object.entries(d.thumbs))await add('Metadata/'+key+'.png',png);
  await add('3D/Objects/object_1.model',async put=>{
   await put(head+version+'<resources><object id="1" p:UUID="'+id()+'" type="model"><mesh><vertices>\n');
   const axis=Array.from({length:n},(_,i)=>(i*60/(n-1)-30).toFixed(3));
   const heights=Array.from({length:2*mid*1000+2},(_,i)=>(i/1000-mid).toFixed(3));
   const vertex=(x,y,z)=>'<vertex x="'+axis[x]+'" y="'+axis[y]+'" z="'+heights[z]+'"/>\n';
   const tri=(a,b,c)=>'<triangle v1="'+a+'" v2="'+b+'" v3="'+c+'"/>\n';
   let s='';
   for(let x=0;x<n;x++){
    for(let y=0;y<n;y++)s+=vertex(x,y,d.height[(n-y-1)*n+x]);
    if(x%16===15){await put(s);s='';prog(2+Math.round(x/n*36))}
   }
   const rim=[];
   for(let i=0;i<n-1;i++)rim.push(i*n);
   for(let i=0;i<n-1;i++)rim.push(n*(n-1)+i);
   for(let i=n-1;i>0;i--)rim.push(i*n+n-1);
   for(let i=n-1;i>0;i--)rim.push(i);
   for(const k of rim)s+=vertex(k>>10,k%1024,0);
   await put(s+'<vertex x="0" y="0" z="'+heights[0]+'"/></vertices><triangles>\n');s='';
   for(let x=0;x<n-1;x++){
    for(let y=0;y<n-1;y++){
     const p=x*n+y;
     s+=tri(p,p+n,p+n+1)+tri(p,p+n+1,p+1);
    }
    if(x%8===7){await put(s);s='';prog(38+Math.round(x/n*60))}
   }
   for(let i=0;i<rim.length;i++){
    const j=(i+1)%rim.length,p=rim[i],q=rim[j],u=n*n+i,v=n*n+j;
    s+=tri(p,u,v)+tri(p,v,q)+tri(v,u,n*n+rim.length);
   }
   await put(s+'</triangles></mesh></object></resources><build/></model>');
  });
  postMessage({blob:finish()});
 }
 onmessage=({data})=>run(data).catch(e=>postMessage({error:e.message}));
}
function thumbnails(){
 const canvas=document.createElement('canvas'),c=canvas.getContext('2d'),out={};
 canvas.width=canvas.height=N;paintBuffer(imageOut.data,zmap);c.putImageData(imageOut,0,0);
 for(const [name,size,w] of [['plate_1',512,456],['plate_1_small',128,114],['top_1',512,120],['pick_1',512,120]]){
  const t=document.createElement('canvas');t.width=t.height=size;
  const ctx=t.getContext('2d'),p=(size-w)/2;
  if(name==='pick_1'){ctx.fillStyle='#5f0000';ctx.fillRect(p,p,w,w)}else ctx.drawImage(canvas,p,p,w,w);
  out[name]=Uint8Array.from(atob(t.toDataURL().split(',')[1]),s=>s.charCodeAt(0));
 }
 out.plate_no_light_1=out.plate_1;return out;
}
function matchedFlushMatrix(){
 // Built-in P1S / 0.4 mm profiles all use Basic black, dark gray and jade white.
 if(!colorDefaults.slice(0,3).every((code,i)=>state.codes[i]===code))return null;
 const bg=palette(state.codes[3]);
 const expected=['#AE96D4','#C2E189','#56B7E6'].includes(bg.hex)?'GFA01':'GFA00';
 return bg.filament_id===expected?DATA.profiles[bg.hex]||null:null;
}
function exportModel(acknowledged=false){
 flush();
 const el=$('export'),msg=el.querySelector('span');
 if(!maskCount||maskCount===area){toast('请先分出人物和纯色两个区域');return}
 if(!window.CompressionStream||!crypto.randomUUID){toast('请使用新版 Chrome 或 Edge 导出');return}
 const flushMatrix=matchedFlushMatrix();
 if(!flushMatrix&&acknowledged!==true){
  dialog('这组耗材需要重算冲刷量','<p>没有与当前四槽匹配的冲刷量记录。本次导出会省略历史矩阵。请用 Bambu Studio 打开工程，在「冲刷量」中重新计算并核对后再切片。</p><button class="primary" id="flushExport">导出 3MF，稍后重算</button>');
  $('flushExport').onclick=()=>{closeDialog();exportModel(true)};
  return;
 }
 const name=(demo&&$('title').textContent==='黑死牟'?'Kokushibo':$('title').textContent).replace(/[\\/:*?"<>|]/g,'_')+'-NineGrid';
 const url=URL.createObjectURL(new Blob(['"use strict";('+exportWorker.toString()+')()'],{type:'text/javascript'}));
 const worker=new Worker(url);
 el.disabled=true;msg.textContent='生成中 0%';
 function end(){el.disabled=false;msg.textContent='导出 3MF';worker.terminate();URL.revokeObjectURL(url)}
 worker.onerror=()=>{end();toast('导出失败，请用新版 Chrome 或 Edge 重试')};
 worker.onmessage=({data})=>{
  if(data.progress){msg.textContent='生成中 '+data.progress+'%';return}
  end();if(data.error){toast('导出失败 · '+data.error);return}
  const a=document.createElement('a');a.href=URL.createObjectURL(data.blob);a.download=name+'.3mf';a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),60000);toast('已生成 3MF，请在切片前核对耗材和冲刷量');
 };
 worker.postMessage({state:{base:state.base,ends:state.ends},height:zmap,colors:state.codes.map(palette),profile:DATA.profile,flushMatrix,
  matte:DATA.matte,options:DATA.obj,version:DATA.version,name,thumbs:thumbnails()});
}
