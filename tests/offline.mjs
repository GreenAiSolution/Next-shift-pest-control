import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
const source=fs.readFileSync('src/operations.js','utf8');
const field=source.slice(source.indexOf('function scope()'),source.indexOf('async function picture'));
const disk=new Map(), local=new Map(),events=[];
const sample={jobs:[{id:'j',state:'Scheduled'}],properties:[],tasks:[],invoices:[]};
let remote=structuredClone(sample),revision=0;
function device(online){
 const ctx=vm.createContext({navigator:{onLine:online},crypto:webcrypto,structuredClone,console,alert:msg=>{throw Error(msg)},disk,local,events,localStorage:{getItem:k=>local.get(k),setItem:(k,v)=>local.set(k,v),removeItem:k=>local.delete(k)},$:()=>({}),dlg:{close(){}},render(){},api:async(path,_,body)=>{if(!ctx.navigator.onLine)throw Error('offline');if(path==='state')return {data:remote,rev:revision};events.push(body.action);revision++;return {}},localRecord:async(k,v)=>{if(v===undefined)return structuredClone(disk.get(k));disk.set(k,structuredClone(v))},sample:structuredClone(sample)});
 vm.runInContext("let session={role:'Technician',name:'Tess',company:'Pilot'},wid='pilot',companies={email:'t@example.org'},data=sample,rev=0,busy=false,tech,tab;const crew=[];const isField=()=>true;async function load(){};"+field,ctx);return ctx
}
local.set('nestshift-company','pilot');let ctx=device(false);
await vm.runInContext("saveField('j','start')",ctx);await vm.runInContext("saveField('j','complete',{zone:'West gate',photos:[{src:'jpeg',zone:'West gate'}]})",ctx);
assert.equal(events.length,0);
ctx=device(false);assert.equal(await vm.runInContext('recover()',ctx),true);
assert.equal(vm.runInContext('data.jobs[0].photos[0].zone',ctx),'West gate');
ctx.navigator.onLine=true;await vm.runInContext('flushField()',ctx);
assert.deepEqual(events,['start','complete']);assert.equal((await vm.runInContext('pending()',ctx)).length,0);
console.log('Simulated offline device restart and ordered queue replay passed.');
const csvFns=source.slice(source.indexOf('function parseCSV'),source.indexOf('function exportRecords'));
const check=vm.createContext({assert});vm.runInContext(csvFns,check);
vm.runInContext(`const parsed=parseCSV('name,address,contact\\n"Juniper, LLC",10 Ash Ave,Jules\\nNew House,11 Ash Ave,Kai');assert.equal(parsed[0].name,'Juniper, LLC');const plan=importPlan([{address:'10 ASH AVE'}],parsed);assert.equal(plan[0].duplicate,true);assert.equal(plan[1].duplicate,false);assert.throws(()=>checkBackup({workspace:'other',version:1,data:{}},'pilot'));`,check);
console.log('Passed CSV quoted field, duplicate review and workspace backup guard.');
ctx=device(false);await vm.runInContext("data.jobs.push({id:'other',state:'On site'});saveField('j','draft',{note:'retained field note'})",ctx);await vm.runInContext("saveField('other','draft',{note:'second stop'})",ctx);
const send=ctx.api;ctx.api=async(p,m,b)=>{if(p==='visit'&&b.id==='j')throw Object.assign(Error('Reassigned'),{status:403});return send(p,m,b)};ctx.navigator.onLine=true;
await vm.runInContext('flushField()',ctx);const remaining=await vm.runInContext('pending()',ctx);assert.equal(remaining.length,1);assert.equal(remaining[0].error,'Reassigned');assert.equal(remaining[0].fields.note,'retained field note');console.log('Passed recovery queue isolation: reassigned stop preserved; unrelated stop synced.');
