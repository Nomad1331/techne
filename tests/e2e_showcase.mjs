import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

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
  const browser = await chromium.launch(LAUNCH_OPTIONS);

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
    if (SHOT_DIR) {
      await page.getByTestId('cam-optics').click();
      await page.waitForTimeout(450);
      await page.screenshot({ path: `${SHOT_DIR}/v3_ap07_rail_gap.png` });
    }
    await page.getByTestId('cam-overview').click();
    await page.waitForTimeout(700);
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
    await clickHoleAtBoardOffset(page, 0.66, 0.44);
    await page.waitForTimeout(250);

    // Clicking second 3D hole must finish placement, add the 4th part, & open floating inspector!
    const inspText = await page.getByTestId('component-inspector').innerText();
    if (!inspText.includes('R11')) {
      throw new Error(`Expected new placed 4.7k resistor inspector R11, got ${inspText}`);
    }

    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v3_beee02_breadboard.png` });
      await page.getByTestId('cam-overview').click();
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${SHOT_DIR}/v3_beee02_wires.png` });
      await page.getByTestId('cam-psu').click();
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${SHOT_DIR}/v3_psu_closeup.png` });
      await page.getByTestId('cam-dmm').click();
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${SHOT_DIR}/v3_dmm_closeup.png` });
      await page.getByTestId('cam-overview').click();
      await page.waitForTimeout(200);
    }

    // Verify VOLTS <-> AMPS display toggle reads live mA precision (~0.004 A) instead of 0.00 A
    await page.getByTestId('psu-ch1-display-toggle').click();
    await page.waitForTimeout(80);
    const ch1AmpsLed = await page.getByTestId('psu-ch1-led').innerText();
    if (!ch1AmpsLed.includes('0.004')) {
      throw new Error(`Expected CH1 AMPS toggle to display ~0.004 A live current, got ${ch1AmpsLed}`);
    }
    await page.getByTestId('psu-ch1-display-toggle').click();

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
    if (SHOT_DIR) {
      await page.getByTestId('cam-breadboard').click();
      await page.waitForTimeout(350);
      await page.screenshot({ path: `${SHOT_DIR}/v4_beee09_zener.png` });
      await page.getByTestId('cam-overview').click();
      await page.waitForTimeout(200);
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
    // Verify True-RMS AC_VOLTS on modulated CE collector output (> 1.0 Vrms AC component)
    await page.getByTestId('dmm-mode-AC_VOLTS').click();
    await page.waitForTimeout(100);
    const b10AcV = parseMeasurement(await page.getByTestId('readout-dmm').innerText());
    if (b10AcV.unit !== 'V' || !(b10AcV.val > 1.0 && b10AcV.val < 3.0)) {
      throw new Error(`Expected BEEE-10 AC_VOLTS RMS > 1.0V on sine signal, got ${JSON.stringify(b10AcV)}`);
    }
    await page.getByTestId('dmm-mode-DC_VOLTS').click();
    await page.waitForTimeout(100);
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

    // ── 8. BEEE-05 Series RLC Resonance + Unused Equipment Isolation ───────
    await page.getByTestId('experiment-select').selectOption('BEEE-05');
    await page.getByTestId('tab-instruments').click();
    await page.waitForSelector('[data-testid="panel-ac-rlc"]');
    await page.waitForTimeout(300);

    // Unused breadboard & DC PSU presets must stay cleanly hidden on AC RLC bench
    if ((await page.locator('[data-testid="cam-psu"]').count()) !== 0) {
      throw new Error('BEEE-05 AC bench must hide unused PHY 8240D DC PSU preset');
    }
    if ((await page.locator('[data-testid="component-fab-btn"]').count()) !== 0) {
      throw new Error('BEEE-05 AC bench must hide breadboard Component FAB');
    }

    const rlcOffRes = parseMeasurement(await page.getByTestId('rlc-current-ma').innerText());
    await page.getByTestId('rlc-tune-res-btn').click();
    await page.waitForTimeout(200);
    const rlcResMa = parseMeasurement(await page.getByTestId('rlc-current-ma').innerText());
    const rlcPhaseText = await page.getByTestId('rlc-phase-deg').innerText();
    const rlcPhaseDeg = parseMeasurement(rlcPhaseText).val;
    const rlcBadge = await page.getByTestId('rlc-resonance-badge').innerText();

    if (!(rlcResMa.val > 490 && rlcResMa.val < 510 && rlcResMa.val > rlcOffRes.val * 3)) {
      throw new Error(`Expected BEEE-05 resonance ~500mA >> offRes (${rlcOffRes.val}mA), got ${rlcResMa.val}mA`);
    }
    if (Math.abs(rlcPhaseDeg) > 1.0 || !rlcBadge.includes('RESONANCE LOCK')) {
      throw new Error(`Expected phase ~0 deg & RESONANCE LOCK, got ${rlcPhaseText} / ${rlcBadge}`);
    }
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v5_beee05_rlc.png` });
    }
    // Check high f_r boundary (5 mH + 0.22 uF -> 4799 Hz <= 6000 Hz ceiling)
    await page.getByTestId('rlc-l-select').selectOption('0.005');
    await page.getByTestId('rlc-c-select').selectOption('2.2e-7');
    await page.getByTestId('rlc-tune-res-btn').click();
    await page.waitForTimeout(150);
    const highFrBadge = await page.getByTestId('rlc-resonance-badge').innerText();
    if (!highFrBadge.includes('RESONANCE LOCK')) {
      throw new Error(`Expected 4799 Hz high f_r lock cleanly inside 6000Hz range, got "${highFrBadge}"`);
    }

    // ── 9. BEEE-06 3-Phase Star / Delta + Open-Line Neutral Asymmetry ──────
    await page.getByTestId('experiment-select').selectOption('BEEE-06');
    await page.getByTestId('tab-instruments').click();
    await page.waitForSelector('[data-testid="panel-three-phase"]');
    await page.waitForTimeout(300);

    const starV = Number((await page.getByTestId('3p-ratio-v').innerText()).trim());
    const starI = Number((await page.getByTestId('3p-ratio-i').innerText()).trim());
    const starIn0 = parseMeasurement(await page.getByTestId('3p-in-a').innerText()).val;
    if (Math.abs(starV - Math.sqrt(3)) > 0.005 || Math.abs(starI - 1) > 0.005 || starIn0 > 0.01) {
      throw new Error(`Expected balanced Star VL/Vph=1.732, IL/Iph=1.000, In=0, got ${starV}, ${starI}, ${starIn0}`);
    }

    // Open Line R breaker (KNOWN-BAD-RED fault) -> I_R drops to 0 and Neutral current rises!
    await page.getByTestId('3p-breaker-R').click();
    await page.waitForTimeout(200);
    const faultIr = parseMeasurement(await page.getByTestId('3p-ir-a').innerText()).val;
    const faultIn = parseMeasurement(await page.getByTestId('3p-in-a').innerText()).val;
    if (faultIr > 0.01 || faultIn < 2.0) {
      throw new Error(`Expected Line R open to drop I_R=0 and raise I_N>2A, got I_R=${faultIr}, I_N=${faultIn}`);
    }
    await page.getByTestId('3p-breaker-R').click();
    await page.waitForTimeout(150);

    // Verify ME Load Bank 3x6 cam switches & benchtop meter probe selector
    await page.getByTestId('3p-cam-R-1').click(); // steps R: 3 -> 1 => unbalanced R
    await page.waitForTimeout(150);
    const unbalCamIn = parseMeasurement(await page.getByTestId('3p-in-a').innerText()).val;
    if (!(unbalCamIn > 0.5)) {
      throw new Error(`Expected stepping R cam switch down to create Star neutral current, got I_N=${unbalCamIn}`);
    }
    await page.getByTestId('3p-cam-R-3').click(); // restore R: 1 -> 3 balanced
    await page.getByTestId('3p-probe-toggle').click();
    await page.waitForTimeout(120);

    // Switch to Delta (Δ) -> V_L/V_ph = 1.000, I_L/I_ph = 1.732, Neutral breaker hidden
    await page.getByTestId('3p-mode-delta').click();
    await page.waitForTimeout(250);
    if ((await page.locator('[data-testid="3p-breaker-N"]').count()) !== 0) {
      throw new Error('Delta mode must hide Star neutral N breaker');
    }
    const deltaV = Number((await page.getByTestId('3p-ratio-v').innerText()).trim());
    const deltaI = Number((await page.getByTestId('3p-ratio-i').innerText()).trim());
    if (Math.abs(deltaV - 1) > 0.005 || Math.abs(deltaI - Math.sqrt(3)) > 0.005) {
      throw new Error(`Expected balanced Delta VL/Vph=1.000, IL/Iph=1.732, got ${deltaV}, ${deltaI}`);
    }
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v5_beee06_3phase.png` });
    }

    // ── 10. BEEE-07 1-Phase Transformer OC / SC / Load Efficiency ─────────
    await page.getByTestId('experiment-select').selectOption('BEEE-07');
    await page.getByTestId('tab-instruments').click();
    await page.waitForSelector('[data-testid="panel-transformer"]');
    await page.waitForTimeout(250);

    const xfOcCore = parseMeasurement(await page.getByTestId('xf-pcore-w').innerText()).val;
    if (!(xfOcCore > 58 && xfOcCore < 66)) {
      throw new Error(`Expected BEEE-07 OC core loss ~62.2W, got ${xfOcCore}W`);
    }

    await page.getByTestId('xf-mode-SC').click();
    await page.waitForTimeout(200);
    const xfScCopper = parseMeasurement(await page.getByTestId('xf-pcu-w').innerText()).val;
    if (!(xfScCopper > 20)) {
      throw new Error(`Expected BEEE-07 SC copper loss > 20W, got ${xfScCopper}W`);
    }

    await page.getByTestId('xf-mode-LOAD').click();
    await page.waitForTimeout(250);
    const xfEffSummary = await page.getByTestId('xf-eff-pct').innerText();
    if (!xfEffSummary.includes('Direct') || !xfEffSummary.includes('OC+SC Pred')) {
      throw new Error(`Expected LOAD + OC+SC efficiency prediction summary, got "${xfEffSummary}"`);
    }
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v6_beee07_xfmr.png` });
    }

    // ── 11. BEEE-08 Explodable DC Machine Cut-Out + Open-Field Runaway ────
    await page.getByTestId('experiment-select').selectOption('BEEE-08');
    await page.getByTestId('tab-instruments').click();
    await page.waitForSelector('[data-testid="panel-dc-machine"]');
    await page.waitForTimeout(300);

    const dcmBaseRpm = parseMeasurement(await page.getByTestId('dcm-rpm').innerText()).val;
    await page.getByTestId('dcm-rf-slider').fill('180');
    await page.waitForTimeout(150);
    const dcmWeakRpm = parseMeasurement(await page.getByTestId('dcm-rpm').innerText()).val;
    if (!(dcmWeakRpm > dcmBaseRpm * 1.15)) {
      throw new Error(`Expected weakening field to increase RPM (${dcmBaseRpm} -> ${dcmWeakRpm})`);
    }

    // Trigger KNOWN-BAD-RED open-field fault -> runaway hazard banner + RPM > 3500!
    await page.getByTestId('dcm-field-open-btn').click();
    await page.waitForTimeout(200);
    await page.waitForSelector('[data-testid="dcm-runaway-warning"]');
    const dcmRunawayRpm = parseMeasurement(await page.getByTestId('dcm-rpm').innerText()).val;
    if (!(dcmRunawayRpm > 3500)) {
      throw new Error(`Expected open-field runaway > 3500 RPM, got ${dcmRunawayRpm}`);
    }
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v6_beee08_dcmotor.png` });
      await page.getByTestId('dcm-explode-btn').click();
      await page.waitForTimeout(650);
      await page.screenshot({ path: `${SHOT_DIR}/v6_beee08_dcmotor_exploded.png` });
      await page.getByTestId('dcm-explode-btn').click();
      await page.waitForTimeout(250);
    }

    // Restore field circuit & check weakened vs rated Generator terminal voltage
    await page.getByTestId('dcm-field-open-btn').click();
    await page.getByTestId('dcm-mode-gen').click();
    await page.waitForTimeout(150);
    const dcmGenWeakV = parseMeasurement(await page.getByTestId('dcm-emf-v').innerText()).val;
    await page.getByTestId('dcm-rf-slider').fill('0');
    await page.waitForTimeout(150);
    const dcmGenV = parseMeasurement(await page.getByTestId('dcm-emf-v').innerText()).val;
    if (!(dcmGenV > dcmGenWeakV && dcmGenV > 190)) {
      throw new Error(`Expected DC generator rated terminal > 190V & > weakened ${dcmGenWeakV}V, got ${dcmGenV}V`);
    }
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v6_beee08_dcgen.png` });
      await page.getByTestId('dcm-explode-btn').click();
      await page.waitForTimeout(650);
      await page.screenshot({ path: `${SHOT_DIR}/v6_beee08_dcgen_exploded.png` });
      await page.getByTestId('dcm-explode-btn').click();
    }

    // ── 12. BEEE-11* Analytical vs MNA Cross-Check Bench ──────────────────
    await page.getByTestId('experiment-select').selectOption('BEEE-11*');
    await page.getByTestId('tab-instruments').click();
    await page.waitForSelector('[data-testid="panel-crosscheck"]');
    await page.waitForTimeout(250);

    const ccStatus = await page.getByTestId('crosscheck-status').innerText();
    const ccDiff = Number((await page.getByTestId('crosscheck-va-diff').innerText()).trim());
    if (!ccStatus.includes('EXACT PARITY') || !(ccDiff < 1e-4)) {
      throw new Error(`Expected BEEE-11* EXACT PARITY < 1e-4, got ${ccStatus} (diff=${ccDiff})`);
    }
    // Pull RL and verify open-circuit bridge parity still holds!
    await page.getByTestId('toggle-load-btn').click();
    await page.waitForTimeout(150);
    const ccStatusPull = await page.getByTestId('crosscheck-status').innerText();
    if (!ccStatusPull.includes('EXACT PARITY')) {
      throw new Error(`Expected BEEE-11* EXACT PARITY even after pulling RL, got ${ccStatusPull}`);
    }
    await page.getByTestId('toggle-load-btn').click();
    await page.waitForTimeout(120);
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v6_beee11_crosscheck.png` });
    }

    // ── 13. AP-10 Newton's Rings & AP-01 Wedge Film (Eyepiece + Vernier) ──
    await page.getByTestId('experiment-select').selectOption('AP-10');
    await page.waitForSelector('[data-testid="panel-optics-microscope"]');
    await page.waitForSelector('[data-testid="eyepiece-svg"]');
    await page.waitForTimeout(250);

    // Ensure unused DC gear (PHY 8240D & ComponentFab) stay strictly hidden on optics benches
    if ((await page.locator('[data-testid="panel-psu"]').count()) !== 0) {
      throw new Error('DC Power Supply panel must stay hidden on AP-10 optics bench');
    }

    const toMsrVsr = (posMm) => {
      const steps = Math.round(posMm * 50);
      return { msr: String(Math.floor(steps / 50)), vsr: String(steps % 50) };
    };

    // KNOWN-BAD-RED: deliberately enter misread MSR/VSR at 18.46 mm -> must reject!
    await page.getByTestId('microscope-carriage-slider').fill('18.46');
    await page.getByTestId('vernier-msr-input').fill('10');
    await page.getByTestId('vernier-vsr-input').fill('5');
    await page.getByTestId('verify-vernier-btn').click();
    await page.waitForSelector('[data-testid="vernier-error"]');

    const logRingEdge = async (order, edge, posMm) => {
      await page.getByTestId('ring-order-select').selectOption(String(order));
      await page.getByTestId(`ring-edge-${edge}`).click();
      await page.getByTestId('microscope-carriage-slider').fill(posMm.toFixed(2));
      const { msr, vsr } = toMsrVsr(posMm);
      await page.getByTestId('vernier-msr-input').fill(msr);
      await page.getByTestId('vernier-vsr-input').fill(vsr);
      await page.getByTestId('verify-vernier-btn').click();
      await page.waitForSelector('[data-testid="vernier-ok"]');
    };

    // Air n=2 (20 +- 1.09 mm -> 0.02mm Vernier) & n=4 (20 +- 1.54 mm)
    await logRingEdge(2, 'left', 18.92);
    await logRingEdge(2, 'right', 21.08);
    await logRingEdge(4, 'left', 18.46);
    await logRingEdge(4, 'right', 21.54);
    const newtonAirText = await page.getByTestId('newton-summary').innerText();
    const rMatch = newtonAirText.match(/Regression R = ([\d.]+) mm/);
    const newtonRMm = rMatch ? Number(rMatch[1]) : 0;
    if (!(newtonRMm > 950 && newtonRMm < 1050)) {
      throw new Error(`Expected Newton air R regression ~1000mm, got "${newtonAirText}"`);
    }
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v7_ap10_newton.png` });
    }

    // Water medium liquid drop (mu=1.333) -> ring diameter shrinks by 1/sqrt(1.333) = 0.8661
    await page.getByTestId('medium-water').click();
    await logRingEdge(2, 'left', 19.06);
    await logRingEdge(2, 'right', 20.94);
    const shrinkText = await page.getByTestId('air-water-shrinkage-ratio').innerText();
    const shrinkMatch = shrinkText.match(/D_water \/ D_air = ([\d.]+)/);
    const shrinkRatio = shrinkMatch ? Number(shrinkMatch[1]) : 0;
    if (Math.abs(shrinkRatio - 1 / Math.sqrt(1.333)) > 0.025) {
      throw new Error(`Expected Water/Air shrinkage ~0.866, got "${shrinkText}"`);
    }

    // Verify AP-01 Wedge Film starts cleanly at 18.00mm, nudges +0.02mm, rejects duplicate unchanged logging, and resets cleanly
    await page.getByTestId('experiment-select').selectOption('AP-01');
    await page.waitForSelector('[data-testid="wedge-summary"]');
    if (SHOT_DIR) {
      await page.waitForTimeout(200);
      await page.screenshot({ path: `${SHOT_DIR}/v7_ap01_wedge.png` });
    }
    const initAp01Slider = await page.getByTestId('microscope-carriage-slider').inputValue();
    if (Math.abs(Number(initAp01Slider) - 18.0) > 0.01) {
      throw new Error(`Expected AP-01 initial carriageMm 18.00 mm inside slider range, got ${initAp01Slider}`);
    }
    await page.getByTestId('carriage-nudge-0.02').click();
    const nudgedAp01 = Number(await page.getByTestId('microscope-carriage-slider').inputValue());
    if (Math.abs(nudgedAp01 - 18.02) > 0.005) {
      throw new Error(`Expected AP-01 +0.02mm nudge to reach 18.02, got ${nudgedAp01}`);
    }
    // Log first wedge stop at 18.02 mm, then immediately click Verify again -> KNOWN-BAD-RED duplicate guard
    await page.getByTestId('vernier-msr-input').fill('18');
    await page.getByTestId('vernier-vsr-input').fill('1');
    await page.getByTestId('verify-vernier-btn').click();
    await page.waitForSelector('[data-testid="vernier-ok"]');
    await page.getByTestId('verify-vernier-btn').click();
    await page.waitForSelector('[data-testid="vernier-error"]');
    await page.getByTestId('reset-bench-btn').click();
    const afterResetWedge = await page.getByTestId('wedge-summary').innerText();
    if (!afterResetWedge.includes('Fringes Logged (air): 0')) {
      throw new Error(`Expected Reset to clear wedge stops, got "${afterResetWedge}"`);
    }

    // ── 14. AP-03 Laser Diffraction (Constant Angle + Screen Record) & AP-04 Optical Fibre Graph Paper ──
    await page.getByTestId('experiment-select').selectOption('AP-03');
    await page.waitForSelector('[data-testid="panel-optics-laser"]');
    // At 300 l/mm + 632.8nm + D=60cm, m=2 goes off screen without shrinking angle theta_2
    await page.getByTestId('grating-300').click();
    await page.getByTestId('laser-distance-slider').fill('60');
    const offTable = await page.getByTestId('diffraction-orders-table').innerText();
    if (!offTable.includes('Missed')) {
      throw new Error(`Expected 300 l/mm at D=60cm outer orders to miss screen rather than bend inward, got "${offTable}"`);
    }
    await page.getByTestId('laser-532').click();
    await page.getByTestId('grating-600').click();
    await page.getByTestId('laser-distance-slider').fill('40');
    await page.waitForTimeout(200);
    const diffText = await page.getByTestId('laser-recovered-lambda').innerText();
    if (!diffText.includes('532.0 nm')) {
      throw new Error(`Expected AP-03 recovered wavelength 532.0 nm, got "${diffText}"`);
    }
    await page.getByTestId('record-laser-btn').click();
    await page.getByTestId('tab-observations').click();
    await page.waitForSelector('[data-testid="diffraction-screen-record"]');
    if ((await page.locator('[data-testid="observation-plot"]').count()) !== 0) {
      throw new Error('AP-03 should show Printed Laser Screen Strip instead of an X-Y polyline graph');
    }
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v7_ap03_laser.png` });
    }
    await page.getByTestId('tab-instruments').click();

    await page.getByTestId('experiment-select').selectOption('AP-04');
    await page.waitForSelector('[data-testid="fibre-na-readout"]');
    const pmmaNaText = await page.getByTestId('fibre-na-readout').innerText();
    await page.getByTestId('record-fibre-btn').click();
    await page.getByTestId('fibre-silica').click();
    await page.getByTestId('record-fibre-btn').click();
    await page.waitForTimeout(150);
    const silicaNaText = await page.getByTestId('fibre-na-readout').innerText();
    if (!pmmaNaText.includes('0.467') || !silicaNaText.includes('0.215')) {
      throw new Error(`Expected PMMA ~0.467 & Silica ~0.216 NA, got "${pmmaNaText}" / "${silicaNaText}"`);
    }
    await page.getByTestId('tab-observations').click();
    await page.waitForSelector('[data-testid="fibre-graph-paper"]');
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v7_ap04_fibre.png` });
    }
    await page.getByTestId('tab-instruments').click();

    // ── 15. AP-09 Planck's Constant Measuring Instrument (LEAI-50 Controls) ──
    await page.getByTestId('experiment-select').selectOption('AP-09');
    await page.waitForSelector('[data-testid="panel-optics-planck"]');
    await page.waitForTimeout(200);

    // Check Current Multiplier overflow at 0.00V (470nm on x0.001 displays '1   (OVERFLOW)')
    await page.getByTestId('planck-mult-0.001').click();
    const ovfRead = await page.getByTestId('planck-7seg-readout').innerText();
    if (!ovfRead.includes('OVERFLOW')) {
      throw new Error(`Expected ×0.001 sensitivity overflow at 0.00V, got "${ovfRead}"`);
    }

    // Flipping Voltage Direction to (+) Forward must stay above zero and disable V_s capture (KNOWN-BAD-RED)
    await page.getByTestId('planck-polarity-btn').click();
    await page.getByTestId('planck-vstop-slider').fill('1.14');
    const fwdBadge = await page.getByTestId('planck-null-badge').innerText();
    const fwdDisabled = await page.getByTestId('planck-record-trial').isDisabled();
    if (!fwdBadge.includes('FORWARD') || !fwdDisabled) {
      throw new Error(`Expected Forward (+) polarity to block stopping capture, got "${fwdBadge}" disabled=${fwdDisabled}`);
    }
    await page.getByTestId('planck-polarity-btn').click();
    await page.getByTestId('planck-vstop-slider').fill('0');

    // Removing filter cap exposes broadband bulb; installing 850nm drops below threshold and disables capture
    await page.getByTestId('planck-filter-remove').click();
    const noCapBadge = await page.getByTestId('planck-null-badge').innerText();
    if (!noCapBadge.includes('NO FILTER CAP')) {
      throw new Error(`Expected open aperture NO FILTER CAP badge, got "${noCapBadge}"`);
    }
    await page.getByTestId('planck-filter-850').click();
    await page.waitForTimeout(120);
    const irBadge = await page.getByTestId('planck-null-badge').innerText();
    const irDisabled = await page.getByTestId('planck-record-trial').isDisabled();
    if (!irBadge.includes('BELOW THRESHOLD') || !irDisabled) {
      throw new Error(`Expected 850nm below threshold & disabled capture, got "${irBadge}" disabled=${irDisabled}`);
    }

    // Null 405nm (1.14V), 470nm (0.72V), 525nm (0.44V) on x0.001 multiplier, switch Display to VOLTAGE, & regress h
    for (const [nm, vs] of [
      [405, '1.14'],
      [470, '0.72'],
      [525, '0.44'],
    ]) {
      await page.getByTestId(`planck-filter-${nm}`).click();
      await page.getByTestId('planck-vstop-slider').fill(vs);
      await page.waitForTimeout(100);
      const badge = await page.getByTestId('planck-null-badge').innerText();
      if (!badge.includes('NULL POINT')) {
        throw new Error(`Expected NULL POINT at ${nm}nm V_stop=${vs}V, got "${badge}"`);
      }
      await page.getByTestId('planck-record-trial').click();
    }
    await page.getByTestId('planck-display-btn').click();
    const volt7Seg = await page.getByTestId('planck-7seg-readout').innerText();
    if (!volt7Seg.includes('-0.44 V')) {
      throw new Error(`Expected 7-segment VOLTAGE display to read -0.44 V, got "${volt7Seg}"`);
    }
    await page.getByTestId('planck-display-btn').click();
    const planckRegText = await page.getByTestId('planck-regression').innerText();
    const errMatch = planckRegText.match(/Error ([\d.]+)%/);
    const planckErr = errMatch ? Number(errMatch[1]) : 100;
    if (!(planckErr < 2.0)) {
      throw new Error(`Expected Planck regression error < 2%, got "${planckRegText}"`);
    }
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v7_ap09_planck.png` });
    }

    // ── 16. AP-02 Pt100 Oil Bath, Wheatstone Bridge & Lead-Resistance Fault ──
    await page.getByTestId('experiment-select').selectOption('AP-02');
    await page.waitForSelector('[data-testid="panel-sensor-pt100"]');
    await page.waitForTimeout(200);
    if ((await page.locator('[data-testid="panel-psu"]').count()) !== 0) {
      throw new Error('DC PSU panel must stay hidden on AP-02 sensor bench');
    }

    await page.getByTestId('pt100-temp-slider').fill('50');
    await page.getByTestId('pt100-record-trial').click();
    await page.getByTestId('pt100-temp-slider').fill('100');
    await page.getByTestId('pt100-auto-null-btn').click();
    await page.waitForTimeout(100);
    const ptRead = await page.getByTestId('pt100-r-readout').innerText();
    const ptNull = await page.getByTestId('pt100-bridge-badge').innerText();
    if (!ptRead.includes('138.50') && !ptRead.includes('138.51')) {
      throw new Error(`Expected AP-02 100C resistance ~138.506 ohm, got "${ptRead}"`);
    }
    if (!ptNull.includes('NULL BALANCED')) {
      throw new Error(`Expected Wheatstone null balance at 100C, got "${ptNull}"`);
    }
    await page.getByTestId('pt100-record-trial').click();
    const ptRegText = await page.getByTestId('pt100-regression').innerText();
    if (!ptRegText.includes('α = 0.0038') || !ptRegText.includes('R² = 1.000')) {
      throw new Error(`Expected Pt100 OLS alpha ~0.0038x, got "${ptRegText}"`);
    }

    // Trigger KNOWN-BAD-RED 2-wire uncompensated lead fault (+1.5 ohm) -> unbalanced + error temp > 103.5 C
    await page.getByTestId('pt100-wire-toggle').click();
    await page.waitForTimeout(100);
    const ptFaultBadge = await page.getByTestId('pt100-bridge-badge').innerText();
    const ptFaultT = parseMeasurement(await page.getByTestId('pt100-recovered-t').innerText()).val;
    if (ptFaultBadge.includes('NULL') || !(ptFaultT > 103.5)) {
      throw new Error(`Expected 2-wire lead fault to unbalance bridge & read >103.5C, got "${ptFaultBadge}", T=${ptFaultT}`);
    }
    await page.getByTestId('pt100-wire-toggle').click();
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v8_ap02_pt100.png` });
    }

    // ── 17. AP-05 Hall Effect Crystal Polarity & Magnetic Field Reversal ──
    await page.getByTestId('experiment-select').selectOption('AP-05');
    await page.waitForSelector('[data-testid="panel-sensor-hall"]');
    await page.waitForTimeout(200);

    const vhPosMatch = (await page.getByTestId('hall-vh-readout').innerText()).match(/([+-][\d.]+)\s*mV/);
    const vhPos = vhPosMatch ? Number(vhPosMatch[1]) : 0;
    await page.getByTestId('hall-polarity-btn').click();
    await page.waitForTimeout(100);
    const vhRevMatch = (await page.getByTestId('hall-vh-readout').innerText()).match(/([+-][\d.]+)\s*mV/);
    const vhRev = vhRevMatch ? Number(vhRevMatch[1]) : 0;
    if (!(vhPos > 5) || Math.abs(vhRev + vhPos) > 0.05) {
      throw new Error(`Expected Hall magnet polarity flip to negate V_H (${vhPos} -> ${vhRev} mV)`);
    }
    await page.getByTestId('hall-polarity-btn').click();
    await page.getByTestId('hall-sample-ge_n').click();
    await page.getByTestId('hall-icoil-slider').fill('2.0');
    await page.getByTestId('hall-record-trial').click();
    await page.getByTestId('hall-icoil-slider').fill('4.0');
    await page.getByTestId('hall-record-trial').click();
    const hallRegText = await page.getByTestId('hall-regression').innerText();
    if (!hallRegText.includes('(n-type)')) {
      throw new Error(`Expected Hall regression to infer n-type on Ge n-type sample, got "${hallRegText}"`);
    }
    // Switching to InAs wafer must isolate its own empty trial set rather than reusing Ge n-type trials
    await page.getByTestId('hall-sample-inas_n').click();
    await page.waitForTimeout(100);
    if ((await page.locator('[data-testid="hall-regression"]').count()) !== 0) {
      throw new Error('Hall regression must isolate per crystal sample and stay empty on newly selected InAs wafer');
    }
    await page.getByTestId('hall-sample-ge_n').click();
    await page.waitForTimeout(100);
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v8_ap05_hall.png` });
    }

    // ── 18. AP-06 Ultrasonic TOF Distance Meter & Specular Echo Loss ─────
    await page.getByTestId('experiment-select').selectOption('AP-06');
    await page.waitForSelector('[data-testid="panel-sensor-ultrasonic"]');
    await page.waitForTimeout(200);

    await page.getByTestId('ultra-record-trial').click();
    // Clicking capture twice at the same distance must deduplicate instead of producing c=0.00 m/s
    await page.getByTestId('ultra-record-trial').click();
    if ((await page.locator('[data-testid="ultra-regression"]').count()) !== 0) {
      throw new Error('Ultrasonic regression must deduplicate identical distance captures');
    }
    await page.getByTestId('ultra-dist-slider').fill('90');
    await page.waitForTimeout(120);
    await page.getByTestId('ultra-record-trial').click();
    const ultraRegText = await page.getByTestId('ultra-regression').innerText();
    const cMatch = ultraRegText.match(/c = ([\d.]+) m\/s/);
    const recoveredC = cMatch ? Number(cMatch[1]) : 0;
    if (!(recoveredC > 342 && recoveredC < 345)) {
      throw new Error(`Expected Ultrasonic OLS c ~343.2 m/s, got "${ultraRegText}"`);
    }
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v8_ap06_ultrasonic.png` });
    }
    // KNOWN-BAD-RED: tilt reflector plate 40 deg -> lose specular echo & disable trial capture
    await page.getByTestId('ultra-angle-slider').fill('40');
    await page.waitForTimeout(100);
    const echoLostBadge = await page.getByTestId('ultra-echo-badge').innerText();
    const echoBtnDisabled = await page.getByTestId('ultra-record-trial').isDisabled();
    if (!echoLostBadge.includes('LOST') || !echoBtnDisabled) {
      throw new Error(`Expected 40 deg tilt to lose echo & disable capture, got "${echoLostBadge}" disabled=${echoBtnDisabled}`);
    }

    // ── 19. AP-08 SEM Defocus, Astigmatism & SE/BSE Detector Contrast ─────
    await page.getByTestId('experiment-select').selectOption('AP-08');
    await page.waitForSelector('[data-testid="panel-electron-scope"]');
    await page.waitForTimeout(200);
    if ((await page.locator('[data-testid="panel-psu"]').count()) !== 0) {
      throw new Error('DC PSU panel must stay hidden on AP-08 SEM bench');
    }

    const semBlurBadge = await page.getByTestId('em-focus-badge').innerText();
    if (!semBlurBadge.includes('DEFOCUS')) {
      throw new Error(`Expected initial AP-08 SEM state defocused at 36%, got "${semBlurBadge}"`);
    }
    await page.getByTestId('em-focus-slider').fill('50');
    await page.getByTestId('em-stigx-slider').fill('4');
    await page.getByTestId('em-stigy-slider').fill('-3');
    await page.getByTestId('sem-det-BSE').click();
    await page.waitForTimeout(150);
    const semSharpBadge = await page.getByTestId('em-focus-badge').innerText();
    if (!semSharpBadge.includes('SHARP FOCUS')) {
      throw new Error(`Expected AP-08 sharp focus at 50% + stigmator (4,-3), got "${semSharpBadge}"`);
    }
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v9_ap08_sem.png` });
    }
    // KNOWN-BAD-RED: shifting WD to 22mm without re-focusing breaks crisp crossover!
    await page.getByTestId('sem-wd-slider').fill('22');
    await page.waitForTimeout(100);
    const semWdShiftBadge = await page.getByTestId('em-focus-badge').innerText();
    if (!semWdShiftBadge.includes('DEFOCUS')) {
      throw new Error(`Expected WD change to 22mm to require re-focusing, got "${semWdShiftBadge}"`);
    }

    // ── 20. AP-11 TEM Bright-Field vs SAED Diffraction Rings ───────────────
    await page.getByTestId('experiment-select').selectOption('AP-11');
    await page.waitForSelector('[data-testid="tem-mode-SAED"]');
    await page.waitForTimeout(150);
    // Ensure TEM Bright-Field renders visible nanoparticles even at default 50kX magnification!
    const bfGrainCount = await page.locator('[data-testid="em-viewport-svg"] g circle').count();
    if (bfGrainCount < 6) {
      throw new Error(`Expected AP-11 TEM Bright-Field at 50kX to render >= 6 nanoparticles, got ${bfGrainCount}`);
    }
    await page.getByTestId('tem-mode-SAED').click();
    await page.waitForSelector('[data-testid="saed-rings-table"]');
    await page.waitForTimeout(150);

    const tem600Tel = await page.getByTestId('em-telemetry').innerText();
    const r1Match600 = tem600Tel.match(/R₁₁₁ = ([\d.]+) mm/);
    const r111_600 = r1Match600 ? Number(r1Match600[1]) : 0;
    const svgRing600R = Number(await page.getByTestId('saed-ring-(111)').getAttribute('r'));
    if (!(r111_600 > 6.2 && r111_600 < 6.6)) {
      throw new Error(`Expected AP-11 200kV L=600mm Au (111) ring ~6.39mm, got "${tem600Tel}"`);
    }
    await page.getByTestId('tem-cam-slider').fill('1200');
    await page.waitForTimeout(120);
    const tem1200Tel = await page.getByTestId('em-telemetry').innerText();
    const r1Match1200 = tem1200Tel.match(/R₁₁₁ = ([\d.]+) mm/);
    const r111_1200 = r1Match1200 ? Number(r1Match1200[1]) : 0;
    const svgRing1200R = Number(await page.getByTestId('saed-ring-(111)').getAttribute('r'));
    if (Math.abs(r111_1200 - r111_600 * 2) > 0.1 || Math.abs(svgRing1200R - svgRing600R * 2) > 0.5) {
      throw new Error(`Expected doubling L=1200mm to double both telemetry (${r111_600} -> ${r111_1200}) & rendered SVG ring (${svgRing600R} -> ${svgRing1200R})`);
    }
    await page.getByTestId('em-kv-slider').fill('80');
    await page.waitForTimeout(150);
    const tem80Tel = await page.getByTestId('em-telemetry').innerText();
    const r1Match80 = tem80Tel.match(/R₁₁₁ = ([\d.]+) mm/);
    const r111_80 = r1Match80 ? Number(r1Match80[1]) : 0;
    if (!(r111_80 > r111_1200 * 1.5)) {
      throw new Error(`Expected lowering HV 200->80 kV to expand SAED rings cleanly (${r111_1200} -> ${r111_80})`);
    }
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v9_ap11_tem_saed.png` });
    }

    // ── 21. AMRD-01..09 Mechanics Statics, Beams, Friction & Restitution ──
    await page.getByTestId('experiment-select').selectOption('AMRD-01');
    await page.waitForSelector('[data-testid="mech-force-panel"]');
    await page.waitForTimeout(150);
    if ((await page.locator('[data-testid="panel-psu"]').count()) !== 0) {
      throw new Error('DC PSU panel must stay hidden on AMRD mechanics benches');
    }
    const a01Init = await page.getByTestId('mech-force-status').innerText();
    if (!a01Init.includes('EQUILIBRIUM')) {
      throw new Error(`Expected AMRD-01 initial equilibrium, got "${a01Init}"`);
    }
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v10_amrd01_force_table.png` });
    }
    await page.getByTestId('mech-force-mag-0').fill('16');
    const a01Unbal = await page.getByTestId('mech-force-status').innerText();
    if (a01Unbal.includes('EQUILIBRIUM')) {
      throw new Error(`Expected AMRD-01 force change to break equilibrium, got "${a01Unbal}"`);
    }

    // AMRD-02 Polygon Force Board
    await page.getByTestId('experiment-select').selectOption('AMRD-02');
    await page.waitForSelector('[data-testid="mech-force-panel"]');
    await page.waitForTimeout(120);
    const a02Init = await page.getByTestId('mech-force-status').innerText();
    if (!a02Init.includes('EQUILIBRIUM')) {
      throw new Error(`Expected AMRD-02 closed pentagon initially, got "${a02Init}"`);
    }
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v10_amrd02_polygon.png` });
    }
    await page.getByTestId('mech-force-mag-4').fill('10');
    const a02Open = await page.getByTestId('mech-force-status').innerText();
    if (a02Open.includes('EQUILIBRIUM')) {
      throw new Error(`Expected AMRD-02 gap to open when F5 changes, got "${a02Open}"`);
    }

    // AMRD-03 Non-Concurrent Moment Bar
    await page.getByTestId('experiment-select').selectOption('AMRD-03');
    await page.waitForSelector('[data-testid="mech-force-panel"]');
    await page.waitForTimeout(120);
    const a03Init = await page.getByTestId('mech-force-status').innerText();
    if (!a03Init.includes('EQUILIBRIUM')) {
      throw new Error(`Expected AMRD-03 rigid bar equilibrium initially, got "${a03Init}"`);
    }
    await page.getByTestId('mech-force-x-2').fill('0.1');
    const a03Unbal = await page.getByTestId('mech-force-status').innerText();
    if (a03Unbal.includes('EQUILIBRIUM')) {
      throw new Error(`Expected shifting W1 lever arm to break moment equilibrium, got "${a03Unbal}"`);
    }

    // AMRD-04 Lami's Theorem + KNOWN-BAD-RED half-plane check
    await page.getByTestId('experiment-select').selectOption('AMRD-04');
    await page.waitForSelector('[data-testid="mech-lami-ratios"]');
    await page.waitForTimeout(120);
    const lamiOk = await page.getByTestId('mech-force-status').innerText();
    if (!lamiOk.includes('LAMI BALANCED')) {
      throw new Error(`Expected AMRD-04 LAMI BALANCED initially, got "${lamiOk}"`);
    }
    await page.getByTestId('mech-force-ang-2').fill('120');
    const lamiHalfPlane = await page.getByTestId('mech-force-status').innerText();
    if (!lamiHalfPlane.includes('HALF-PLANE')) {
      throw new Error(`Expected AMRD-04 half-plane angles (0,90,120) to trigger HALF-PLANE guard, got "${lamiHalfPlane}"`);
    }

    // AMRD-05 Bell Crank Lever
    await page.getByTestId('experiment-select').selectOption('AMRD-05');
    await page.waitForSelector('[data-testid="mech-bell-panel"]');
    await page.waitForTimeout(150);
    const bellInit = await page.getByTestId('mech-bell-status').innerText();
    if (!bellInit.includes('LEVEL')) {
      throw new Error(`Expected AMRD-05 LEVEL initially, got "${bellInit}"`);
    }
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v10_amrd05_bell_crank.png` });
    }
    await page.getByTestId('mech-bell-tension-slider').fill('12');
    const bellTilt = await page.getByTestId('mech-bell-status').innerText();
    if (!bellTilt.includes('TILT -')) {
      throw new Error(`Expected reduced spring tension to cause downward negative TILT, got "${bellTilt}"`);
    }

    // AMRD-06 Jib Crane + KNOWN-BAD-RED triangle check
    await page.getByTestId('experiment-select').selectOption('AMRD-06');
    await page.waitForSelector('[data-testid="mech-jib-panel"]');
    await page.waitForTimeout(150);
    const jibOk = await page.getByTestId('mech-jib-status').innerText();
    if (!jibOk.includes('C=60.0N') || !jibOk.includes('T=48.0N')) {
      throw new Error(`Expected AMRD-06 C=60.0N T=48.0N at W=40N H=1 L=1.5 Tie=1.2, got "${jibOk}"`);
    }
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v10_amrd06_jib_crane.png` });
    }
    await page.getByTestId('mech-jib-tie-slider').fill('2.6');
    const jibInvalid = await page.getByTestId('mech-jib-status').innerText();
    const jibDisabled = await page.getByTestId('mech-capture-btn').isDisabled();
    if (!jibInvalid.includes('INVALID TRIANGLE') || !jibDisabled) {
      throw new Error(`Expected tie=2.6m (exceeds H+L_jib=2.5m) to trigger INVALID TRIANGLE, got "${jibInvalid}" disabled=${jibDisabled}`);
    }

    // AMRD-07 100cm Parallel Force Beam + UDL + Cantilever
    await page.getByTestId('experiment-select').selectOption('AMRD-07');
    await page.waitForSelector('[data-testid="mech-beam-panel"]');
    await page.waitForTimeout(150);
    const beamInit = await page.getByTestId('mech-beam-readout').innerText();
    if (!beamInit.includes('R_A=4.6 N') || !beamInit.includes('R_B=5.4 N')) {
      throw new Error(`Expected AMRD-07 initial reactions R_A=4.6 R_B=5.4, got "${beamInit}"`);
    }
    await page.getByTestId('mech-beam-udl-toggle').click();
    await page.waitForTimeout(120);
    const beamUdl = await page.getByTestId('mech-beam-readout').innerText();
    if (!beamUdl.includes('R_A=8.6 N')) {
      throw new Error(`Expected UDL (10 N/m * 0.8m = +8.0N total => +4.0 each) to bump R_A=8.6, got "${beamUdl}"`);
    }
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v10_amrd07_beam.png` });
    }
    await page.getByTestId('mech-beam-cantilever').click();
    const beamCant = await page.getByTestId('mech-beam-readout').innerText();
    if (!beamCant.includes('Wall: R_y=18.0 N')) {
      throw new Error(`Expected Cantilever Wall R_y=18.0 N, got "${beamCant}"`);
    }

    // AMRD-08 Friction Plane
    await page.getByTestId('experiment-select').selectOption('AMRD-08');
    await page.waitForSelector('[data-testid="mech-friction-panel"]');
    await page.waitForTimeout(150);
    const frStatic = await page.getByTestId('mech-friction-state').innerText();
    if (!frStatic.includes('STATIC')) {
      throw new Error(`Expected AMRD-08 static hold at 20 deg steel/wood, got "${frStatic}"`);
    }
    await page.getByTestId('mech-fric-angle-slider').fill('28');
    await page.waitForTimeout(150);
    const frSlipDown = await page.getByTestId('mech-friction-state').innerText();
    if (!frSlipDown.includes('SLIPPING_DOWN')) {
      throw new Error(`Expected slip down past 24.2 deg angle of repose, got "${frSlipDown}"`);
    }
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v10_amrd08_friction.png` });
    }
    await page.getByTestId('mech-fric-surface-glass_glass').click();
    const frGlassHold = await page.getByTestId('mech-friction-state').innerText();
    if (!frGlassHold.includes('STATIC')) {
      throw new Error(`Expected glass_glass (mu_s=0.90 => repose 42 deg) to hold STATIC at 28 deg, got "${frGlassHold}"`);
    }

    // AMRD-09 Coefficient of Restitution Drop & 1D Collision
    await page.getByTestId('experiment-select').selectOption('AMRD-09');
    await page.waitForSelector('[data-testid="mech-restitution-panel"]');
    await page.waitForTimeout(150);
    const restSteel = await page.getByTestId('mech-rest-readout').innerText();
    if (!restSteel.includes('= 0.88')) {
      throw new Error(`Expected AMRD-09 steel_steel e=0.88, got "${restSteel}"`);
    }
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v10_amrd09_restitution.png` });
    }
    await page.getByTestId('mech-rest-mat-putty').click();
    const restPutty = await page.getByTestId('mech-rest-readout').innerText();
    if (!restPutty.includes('= 0.08')) {
      throw new Error(`Expected putty material e=0.08, got "${restPutty}"`);
    }
    await page.getByTestId('mech-rest-mode-collision').click();
    const restCol = await page.getByTestId('mech-rest-readout').innerText();
    if (!restCol.includes('v₁=1.42 m/s') || !restCol.includes('v₂=1.62 m/s') || !restCol.includes('ΔK=1.86 J')) {
      throw new Error(`Expected 1D collision velocities v1=1.42 v2=1.62 dK=1.86, got "${restCol}"`);
    }
    await page.getByTestId('mech-capture-btn').click();
    await page.getByTestId('tab-observations').click();
    await page.waitForSelector('[data-testid="observation-table"]');
    const amrdObsText = await page.getByTestId('observation-table').innerText();
    if (!amrdObsText.includes('1.62 m/s') || !amrdObsText.includes('v1=1.42 e=0.08')) {
      throw new Error(`Expected captured AMRD-09 trial row in observation table, got "${amrdObsText}"`);
    }

    // ── 22. AMRD-10..12 D-H Robot Arm & Code-Driven Vector / Beam Sandboxes ──
    await page.getByTestId('experiment-select').selectOption('AMRD-10');
    await page.getByTestId('tab-instruments').click();
    await page.waitForSelector('[data-testid="panel-mech-robot"]');
    await page.waitForTimeout(150);

    await page.getByTestId('robot-preset-scara_rrpr').click();
    await page.waitForTimeout(120);
    const scaraFk1 = await page.getByTestId('robot-fk-readout').innerText();
    await page.getByTestId('dh-theta-0').fill('45');
    await page.waitForTimeout(120);
    const scaraFk2 = await page.getByTestId('robot-fk-readout').innerText();
    if (scaraFk1 === scaraFk2) {
      throw new Error(`Expected SCARA D-H theta_1 edit to move EE pose (${scaraFk1})`);
    }

    // KNOWN-BAD-RED: Out-of-reach IK target triggers workspace boundary warning & preserves prior FK pose
    await page.getByTestId('robot-preset-puma_6r').click();
    await page.waitForTimeout(120);
    const pumaFkBeforeBad = await page.getByTestId('robot-fk-readout').innerText();
    await page.getByTestId('robot-ik-x').fill('2.5');
    await page.getByTestId('robot-ik-solve-btn').click();
    await page.waitForSelector('[data-testid="robot-ik-status"]');
    const ikWarn = await page.getByTestId('robot-ik-status').innerText();
    const pumaFkAfterBad = await page.getByTestId('robot-fk-readout').innerText();
    if (!ikWarn.includes('WORKSPACE WARNING') || pumaFkAfterBad !== pumaFkBeforeBad) {
      throw new Error(`Expected out-of-reach PUMA IK warning without corrupting FK (${pumaFkBeforeBad} -> ${pumaFkAfterBad}), got "${ikWarn}"`);
    }

    // Reachable 6-DOF IK solve -> verifies FK readout matches target [0.350, 0.250, 0.350] + screenshot
    await page.getByTestId('robot-ik-x').fill('0.35');
    await page.getByTestId('robot-ik-y').fill('0.25');
    await page.getByTestId('robot-ik-z').fill('0.35');
    await page.getByTestId('robot-ik-solve-btn').click();
    await page.waitForTimeout(150);
    const ikOk = await page.getByTestId('robot-ik-status').innerText();
    const pumaFkReached = await page.getByTestId('robot-fk-readout').innerText();
    if (!ikOk.includes('REACHABLE') || !pumaFkReached.includes('EE = [0.350, 0.250, 0.350] m')) {
      throw new Error(`Expected PUMA IK to converge & display [0.350, 0.250, 0.350], got "${ikOk}" / "${pumaFkReached}"`);
    }
    await page.getByTestId('robot-animate-btn').click();
    await page.waitForTimeout(350);
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v11_amrd10_robot_puma.png` });
    }

    // AMRD-11 Coplanar Vector Programming Sandbox (+ sin/cos swap, radian angle, & div-by-zero KNOWN-BAD-RED)
    await page.getByTestId('experiment-select').selectOption('AMRD-11');
    await page.waitForSelector('[data-testid="panel-mech-code-vector"]');
    await page.waitForTimeout(150);
    const vecMatch1 = await page.getByTestId('code-vec-status').innerText();
    if (!vecMatch1.includes('PARITY VERIFIED')) {
      throw new Error(`Expected AMRD-11 initial C/Math parity, got "${vecMatch1}"`);
    }
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v11_amrd11_code_vector.png` });
    }
    await page.getByTestId('code-vec-bug-preset').click();
    const vecBug = await page.getByTestId('code-vec-status').innerText();
    if (!vecBug.includes('ALGORITHM BUG')) {
      throw new Error(`Expected Deg-Bug preset to trigger ALGORITHM BUG mismatch, got "${vecBug}"`);
    }
    await page.getByTestId('code-vec-valid-preset').click();
    const vecRecovered = await page.getByTestId('code-vec-status').innerText();
    if (!vecRecovered.includes('PARITY VERIFIED')) {
      throw new Error(`Expected Valid preset to restore PARITY VERIFIED, got "${vecRecovered}"`);
    }
    await page.getByTestId('code-vec-angle-input').fill('atan2(sumFy, sumFx)');
    const vecAngleBug = await page.getByTestId('code-vec-status').innerText();
    if (!vecAngleBug.includes('ALGORITHM BUG')) {
      throw new Error(`Expected radian angleExpr without deg() to fail parity, got "${vecAngleBug}"`);
    }

    // AMRD-12 Beam Support Reactions Programming Sandbox (+ div-by-zero & capture trial)
    await page.getByTestId('experiment-select').selectOption('AMRD-12');
    await page.waitForSelector('[data-testid="panel-mech-code-beam"]');
    await page.waitForTimeout(150);
    const beamMatch1 = await page.getByTestId('code-beam-status').innerText();
    if (!beamMatch1.includes('PARITY VERIFIED')) {
      throw new Error(`Expected AMRD-12 initial moment formula parity, got "${beamMatch1}"`);
    }
    await page.getByTestId('code-beam-x1-slider').fill('3.5');
    const beamMoved = await page.getByTestId('code-beam-status').innerText();
    if (!beamMoved.includes('PARITY VERIFIED') || beamMoved === beamMatch1) {
      throw new Error(`Expected AMRD-12 slider change to update PARITY VERIFIED dynamically, got "${beamMoved}"`);
    }
    await page.getByTestId('mech-capture-btn').click();
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v11_amrd12_code_beam.png` });
    }
    await page.getByTestId('code-beam-bug-preset').click();
    const beamBug = await page.getByTestId('code-beam-status').innerText();
    if (!beamBug.includes('FORMULA BUG')) {
      throw new Error(`Expected Moment-Bug preset to trigger FORMULA BUG mismatch, got "${beamBug}"`);
    }
    await page.getByTestId('code-beam-rb-input').fill('w1 / 0');
    const beamDivZero = await page.getByTestId('code-beam-status').innerText();
    if (!beamDivZero.includes('EVAL ERROR')) {
      throw new Error(`Expected div-by-zero expression to trigger EVAL ERROR, got "${beamDivZero}"`);
    }

    // ── 23. Community Schema Import (KNOWN-BAD-RED + MNA Solve), CSV Export & Presenter Mode ──
    await page.getByTestId('import-experiment-btn').click();
    await page.waitForSelector('[data-testid="import-json-modal"]');

    // KNOWN-BAD-RED: invalid terminal coordinate + negative resistor + missing fields
    await page.getByTestId('import-json-textarea').fill(
      JSON.stringify({
        schemaVersion: '1.0',
        id: 'BAD-CUSTOM',
        shortCode: 'BAD',
        title: 'Invalid Community Fixture',
        subject: 'BEEE',
        benchType: 'breadboard',
        formulaNote: 'V = IR',
        components: [{ id: 'R1', kind: 'resistor', pins: ['Z99', 'B10'], resistanceOhms: -50 }],
        plotSpec: { title: 'Test', xLabel: 'X', yLabel: 'Y', xKey: 'psuCh1V', yKey: 'dmmValue' },
      }),
    );
    await page.getByTestId('import-json-submit').click();
    const importErrText = await page.getByTestId('import-json-error').innerText();
    if (!importErrText.includes('Z99') || !importErrText.includes('resistanceOhms')) {
      throw new Error(`Expected community validator to reject Z99 & negative resistance, got "${importErrText}"`);
    }

    // PASS: Valid 10V Loaded Voltage Divider (1k + 1k || 2.2k -> Req = 687.5 => V_out = 4.074V)
    const validCustomJson = JSON.stringify({
      schemaVersion: '1.0',
      id: 'COMM-E2E-VDIV',
      shortCode: 'CUSTOM-01',
      title: 'Community 10V Voltage Divider',
      subject: 'BEEE',
      benchType: 'breadboard',
      defaultCamera: 'breadboard',
      videoUrl: 'https://www.youtube.com/',
      formulaNote: 'V_out = V_in * (R2 || RL) / (R1 + (R2 || RL))',
      initialCh1V: 10,
      initialCh1PowerOn: true,
      initialCh2V: 0,
      ch2PowerOn: false,
      initialDmmMode: 'DC_VOLTS',
      components: [
        { id: 'R1', kind: 'resistor', pins: ['TOP+:10', 'B10'], resistanceOhms: 1000 },
        { id: 'R2', kind: 'resistor', pins: ['D10', 'BOT-:10'], resistanceOhms: 1000 },
        { id: 'RL', kind: 'resistor', pins: ['E10', 'BOT-:12'], resistanceOhms: 2200 },
      ],
      assistedWires: [
        { id: 'w-c1', from: 'PHY8240D:CH1+', to: 'TOP+:5', color: '#ef4444' },
        { id: 'w-c2', from: 'PHY8240D:CH1-', to: 'BOT-:5', color: '#1e293b' },
        { id: 'w-c3', from: 'A10', to: 'DMM:VOmA', color: '#f59e0b' },
        { id: 'w-c4', from: 'BOT-:10', to: 'DMM:COM', color: '#1e293b' },
      ],
      variableLoadId: 'RL',
      schematicHints: [{ id: 'R1', x: 180, y: 120, orientation: 'H' }],
      plotSpec: {
        title: 'Divider Characteristic',
        xLabel: 'Supply (V)',
        yLabel: 'V_out (V)',
        xKey: 'psuCh1V',
        yKey: 'dmmValue',
      },
      guidedSteps: [],
    });
    await page.getByTestId('import-json-textarea').fill(validCustomJson);
    await page.getByTestId('import-json-submit').click();
    await page.waitForSelector('[data-testid="import-json-modal"]', { state: 'detached' });

    const activeOpt = await page.getByTestId('experiment-select').inputValue();
    if (activeOpt !== 'COMM-E2E-VDIV') {
      throw new Error(`Expected imported COMM-E2E-VDIV to become active, got "${activeOpt}"`);
    }
    const customVout = parseMeasurement(await page.getByTestId('readout-dmm').innerText());
    if (customVout.unit !== 'V' || Math.abs(customVout.val - 4.07) > 0.08) {
      throw new Error(`Expected imported divider MNA solve ~4.07 V, got ${JSON.stringify(customVout)}`);
    }

    await page.getByTestId('record-reading-btn').click();
    await page.getByTestId('tab-observations').click();
    await page.waitForSelector('[data-testid="export-csv-btn"]');

    const [csvDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('export-csv-btn').click(),
    ]);
    const csvStream = await csvDownload.createReadStream();
    const csvChunks = [];
    for await (const chunk of csvStream) csvChunks.push(chunk);
    const csvContent = Buffer.concat(csvChunks).toString('utf8');
    if (!csvContent.includes('COMM-E2E-VDIV') || !csvContent.includes('4.074')) {
      throw new Error(`Downloaded CSV missing expected COMM-E2E-VDIV observation data:\n${csvContent}`);
    }

    const printSheetText = await page.locator('[data-testid="print-sheet"]').textContent();
    if (!printSheetText?.includes('Community 10V Voltage Divider') || !printSheetText?.includes('4.074')) {
      throw new Error('Printable observation sheet missing active community experiment data');
    }

    await page.getByTestId('presenter-mode-btn').click();
    const shellClass = await page.getByTestId('workbench-shell').getAttribute('class');
    if (!shellClass?.includes('presenter-mode')) {
      throw new Error(`Expected presenter-mode class on workbench shell, got "${shellClass}"`);
    }
    await page.waitForTimeout(180);
    if (SHOT_DIR) {
      await page.screenshot({ path: `${SHOT_DIR}/v12_presenter_mode.png` });
    }
    await page.getByTestId('presenter-mode-btn').click();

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
          beee05: { offResMa: rlcOffRes.val, resMa: rlcResMa.val, phaseDeg: rlcPhaseDeg, badge: rlcBadge },
          beee06: { starV, starI, starIn0, faultIr, faultIn, deltaV, deltaI },
          beee07: { ocCoreW: xfOcCore, scCopperW: xfScCopper, effSummary: xfEffSummary },
          beee08: { baseRpm: dcmBaseRpm, weakRpm: dcmWeakRpm, runawayRpm: dcmRunawayRpm, genV: dcmGenV },
          beee09RegV: b09Reg.val,
          beee10: { vcqDcV: b10DcQ.val, gainLinear, linearBadge: badgeLinear, clipBadge: badgeClip },
          beee11: { status: ccStatus, vaDiff: ccDiff },
          ap10: { newtonRMm, shrinkRatio, vernierMisreadRejected: true },
          ap03_04: { diffText, silicaNaText },
          ap09: { planckErr },
          ap02_pt100: { ptNull, ptFaultT },
          ap05_hall: { vhPos, vhRev, hallRegText },
          ap06_ultrasonic: { recoveredC, echoLostBadge },
          ap08_sem: { semSharpBadge, semWdShiftBadge },
          ap11_tem: { r111_600, r111_1200, r111_80 },
          amrd01_09: {
            a01Unbal,
            a02Open,
            a03Unbal,
            lamiHalfPlane,
            bellTilt,
            jibOk,
            beamUdl,
            frSlipDown,
            restSteel,
          },
          amrd10_12: { ikWarn, ikOk, vecMatch1, vecBug, beamMoved, beamBug },
          communitySchemaAndExport: { customVout: customVout.val, csvVerified: true, presenterVerified: true },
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
