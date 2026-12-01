const storage=new Promise((resolve,reject)=>{const r=indexedDB.open('nestshift-offline',1);r.onupgradeneeded=()=>r.result.createObjectStore('field');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
async function localRecord(key,value){const db=await storage;return new Promise((resolve,reject)=>{const t=db.transaction('field',value===undefined?'readonly':'readwrite'),s=t.objectStore('field');const r=value===undefined?s.get(key):value===null?s.delete(key):s.put(value,key);t.oncomplete=()=>resolve(r.result);t.onerror=()=>reject(t.error)})}
function scope(){return wid+'|'+(companies?.email||'')}
let syncing=false;
async function pending(){return await localRecord('queue:'+scope())||[]}
function syncLabel(text){$('syncState').textContent=text}
async function saveField(id,action,fields){if(busy||syncing)return;busy=true;
 try{const q=await pending();q.push({id,action,fields,op:crypto.randomUUID(),savedAt:Date.now()});await localRecord('queue:'+scope(),q);
 const j=data.jobs.find(x=>x.id===id);if(action==='start'){j.state='On site';j.started=Date.now()}else if(action==='inspection'){const station=data.properties.find(p=>p.id===j.pid)?.stations?.find(s=>s.id===fields.station);if(station)(station.history??=[]).push({id:q.at(-1).op,at:new Date().toISOString(),job:id,by:session.name,count:fields.count,note:fields.note,photo:fields.photo?.src||''})}else if(action==='draft')j.draft=fields;else if(action==='blocked'){j.state='No access';j.blockReason=fields.reason}else Object.assign(j,fields,{state:'Complete'});
 await remember();if(action==='complete'||action==='blocked')localStorage.removeItem('draft:'+scope()+':'+id);dlg.close();render();syncLabel(q.length+' queued on device')
 }catch(e){alert('Device could not save this visit: '+e.message);return}finally{busy=false}await flushField()
}
async function remember(){if(!isField())return;const k=scope();await localRecord('session:'+k,{...session,data,rev,email:companies.email,wid,savedAt:Date.now()});localStorage.setItem('field-last',k)}
async function recover(){const k=localStorage.getItem('field-last');if(!k||navigator.onLine||k.split('|')[0]!==localStorage.getItem('nestshift-company'))return false;const v=await localRecord('session:'+k);if(!v||Date.now()-v.savedAt>86400000)return false;wid=v.wid;companies={email:v.email};session=v;data=v.data;rev=v.rev;crew.splice(0,crew.length,v.name);tech=v.name;tab='My route';$('add').hidden=true;$('workspaceBtn').textContent=v.company;render();syncLabel('Offline · '+(await pending()).length+' queued');return true}
async function flushField(){if(!isField()||syncing||busy||!navigator.onLine)return;syncing=true;try{
 const q=await pending(),blocked=new Set();let errors=0;
 for(const cmd of [...q]){
 if(blocked.has(cmd.id))continue;
 try{const latest=await api('state');if(cmd.action==='inspection')await api('inspection','POST',{...cmd.fields,job:cmd.id,op:cmd.op,rev:latest.rev});else await api('visit','POST',{...cmd,rev:latest.rev});q.splice(q.findIndex(x=>x.op===cmd.op),1)}
 catch(e){cmd.error=e.message;errors++;blocked.add(cmd.id);await localRecord('queue:'+scope(),q);if(!e.status||e.status===401)break;continue}
 await localRecord('queue:'+scope(),q)
 }
 if(!q.length){await load();syncLabel('Synced')}else syncLabel(q.length+' saved on device · open Field recovery')
 }catch(e){syncLabel('Saved locally · '+(e.status?e.message:'waiting for connection'))}finally{syncing=false}}
async function picture(file,zone){let bmp=await createImageBitmap(file),scale=Math.min(1,800/Math.max(bmp.width,bmp.height)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(bmp.width*scale));c.height=Math.max(1,Math.round(bmp.height*scale));c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);bmp.close();for(let q of [.72,.5,.3,.14]){const src=c.toDataURL('image/jpeg',q);if(src.length<65000)return {src,zone}}throw Error('Image is too detailed. Choose a closer crop.')}
function photoStrip(list){return (list||[]).filter(p=>/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p.src)).map(p=>'<figure style="margin:8px 0"><img style="width:100%;max-width:340px;border-radius:8px" src="'+p.src+'" alt="Inspection evidence"><figcaption>'+esc(p.zone)+'</figcaption></figure>').join('')}
function closed(j){return ['Complete','Cancelled','No access'].includes(j.state)}
function overlap(jobs,f,id){const minutes=t=>{const [h,m]=t.split(':').map(Number);return h*60+m};const start=minutes(f.time),end=start+Number(f.duration||30);return jobs.find(j=>j.id!==id&&!closed(j)&&j.tech===f.tech&&j.day===f.day&&start<minutes(j.time)+Number(j.duration||30)&&minutes(j.time)<end)}
function exception(j,action,draft){const reason=prompt(action==='No access'?'Why was the stop inaccessible?':'Reason for cancellation');if(!reason?.trim())return;if(isField())return saveField(j.id,'blocked',{reason,draft});
 change(d=>{let item=d.jobs.find(x=>x.id===j.id);item.state=action;item.blockReason=reason;if(draft)item.draft=draft;if(action==='No access')d.tasks.push({id:crypto.randomUUID(),pid:item.pid,job:item.id,done:false,note:'Reschedule: '+reason,due:today()})})}
