// Store structured clones, keeping raster data in the local browser only.
// Every import gets a distinct key, even if the filenames match.
let draftDB=null,draftKey='',draftDirty=false,draftTimer=0,draftVersion=0;
let draftPointerDown=false,dragChanged=false;
function draftStatus(label,kind){
 $('drafts').title=label+' · 点击查看此浏览器的本机草稿';
 $('draftLed').dataset.status=kind;
}
function unavailable(){
 draftStatus('自动保存不可用，请按 Ctrl+S 保存工程','error');
}
function scheduleDraft(){
 if(!draftKey)return;
 draftDirty=true;draftVersion++;
 if(draftPointerDown)dragChanged=true;
 clearTimeout(draftTimer);
 if(!draftDB){unavailable();return}
 draftStatus('正在保存','pending');
 draftTimer=setTimeout(writeDraft,450);
}
function writeDraft(){
 clearTimeout(draftTimer);
 if(!draftKey||!draftDB||!draftDirty)return;
 const key=draftKey,version=draftVersion;
 try{
  const tx=draftDB.transaction('projects','readwrite');
  tx.objectStore('projects').put({key,updated:Date.now(),name:$('title').textContent,
   raster:demo?null:sourcePix,settings:state});
  draftDirty=false;
  tx.oncomplete=()=>{if(key===draftKey&&version===draftVersion)draftStatus('已自动保存','ok')};
  tx.onabort=()=>{
   if(key===draftKey)draftDirty=true;
   unavailable();toast('本机草稿保存失败，请按 Ctrl+S 另存工程');
  };
 }catch{unavailable()}
}
function latestDrafts(onlyLast=false){
 return new Promise((resolve,reject)=>{
  const req=draftDB.transaction('projects').objectStore('projects').index('updated').openCursor(null,'prev');
  const rows=[];
  req.onsuccess=()=>{
   const c=req.result;
   if(!c)return resolve(rows);
   if(onlyLast)return resolve([c.value]);
   const {key,name,updated}=c.value;rows.push({key,name,updated});c.continue();
  };
  req.onerror=()=>reject(req.error);
 });
}
function restoreDraft(doc){
 if(!doc)return;
 closeDialog();
 loadArtwork(doc.raster||demoPixels,doc.name,!doc.raster,doc.settings,doc.key);
 draftStatus('已恢复本机草稿','ok');
}
async function listDrafts(){
 if(!draftDB){toast('浏览器本地存储不可用，请使用 Ctrl+S 保存工程');return}
 writeDraft();
 const rows=await latestDrafts();
 dialog('本机草稿','<p>每次导入会新建草稿。仅保存在当前浏览器，重要作品请另存 .ninegrid 工程。</p><div id="draftRows"></div>');
 if(!rows.length)$('draftRows').textContent='编辑画面或导入图片后会自动保存。';
 for(const item of rows){
  const row=document.createElement('div');row.className='row draftRow';
  const current=item.key===draftKey;
  row.innerHTML='<button class="grow"><b></b><small></small></button><button class="removeDraft" title="删除本机草稿">'+icon('Trash2')+'</button>';
  row.querySelector('b').textContent=item.name+(current?' · 当前':'');
  row.querySelector('small').textContent=new Date(item.updated).toLocaleString('zh-CN');
  row.querySelector('.grow').onclick=()=>{
   if(current){closeDialog();return}
   const req=draftDB.transaction('projects').objectStore('projects').get(item.key);
   req.onsuccess=()=>{if(req.result){restoreDraft(req.result);scheduleDraft()}};
  };
  const del=row.querySelector('.removeDraft');del.disabled=current;
  del.onclick=()=>{
   if(del.dataset.confirm!=='1'){del.textContent='确认删除';del.dataset.confirm='1';return}
   const tx=draftDB.transaction('projects','readwrite');
   tx.objectStore('projects').delete(item.key);
   tx.oncomplete=()=>row.remove();
  };
  $('draftRows').append(row);
 }
}
async function setupDrafts(){
 $('drafts').onclick=listDrafts;
 window.addEventListener('pagehide',writeDraft);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)writeDraft()});
 // A slow drag may outlast the debounce timer. Save the final value too.
 window.addEventListener('pointerdown',()=>{draftPointerDown=true},true);
 const finishDrag=()=>{
  draftPointerDown=false;
  if(dragChanged){dragChanged=false;scheduleDraft()}
 };
 for(const event of ['pointerup','pointercancel','blur'])window.addEventListener(event,finishDrag,true);
 try{
  draftDB=await new Promise((resolve,reject)=>{
   const req=indexedDB.open('NineGridStudio-local',1);
   req.onupgradeneeded=()=>req.result.createObjectStore('projects',{keyPath:'key'}).createIndex('updated','updated');
   req.onsuccess=()=>resolve(req.result);req.onerror=req.onblocked=()=>reject(req.error);
  });
  const [last]=await latestDrafts(true);
  if(last)restoreDraft(last);else draftStatus('编辑后自动保存','ready');
 }catch{unavailable()}
}
