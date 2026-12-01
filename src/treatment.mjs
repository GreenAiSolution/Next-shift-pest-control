function treatmentError(visit,settings={}){
 const rules=settings.rules||{};
 if(!String(visit.summary||visit.note||'').trim())return 'Enter the findings for the customer.';
 if(rules.credential&&!visit.credential)return 'A technician credential must be recorded by the office.';
 if(rules.photo&&!visit.photos?.length)return 'Attach a zone photo to complete this visit.';
 if(rules.sign&&!visit.signoff?.name)return 'Customer sign-off is required by this workspace.';
 if(rules.method&&(visit.materials||[]).some(m=>!String(m.method||'').trim()))return 'Record the application method for each product.';
 return ''
}
function customerReport(j,p){
 return {id:j.id,property:p.name,address:p.address,day:j.day,tech:j.tech,credential:j.credential||'',zone:j.zone,pest:j.pest,count:j.count,
 findings:j.summary||j.note||'',next:j.customerNext||'',materials:(j.materials||[]).map(m=>({product:m.product,registration:m.registration||'',amount:m.amount,unit:m.unit,method:m.method||'',location:m.location})),
 photos:(j.photos||[]).filter(p=>p.share===true),signoff:j.signoff?{name:j.signoff.name,at:j.signoff.at}:null}
}
export {treatmentError,customerReport};
