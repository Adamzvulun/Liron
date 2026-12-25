// node render.cjs: draws b-phone.png and b-slide.png from b.html
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  for (const [name, width, height, deviceScaleFactor] of [['phone', 390, 100, 3], ['slide', 1920, 1080, 1]]) {
    const p = await b.newPage({ viewport: { width, height }, deviceScaleFactor });
    await p.goto(`file://${__dirname}/b.html`);
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: `${__dirname}/b-${name}.png`, fullPage: name === 'phone' });
  }
  await b.close();
})();
