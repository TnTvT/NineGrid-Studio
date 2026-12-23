// Run after build.py. Requires Playwright and a local Chromium installation.
const {chromium}=require('playwright');
const path=require('node:path'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..');
async function run(){
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined,chromiumSandbox:true});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(process.argv[2]||pathToFileURL(path.join(root,'docs/index.html')).href);
  const get=s=>page.locator(s);
  await get('#busy').waitFor({state:'hidden',timeout:15000});
  assert.equal(await get('#title').innerText(),'黑死牟');
  const files={Tengen:'10605',Sanemi:'11501',Obanai:'10701',Muichiro:'11601',Mitsuri:'10204'};
  for(const [name,code] of Object.entries(files)){
   await get('#file').setInputFiles(path.join(root,'examples/images',name+'.png'));
   await page.getByText(name,{exact:true}).waitFor({timeout:8000});
   const [share,material]=await page.evaluate(()=>{flush();return [maskCount/area,state.codes[3]]});
   console.log(name,share,material);
   assert(share>.15&&share<.4);assert.equal(material,code);
   await get('#smartOpen').click();await get('[data-mode="3"]').click();await get('#applySmart').click();
   assert.equal(await page.evaluate(()=>{flush();return grayRisk}),0);
  }
  for(const [name,condition] of [['Tengen',()=>state.codes[3]==='10605'],['regions',()=>state.regions.length===2],
    ['merged',()=>state.regions.length===0 && state.preset==='自定义' && demo]]){
   await get('#file').setInputFiles(path.join(root,'examples/projects',name+'.ninegrid'));
   await page.waitForFunction(condition,null,{timeout:6000});
  }
  await page.setViewportSize({width:390,height:844});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
  console.log('Studio smoke check passed');
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