function durationField(n=30){return '<label>Visit duration (minutes)<input required type="number" name="duration" min="5" max="720" step="5" value="'+Number(n||30)+'"></label>'}
window.addEventListener('online',()=>flushField());window.addEventListener('offline',()=>syncLabel('Offline · saved on this device'));
document.addEventListener('click',e=>{if(e.target.closest('a[href*="signout-with-chatgpt"]'))localStorage.removeItem('field-last')});
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>syncLabel('Offline reopening unavailable'));
function scratchDraft(id){try{return JSON.parse(localStorage.getItem('draft:'+scope()+':'+id))}catch{return null}}
function threadView(p){return (p.messages||[]).slice(-30).map(m=>'<div class="signal"><small>'+esc(m.direction)+' · '+esc(m.status)+'</small><p>'+esc(m.text)+'</p><small>'+esc(new Date(m.at).toLocaleString())+'</small></div>').join('')||'<p>No messages yet.</p>'}
function portalLink(pid){const url=new URL('/',location.href);url.searchParams.set('workspace',wid);url.searchParams.set('customer',pid);return url.href}
function conversation(pid){
 const p=prop(pid),jobs=data.jobs.filter(j=>j.pid===pid&&j.state==='Scheduled'),bills=data.invoices.filter(i=>i.pid===pid);
 modal('Customer visit card','<small>'+esc(p.name)+'</small><p>Customer access uses '+esc(p.email||'the email on this account')+'. Share the visit card with your customer.</p><label>Visit card link<input readonly id="portalLink"></label>'+threadView(p)+'<form id="replyForm"><label>Portal message<textarea required maxlength="1500" name="text"></textarea></label><button>Post to visit card</button></form>'+jobs.map(j=>'<div class="row"><span>'+when(j)+' · '+(j.confirmed?'Confirmed':'Unconfirmed')+'</span><button class="ghost" data-remind="'+esc(j.id)+'">Prepare reminder</button></div>').join('')+bills.map(i=>'<div class="row"><span>'+money(i.cents)+' · '+esc(i.checkoutStatus||i.status)+'</span><button class="ghost" data-check="'+esc(i.id)+'">Check payment</button></div>').join(''));
 $('portalLink').value=portalLink(pid);$('portalLink').onclick=e=>e.target.select();
 $('replyForm').onsubmit=e=>{e.preventDefault();act(async()=>{await api('thread','POST',{pid,text:e.target.elements.text.value});await load();conversation(pid)})};
 $('body').querySelectorAll('[data-remind]').forEach(btn=>btn.onclick=()=>{const j=jobs.find(j=>j.id===btn.dataset.remind);$('replyForm').elements.text.value='Your '+j.pest.toLowerCase()+' service is scheduled for '+j.day+' at '+j.time+'. Please confirm the appointment in your visit card.'});
 $('body').querySelectorAll('[data-check]').forEach(btn=>btn.onclick=()=>act(async()=>{try{await api('checkout-status','POST',{pid,invoice:btn.dataset.check})}finally{await load();conversation(pid)}}))
}
async function customerPage(pid){
 $('workspaceBtn').hidden=true;$('add').hidden=true;$('title').textContent='Your visit card';let v=await api('customer/card?pid='+encodeURIComponent(pid));
 if(v.messages.some(m=>m.status==='Available in portal')){await api('customer/read','POST',{pid});v=await api('customer/card?pid='+encodeURIComponent(pid))}
 $('app').innerHTML='<section class="field-brief"><article><div class="brief-date">'+esc(v.company)+'</div><h2>'+esc(v.name)+'</h2></article><aside><h3>Appointments</h3>'+v.visits.filter(j=>j.state==='Scheduled').map(j=>'<div class="row">'+when(j)+(j.confirmed?' · Confirmed':'<button data-confirm="'+esc(j.id)+'">Confirm visit</button>')+'</div>').join('')+'</aside></section><div class="cols"><section class="card"><h2>Messages</h2>'+threadView(v)+'<form id="customerReply"><label>Your reply<textarea name="text" required maxlength="1500"></textarea></label><button>Reply to dispatch</button></form></section><section class="card"><h2>Invoices</h2>'+v.invoices.map(i=>'<div class="row"><div class="item"><b>'+money(i.cents)+'</b><span>'+esc(i.checkoutStatus||i.status)+'</span></div>'+(i.status==='Paid'?'':'<button data-pay="'+esc(i.id)+'" '+(!v.paymentsEnabled?'disabled':'')+'>Test checkout</button>')+'</div>').join('')+(!v.paymentsEnabled?'<p>Online payment is unavailable.</p>':'')+'</section></div>';
 const completed=v.visits.filter(j=>j.state==='Complete');if(completed.length){$('app').insertAdjacentHTML('beforeend','<section class="card"><h2>Service reports</h2>'+completed.map(j=>'<div class="row"><span>'+when(j)+'</span>'+button('Read report','read-report',j.id)+'</div>').join('')+'</section>');$('app').querySelectorAll('[data-read-report]').forEach(el=>el.onclick=()=>act(async()=>{const result=await api('customer/report?pid='+encodeURIComponent(pid)+'&job='+encodeURIComponent(el.dataset.readReport));modal('Customer service report',reportMarkup(result.report))}))}
 $('customerReply').onsubmit=e=>{e.preventDefault();act(async()=>{await api('customer/message','POST',{pid,text:e.target.elements.text.value});await customerPage(pid)})};
 $('app').querySelectorAll('[data-confirm]').forEach(el=>el.onclick=()=>act(async()=>{await api('customer/confirm','POST',{pid,job:el.dataset.confirm});await customerPage(pid)}));
 $('app').querySelectorAll('[data-pay]').forEach(el=>el.onclick=()=>act(async()=>{const r=await api('customer/pay','POST',{pid,invoice:el.dataset.pay});if(r.url)location.assign(r.url);else await customerPage(pid)}));
}
function parseCSV(text){
 const rows=[];let row=[],value='',quoted=false;
 text=text.replace(/^\uFEFF/,'');
 for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){value+='"';i++}else quoted=!quoted}else if(c===','&&!quoted){row.push(value.trim());value=''}else if(c==='\n'&&!quoted){row.push(value.trim());if(row.some(Boolean))rows.push(row);row=[];value=''}else value+=c}
 if(quoted)throw Error('Unclosed quoted CSV field.');row.push(value.trim());if(row.some(Boolean))rows.push(row);
 const headers=(rows.shift()||[]).map(h=>h.toLowerCase());if(!headers.includes('address')||!headers.includes('name'))throw Error('CSV requires name and address columns.');
 if(rows.length>3000)throw Error('Import up to 3,000 rows per file.');return rows.map((r,i)=>{const p={};for(const k of ['name','address','area','contact','email','phone'])p[k]=r[headers.indexOf(k)]||'';if(!p.name||!p.address)throw Error('Missing name or address on row '+(i+2));return p})
}
function importPlan(records,rows){const norm=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');let seen=[...records];return rows.map(p=>{const duplicate=seen.some(r=>norm(r.address)===norm(p.address));seen.push(p);return {p,duplicate}})}
const backupVersion=1;
function checkBackup(b,company){if(b.version!==backupVersion||b.workspace!==company||!b.data)throw Error('Choose a NestShift backup for this workspace.');let d=b.data;
 for(const key of ['properties','jobs','tasks','invoices']){if(!Array.isArray(d[key]))throw Error('Missing '+key);const ids=new Set();for(const r of d[key]){if(!r||!/^[-\w]{1,100}$/.test(r.id)||ids.has(r.id))throw Error('Invalid or duplicate record in '+key);ids.add(r.id)}}
 for(const p of d.properties){if(typeof p.name!=='string'||typeof p.address!=='string')throw Error('Invalid property details.')}
 for(const j of d.jobs){if(!['Scheduled','On site','Complete','Cancelled','No access'].includes(j.state)||!/^\d{4}-\d{2}-\d{2}$/.test(j.day)||!/^\d{2}:\d{2}$/.test(j.time)||typeof j.tech!=='string')throw Error('Invalid job details.')}
 const ids=new Set(d.properties.map(p=>p.id));if([...d.jobs,...d.tasks,...d.invoices].some(r=>!ids.has(r.pid)))throw Error('Backup contains orphaned records.');return d}
function exportRecords(){let blob=new Blob([JSON.stringify({version:backupVersion,workspace:wid,date:today(),data},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='nestshift-'+today()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function dataDesk(){
 const n=session.crew.filter(m=>m.status==='active'&&m.role==='Technician').length;
 modal('Workspace tools','<div class="signal"><small>PROPOSED CREW PLAN</small><h3>$29 per active technician / month</h3><p>'+n+' active × $29 = $'+n+' monthly. Office seats included. Pilot billing is off.</p></div><fieldset><legend>Import customers and properties</legend><p>CSV columns: name, address, area, contact, email, phone. Name and address are required.</p><input id="csv" type="file" accept=".csv"><div id="review"></div></fieldset><fieldset><legend>Operational backup</legend><p>Includes visits, photos, customers, tasks, messages and invoices. Crew identities are managed separately.</p><button id="export">Download backup</button><label>Restore this workspace from a backup<input id="restore" type="file" accept=".json"></label></fieldset>');
 $('export').onclick=exportRecords;
 $('csv').onchange=e=>act(async()=>{const plan=importPlan(data.properties,parseCSV(await e.target.files[0].text()));$('review').innerHTML=plan.map((v,i)=>'<label><input style="width:auto" type="checkbox" data-import="'+i+'" '+(v.duplicate?'':'checked')+'> '+esc(v.p.name)+' · '+esc(v.p.address)+(v.duplicate?' · possible duplicate':'')+'</label>').join('')+'<button id="commitImport">Import selected</button>';$('commitImport').onclick=()=>{const chosen=[...$('review').querySelectorAll(':checked')].map(el=>plan[Number(el.dataset.import)].p);change(d=>d.properties.push(...chosen.map(p=>({...p,id:crypto.randomUUID(),stage:'New lead'}))))}});
 $('restore').onchange=e=>act(async()=>{const d=checkBackup(JSON.parse(await e.target.files[0].text()),wid);if(confirm('Replace operational data with '+d.properties.length+' properties and '+d.jobs.length+' visits? A backup of current records will download first.')){exportRecords();change(copy=>{for(const key of Object.keys(copy))delete copy[key];Object.assign(copy,d)})}})
}
document.addEventListener('click',e=>{const pid=e.target.closest('[data-conversation]')?.dataset.conversation;if(pid)conversation(pid)});
async function launch(){const q=new URLSearchParams(location.search),pid=q.get('customer');if(pid){wid=q.get('workspace');try{const view=await api('customer/card?pid='+encodeURIComponent(pid));for(const i of view.invoices.filter(i=>i.checkoutStatus==='Awaiting payment'))await api('customer/reconcile','POST',{pid,invoice:i.id});await customerPage(pid)}catch(e){$('add').hidden=true;$('app').textContent=e.status===403?'Sign in with the email on this customer account.':e.message}}else if(q.has('site')){try{await openDeepLink()}catch(e){$('msg').textContent=e.message}}else await boot()}
launch();

function handoffTray(){
 const notes=(data.tasks||[]).filter(t=>!t.done&&t.job).slice(-3).reverse();
 const replies=data.properties.flatMap(p=>(p.messages||[]).filter(m=>m.direction==='Customer').map(m=>({p,m}))).sort((a,b)=>b.m.at.localeCompare(a.m.at)).slice(0,3);
 if(!notes.length&&!replies.length)return '';
 return '<section class="card" style="margin:14px 0"><div class="head"><h2>Dispatch handoffs</h2></div>'+notes.map(t=>'<div class="row"><div class="item"><small>'+esc(t.from||'Field crew')+' · '+esc(t.due)+'</small><h3>'+esc(t.note)+'</h3><span>'+esc(prop(t.pid)?.name)+'</span></div><button class="ghost" data-job="'+esc(t.job)+'">Open visit</button></div>').join('')+replies.map(({p,m})=>'<div class="row"><div class="item"><small>Customer reply · '+esc(p.name)+'</small><p>'+esc(m.text)+'</p></div><button class="ghost" data-conversation="'+esc(p.id)+'">Open thread</button></div>').join('')+'</section>'
}
