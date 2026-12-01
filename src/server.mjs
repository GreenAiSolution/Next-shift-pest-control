import {treatmentError,customerReport} from './treatment.mjs';
import {slotIssue} from './planning.mjs';
function seed(){
 const date=new Date(),day=offset=>new Date(+date+offset*86400000).toLocaleDateString('en-CA',{timeZone:'America/Phoenix'});
 const properties=[['Juniper House','125 Juniper Ln','Agritopia'],['Saguaro Court','84 Saguaro Ct','Agritopia'],['Copperleaf Villa','42 Copperleaf Dr','Power Ranch'],['Mesquite Terrace','18 Mesquite Way','Cooley Station'],['Ocotillo Place','92 Ocotillo St','Power Ranch']].map(([name,address,area],i)=>({id:'p'+i,name,address,area}));
 const jobs=properties.map((p,i)=>({id:'j'+i,pid:p.id,tech:['Maya Reed','Eli Brooks','Sam Vega'][i%3],pest:['Ants','Ants','Scorpions','Rodents','Scorpions'][i],time:['08:30','09:15','10:00','11:30','13:00'][i],day:day(0),state:'Scheduled'}));
 jobs.push(...jobs.slice(0,3).map((j,i)=>({...j,id:'h'+i,day:day(-2-i),state:'Complete',zone:['West gate','South yard','East wall'][i],count:[4,8,1][i],note:['Activity beside irrigation valve. Recheck on the next visit.','Trail along patio edge. Customer reported a dripping hose.','One sighting near the exterior light. Monitor at next visit.'][i]})));
 return {properties,jobs}
}
const json=(obj,status=200)=>Response.json(obj,{status,headers:{'Cache-Control':'no-store'}});
export default {async fetch(req,env){
 const path=new URL(req.url).pathname;
 if(path==='/sw.js')return new Response(SW,{headers:{'Content-Type':'application/javascript','Cache-Control':'no-cache'}});
 if(Object.hasOwn(ASSETS,path))return new Response(Uint8Array.from(atob(ASSETS[path]),c=>c.charCodeAt(0)),{headers:{'Content-Type':path.endsWith('.png')?'image/png':'image/webp'}});
 if(path==='/'||path==='/app.js')return new Response(path==='/'?HTML:JS,{headers:{'Content-Type':path==='/'?'text/html; charset=utf-8':'text/javascript; charset=utf-8','X-Content-Type-Options':'nosniff'}});
 const uid=req.headers.get('oai-authenticated-user-id'),email=req.headers.get('oai-authenticated-user-email')?.trim().toLowerCase();
 if(!uid||!email)return json({error:'Sign in to NestShift.'},401);
 if(req.method!=='GET'&&req.headers.get('Origin')!==new URL(req.url).origin)return json({},403);
 const db=env.DB;
 const sql=(query,...args)=>args.length?db.prepare(query).bind(...args):db.prepare(query);
 await db.batch([
 sql('CREATE TABLE IF NOT EXISTS field_photos(company TEXT, hash TEXT, photo TEXT, PRIMARY KEY(company,hash))'),
 sql('CREATE TABLE IF NOT EXISTS companies(id TEXT PRIMARY KEY,name TEXT NOT NULL,rev INTEGER NOT NULL,records TEXT NOT NULL)'),
 sql("CREATE TABLE IF NOT EXISTS membership(company TEXT,email TEXT,uid TEXT,name TEXT,role TEXT,status TEXT,PRIMARY KEY(company,email), UNIQUE(company,name), UNIQUE(company,uid))")
 ]);
 const wid=req.headers.get('X-Workspace')||'';
 const member=()=>sql("SELECT m.*, c.name AS companyName FROM membership m JOIN companies c ON c.id=m.company WHERE m.company=? AND m.uid=? AND m.status='active'",wid,uid).first();
 const post=req.method==='POST';
 let b={};if(post||req.method==='PUT'){try{b=await req.json()}catch{return json({},400)}}
 const str=(v,max=100)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
 if(path==='/api/companies'&&req.method==='GET'){
 let {results}=await sql("SELECT c.id,c.name,m.role,m.status FROM membership m JOIN companies c ON c.id=m.company WHERE (m.uid=? AND m.status='active') OR (m.email=? AND m.status='invited') ORDER BY c.name",uid,email).all();return json({email,companies:results})}
 if(path==='/api/create'&&post){
 if(!str(b.company)||!str(b.name))return json({error:'Enter company and owner names.'},400);
 const id=crypto.randomUUID(),records=b.sample===true?seed():{properties:[],jobs:[]};
 await db.batch([sql('INSERT INTO companies VALUES(?,?,0,?)',id,b.company.trim(),JSON.stringify(records)),sql("INSERT INTO membership VALUES(?,?,?,?, 'Owner','active')",id,email,uid,b.name.trim())]);return json({id})}
 if(path==='/api/join'&&post){const x=await sql("UPDATE membership SET status='active',uid=? WHERE company=? AND email=? AND status='invited'",uid,wid,email).run();return json({},x.meta.changes?200:403)}
 if(path.startsWith('/api/customer/')||path==='/api/thread'||path==='/api/checkout-status')return customerOperations({req,env,path,sql,wid,email,b,member,post});
 const m=await member();if(!m)return json({error:'Workspace access required.'},403);
 if(path==='/api/crew'&&post){
 if(m.role!=='Owner')return json({},403);
 if(b.remove){const x=await sql("UPDATE membership SET status='removed' WHERE company=? AND email=? AND role!='Owner' AND status!='removed'",wid,b.remove).run();return json({},x.meta.changes?200:404)}
 if(!str(b.name)||!str(b.email,254)||!/^\S+@\S+\.\S+$/.test(b.email)||!['Dispatcher','Technician'].includes(b.role))return json({error:'Check the name, email and role.'},400);
 const recovered=await sql("UPDATE membership SET role=?,status='invited',uid=NULL WHERE company=? AND email=? AND name=? AND status='removed'",b.role,wid,b.email.trim().toLowerCase(),b.name.trim()).run();
 if(recovered.meta.changes)return json({restored:true});
 const x=await sql("INSERT OR IGNORE INTO membership VALUES(?,?,NULL,?,?,'invited')",wid,b.email.trim().toLowerCase(),b.name.trim(),b.role).run();return json({error:x.meta.changes?null:'Name or email already registered in this company.'},x.meta.changes?200:409)}
 const company=await sql('SELECT * FROM companies WHERE id=?',wid).first();
 const records=JSON.parse(company.records);records.tasks??=[];records.invoices??=[];
 const technician=m.role==='Technician';
 if(path==='/api/state'&&req.method==='GET'){
 const {results}=await sql("SELECT name,role,status,email FROM membership WHERE company=? AND status!='removed' ORDER BY name",wid).all();
 let data=records;
 if(technician){
 const jobs=records.jobs.filter(j=>j.tech===m.name).map(({price,...j})=>j),ids=new Set(jobs.map(j=>j.pid));
 data={treatment:{catalog:records.treatment?.catalog||[],rules:records.treatment?.rules||{},credentials:{[m.name]:records.treatment?.credentials?.[m.name]||''}},jobs,properties:records.properties.filter(p=>ids.has(p.id)).map(({id,name,area,address,access,pets,sensitive,windowStart,windowEnd,stations,planImage})=>({id,name,area,address,access,pets,sensitive,windowStart,windowEnd,stations,planImage})),tasks:[],invoices:[]}}
 await hydratePhotos(data,sql,wid);
 return json({rev:company.rev,data,company:m.companyName,role:m.role,name:m.name,crew:technician?[]:results.map(x=>m.role==='Owner'?x:{name:x.name,role:x.role,status:x.status})})}
 let updated;
 if(path==='/api/state'&&req.method==='PUT'){
 if(technician)return json({},403);
 updated=b.data;if(m.role!=='Owner'&&JSON.stringify(updated?.treatment||{})!==JSON.stringify(records.treatment||{}))return json({},403);if(!Array.isArray(updated?.jobs)||!Array.isArray(updated?.properties))return json({},400)
 }else if(path==='/api/inspection'&&post){
 const j=records.jobs.find(x=>x.id===b.job),p=records.properties.find(x=>x.id===j?.pid),station=p?.stations?.find(s=>s.id===b.station);
 if(!station||!['Scheduled','On site'].includes(j.state)||(technician&&j.tech!==m.name))return json({},403);
 if(!Number.isInteger(b.count)||b.count<0||b.count>9999||!str(b.note,600)||!str(b.op,100))return json({error:'Inspection requires a count and note.'},400);
 station.history??=[];if(station.history.some(h=>h.id===b.op))return json({duplicate:true});
 const photo=cleanPhotos(b.photo?[b.photo]:[])[0];
 station.history.push({id:b.op,at:new Date().toISOString(),job:j.id,by:m.name,count:b.count,note:b.note,photo:photo?.src||''});
 if(b.returnAction)records.tasks.push({id:crypto.randomUUID(),job:j.id,pid:p.id,from:m.name,done:false,due:j.day,note:station.name+' · '+String(b.returnAction).slice(0,220)});
 updated=records
 }else if(path==='/api/visit'&&post){
 const j=records.jobs.find(j=>j.id===b.id);
 if(!j||j.tech!==m.name||!technician)return json({},403);
 if(b.op&&j.applied?.includes(b.op))return json({duplicate:true});
 if(b.action==='blocked'&&['Scheduled','On site'].includes(j.state)&&str(b.fields?.reason,300)){j.state='No access';j.blockReason=b.fields.reason;j.draft=b.fields.draft||j.draft;records.tasks.push({id:crypto.randomUUID(),pid:j.pid,job:j.id,note:'Reschedule: '+j.blockReason,from:m.name,due:new Date().toISOString().slice(0,10),done:false})}
 else if(b.action==='start'&&j.state==='Scheduled'){j.state='On site';j.started=Date.now()}
 else if(j.state==='On site'&&['draft','complete'].includes(b.action)){
 const f={};for(const k of ['zone','pest','count','condition','equipment','note','ack','callback','due'])f[k]=String(b.fields?.[k]??'').slice(0,1000);
 f.materials=(Array.isArray(b.fields?.materials)?b.fields.materials:[]).slice(0,100).map(row=>Object.fromEntries(['product','amount','unit','location','registration','method'].map(k=>[k,String(row?.[k]??'').slice(0,100)])));
 f.photos=cleanPhotos(b.fields?.photos);f.summary=String(b.fields?.summary||'').slice(0,1000);f.customerNext=String(b.fields?.customerNext||'').slice(0,600);
 f.credential=String(records.treatment?.credentials?.[m.name]||'');f.signoff=b.fields?.signoff?.accepted&&str(b.fields.signoff.name,100)?{name:b.fields.signoff.name.trim(),accepted:true,at:new Date().toISOString()}:null;
 if(b.action==='complete'){const error=treatmentError(f,records.treatment);if(error)return json({error},422)}
 if(b.action==='draft')j.draft=f;
 else{
 if(!f.note.trim()||!f.zone||!f.pest||!/^\d{1,4}$/.test(f.count)||(f.callback&&!/^\d{4}-\d\d-\d\d$/.test(f.due)))return json({error:'Review the inspection and due date.'},400);
 Object.assign(j,f,{count:Number(f.count),ended:Date.now(),state:'Complete'});delete j.draft;
 const p=records.properties.find(x=>x.id===j.pid),day=new Date().toLocaleDateString('en-CA',{timeZone:'America/Phoenix'});p.stage='In service';
 const task=(note,due)=>records.tasks.push({id:crypto.randomUUID(),pid:p.id,job:j.id,note,due,done:false,from:m.name});
 if(f.callback.trim())task(f.callback.trim(),f.due);
 if(Number.isInteger(j.price))records.invoices.push({id:crypto.randomUUID(),pid:p.id,job:j.id,cents:j.price,day,status:'Open'});
 if(p.interval&&!j.planId){let d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+Number(p.interval));task('Book recurring service',d.toISOString().slice(0,10))}
 }}else return json({error:'Visit status changed. Reopen this stop.'},409);
 if(typeof b.op==='string')j.applied=[...(j.applied||[]).slice(-49),b.op];
 updated=records
 }else return json({},404);
 if(b.rev!==company.rev)return json({},409);
 if(path==='/api/state'){
 for(const j of updated.jobs){if(j.state==='Complete'&&records.jobs.find(x=>x.id===j.id)?.state!=='Complete'){j.credential=String(records.treatment?.credentials?.[j.tech]||'');const error=treatmentError(j,records.treatment);if(error)return json({error},422)}}
 const previous=new Map(records.jobs.map(j=>[j.id,j]));
 for(const j of updated.jobs){const old=previous.get(j.id);if(j.state!=='Scheduled'||(old&&['state','day','tech','time','duration','buffer'].every(k=>old[k]===j[k])))continue;
 const issue=slotIssue(j,updated.jobs,updated.properties.find(p=>p.id===j.pid));if(issue)return json({error:issue},409)
 }}
 await storePhotos(updated,sql,wid);
 const serialized=JSON.stringify(updated);if(new TextEncoder().encode(serialized).length>1850000)return json({},413);
 const result=await sql("UPDATE companies SET records=?,rev=rev+1 WHERE id=? AND rev=? AND EXISTS(SELECT 1 FROM membership WHERE company=? AND uid=? AND status='active')",serialized,wid,b.rev,wid,uid).run();
 return json({},result.meta.changes?200:409)
}}

