import * as THREE from 'three';
import type { BenchType } from '@techne/benches';
import type { DmmMode, DmmReading, SupplyState, TerminalRef, TransientSolution } from '@techne/engine';
import type { DmmConfig, FgenConfig, PsuConfig } from '../data/experiments.js';
import type { ChassisObstacle, WireTerminalPose } from './wireRouter.js';

export type InstrumentControlAction =
  | { kind: 'psu-power'; ch: 'ch1' | 'ch2' | 'all' }
  | { kind: 'psu-display'; ch: 'ch1' | 'ch2' }
  | { kind: 'psu-ref'; ch: 'ch1' | 'ch2' }
  | { kind: 'psu-fuse'; ch: 'ch1' | 'ch2' }
  | { kind: 'psu-knob'; ch: 'ch1' | 'ch2'; param: 'coarseV' | 'fineV' | 'currentLimitA' }
  | { kind: 'dmm-dial' }
  | { kind: 'dmm-backlight' }
  | { kind: 'terminal'; terminal: TerminalRef };

const DMM_MODE_ORDER: DmmMode[] = [
  'OFF',
  'AC_VOLTS',
  'DC_UA',
  'DC_MA',
  'DC_10A',
  'DIODE',
  'OHMS',
  'DC_VOLTS',
];

/** Exact clockwise angle (degrees from 12 o'clock OFF) matching the MECO DMM 603+ faceplate ring. */
export const DMM_DIAL_DEG: Record<DmmMode, number> = {
  OFF: 0,
  AC_VOLTS: 42,
  DC_UA: 64,
  DC_MA: 104,
  DC_10A: 124,
  DIODE: 202,
  OHMS: 244,
  DC_VOLTS: 314,
};

const knobAngle = (val: number, min: number, max: number) => {
  const norm = Math.max(0, Math.min(1, (val - min) / (max - min)));
  return -((-135 + norm * 270) * Math.PI) / 180;
};

/** Draws crisp vector 7-segment digits onto a canvas (matching LED/LCD bezel segments). */
function drawSevenSegString(
  ctx: CanvasRenderingContext2D,
  str: string,
  rightX: number,
  topY: number,
  digitW: number,
  digitH: number,
  gap: number,
  onColor: string,
  offColor: string,
  glowColor?: string,
) {
  // Segments: a(top), b(tr), c(br), d(bot), e(bl), f(tl), g(mid)
  const SEG_MAP: Record<string, number[]> = {
    '0': [1, 1, 1, 1, 1, 1, 0],
    '1': [0, 1, 1, 0, 0, 0, 0],
    '2': [1, 1, 0, 1, 1, 0, 1],
    '3': [1, 1, 1, 1, 0, 0, 1],
    '4': [0, 1, 1, 0, 0, 1, 1],
    '5': [1, 0, 1, 1, 0, 1, 1],
    '6': [1, 0, 1, 1, 1, 1, 1],
    '7': [1, 1, 1, 0, 0, 0, 0],
    '8': [1, 1, 1, 1, 1, 1, 1],
    '9': [1, 1, 1, 1, 0, 1, 1],
    '-': [0, 0, 0, 0, 0, 0, 1],
    O: [1, 1, 1, 1, 1, 1, 0],
    L: [0, 0, 0, 1, 1, 1, 0],
    F: [1, 0, 0, 0, 1, 1, 1],
    U: [0, 1, 1, 1, 1, 1, 0],
    S: [1, 0, 1, 1, 0, 1, 1],
    E: [1, 0, 0, 1, 1, 1, 1],
    ' ': [0, 0, 0, 0, 0, 0, 0],
  };

  // Tokenize characters attaching '.' to preceding character
  const tokens: Array<{ ch: string; dot: boolean }> = [];
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === '.' && tokens.length > 0) {
      tokens[tokens.length - 1].dot = true;
    } else if (ch !== '.') {
      tokens.push({ ch: ch.toUpperCase(), dot: false });
    }
  }

  const t = Math.max(3, digitW * 0.17);
  const drawSeg = (x: number, y: number, idx: number, lit: boolean) => {
    const w = digitW;
    const h = digitH;
    const half = h * 0.5;
    ctx.fillStyle = lit ? onColor : offColor;
    ctx.shadowColor = lit && glowColor ? glowColor : 'transparent';
    ctx.shadowBlur = lit && glowColor ? 10 : 0;

    ctx.beginPath();
    if (idx === 0) {
      // Top horizontal
      ctx.moveTo(x + t * 0.6, y);
      ctx.lineTo(x + w - t * 0.6, y);
      ctx.lineTo(x + w - t * 1.1, y + t);
      ctx.lineTo(x + t * 1.1, y + t);
    } else if (idx === 6) {
      // Middle horizontal
      ctx.moveTo(x + t * 0.7, y + half);
      ctx.lineTo(x + t * 1.2, y + half - t * 0.52);
      ctx.lineTo(x + w - t * 1.2, y + half - t * 0.52);
      ctx.lineTo(x + w - t * 0.7, y + half);
      ctx.lineTo(x + w - t * 1.2, y + half + t * 0.52);
      ctx.lineTo(x + t * 1.2, y + half + t * 0.52);
    } else if (idx === 3) {
      // Bottom horizontal
      ctx.moveTo(x + t * 0.6, y + h);
      ctx.lineTo(x + t * 1.1, y + h - t);
      ctx.lineTo(x + w - t * 1.1, y + h - t);
      ctx.lineTo(x + w - t * 0.6, y + h);
    } else if (idx === 5) {
      // Top-left vertical
      ctx.moveTo(x, y + t * 0.5);
      ctx.lineTo(x + t, y + t * 1.1);
      ctx.lineTo(x + t, y + half - t * 0.55);
      ctx.lineTo(x, y + half - t * 0.1);
    } else if (idx === 1) {
      // Top-right vertical
      ctx.moveTo(x + w, y + t * 0.5);
      ctx.lineTo(x + w, y + half - t * 0.1);
      ctx.lineTo(x + w - t, y + half - t * 0.55);
      ctx.lineTo(x + w - t, y + t * 1.1);
    } else if (idx === 4) {
      // Bottom-left vertical
      ctx.moveTo(x, y + half + t * 0.1);
      ctx.lineTo(x + t, y + half + t * 0.55);
      ctx.lineTo(x + t, y + h - t * 1.1);
      ctx.lineTo(x, y + h - t * 0.5);
    } else {
      // Bottom-right vertical
      ctx.moveTo(x + w, y + half + t * 0.1);
      ctx.lineTo(x + w, y + h - t * 0.5);
      ctx.lineTo(x + w - t, y + h - t * 1.1);
      ctx.lineTo(x + w - t, y + half + t * 0.55);
    }
    ctx.closePath();
    ctx.fill();
  };

  let curX = rightX - tokens.length * (digitW + gap) + gap;
  for (const tok of tokens) {
    const mask = SEG_MAP[tok.ch] ?? SEG_MAP[' '];
    for (let s = 0; s < 7; s++) {
      drawSeg(curX, topY, s, Boolean(mask[s]));
    }
    if (tok.dot) {
      ctx.fillStyle = onColor;
      ctx.shadowColor = glowColor ?? 'transparent';
      ctx.shadowBlur = glowColor ? 8 : 0;
      ctx.beginPath();
      ctx.arc(curX + digitW + gap * 0.35, topY + digitH - t * 0.5, t * 0.48, 0, Math.PI * 2);
      ctx.fill();
    }
    curX += digitW + gap;
  }
  ctx.shadowBlur = 0;
}

function makePsuFaceplateTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 640;
  const ctx = c.getContext('2d')!;

  // Warm anodized brushed light aluminum faceplate
  const grad = ctx.createLinearGradient(0, 0, 0, 640);
  grad.addColorStop(0, '#d7d9dd');
  grad.addColorStop(0.5, '#cdcfd4');
  grad.addColorStop(1, '#c3c6cb');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 640);

  // Micro horizontal brushed grain
  ctx.fillStyle = 'rgba(15,23,42,0.025)';
  for (let i = 0; i < 640; i += 3) {
    ctx.fillRect(0, i, 1024, 1);
  }

  // Top brushed band & brand badge matching photo (boxed physitech left + centered model string)
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(22, 22, 134, 38);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 24px "IBM Plex Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('physitech', 89, 49);

  ctx.font = '700 21px "IBM Plex Sans", sans-serif';
  ctx.fillText('DC REGULATED DUAL POWER SUPPLY   PHY 8240D', 580, 48);

  // Left utility column panel
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 2;
  ctx.strokeRect(20, 78, 126, 536);

  ctx.fillStyle = '#111827';
  ctx.font = 'bold 13px "IBM Plex Sans", sans-serif';
  ctx.fillText('FUSE BLOWN', 83, 134);
  ctx.fillText('FUSE', 83, 258);
  ctx.fillText('POWER', 83, 472);

  // Draw rounded capsule helper matching real panel silkscreen
  const drawPill = (cx: number, cy: number, w: number, h: number, label: string) => {
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(cx - w / 2, cy - h / 2, w, h, h / 2);
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 13px "IBM Plex Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, cx, cy + 4.5);
  };

  // Identical CH1 & CH2 bay silkscreen layout
  const drawChannelFrame = (x0: number, title: string) => {
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2.2;
    ctx.strokeRect(x0, 78, 412, 536);

    // Output terminals sub-panel (matching photo)
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(x0 + 18, 428, 232, 168);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 17px "IBM Plex Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(title, x0 + 22, 108);

    // VOLTS/AMPS + INT/EXT + INPUT 100V silkscreen
    ctx.font = '600 13px "IBM Plex Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('VOLTS', x0 + 48, 286);
    ctx.fillText('AMPS', x0 + 48, 386);

    ctx.fillText('INT', x0 + 114, 286);
    ctx.fillText('EXT', x0 + 114, 386);

    ctx.font = '600 12px "IBM Plex Sans", sans-serif';
    ctx.fillText('INPUT', x0 + 186, 286);
    ctx.fillText('100 V', x0 + 186, 386);
    ctx.fillText('-', x0 + 158, 366);
    ctx.fillText('+', x0 + 214, 366);

    drawPill(x0 + 332, 104, 104, 24, 'VOLTAGE');
    ctx.font = '600 12px "IBM Plex Sans", sans-serif';
    ctx.fillText('COARSE', x0 + 332, 134);
    ctx.fillText('FINE', x0 + 332, 294);
    drawPill(x0 + 332, 456, 118, 22, 'CURRENT LIMIT');

    ctx.font = 'bold 20px "IBM Plex Sans", sans-serif';
    ctx.fillStyle = '#111827';
    ctx.fillText('-', x0 + 78, 578);
    ctx.fillStyle = '#b91c1c';
    ctx.fillText('+', x0 + 186, 578);
  };

  drawChannelFrame(162, 'CH 1');
  drawChannelFrame(590, 'CH 2');

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeLouverTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  // Cream-stone powder coated steel shell matching real PHY 8240D housing
  ctx.fillStyle = '#d6d2c9';
  ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = 'rgba(0,0,0,0.03)';
  ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = '#33373f';
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 10; col++) {
      ctx.fillRect(78 + col * 14, 65 + row * 28, 7, 16);
      ctx.fillRect(284 + col * 14, 65 + row * 28, 7, 16);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawLedCanvas(
  canvas: HTMLCanvasElement,
  text: string,
  powerOn: boolean,
  fuseBlown: boolean,
  ccMode: boolean,
) {
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#050806';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#18211b';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);

  const formatted = text.padStart(4, ' ');
  if (!powerOn) {
    drawSevenSegString(ctx, '88.8', canvas.width - 16, 18, 35, 68, 14, '#0c1710', '#0c1710');
    return;
  }

  const color = fuseBlown ? '#ff385c' : '#26ff64';
  const glow = fuseBlown ? 'rgba(255,56,92,0.85)' : 'rgba(38,255,100,0.8)';
  drawSevenSegString(ctx, formatted, canvas.width - 14, 18, 35, 68, 14, color, '#0d1b12', glow);

  if (ccMode) {
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 16px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('CC', 10, 24);
  }
}

/** High-res MECO DMM 603+ faceplate matching uploaded lab photo. */
function makeMecoDmmFaceplateTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 1152;
  const ctx = c.getContext('2d')!;

  // Bright safety yellow ABS front casing
  const bg = ctx.createLinearGradient(0, 0, 0, 1152);
  bg.addColorStop(0, '#f4ac18');
  bg.addColorStop(0.5, '#ee9f10');
  bg.addColorStop(1, '#e7950a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 768, 1152);

  // Subtle recessed border line
  ctx.strokeStyle = 'rgba(92,53,4,0.28)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(22, 22, 724, 1108, 42);
  ctx.stroke();

  // Header brand MECO boxed left + DMM 603+ right
  ctx.strokeStyle = '#1f2937';
  ctx.lineWidth = 3;
  ctx.strokeRect(58, 52, 108, 36);
  ctx.fillStyle = '#111827';
  ctx.font = 'bold 26px "IBM Plex Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('MECO', 112, 79);

  ctx.textAlign = 'right';
  ctx.font = 'bold 34px "IBM Plex Sans", sans-serif';
  ctx.fillText('DMM 603+', 706, 82);

  // Dark bezel recessed well for LCD (aligned with physical lcdMesh overlay)
  ctx.fillStyle = '#2b2d30';
  ctx.beginPath();
  ctx.roundRect(74, 104, 620, 256, 16);
  ctx.fill();

  // Key labels for 'H' (Hold), Backlight icon legend, and NPN/PNP transistor socket
  ctx.fillStyle = '#111827';
  ctx.font = 'bold 17px "IBM Plex Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('HOLD', 148, 392);
  ctx.fillText('LIGHT', 532, 378);
  ctx.font = 'bold 20px "IBM Plex Sans", sans-serif';
  ctx.fillText('NPN PNP', 666, 444);
  ctx.font = '600 14px "IBM Plex Mono", monospace';
  ctx.fillText('E  C  B  E', 666, 464);

  // Rotary dial engraved ring & radial scale notations
  const cx = 384;
  const cy = 678;
  ctx.fillStyle = '#e59208';
  ctx.beginPath();
  ctx.arc(cx, cy, 174, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 4;
  ctx.stroke();

  const dialTicks: Array<{ deg: number; label: string; color?: string; bold?: boolean }> = [
    { deg: 0, label: 'OFF', color: '#b91c1c', bold: true },
    { deg: 20, label: '750', bold: true },
    { deg: 42, label: '200', bold: true },
    { deg: 64, label: '200μ' },
    { deg: 84, label: '20m' },
    { deg: 104, label: '200m' },
    { deg: 124, label: '10A', color: '#b91c1c', bold: true },
    { deg: 146, label: '200m~' },
    { deg: 164, label: '20m~' },
    { deg: 184, label: 'hFE', bold: true },
    { deg: 202, label: '▶| )))', bold: true },
    { deg: 222, label: '2K' },
    { deg: 244, label: '200K' },
    { deg: 262, label: '20M' },
    { deg: 280, label: '200M' },
    { deg: 298, label: '200m' },
    { deg: 314, label: '20', bold: true },
    { deg: 330, label: '200', bold: true },
    { deg: 345, label: '1000' },
  ];

  for (const tk of dialTicks) {
    const rad = ((tk.deg - 90) * Math.PI) / 180;
    const dotR = 192;
    const lblR = 236;
    ctx.fillStyle = tk.color ?? '#111827';
    ctx.beginPath();
    ctx.arc(cx + Math.cos(rad) * dotR, cy + Math.sin(rad) * dotR, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = `${tk.bold ? 'bold' : '600'} 21px "IBM Plex Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tk.label, cx + Math.cos(rad) * lblR, cy + Math.sin(rad) * lblR);
  }

  // Group symbols & red divider ticks matching MECO 603+
  const drawSector = (deg: number, lbl: string, radius: number, color = '#b91c1c') => {
    const rad = ((deg - 90) * Math.PI) / 180;
    ctx.fillStyle = color;
    ctx.font = 'bold 26px "IBM Plex Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lbl, cx + Math.cos(rad) * radius, cy + Math.sin(rad) * radius);
  };
  drawSector(32, 'V~', 298);
  drawSector(92, 'A⎓', 302);
  drawSector(156, 'A~', 298);
  drawSector(260, 'Ω', 298);
  drawSector(320, 'V⎓', 298);

  for (const divDeg of [10, 56, 134, 174, 194, 285]) {
    const rad = ((divDeg - 90) * Math.PI) / 180;
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(rad) * 176, cy + Math.sin(rad) * 176);
    ctx.lineTo(cx + Math.cos(rad) * 218, cy + Math.sin(rad) * 218);
    ctx.stroke();
  }

  // Compliance CE & CAT II bottom left of dial
  ctx.textAlign = 'left';
  ctx.fillStyle = '#111827';
  ctx.font = 'bold 34px "IBM Plex Sans", sans-serif';
  ctx.fillText('CE', 54, 832);
  ctx.font = '600 18px "IBM Plex Sans", sans-serif';
  ctx.fillText('EN 61010-1', 54, 862);
  ctx.fillText('CAT II 600V', 54, 886);

  // Double insulation icon right side
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 3;
  ctx.strokeRect(654, 838, 42, 42);
  ctx.strokeRect(664, 848, 22, 22);

  // Input Jack Titles (20A MAX | COM | VOmA) & fuse ratings
  ctx.fillStyle = '#111827';
  ctx.textAlign = 'center';
  ctx.font = 'bold 28px "IBM Plex Sans", sans-serif';
  ctx.fillText('20A MAX', 176, 944);
  ctx.fillText('COM', 384, 944);
  ctx.fillText('VΩmA', 592, 944);

  ctx.font = 'bold 17px "IBM Plex Sans", sans-serif';
  ctx.fillText('UNFUSED', 282, 1084);
  ctx.fillText('20A MAX', 282, 1106);

  ctx.fillText('FUSED', 488, 1070);
  ctx.fillText('MAX 500mA', 488, 1090);
  ctx.fillText('1000V⎓ 750V~', 488, 1110);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function drawDmmLcd(
  canvas: HTMLCanvasElement,
  mode: DmmMode,
  text: string,
  fuseBlown: boolean,
  backlit: boolean,
) {
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = backlit ? '#b8d7a8' : '#ced4ca';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#1f2321';
  ctx.lineWidth = 5;
  ctx.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);

  if (mode === 'OFF') {
    ctx.fillStyle = '#a3aba0';
    ctx.font = '600 18px "IBM Plex Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('OFF', 14, 30);
    return;
  }

  // Left AC/DC badge
  ctx.fillStyle = '#111815';
  ctx.font = 'bold 22px "IBM Plex Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(mode === 'AC_VOLTS' ? 'AC' : mode === 'OHMS' ? 'Ω' : mode === 'DIODE' ? '▶|' : 'DC', 16, 36);

  if (fuseBlown) {
    ctx.fillStyle = '#991b1b';
    drawSevenSegString(ctx, 'FUSE', canvas.width - 28, 26, 38, 70, 14, '#7f1d1d', '#b8c0b4');
    return;
  }

  const parts = text.trim().split(/\s+/);
  const numPart = parts[0] ?? '0.00';
  const unitPart = parts[1] ?? '';

  drawSevenSegString(
    ctx,
    numPart.slice(0, 6),
    canvas.width - 56,
    24,
    36,
    72,
    12,
    '#0d1510',
    backlit ? '#a4c496' : '#bec5bb',
  );

  ctx.fillStyle = '#111815';
  ctx.font = 'bold 26px "IBM Plex Sans", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(unitPart, canvas.width - 12, 88);
}

function makeFlutedKnob(color: number, radius = 0.145, depth = 0.14): THREE.Group {
  const g = new THREE.Group();
  const baseSkirt = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.08, radius * 1.12, depth * 0.2, 20),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55 }),
  );
  baseSkirt.rotation.x = Math.PI / 2;
  baseSkirt.position.z = depth * 0.1;
  g.add(baseSkirt);

  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.88, radius, depth, 14),
    new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.08 }),
  );
  body.rotation.x = Math.PI / 2;
  body.position.z = depth * 0.52;
  body.castShadow = true;
  g.add(body);

  const topCap = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.55, radius * 0.55, 0.015, 16),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45 }),
  );
  topCap.rotation.x = Math.PI / 2;
  topCap.position.z = depth + 0.01;
  g.add(topCap);

  const marker = new THREE.Mesh(
    new THREE.BoxGeometry(0.022, radius * 0.88, 0.028),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25 }),
  );
  marker.position.set(0, radius * 0.46, depth + 0.012);
  g.add(marker);
  return g;
}

function makeBindingPost(color: number): THREE.Group {
  const g = new THREE.Group();
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.082, 0.092, 0.085, 14),
    new THREE.MeshStandardMaterial({ color, roughness: 0.36, metalness: 0.15 }),
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.z = 0.042;
  g.add(collar);

  const tip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.048, 0.06, 0.125, 12),
    new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.25, metalness: 0.82 }),
  );
  tip.rotation.x = Math.PI / 2;
  tip.position.z = 0.12;
  g.add(tip);
  return g;
}

function makeChromeToggle(): THREE.Group {
  const g = new THREE.Group();
  const hexNut = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.042, 0.025, 6),
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.28, metalness: 0.85 }),
  );
  hexNut.rotation.x = Math.PI / 2;
  hexNut.position.z = 0.012;
  g.add(hexNut);

  const bat = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.018, 0.18, 10),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.9 }),
  );
  bat.rotation.x = Math.PI / 2;
  bat.position.z = 0.085;
  g.add(bat);
  return g;
}

function makeFgenCroFaceplateTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 320;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#18212e';
  ctx.fillRect(0, 0, 768, 320);

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, 748, 300);

  ctx.strokeStyle = '#293548';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(310, 22);
  ctx.lineTo(310, 298);
  ctx.stroke();

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 18px "IBM Plex Sans", sans-serif';
  ctx.fillText('FGEN · FUNCTION GENERATOR', 28, 44);
  ctx.fillText('DUAL-TRACE CRO · 20 MHz', 336, 44);

  ctx.fillStyle = '#64748b';
  ctx.font = '700 15px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('SIG+', 82, 224);
  ctx.fillText('GND', 184, 224);
  ctx.fillText('CH1', 490, 224);
  ctx.fillText('CH2', 596, 224);
  ctx.fillText('GND', 704, 224);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawFgenCroScreen(
  canvas: HTMLCanvasElement,
  fgen?: FgenConfig,
  transient?: TransientSolution | null,
  terminalToNet?: Record<string, string>,
) {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = '#07130d';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(52, 211, 153, 0.22)';
  ctx.lineWidth = 1;
  for (let gx = 1; gx < 8; gx++) {
    const x = (gx / 8) * w;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let gy = 1; gy < 6; gy++) {
    const y = (gy / 6) * h;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  const ch1Net = terminalToNet?.['CRO:CH1'];
  const ch2Net = terminalToNet?.['CRO:CH2'];
  const gndNet = terminalToNet?.['CRO:GND'];
  const rawSamples = transient?.samples ?? [];
  const samples = rawSamples.length >= 60 ? rawSamples.slice(Math.floor(rawSamples.length * 0.55)) : rawSamples;
  const ch1 =
    ch1Net && gndNet ? samples.map((s) => (s.nodeVoltages[ch1Net] ?? 0) - (s.nodeVoltages[gndNet] ?? 0)) : [];
  const ch2 =
    ch2Net && gndNet ? samples.map((s) => (s.nodeVoltages[ch2Net] ?? 0) - (s.nodeVoltages[gndNet] ?? 0)) : [];

  const drawTrace = (trace: number[], color: string) => {
    if (trace.length < 2) return;
    let maxAbs = 0.01;
    for (const v of trace) maxAbs = Math.max(maxAbs, Math.abs(v));
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i < trace.length; i++) {
      const x = (i / (trace.length - 1)) * w;
      const y = h * 0.5 - (trace[i] / maxAbs) * (h * 0.36);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  };

  if (ch1.length >= 2) drawTrace(ch1, '#34d399');
  if (ch2.length >= 2) drawTrace(ch2, '#fbbf24');

  ctx.fillStyle = '#a7f3d0';
  ctx.font = '700 18px "IBM Plex Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(
    fgen?.enabled ? `SINE ${fgen.amplitudeMv}mV ${fgen.frequencyHz}Hz` : 'FGEN STANDBY',
    10,
    24,
  );
}

function tagAction(obj: THREE.Object3D, action: InstrumentControlAction, label: string) {
  obj.traverse((child) => {
    child.userData.instrumentAction = action;
    child.userData.hoverLabel = label;
  });
}

export class HardwareInstruments3D {
  readonly group = new THREE.Group();
  readonly interactiveObjects: THREE.Object3D[] = [];
  readonly terminalAnchors = new Map<TerminalRef, THREE.Object3D>();
  private readonly terminalKind = new Map<TerminalRef, 'psu' | 'dmm' | 'fgenCro'>();

  private readonly psuRoot = new THREE.Group();
  private readonly dmmRoot = new THREE.Group();
  private readonly fgenCroRoot = new THREE.Group();
  private readonly psuBodyBox: THREE.Mesh;
  private readonly dmmHolsterBox: THREE.Mesh;
  private readonly fgenCroBox: THREE.Mesh;

  private readonly psuFaceTex: THREE.CanvasTexture;
  private readonly psuLouverTex: THREE.CanvasTexture;
  private readonly dmmFaceTex: THREE.CanvasTexture;
  private readonly fgenCroFaceTex: THREE.CanvasTexture;
  private readonly ch1LedCanvas: HTMLCanvasElement;
  private readonly ch2LedCanvas: HTMLCanvasElement;
  private readonly ch1LedTex: THREE.CanvasTexture;
  private readonly ch2LedTex: THREE.CanvasTexture;

  private readonly dmmLcdCanvas: HTMLCanvasElement;
  private readonly dmmLcdTex: THREE.CanvasTexture;
  private readonly dmmDialGroup: THREE.Group;
  private dmmBacklit = false;
  private dmmDialDegCurrent = 0;
  private dmmDialDegTarget = 0;
  private dmmDialInit = false;

  private readonly fgenCroCrtCanvas: HTMLCanvasElement;
  private readonly fgenCroCrtTex: THREE.CanvasTexture;

  private readonly fuseLampMat: THREE.MeshStandardMaterial;
  private readonly mainPowerToggle: THREE.Object3D;
  private readonly ch1DispToggle: THREE.Object3D;
  private readonly ch2DispToggle: THREE.Object3D;
  private readonly ch1RefToggle: THREE.Object3D;
  private readonly ch2RefToggle: THREE.Object3D;

  private readonly knobs: {
    ch1: { coarseV: THREE.Object3D; fineV: THREE.Object3D; currentLimitA: THREE.Object3D };
    ch2: { coarseV: THREE.Object3D; fineV: THREE.Object3D; currentLimitA: THREE.Object3D };
  };

  private lastStateKey = '';

  constructor() {
    this.group.name = 'BenchInstruments3D';

    // ── 1. Physitech PHY 8240D Dual DC Power Supply ──────────────────────
    const psuRoot = this.psuRoot;
    psuRoot.position.set(-5.2, 0, -0.95);
    psuRoot.rotation.y = 0.24;
    this.group.add(psuRoot);

    const chassisW = 3.9;
    const chassisH = 2.32;
    const chassisD = 2.6;

    this.psuLouverTex = makeLouverTexture();
    const coverMat = new THREE.MeshStandardMaterial({
      map: this.psuLouverTex,
      roughness: 0.45,
      metalness: 0.18,
    });
    const bodyBox = new THREE.Mesh(new THREE.BoxGeometry(chassisW, chassisH, chassisD), coverMat);
    this.psuBodyBox = bodyBox;
    bodyBox.position.set(0, chassisH * 0.5 + 0.08, 0);
    bodyBox.castShadow = true;
    bodyBox.receiveShadow = true;
    psuRoot.add(bodyBox);

    // Rubberized feet raising cabinet cleanly above benchtop
    const footMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 });
    for (const fx of [-1.62, 1.62]) {
      for (const fz of [-1.05, 1.05]) {
        const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.13, 0.09, 12), footMat);
        foot.position.set(fx, 0.045, fz);
        psuRoot.add(foot);
      }
    }

    // Dark bezel frame around aluminum faceplate
    const bezel = new THREE.Mesh(
      new THREE.BoxGeometry(chassisW + 0.06, chassisH + 0.06, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x1b2029, roughness: 0.6, metalness: 0.22 }),
    );
    bezel.position.set(0, chassisH * 0.5 + 0.08, chassisD * 0.5 + 0.02);
    psuRoot.add(bezel);

    // Front brushed faceplate plane
    const faceW = chassisW - 0.1;
    const faceH = chassisH - 0.1;
    const faceCenterY = chassisH * 0.5 + 0.08;
    const mapX = (px: number) => (px / 1024 - 0.5) * faceW;
    const mapY = (py: number) => (0.5 - py / 640) * faceH + faceCenterY;

    this.psuFaceTex = makePsuFaceplateTexture();
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(faceW, faceH),
      new THREE.MeshStandardMaterial({ map: this.psuFaceTex, roughness: 0.48, metalness: 0.18 }),
    );
    face.position.set(0, faceCenterY, chassisD * 0.5 + 0.065);
    psuRoot.add(face);

    const zFront = chassisD * 0.5 + 0.07;

    // 4 Corner mounting screws
    const screwMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.25 });
    for (const sx of [28, 996]) {
      for (const sy of [34, 606]) {
        const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.025, 10), screwMat);
        screw.rotation.x = Math.PI / 2;
        screw.position.set(mapX(sx), mapY(sy), zFront + 0.004);
        psuRoot.add(screw);
      }
    }

    // FUSE BLOWN jewel lamp + Fuse cap + Master POWER toggle (x = 83px center)
    this.fuseLampMat = new THREE.MeshStandardMaterial({
      color: 0x7f1d1d,
      emissive: 0xef4444,
      emissiveIntensity: 0.1,
      roughness: 0.22,
    });
    const fuseLamp = new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 12), this.fuseLampMat);
    fuseLamp.position.set(mapX(83), mapY(184), zFront);
    psuRoot.add(fuseLamp);

    const fuseCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.075, 0.12, 16),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 }),
    );
    fuseCap.rotation.x = Math.PI / 2;
    fuseCap.position.set(mapX(83), mapY(310), zFront + 0.04);
    tagAction(fuseCap, { kind: 'psu-fuse', ch: 'ch1' }, 'PHY8240D Fuse Reset Cap');
    this.interactiveObjects.push(fuseCap);
    psuRoot.add(fuseCap);

    // Master Mains POWER toggle (powers both CH1 & CH2 together!)
    this.mainPowerToggle = makeChromeToggle();
    this.mainPowerToggle.position.set(mapX(83), mapY(522), zFront);
    tagAction(
      this.mainPowerToggle,
      { kind: 'psu-power', ch: 'all' },
      'PHY8240D Main POWER Switch (Powers CH1 & CH2)',
    );
    this.interactiveObjects.push(this.mainPowerToggle);
    psuRoot.add(this.mainPowerToggle);

    this.ch1LedCanvas = document.createElement('canvas');
    this.ch1LedCanvas.width = 256;
    this.ch1LedCanvas.height = 104;
    this.ch1LedTex = new THREE.CanvasTexture(this.ch1LedCanvas);
    this.ch1LedTex.colorSpace = THREE.SRGBColorSpace;

    this.ch2LedCanvas = document.createElement('canvas');
    this.ch2LedCanvas.width = 256;
    this.ch2LedCanvas.height = 104;
    this.ch2LedTex = new THREE.CanvasTexture(this.ch2LedCanvas);
    this.ch2LedTex.colorSpace = THREE.SRGBColorSpace;

    const ledBezelMat = new THREE.MeshStandardMaterial({ color: 0x0b0e12, roughness: 0.45 });
    const pinkRefMat = new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.35 });
    const blkRefMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.4 });

    const makeChannelHardware = (
      x0Px: number,
      ch: 'ch1' | 'ch2',
      ledTex: THREE.CanvasTexture,
    ) => {
      // Recessed dark window bezel framing the 7-segment display
      const ledFrame = new THREE.Mesh(new THREE.BoxGeometry(0.89, 0.41, 0.03), ledBezelMat);
      ledFrame.position.set(mapX(x0Px + 132), mapY(188), zFront - 0.002);
      psuRoot.add(ledFrame);

      const scr = new THREE.Mesh(
        new THREE.PlaneGeometry(0.82, 0.34),
        new THREE.MeshBasicMaterial({ map: ledTex }),
      );
      scr.position.set(mapX(x0Px + 132), mapY(188), zFront + 0.015);
      psuRoot.add(scr);

      const dispSwitch = makeChromeToggle();
      dispSwitch.position.set(mapX(x0Px + 48), mapY(332), zFront);
      tagAction(
        dispSwitch,
        { kind: 'psu-display', ch },
        `${ch.toUpperCase()} Meter Switch VOLTS <-> AMPS (Display only; dial CURRENT LIMIT for CC mode)`,
      );
      this.interactiveObjects.push(dispSwitch);
      psuRoot.add(dispSwitch);

      const refSwitch = makeChromeToggle();
      refSwitch.position.set(mapX(x0Px + 114), mapY(332), zFront);
      tagAction(refSwitch, { kind: 'psu-ref', ch }, `${ch.toUpperCase()} INT / EXT Mode`);
      this.interactiveObjects.push(refSwitch);
      psuRoot.add(refSwitch);

      // Decorative/reference 100V external input sockets from actual hardware photo
      const refNeg = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.03, 12), blkRefMat);
      refNeg.rotation.x = Math.PI / 2;
      refNeg.position.set(mapX(x0Px + 158), mapY(332), zFront + 0.008);
      psuRoot.add(refNeg);

      const refPos = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.03, 12), pinkRefMat);
      refPos.rotation.x = Math.PI / 2;
      refPos.position.set(mapX(x0Px + 214), mapY(332), zFront + 0.008);
      psuRoot.add(refPos);

      const kCoarse = makeFlutedKnob(0x788290, 0.142, 0.145);
      kCoarse.position.set(mapX(x0Px + 332), mapY(196), zFront);
      tagAction(kCoarse, { kind: 'psu-knob', ch, param: 'coarseV' }, `${ch.toUpperCase()} VOLTAGE COARSE (Drag)`);
      this.interactiveObjects.push(kCoarse);
      psuRoot.add(kCoarse);

      const kFine = makeFlutedKnob(0xe8dfc2, 0.132, 0.145);
      kFine.position.set(mapX(x0Px + 332), mapY(362), zFront);
      tagAction(kFine, { kind: 'psu-knob', ch, param: 'fineV' }, `${ch.toUpperCase()} VOLTAGE FINE (Drag)`);
      this.interactiveObjects.push(kFine);
      psuRoot.add(kFine);

      const kLimit = makeFlutedKnob(0xe8dfc2, 0.132, 0.145);
      kLimit.position.set(mapX(x0Px + 332), mapY(528), zFront);
      tagAction(
        kLimit,
        { kind: 'psu-knob', ch, param: 'currentLimitA' },
        `${ch.toUpperCase()} CURRENT LIMIT (Drag)`,
      );
      this.interactiveObjects.push(kLimit);
      psuRoot.add(kLimit);

      const negTerm = (ch === 'ch1' ? 'PHY8240D:CH1-' : 'PHY8240D:CH2-') as TerminalRef;
      const posTerm = (ch === 'ch1' ? 'PHY8240D:CH1+' : 'PHY8240D:CH2+') as TerminalRef;

      const negPost = makeBindingPost(0x111827);
      negPost.position.set(mapX(x0Px + 78), mapY(512), zFront);
      tagAction(negPost, { kind: 'terminal', terminal: negTerm }, `${negTerm} Output Post`);
      this.interactiveObjects.push(negPost);
      psuRoot.add(negPost);
      const negAnchor = new THREE.Object3D();
      negAnchor.position.set(0, 0, 0.17);
      negPost.add(negAnchor);
      this.terminalAnchors.set(negTerm, negAnchor);
      this.terminalKind.set(negTerm, 'psu');

      const posPost = makeBindingPost(0xdc2626);
      posPost.position.set(mapX(x0Px + 186), mapY(512), zFront);
      tagAction(posPost, { kind: 'terminal', terminal: posTerm }, `${posTerm} Output Post`);
      this.interactiveObjects.push(posPost);
      psuRoot.add(posPost);
      const posAnchor = new THREE.Object3D();
      posAnchor.position.set(0, 0, 0.17);
      posPost.add(posAnchor);
      this.terminalAnchors.set(posTerm, posAnchor);
      this.terminalKind.set(posTerm, 'psu');

      return { dispSwitch, refSwitch, kCoarse, kFine, kLimit };
    };

    const ch1Hw = makeChannelHardware(162, 'ch1', this.ch1LedTex);
    const ch2Hw = makeChannelHardware(590, 'ch2', this.ch2LedTex);
    this.ch1DispToggle = ch1Hw.dispSwitch;
    this.ch2DispToggle = ch2Hw.dispSwitch;
    this.ch1RefToggle = ch1Hw.refSwitch;
    this.ch2RefToggle = ch2Hw.refSwitch;
    this.knobs = {
      ch1: { coarseV: ch1Hw.kCoarse, fineV: ch1Hw.kFine, currentLimitA: ch1Hw.kLimit },
      ch2: { coarseV: ch2Hw.kCoarse, fineV: ch2Hw.kFine, currentLimitA: ch2Hw.kLimit },
    };

    // ── 2. Genuine MECO DMM 603+ Handheld Digital Multimeter ─────────────
    const dmmRoot = this.dmmRoot;
    dmmRoot.position.set(4.65, 0.02, 0.55);
    dmmRoot.rotation.y = -0.28;
    this.group.add(dmmRoot);

    // Protective yellow sculpted holster + tilted meter body resting on rear wire bale
    const dmmTiltGroup = new THREE.Group();
    dmmTiltGroup.position.set(0, 0.04, 0.1);
    dmmTiltGroup.rotation.x = 0.22; // gentle benchtop tilt toward viewer
    dmmRoot.add(dmmTiltGroup);

    // Wire flip-bail stand in back
    const standMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.7 });
    const bailBar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.15, 8), standMat);
    bailBar.rotation.z = Math.PI / 2;
    bailBar.position.set(0, 0.04, -1.15);
    dmmRoot.add(bailBar);

    const dmmW = 1.98;
    const dmmD = 2.98;
    const dmmH = 0.42;

    const holster = new THREE.Mesh(
      new THREE.BoxGeometry(dmmW, dmmH, dmmD),
      new THREE.MeshStandardMaterial({ color: 0xe69500, roughness: 0.55, metalness: 0.05 }),
    );
    this.dmmHolsterBox = holster;
    holster.position.set(0, dmmH * 0.5, 0);
    holster.castShadow = true;
    holster.receiveShadow = true;
    dmmTiltGroup.add(holster);

    // Inner molded meter face plate with full radial MECO DMM 603+ engraved texture
    this.dmmFaceTex = makeMecoDmmFaceplateTexture();
    const dmmFace = new THREE.Mesh(
      new THREE.PlaneGeometry(dmmW - 0.12, dmmD - 0.14),
      new THREE.MeshStandardMaterial({ map: this.dmmFaceTex, roughness: 0.42, metalness: 0.04 }),
    );
    dmmFace.rotation.x = -Math.PI / 2;
    dmmFace.position.set(0, dmmH + 0.004, 0);
    dmmTiltGroup.add(dmmFace);

    const faceY = dmmH + 0.008;
    const faceMapX = (px: number) => ((px / 768) - 0.5) * (dmmW - 0.12);
    const faceMapZ = (py: number) => ((py / 1152) - 0.5) * (dmmD - 0.14);

    // LCD Window overlay nested inside engraved LCD bezel
    this.dmmLcdCanvas = document.createElement('canvas');
    this.dmmLcdCanvas.width = 360;
    this.dmmLcdCanvas.height = 150;
    this.dmmLcdTex = new THREE.CanvasTexture(this.dmmLcdCanvas);
    this.dmmLcdTex.colorSpace = THREE.SRGBColorSpace;

    const lcdMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.36, 0.54),
      new THREE.MeshBasicMaterial({ map: this.dmmLcdTex }),
    );
    lcdMesh.rotation.x = -Math.PI / 2;
    lcdMesh.position.set(faceMapX(384), faceY + 0.003, faceMapZ(232));
    dmmTiltGroup.add(lcdMesh);

    // Tactile 'H' (Hold) button + circular backlight button
    const btnMat = new THREE.MeshStandardMaterial({ color: 0x1e2228, roughness: 0.45 });
    const holdBtn = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.045, 0.16), btnMat);
    holdBtn.position.set(faceMapX(148), faceY + 0.022, faceMapZ(430));
    dmmTiltGroup.add(holdBtn);

    const lightBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.045, 16), btnMat);
    lightBtn.position.set(faceMapX(532), faceY + 0.022, faceMapZ(410));
    tagAction(lightBtn, { kind: 'dmm-backlight' }, 'Toggle DMM LCD Backlight');
    this.interactiveObjects.push(lightBtn);
    dmmTiltGroup.add(lightBtn);

    // 8-pin NPN/PNP Transistor hFE test block
    const hfeSocket = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.22), btnMat);
    hfeSocket.position.set(faceMapX(666), faceY + 0.018, faceMapZ(514));
    dmmTiltGroup.add(hfeSocket);

    // Sculpted Rotary Range Selector Knob centered over (384, 678)
    this.dmmDialGroup = new THREE.Group();
    this.dmmDialGroup.position.set(faceMapX(384), faceY + 0.004, faceMapZ(678));

    const dialWell = new THREE.Mesh(
      new THREE.CylinderGeometry(0.41, 0.43, 0.04, 28),
      new THREE.MeshStandardMaterial({ color: 0xd98707, roughness: 0.5 }),
    );
    dialWell.position.y = 0.02;
    this.dmmDialGroup.add(dialWell);

    const dialRidge = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.085, 0.78),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.35 }),
    );
    dialRidge.position.set(0, 0.068, 0);
    dialRidge.castShadow = true;
    this.dmmDialGroup.add(dialRidge);

    const dialPtrMark = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.09, 0.22),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.28 }),
    );
    dialPtrMark.position.set(0, 0.072, -0.25);
    this.dmmDialGroup.add(dialPtrMark);

    tagAction(this.dmmDialGroup, { kind: 'dmm-dial' }, 'DMM Range Selector (Click to cycle)');
    this.interactiveObjects.push(this.dmmDialGroup);
    dmmTiltGroup.add(this.dmmDialGroup);

    // Three recessed safety banana sockets in exact MECO layout: 20A MAX (left), COM (center), VOmA (right)
    const makeDmmJack = (px: number, color: number, term: TerminalRef, label: string) => {
      const g = new THREE.Group();
      g.position.set(faceMapX(px), faceY + 0.004, faceMapZ(1008));

      const outerRim = new THREE.Mesh(
        new THREE.CylinderGeometry(0.135, 0.145, 0.032, 18),
        new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.45 }),
      );
      outerRim.position.y = 0.016;
      g.add(outerRim);

      const shroudRing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.105, 0.11, 0.042, 16),
        new THREE.MeshStandardMaterial({ color, roughness: 0.35 }),
      );
      shroudRing.position.y = 0.022;
      g.add(shroudRing);

      const bore = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.055, 0.05, 12),
        new THREE.MeshStandardMaterial({ color: 0x050709, metalness: 0.65 }),
      );
      bore.position.y = 0.025;
      g.add(bore);

      tagAction(g, { kind: 'terminal', terminal: term }, label);
      this.interactiveObjects.push(g);
      dmmTiltGroup.add(g);

      const anchor = new THREE.Object3D();
      anchor.position.set(0, 0.05, 0);
      g.add(anchor);
      this.terminalAnchors.set(term, anchor);
      this.terminalKind.set(term, 'dmm');
    };

    makeDmmJack(176, 0xdc2626, 'DMM:10A', 'DMM 20A MAX Unfused Socket');
    makeDmmJack(384, 0x111827, 'DMM:COM', 'DMM COM Reference Socket');
    makeDmmJack(592, 0xdc2626, 'DMM:VOmA', 'DMM VΩmA Fused Socket');

    // ── 3. Benchtop FGEN + Dual-Trace CRO Rack (Shown on BEEE-10) ────────
    const rackRoot = this.fgenCroRoot;
    rackRoot.position.set(-0.1, 0, -2.35);
    rackRoot.visible = false;
    this.group.add(rackRoot);

    const rackW = 3.3;
    const rackH = 1.35;
    const rackD = 1.55;
    const rackBox = new THREE.Mesh(
      new THREE.BoxGeometry(rackW, rackH, rackD),
      new THREE.MeshStandardMaterial({ color: 0x1b2330, roughness: 0.45, metalness: 0.25 }),
    );
    this.fgenCroBox = rackBox;
    rackBox.position.set(0, rackH * 0.5 + 0.06, 0);
    rackBox.castShadow = true;
    rackBox.receiveShadow = true;
    rackRoot.add(rackBox);

    this.fgenCroFaceTex = makeFgenCroFaceplateTexture();
    const rackFace = new THREE.Mesh(
      new THREE.PlaneGeometry(rackW - 0.1, rackH - 0.1),
      new THREE.MeshStandardMaterial({ map: this.fgenCroFaceTex, roughness: 0.5 }),
    );
    rackFace.position.set(0, rackH * 0.5 + 0.06, rackD * 0.5 + 0.008);
    rackRoot.add(rackFace);

    this.fgenCroCrtCanvas = document.createElement('canvas');
    this.fgenCroCrtCanvas.width = 256;
    this.fgenCroCrtCanvas.height = 148;
    this.fgenCroCrtTex = new THREE.CanvasTexture(this.fgenCroCrtCanvas);
    this.fgenCroCrtTex.colorSpace = THREE.SRGBColorSpace;
    const crt = new THREE.Mesh(
      new THREE.PlaneGeometry(1.18, 0.66),
      new THREE.MeshBasicMaterial({ map: this.fgenCroCrtTex }),
    );
    crt.position.set(0.18, 0.86, rackD * 0.5 + 0.015);
    rackRoot.add(crt);

    const fgenDial = makeFlutedKnob(0x38bdf8, 0.12, 0.12);
    fgenDial.position.set(-1.05, 0.84, rackD * 0.5 + 0.01);
    rackRoot.add(fgenDial);

    const makeRackTerminal = (x: number, color: number, term: TerminalRef, label: string) => {
      const post = makeBindingPost(color);
      post.position.set(x, 0.34, rackD * 0.5 + 0.01);
      tagAction(post, { kind: 'terminal', terminal: term }, label);
      this.interactiveObjects.push(post);
      rackRoot.add(post);

      const anchor = new THREE.Object3D();
      anchor.position.set(0, 0, 0.17);
      post.add(anchor);
      this.terminalAnchors.set(term, anchor);
      this.terminalKind.set(term, 'fgenCro');
    };

    makeRackTerminal(-1.32, 0x22d3ee, 'FGEN:SIG+', 'FGEN Sine Wave Signal Out (+)');
    makeRackTerminal(-0.88, 0x111827, 'FGEN:GND', 'FGEN Ground Reference');
    makeRackTerminal(0.42, 0x34d399, 'CRO:CH1', 'CRO Channel 1 Input');
    makeRackTerminal(0.88, 0xf59e0b, 'CRO:CH2', 'CRO Channel 2 Input');
    makeRackTerminal(1.34, 0x111827, 'CRO:GND', 'CRO Ground Reference');
  }

  toggleDmmBacklight() {
    this.dmmBacklit = !this.dmmBacklit;
    this.lastStateKey = '';
  }

  sync(
    psu: PsuConfig,
    dmm: DmmConfig,
    ch1State: SupplyState | null,
    ch2State: SupplyState | null,
    dmmReading: DmmReading | null,
    fgen?: FgenConfig,
    transient?: TransientSolution | null,
    terminalToNet?: Record<string, string>,
    hvUnlocked = false,
  ) {
    const maxCoarseV = hvUnlocked || psu.ch1.coarseV > 30 || psu.ch2.coarseV > 30 ? 250 : 30;
    this.knobs.ch1.coarseV.rotation.z = knobAngle(psu.ch1.coarseV, 0, maxCoarseV);
    this.knobs.ch1.fineV.rotation.z = knobAngle(psu.ch1.fineV, 0, 1);
    this.knobs.ch1.currentLimitA.rotation.z = knobAngle(psu.ch1.currentLimitA, 0.01, 1.5);

    this.knobs.ch2.coarseV.rotation.z = knobAngle(psu.ch2.coarseV, 0, maxCoarseV);
    this.knobs.ch2.fineV.rotation.z = knobAngle(psu.ch2.fineV, 0, 1);
    this.knobs.ch2.currentLimitA.rotation.z = knobAngle(psu.ch2.currentLimitA, 0.01, 1.5);

    this.mainPowerToggle.rotation.x = psu.ch1.powerOn || psu.ch2.powerOn ? -0.45 : 0.45;
    this.ch1DispToggle.rotation.x = psu.ch1.displayMode === 'VOLTS' ? -0.45 : 0.45;
    this.ch2DispToggle.rotation.x = psu.ch2.displayMode === 'VOLTS' ? -0.45 : 0.45;
    this.ch1RefToggle.rotation.x = psu.ch1.refMode === 'INT' ? -0.45 : 0.45;
    this.ch2RefToggle.rotation.x = psu.ch2.refMode === 'INT' ? -0.45 : 0.45;

    const ch1Fuse = psu.ch1.fuseBlown || Boolean(ch1State?.fuseBlown);
    const ch2Fuse = psu.ch2.fuseBlown || Boolean(ch2State?.fuseBlown);
    this.fuseLampMat.emissiveIntensity = ch1Fuse || ch2Fuse ? 1.8 : 0.08;

    const baseDeg = DMM_DIAL_DEG[dmm.mode] ?? 0;
    if (!this.dmmDialInit) {
      this.dmmDialDegCurrent = baseDeg;
      this.dmmDialDegTarget = baseDeg;
      this.dmmDialGroup.rotation.y = (-baseDeg * Math.PI) / 180;
      this.dmmDialInit = true;
    } else {
      const modCur = ((this.dmmDialDegCurrent % 360) + 360) % 360;
      let delta = baseDeg - modCur;
      if (delta <= -180) delta += 360;
      else if (delta > 180) delta -= 360;
      this.dmmDialDegTarget = this.dmmDialDegCurrent + delta;
    }

    const fmtPsuAmps = (a: number) =>
      a >= 10 ? Math.min(99.9, a).toFixed(2).padStart(4, '0') : a.toFixed(3);
    const ch1Text =
      psu.ch1.displayMode === 'AMPS'
        ? fmtPsuAmps(Math.abs(ch1State?.outputCurrentA ?? 0))
        : (ch1State ? Math.abs(ch1State.terminalVoltageV) : psu.ch1.coarseV + psu.ch1.fineV).toFixed(1).padStart(4, '0');
    const ch2Text =
      psu.ch2.displayMode === 'AMPS'
        ? fmtPsuAmps(Math.abs(ch2State?.outputCurrentA ?? 0))
        : (ch2State ? Math.abs(ch2State.terminalVoltageV) : psu.ch2.coarseV + psu.ch2.fineV).toFixed(1).padStart(4, '0');

    const formatDmm3d = (r: DmmReading | null): string => {
      if (!r) return '0.00';
      if (r.fuseBlown) return 'FUSE';
      if (!Number.isFinite(r.value)) return `O.L ${r.unit}`;
      const absV = Math.abs(r.value);
      if (r.unit === 'Ohm' && absV >= 1e6) return `${(r.value / 1e6).toFixed(2)} MΩ`;
      if (r.unit === 'Ohm' && absV >= 1e3) return `${(r.value / 1e3).toFixed(absV >= 1e5 ? 1 : 2)} kΩ`;
      const numStr = absV >= 1000 ? r.value.toFixed(0) : r.value.toFixed(absV < 10 ? 2 : 1);
      return `${numStr} ${r.unit}`;
    };
    const dmmValText = formatDmm3d(dmmReading);

    const ch2Net = terminalToNet?.['CRO:CH2'];
    const ch2Samples = transient?.samples ?? [];
    const croCh2First = ch2Net ? ch2Samples[10]?.nodeVoltages[ch2Net] ?? 0 : 0;
    const croCh2Mid = ch2Net
      ? ch2Samples[Math.floor(ch2Samples.length * 0.45)]?.nodeVoltages[ch2Net] ?? 0
      : 0;

    const stateKey = [
      psu.ch1.powerOn,
      psu.ch1.displayMode,
      psu.ch1.fuseBlown,
      ch1State?.mode,
      ch1Text,
      psu.ch2.powerOn,
      psu.ch2.displayMode,
      psu.ch2.fuseBlown,
      ch2State?.mode,
      ch2Text,
      dmm.mode,
      dmm.fuseBlown,
      dmmValText,
      this.dmmBacklit,
      fgen?.enabled ?? false,
      fgen?.amplitudeMv ?? 0,
      fgen?.frequencyHz ?? 0,
      croCh2First.toFixed(2),
      croCh2Mid.toFixed(2),
    ].join('|');

    if (stateKey !== this.lastStateKey) {
      this.lastStateKey = stateKey;
      drawLedCanvas(
        this.ch1LedCanvas,
        ch1Fuse ? 'FUS' : ch1Text,
        psu.ch1.powerOn,
        ch1Fuse,
        psu.ch1.powerOn && ch1State?.mode === 'CC',
      );
      this.ch1LedTex.needsUpdate = true;

      drawLedCanvas(
        this.ch2LedCanvas,
        ch2Fuse ? 'FUS' : ch2Text,
        psu.ch2.powerOn,
        ch2Fuse,
        psu.ch2.powerOn && ch2State?.mode === 'CC',
      );
      this.ch2LedTex.needsUpdate = true;

      drawDmmLcd(
        this.dmmLcdCanvas,
        dmm.mode,
        dmmValText,
        dmm.fuseBlown || Boolean(dmmReading?.fuseBlown),
        this.dmmBacklit,
      );
      this.dmmLcdTex.needsUpdate = true;

      if (this.fgenCroRoot.visible) {
        drawFgenCroScreen(this.fgenCroCrtCanvas, fgen, transient, terminalToNet);
        this.fgenCroCrtTex.needsUpdate = true;
      }
    }
  }

  setStageLayout(benchType: BenchType, showFgenCro = false) {
    const showDcGear = benchType === 'optics' || benchType === 'breadboard';
    this.psuRoot.visible = showDcGear;
    this.dmmRoot.visible = showDcGear;
    this.fgenCroRoot.visible = benchType === 'breadboard' && showFgenCro;
    if (benchType === 'optics') {
      this.psuRoot.position.set(-4.65, 0, -0.55);
      this.psuRoot.rotation.y = 0.22;
      this.dmmRoot.position.set(5.15, 0.02, 0.35);
      this.dmmRoot.rotation.y = -0.28;
    } else {
      this.psuRoot.position.set(-5.2, 0, -0.95);
      this.psuRoot.rotation.y = 0.24;
      this.dmmRoot.position.set(4.65, 0.02, 0.55);
      this.dmmRoot.rotation.y = -0.28;
    }
    this.group.updateMatrixWorld(true);
  }

  getTerminalPoses(): Map<TerminalRef, WireTerminalPose> {
    this.group.updateMatrixWorld(true);
    const out = new Map<TerminalRef, WireTerminalPose>();
    const postQuat = new THREE.Quaternion();

    this.terminalAnchors.forEach((anchor, term) => {
      const kind = this.terminalKind.get(term);
      if (kind === 'psu' && !this.psuRoot.visible) return;
      if (kind === 'dmm' && !this.dmmRoot.visible) return;
      if (kind === 'fgenCro' && !this.fgenCroRoot.visible) return;

      const pos = anchor.getWorldPosition(new THREE.Vector3());
      const host = anchor.parent ?? anchor;
      host.getWorldQuaternion(postQuat);
      const localNormal =
        kind === 'dmm' ? new THREE.Vector3(0, 0.92, 0.35) : new THREE.Vector3(0, -0.05, 1);
      const normal = localNormal.applyQuaternion(postQuat).normalize();
      out.set(term, { position: pos, normal, isBreadboard: false });
    });
    return out;
  }

  getObstacles(): ChassisObstacle[] {
    this.group.updateMatrixWorld(true);
    const obstacles: ChassisObstacle[] = [];
    if (this.psuRoot.visible) {
      this.psuBodyBox.geometry.computeBoundingBox();
      const localBox = this.psuBodyBox.geometry.boundingBox!.clone();
      const invMatrix = this.psuBodyBox.matrixWorld.clone().invert();
      obstacles.push({
        id: 'PHY8240D',
        box: new THREE.Box3().setFromObject(this.psuBodyBox),
        localBox,
        invMatrix,
        allowTopPass: false,
      });
    }
    if (this.dmmRoot.visible) {
      this.dmmHolsterBox.geometry.computeBoundingBox();
      const localBox = this.dmmHolsterBox.geometry.boundingBox!.clone();
      const invMatrix = this.dmmHolsterBox.matrixWorld.clone().invert();
      obstacles.push({
        id: 'DMM',
        box: new THREE.Box3().setFromObject(this.dmmHolsterBox),
        localBox,
        invMatrix,
        allowTopPass: false,
      });
    }
    if (this.fgenCroRoot.visible) {
      obstacles.push({
        id: 'FGEN_CRO',
        box: new THREE.Box3().setFromObject(this.fgenCroBox),
        allowTopPass: false,
      });
    }
    return obstacles;
  }

  getInteractiveTargets(): THREE.Object3D[] {
    return this.interactiveObjects.filter((obj) => {
      let curr: THREE.Object3D | null = obj;
      while (curr) {
        if (!curr.visible) return false;
        curr = curr.parent;
      }
      return true;
    });
  }

  getTerminalWorldPosition(term: TerminalRef, target = new THREE.Vector3()): THREE.Vector3 | null {
    const anchor = this.terminalAnchors.get(term);
    if (!anchor) return null;
    anchor.updateWorldMatrix(true, false);
    return anchor.getWorldPosition(target);
  }

  update(dt: number) {
    const diff = this.dmmDialDegTarget - this.dmmDialDegCurrent;
    if (Math.abs(diff) > 0.05) {
      this.dmmDialDegCurrent += diff * Math.min(1, dt * 16);
      this.dmmDialGroup.rotation.y = (-this.dmmDialDegCurrent * Math.PI) / 180;
    } else if (Math.abs(diff) > 0) {
      this.dmmDialDegCurrent = this.dmmDialDegTarget;
      this.dmmDialGroup.rotation.y = (-this.dmmDialDegCurrent * Math.PI) / 180;
    }
  }

  dispose() {
    this.psuFaceTex.dispose();
    this.psuLouverTex.dispose();
    this.dmmFaceTex.dispose();
    this.fgenCroFaceTex.dispose();
    this.fgenCroCrtTex.dispose();
    this.ch1LedTex.dispose();
    this.ch2LedTex.dispose();
    this.dmmLcdTex.dispose();
    this.group.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else if (mat) mat.dispose();
    });
  }
}

export function cycleDmmMode(current: DmmMode): DmmMode {
  const idx = DMM_MODE_ORDER.indexOf(current);
  return DMM_MODE_ORDER[(idx + 1) % DMM_MODE_ORDER.length];
}
