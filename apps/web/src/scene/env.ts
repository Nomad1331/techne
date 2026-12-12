import * as THREE from 'three';

/**
 * Procedural studio environment baked offline through PMREMGenerator.
 * Gives brushed steel chassis, brass/nickel jacks, cream knobs, and glass optical filters
 * authentic specular reflections with zero network requests.
 */
export function buildLabEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const width = 1024;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#4f5a69');
  bg.addColorStop(0.28, '#262d38');
  bg.addColorStop(0.55, '#121720');
  bg.addColorStop(0.82, '#0c0f14');
  bg.addColorStop(1, '#1a1e25');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const softbox = (x: number, y: number, r: number, rgb: string, alpha: number) => {
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(${rgb},${alpha})`);
    grad.addColorStop(0.45, `rgba(${rgb},${alpha * 0.45})`);
    grad.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  };

  // Overhead lab fluorescent key + cool side fill + warm bench bounce
  softbox(260, 110, 310, '255,250,242', 0.92);
  softbox(790, 140, 260, '195,220,255', 0.4);
  softbox(920, 390, 220, '255,186,115', 0.36);

  const overheadStrip = ctx.createLinearGradient(0, 28, 0, 48);
  overheadStrip.addColorStop(0, 'rgba(255,255,255,0)');
  overheadStrip.addColorStop(0.5, 'rgba(255,255,255,0.82)');
  overheadStrip.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = overheadStrip;
  ctx.fillRect(140, 28, 720, 20);

  const equirect = new THREE.CanvasTexture(canvas);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromEquirectangular(equirect).texture;
  equirect.dispose();
  pmrem.dispose();
  return envTex;
}

/**
 * Generates an ESD anti-static dark bench mat texture with crisp 10mm technical grid lines.
 */
export function buildBenchMatTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#121821';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(130, 165, 200, 0.065)';
  ctx.lineWidth = 1;
  const minor = 32;
  for (let i = 0; i <= size; i += minor) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(63, 228, 255, 0.08)';
  ctx.lineWidth = 1.5;
  const major = 128;
  for (let i = 0; i <= size; i += major) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
