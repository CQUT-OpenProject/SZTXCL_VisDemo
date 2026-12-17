import type { CropRect, LayerItem, Point, ProcessAlgorithm, ProcessStats } from '../types/editor';

export function createDemoCanvas(width = 1080, height = 780): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Sky
  const skyGrad = ctx.createLinearGradient(0, 0, 0, height * 0.68);
  skyGrad.addColorStop(0, '#9ECBF8');
  skyGrad.addColorStop(1, '#CFE5FC');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, width, height * 0.68);

  // Sun
  ctx.fillStyle = '#FFE082';
  ctx.beginPath();
  ctx.arc(width * 0.82, height * 0.19, 64, 0, Math.PI * 2);
  ctx.fill();

  // Distant Mountains
  ctx.fillStyle = '#8FB8DE';
  ctx.beginPath();
  ctx.moveTo(0, height * 0.68);
  ctx.lineTo(width * 0.24, height * 0.36);
  ctx.lineTo(width * 0.46, height * 0.61);
  ctx.lineTo(width * 0.71, height * 0.33);
  ctx.lineTo(width, height * 0.68);
  ctx.closePath();
  ctx.fill();

  // Grass
  const grassGrad = ctx.createLinearGradient(0, height * 0.66, 0, height);
  grassGrad.addColorStop(0, '#9CCC65');
  grassGrad.addColorStop(1, '#7CB342');
  ctx.fillStyle = grassGrad;
  ctx.fillRect(0, height * 0.66, width, height * 0.34);

  // Foreground House Subject
  const hx = width * 0.34;
  const hy = height * 0.39;
  const hw = width * 0.32;
  const hh = height * 0.41;

  ctx.fillStyle = '#FFF8E1';
  ctx.strokeStyle = '#5D4037';
  ctx.lineWidth = 5;
  roundRect(ctx, hx, hy, hw, hh, 18);
  ctx.fill();
  ctx.stroke();

  // Roof
  ctx.fillStyle = '#D84315';
  ctx.beginPath();
  ctx.moveTo(hx - 36, hy + 18);
  ctx.lineTo(hx + hw / 2, hy - 148);
  ctx.lineTo(hx + hw + 36, hy + 18);
  ctx.closePath();
  ctx.fill();

  // Door
  ctx.fillStyle = '#6D4C41';
  roundRect(ctx, hx + hw * 0.35, hy + hh * 0.48, hw * 0.3, hh * 0.52, 10);
  ctx.fill();

  // Windows
  ctx.fillStyle = '#64B5F6';
  roundRect(ctx, hx + hw * 0.11, hy + hh * 0.16, hw * 0.2, hw * 0.2, 8);
  ctx.fill();
  roundRect(ctx, hx + hw * 0.69, hy + hh * 0.16, hw * 0.2, hw * 0.2, 8);
  ctx.fill();

  return canvas;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export interface ProcessOptions {
  algorithm: ProcessAlgorithm;
  threshold: number; // 0..100
  maskOpacity: number; // 0..100
  transparentBg: boolean;
  accentHex: string;
}

