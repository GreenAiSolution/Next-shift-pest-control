import fs from 'node:fs';
const read=p=>fs.readFileSync(p,'utf8');
fs.mkdirSync('dist/server',{recursive:true});fs.mkdirSync('dist/.openai',{recursive:true});
fs.writeFileSync('dist/server/index.js','const SW='+JSON.stringify(read('src/sw.js'))+';const ASSETS='+JSON.stringify(Object.fromEntries(['icon.png','nestshift.webp'].map(file=>['/'+file,fs.readFileSync('src/assets/'+file).toString('base64')])) )+';const HTML='+JSON.stringify(read('src/index.html'))+';const JS='+JSON.stringify(read('src/app.js')+'\n'+read('src/operations.js'))+';\n'+read('src/server.mjs'));
fs.copyFileSync('.openai/hosting.json','dist/.openai/hosting.json');
