import React, { useEffect, useRef, useState } from 'react';
import type {
  AnnotateTool,
  CropAspect,
  CropRect,
  EditorMode,
  LayerItem,
  MosaicEffect,
  MosaicShape,
  PenStyle,
  Point,
} from '../types/editor';
import {
  applyBlurBrush,
  applyBlurRect,
  applyPixelMosaicBrush,
  applyPixelMosaicRect,
  drawArrow,
  drawCropOverlay,
  drawPenStroke,
  hitTestLayer,
  renderLayersToCanvas,
} from '../utils/imageAlgorithms';

interface EditorCanvasProps {
  baseCanvas: HTMLCanvasElement;
  originalCanvas: HTMLCanvasElement;
  layers: LayerItem[];
  mode: EditorMode;
  cropRect: CropRect | null;
  cropAspect: CropAspect;
  accentHex: string;
  onChangeCropRect: (rect: CropRect | null) => void;
  mosaicShape: MosaicShape;
  mosaicEffect: MosaicEffect;
  mosaicPixelSize: number;
  mosaicBlurRadius: number;
  mosaicBrushSize: number;
  annotateTool: AnnotateTool;
  annotateText: string;
  textFontSize: number;
  textWithBg: boolean;
  penStyle: PenStyle;
  strokeColor: string;
  strokeWidth: number;
  zoom: number;
  compareOriginal: boolean;
  onAddLayer: (layer: LayerItem) => void;
  onRemoveLayer: (id: string) => void;
  onDropFile: (file: File) => void;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
}

type CropHandle = 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'w' | 'e' | 'move';

const CROP_ASPECT_RATIOS: Record<Exclude<CropAspect, 'free'>, number> = {
  '1:1': 1,
  '4:3': 4 / 3,
  '16:9': 16 / 9,
  '3:4': 3 / 4,
};

const HANDLE_CURSORS: Record<CropHandle, string> = {
  nw: 'nwse-resize',
  se: 'nwse-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  n: 'ns-resize',
  s: 'ns-resize',
  w: 'ew-resize',
  e: 'ew-resize',
  move: 'move',
};

