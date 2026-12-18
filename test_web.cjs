// Prueba aislada del paquete compilado. Sin solicitudes externas ni datos financieros.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve('dist');
const csp=fs.readFileSync(path.join(root,'_headers'),'utf8').match(/Content-Security-Policy: (.+)/)[1];
const types={mjs:'text/javascript',js:'text/javascript',css:'text/css',html:'text/html',svg:'image/svg+xml',webmanifest:'application/manifest+json'};
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    for(const [width,height] of [[1440,900],[820,1180],[390,844]]){
      const page=await browser.newPage({viewport:{width,height}});
      page.setDefaultTimeout(5000);
      const issues=[];
      page.on('pageerror',e=>issues.push(e.message));
      page.on('console',m=>{if(m.type()==='error')issues.push(m.text())});
      await page.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(url.origin!=='https://pf.test')return route.abort();
        let name=url.pathname.slice(1)||'index.html';
        if(!fs.existsSync(path.join(root,name)))name+='.html';
        if(!/^[\w.-]+$/.test(name)||!fs.existsSync(path.join(root,name)))return route.fulfill({status:404});
        return route.fulfill({path:path.join(root,name),contentType:types[name.split('.').pop()]+'; charset=utf-8',
          headers:{'Content-Security-Policy':csp}});
      });
      await page.goto('https://pf.test/');
      assert(await page.locator('#submit').isEnabled());
      assert(!await page.locator('#space').isVisible());
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.locator('#mode').click();
      assert.equal(await page.locator('#heading').innerText(),'Crear perfil');
      await page.locator('#mode').click();await page.locator('#forgot').click();
      assert(!await page.locator('#passField').isVisible());
      await page.goto('https://pf.test/lab');
      await page.waitForURL('https://pf.test/');
      // Comprobar el montaje del diario vacío, aislado de Auth y del servidor real.
      await page.evaluate(()=>{
        window.pfBridge={scope:'qa',label:'',alias:()=>'',manage:()=>document.querySelector('#manager').showModal(),
          read:async()=>[],journal:async()=>({trades:[],digits:2,currency:'',updated:null}),
          market:async()=>{throw Error('Sin conexión')}};
        document.querySelector('#entry').hidden=true;
        document.querySelector('#space').hidden=false;
        const frame=document.createElement('iframe');frame.src='/lab#journal';document.querySelector('#workspace').append(frame);
      });
      const lab=page.frameLocator('iframe');
      await lab.locator('#cal-title').waitFor();
      await lab.locator('[data-scale=year]').click();
      assert.equal(await lab.locator('[data-scale=year]').getAttribute('aria-pressed'),'true');
      await lab.locator('#openMenu').click();
      await lab.locator('#siteMenu [data-go=pro]').click();
      await lab.locator('#pro.active').waitFor();
      await lab.locator('#openMenu').click();
      await lab.locator('#siteMenu [data-go=journal]').click();
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.locator('#manage').click();
      if(!await page.locator('#newAccount').isVisible())await page.locator('#add summary').click();
      assert(await page.locator('#newAccount').isVisible());
      assert(await page.locator('#manager').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      assert.deepEqual(issues,[]);
      console.log(width+'px OK');
      await page.close();
    }
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
