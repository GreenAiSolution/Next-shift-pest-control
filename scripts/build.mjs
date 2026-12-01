import fs from 'node:fs';
const read=p=>fs.readFileSync(p,'utf8');
const qrFiles=fs.readdirSync('src/vendor/QRCode').filter(p=>p.endsWith('.js'));
const qr='const StationQR=(()=>{const modules={'+qrFiles.map(f=>JSON.stringify('./'+f.slice(0,-3))+':(module,require)=>{'+read('src/vendor/QRCode/'+f)+'\n}').join(',')+'};const loaded={};function require(k){if(!loaded[k]){let m={exports:{}};loaded[k]=m;modules[k](m,require)}return loaded[k].exports}return require("./index")})();';
const shared=read('src/planning.mjs').replace('export {slotIssue,planDates};','');
const reporting=read('src/treatment.mjs').replace('export {treatmentError,customerReport};','');
const client=reporting+'\n'+shared+'\n'+qr+'\n'+['app','field','reports','operations'].map(f=>read('src/'+f+'.js')).join('\n');

fs.mkdirSync('dist/server',{recursive:true});fs.mkdirSync('dist/.openai',{recursive:true});
fs.writeFileSync('dist/server/index.js','const SW='+JSON.stringify(read('src/sw.js'))+';const ASSETS='+JSON.stringify(Object.fromEntries(['icon.png','nestshift.webp'].map(file=>['/'+file,fs.readFileSync('src/assets/'+file).toString('base64')])) )+';const HTML='+JSON.stringify(read('src/index.html').replace('</style>',read('src/field-design.css')+'</style>'))+';const JS='+JSON.stringify(client)+';\n'+shared+'\n'+reporting+'\n'+read('src/server.mjs').replace(/^import .*?(?:planning|treatment)\.mjs.*$/gm,''));
fs.copyFileSync('.openai/hosting.json','dist/.openai/hosting.json');
