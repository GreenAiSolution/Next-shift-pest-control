// Shared by the dispatch UI and the workspace API.
function clockMinutes(time){const [h,m]=String(time).split(':').map(Number);return h*60+m}
function activeStop(j){return ['Scheduled','On site'].includes(j.state)}
function slotIssue(j,jobs,p){
 const start=clockMinutes(j.time),length=Number(j.duration||30),buffer=Number(j.buffer||0);
 if(!Number.isInteger(start)||!Number.isInteger(length)||length<5||length>720||!Number.isInteger(buffer)||buffer<0||buffer>180||start<0||start+length>1440)return 'Invalid service time or duration.';
 if(p?.windowStart&&start<clockMinutes(p.windowStart)||p?.windowEnd&&start+length>clockMinutes(p.windowEnd))return 'Outside the promised service window.';
 if(!j.tech)return '';
 const conflict=jobs.find(x=>x.id!==j.id&&activeStop(x)&&x.tech===j.tech&&x.day===j.day&&start<clockMinutes(x.time)+Number(x.duration||30)+Number(x.buffer||0)&&clockMinutes(x.time)<start+length+buffer);
 return conflict?'Overlaps service or travel time at '+conflict.time+'.':''
}
function planDates(start,end,cadence,months){
 if(!/^\d{4}-\d\d-\d\d$/.test(start)||!/^\d{4}-\d\d-\d\d$/.test(end)||start>end)throw Error('Choose a valid plan term.');
 const first=new Date(start+'T12:00:00Z'),last=new Date(end+'T12:00:00Z');
 if(!Number.isFinite(+first)||!Number.isFinite(+last)||last-first>2*366*86400000)throw Error('Choose a term of up to two years.');
 const dates=[start];if(cadence==='Initial only')return dates;
 for(let i=1;i<=106;i++){let d=new Date(first);
 if(cadence==='Weekly'||cadence==='Every two weeks')d.setUTCDate(d.getUTCDate()+i*(cadence==='Weekly'?7:14));
 else{d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+i*(cadence==='Quarterly'?3:1));const cap=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(first.getUTCDate(),cap))}
 if(d>last)break;if(cadence!=='Seasonal monthly'||months.includes(d.getUTCMonth()+1))dates.push(d.toISOString().slice(0,10))
 }return dates
}

export {slotIssue,planDates};