export function runImageProcessing(
  source: HTMLCanvasElement,
  options: ProcessOptions
): { canvas: HTMLCanvasElement; stats: ProcessStats } {
  const start = performance.now();
  const { width, height } = source;
  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const ctx = out.getContext('2d', { willReadFrequently: true })!;
  const srcCtx = source.getContext('2d', { willReadFrequently: true })!;
  const srcData = srcCtx.getImageData(0, 0, width, height);

  let summary = '';

  if (options.algorithm === 'segment') {
    const { mask, minX, minY, maxX, maxY, fgRatio } = computeSubjectMask(
      srcData,
      options.threshold
    );
    const outImg = ctx.createImageData(width, height);
    const d = srcData.data;
    const o = outImg.data;
    const [ar, ag, ab] = hexToRgb(options.accentHex);
    const alphaBlend = (options.maskOpacity / 100) * 0.45;

    for (let i = 0; i < mask.length; i++) {
      const p = i * 4;
      const m = mask[i]; // 0..1
      if (options.transparentBg) {
        o[p] = d[p];
        o[p + 1] = d[p + 1];
        o[p + 2] = d[p + 2];
        o[p + 3] = Math.round(d[p + 3] * m);
      } else {
        if (m > 0.35) {
          o[p] = Math.round(d[p] * (1 - alphaBlend * 0.4) + ar * (alphaBlend * 0.4));
          o[p + 1] = Math.round(d[p + 1] * (1 - alphaBlend * 0.4) + ag * (alphaBlend * 0.4));
          o[p + 2] = Math.round(d[p + 2] * (1 - alphaBlend * 0.4) + ab * (alphaBlend * 0.4));
          o[p + 3] = 255;
        } else {
          // Desaturate background slightly for crisp foreground separation
          const gray = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
          const dim = 0.55 + 0.45 * (1 - options.maskOpacity / 100);
          o[p] = Math.round((d[p] * 0.5 + gray * 0.5) * dim);
          o[p + 1] = Math.round((d[p + 1] * 0.5 + gray * 0.5) * dim);
          o[p + 2] = Math.round((d[p + 2] * 0.5 + gray * 0.5) * dim);
          o[p + 3] = 255;
        }
      }
    }
    ctx.putImageData(outImg, 0, 0);

    if (!options.transparentBg && maxX > minX && maxY > minY) {
      ctx.save();
      ctx.strokeStyle = options.accentHex;
      ctx.lineWidth = Math.max(3, Math.round(width / 260));
      ctx.setLineDash([12, 8]);
      ctx.strokeRect(minX, minY, maxX - minX, maxY - minY);
      ctx.setLineDash([]);
      const corners: [number, number][] = [
        [minX, minY],
        [maxX, minY],
        [minX, maxY],
        [maxX, maxY],
      ];
      for (const [cx, cy] of corners) {
        ctx.fillStyle = options.accentHex;
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(6, width / 140), 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.restore();
    }

    const conf = Math.min(99.2, Math.max(76.5, 86 + fgRatio * 28)).toFixed(1);
    summary = `主体分割 · 置信度 ${conf}%`;
  } else if (options.algorithm === 'edge') {
    const outImg = runSobelEdge(srcData, options.threshold, options.accentHex, options.maskOpacity);
    ctx.putImageData(outImg, 0, 0);
    summary = `边缘检测 (Sobel) · 阈值 ${options.threshold}%`;
  } else if (options.algorithm === 'detect') {
    ctx.drawImage(source, 0, 0);
    const boxes = runSaliencyDetection(srcData, options.threshold);
    ctx.save();
    const lw = Math.max(3, Math.round(width / 260));
    ctx.lineWidth = lw;
    ctx.font = `bold ${Math.max(16, Math.round(width / 48))}px "Microsoft YaHei", sans-serif`;
    boxes.forEach((b, idx) => {
      const color = idx === 0 ? options.accentHex : '#FB8C00';
      ctx.strokeStyle = color;
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      const tag = `${b.label} ${b.confidence}%`;
      const tw = ctx.measureText(tag).width + 18;
      const th = Math.max(26, Math.round(width / 34));
      const ty = Math.max(0, b.y - th);
      ctx.fillStyle = color;
      ctx.fillRect(b.x, ty, tw, th);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(tag, b.x + 9, ty + th * 0.72);
    });
    ctx.restore();
    summary = `目标识别 · 检测到 ${boxes.length} 个显著区域`;
  } else {
    ctx.drawImage(source, 0, 0);
    const pts = runCornerFeatures(srcData, options.threshold);
    ctx.save();
    ctx.strokeStyle = options.accentHex;
    ctx.lineWidth = Math.max(2, Math.round(width / 420));
    // Draw lightweight geometric descriptor links between nearest feature points
    for (let i = 0; i < Math.min(pts.length, 24); i++) {
      const a = pts[i];
      let bestDist = Infinity;
      let best: Point | null = null;
      for (let j = i + 1; j < Math.min(pts.length, 24); j++) {
        const b = pts[j];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (dist > 35 && dist < bestDist && dist < width * 0.25) {
          bestDist = dist;
          best = b;
        }
      }
      if (best) {
        ctx.globalAlpha = 0.45;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(best.x, best.y);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    const r = Math.max(5, Math.round(width / 160));
    for (const p of pts) {
      ctx.fillStyle = '#FFCA28';
      ctx.strokeStyle = options.accentHex;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
    summary = `特征匹配 · 提取 ${pts.length} 个关键角点`;
  }

  const elapsedMs = Math.max(1, Math.round(performance.now() - start));
  return {
    canvas: out,
    stats: {
      algorithm: options.algorithm,
      summary: `${summary} · 耗时 ${elapsedMs}ms`,
      elapsedMs,
    },
  };
}

function computeSubjectMask(src: ImageData, feather: number) {
  const { width, height, data } = src;
  // Sample border colors (top, left, right, bottom strips)
  const samples: [number, number, number][] = [];
  const step = Math.max(2, Math.floor(Math.min(width, height) / 40));
  for (let x = 0; x < width; x += step) {
    const pTop = x * 4;
    samples.push([data[pTop], data[pTop + 1], data[pTop + 2]]);
    const pBot = ((height - 1) * width + x) * 4;
    samples.push([data[pBot], data[pBot + 1], data[pBot + 2]]);
  }
  for (let y = 0; y < height; y += step) {
    const pL = y * width * 4;
    samples.push([data[pL], data[pL + 1], data[pL + 2]]);
    const pR = (y * width + (width - 1)) * 4;
    samples.push([data[pR], data[pR + 1], data[pR + 2]]);
  }

  // Quantize border samples into up to 8 dominant background prototypes
  const bgPrototypes: [number, number, number][] = [];
  const protoThreshSq = 48 * 48;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    let isClose = false;
    for (let j = 0; j < bgPrototypes.length; j++) {
      const p = bgPrototypes[j];
      const dr = p[0] - s[0];
      const dg = p[1] - s[1];
      const db = p[2] - s[2];
      if (dr * dr + dg * dg + db * db < protoThreshSq) {
        isClose = true;
        break;
      }
    }
    if (!isClose && bgPrototypes.length < 8) {
      bgPrototypes.push(s);
    }
  }

  const mask = new Float32Array(width * height);
  const cutoff = 28 + (100 - feather) * 0.85;
  const invSoftRange = 1 / (18 + feather * 0.35);
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  let fgCount = 0;
  const protoCount = bgPrototypes.length;
  const invW = 2 / width;
  const invH = 2 / height;

  for (let y = 0; y < height; y++) {
    const ny = y * invH - 1;
    const ny2 = ny * ny;
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      const nx = x * invW - 1;
      const radial = Math.sqrt(nx * nx + ny2);
      const centerBoost = radial < 1.388 ? (1 - radial * 0.72) * 20 : 0;
      const idx = rowOffset + x;
      const p = idx * 4;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];

      let minDistSq = 999999;
      for (let k = 0; k < protoCount; k++) {
        const bg = bgPrototypes[k];
        const dr = r - bg[0];
        const dg = g - bg[1];
        const db = b - bg[2];
        const dSq = dr * dr + dg * dg + db * db;
        if (dSq < minDistSq) minDistSq = dSq;
      }

      const score = Math.sqrt(minDistSq) + centerBoost;
      let m = (score - cutoff) * invSoftRange;
      if (m < 0) m = 0;
      else if (m > 1) m = 1;
      mask[idx] = m;
      if (m > 0.55) {
        fgCount++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  return {
    mask,
    minX,
    minY,
    maxX,
    maxY,
    fgRatio: fgCount / (width * height),
  };
}

function runSobelEdge(
  src: ImageData,
  thresholdPct: number,
  accentHex: string,
  blendPct: number
): ImageData {
  const { width, height, data } = src;
  const gray = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const p = i * 4;
    gray[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  }

  const out = new ImageData(width, height);
  const o = out.data;
  const thresh = (100 - thresholdPct) * 1.9 + 18;
  const threshSq = thresh * thresh;
  const [ar, ag, ab] = hexToRgb(accentHex);
  const bgKeep = ((100 - blendPct) / 100) * 0.3;

  for (let y = 1; y < height - 1; y++) {
    const rowOffset = y * width;
    for (let x = 1; x < width - 1; x++) {
      const i = rowOffset + x;
      const gx =
        -gray[i - width - 1] +
        gray[i - width + 1] -
        2 * gray[i - 1] +
        2 * gray[i + 1] -
        gray[i + width - 1] +
        gray[i + width + 1];
      const gy =
        -gray[i - width - 1] -
        2 * gray[i - width] -
        gray[i - width + 1] +
        gray[i + width - 1] +
        2 * gray[i + width] +
        gray[i + width + 1];
      const magSq = gx * gx + gy * gy;
      const p = i * 4;
      if (magSq > threshSq) {
        const mag = Math.sqrt(magSq);
        const strength = Math.min(1, (mag - thresh) / 160);
        o[p] = Math.round(ar * 0.35 + 165.75 * strength);
        o[p + 1] = Math.round(ag * 0.35 + 165.75 * strength);
        o[p + 2] = Math.round(ab * 0.35 + 165.75 * strength);
        o[p + 3] = 255;
      } else {
        o[p] = Math.round(data[p] * bgKeep + 18);
        o[p + 1] = Math.round(data[p + 1] * bgKeep + 18);
        o[p + 2] = Math.round(data[p + 2] * bgKeep + 24);
        o[p + 3] = 255;
      }
    }
  }
  return out;
}

function runSaliencyDetection(src: ImageData, sensitivity: number) {
  const { width, height, data } = src;
  const cols = 32;
  const rows = 24;
  const cellW = width / cols;
  const cellH = height / rows;
  const grid = new Uint8Array(cols * rows);

  // Average color
  let avgR = 0;
  let avgG = 0;
  let avgB = 0;
  let count = 0;
  for (let i = 0; i < data.length; i += 16) {
    avgR += data[i];
    avgG += data[i + 1];
    avgB += data[i + 2];
    count++;
  }
  avgR /= count;
  avgG /= count;
  avgB /= count;

  const cutoff = 38 + (100 - sensitivity) * 0.65;
  for (let ry = 0; ry < rows; ry++) {
    for (let rx = 0; rx < cols; rx++) {
      const cx = Math.min(width - 1, Math.floor((rx + 0.5) * cellW));
      const cy = Math.min(height - 1, Math.floor((ry + 0.5) * cellH));
      const p = (cy * width + cx) * 4;
      const dist = Math.hypot(data[p] - avgR, data[p + 1] - avgG, data[p + 2] - avgB);
      if (dist > cutoff) {
        grid[ry * cols + rx] = 1;
      }
    }
  }

  // Connected components on 32x24 grid
  const visited = new Uint8Array(cols * rows);
  const boxes: { x: number; y: number; w: number; h: number; area: number }[] = [];
  for (let ry = 0; ry < rows; ry++) {
    for (let rx = 0; rx < cols; rx++) {
      const idx = ry * cols + rx;
      if (!grid[idx] || visited[idx]) continue;
      const queue = [[rx, ry]];
      visited[idx] = 1;
      let minX = rx;
      let maxX = rx;
      let minY = ry;
      let maxY = ry;
      let cells = 0;
      while (queue.length > 0) {
        const [x, y] = queue.pop()!;
        cells++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        const dirs = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ];
        for (const [dx, dy] of dirs) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && nx < cols && ny >= 0 && ny < rows) {
            const ni = ny * cols + nx;
            if (grid[ni] && !visited[ni]) {
              visited[ni] = 1;
              queue.push([nx, ny]);
            }
          }
        }
      }
      if (cells >= 3) {
        boxes.push({
          x: Math.round(minX * cellW),
          y: Math.round(minY * cellH),
          w: Math.round((maxX - minX + 1) * cellW),
          h: Math.round((maxY - minY + 1) * cellH),
          area: cells,
        });
      }
    }
  }

  boxes.sort((a, b) => b.area - a.area);
  return boxes.slice(0, 4).map((b, i) => ({
    x: b.x,
    y: b.y,
    w: b.w,
    h: b.h,
    label: i === 0 ? '主要目标' : `显著区域 #${i + 1}`,
    confidence: Math.min(98, Math.round(78 + Math.min(20, b.area * 0.7))),
  }));
}

function runCornerFeatures(src: ImageData, sensitivity: number): Point[] {
  const { width, height, data } = src;
  const step = Math.max(10, Math.floor(Math.min(width, height) / 48));
  const candidates: { x: number; y: number; score: number }[] = [];

  const lum = (x: number, y: number) => {
    const p = (y * width + x) * 4;
    return 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  };

  for (let y = step; y < height - step; y += step) {
    for (let x = step; x < width - step; x += step) {
      const ix = lum(x + 2, y) - lum(x - 2, y);
      const iy = lum(x, y + 2) - lum(x, y - 2);
      const ix2 = lum(x + 2, y + 2) - lum(x - 2, y - 2);
      const iy2 = lum(x - 2, y + 2) - lum(x + 2, y - 2);
      const score = Math.min(Math.abs(ix) + Math.abs(iy), Math.abs(ix2) + Math.abs(iy2));
      if (score > 24 + (100 - sensitivity) * 0.7) {
        candidates.push({ x, y, score });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const picked: Point[] = [];
  const minSpacing = Math.max(24, Math.min(width, height) / 22);
  for (const c of candidates) {
    if (picked.length >= 36) break;
    if (picked.every((p) => Math.hypot(p.x - c.x, p.y - c.y) >= minSpacing)) {
      picked.push({ x: c.x, y: c.y });
    }
  }
  return picked;
}

export function renderLayersToCanvas(
  ctx: CanvasRenderingContext2D,
  baseCanvas: HTMLCanvasElement,
  layers: LayerItem[]
): void {
  ctx.clearRect(0, 0, baseCanvas.width, baseCanvas.height);
  ctx.drawImage(baseCanvas, 0, 0);

  for (const layer of layers) {
    if (layer.kind === 'mosaic-rect') {
      applyPixelMosaicRect(ctx, layer.x, layer.y, layer.w, layer.h, layer.pixelSize);
    } else if (layer.kind === 'mosaic-brush') {
      applyPixelMosaicBrush(ctx, layer.points, layer.brushSize, layer.pixelSize);
    } else if (layer.kind === 'blur-rect') {
      applyBlurRect(ctx, layer.x, layer.y, layer.w, layer.h, layer.blurRadius);
    } else if (layer.kind === 'blur-brush') {
      applyBlurBrush(ctx, layer.points, layer.brushSize, layer.blurRadius);
    } else if (layer.kind === 'rect') {
      ctx.save();
      ctx.strokeStyle = layer.color;
      ctx.lineWidth = layer.strokeWidth;
      ctx.lineJoin = 'round';
      ctx.strokeRect(layer.x, layer.y, layer.w, layer.h);
      ctx.restore();
    } else if (layer.kind === 'arrow') {
      drawArrow(ctx, layer.x1, layer.y1, layer.x2, layer.y2, layer.color, layer.strokeWidth);
    } else if (layer.kind === 'text') {
      drawTextAnnotation(
        ctx,
        layer.x,
        layer.y,
        layer.text,
        layer.color,
        layer.fontSize,
        layer.withBackground
      );
    } else if (layer.kind === 'pen') {
      drawPenStroke(ctx, layer.points, layer.color, layer.strokeWidth, layer.penStyle);
    }
  }
}

export function applyPixelMosaicRect(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  pixelSize: number
): void {
  const x = Math.max(0, Math.floor(Math.min(rx, rx + rw)));
  const y = Math.max(0, Math.floor(Math.min(ry, ry + rh)));
  const w = Math.min(ctx.canvas.width - x, Math.ceil(Math.abs(rw)));
  const h = Math.min(ctx.canvas.height - y, Math.ceil(Math.abs(rh)));
  if (w < 2 || h < 2) return;

  const size = Math.max(6, Math.round(pixelSize));
  const img = ctx.getImageData(x, y, w, h);
  const d = img.data;

  for (let by = 0; by < h; by += size) {
    for (let bx = 0; bx < w; bx += size) {
      const bw = Math.min(size, w - bx);
      const bh = Math.min(size, h - by);
      const sx = bx + Math.floor(bw / 2);
      const sy = by + Math.floor(bh / 2);
      const sp = (sy * w + sx) * 4;
      ctx.fillStyle = `rgb(${d[sp]}, ${d[sp + 1]}, ${d[sp + 2]})`;
      ctx.fillRect(x + bx, y + by, bw, bh);
    }
  }
}

export function applyPixelMosaicBrush(
  ctx: CanvasRenderingContext2D,
  points: Point[],
  brushSize: number,
  pixelSize: number
): void {
  if (points.length === 0) return;
  const r = Math.max(8, brushSize / 2);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x - r < minX) minX = p.x - r;
    if (p.y - r < minY) minY = p.y - r;
    if (p.x + r > maxX) maxX = p.x + r;
    if (p.y + r > maxY) maxY = p.y + r;
  }
  const x = Math.max(0, Math.floor(minX));
  const y = Math.max(0, Math.floor(minY));
  const w = Math.min(ctx.canvas.width - x, Math.ceil(maxX - x));
  const h = Math.min(ctx.canvas.height - y, Math.ceil(maxY - y));
  if (w < 2 || h < 2) return;

  // Render pixelated patch to offscreen canvas, then clip with brush path
  const patch = document.createElement('canvas');
  patch.width = w;
  patch.height = h;
  const pCtx = patch.getContext('2d')!;
  pCtx.drawImage(ctx.canvas, x, y, w, h, 0, 0, w, h);
  applyPixelMosaicRect(pCtx, 0, 0, w, h, pixelSize);

  ctx.save();
  ctx.beginPath();
  if (points.length === 1) {
    ctx.arc(points[0].x, points[0].y, r, 0, Math.PI * 2);
    ctx.clip();
  } else {
    // Use offscreen mask for thick stroke clipping
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = w;
    maskCanvas.height = h;
    const mCtx = maskCanvas.getContext('2d')!;
    mCtx.lineCap = 'round';
    mCtx.lineJoin = 'round';
    mCtx.lineWidth = brushSize;
    mCtx.strokeStyle = '#000';
    mCtx.beginPath();
    mCtx.moveTo(points[0].x - x, points[0].y - y);
    for (let i = 1; i < points.length; i++) {
      mCtx.lineTo(points[i].x - x, points[i].y - y);
    }
    mCtx.stroke();
    mCtx.globalCompositeOperation = 'source-in';
    mCtx.drawImage(patch, 0, 0);
    ctx.drawImage(maskCanvas, x, y);
    ctx.restore();
    return;
  }
  ctx.drawImage(patch, x, y);
  ctx.restore();
}

export function applyBlurRect(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  radius: number
): void {
  const x = Math.max(0, Math.floor(Math.min(rx, rx + rw)));
  const y = Math.max(0, Math.floor(Math.min(ry, ry + rh)));
  const w = Math.min(ctx.canvas.width - x, Math.ceil(Math.abs(rw)));
  const h = Math.min(ctx.canvas.height - y, Math.ceil(Math.abs(rh)));
  if (w < 2 || h < 2) return;

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.filter = `blur(${Math.max(4, radius)}px)`;
  ctx.drawImage(ctx.canvas, 0, 0);
  ctx.restore();
}

export function applyBlurBrush(
  ctx: CanvasRenderingContext2D,
  points: Point[],
  brushSize: number,
  radius: number
): void {
  if (points.length === 0) return;
  const r = Math.max(8, brushSize / 2);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x - r < minX) minX = p.x - r;
    if (p.y - r < minY) minY = p.y - r;
    if (p.x + r > maxX) maxX = p.x + r;
    if (p.y + r > maxY) maxY = p.y + r;
  }
  const pad = Math.ceil(radius * 2);
  const x = Math.max(0, Math.floor(minX) - pad);
  const y = Math.max(0, Math.floor(minY) - pad);
  const w = Math.min(ctx.canvas.width - x, Math.ceil(maxX - x) + pad);
  const h = Math.min(ctx.canvas.height - y, Math.ceil(maxY - y) + pad);
  if (w < 2 || h < 2) return;

  const blurred = document.createElement('canvas');
  blurred.width = w;
  blurred.height = h;
  const bCtx = blurred.getContext('2d')!;
  bCtx.filter = `blur(${Math.max(4, radius)}px)`;
  bCtx.drawImage(ctx.canvas, x, y, w, h, 0, 0, w, h);

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = w;
  maskCanvas.height = h;
  const mCtx = maskCanvas.getContext('2d')!;
  mCtx.fillStyle = '#000';
  mCtx.strokeStyle = '#000';
  mCtx.lineCap = 'round';
  mCtx.lineJoin = 'round';
  mCtx.lineWidth = brushSize;

  if (points.length === 1) {
    mCtx.beginPath();
    mCtx.arc(points[0].x - x, points[0].y - y, r, 0, Math.PI * 2);
    mCtx.fill();
  } else {
    mCtx.beginPath();
    mCtx.moveTo(points[0].x - x, points[0].y - y);
    for (let i = 1; i < points.length; i++) {
      mCtx.lineTo(points[i].x - x, points[i].y - y);
    }
    mCtx.stroke();
  }

  mCtx.globalCompositeOperation = 'source-in';
  mCtx.drawImage(blurred, 0, 0);
  ctx.drawImage(maskCanvas, x, y);
}

