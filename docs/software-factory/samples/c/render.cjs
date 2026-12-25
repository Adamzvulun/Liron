// node render.cjs: writes c-phone.png and c-slide.png from c.html
const { chromium } = require('playwright')
;(async () => {
  const browser = await chromium.launch()
  for (const [name, width, height, deviceScaleFactor] of [['phone', 390, 800, 3], ['slide', 1920, 1080, 1]]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor })
    await page.goto(`file://${__dirname}/c.html`)
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: `${__dirname}/c-${name}.png`, fullPage: true })
  }
  await browser.close()
})()
