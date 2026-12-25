// node render.cjs: draws a-phone.png and a-slide.png from a.html, and fails if anything is cut off.
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch();
  for (const [name, width, height, scale] of [['phone', 390, 600, 3], ['slide', 1920, 1080, 1]]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
    await page.goto(`file://${__dirname}/a.html`);
    const cut = await page.evaluate(() => [...document.querySelectorAll('main, main *')].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.right > innerWidth || r.left < 0 || (innerWidth > 1200 && r.bottom > innerHeight) || (e.matches('.step') && e.scrollHeight > e.clientHeight + 28);
    }).map((e) => e.outerHTML.slice(0, 80)));
    if (cut.length) throw new Error(`${name} cut: ${cut.join('\n')}`);
    await page.screenshot({ path: `${__dirname}/a-${name}.png`, fullPage: name === 'phone' });
  }
  await browser.close();
})();
