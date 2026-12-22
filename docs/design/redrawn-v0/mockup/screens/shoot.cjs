// node shoot.cjs [screen…]: each screen on a computer (1440x810) and a phone (390x844), into ../out/shot-*.jpg
const {chromium}=require('playwright'),path=require('path');
const all=['square','court','common','ground','lamp','house','market','lesson','settings','front'],want=process.argv.slice(2).length?process.argv.slice(2):all;
(async()=>{const b=await chromium.launch();await Promise.all([['w',1440,810,4/3],['p',390,844,2]].map(async([z,width,height,d])=>{const c=await b.newContext({viewport:{width,height},deviceScaleFactor:d});
 await Promise.all(want.map(async s=>{const p=await c.newPage();p.on('pageerror',e=>console.log(s,z,e.message));await p.goto('file://'+path.join(__dirname,'index.html')+'?at='+s);await p.waitForFunction('window.ready');
  const o=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);if(o>0)console.log(s,z,'too wide by',o);
  await p.screenshot({path:path.join(__dirname,`../out/shot-${s}-${z}.jpg`),type:'jpeg',quality:86,fullPage:['front','settings','lesson','market'].includes(s)})}))}));await b.close()})();