export function drawArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  strokeWidth: number
): void {
  const headLen = Math.max(16, strokeWidth * 4.2);
  const angle = Math.atan2(y2 - y1, x2 - x1);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = strokeWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(
    x2 - headLen * Math.cos(angle - Math.PI / 6),
    y2 - headLen * Math.sin(angle - Math.PI / 6)
  );
  ctx.moveTo(x2, y2);
  ctx.lineTo(
    x2 - headLen * Math.cos(angle + Math.PI / 6),
    y2 - headLen * Math.sin(angle + Math.PI / 6)
  );
  ctx.stroke();
  ctx.restore();
}

export function drawPenStroke(
  ctx: CanvasRenderingContext2D,
  points: Point[],
  color: string,
  strokeWidth: number,
  penStyle: 'ballpoint' | 'highlighter' | 'dashed'
): void {
  if (points.length === 0) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = penStyle === 'highlighter' ? strokeWidth * 2.8 : strokeWidth;
  ctx.globalAlpha = penStyle === 'highlighter' ? 0.42 : 1;
  if (penStyle === 'dashed') {
    ctx.setLineDash([strokeWidth * 2.6, strokeWidth * 2]);
  }
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) {
    const midX = (points[i - 1].x + points[i].x) / 2;
    const midY = (points[i - 1].y + points[i].y) / 2;
    ctx.quadraticCurveTo(points[i - 1].x, points[i - 1].y, midX, midY);
  }
  const last = points[points.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
  ctx.restore();
}

