import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const OFFLINE_HTML = path.resolve('apps/web/dist-offline/index.html');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const LAUNCH_OPTIONS = {
  headless: true,
  args: [
    '--enable-webgl',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
  ],
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
    : fs.existsSync(EDGE)
      ? { executablePath: EDGE }
      : {}),
};

async function main() {
  if (!fs.existsSync(OFFLINE_HTML)) {
    throw new Error(`Offline bundle missing at ${OFFLINE_HTML}. Run "npm run build:offline" first.`);
  }

  const stat = fs.statSync(OFFLINE_HTML);
  if (stat.size < 500_000) {
    throw new Error(`Offline bundle unexpectedly small (${stat.size} bytes)`);
  }

  const browser = await chromium.launch(LAUNCH_OPTIONS);
  const consoleErrors = [];
  const pageErrors = [];
  const externalRequests = [];

  try {
    const context = await browser.newContext({ viewport: { width: 1366, height: 840 } });
    const page = await context.newPage();

    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text());
    });
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('request', (req) => {
      const url = req.url();
      if (url.startsWith('http://') || url.startsWith('https://')) {
        externalRequests.push(url);
      }
    });

    const fileUrl = pathToFileURL(OFFLINE_HTML).href;
    await page.goto(fileUrl, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid="workbench-shell"]');

    // Switch through Electronics, Physics & Robotics labs purely offline via file:///
    for (const id of ['AP-07', 'BEEE-05', 'AMRD-10']) {
      await page.getByTestId('experiment-select').selectOption(id);
      await page.waitForTimeout(250);
    }

    await page.getByTestId('record-reading-btn').click();
    const recText = await page.getByTestId('record-reading-btn').innerText();
    if (!recText.includes('(1)')) {
      throw new Error(`Expected offline Record Reading to capture 1 point, got "${recText}"`);
    }

    if (externalRequests.length > 0) {
      throw new Error(`Offline bundle issued network requests: ${JSON.stringify(externalRequests)}`);
    }
    if (consoleErrors.length > 0 || pageErrors.length > 0) {
      throw new Error(JSON.stringify({ consoleErrors, pageErrors }));
    }

    console.log(
      JSON.stringify(
        {
          ok: true,
          bundleBytes: stat.size,
          fileUrlLoaded: true,
          externalRequests: 0,
          consoleErrors: 0,
          pageErrors: 0,
        },
        null,
        2,
      ),
    );
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
