import { chromium } from 'playwright';
const browser = await chromium.connectOverCDP('http://localhost:9333');
for (const context of browser.contexts()) for (const page of context.pages()) {
 console.log('PAGE', page.url());
 for (const frame of page.frames()) console.log('FRAME', frame.url().slice(0,150), (await frame.locator('body').innerText().catch(()=> '')).slice(0,1500));
 await page.screenshot({path:'artifacts/initial-vscode.png'});
}
await browser.close();