export function drawTextAnnotation(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  color: string,
  fontSize: number,
  withBackground: boolean
): void {
  const lines = text.split(/\r?\n/).filter((line) => line.length > 0);
  if (lines.length === 0) return;

  ctx.save();
  ctx.font = `bold ${fontSize}px "Microsoft YaHei", "PingFang SC", sans-serif`;
  ctx.textBaseline = 'top';
  const lineHeight = Math.round(fontSize * 1.32);
  let maxWidth = 0;
  for (const line of lines) {
    const w = ctx.measureText(line).width;
    if (w > maxWidth) maxWidth = w;
  }
  const padX = Math.round(fontSize * 0.45);
  const padY = Math.round(fontSize * 0.3);
  const boxW = maxWidth + padX * 2;
  const boxH = lines.length * lineHeight + padY * 2;

  if (withBackground) {
    ctx.fillStyle = 'rgba(20, 18, 24, 0.72)';
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2, Math.round(fontSize / 12));
    roundRect(ctx, x, y, boxW, boxH, Math.max(6, Math.round(fontSize * 0.25)));
    ctx.fill();
    ctx.stroke();
  }

  ctx.fillStyle = color;
  if (!withBackground) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 4;
  }
  lines.forEach((line, idx) => {
    ctx.fillText(line, x + padX, y + padY + idx * lineHeight);
  });
  ctx.restore();
}

