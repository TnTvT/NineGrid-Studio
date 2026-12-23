// node checks/layers.cjs [Pages URL]   Optional NG_QA_DIR saves test artifacts.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),dir=process.env.NG_QA_DIR;
async function run(){
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined,chromiumSandbox:true});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(8000);
  const el=s=>page.locator(s),click=s=>el(s).click(),pause=()=>page.waitForTimeout(190);
  const shot=async n=>{await pause();if(dir)await page.screenshot({path:path.join(dir,n+'.png')})};
  const layers=async n=>{
   await el('#sliceRange').fill(String(n));await pause();
   return page.evaluate(()=>[$('sliceNumber').textContent,$('sliceZ').textContent,$('sliceLabel').textContent]);
  };
  const pixelCount=()=>page.evaluate(()=>{
   const c=$('model'),a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
   let count=0;for(let i=3;i<a.length;i+=4)if(a[i])count++;return count;
  });
  await page.goto(process.argv[2]||pathToFileURL(path.join(root,'docs/index.html')).href);
  await el('#busy').waitFor({state:'hidden'});
  await click('[data-view=model]');await pause();
  for(const [n,z,stock] of [[1,'0.20','黑色'],[11,'1.20','黑色'],[12,'1.28','黑色'],[13,'1.36','深灰'],[17,'1.68','玉石白'],[26,'2.40','红色'],[29,'2.64','红色']]){
   assert.deepEqual(await layers(n),['第 '+n+' / 29 层',z+' mm',stock]);
  }
  await click('#sliceOnly');await layers(1);const footprint=await pixelCount();
  await layers(29);const accent=await pixelCount();assert(accent>0&&accent<footprint*.22);
  await click('#sliceFull');await pause();assert((await pixelCount())>footprint*.95);
  assert(await el('#undo').isDisabled());
  await el('#base').fill('1.3');await el('#base').press('Enter');await pause();
  assert.equal(await el('#sliceRange').getAttribute('max'),'30');
  assert.deepEqual(await layers(14),['第 14 / 30 层','1.46 mm','深灰']);
  await click('#undo');
  await el('#file').setInputFiles(path.join(root,'examples/images/Obanai.png'));
  await page.getByText('Obanai',{exact:true}).waitFor();await pause();
  await page.evaluate(()=>{window.firstMesh=zmap.slice()});
  await click('#taperOpen');await shot('taper');
  await click('#tipNone');assert(await el('#tipApply').isDisabled());
  await click('#tipLong');assert(await el('#tipApply').isEnabled());
  await click('#tipCancel');assert(await page.evaluate(()=>zmap.every((z,i)=>z===window.firstMesh[i])));
  await click('#taperOpen');await click('#tipApply');await pause();
  const stats=await page.evaluate(()=>{
   let changed=0,bad=0;const set=new Set();
   for(let i=0;i<area;i++)if(zmap[i]!==window.firstMesh[i]){
    changed++;set.add(zmap[i]);
    if(seg[i]||zmap[i]>=window.firstMesh[i]||zmap[i]===1360)bad++;
   }
   window.modified=zmap.slice();
   return [changed,bad,set.size];
  });
  console.log('changed, invalid, heights',stats);assert(stats[0]>0&&stats[1]===0&&stats[2]>=5);
  await click('#undo');await pause();assert(await page.evaluate(()=>zmap.every((z,i)=>z===window.firstMesh[i])));
  await click('#redo');await pause();assert(await page.evaluate(()=>zmap.every((z,i)=>z===window.modified[i])));
  const dl=page.waitForEvent('download');await click('#saveProject');
  const project=await dl;
  if(dir)await project.saveAs(path.join(dir,'test.ninegrid'));
  await click('#undo');await pause();
  await el('#file').setInputFiles({name:'test.ninegrid',mimeType:'application/octet-stream',buffer:fs.readFileSync(await project.path())});
  await page.waitForFunction(()=>{flush();return zmap.every((z,i)=>z===window.modified[i])});
  await click('[data-view=model]');await layers(29);await shot('stack');
  await layers(22);await click('#sliceOnly');await shot('single');
  for(const width of [390,320]){
   await page.setViewportSize({width,height:844});await shot('phone'+width);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&$('slicePanel').scrollWidth<=$('slicePanel').clientWidth));
  }
  await page.setViewportSize({width:1440,height:900});
  await layers(1);await click('#sliceNext');await pause();assert.match(await el('#sliceNumber').innerText(),/第 2 /);
  if(dir){
   const out=page.waitForEvent('download',{timeout:40000});await click('#export');await click('#flushExport');
   await (await out).saveAs(path.join(dir,'Obanai.3mf'));
   const expected=await page.evaluate(()=>encodeBytes(new Uint8Array(window.modified.buffer)));
   fs.writeFileSync(path.join(dir,'expected.bin'),Buffer.from(expected,'base64'));
  }
  assert.deepEqual(errors,[]);console.log('Layers and taper passed');
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