export const EditorCanvas: React.FC<EditorCanvasProps> = ({
  baseCanvas,
  originalCanvas,
  layers,
  mode,
  cropRect,
  cropAspect,
  accentHex,
  onChangeCropRect,
  mosaicShape,
  mosaicEffect,
  mosaicPixelSize,
  mosaicBlurRadius,
  mosaicBrushSize,
  annotateTool,
  annotateText,
  textFontSize,
  textWithBg,
  penStyle,
  strokeColor,
  strokeWidth,
  zoom,
  compareOriginal,
  onAddLayer,
  onRemoveLayer,
  onDropFile,
  canvasRef,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [hoverCursor, setHoverCursor] = useState<string | null>(null);
  const startPtRef = useRef<Point | null>(null);
  const currentPtRef = useRef<Point | null>(null);
  const pointsRef = useRef<Point[]>([]);
  const cropHandleRef = useRef<CropHandle | null>(null);
  const cropStartRectRef = useRef<CropRect | null>(null);
  const committedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const pendingDraftRef = useRef<LayerItem | null>(null);

  // Rebuild cached committed snapshot ONLY when baseCanvas or layers change
  const syncCommittedSnapshot = () => {
    let snap = committedCanvasRef.current;
    if (!snap) {
      snap = document.createElement('canvas');
      committedCanvasRef.current = snap;
    }
    if (snap.width !== baseCanvas.width || snap.height !== baseCanvas.height) {
      snap.width = baseCanvas.width;
      snap.height = baseCanvas.height;
    }
    const sCtx = snap.getContext('2d', { willReadFrequently: true });
    if (!sCtx) return;
    renderLayersToCanvas(sCtx, baseCanvas, layers);
  };

  // Fast blit from cached snapshot + overlay active draft/crop
  const redraw = (draft?: LayerItem | null) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (canvas.width !== baseCanvas.width || canvas.height !== baseCanvas.height) {
      canvas.width = baseCanvas.width;
      canvas.height = baseCanvas.height;
    }
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    if (compareOriginal) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(originalCanvas, 0, 0);
      return;
    }

    if (!committedCanvasRef.current) {
      syncCommittedSnapshot();
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (committedCanvasRef.current) {
      ctx.drawImage(committedCanvasRef.current, 0, 0);
    }

    if (mode === 'transform' && cropRect) {
      drawCropOverlay(ctx, cropRect, accentHex);
    }

    if (draft) {
      if (draft.kind === 'mosaic-rect') {
        applyPixelMosaicRect(ctx, draft.x, draft.y, draft.w, draft.h, draft.pixelSize);
        ctx.save();
        ctx.strokeStyle = '#6750A4';
        ctx.lineWidth = Math.max(2, canvas.width / 380);
        ctx.setLineDash([8, 5]);
        ctx.strokeRect(draft.x, draft.y, draft.w, draft.h);
        ctx.restore();
      } else if (draft.kind === 'mosaic-brush') {
        applyPixelMosaicBrush(ctx, draft.points, draft.brushSize, draft.pixelSize);
      } else if (draft.kind === 'blur-rect') {
        applyBlurRect(ctx, draft.x, draft.y, draft.w, draft.h, draft.blurRadius);
        ctx.save();
        ctx.strokeStyle = '#0061A4';
        ctx.lineWidth = Math.max(2, canvas.width / 380);
        ctx.setLineDash([8, 5]);
        ctx.strokeRect(draft.x, draft.y, draft.w, draft.h);
        ctx.restore();
      } else if (draft.kind === 'blur-brush') {
        applyBlurBrush(ctx, draft.points, draft.brushSize, draft.blurRadius);
      } else if (draft.kind === 'rect') {
        ctx.save();
        ctx.strokeStyle = draft.color;
        ctx.lineWidth = draft.strokeWidth;
        ctx.strokeRect(draft.x, draft.y, draft.w, draft.h);
        ctx.restore();
      } else if (draft.kind === 'arrow') {
        drawArrow(ctx, draft.x1, draft.y1, draft.x2, draft.y2, draft.color, draft.strokeWidth);
      } else if (draft.kind === 'pen') {
        drawPenStroke(ctx, draft.points, draft.color, draft.strokeWidth, draft.penStyle);
      }
    }
  };

  useEffect(() => {
    syncCommittedSnapshot();
    redraw(null);
  }, [baseCanvas, layers]);

  useEffect(() => {
    redraw(null);
  }, [originalCanvas, compareOriginal, mode, cropRect, accentHex]);

  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
      }
    };
  }, []);

  const scheduleDraftRedraw = (draft: LayerItem | null) => {
    pendingDraftRef.current = draft;
    if (rafIdRef.current !== null) return;
    rafIdRef.current = requestAnimationFrame(() => {
      rafIdRef.current = null;
      redraw(pendingDraftRef.current);
    });
  };

  const hitTestCropHandle = (pt: Point, rect: CropRect): CropHandle | null => {
    const canvas = canvasRef.current;
    const displayScale = canvas
      ? canvas.width / Math.max(1, canvas.getBoundingClientRect().width)
      : 1;
    // Generous 24px screen-space hit radius for both mouse and touch
    const tol = Math.max(18, 24 * displayScale);
    const { x, y, w, h } = rect;
    const x2 = x + w;
    const y2 = y + h;

    // 1. Check 4 corners first (highest priority)
    if (Math.hypot(pt.x - x, pt.y - y) <= tol) return 'nw';
    if (Math.hypot(pt.x - x2, pt.y - y) <= tol) return 'ne';
    if (Math.hypot(pt.x - x, pt.y - y2) <= tol) return 'sw';
    if (Math.hypot(pt.x - x2, pt.y - y2) <= tol) return 'se';

    // 2. Check 4 edges
    if (Math.abs(pt.y - y) <= tol && pt.x >= x - tol && pt.x <= x2 + tol) return 'n';
    if (Math.abs(pt.y - y2) <= tol && pt.x >= x - tol && pt.x <= x2 + tol) return 's';
    if (Math.abs(pt.x - x) <= tol && pt.y >= y - tol && pt.y <= y2 + tol) return 'w';
    if (Math.abs(pt.x - x2) <= tol && pt.y >= y - tol && pt.y <= y2 + tol) return 'e';

    // 3. Check inside crop rect for panning
    if (pt.x > x && pt.x < x2 && pt.y > y && pt.y < y2) return 'move';

    // 4. Outside dimmed mask -> ignore
    return null;
  };

  const applyCropHandleDrag = (
    handle: CropHandle,
    origin: CropRect,
    dx: number,
    dy: number
  ): CropRect => {
    const cw = baseCanvas.width;
    const ch = baseCanvas.height;
    const minSize = Math.max(24, Math.round(Math.min(cw, ch) * 0.06));

    if (handle === 'move') {
      const nx = Math.max(0, Math.min(cw - origin.w, origin.x + dx));
      const ny = Math.max(0, Math.min(ch - origin.h, origin.y + dy));
      return { x: nx, y: ny, w: origin.w, h: origin.h };
    }

    let left = origin.x;
    let top = origin.y;
    let right = origin.x + origin.w;
    let bottom = origin.y + origin.h;

    if (handle.includes('w')) left = Math.max(0, Math.min(right - minSize, origin.x + dx));
    if (handle.includes('e')) right = Math.min(cw, Math.max(left + minSize, origin.x + origin.w + dx));
    if (handle.includes('n')) top = Math.max(0, Math.min(bottom - minSize, origin.y + dy));
    if (handle.includes('s')) bottom = Math.min(ch, Math.max(top + minSize, origin.y + origin.h + dy));

    if (cropAspect !== 'free') {
      const ratio = CROP_ASPECT_RATIOS[cropAspect];
      let w = right - left;
      let h = bottom - top;

      if (handle === 'n' || handle === 's') {
        w = h * ratio;
        const cx = origin.x + origin.w / 2;
        left = cx - w / 2;
        right = cx + w / 2;
        if (left < 0) {
          left = 0;
          right = Math.min(cw, w);
        }
        if (right > cw) {
          right = cw;
          left = Math.max(0, cw - w);
        }
        w = right - left;
        h = w / ratio;
        if (handle === 'n') top = bottom - h;
        else bottom = top + h;
      } else if (handle === 'w' || handle === 'e') {
        h = w / ratio;
        const cy = origin.y + origin.h / 2;
        top = cy - h / 2;
        bottom = cy + h / 2;
        if (top < 0) {
          top = 0;
          bottom = Math.min(ch, h);
        }
        if (bottom > ch) {
          bottom = ch;
          top = Math.max(0, ch - h);
        }
        h = bottom - top;
        w = h * ratio;
        if (handle === 'w') left = right - w;
        else right = left + w;
      } else {
        // Corner handle with locked aspect ratio
        const targetH = w / ratio;
        if (targetH <= h) {
          h = targetH;
        } else {
          w = h * ratio;
        }
        if (handle === 'nw') {
          left = right - w;
          top = bottom - h;
        } else if (handle === 'ne') {
          right = left + w;
          top = bottom - h;
        } else if (handle === 'sw') {
          left = right - w;
          bottom = top + h;
        } else if (handle === 'se') {
          right = left + w;
          bottom = top + h;
        }
      }
    }

    return {
      x: Math.max(0, left),
      y: Math.max(0, top),
      w: Math.max(minSize, Math.min(cw - Math.max(0, left), right - left)),
      h: Math.max(minSize, Math.min(ch - Math.max(0, top), bottom - top)),
    };
  };

  const toCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const buildDraftLayer = (start: Point, curr: Point, pts: Point[]): LayerItem | null => {
    const id = `layer-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const scaleFactor = Math.max(1, baseCanvas.width / 760);
    const scaledStroke = Math.round(strokeWidth * scaleFactor);

    if (mode === 'mosaic') {
      if (mosaicShape === 'rect' && mosaicEffect === 'pixel') {
        return {
          id,
          kind: 'mosaic-rect',
          label: '矩形块状马赛克',
          x: start.x,
          y: start.y,
          w: curr.x - start.x,
          h: curr.y - start.y,
          pixelSize: Math.round(mosaicPixelSize * scaleFactor),
        };
      }
      if (mosaicShape === 'rect' && mosaicEffect === 'blur') {
        return {
          id,
          kind: 'blur-rect',
          label: '矩形高斯模糊',
          x: start.x,
          y: start.y,
          w: curr.x - start.x,
          h: curr.y - start.y,
          blurRadius: Math.max(4, Math.round(mosaicBlurRadius * scaleFactor)),
        };
      }
      if (mosaicShape === 'brush' && mosaicEffect === 'pixel') {
        return {
          id,
          kind: 'mosaic-brush',
          label: '画笔块状马赛克',
          points: [...pts],
          brushSize: Math.round(mosaicBrushSize * scaleFactor),
          pixelSize: Math.round(mosaicPixelSize * scaleFactor),
        };
      }
      return {
        id,
        kind: 'blur-brush',
        label: '画笔高斯模糊',
        points: [...pts],
        brushSize: Math.round(mosaicBrushSize * scaleFactor),
        blurRadius: Math.max(4, Math.round(mosaicBlurRadius * scaleFactor)),
      };
    }

    if (mode === 'annotate') {
      if (annotateTool === 'rect') {
        return {
          id,
          kind: 'rect',
          label: `矩形框批注`,
          x: start.x,
          y: start.y,
          w: curr.x - start.x,
          h: curr.y - start.y,
          color: strokeColor,
          strokeWidth: scaledStroke,
        };
      }
      if (annotateTool === 'arrow') {
        return {
          id,
          kind: 'arrow',
          label: `指向箭头`,
          x1: start.x,
          y1: start.y,
          x2: curr.x,
          y2: curr.y,
          color: strokeColor,
          strokeWidth: scaledStroke,
        };
      }
      if (annotateTool === 'pen') {
        return {
          id,
          kind: 'pen',
          label: `钢笔曲线`,
          points: [...pts],
          color: strokeColor,
          strokeWidth: scaledStroke,
          penStyle: 'ballpoint',
        };
      }
    }

    if (mode === 'pen' && penStyle !== 'eraser') {
      const styleLabel =
        penStyle === 'highlighter' ? '荧光笔' : penStyle === 'dashed' ? '虚线笔' : '圆珠钢笔';
      return {
        id,
        kind: 'pen',
        label: styleLabel,
        points: [...pts],
        color: strokeColor,
        strokeWidth: scaledStroke,
        penStyle,
      };
    }

    return null;
  };

  const isEraserActive =
    (mode === 'annotate' && annotateTool === 'eraser') || (mode === 'pen' && penStyle === 'eraser');

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode === 'process' || compareOriginal) return;
    const pt = toCanvasPoint(e);

    if (isEraserActive) {
      for (let i = layers.length - 1; i >= 0; i--) {
        if (hitTestLayer(layers[i], pt, 28)) {
          onRemoveLayer(layers[i].id);
          break;
        }
      }
      return;
    }

    if (mode === 'annotate' && annotateTool === 'text') {
      const content = annotateText.trim();
      if (!content) return;
      const scaleFactor = Math.max(1, baseCanvas.width / 760);
      const preview = content.length > 8 ? `${content.slice(0, 8)}…` : content;
      onAddLayer({
        id: `text-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: 'text',
        label: `文本：${preview}`,
        x: Math.round(pt.x),
        y: Math.round(pt.y),
        text: content,
        color: strokeColor,
        fontSize: Math.round(textFontSize * scaleFactor),
        withBackground: textWithBg,
      });
      return;
    }

    if (mode === 'transform') {
      if (!cropRect) return;
      const handle = hitTestCropHandle(pt, cropRect);
      if (!handle) return; // Ignore clicks outside crop box
      e.currentTarget.setPointerCapture(e.pointerId);
      setIsDragging(true);
      startPtRef.current = pt;
      currentPtRef.current = pt;
      cropHandleRef.current = handle;
      cropStartRectRef.current = { ...cropRect };
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    startPtRef.current = pt;
    currentPtRef.current = pt;
    pointsRef.current = [pt];
    const draft = buildDraftLayer(pt, pt, pointsRef.current);
    redraw(draft);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = toCanvasPoint(e);

    if (!isDragging) {
      if (mode === 'transform' && cropRect) {
        const h = hitTestCropHandle(pt, cropRect);
        setHoverCursor(h ? HANDLE_CURSORS[h] : 'default');
      } else if (hoverCursor !== null) {
        setHoverCursor(null);
      }
      return;
    }

    if (!startPtRef.current) return;
    currentPtRef.current = pt;
    if (mode === 'transform' && cropHandleRef.current && cropStartRectRef.current) {
      const dx = pt.x - startPtRef.current.x;
      const dy = pt.y - startPtRef.current.y;
      onChangeCropRect(applyCropHandleDrag(cropHandleRef.current, cropStartRectRef.current, dx, dy));
      return;
    }
    const last = pointsRef.current[pointsRef.current.length - 1];
    if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 2.5) {
      pointsRef.current.push(pt);
    }
    const draft = buildDraftLayer(startPtRef.current, pt, pointsRef.current);
    scheduleDraftRedraw(draft);
  };

  const handlePointerUp = () => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    if (!isDragging || !startPtRef.current || !currentPtRef.current) return;
    if (mode === 'transform') {
      setIsDragging(false);
      startPtRef.current = null;
      currentPtRef.current = null;
      cropHandleRef.current = null;
      cropStartRectRef.current = null;
      return;
    }
    const draft = buildDraftLayer(startPtRef.current, currentPtRef.current, pointsRef.current);
    setIsDragging(false);
    startPtRef.current = null;
    currentPtRef.current = null;
    pointsRef.current = [];

    if (draft) {
      const tooSmall =
        (draft.kind === 'rect' || draft.kind === 'mosaic-rect' || draft.kind === 'blur-rect') &&
        Math.abs(draft.w) < 8 &&
        Math.abs(draft.h) < 8;
      const arrowTooShort =
        draft.kind === 'arrow' && Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1) < 10;
      if (!tooSmall && !arrowTooShort) {
        onAddLayer(draft);
      } else {
        redraw(null);
      }
    }
  };

  const cursorClass =
    mode === 'process'
      ? 'cursor-default'
      : isEraserActive
        ? 'cursor-pointer'
        : 'cursor-crosshair';

  return (
    <div
      className={`canvas-stage-wrapper ${dragOver ? 'drag-over' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (file && file.type.startsWith('image/')) {
          onDropFile(file);
        }
      }}
    >
      <div
        className="canvas-zoom-box"
        style={{ transform: `scale(${zoom / 100})` }}
      >
        <canvas
          ref={canvasRef}
          className={`editor-canvas ${cursorClass}`}
          style={mode === 'transform' && hoverCursor ? { cursor: hoverCursor } : undefined}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={() => {
            if (!isDragging) setHoverCursor(null);
          }}
        />
      </div>
    </div>
  );
};
