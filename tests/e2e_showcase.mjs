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

async function clickHoleAtBoardOffset(page, dxRatio, dyRatio) {
  const canvas = page.locator('canvas').first();
  const box = await canvas.boundingBox();
  if (!box) throw new Error('Canvas missing');
  await page.mouse.click(box.x + box.width * dxRatio, box.y + box.height * dyRatio);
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

    // ── 1. AP-07 Photodiode Optical Bench Showcase ─────────────────────────
    await page.getByTestId('experiment-select').selectOption('AP-07');
    await page.waitForTimeout(550);

    if ((await page.locator('[data-testid="cam-breadboard"]').count()) !== 0) {
      throw new Error('AP-07 optics bench should hide unused Breadboard preset');
    }
    if ((await page.locator('[data-testid="component-fab-btn"]').count()) !== 0) {
      throw new Error('AP-07 optics bench should hide breadboard component FAB');
    }
    await page.waitForSelector('[data-testid="cam-optics"]');
    await page.waitForSelector('[data-testid="panel-optical-rail"]');

    const apBlue = parseMeasurement(await page.getByTestId('readout-dmm').innerText());
    if (apBlue.unit !== 'uA' || !(apBlue.val > 120 && apBlue.val < 200)) {
      throw new Error(`Expected AP-07 470nm blue photocurrent 120..200 uA, got ${JSON.stringify(apBlue)}`);
    }

    await page.getByTestId('filter-635').click();
    await page.waitForTimeout(120);
    const apRed = parseMeasurement(await page.getByTestId('readout-dmm').innerText());

    await page.getByTestId('filter-850').click();
    await page.waitForTimeout(120);
    const apIr = parseMeasurement(await page.getByTestId('readout-dmm').innerText());
    if (!(apIr.val > apRed.val && apRed.val > apBlue.val)) {
      throw new Error(`Expected monotonic Si R(lambda): ${apIr.val}, ${apRed.val}, ${apBlue.val}`);
    }

    await page.getByTestId('filter-dark').click();
    await page.waitForTimeout(120);
    const apDark = parseMeasurement(await page.getByTestId('readout-dmm').innerText());
    if (apDark.unit !== 'uA' || !(apDark.val >= 0 && apDark.val < 1.0)) {
      throw new Error(`KNOWN-BAD-RED failed: Dark cap expected [0, 1) uA, got ${JSON.stringify(apDark)}`);
    }

    await page.getByTestId('filter-470').click();
    await page.getByTestId('optics-distance-slider').fill('30');
    await page.waitForTimeout(120);
    const apFar = parseMeasurement(await page.getByTestId('readout-dmm').innerText());
    if (!(apFar.val < apBlue.val * 0.5)) {
      throw new Error(`Expected 30cm drop: near=${apBlue.val}, far=${apFar.val}`);
    }

    await page.getByTestId('optics-distance-slider').fill('15');
    await page.getByTestId('cam-overview').click();
    await page.waitForTimeout(500);
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v3_ap07_overview.png` });
    }

    // ── 2. BEEE-02 + Floating '+' Searchable Component FAB + 3D Hole Place + HV Unlock ──
    await page.getByTestId('experiment-select').selectOption('BEEE-02');
    await page.waitForTimeout(500);

    if ((await page.locator('[data-testid="cam-optics"]').count()) !== 0) {
      throw new Error('BEEE-02 should hide Optical Rail preset');
    }

    const b02Both = parseMeasurement(await page.getByTestId('readout-dmm').innerText());
    await page.getByTestId('psu-ch2-coarse').focus();
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(120);
    const b02Ch1Only = parseMeasurement(await page.getByTestId('readout-dmm').innerText());

    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowUp');
    await page.getByTestId('psu-ch1-coarse').focus();
    for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(120);
    const b02Ch2Only = parseMeasurement(await page.getByTestId('readout-dmm').innerText());

    if (Math.abs(b02Both.val - (b02Ch1Only.val + b02Ch2Only.val)) > 0.03) {
      throw new Error(`Superposition identity failed: ${b02Both.val} vs ${b02Ch1Only.val} + ${b02Ch2Only.val}`);
    }

    await page.getByTestId('reset-bench-btn').click();
    await page.waitForTimeout(300);

    // Open bottom-right '+' Bubble Menu, search "zener", open its options, screenshot FAB menu
    await page.getByTestId('component-fab-btn').click();
    await page.waitForSelector('[data-testid="component-fab-menu"]');
    await page.getByTestId('fab-search-input').fill('resistor');
    await page.waitForTimeout(80);
    await page.getByTestId('fab-value-resistor').fill('4700');
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v3_beee02_fab.png` });
    }

    // Arm 3D placement and click TWO 3D holes on the right half of the breadboard!
    await page.getByTestId('fab-place-resistor').click();
    await page.waitForTimeout(100);
    const hintPlacing = await page.getByTestId('viewport-hint').innerText();
    if (!hintPlacing.includes('Placing resistor')) {
      throw new Error(`Expected 3D placement prompt, got ${hintPlacing}`);
    }
    await clickHoleAtBoardOffset(page, 0.62, 0.44);
    await page.waitForTimeout(80);
    await clickHoleAtBoardOffset(page, 0.72, 0.44);
    await page.waitForTimeout(250);

    // Clicking second 3D hole must finish placement, add the 4th part, & open floating inspector!
    const inspText = await page.getByTestId('component-inspector').innerText();
    if (!inspText.includes('R11')) {
      throw new Error(`Expected new placed 4.7k resistor inspector R11, got ${inspText}`);
    }

    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v3_beee02_breadboard.png` });
    }

    // Verify HV Unlock goes beyond 30V cleanly
    await page.getByTestId('psu-hv-toggle').click();
    await page.getByTestId('psu-ch1-coarse').focus();
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowUp'); // 10V -> 40V (step 5V)
    await page.waitForTimeout(120);
    const hvLed = await page.getByTestId('psu-ch1-led').innerText();
    if (parseMeasurement(hvLed).val <= 30) {
      throw new Error(`Expected HV unlocked PSU > 30 V, got ${hvLed}`);
    }

    // Pull wire -> 0.00 mA
    await page.getByTestId('tab-wires').click();
    await page.getByTestId('remove-wire-w-b02-5').click();
    await page.waitForTimeout(120);
    const b02Open = parseMeasurement(await page.getByTestId('readout-dmm').innerText());
    if (b02Open.unit !== 'mA' || Math.abs(b02Open.val) > 1e-4) {
      throw new Error(`KNOWN-BAD-RED pull-wire failed: expected 0.00 mA, got ${JSON.stringify(b02Open)}`);
    }

    // ── 3. BEEE-03 Thevenin + Parallel Ammeter Guard ───────────────────────
    await page.getByTestId('experiment-select').selectOption('BEEE-03');
    await page.getByTestId('tab-instruments').click();
    await page.waitForTimeout(250);
    const b03Loaded = parseMeasurement(await page.getByTestId('readout-dmm').innerText());
    await page.getByTestId('toggle-load-btn').click();
    await page.waitForTimeout(120);
    const b03Vth = parseMeasurement(await page.getByTestId('readout-dmm').innerText());
    if (!(Math.abs(b03Loaded.val - 2.54) < 0.1 && Math.abs(b03Vth.val - 5.0) < 0.1)) {
      throw new Error(`BEEE-03 mismatch: VL=${b03Loaded.val}, Vth=${b03Vth.val}`);
    }

    // ── 4. BEEE-04 Norton & MPT ───────────────────────────────────────────
    await page.getByTestId('experiment-select').selectOption('BEEE-04');
    await page.waitForTimeout(250);
    for (const rVal of ['220', '440', '680', '1000', '1600']) {
      await page.getByTestId('load-resistance-slider').fill(rVal);
      await page.waitForTimeout(70);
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
    if (!(mptPowersMw[2] > mptPowersMw[0] && mptPowersMw[2] > mptPowersMw[4])) {
      throw new Error(`Expected MPT curve peak at 680 Ohm, got ${JSON.stringify(mptPowersMw)}`);
    }

    // ── 5. BEEE-09 Zener Regulation + 10A Fuse Trip ───────────────────────
    await page.getByTestId('experiment-select').selectOption('BEEE-09');
    await page.waitForTimeout(200);
    const b09Reg = parseMeasurement(await page.getByTestId('readout-dmm').innerText());
    if (!(b09Reg.val > 4.95 && b09Reg.val < 5.3)) {
      throw new Error(`Expected BEEE-09 Zener regulation ~5.1V, got ${b09Reg.val}`);
    }

    await page.getByTestId('experiment-select').selectOption('FREESTYLE');
    await page.getByTestId('tab-instruments').click();
    await page.waitForTimeout(200);
    await page.getByTestId('dmm-socket-10a').click();
    await page.getByTestId('dmm-mode-DC_10A').click();
    await page.getByTestId('post-ch1-pos').click();
    await page.getByTestId('post-dmm-pos').click();
    await page.getByTestId('post-dmm-com').click();
    await page.getByTestId('post-ch1-neg').click();
    await page.waitForTimeout(160);
    const lcdFault = await page.getByTestId('dmm-lcd').innerText();
    if (!lcdFault.includes('FUSE')) {
      throw new Error(`KNOWN-BAD-RED 10A across source must trip FUSE, got ${lcdFault}`);
    }

    // ── 6. BEEE-01 Resistor Color Decoder + OHMS Probe ──────────────────────
    await page.getByTestId('experiment-select').selectOption('BEEE-01');
    await page.getByTestId('tab-instruments').click();
    await page.waitForTimeout(350);

    const b01Ohms = parseMeasurement(await page.getByTestId('readout-dmm').innerText());
    if (b01Ohms.unit !== 'Ohm' || !(b01Ohms.val > 990 && b01Ohms.val < 1010)) {
      throw new Error(`Expected BEEE-01 R1 ~1000 Ohm, got ${JSON.stringify(b01Ohms)}`);
    }

    await page.waitForSelector('[data-testid="panel-resistor-decoder"]');
    const decMatch = await page.getByTestId('decoder-status').innerText();
    if (!decMatch.includes('Matches R1')) {
      throw new Error(`Expected BEEE-01 default Brown-Black-Red to match R1, got "${decMatch}"`);
    }
    await page.getByTestId('decoder-mult').selectOption('3');
    const decMismatch = await page.getByTestId('decoder-status').innerText();
    if (!decMismatch.includes('Mismatch')) {
      throw new Error(`KNOWN-BAD-RED expected Orange multiplier to mismatch R1, got "${decMismatch}"`);
    }
    await page.getByTestId('decoder-mult').selectOption('2');
    await page.getByTestId('cam-overview').click();
    await page.waitForTimeout(400);
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v4_beee01.png` });
    }

    // ── 7. BEEE-10 CE BJT Amplifier + FGEN + Dual-Trace CRO Clipping ────────
    await page.getByTestId('experiment-select').selectOption('BEEE-10');
    await page.getByTestId('tab-instruments').click();
    await page.waitForSelector('[data-testid="panel-fgen-cro"]');
    await page.waitForTimeout(300);

    await page.getByTestId('fgen-preset-linear').click();
    await page.waitForTimeout(250);
    const badgeLinear = await page.getByTestId('cro-clipping-badge').innerText();
    if (!badgeLinear.includes('CLASS-A LINEAR')) {
      throw new Error(`Expected BEEE-10 15mV to run in CLASS-A LINEAR, got "${badgeLinear}"`);
    }
    const gainText = await page.getByTestId('cro-gain').innerText();
    const gm = gainText.match(/=\s*(\d+(?:\.\d+)?)/);
    const gainLinear = gm ? Number(gm[1]) : NaN;
    if (!(gainLinear > 10)) {
      throw new Error(`Expected CE amplifier gain |Av| > 10 at 15mV, got "${gainText}"`);
    }

    await page.getByTestId('fgen-preset-clip').click();
    await page.waitForTimeout(250);
    const badgeClip = await page.getByTestId('cro-clipping-badge').innerText();
    if (!badgeClip.includes('CLIPPING DISTORTION')) {
      throw new Error(`Expected BEEE-10 180mV to trigger CLIPPING DISTORTION, got "${badgeClip}"`);
    }
    const b10DcQ = parseMeasurement(await page.getByTestId('readout-dmm').innerText());

    await page.getByTestId('cam-overview').click();
    await page.waitForTimeout(450);
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v4_beee10_clipping.png` });
    }

    if (consoleErrors.length || pageErrors.length) {
      throw new Error(JSON.stringify({ consoleErrors, pageErrors }));
    }

    console.log(
      JSON.stringify(
        {
          ok: true,
          ap07: { blueUa: apBlue.val, redUa: apRed.val, irUa: apIr.val, darkUa: apDark.val, far30cmUa: apFar.val },
          beee01: { r1Ohms: b01Ohms.val, decoderMatch: true, decoderKnownBadMismatch: true },
          beee02: { bothMa: b02Both.val, ch1OnlyMa: b02Ch1Only.val, ch2OnlyMa: b02Ch2Only.val, hvLed, openWireMa: b02Open.val },
          beee03: { loadedV: b03Loaded.val, vthV: b03Vth.val },
          beee04: { powersMw: mptPowersMw },
          beee09RegV: b09Reg.val,
          beee10: { vcqDcV: b10DcQ.val, gainLinear, linearBadge: badgeLinear, clipBadge: badgeClip },
          freestylePlaced3DPart: inspText.trim(),
          fuse10ATripped: true,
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
