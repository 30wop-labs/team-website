const fs=require('fs'),cp=require('child_process'),path=require('path');let src=fs.readFileSync(path.join(__dirname,'home.e2e.cjs'),'utf8').replace('Object.entries({chromium,webkit})','Object.entries({webkit})').replace("['http://127.0.0.1:8058/','http://127.0.0.1:8057/team-website/']","['http://127.0.0.1:18418/']").replace('[1280,360,320]','[1280]').replaceAll('/tmp/wop63-evidence','/tmp/wop118-evidence/boundary');fs.mkdirSync('/tmp/wop118-evidence/boundary',{recursive:true});
// Avoid Playwright's own style injection, then emit the identical application console message only AFTER screenshot resolves.
src=src.replace(/await page\.screenshot\(\{path:[^\n]*?fullPage:true\}\)/, 'await Promise.resolve()').replace('finally{shot.active=false}',"finally{shot.active=false}await page.evaluate(msg=>console.error(msg),SHOT_WEBKIT_CSP);");let file='/tmp/wop118-evidence/boundary/test.cjs';fs.writeFileSync(file,src);const base=process.env.QA_BASE||'http://127.0.0.1:18418/';src=src.replace('http://127.0.0.1:18418/',base);fs.writeFileSync(file,src);fs.rmSync('/tmp/wop118-evidence/boundary/results.json',{force:true});let r=cp.spawnSync(process.execPath,[file],{encoding:'utf8',env:{...process.env,NODE_PATH:[process.env.NODE_PATH,...module.paths].filter(Boolean).join(path.delimiter)}});fs.writeFileSync('/tmp/wop118-evidence/boundary/run.log',r.stdout+r.stderr);console.log({exit:r.status});

const assert=require('node:assert/strict');
// The child must have actually run: loaded its dependencies, launched WebKit, reached the post-screenshot check, and failed it because of the injected error.
assert.equal(r.error,undefined,'child failed to spawn');
assert.doesNotMatch(r.stdout+r.stderr,/Cannot find module|MODULE_NOT_FOUND|browserType\.launch/,'child could not load dependencies or launch a browser');
let res;try{res=JSON.parse(fs.readFileSync('/tmp/wop118-evidence/boundary/results.json','utf8'))}catch(e){assert.fail('child never wrote results.json, so it did not reach the boundary check')}
const last=res.flatMap(x=>x.checks).find(c=>c.name==='no errors after screenshot');
assert.ok(last,'child did not reach the "no errors after screenshot" check');
assert.equal(last.pass,false,'the injected post-screenshot error was not caught');
assert.equal(r.status,1,'An application error emitted after screenshot resolves must fail the home test (exit 1)');
console.log('screenshot-boundary: ok');