export function hitTestLayer(layer: LayerItem, pt: Point, tolerance = 24): boolean {
  if (layer.kind === 'rect' || layer.kind === 'mosaic-rect' || layer.kind === 'blur-rect') {
    const x1 = Math.min(layer.x, layer.x + layer.w) - tolerance;
    const x2 = Math.max(layer.x, layer.x + layer.w) + tolerance;
    const y1 = Math.min(layer.y, layer.y + layer.h) - tolerance;
    const y2 = Math.max(layer.y, layer.y + layer.h) + tolerance;
    return pt.x >= x1 && pt.x <= x2 && pt.y >= y1 && pt.y <= y2;
  }
  if (layer.kind === 'arrow') {
    return distToSegment(pt, { x: layer.x1, y: layer.y1 }, { x: layer.x2, y: layer.y2 }) <= tolerance;
  }
  if (layer.kind === 'text') {
    const lines = layer.text.split(/\r?\n/);
    const estW = Math.max(...lines.map((l) => l.length), 1) * layer.fontSize * 0.85 + layer.fontSize;
    const estH = lines.length * layer.fontSize * 1.35 + layer.fontSize * 0.6;
    return (
      pt.x >= layer.x - tolerance &&
      pt.x <= layer.x + estW + tolerance &&
      pt.y >= layer.y - tolerance &&
      pt.y <= layer.y + estH + tolerance
    );
  }
  return layer.points.some((p) => Math.hypot(p.x - pt.x, p.y - pt.y) <= tolerance);
}

