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
  const startPtRef = useRef<Point | null>(null);
  const currentPtRef = useRef<Point | null>(null);
  const pointsRef = useRef<Point[]>([]);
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

  const computeAspectCropRect = (start: Point, curr: Point): CropRect => {
    const cw = baseCanvas.width;
    const ch = baseCanvas.height;
    const clampedX = Math.max(0, Math.min(cw, curr.x));
    const clampedY = Math.max(0, Math.min(ch, curr.y));
    let dx = clampedX - start.x;
    let dy = clampedY - start.y;

    const ratios: Record<Exclude<CropAspect, 'free'>, number> = {
      '1:1': 1,
      '4:3': 4 / 3,
      '16:9': 16 / 9,
      '3:4': 3 / 4,
    };

    if (cropAspect !== 'free') {
      const ratio = ratios[cropAspect];
      const absW = Math.abs(dx);
      const absH = Math.abs(dy);
      if (absW / Math.max(1, absH) > ratio) {
        dy = Math.sign(dy || 1) * (absW / ratio);
      } else {
        dx = Math.sign(dx || 1) * (absH * ratio);
      }
    }

    const x1 = Math.max(0, Math.min(cw, Math.min(start.x, start.x + dx)));
    const y1 = Math.max(0, Math.min(ch, Math.min(start.y, start.y + dy)));
    const x2 = Math.max(0, Math.min(cw, Math.max(start.x, start.x + dx)));
    const y2 = Math.max(0, Math.min(ch, Math.max(start.y, start.y + dy)));
    return { x: x1, y: y1, w: Math.max(1, x2 - x1), h: Math.max(1, y2 - y1) };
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
    e.currentTarget.setPointerCapture(e.pointerId);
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
      setIsDragging(true);
      startPtRef.current = pt;
      currentPtRef.current = pt;
      onChangeCropRect({ x: pt.x, y: pt.y, w: 1, h: 1 });
      return;
    }

    setIsDragging(true);
    startPtRef.current = pt;
    currentPtRef.current = pt;
    pointsRef.current = [pt];
    const draft = buildDraftLayer(pt, pt, pointsRef.current);
    redraw(draft);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDragging || !startPtRef.current) return;
    const pt = toCanvasPoint(e);
    currentPtRef.current = pt;
    if (mode === 'transform') {
      onChangeCropRect(computeAspectCropRect(startPtRef.current, pt));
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
      const rect = computeAspectCropRect(startPtRef.current, currentPtRef.current);
      setIsDragging(false);
      startPtRef.current = null;
      currentPtRef.current = null;
      if (rect.w < 12 || rect.h < 12) {
        onChangeCropRect(null);
      } else {
        onChangeCropRect(rect);
      }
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
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        />
      </div>
    </div>
  );
};
