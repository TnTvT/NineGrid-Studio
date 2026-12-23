// NineGrid Studio V0.4 local 3MF writer adapted for Node.js.
async function exportModel(payload){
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
  const prog=()=>{};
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
  return finish();
 }
 return run(payload);
}

const fs=require('node:fs'),path=require('node:path');
async function main(){
 const root=process.argv[2];
 const cfg=JSON.parse(fs.readFileSync(path.join(__dirname,'../assets/p1s.json'),'utf8'));
 const job=JSON.parse(fs.readFileSync(path.join(root,'job.json'),'utf8'));
 const height=new Uint16Array(fs.readFileSync(path.join(root,'height.bin')).buffer);
 if(height.length!==1024*1024)throw Error('Wrong raster size');
 const thumbs={};
 for(const key of ['plate_1','plate_1_small','top_1','pick_1']){
  thumbs[key]=fs.readFileSync(path.join(root,key+'.png'));
 }
 thumbs.plate_no_light_1=thumbs.plate_1;
 const colors=job.codes.map(code=>cfg.colors.find(c=>c.code===code));
 const blob=await exportModel({...cfg,options:cfg.obj,state:job,name:job.name,colors,height,thumbs});
 fs.writeFileSync(path.join(root,'model.3mf'),Buffer.from(await blob.arrayBuffer()),{flag:'wx'});
}
main().catch(e=>{console.error(e);process.exitCode=1});