function distToSegment(p: Point, v: Point, w: Point): number {
  const l2 = (v.x - w.x) ** 2 + (v.y - w.y) ** 2;
  if (l2 === 0) return Math.hypot(p.x - v.x, p.y - v.y);
  let t = ((p.x - v.x) * (w.x - v.x) + (p.y - v.y) * (w.y - v.y)) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (v.x + t * (w.x - v.x)), p.y - (v.y + t * (w.y - v.y)));
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rotateCanvas90(
  source: HTMLCanvasElement,
  clockwise: boolean
): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = source.height;
  out.height = source.width;
  const ctx = out.getContext('2d')!;
  ctx.save();
  if (clockwise) {
    ctx.translate(out.width, 0);
    ctx.rotate(Math.PI / 2);
  } else {
    ctx.translate(0, out.height);
    ctx.rotate(-Math.PI / 2);
  }
  ctx.drawImage(source, 0, 0);
  ctx.restore();
  return out;
}

export function flipCanvas(
  source: HTMLCanvasElement,
  horizontal: boolean
): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = source.width;
  out.height = source.height;
  const ctx = out.getContext('2d')!;
  ctx.save();
  if (horizontal) {
    ctx.translate(out.width, 0);
    ctx.scale(-1, 1);
  } else {
    ctx.translate(0, out.height);
    ctx.scale(1, -1);
  }
  ctx.drawImage(source, 0, 0);
  ctx.restore();
  return out;
}

