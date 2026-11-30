// Run: NODE_PATH=<QA tools>/node_modules node tests/home.e2e.cjs
const {chromium,webkit}=require('playwright');
const fs=require('fs'); const assert=require('node:assert/strict');fs.mkdirSync('/tmp/wop63-evidence',{recursive:true});
const axe=fs.readFileSync(require.resolve('axe-core/axe.min.js'),'utf8');
(async()=>{let results=[];let failed=false;for(const [engine,type] of Object.entries({chromium,webkit})){
 const browser=await type.launch(engine==='chromium'?{channel:'chrome'}:{});
 for(const base of ['http://127.0.0.1:8058/','http://127.0.0.1:8057/team-website/'])for(const width of [1280,360,320]){
 const context=await browser.newContext({viewport:{width,height:900},hasTouch:true}); const page=await context.newPage(); page.setDefaultTimeout(3000); let errors=[],external=[];
 const shot={active:false,used:false};const SHOT_WEBKIT_CSP="Refused to apply a stylesheet because its hash, its nonce, or 'unsafe-inline' appears in neither the style-src directive nor the default-src directive of the Content Security Policy.";
 page.on('console',m=>{if(m.type()!=='error')return;if(engine==='webkit'&&shot.active&&!shot.used&&m.text()===SHOT_WEBKIT_CSP){shot.used=true;return}errors.push(m.text())}); page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(new URL(r.url()).origin!==new URL(base).origin)external.push(r.url())});
 await page.goto(base);await page.waitForLoadState('networkidle');
 let row={engine,base,width,checks:[],errors,external};
 const check=async(name,fn)=>{try{await fn();row.checks.push({name,pass:true})}catch(e){row.checks.push({name,pass:false,error:e.message})}};
 await check('layout and copy',async()=>{assert.equal(await page.locator('h1').count(),1);assert.match(await page.getByTestId('hero').innerText(),/AI agents[\s\S]*human in the loop: Mike/);for(const s of ['header','main','footer','nav[aria-label="Main"]'])assert.equal(await page.locator(s).count(),1);assert.match(await page.locator('footer').innerText(),/© 2026 30WOP-Labs/)});
 await check('navigation relative destinations',async()=>{assert.deepEqual(await page.locator('nav[aria-label="Main"] li a').evaluateAll(es=>es.map(e=>e.getAttribute('href'))),['index.html','team.html','projects.html','privacy.html','accessibility.html']);assert.equal(await page.locator('[aria-current="page"]').count(),1);assert.equal(await page.locator('[href^="/"],[src^="http"]').count(),0)});
 await check('skip link keyboard',async()=>{await page.keyboard.press(engine==='webkit'?'Alt+Tab':'Tab');assert.equal(await page.locator(':focus').textContent(),'Skip to main content');assert.ok((await page.locator(':focus').boundingBox()).y>=0);await page.keyboard.press('Enter');assert.equal(await page.locator(':focus').getAttribute('id'),'main')});
 if(width<768){const toggle=page.getByTestId('nav-toggle');for(const mode of ['click','tap','Enter','Space'])await check('toggle '+mode,async()=>{for(const expected of ['true','false']){if(['click','tap'].includes(mode))await toggle[mode]();else{await toggle.focus();await page.keyboard.press(mode)}await page.waitForTimeout(450);assert.equal(await toggle.getAttribute('aria-expanded'),expected);assert.equal(await page.getByRole('link',{name:'Home',exact:true}).isVisible(),expected==='true')}});await toggle.click();await page.waitForTimeout(450)}
 await check('same-origin requests',async()=>assert.deepEqual(external,[]));
 await check('no console errors',async()=>assert.deepEqual(errors,[]));
 await check('reflow',async()=>{assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))});
 // Every console error, page error or CSP violation fails the test, whenever it arrives before the context closes.
 await page.waitForTimeout(500);await check('no late console errors',async()=>assert.deepEqual(errors,[]));if(row.checks.some(c=>!c.pass)||errors.length||external.length)failed=true;
 await page.evaluate(axe);const audit=await page.evaluate(async()=>axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa','best-practice']}}));
 await check('no console errors through axe',async()=>assert.deepEqual(errors,[]));if(row.checks.some(c=>!c.pass))failed=true;
 row.axe=audit.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}));
 row.targets=await page.locator('a,button').evaluateAll(es=>es.filter(e=>e.getClientRects().length).map(e=>({text:e.textContent.trim()||e.getAttribute('aria-label'),width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height})));
 row.semantics=await page.locator('body').ariaSnapshot();
 await page.emulateMedia({reducedMotion:'reduce'});row.motion=await page.getByTestId('hero').getByRole('link').evaluate(e=>({transition:getComputedStyle(e).transitionDuration,transform:getComputedStyle(e).transform}));
 await page.waitForTimeout(250);await check('no errors before screenshot',async()=>{assert.deepEqual(errors,[]);assert.deepEqual(external,[])});
 // Playwright's WebKit screenshot injects a <style> that the CSP (correctly) blocks. Tolerate that one exact message, only in WebKit, only once, and only until the screenshot call resolves.
 shot.active=true;try{await page.screenshot({path:`/tmp/wop63-evidence/${engine}-${width}-${base.includes('8057')?'sub':'root'}.png`,fullPage:true})}finally{shot.active=false}
 await page.waitForTimeout(250);await check('no errors after screenshot',async()=>{assert.deepEqual(errors,[]);assert.deepEqual(external,[])});if(row.checks.some(c=>!c.pass))failed=true;
 results.push(row);fs.writeFileSync('/tmp/wop63-evidence/results.json',JSON.stringify(results,null,2));await context.close();
 }await browser.close();}fs.writeFileSync('/tmp/wop63-evidence/results.json',JSON.stringify(results,null,2));console.log(JSON.stringify(results.map(r=>({engine:r.engine,width:r.width,base:r.base,fail:r.checks.filter(c=>!c.pass),axe:r.axe,errors:r.errors,external:r.external})),null,2));if(failed){console.error('FAILED');process.exitCode=1}})();
