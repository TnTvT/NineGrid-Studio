// node checks/project.cjs [Pages URL]. Optional NG_PROJECT opens a local project.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url');
async function run(){
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined,chromiumSandbox:true});
 try{
  const p=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(10000);
  const el=s=>p.locator(s),click=s=>el(s).click();
  const open=async(file,keys)=>{
   const prev=await p.evaluate(()=>draftKey);
   const [chooser]=await Promise.all([p.waitForEvent('filechooser'),keys?p.keyboard.press(keys):click('#openProject')]);
   assert.equal(await chooser.element().getAttribute('accept'),'.ninegrid');
   await chooser.setFiles(file);
   await p.waitForFunction(key=>draftKey!==key,prev);
  };
  const save=async()=>{
   const [file]=await Promise.all([p.waitForEvent('download'),click('#saveProject')]);
   return {name:file.suggestedFilename(),mimeType:'application/octet-stream',buffer:fs.readFileSync(await file.path())};
  };
  await p.goto(process.argv[2]||pathToFileURL(path.resolve(__dirname,'../docs/index.html')).href);
  await el('#busy').waitFor({state:'hidden'});
  const project=process.env.NG_PROJECT||path.resolve(__dirname,'../examples/projects/regions.ninegrid');
  const original=JSON.parse(fs.readFileSync(project,'utf8'));
  await open(project);
  assert.equal(await el('#title').textContent(),original.title);
  const base=original.settings.base===12?13:12;
  await el('#base').fill(String(base/10));await el('#base').press('Enter');
  const changed=await save(),data=JSON.parse(changed.buffer);
  assert.equal(data.settings.base,base);
  for(const k of ['pixels','regionMap','local'])assert((data[k]||null)===(original[k]||null),k);
  for(const k of ['curve','solidCurve','ends','codes','detailBox','regions'])assert.deepEqual(data.settings[k],original.settings[k]);
  await p.evaluate(()=>{flush();window.edited=zmap.slice()});
  await open(project,'Control+o');
  assert.equal(await p.evaluate(()=>state.base),original.settings.base);
  await open(changed);
  assert(await p.evaluate(()=>{flush();return zmap.every((z,i)=>z===window.edited[i])}));
  await el('#projectFile').setInputFiles({name:'broken.ninegrid',mimeType:'application/octet-stream',buffer:Buffer.from('{}')});
  await p.waitForFunction(()=>$('toast').textContent.includes('工程数据不完整'));
  assert(await p.evaluate(()=>zmap.every((z,i)=>z===window.edited[i])));
  for(const width of [1101,961,881,741,740,390,320]){
   await p.setViewportSize({width,height:840});
   assert(await p.evaluate(()=>document.querySelector('header').scrollWidth<=innerWidth&&
    ['import','openProject','saveProject','export'].every(id=>$(id).getBoundingClientRect().right<=innerWidth&&$(id).clientWidth>0)),String(width));
  }
  await open(changed);
  assert.deepEqual(errors,[]);console.log('Open, edit, save and reopen passed:',original.title);
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