export function cropCanvas(
  source: HTMLCanvasElement,
  rect: CropRect
): HTMLCanvasElement {
  const x = Math.max(0, Math.min(source.width - 1, Math.round(rect.x)));
  const y = Math.max(0, Math.min(source.height - 1, Math.round(rect.y)));
  const w = Math.max(1, Math.min(source.width - x, Math.round(rect.w)));
  const h = Math.max(1, Math.min(source.height - y, Math.round(rect.h)));
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d')!;
  ctx.drawImage(source, x, y, w, h, 0, 0, w, h);
  return out;
}

export function drawCropOverlay(
  ctx: CanvasRenderingContext2D,
  rect: CropRect,
  accentHex: string
): void {
  const cw = ctx.canvas.width;
  const ch = ctx.canvas.height;
  const x = Math.max(0, Math.min(cw, rect.x));
  const y = Math.max(0, Math.min(ch, rect.y));
  const w = Math.max(1, Math.min(cw - x, rect.w));
  const h = Math.max(1, Math.min(ch - y, rect.h));

  ctx.save();
  // Dim outside crop area
  ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
  ctx.fillRect(0, 0, cw, y);
  ctx.fillRect(0, y + h, cw, ch - (y + h));
  ctx.fillRect(0, y, x, h);
  ctx.fillRect(x + w, y, cw - (x + w), h);

  // Rule of thirds guide lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = Math.max(1, cw / 900);
  ctx.beginPath();
  ctx.moveTo(x + w / 3, y);
  ctx.lineTo(x + w / 3, y + h);
  ctx.moveTo(x + (w * 2) / 3, y);
  ctx.lineTo(x + (w * 2) / 3, y + h);
  ctx.moveTo(x, y + h / 3);
  ctx.lineTo(x + w, y + h / 3);
  ctx.moveTo(x, y + (h * 2) / 3);
  ctx.lineTo(x + w, y + (h * 2) / 3);
  ctx.stroke();

  // Crop border
  const bw = Math.max(2, cw / 380);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.lineWidth = bw;
  ctx.strokeRect(x, y, w, h);

  // 4 Corner L-brackets + 4 Edge midpoint pill grips
  const arm = Math.min(Math.max(18, cw / 44), w * 0.28, h * 0.28);
  const thick = Math.max(4, cw / 180);
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = thick;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Top-left corner
  ctx.beginPath();
  ctx.moveTo(x, y + arm);
  ctx.lineTo(x, y);
  ctx.lineTo(x + arm, y);
  // Top-right corner
  ctx.moveTo(x + w - arm, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + arm);
  // Bottom-left corner
  ctx.moveTo(x, y + h - arm);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x + arm, y + h);
  // Bottom-right corner
  ctx.moveTo(x + w - arm, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w, y + h - arm);
  ctx.stroke();

  // 4 Edge midpoint handles
  const edgeLen = Math.min(Math.max(22, cw / 36), w * 0.24, h * 0.24);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = thick + 2;
  ctx.beginPath();
  // Top & Bottom edge bars
  ctx.moveTo(x + w / 2 - edgeLen / 2, y);
  ctx.lineTo(x + w / 2 + edgeLen / 2, y);
  ctx.moveTo(x + w / 2 - edgeLen / 2, y + h);
  ctx.lineTo(x + w / 2 + edgeLen / 2, y + h);
  // Left & Right edge bars
  ctx.moveTo(x, y + h / 2 - edgeLen / 2);
  ctx.lineTo(x, y + h / 2 + edgeLen / 2);
  ctx.moveTo(x + w, y + h / 2 - edgeLen / 2);
  ctx.lineTo(x + w, y + h / 2 + edgeLen / 2);
  ctx.stroke();

  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = Math.max(2.5, thick * 0.65);
  ctx.beginPath();
  ctx.moveTo(x + w / 2 - edgeLen / 2, y);
  ctx.lineTo(x + w / 2 + edgeLen / 2, y);
  ctx.moveTo(x + w / 2 - edgeLen / 2, y + h);
  ctx.lineTo(x + w / 2 + edgeLen / 2, y + h);
  ctx.moveTo(x, y + h / 2 - edgeLen / 2);
  ctx.lineTo(x, y + h / 2 + edgeLen / 2);
  ctx.moveTo(x + w, y + h / 2 - edgeLen / 2);
  ctx.lineTo(x + w, y + h / 2 + edgeLen / 2);
  ctx.stroke();

  // Size badge
  const label = `${Math.round(w)} × ${Math.round(h)}`;
  const fontSize = Math.max(14, Math.round(cw / 56));
  ctx.font = `bold ${fontSize}px "Microsoft YaHei", sans-serif`;
  const tw = ctx.measureText(label).width + 16;
  const th = fontSize + 10;
  const bx = Math.min(cw - tw - 6, Math.max(6, x + 8));
  const by = y + 8;
  ctx.fillStyle = accentHex;
  roundRect(ctx, bx, by, tw, th, 6);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, bx + 8, by + th / 2);
  ctx.restore();
}
