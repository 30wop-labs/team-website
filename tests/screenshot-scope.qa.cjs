// QA controlled fixtures for the home test's screenshot error boundary.
// Run with NODE_PATH pointing to Playwright/axe-core and QA_BASE to the local PR preview.
const fs=require('fs'),cp=require('child_process'),path=require('path'),assert=require('node:assert/strict');
const out=process.env.QA_SCOPE_OUT||'/tmp/wop122-evidence/scope';fs.mkdirSync(out,{recursive:true});
const original=fs.readFileSync(path.join(__dirname,'home.e2e.cjs'),'utf8');let rows=[];
for(const engine of ['chromium','webkit'])for(const point of ['before','between','during','right-after','tail'])for(const kind of ['console','exact-style-console','pageerror','csp']){
let s=original.replace('Object.entries({chromium,webkit})',`Object.entries({${engine}})`).replace(/\['http:\/\/127\.0\.0\.1:\d+\/','http:\/\/127\.0\.0\.1:\d+\/team-website\/'\]/,JSON.stringify([process.env.QA_BASE||'http://127.0.0.1:19422/'])).replace('[1280,360,320]','[1280]').replaceAll('/tmp/wop63-evidence',out);
let inject=kind==='console'?"await page.evaluate(()=>console.error('QA scope console error'));":kind==='exact-style-console'?"await page.evaluate(msg=>console.error(msg),SHOT_WEBKIT_CSP);":kind==='pageerror'?"await page.evaluate(()=>setTimeout(()=>{throw new Error('QA scope page error')},0));":"await page.evaluate(()=>{let s=document.createElement('style');s.textContent='body{color:red}';document.head.append(s)});";
inject+='await page.waitForTimeout(100);';
// Suppress only Playwright screenshot instrumentation in this controlled classifier fixture.
s=s.replace(/await page\.screenshot\(\{path:[^\n]*?fullPage:true\}\)/,point==='during'?`await (async()=>{${inject}})()`:'await Promise.resolve()');
if(point!=='during'){
const anchor=point==='before'?'await page.waitForTimeout(500);':point==='between'?'await page.evaluate(axe);':point==='right-after'?'finally{shot.active=false}':"await check('no errors after screenshot'";
assert.ok(s.includes(anchor),`missing ${point} anchor`);s=s.replace(anchor,point==='right-after'?anchor+inject:inject+anchor);
}
const name=`${engine}-${point}-${kind}`,file=path.join(out,name+'.cjs');fs.writeFileSync(file,s);const r=cp.spawnSync(process.execPath,[file],{encoding:'utf8',env:process.env,timeout:60000});fs.writeFileSync(path.join(out,name+'.log'),r.stdout+r.stderr);
// WebKit emits the identical allowed console message for the inline-style CSP fixture.
const expected=engine==='webkit'&&point==='during'&&['exact-style-console','csp'].includes(kind)?0:1;
const observed=JSON.parse(fs.readFileSync(path.join(out,'results.json'),'utf8'));assert.ok(observed[0].checks.some(c=>c.name==='no errors after screenshot'),'fixture did not reach final guard');
rows.push({engine,point,kind,exit:r.status,expected});fs.writeFileSync(path.join(out,'table.json'),JSON.stringify(rows,null,2));console.log(rows.at(-1));
}
assert.ok(rows.every(r=>r.exit===r.expected),'Screenshot exception scope regression');