function cleanPhotos(list){return (Array.isArray(list)?list:[]).slice(0,3).filter(p=>typeof p?.src==='string'&&p.src.length<=65000&&/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(p.src)).map(p=>({src:p.src,zone:String(p.zone||'').slice(0,100),...(p.stage?{stage:['Before','After'].includes(p.stage)?p.stage:'Observation'}:{}),...(p.share===true?{share:true}:{})}))}
async function customerOperations({req,env,path,sql,wid,email,b,member,post}){
 const company=await sql('SELECT * FROM companies WHERE id=?',wid).first();if(!company)return json({},404);
 const records=JSON.parse(company.records),params=new URL(req.url).searchParams;
 const p=records.properties.find(x=>x.id===(b.pid||params.get('pid')));if(!p)return json({},404);
 const portal=path.startsWith('/api/customer/'),m=portal?null:await member();
 if(portal?(!p.email||email!==p.email.trim().toLowerCase()):(!m||m.role==='Technician'))return json({},403);
 if(path==='/api/customer/report'&&!post){
 const job=records.jobs.find(j=>j.id===params.get('job')&&j.pid===p.id&&j.state==='Complete');if(!job)return json({},404);
 await hydratePhotos({jobs:[job],properties:[]},sql,wid);return json({report:customerReport(job,p)})
 }
 const thread=p.messages||=[],visits=records.jobs.filter(j=>j.pid===p.id),invoices=(records.invoices||[]).filter(i=>i.pid===p.id);
 const key=env.STRIPE_TEST_SECRET,enabled=key?.startsWith('sk_test_')&&env.STRIPE_WORKSPACE_ID===wid;
 const persist=async()=>{const x=await sql('UPDATE companies SET rev=rev+1,records=? WHERE id=? AND rev=?',JSON.stringify(records),wid,company.rev).run();return !!x.meta.changes};
 if(!post&&portal)return json({company:company.name,name:p.name,messages:thread,visits:visits.map(({id,day,time,state,confirmed})=>({id,day,time,state,confirmed})),invoices:invoices.map(({id,cents,status,checkoutStatus})=>({id,cents,status,checkoutStatus})),paymentsEnabled:!!enabled});
 if(!post)return json({},405);
 if(path.endsWith('/message')||path==='/api/thread'){
 const msg=String(b.text||'').trim();if(!msg||msg.length>1500)return json({},400);
 p.messages=[...thread,{at:new Date().toISOString(),text:msg,direction:portal?'Customer':'Office',status:portal?'Received':p.email?'Available in portal':'Failed · missing customer email'}];
 }else if(path.endsWith('/read')){
 let changed=false;for(const msg of thread){if(msg.direction==='Office'&&msg.status==='Available in portal'){msg.status='Read by customer';changed=true}}if(!changed)return json({});
 }else if(path.endsWith('/confirm')){
 const j=visits.find(j=>j.id===b.job&&j.state==='Scheduled');if(!j)return json({},409);j.confirmed=true;
 p.messages=[...thread,{at:new Date().toISOString(),direction:'Customer',text:'Confirmed appointment for '+j.day+' at '+j.time,status:'Received'}];
 }else if(path.endsWith('/pay')||path.endsWith('checkout-status')||path.endsWith('/reconcile')){
 const i=invoices.find(x=>x.id===b.invoice);if(!i)return json({},404);
 if(!enabled){i.checkoutStatus='Unavailable · test merchant not connected';await persist();return json({error:i.checkoutStatus},503)}
 if(i.status==='Paid')return json({paid:true});
 try{
 const auth={Authorization:'Bearer '+key};let checkout;
 if(i.checkoutId){const r=await fetch('https://api.stripe.com/v1/checkout/sessions/'+encodeURIComponent(i.checkoutId)+'?expand[]=payment_intent',{headers:auth});if(!r.ok)throw Error();checkout=await r.json();
 if(checkout.metadata?.workspace!==wid||checkout.metadata?.invoice!==i.id||checkout.currency!=='usd'||checkout.amount_total!==i.cents||checkout.livemode!==false)throw Error();
 if(checkout.payment_status==='paid'){i.status='Paid';i.reference=checkout.id;i.checkoutStatus='Test payment received'}
 else i.checkoutStatus=checkout.status==='expired'?'Expired':checkout.payment_intent?.last_payment_error?'Payment failed · retry available':'Awaiting payment'}
 if(path.endsWith('/pay')&&i.status!=='Paid'&&(!checkout||checkout.status==='expired')){
 const back=new URL('/',req.url);back.searchParams.set('workspace',wid);back.searchParams.set('customer',p.id);
 const payload=new URLSearchParams({mode:'payment',success_url:back.href,cancel_url:back.href,'line_items[0][price_data][currency]':'usd','line_items[0][price_data][unit_amount]':String(i.cents),'line_items[0][price_data][product_data][name]':'Service invoice '+i.id.slice(0,8),'line_items[0][quantity]':'1','metadata[workspace]':wid,'metadata[invoice]':i.id});
 const r=await fetch('https://api.stripe.com/v1/checkout/sessions',{method:'POST',headers:{...auth,'Idempotency-Key':wid+':'+i.id+':'+(i.checkoutId||'first')},body:payload});if(!r.ok)throw Error();checkout=await r.json();i.checkoutId=checkout.id;i.checkoutStatus='Awaiting payment'}
 if(!await persist())return json({},409);return json({paid:i.status==='Paid',url:path.endsWith('/pay')&&i.status!=='Paid'?checkout?.url:null})
 }catch{i.checkoutStatus='Payment check failed';await persist();return json({error:i.checkoutStatus},502)}
 }else return json({},404);
 return json({},await persist()?200:409)
}

