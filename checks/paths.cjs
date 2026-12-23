// node checks/paths.cjs [Pages URL]. NG_SLICE_DIR optionally tests a local 29-layer pair.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const path=require('node:path'),{pathToFileURL}=require('node:url');
async function run(){
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined,chromiumSandbox:true});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.setDefaultTimeout(10000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const el=s=>page.locator(s),click=s=>el(s).click();
  const upload=async file=>{
   await el('#pathFile').setInputFiles(file);
   await page.waitForFunction(()=>$('pathLoad').textContent==='导入切片');
  };
  await page.goto(process.argv[2]||pathToFileURL(path.resolve(__dirname,'../docs/index.html')).href);
  await el('#busy').waitFor({state:'hidden'});
  await click('[data-view=model]');await el('#sliceRange').fill('17');await click('#slicePaths');
  const first=await el('#sliceStats').textContent();
  assert.match(first,/\d+ mm/);
  await el('#pathWidth').selectOption('.50');
  assert.notEqual(await el('#sliceStats').textContent(),first);
  await el('#pathSeek').fill('300');await click('#pathTravel');await click('#pathPlay');
  await page.waitForFunction(()=>+$('pathSeek').value>310);
  await click('#pathPlay');await click('#pathDiff');
  assert(await el('#pathPlay').isDisabled());
  assert(await el('#pathLegend').isVisible());
  await click('#pathDiff');
  const sample=[
   '; filament_colour = #000000;#FFFFFF','G90','M82','G92 E0','; Z_HEIGHT: 0.2','; OBJECT_ID: 1',
   '; FEATURE: Outer wall','; LINE_WIDTH: 0.5','G0 X10 Y10','G1 X70 E1','G1 Y70 E2','G1 X10 E3','G1 Y10 E4',
   '; CHANGE_LAYER','; Z_HEIGHT: 0.3','T1','; OBJECT_ID: 1','; FEATURE: Top surface',
   '; LINE_WIDTH: 0.40','G0 X20 Y20','G3 X40 Y20 I10 J0 E5','G0 X10 Y10','G1 X11 E6'
  ].join('\n');
  await upload({name:'demo.gcode',mimeType:'text/plain',buffer:Buffer.from(sample)});
  assert.equal(await el('#sliceNumber').textContent(),'第 2 / 2 层');
  assert.equal(await el('#sliceStats').textContent(),'挤出路径 32 mm');
  assert(await el('#export').isDisabled());
  assert(await page.evaluate(()=>paths.frames[1].color==='#FFFFFF'&&paths.frames[1].data.length>50));
  await click('#slicePrev');
  assert.equal(await el('#sliceStats').textContent(),'挤出路径 240 mm');
  await upload({name:'invalid.gcode',mimeType:'text/plain',buffer:Buffer.from('G1 X0')});
  assert.match(await el('#toast').textContent(),/Z_HEIGHT/);
  assert.equal(await el('#sliceNumber').textContent(),'第 1 / 2 层');
  await click('#pathClear');assert(await el('#export').isEnabled());
  assert.equal(await el('#sliceRange').getAttribute('max'),'29');
  if(process.env.NG_SLICE_DIR){
   const local=name=>path.join(process.env.NG_SLICE_DIR,name);
   await el('#file').setInputFiles(local('test.ninegrid'));
   await page.waitForFunction(()=>view==='flat');
   await click('[data-view=model]');await el('#sliceRange').fill('17');await click('#slicePaths');
   const read=()=>page.evaluate(()=>paths.frames.map(f=>[f.z,f.color,f.tool,f.data.length,f.data.reduce((s,v)=>s+v,0)]));
   await upload(local('plate_1.gcode'));const g=await read();
   assert.equal(g.length,29);
   assert.deepEqual(g.flatMap((row,i)=>i&&g[i-1][2]!==row[2]?[i+1]:[]),[13,17,26]);
   await upload(local('sliced.3mf'));assert.deepEqual(await read(),g);
   await upload(local('ready.3mf'));assert.match(await el('#toast').textContent(),/没有走线/);
   await click('#pathDiff');assert(await el('#pathLegend').isVisible());
   await click('#pathDiff');await click('#plus');
  }
  for(const width of [320,390,760,1280]){
   await page.setViewportSize({width,height:760});
   assert(await el('#slicePanel').evaluate(e=>e.scrollWidth<=e.clientWidth));
  }
  await click('#sliceFull');assert(await el('#export').isEnabled());
  assert.equal(await el('#sliceNumber').textContent(),'第 29 / 29 层');
  assert.deepEqual(errors,[]);console.log('Toolpath checks passed');
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
