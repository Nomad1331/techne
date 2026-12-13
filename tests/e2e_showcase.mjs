import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const URL = process.env.TECHNE_URL ?? 'http://127.0.0.1:5173/';
const SHOT_DIR = process.env.TECHNE_SHOT_DIR ?? '';

function parseMeasurement(text) {
  const m = text.trim().match(/(-?\d+(?:\.\d+)?)\s*([a-zA-Z]+)?/);
  if (!m) return { val: NaN, unit: '' };
  return { val: Number(m[1]), unit: m[2] ?? '' };
}

async function run() {
  const browser = await chromium.launch({
    executablePath: EDGE,
    headless: true,
    args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });

  const consoleErrors = [];
  const pageErrors = [];

  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text());
    });
    page.on('pageerror', (e) => pageErrors.push(e.message));

    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="workbench-shell"]');

    // ── 1. AP-07 Photodiode Optical Bench Showcase (Zero Breadboard Clutter!) ──
    await page.getByTestId('experiment-select').selectOption('AP-07');
    await page.waitForTimeout(550);

    // Must show Optical Rail preset and hide unused Breadboard preset
    if ((await page.locator('[data-testid="cam-breadboard"]').count()) !== 0) {
      throw new Error('AP-07 optics bench should hide unused Breadboard preset');
    }
    await page.waitForSelector('[data-testid="cam-optics"]');
    await page.waitForSelector('[data-testid="panel-optical-rail"]');

    const apBlue = parseMeasurement(await page.getByTestId('readout-dmm').innerText());
    if (apBlue.unit !== 'uA' || !(apBlue.val > 120 && apBlue.val < 200)) {
      throw new Error(`Expected AP-07 470nm blue photocurrent 120..200 uA, got ${JSON.stringify(apBlue)}`);
    }

    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v2_ap07_optics.png` });
    }

    await page.getByTestId('filter-635').click();
    await page.waitForTimeout(150);
    const apRed = parseMeasurement(await page.getByTestId('readout-dmm').innerText());

    await page.getByTestId('filter-850').click();
    await page.waitForTimeout(150);
    const apIr = parseMeasurement(await page.getByTestId('readout-dmm').innerText());

    if (
      apRed.unit !== 'uA' ||
      apIr.unit !== 'uA' ||
      !(apIr.val > apRed.val && apRed.val > apBlue.val)
    ) {
      throw new Error(`Expected monotonic Si R(lambda): ${apIr.val}, ${apRed.val}, ${apBlue.val}`);
    }

    await page.getByTestId('filter-dark').click();
    await page.waitForTimeout(150);
    const apDark = parseMeasurement(await page.getByTestId('readout-dmm').innerText());
    if (apDark.unit !== 'uA' || !(apDark.val >= 0 && apDark.val < 1.0)) {
      throw new Error(`KNOWN-BAD-RED failed: Dark cap expected [0, 1) uA, got ${JSON.stringify(apDark)}`);
    }

    await page.getByTestId('filter-remove').click();
    await page.waitForTimeout(150);
    const apBare = parseMeasurement(await page.getByTestId('readout-dmm').innerText());
    if (apBare.unit !== 'uA' || !(apBare.val > 200)) {
      throw new Error(`Expected bare unfiltered lamp > 200 uA, got ${JSON.stringify(apBare)}`);
    }

    // Distance inverse-square drop & voltage sweep
    await page.getByTestId('filter-470').click();
    await page.getByTestId('optics-distance-slider').fill('30');
    await page.waitForTimeout(120);
    const apFar = parseMeasurement(await page.getByTestId('readout-dmm').innerText());
    if (apFar.unit !== 'uA' || !(apFar.val < apBlue.val * 0.5)) {
      throw new Error(`Expected 30cm carriage drop: near=${apBlue.val}, far=${apFar.val}`);
    }

    await page.getByTestId('optics-distance-slider').fill('15');
    await page.getByTestId('psu-ch1-coarse').focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(80);
    await page.getByTestId('record-reading-btn').click();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await page.waitForTimeout(80);
    await page.getByTestId('record-reading-btn').click();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await page.waitForTimeout(80);
    await page.getByTestId('record-reading-btn').click();

    // Check full bench overview framing & non-clipping front cable drape
    await page.getByTestId('cam-overview').click();
    await page.waitForTimeout(500);
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v2_ap07_overview.png` });
    }

    // ── 2. BEEE-02 Superposition + Custom Part Tinkering Inside Preset Lab ──
    await page.getByTestId('experiment-select').selectOption('BEEE-02');
    await page.waitForTimeout(450);

    // Must show Breadboard preset and hide Optical Rail preset & Optical Rail panel
    if ((await page.locator('[data-testid="cam-optics"]').count()) !== 0) {
      throw new Error('BEEE-02 breadboard lab should hide unused Optical Rail preset');
    }
    if ((await page.locator('[data-testid="panel-optical-rail"]').count()) !== 0) {
      throw new Error('BEEE-02 breadboard lab should hide unused Optical Rail UI panel');
    }

    const b02Both = parseMeasurement(await page.getByTestId('readout-dmm').innerText());
    await page.getByTestId('psu-ch2-coarse').focus();
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(150);
    const b02Ch1Only = parseMeasurement(await page.getByTestId('readout-dmm').innerText());

    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowUp');
    await page.getByTestId('psu-ch1-coarse').focus();
    for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(150);
    const b02Ch2Only = parseMeasurement(await page.getByTestId('readout-dmm').innerText());

    if (
      b02Both.unit !== 'mA' ||
      b02Ch1Only.unit !== 'mA' ||
      b02Ch2Only.unit !== 'mA' ||
      Math.abs(b02Both.val - (b02Ch1Only.val + b02Ch2Only.val)) > 0.03
    ) {
      throw new Error(
        `Superposition identity failed: I_both=${b02Both.val}, I1=${b02Ch1Only.val}, I2=${b02Ch2Only.val}`,
      );
    }

    // Open Parts Tab even inside BEEE-02 -> place custom Resistor + Switch + Capacitor -> live ELK update!
    await page.getByTestId('reset-bench-btn').click();
    await page.waitForTimeout(150);
    await page.getByTestId('tab-parts').click();
    await page.waitForSelector('[data-testid="parts-builder"]');
    await page.getByTestId('pick-kind-capacitor').click();
    await page.getByTestId('add-component-btn').click();
    await page.getByTestId('pick-kind-switch').click();
    await page.getByTestId('add-component-btn').click();

    // Edit R1 resistance live via Inspector -> live current shifts!
    await page.getByTestId('placed-part-R1').click();
    await page.getByTestId('inspector-value-input').fill('2000');
    await page.waitForTimeout(250);
    const b02Modified = parseMeasurement(await page.getByTestId('readout-dmm').innerText());
    if (!(b02Modified.val < b02Both.val)) {
      throw new Error(`Expected raising R1 from 1k -> 2k to lower IR3: before=${b02Both.val}, after=${b02Modified.val}`);
    }

    // Pull wire -> current collapses to 0.00 mA
    await page.getByTestId('remove-wire-w-b02-5').click();
    await page.waitForTimeout(150);
    const b02Open = parseMeasurement(await page.getByTestId('readout-dmm').innerText());
    if (b02Open.unit !== 'mA' || Math.abs(b02Open.val) > 1e-4) {
      throw new Error(`KNOWN-BAD-RED pull-wire failed: expected 0.00 mA, got ${JSON.stringify(b02Open)}`);
    }

    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v2_beee02_parts.png` });
    }

    // ── 3. BEEE-03 Thevenin + Guided Parallel Ammeter Guard ────────────────
    await page.getByTestId('experiment-select').selectOption('BEEE-03');
    await page.getByTestId('tab-instruments').click();
    await page.waitForTimeout(250);
    const b03Loaded = parseMeasurement(await page.getByTestId('readout-dmm').innerText());
    await page.getByTestId('toggle-load-btn').click();
    await page.waitForTimeout(150);
    const b03Vth = parseMeasurement(await page.getByTestId('readout-dmm').innerText());
    if (!(Math.abs(b03Loaded.val - 2.54) < 0.1 && Math.abs(b03Vth.val - 5.0) < 0.1)) {
      throw new Error(`BEEE-03 Thevenin mismatch: VL=${b03Loaded.val}, Vth=${b03Vth.val}`);
    }

    await page.getByTestId('mode-guided').click();
    await page.getByTestId('tab-instruments').click();
    await page.getByTestId('dmm-mode-DC_MA').click();
    await page.getByTestId('post-ch1-pos').click();
    await page.getByTestId('post-dmm-pos').click();
    await page.getByTestId('post-dmm-com').click();
    await page.getByTestId('post-ch1-neg').click();
    await page.waitForTimeout(150);
    await page.waitForSelector('[data-testid="parallel-ammeter-warning"]');

    // ── 4. BEEE-04 Norton & Maximum Power Transfer Peak Proof ─────────────
    await page.getByTestId('experiment-select').selectOption('BEEE-04');
    await page.getByTestId('mode-assisted').click();
    await page.getByTestId('tab-instruments').click();
    await page.waitForTimeout(250);
    for (const rVal of ['220', '440', '680', '1000', '1600']) {
      await page.getByTestId('load-resistance-slider').fill(rVal);
      await page.waitForTimeout(80);
      await page.getByTestId('record-reading-btn').click();
    }
    await page.getByTestId('tab-observations').click();
    const mptPowersMw = await page
      .locator('[data-testid="observation-table"] tbody tr')
      .evaluateAll((rows) =>
        rows.map((tr) => {
          const cell = tr.querySelectorAll('td')[4]?.textContent ?? '';
          const pm = cell.match(/\/\s*(\d+(?:\.\d+)?)mW/);
          return pm ? Number(pm[1]) : NaN;
        }),
      );
    if (
      mptPowersMw.length !== 5 ||
      !(mptPowersMw[2] > mptPowersMw[0] && mptPowersMw[2] > mptPowersMw[4] && mptPowersMw[2] > 13.0)
    ) {
      throw new Error(`Expected MPT peak > 13 mW at RL=680 Ohm, got ${JSON.stringify(mptPowersMw)}`);
    }
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v2_beee04_mpt.png` });
    }

    // ── 5. BEEE-09 Zener Regulation Line Sweep (Vin=2V vs Vin=9V) ──────────
    await page.getByTestId('experiment-select').selectOption('BEEE-09');
    await page.waitForTimeout(200);
    const b09At9V = parseMeasurement(await page.getByTestId('readout-dmm').innerText());
    await page.getByTestId('tab-instruments').click();
    await page.getByTestId('psu-ch1-coarse').focus();
    for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(150);
    const b09At2V = parseMeasurement(await page.getByTestId('readout-dmm').innerText());
    if (
      b09At9V.unit !== 'V' ||
      !(b09At9V.val > 4.95 && b09At9V.val < 5.3 && b09At2V.val < 2.0)
    ) {
      throw new Error(`Expected Zener regulation (~5.12V @ 9V, <2V @ 2V), got 9V=${b09At9V.val}, 2V=${b09At2V.val}`);
    }

    // ── 6. Freestyle Free-Build + 3D Hole Pick Mode + 10A Fuse Trip ────────
    await page.getByTestId('experiment-select').selectOption('FREESTYLE');
    await page.waitForTimeout(250);
    await page.getByTestId('tab-parts').click();
    await page.getByTestId('pick-kind-bjt_npn').click();
    await page.getByTestId('place-on-3d-btn').click();
    const placingHint = await page.getByTestId('viewport-hint').innerText();
    if (!placingHint.includes('Placing bjt_npn')) {
      throw new Error(`Expected 3D click-hole placing HUD prompt, got ${placingHint}`);
    }
    await page.getByTestId('add-component-btn').click();
    await page.waitForTimeout(300);

    await page.getByTestId('tab-instruments').click();
    await page.getByTestId('dmm-socket-10a').click();
    await page.getByTestId('dmm-mode-DC_10A').click();
    await page.getByTestId('post-ch1-pos').click();
    await page.getByTestId('post-dmm-pos').click();
    await page.getByTestId('post-dmm-com').click();
    await page.getByTestId('post-ch1-neg').click();
    await page.waitForTimeout(180);
    const lcdFault = await page.getByTestId('dmm-lcd').innerText();
    if (!lcdFault.includes('FUSE') || lcdFault.includes('5.00 V')) {
      throw new Error(`KNOWN-BAD-RED 10A across source must trip FUSE, got ${lcdFault}`);
    }

    if (consoleErrors.length || pageErrors.length) {
      throw new Error(JSON.stringify({ consoleErrors, pageErrors }));
    }

    console.log(
      JSON.stringify(
        {
          ok: true,
          ap07: { blueUa: apBlue.val, redUa: apRed.val, irUa: apIr.val, darkUa: apDark.val, bareUa: apBare.val, far30cmUa: apFar.val },
          beee02: { bothMa: b02Both.val, ch1OnlyMa: b02Ch1Only.val, ch2OnlyMa: b02Ch2Only.val, editedR1Ma: b02Modified.val, openWireMa: b02Open.val },
          beee03: { loadedV: b03Loaded.val, vthV: b03Vth.val, parallelAmmeterGuarded: true },
          beee04: { powersMw: mptPowersMw },
          beee09: { reg9V: b09At9V.val, subKnee2V: b09At2V.val },
          freestyle: { bjtPlacingHudOk: true, fuse10ATripped: true },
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

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
