import * as THREE from 'three';

function makeCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1,
  isColor = true
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, width, height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return tex;
}

export interface DreamTextures {
  floor: THREE.CanvasTexture;
  floorRoughness: THREE.CanvasTexture;
  surfaceBump: THREE.CanvasTexture;
  stoneNormal: THREE.CanvasTexture;
  woodNormal: THREE.CanvasTexture;
  woodRoughness: THREE.CanvasTexture;
  decalStain: THREE.CanvasTexture;
  wall: THREE.CanvasTexture;
  pillar: THREE.CanvasTexture;
  ceiling: THREE.CanvasTexture;
  books: THREE.CanvasTexture;
  wood: THREE.CanvasTexture;
  rustIron: THREE.CanvasTexture;
  rug: THREE.CanvasTexture;
  cobweb: THREE.CanvasTexture;
  paintings: THREE.CanvasTexture[];
}

function makeNormalTextureFromHeight(
  size: number,
  sampleHeight: (x: number, y: number, s: number) => number,
  strength: number,
  repeatX: number,
  repeatY: number
): THREE.CanvasTexture {
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      height[y * size + x] = sampleHeight(x, y, size);
    }
  }
  const tex = makeCanvasTexture(
    size,
    size,
    (ctx, w, h) => {
      const img = ctx.createImageData(w, h);
      const data = img.data;
      for (let y = 0; y < h; y++) {
        const yUp = (y - 1 + h) % h;
        const yDn = (y + 1) % h;
        for (let x = 0; x < w; x++) {
          const xL = (x - 1 + w) % w;
          const xR = (x + 1) % w;
          const dx = (height[y * w + xR] - height[y * w + xL]) * strength;
          const dy = (height[yDn * w + x] - height[yUp * w + x]) * strength;
          const nx = -dx;
          const ny = -dy;
          const nz = 1.0;
          const invLen = 1 / Math.hypot(nx, ny, nz);
          const idx = (y * w + x) * 4;
          data[idx] = Math.max(0, Math.min(255, Math.round((nx * invLen * 0.5 + 0.5) * 255)));
          data[idx + 1] = Math.max(0, Math.min(255, Math.round((ny * invLen * 0.5 + 0.5) * 255)));
          data[idx + 2] = Math.max(0, Math.min(255, Math.round((nz * invLen * 0.5 + 0.5) * 255)));
          data[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    },
    repeatX,
    repeatY,
    false
  );
  return tex;
}

let cached: DreamTextures | null = null;

function createMoodyPainting(variant: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    256,
    320,
    (ctx, w, h) => {
      // Aged dark obsidian/plum oil canvas base
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#0d0914');
      bg.addColorStop(0.55, '#191324');
      bg.addColorStop(1, '#08060a');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      if (variant === 0) {
        // Pale moon above shadowed gothic spires
        const moon = ctx.createRadialGradient(w * 0.5, h * 0.3, 4, w * 0.5, h * 0.3, 62);
        moon.addColorStop(0, 'rgba(235, 222, 190, 0.92)');
        moon.addColorStop(0.45, 'rgba(180, 150, 88, 0.25)');
        moon.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = moon;
        ctx.fillRect(0, 0, w, h);

        ctx.fillStyle = '#07050a';
        for (let i = 0; i < 6; i++) {
          const sx = 24 + i * 42;
          const sh = 95 + (i % 3) * 32;
          ctx.beginPath();
          ctx.moveTo(sx - 18, h);
          ctx.lineTo(sx, h - sh);
          ctx.lineTo(sx + 18, h);
          ctx.closePath();
          ctx.fill();
        }
      } else if (variant === 1) {
        // Veiled shadow standing inside a candlelit arch
        const glow = ctx.createRadialGradient(w * 0.5, h * 0.48, 8, w * 0.5, h * 0.48, 96);
        glow.addColorStop(0, 'rgba(196, 158, 82, 0.45)');
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, w, h);

        ctx.strokeStyle = 'rgba(176, 146, 82, 0.4)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(w / 2, h * 0.44, 62, Math.PI, 0);
        ctx.lineTo(w / 2 + 62, h * 0.88);
        ctx.moveTo(w / 2 - 62, h * 0.44);
        ctx.lineTo(w / 2 - 62, h * 0.88);
        ctx.stroke();

        // Dark silhouette figure
        ctx.fillStyle = '#040306';
        ctx.beginPath();
        ctx.arc(w / 2, h * 0.42, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(w / 2 - 26, h * 0.88);
        ctx.lineTo(w / 2 - 14, h * 0.48);
        ctx.lineTo(w / 2 + 14, h * 0.48);
        ctx.lineTo(w / 2 + 26, h * 0.88);
        ctx.closePath();
        ctx.fill();
      } else if (variant === 2) {
        // Solitary unblinking antique eye in darkness
        ctx.strokeStyle = 'rgba(210, 182, 118, 0.65)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(32, h / 2);
        ctx.quadraticCurveTo(w / 2, h / 2 - 62, w - 32, h / 2);
        ctx.quadraticCurveTo(w / 2, h / 2 + 62, 32, h / 2);
        ctx.stroke();

        ctx.fillStyle = '#c9a65a';
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#060409';
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f2ead8';
        ctx.beginPath();
        ctx.arc(w / 2 - 6, h / 2 - 6, 4, 0, Math.PI * 2);
        ctx.fill();
      } else if (variant === 3) {
        // Endless receding dark corridors (Backrooms/Veylune portrait)
        for (let i = 0; i < 6; i++) {
          const inset = 18 + i * 18;
          ctx.strokeStyle = `rgba(176, 148, 86, ${0.42 - i * 0.06})`;
          ctx.lineWidth = 2;
          ctx.strokeRect(inset, inset * 1.1, w - inset * 2, h - inset * 2.2);
        }
        const dot = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, 24);
        dot.addColorStop(0, 'rgba(225, 194, 115, 0.85)');
        dot.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = dot;
        ctx.fillRect(0, 0, w, h);
      } else if (variant === 4) {
        // Antique hourglass & dripping wax
        ctx.strokeStyle = 'rgba(218, 192, 134, 0.65)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(74, 72);
        ctx.lineTo(w - 74, 72);
        ctx.lineTo(w / 2 + 8, h / 2);
        ctx.lineTo(w - 74, h - 72);
        ctx.lineTo(74, h - 72);
        ctx.lineTo(w / 2 - 8, h / 2);
        ctx.closePath();
        ctx.stroke();

        ctx.fillStyle = 'rgba(196, 162, 86, 0.45)';
        ctx.beginPath();
        ctx.moveTo(88, h - 76);
        ctx.lineTo(w / 2, h - 122);
        ctx.lineTo(w - 88, h - 76);
        ctx.closePath();
        ctx.fill();
      } else {
        // Lone glowing candle on a black table
        const halo = ctx.createRadialGradient(w / 2, h * 0.44, 3, w / 2, h * 0.44, 84);
        halo.addColorStop(0, 'rgba(235, 200, 118, 0.85)');
        halo.addColorStop(0.5, 'rgba(148, 108, 44, 0.22)');
        halo.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = halo;
        ctx.fillRect(0, 0, w, h);

        ctx.fillStyle = '#ddd2bc';
        ctx.fillRect(w / 2 - 11, h * 0.5, 22, 96);
        ctx.fillStyle = '#f2e4bd';
        ctx.beginPath();
        ctx.ellipse(w / 2, h * 0.45, 7, 16, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Oil craquelure, grime & vignette
      for (let i = 0; i < 4200; i++) {
        ctx.fillStyle = `rgba(225, 212, 185, ${Math.random() * 0.045})`;
        ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
      const vig = ctx.createRadialGradient(w / 2, h / 2, 50, w / 2, h / 2, 190);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(0,0,0,0.72)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    },
    1,
    1
  );
}

export function getDreamTextures(): DreamTextures {
  if (cached) return cached;

  const floor = makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#08070b';
      ctx.fillRect(0, 0, w, h);

      const tile = 128;
      for (let y = 0; y < h; y += tile) {
        for (let x = 0; x < w; x += tile) {
          const alt = ((x + y) / tile) % 2 === 0;
          ctx.fillStyle = alt ? '#131018' : '#0d0b11';
          ctx.fillRect(x + 2, y + 2, tile - 4, tile - 4);

          const g = ctx.createRadialGradient(
            x + tile / 2,
            y + tile / 2,
            6,
            x + tile / 2,
            y + tile / 2,
            tile * 0.72
          );
          g.addColorStop(0, 'rgba(205, 190, 160, 0.045)');
          g.addColorStop(1, 'rgba(0, 0, 0, 0.42)');
          ctx.fillStyle = g;
          ctx.fillRect(x + 2, y + 2, tile - 4, tile - 4);

          ctx.strokeStyle = 'rgba(165, 136, 74, 0.14)';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x + 8, y + 8, tile - 16, tile - 16);
        }
      }

      for (let i = 0; i < 28; i++) {
        const cx = Math.random() * w;
        const cy = Math.random() * h;
        const r = 18 + Math.random() * 64;
        const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
        g.addColorStop(0, Math.random() > 0.4 ? 'rgba(0,0,0,0.44)' : 'rgba(62,48,26,0.18)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      }

      ctx.strokeStyle = 'rgba(2, 2, 4, 0.75)';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 22; i++) {
        ctx.beginPath();
        let px = Math.random() * w;
        let py = Math.random() * h;
        ctx.moveTo(px, py);
        for (let s = 0; s < 6; s++) {
          px += (Math.random() - 0.5) * 44;
          py += (Math.random() - 0.5) * 44;
          ctx.lineTo(px, py);
        }
        ctx.stroke();
      }

      for (let i = 0; i < 16000; i++) {
        const a = Math.random() * 0.08;
        ctx.fillStyle = Math.random() > 0.5 ? `rgba(215,204,182,${a})` : `rgba(0,0,0,${a * 1.5})`;
        ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
    },
    4,
    4
  );

  const floorRoughness = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#b8b8b8';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 42; i++) {
        const cx = Math.random() * w;
        const cy = Math.random() * h;
        const r = 16 + Math.random() * 52;
        const v = Math.random() > 0.45 ? 55 : 235;
        const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
        g.addColorStop(0, `rgba(${v},${v},${v},0.6)`);
        g.addColorStop(1, `rgba(${v},${v},${v},0)`);
        ctx.fillStyle = g;
        ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
    },
    4,
    4,
    false
  );

  const surfaceBump = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 16000; i++) {
        const v = 75 + Math.floor(Math.random() * 105);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
    },
    2,
    2,
    false
  );

  const wall = makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#140f1a';
      ctx.fillRect(0, 0, w, h);

      for (let x = 0; x < w; x += 32) {
        ctx.fillStyle = x % 64 === 0 ? 'rgba(205, 182, 130, 0.035)' : 'rgba(0, 0, 0, 0.25)';
        ctx.fillRect(x, 0, 16, h);
      }

      ctx.fillStyle = '#0c0910';
      ctx.fillRect(0, h * 0.72, w, h * 0.28);
      ctx.strokeStyle = 'rgba(155, 126, 68, 0.24)';
      ctx.lineWidth = 3;
      ctx.strokeRect(16, h * 0.76, w / 2 - 32, h * 0.18);
      ctx.strokeRect(w / 2 + 16, h * 0.76, w / 2 - 32, h * 0.18);

      ctx.fillStyle = '#1b1521';
      ctx.fillRect(0, h * 0.7, w, 10);
      ctx.fillStyle = 'rgba(176, 146, 82, 0.34)';
      ctx.fillRect(0, h * 0.7, w, 2);

      for (let i = 0; i < 24; i++) {
        const cx = Math.random() * w;
        const cy = Math.random() * h * 0.72;
        const r = 18 + Math.random() * 54;
        const g = ctx.createRadialGradient(cx, cy, 3, cx, cy, r);
        g.addColorStop(0, i % 3 === 0 ? 'rgba(58, 45, 24, 0.26)' : 'rgba(4, 3, 6, 0.45)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      }

      ctx.strokeStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 14; i++) {
        ctx.beginPath();
        let px = Math.random() * w;
        let py = Math.random() * h * 0.7;
        ctx.moveTo(px, py);
        for (let s = 0; s < 5; s++) {
          px += (Math.random() - 0.5) * 35;
          py += Math.random() * 28;
          ctx.lineTo(px, py);
        }
        ctx.stroke();
      }

      const topShadow = ctx.createLinearGradient(0, 0, 0, 120);
      topShadow.addColorStop(0, 'rgba(0,0,0,0.78)');
      topShadow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = topShadow;
      ctx.fillRect(0, 0, w, 120);

      for (let i = 0; i < 12000; i++) {
        ctx.fillStyle = `rgba(225, 214, 190, ${Math.random() * 0.035})`;
        ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
    },
    1,
    1
  );

  const pillar = makeCanvasTexture(
    256,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#131018';
      ctx.fillRect(0, 0, w, h);

      for (let x = 0; x < w; x += 16) {
        const g = ctx.createLinearGradient(x, 0, x + 16, 0);
        g.addColorStop(0, 'rgba(0,0,0,0.5)');
        g.addColorStop(0.5, 'rgba(218,198,155,0.09)');
        g.addColorStop(1, 'rgba(0,0,0,0.5)');
        ctx.fillStyle = g;
        ctx.fillRect(x, 0, 16, h);
      }

      const damp = ctx.createLinearGradient(0, h - 180, 0, h);
      damp.addColorStop(0, 'rgba(0,0,0,0)');
      damp.addColorStop(1, 'rgba(4,3,6,0.78)');
      ctx.fillStyle = damp;
      ctx.fillRect(0, h - 180, w, 180);

      ctx.fillStyle = 'rgba(168, 136, 72, 0.36)';
      ctx.fillRect(0, 42, w, 9);
      ctx.fillRect(0, h - 58, w, 11);

      for (let i = 0; i < 8000; i++) {
        ctx.fillStyle =
          Math.random() > 0.5
            ? `rgba(220,210,188,${Math.random() * 0.05})`
            : `rgba(0,0,0,${Math.random() * 0.14})`;
        ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
    },
    1,
    1
  );

  const ceiling = makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#060509';
      ctx.fillRect(0, 0, w, h);
      const step = 128;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          ctx.fillStyle = '#0e0b13';
          ctx.fillRect(x + 8, y + 8, step - 16, step - 16);
          ctx.strokeStyle = 'rgba(160, 132, 74, 0.13)';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 8, y + 8, step - 16, step - 16);
        }
      }
      for (let i = 0; i < 18; i++) {
        const cx = Math.random() * w;
        const cy = Math.random() * h;
        const r = 24 + Math.random() * 58;
        const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
        g.addColorStop(0, 'rgba(38, 28, 16, 0.35)');
        g.addColorStop(1, 'rgba(38, 28, 16, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
    },
    2,
    2
  );

  // Clean, non-shimmering 5-row x 10-col bookshelf texture strictly in black, plum, ochre & ivory
  const books = makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#07060a';
      ctx.fillRect(0, 0, w, h);

      const palette = [
        '#191620',
        '#2b1d38',
        '#8c733d',
        '#cfc4ae',
        '#110f16',
        '#3a284a',
        '#6b5832',
        '#221d28',
      ];
      const rows = 5;
      const rowH = h / rows;

      for (let r = 0; r < rows; r++) {
        const yTop = r * rowH;
        const yBottom = (r + 1) * rowH - 12;

        const back = ctx.createLinearGradient(0, yTop, 0, yBottom);
        back.addColorStop(0, '#040306');
        back.addColorStop(1, '#120f17');
        ctx.fillStyle = back;
        ctx.fillRect(0, yTop, w, rowH - 12);

        // Sturdy dark wooden shelf plank at bottom of each row
        ctx.fillStyle = '#1b1520';
        ctx.fillRect(0, yBottom, w, 12);
        ctx.fillStyle = 'rgba(170, 138, 74, 0.25)';
        ctx.fillRect(0, yBottom, w, 3);

        const cols = 10;
        const colW = w / cols;
        for (let c = 0; c < cols; c++) {
          const idx = r * 17 + c * 7 + 3;
          const x = c * colW + 4;
          const bw = colW - 8;
          const bh = (rowH - 16) * (0.68 + ((idx * 19) % 20) / 100);

          ctx.fillStyle = palette[idx % palette.length];
          ctx.fillRect(x, yBottom - bh, bw, bh);

          ctx.fillStyle = 'rgba(0,0,0,0.42)';
          ctx.fillRect(x + bw - 4, yBottom - bh, 4, bh);

          // Wider anti-flicker gold spine bands
          ctx.fillStyle = 'rgba(192, 162, 96, 0.45)';
          ctx.fillRect(x + 4, yBottom - bh + 12, bw - 10, 4);
          ctx.fillRect(x + 4, yBottom - 20, bw - 10, 3);
        }
      }
    },
    1,
    1
  );

  const wood = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#151118';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 2) {
        ctx.fillStyle = `rgba(52, 42, 56, ${0.15 + Math.sin(y * 0.16) * 0.09})`;
        ctx.fillRect(0, y, w, 2);
      }
      ctx.strokeStyle = 'rgba(165, 138, 92, 0.14)';
      for (let i = 0; i < 32; i++) {
        ctx.beginPath();
        const x = Math.random() * w;
        const y = Math.random() * h;
        ctx.moveTo(x, y);
        ctx.lineTo(x + (Math.random() - 0.5) * 48, y + (Math.random() - 0.5) * 9);
        ctx.stroke();
      }
    },
    1,
    1
  );

  const rustIron = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#121116';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 48; i++) {
        const cx = Math.random() * w;
        const cy = Math.random() * h;
        const r = 8 + Math.random() * 28;
        const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
        g.addColorStop(0, Math.random() > 0.4 ? 'rgba(92, 66, 30, 0.36)' : 'rgba(28, 22, 34, 0.45)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
      for (let i = 0; i < 5000; i++) {
        ctx.fillStyle = `rgba(170, 145, 95, ${Math.random() * 0.08})`;
        ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
    },
    1,
    1
  );

  const rug = makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#1d1228';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = '#91763d';
      ctx.lineWidth = 12;
      ctx.strokeRect(20, 20, w - 40, h - 40);
      ctx.strokeStyle = '#0c0811';
      ctx.lineWidth = 10;
      ctx.strokeRect(42, 42, w - 84, h - 84);
      ctx.strokeStyle = 'rgba(220, 208, 184, 0.28)';
      ctx.lineWidth = 2;
      ctx.strokeRect(60, 60, w - 120, h - 120);

      ctx.fillStyle = '#130b1b';
      ctx.beginPath();
      ctx.moveTo(w / 2, 110);
      ctx.lineTo(w - 110, h / 2);
      ctx.lineTo(w / 2, h - 110);
      ctx.lineTo(110, h / 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(166, 138, 76, 0.45)';
      ctx.lineWidth = 3;
      ctx.stroke();

      for (let i = 0; i < 14000; i++) {
        const a = Math.random() * 0.12;
        ctx.fillStyle = Math.random() > 0.5 ? `rgba(218,205,180,${a})` : `rgba(0,0,0,${a * 1.4})`;
        ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
    },
    1,
    1
  );

  const cobweb = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(225, 218, 204, 0.34)';
      ctx.lineWidth = 1.2;
      const rays = 8;
      for (let i = 0; i <= rays; i++) {
        const angle = (i / rays) * (Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(angle) * w, Math.sin(angle) * h);
        ctx.stroke();
      }
      for (let r = 28; r < w * 0.92; r += 26) {
        ctx.beginPath();
        for (let i = 0; i <= rays; i++) {
          const angle = (i / rays) * (Math.PI / 2);
          const sag = r * (0.94 + Math.sin(i * 1.9) * 0.04);
          const x = Math.cos(angle) * sag;
          const y = Math.sin(angle) * sag;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    },
    1,
    1
  );

  const paintings = [0, 1, 2, 3, 4, 5].map((v) => createMoodyPainting(v));

  const stoneNormal = makeNormalTextureFromHeight(
    128,
    (x, y, s) => {
      const tileSize = s / 4;
      const gx = x % tileSize;
      const gy = y % tileSize;
      const seam = gx < 2 || gy < 2 ? -0.45 : 0;
      const grain = Math.sin(x * 0.7 + y * 0.4) * 0.14 + Math.cos(x * 1.9 - y * 1.3) * 0.08;
      return seam + grain;
    },
    2.2,
    4,
    4
  );

  const woodNormal = makeNormalTextureFromHeight(
    128,
    (x, y) => {
      const plank = x % 32 < 2 ? -0.38 : 0;
      const rings = Math.sin(x * 0.55 + Math.sin(y * 0.09) * 2.2) * 0.16;
      return plank + rings;
    },
    1.85,
    2,
    2
  );

  const woodRoughness = makeCanvasTexture(
    128,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#8d8d8d';
      ctx.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 32) {
        ctx.fillStyle = x % 64 === 0 ? '#767676' : '#a4a4a4';
        ctx.fillRect(x + 2, 0, 28, h);
      }
      for (let i = 0; i < 650; i++) {
        const y = Math.random() * h;
        const x = Math.random() * w;
        const v = 90 + Math.floor(Math.random() * 95);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 12);
      }
    },
    2,
    2,
    false
  );

  const decalStain = makeCanvasTexture(
    128,
    128,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const grad = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w * 0.48);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
      grad.addColorStop(0.55, 'rgba(215, 215, 215, 0.34)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      // Fine crack/drip veins
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 1.4;
      for (let b = 0; b < 5; b++) {
        ctx.beginPath();
        let px = w / 2;
        let py = h / 2;
        ctx.moveTo(px, py);
        const baseA = (b / 5) * Math.PI * 2 + 0.4;
        for (let s = 1; s <= 4; s++) {
          px += Math.cos(baseA + Math.sin(s * 2.1 + b) * 0.45) * 11;
          py += Math.sin(baseA + Math.sin(s * 2.1 + b) * 0.45) * 11;
          ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
    },
    1,
    1
  );

  cached = {
    floor,
    floorRoughness,
    surfaceBump,
    stoneNormal,
    woodNormal,
    woodRoughness,
    decalStain,
    wall,
    pillar,
    ceiling,
    books,
    wood,
    rustIron,
    rug,
    cobweb,
    paintings,
  };
  return cached;
}