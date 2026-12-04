// QA guard: injects an application error or CSP violation at several points of tests/home.e2e.cjs and requires it to exit non-zero.
// Run: NODE_PATH=<tools>/node_modules node tests/home-error-guard.qa.cjs  (serve the repo root at http://127.0.0.1:18414/)
const fs=require('fs'),cp=require('child_process'),os=require('os'),path=require('path');
const evidence=path.join(os.tmpdir(),'wop114-evidence');
let src=fs.readFileSync(path.join(__dirname,'home.e2e.cjs'),'utf8').replace("['http://127.0.0.1:8058/','http://127.0.0.1:8057/team-website/']","['http://127.0.0.1:18414/']").replace('[1280,360,320]','[1280]');
let rows=[];
for(const point of ['before','between','after','tail'])for(const kind of ['console','style-console','csp']){
 let out=path.join(evidence,'mutation-'+point+'-'+kind);fs.mkdirSync(out,{recursive:true});
 let s=src.replaceAll('/tmp/wop63-evidence',out);
 let inject=kind==='csp'?"await page.evaluate(()=>{const s=document.createElement('style');s.textContent='body { color: red }';document.head.append(s)});await page.waitForTimeout(100);":"await page.evaluate(()=>console.error('QA injected "+(kind==='style-console'?'style failure':'late error')+"'));await page.waitForTimeout(100);";
 let anchor=point==='before'?'await page.waitForTimeout(500);':point==='between'?'await page.evaluate(axe);':point==='after'?"await check('no console errors through axe'":'row.targets=await page.locator';
 s=s.replace(anchor,inject+anchor);
 let f=path.join(out,'test.cjs');fs.writeFileSync(f,s);
 let r=cp.spawnSync(process.execPath,[f],{encoding:'utf8',env:process.env});
 fs.writeFileSync(path.join(out,'run.log'),r.stdout+r.stderr);rows.push({point,kind,exit:r.status});
}
fs.writeFileSync(path.join(evidence,'guard-regression.json'),JSON.stringify(rows,null,2));
console.log(rows);
require('node:assert/strict').ok(rows.every(r=>r.exit===1),'Every injected application error/CSP violation must fail the home test');
