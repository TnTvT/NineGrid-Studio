// node checks/detail.cjs [Pages URL]
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url');
async function run(){
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined,chromiumSandbox:true});
 try{
  const p=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(10000);
  const el=s=>p.locator(s),click=s=>el(s).click(),frame=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))));
  await p.goto(process.argv[2]||pathToFileURL(path.resolve(__dirname,'../docs/index.html')).href);
  await el('#busy').waitFor({state:'hidden'});
  const checks=await p.evaluate(()=>{
   flush();window.startMesh=zmap.slice();
   const c=detailCrop({x:0,y:0,side:64}),s=c.size;
   c.levels.fill(1);c.editable.fill(0);
   const center=60*s+60;
   for(let y=35;y<=85;y++)for(let x=35;x<=85;x++)c.editable[y*s+x]=1;
   for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++)c.levels[center+y*s+x]=14;
   const risk=detailRisk(c.levels,s,6,.42);
   const run=op=>detailChange(c,6,risk,op,1,new Map(),state.ends,.42);
   const alt=run('islands'),fixed=detailRisk(alt,s,6,.42);
   const counts=['bold','light','smooth','gap','islands'].map(op=>run(op).filter(v=>v===14).length);
   const held=state.local;state.local=plane();state.local[0]=5;
   const before=detailCrop({x:0,y:0,side:64});
   state.local=held;
   return [risk[center],fixed[center],counts,before.editable[before.pad*(s+1)],alt.every((v,i)=>c.editable[i]||v===c.levels[i])];
  });
  assert.equal(checks[0],3);assert.equal(checks[1],0);
  const [bold,light,smooth,gap,islands]=checks[2];
  assert(bold<25&&light>25&&smooth<25&&gap>25&&islands>25);
  assert.equal(checks[3],0);assert(checks[4]);
  await click('#detailOpen');const b=await el('#detailMap').boundingBox();
  await p.mouse.move(b.x+b.width*.40,b.y+b.height*.40);await p.mouse.down();
  await p.mouse.move(b.x+b.width*.61,b.y+b.height*.61,{steps:4});await p.mouse.up();await frame();
  assert(+await el('#detailSide').inputValue()>200);
  await el('#detailWidth').selectOption('0.36');await el('#detailLayer').fill('9');
  await click('[data-detail=paths]');await click('[data-detail=model]');await click('#detailCancel');
  assert(await p.evaluate(()=>!undoStack.length&&zmap.every((v,i)=>v===startMesh[i])));
  await click('#detailOpen');await el('#detailMode').selectOption('manual');
  const draw=async()=>{
   const box=await el('#detailAfter').boundingBox();
   await p.mouse.move(box.x+10,box.y+10);await p.mouse.down();
   await p.mouse.move(box.x+box.width-10,box.y+box.height-10,{steps:5});await p.mouse.up();await frame();
  };
  await draw();await click('#detailUndo');assert(await el('#detailApply').isDisabled());
  await draw();await click('#detailApply');await frame();
  assert(await p.evaluate(()=>{
   flush();window.edited=zmap.slice();
   const changed=Array.from(edited.keys()).filter(i=>edited[i]!==startMesh[i]);
   return changed.length>0&&changed.every(i=>i%N>=432&&i%N<592&&(i>>10)>=432&&(i>>10)<592&&!seg[i]);
  }));
  await click('#undo');assert(await p.evaluate(()=>{flush();return zmap.every((v,i)=>v===startMesh[i])}));
  await click('#redo');assert(await p.evaluate(()=>{flush();return zmap.every((v,i)=>v===edited[i])}));
  const dl=p.waitForEvent('download');await click('#saveProject');
  const bytes=fs.readFileSync(await (await dl).path());
  await click('#undo');
  await el('#file').setInputFiles({name:'test.ninegrid',mimeType:'application/octet-stream',buffer:bytes});
  await p.waitForFunction(()=>{flush();return zmap.every((v,i)=>v===edited[i])});
  await click('[data-view=model]');await click('#detailOpen');
  for(const width of [790,390,320]){
   await p.setViewportSize({width,height:800});await frame();
   assert(await el('#dialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1),'dialog overflow at '+width);
  }
  await click('#detailCancel');assert.deepEqual(errors,[]);console.log('Detail checks passed');
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