function photoGroups(records){
 const groups=records.jobs.flatMap(j=>[j,j.draft].filter(r=>Array.isArray(r?.photos)));
 function imageField(object,key){if(!object[key])return;groups.push({
 get photos(){const value=object[key];return [typeof value==='string'?{src:value,zone:key}:value]},
 set photos(list){object[key]=list[0]?.src||list[0]||''}
 })}
 for(const p of records.properties){imageField(p,'planImage');for(const station of p.stations||[])for(const h of station.history||[])imageField(h,'photo')}
 return groups
}
async function storePhotos(records,sql,wid){
 for(const record of photoGroups(records)){
 const photos=[];for(const p of record.photos.slice(0,3)){
 if(!p.src&&/^[a-f0-9]{64}$/.test(p.hash)){photos.push({...p,hash:p.hash,zone:String(p.zone).slice(0,100)});continue}
 const [photo]=cleanPhotos([p]);if(!photo)continue;
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(photo.src));
 const hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
 await sql('INSERT OR IGNORE INTO field_photos VALUES(?,?,?)',wid,hash,photo.src).run();const {src,...metadata}=photo;photos.push({hash,...metadata})
 }record.photos=photos}
}
async function hydratePhotos(records,sql,wid){
 const groups=photoGroups(records),hashes=[...new Set(groups.flatMap(g=>g.photos.map(p=>p.hash)).filter(Boolean))],byHash=new Map();
 for(let n=0;n<hashes.length;n+=60){const batch=hashes.slice(n,n+60);const {results}=await sql('SELECT hash,photo FROM field_photos WHERE company=? AND hash IN ('+batch.map(()=>'?').join(',')+')',wid,...batch).all();for(const r of results)byHash.set(r.hash,r.photo)}
 for(const r of groups)r.photos=r.photos.map(p=>p.hash?Object.fromEntries(Object.entries({...p,src:byHash.get(p.hash)}).filter(([k])=>k!=='hash')):p).filter(p=>p.src)
}
