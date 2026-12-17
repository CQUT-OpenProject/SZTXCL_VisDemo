import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Crop,
  Download,
  Eraser,
  FlipHorizontal2,
  FlipVertical2,
  Grid2x2,
  ImagePlus,
  PenTool,
  Redo2,
  RotateCcw,
  RotateCw,
  Sparkles,
  Square,
  Trash2,
  Type,
  Undo2,
} from 'lucide-react';
import { EditorCanvas } from './components/EditorCanvas';
import {
  STROKE_COLORS,
  THEME_SEEDS,
  type AnnotateTool,
  type CropAspect,
  type CropRect,
  type EditorMode,
  type LayerItem,
  type MosaicEffect,
  type MosaicShape,
  type PenStyle,
  type ProcessAlgorithm,
  type ProcessStats,
} from './types/editor';
import {
  cropCanvas,
  flipCanvas,
  renderLayersToCanvas,
  rotateCanvas90,
  runImageProcessing,
} from './utils/imageAlgorithms';
import { applyMduiColor, applyMduiTheme, showToast } from './utils/mduiSetup';

const ALGORITHM_LABELS: Record<ProcessAlgorithm, string> = {
  segment: '主体分割',
  edge: '边缘检测',
  detect: '目标识别',
  match: '特征匹配',
};

export const App: React.FC = () => {
  // Source & Processed Image State (start empty, no default demo photo)
  const [rawOriginalCanvas, setRawOriginalCanvas] = useState<HTMLCanvasElement | null>(null);
  const [originalCanvas, setOriginalCanvas] = useState<HTMLCanvasElement | null>(null);
  const [fileName, setFileName] = useState('');
  const [processedCanvas, setProcessedCanvas] = useState<HTMLCanvasElement | null>(null);
  const [processStats, setProcessStats] = useState<ProcessStats | null>(null);
  const [emptyDragOver, setEmptyDragOver] = useState(false);

  // Editor Mode & Theme State
  const [mode, setMode] = useState<EditorMode>('process');
  const [themeSeed, setThemeSeed] = useState(THEME_SEEDS[0]);
  const [isDark, setIsDark] = useState(false);
  const [themePopoverOpen, setThemePopoverOpen] = useState(false);

  // Processing Controls (null = no algorithm active by default)
  const [algorithm, setAlgorithm] = useState<ProcessAlgorithm | null>(null);
  const [threshold, setThreshold] = useState(65);
  const [maskOpacity, setMaskOpacity] = useState(45);
  const [transparentBg, setTransparentBg] = useState(false);

  // Transform (Crop / Rotate / Flip) Controls
  const [cropRect, setCropRect] = useState<CropRect | null>(null);
  const [cropAspect, setCropAspect] = useState<CropAspect>('free');

  // Mosaic Controls (1+1: shape + effect)
  const [mosaicShape, setMosaicShape] = useState<MosaicShape>('rect');
  const [mosaicEffect, setMosaicEffect] = useState<MosaicEffect>('pixel');
  const [mosaicPixelSize, setMosaicPixelSize] = useState(16);
  const [mosaicBlurRadius, setMosaicBlurRadius] = useState(12);
  const [mosaicBrushSize, setMosaicBrushSize] = useState(32);

  // Annotation & Pen Controls
  const [annotateTool, setAnnotateTool] = useState<AnnotateTool>('rect');
  const [annotateText, setAnnotateText] = useState('重点标注');
  const [textFontSize, setTextFontSize] = useState(26);
  const [textWithBg, setTextWithBg] = useState(true);
  const [penStyle, setPenStyle] = useState<PenStyle>('ballpoint');
  const [strokeColor, setStrokeColor] = useState(STROKE_COLORS[0]);
  const [strokeWidth, setStrokeWidth] = useState(4);

  // Layers + Undo / Redo History
  const [layers, setLayers] = useState<LayerItem[]>([]);
  const [redoStack, setRedoStack] = useState<LayerItem[][]>([]);
  const [undoStack, setUndoStack] = useState<LayerItem[][]>([]);

  // Canvas Display Controls
  const [zoom, setZoom] = useState(100);
  const [compareOriginal, setCompareOriginal] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Sync MDUI theme color & dark mode
  useEffect(() => {
    applyMduiColor(themeSeed.hex);
  }, [themeSeed]);

  useEffect(() => {
    applyMduiTheme(isDark);
  }, [isDark]);

  // Only preview image processing when user explicitly selects an algorithm in process mode
  // Debounced slightly (45ms) so dragging threshold/opacity sliders stays smooth at 60fps
  useEffect(() => {
    if (!originalCanvas || mode !== 'process' || !algorithm) {
      setProcessedCanvas(null);
      setProcessStats(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const { canvas, stats } = runImageProcessing(originalCanvas, {
        algorithm,
        threshold,
        maskOpacity,
        transparentBg,
        accentHex: themeSeed.hex,
      });
      if (!cancelled) {
        setProcessedCanvas(canvas);
        setProcessStats(stats);
      }
    }, 45);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [originalCanvas, algorithm, threshold, maskOpacity, transparentBg, themeSeed.hex, mode]);

  const activeBaseCanvas = useMemo(
    () => (mode === 'process' && processedCanvas ? processedCanvas : originalCanvas),
    [mode, processedCanvas, originalCanvas]
  );

  const makeFullCropRect = (c: HTMLCanvasElement): CropRect => ({
    x: 0,
    y: 0,
    w: c.width,
    h: c.height,
  });

  // Switch mode: clear any unapplied algorithm preview; auto-init full-image crop box in transform mode
  const handleSwitchMode = (nextMode: EditorMode) => {
    if (nextMode !== 'process') {
      setAlgorithm(null);
      setProcessedCanvas(null);
      setProcessStats(null);
    }
    if (nextMode === 'transform' && originalCanvas) {
      setCropAspect('free');
      setCropRect(makeFullCropRect(originalCanvas));
    } else if (nextMode !== 'transform') {
      setCropRect(null);
    }
    setMode(nextMode);
  };

  // Desktop keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'r') {
        handleSwitchMode('annotate');
        setAnnotateTool('rect');
      } else if (key === 'a') {
        handleSwitchMode('annotate');
        setAnnotateTool('arrow');
      } else if (key === 't') {
        handleSwitchMode('annotate');
        setAnnotateTool('text');
      } else if (key === 'p') {
        handleSwitchMode('pen');
        setPenStyle('ballpoint');
      } else if (key === 'm') {
        handleSwitchMode('mosaic');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undoStack, redoStack, layers]);

  const commitLayers = (next: LayerItem[]) => {
    setUndoStack((prev) => [...prev.slice(-29), layers]);
    setRedoStack([]);
    setLayers(next);
  };

  const handleAddLayer = (layer: LayerItem) => {
    commitLayers([...layers, layer]);
  };

  const handleRemoveLayer = (id: string) => {
    commitLayers(layers.filter((l) => l.id !== id));
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r, layers]);
    setLayers(prev);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, layers]);
    setLayers(next);
  };

  const handleLoadImageFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxEdge = 1600;
        const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * scale));
        c.height = Math.max(1, Math.round(img.height * scale));
        const ctx = c.getContext('2d')!;
        ctx.drawImage(img, 0, 0, c.width, c.height);

        const rawCopy = document.createElement('canvas');
        rawCopy.width = c.width;
        rawCopy.height = c.height;
        rawCopy.getContext('2d')!.drawImage(c, 0, 0);

        setRawOriginalCanvas(rawCopy);
        setOriginalCanvas(c);
        setAlgorithm(null);
        setProcessedCanvas(null);
        setProcessStats(null);
        setCropAspect('free');
        setCropRect(mode === 'transform' ? makeFullCropRect(c) : null);
        setLayers([]);
        setUndoStack([]);
        setRedoStack([]);
        setFileName(file.name);
        setZoom(100);
        showToast(`已导入图片：${file.name}`);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleApplyProcessing = () => {
    if (!processedCanvas || !algorithm) {
      showToast('请先选择一种图像处理算法');
      return;
    }
    const merged = document.createElement('canvas');
    merged.width = processedCanvas.width;
    merged.height = processedCanvas.height;
    merged.getContext('2d')!.drawImage(processedCanvas, 0, 0);
    setOriginalCanvas(merged);
    setAlgorithm(null);
    setProcessedCanvas(null);
    setProcessStats(null);
    showToast(`已应用「${ALGORITHM_LABELS[algorithm]}」结果`);
  };

  const handleRestoreOriginal = () => {
    if (!rawOriginalCanvas) return;
    const restored = document.createElement('canvas');
    restored.width = rawOriginalCanvas.width;
    restored.height = rawOriginalCanvas.height;
    restored.getContext('2d')!.drawImage(rawOriginalCanvas, 0, 0);
    setOriginalCanvas(restored);
    setAlgorithm(null);
    setProcessedCanvas(null);
    setProcessStats(null);
    setTransparentBg(false);
    setCropAspect('free');
    if (mode === 'transform') setCropRect(makeFullCropRect(restored));
    showToast('已还原为原始图片');
  };

  const handleResetAll = () => {
    if (!rawOriginalCanvas) return;
    const restored = document.createElement('canvas');
    restored.width = rawOriginalCanvas.width;
    restored.height = rawOriginalCanvas.height;
    restored.getContext('2d')!.drawImage(rawOriginalCanvas, 0, 0);
    setOriginalCanvas(restored);
    setAlgorithm(null);
    setProcessedCanvas(null);
    setProcessStats(null);
    setLayers([]);
    setUndoStack([]);
    setRedoStack([]);
    setTransparentBg(false);
    setCropAspect('free');
    if (mode === 'transform') setCropRect(makeFullCropRect(restored));
    showToast('已重置全部编辑');
  };

  // Bake existing layers into base canvas before geometric transform (rotate/flip/crop)
  const bakeCurrentCanvas = (): HTMLCanvasElement | null => {
    if (!originalCanvas) return null;
    const baked = document.createElement('canvas');
    baked.width = originalCanvas.width;
    baked.height = originalCanvas.height;
    const ctx = baked.getContext('2d')!;
    renderLayersToCanvas(ctx, originalCanvas, layers);
    return baked;
  };

  const handleRotate = (clockwise: boolean) => {
    const baked = bakeCurrentCanvas();
    if (!baked) {
      showToast('请先导入图片');
      return;
    }
    const rotated = rotateCanvas90(baked, clockwise);
    setOriginalCanvas(rotated);
    setLayers([]);
    setUndoStack([]);
    setRedoStack([]);
    setCropAspect('free');
    setCropRect(makeFullCropRect(rotated));
    showToast(clockwise ? '已顺时针旋转 90°' : '已逆时针旋转 90°');
  };

  const handleFlip = (horizontal: boolean) => {
    const baked = bakeCurrentCanvas();
    if (!baked) {
      showToast('请先导入图片');
      return;
    }
    const flipped = flipCanvas(baked, horizontal);
    setOriginalCanvas(flipped);
    setLayers([]);
    setUndoStack([]);
    setRedoStack([]);
    setCropAspect('free');
    setCropRect(makeFullCropRect(flipped));
    showToast(horizontal ? '已水平镜像翻转' : '已垂直镜像翻转');
  };

  const handleSelectCropAspect = (aspect: CropAspect) => {
    setCropAspect(aspect);
    if (!originalCanvas) return;
    if (aspect === 'free') {
      setCropRect(makeFullCropRect(originalCanvas));
      return;
    }
    const ratios: Record<Exclude<CropAspect, 'free'>, number> = {
      '1:1': 1,
      '4:3': 4 / 3,
      '16:9': 16 / 9,
      '3:4': 3 / 4,
    };
    const r = ratios[aspect];
    const cw = originalCanvas.width;
    const ch = originalCanvas.height;
    let w = cw;
    let h = w / r;
    if (h > ch) {
      h = ch;
      w = h * r;
    }
    setCropRect({
      x: Math.round((cw - w) / 2),
      y: Math.round((ch - h) / 2),
      w: Math.round(w),
      h: Math.round(h),
    });
  };

  const handleApplyCrop = () => {
    if (!cropRect || cropRect.w < 10 || cropRect.h < 10) {
      showToast('请先调整裁剪区域');
      return;
    }
    const baked = bakeCurrentCanvas();
    if (!baked) return;
    const cropped = cropCanvas(baked, cropRect);
    setOriginalCanvas(cropped);
    setLayers([]);
    setUndoStack([]);
    setRedoStack([]);
    setCropAspect('free');
    setCropRect(makeFullCropRect(cropped));
    showToast(`裁剪完成：${cropped.width} × ${cropped.height}`);
  };

  const handleQuickSmartMosaic = () => {
    if (!activeBaseCanvas) {
      showToast('请先导入图片');
      return;
    }
    const w = activeBaseCanvas.width;
    const h = activeBaseCanvas.height;
    const x = Math.round(w * 0.36);
    const y = Math.round(h * 0.44);
    const rw = Math.round(w * 0.28);
    const rh = Math.round(h * 0.16);
    if (mosaicEffect === 'blur') {
      handleAddLayer({
        id: `smart-blur-${Date.now()}`,
        kind: 'blur-rect',
        label: '一键高斯模糊',
        x,
        y,
        w: rw,
        h: rh,
        blurRadius: Math.max(8, Math.round((mosaicBlurRadius * w) / 760)),
      });
    } else {
      handleAddLayer({
        id: `smart-mosaic-${Date.now()}`,
        kind: 'mosaic-rect',
        label: '一键块状马赛克',
        x,
        y,
        w: rw,
        h: rh,
        pixelSize: Math.max(14, Math.round((mosaicPixelSize * w) / 760)),
      });
    }
    showToast('已在焦点区域添加一键快速打码');
  };

  const handleExportImage = () => {
    if (!activeBaseCanvas) {
      showToast('请先导入图片再导出');
      return;
    }
    const out = document.createElement('canvas');
    out.width = activeBaseCanvas.width;
    out.height = activeBaseCanvas.height;
    const ctx = out.getContext('2d')!;
    renderLayersToCanvas(ctx, activeBaseCanvas, layers);

    out.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const base = (fileName || 'image').replace(/\.[^.]+$/, '');
      a.href = url;
      a.download = `${base}-edited.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('已导出 PNG 图片');
    }, 'image/png');
  };

  const modeItems: { id: EditorMode; label: string; icon: React.ReactNode }[] = [
    { id: 'process', label: '图像处理', icon: <Sparkles size={19} /> },
    { id: 'transform', label: '裁剪旋转', icon: <Crop size={19} /> },
    { id: 'mosaic', label: '快速打码', icon: <Grid2x2 size={19} /> },
    { id: 'annotate', label: '快速批注', icon: <ArrowUpRight size={19} /> },
    { id: 'pen', label: '钢笔', icon: <PenTool size={19} /> },
  ];

  const statusText = useMemo(() => {
    if (!originalCanvas) return '暂无图片 · 请导入图片开始编辑';
    if (compareOriginal) return '正在预览原图';
    if (mode === 'process') {
      return processStats ? processStats.summary : '原图预览 · 请在右侧选择处理算法';
    }
    if (mode === 'transform') {
      return cropRect
        ? `裁剪选区：${Math.round(cropRect.w)} × ${Math.round(cropRect.h)}`
        : '裁剪与变换 · 在画布拖拽框选裁剪区域，或直接旋转/翻转';
    }
    if (mode === 'mosaic') {
      const count = layers.filter(
        (l) =>
          l.kind === 'mosaic-rect' ||
          l.kind === 'mosaic-brush' ||
          l.kind === 'blur-rect' ||
          l.kind === 'blur-brush'
      ).length;
      return `快速打码 · ${mosaicShape === 'rect' ? '矩形框' : '画笔'} + ${mosaicEffect === 'pixel' ? '块状马赛克' : '高斯模糊'} · 已添加 ${count} 处`;
    }
    if (mode === 'annotate') {
      return annotateTool === 'text'
        ? '快速批注 · 输入文本后点击画布任意位置放置'
        : '快速批注 · 拖拽绘制矩形框 / 箭头 / 钢笔';
    }
    return '简易钢笔 · 平滑手绘曲线';
  }, [originalCanvas, compareOriginal, mode, processStats, layers]);

  return (
    <div className="app-shell">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleLoadImageFile(f);
          e.target.value = '';
        }}
      />

      {/* Top App Bar */}
      <header className="top-bar">
        <div className="top-bar-left">
          <button
            className="brand-icon"
            title="选择本地图片"
            onClick={() => fileInputRef.current?.click()}
          >
            <ImagePlus size={19} />
          </button>
          <div className="brand-text">
            <span className="brand-title">图像工坊</span>
          </div>

          <mdui-button
            variant="tonal"
            className="desktop-only"
            style={{ height: '34px', fontSize: '12px' }}
            onClick={() => fileInputRef.current?.click()}
          >
            {originalCanvas ? '替换图片' : '导入图片'}
          </mdui-button>

          <span className="meta-pill desktop-only">
            {originalCanvas
              ? `${fileName} · ${originalCanvas.width} × ${originalCanvas.height}`
              : '未导入图片'}
          </span>
        </div>

        <div className="top-bar-right">
          <div className="icon-pill-group">
            <button
              className="icon-btn"
              title="撤销 (Ctrl+Z)"
              disabled={undoStack.length === 0}
              onClick={handleUndo}
            >
              <Undo2 size={17} />
            </button>
            <button
              className="icon-btn"
              title="重做 (Ctrl+Y)"
              disabled={redoStack.length === 0}
              onClick={handleRedo}
            >
              <Redo2 size={17} />
            </button>
          </div>

          {/* Top-Right UI Theme Color Picker Trigger */}
          <button
            className="theme-trigger-btn"
            title="切换 UI 主题色"
            onClick={() => setThemePopoverOpen((v) => !v)}
          >
            <span className="theme-dot" style={{ background: themeSeed.hex }} />
            <span className="theme-trigger-label">UI 主题色</span>
          </button>

          <mdui-button
            variant="filled"
            disabled={!originalCanvas || undefined}
            style={{ height: '34px', fontSize: '12px' }}
            onClick={handleExportImage}
          >
            <Download size={14} slot="icon" />
            导出
          </mdui-button>
        </div>
      </header>

      {/* Top-Right UI Theme Color Popover */}
      {themePopoverOpen && (
        <>
          <div
            className="theme-popover-backdrop"
            onClick={() => setThemePopoverOpen(false)}
          />
          <div className="theme-popover">
            <div className="theme-popover-header">
              <span className="theme-popover-title">UI 主题色选择 (MDUI)</span>
              <span className="theme-badge">{themeSeed.name}</span>
            </div>
            <div className="theme-swatches">
              {THEME_SEEDS.map((seed) => {
                const active = seed.id === themeSeed.id;
                return (
                  <button
                    key={seed.id}
                    className={`theme-swatch-btn ${active ? 'active' : ''}`}
                    style={{ background: seed.hex }}
                    title={seed.name}
                    onClick={() => setThemeSeed(seed)}
                  >
                    {active && <span className="theme-swatch-inner" />}
                  </button>
                );
              })}
            </div>
            <mdui-divider />
            <div className="theme-dark-row">
              <span>深色外观 (Dark Mode)</span>
              <mdui-switch
                checked={isDark || undefined}
                onChange={(e: React.FormEvent<HTMLElement>) =>
                  setIsDark(Boolean((e.currentTarget as HTMLInputElement).checked))
                }
              />
            </div>
          </div>
        </>
      )}

      {/* Main Responsive Workspace */}
      <div className="workspace-body">
        {/* Desktop Left Navigation Rail */}
        <aside className="desktop-rail">
          <div className="rail-items">
            {modeItems.map((item) => (
              <button
                key={item.id}
                className={`nav-item-btn ${mode === item.id ? 'active' : ''}`}
                onClick={() => handleSwitchMode(item.id)}
              >
                <span className="nav-pill">{item.icon}</span>
                <span>{item.label}</span>
              </button>
            ))}
          </div>
          <button
            className="nav-item-btn"
            title="重置全部修改"
            disabled={!originalCanvas}
            onClick={handleResetAll}
          >
            <span className="nav-pill">
              <RotateCcw size={18} />
            </span>
            <span>重置</span>
          </button>
        </aside>

        {/* Center Canvas Workspace */}
        <main className="canvas-column">
          <div className="canvas-status-row">
            <span className="status-pill">{statusText}</span>
            <span className="meta-pill">
              {!originalCanvas
                ? '无图片'
                : layers.length > 0
                  ? `${layers.length} 个标注图层`
                  : `${originalCanvas.width} × ${originalCanvas.height}`}
            </span>
          </div>

          {activeBaseCanvas && rawOriginalCanvas ? (
            <EditorCanvas
              baseCanvas={activeBaseCanvas}
              originalCanvas={rawOriginalCanvas}
              layers={layers}
              mode={mode}
              cropRect={cropRect}
              cropAspect={cropAspect}
              accentHex={themeSeed.hex}
              onChangeCropRect={setCropRect}
              mosaicShape={mosaicShape}
              mosaicEffect={mosaicEffect}
              mosaicPixelSize={mosaicPixelSize}
              mosaicBlurRadius={mosaicBlurRadius}
              mosaicBrushSize={mosaicBrushSize}
              annotateTool={annotateTool}
              annotateText={annotateText}
              textFontSize={textFontSize}
              textWithBg={textWithBg}
              penStyle={penStyle}
              strokeColor={strokeColor}
              strokeWidth={strokeWidth}
              zoom={zoom}
              compareOriginal={compareOriginal}
              onAddLayer={handleAddLayer}
              onRemoveLayer={handleRemoveLayer}
              onDropFile={handleLoadImageFile}
              canvasRef={canvasRef}
            />
          ) : (
            <div
              className={`empty-stage ${emptyDragOver ? 'drag-over' : ''}`}
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setEmptyDragOver(true);
              }}
              onDragLeave={() => setEmptyDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setEmptyDragOver(false);
                const file = e.dataTransfer.files?.[0];
                if (file && file.type.startsWith('image/')) {
                  handleLoadImageFile(file);
                }
              }}
            >
              <div className="empty-stage-icon">
                <ImagePlus size={28} />
              </div>
              <div className="empty-stage-title">暂无图片，请导入图片</div>
              <div className="empty-stage-desc">
                点击此处选择本地图片，或直接将图片拖拽到画布区域（纯本地离线处理）
              </div>
              <mdui-button
                variant="filled"
                onClick={(e: React.MouseEvent) => {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }}
              >
                选择本地图片
              </mdui-button>
            </div>
          )}

          <div className="canvas-bottom-bar">
            <div className="floating-pill">
              <button
                className="mini-action-btn"
                disabled={!originalCanvas}
                onClick={() => setZoom((z) => Math.max(50, z - 25))}
              >
                －
              </button>
              <span>{zoom}%</span>
              <button
                className="mini-action-btn"
                disabled={!originalCanvas}
                onClick={() => setZoom((z) => Math.min(200, z + 25))}
              >
                ＋
              </button>
              <button
                className="mini-action-btn desktop-only"
                disabled={!originalCanvas}
                onClick={() => setZoom(100)}
              >
                适应
              </button>
            </div>

            <span className="meta-pill desktop-only">
              快捷键：R 矩形框 · A 箭头 · P 钢笔 · M 打码 · Ctrl+Z 撤销
            </span>

            <button
              className="compare-btn"
              disabled={!originalCanvas}
              onPointerDown={() => setCompareOriginal(true)}
              onPointerUp={() => setCompareOriginal(false)}
              onPointerLeave={() => setCompareOriginal(false)}
              onPointerCancel={() => setCompareOriginal(false)}
            >
              按住对比原图
            </button>
          </div>
        </main>

        {/* Right Inspector Panel (Desktop) / Bottom Tool Panel (Mobile) */}
        <section className="inspector-panel">
          {mode === 'process' && (
            <>
              <div className="panel-header">
                <span className="panel-title">图像处理示例</span>
                <span className="panel-sub">
                  {algorithm ? `当前：${ALGORITHM_LABELS[algorithm]}` : '未启用算法（原图）'}
                </span>
              </div>

              <div className="chip-row">
                {(Object.keys(ALGORITHM_LABELS) as ProcessAlgorithm[]).map((alg) => (
                  <button
                    key={alg}
                    className={`tool-chip ${algorithm === alg ? 'active' : ''}`}
                    onClick={() => {
                      if (!originalCanvas) {
                        showToast('请先导入图片');
                        return;
                      }
                      setAlgorithm((prev) => (prev === alg ? null : alg));
                    }}
                  >
                    {ALGORITHM_LABELS[alg]}
                  </button>
                ))}
              </div>

              {algorithm && (
                <>
                  <div className="slider-block">
                    <div className="slider-label-row">
                      <span>{algorithm === 'segment' ? '分割边缘羽化阈值' : '算法灵敏度阈值'}</span>
                      <span className="slider-value">{threshold}%</span>
                    </div>
                    <mdui-slider
                      min={10}
                      max={95}
                      step={1}
                      value={threshold}
                      onInput={(e: React.FormEvent<HTMLElement>) => {
                        const v = Number((e.currentTarget as HTMLInputElement).value);
                        if (!Number.isNaN(v)) setThreshold(Math.max(10, Math.min(95, Math.round(v))));
                      }}
                    />
                  </div>

                  {(algorithm === 'segment' || algorithm === 'edge') && (
                    <div className="slider-block">
                      <div className="slider-label-row">
                        <span>蒙版 / 叠加强度</span>
                        <span className="slider-value">{maskOpacity}%</span>
                      </div>
                      <mdui-slider
                        min={0}
                        max={100}
                        step={1}
                        value={maskOpacity}
                        onInput={(e: React.FormEvent<HTMLElement>) => {
                          const v = Number((e.currentTarget as HTMLInputElement).value);
                          if (!Number.isNaN(v)) setMaskOpacity(Math.max(0, Math.min(100, Math.round(v))));
                        }}
                      />
                    </div>
                  )}

                  {algorithm === 'segment' && (
                    <div className="switch-row">
                      <span>导出透明背景 PNG</span>
                      <mdui-switch
                        checked={transparentBg || undefined}
                        onChange={(e: React.FormEvent<HTMLElement>) =>
                          setTransparentBg(Boolean((e.currentTarget as HTMLInputElement).checked))
                        }
                      />
                    </div>
                  )}
                </>
              )}

              <div className="panel-actions-row">
                <mdui-button
                  variant="outlined"
                  disabled={!originalCanvas || undefined}
                  onClick={handleRestoreOriginal}
                >
                  还原原图
                </mdui-button>
                <mdui-button
                  variant="filled"
                  disabled={!processedCanvas || undefined}
                  onClick={handleApplyProcessing}
                >
                  应用处理结果
                </mdui-button>
              </div>
            </>
          )}

          {mode === 'transform' && (
            <>
              <div className="panel-header">
                <span className="panel-title">裁剪与旋转翻转</span>
                <span className="panel-sub">
                  {cropRect ? `${Math.round(cropRect.w)} × ${Math.round(cropRect.h)}` : '拖动四边与四角裁剪'}
                </span>
              </div>

              <div className="slider-block">
                <div className="slider-label-row">
                  <span>旋转与镜像翻转</span>
                </div>
                <div className="chip-row">
                  <button
                    className="tool-chip"
                    onClick={() => handleRotate(false)}
                  >
                    <RotateCcw size={14} /> 逆时针 90°
                  </button>
                  <button
                    className="tool-chip"
                    onClick={() => handleRotate(true)}
                  >
                    <RotateCw size={14} /> 顺时针 90°
                  </button>
                  <button
                    className="tool-chip"
                    onClick={() => handleFlip(true)}
                  >
                    <FlipHorizontal2 size={14} /> 水平镜像
                  </button>
                  <button
                    className="tool-chip"
                    onClick={() => handleFlip(false)}
                  >
                    <FlipVertical2 size={14} /> 垂直镜像
                  </button>
                </div>
              </div>

              <div className="slider-block">
                <div className="slider-label-row">
                  <span>裁剪比例</span>
                </div>
                <div className="chip-row">
                  {(
                    [
                      ['free', '自由'],
                      ['1:1', '1:1'],
                      ['4:3', '4:3'],
                      ['16:9', '16:9'],
                      ['3:4', '3:4'],
                    ] as [CropAspect, string][]
                  ).map(([aspect, label]) => (
                    <button
                      key={aspect}
                      className={`tool-chip ${cropAspect === aspect && cropRect ? 'active' : ''}`}
                      onClick={() => handleSelectCropAspect(aspect)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="panel-actions-row">
                <mdui-button
                  variant="outlined"
                  disabled={!originalCanvas || undefined}
                  onClick={() => {
                    if (!originalCanvas) return;
                    setCropAspect('free');
                    setCropRect(makeFullCropRect(originalCanvas));
                  }}
                >
                  重置选区
                </mdui-button>
                <mdui-button
                  variant="filled"
                  disabled={!cropRect || undefined}
                  onClick={handleApplyCrop}
                >
                  应用裁剪
                </mdui-button>
              </div>

              <mdui-button
                variant="tonal"
                disabled={!originalCanvas || undefined}
                onClick={handleRestoreOriginal}
              >
                还原为原始图片
              </mdui-button>
            </>
          )}

          {mode === 'mosaic' && (
            <>
              <div className="panel-header">
                <span className="panel-title">快速打码</span>
                <span className="panel-sub">
                  {mosaicShape === 'rect' ? '矩形框' : '画笔'} + {mosaicEffect === 'pixel' ? '块状马赛克' : '高斯模糊'}
                </span>
              </div>

              <div className="slider-block">
                <div className="slider-label-row">
                  <span>绘制方式</span>
                </div>
                <div className="chip-row">
                  <button
                    className={`tool-chip ${mosaicShape === 'rect' ? 'active' : ''}`}
                    onClick={() => setMosaicShape('rect')}
                  >
                    <Square size={14} /> 矩形框
                  </button>
                  <button
                    className={`tool-chip ${mosaicShape === 'brush' ? 'active' : ''}`}
                    onClick={() => setMosaicShape('brush')}
                  >
                    <PenTool size={14} /> 画笔
                  </button>
                </div>
              </div>

              <div className="slider-block">
                <div className="slider-label-row">
                  <span>打码效果</span>
                </div>
                <div className="chip-row">
                  <button
                    className={`tool-chip ${mosaicEffect === 'pixel' ? 'active' : ''}`}
                    onClick={() => setMosaicEffect('pixel')}
                  >
                    <Grid2x2 size={14} /> 块状马赛克
                  </button>
                  <button
                    className={`tool-chip ${mosaicEffect === 'blur' ? 'active' : ''}`}
                    onClick={() => setMosaicEffect('blur')}
                  >
                    <Sparkles size={14} /> 高斯模糊
                  </button>
                </div>
              </div>

              {mosaicEffect === 'pixel' ? (
                <div className="slider-block">
                  <div className="slider-label-row">
                    <span>马赛克颗粒大小</span>
                    <span className="slider-value">{mosaicPixelSize} px</span>
                  </div>
                  <mdui-slider
                    min={8}
                    max={42}
                    step={1}
                    value={mosaicPixelSize}
                    onInput={(e: React.FormEvent<HTMLElement>) => {
                      const v = Number((e.currentTarget as HTMLInputElement).value);
                      if (!Number.isNaN(v)) setMosaicPixelSize(Math.max(8, Math.min(42, Math.round(v))));
                    }}
                  />
                </div>
              ) : (
                <div className="slider-block">
                  <div className="slider-label-row">
                    <span>高斯模糊强度</span>
                    <span className="slider-value">{mosaicBlurRadius} px</span>
                  </div>
                  <mdui-slider
                    min={4}
                    max={30}
                    step={1}
                    value={mosaicBlurRadius}
                    onInput={(e: React.FormEvent<HTMLElement>) => {
                      const v = Number((e.currentTarget as HTMLInputElement).value);
                      if (!Number.isNaN(v)) setMosaicBlurRadius(Math.max(4, Math.min(30, Math.round(v))));
                    }}
                  />
                </div>
              )}

              {mosaicShape === 'brush' && (
                <div className="slider-block">
                  <div className="slider-label-row">
                    <span>涂抹画笔粗细</span>
                    <span className="slider-value">{mosaicBrushSize} px</span>
                  </div>
                  <mdui-slider
                    min={14}
                    max={72}
                    step={1}
                    value={mosaicBrushSize}
                    onInput={(e: React.FormEvent<HTMLElement>) => {
                      const v = Number((e.currentTarget as HTMLInputElement).value);
                      if (!Number.isNaN(v)) setMosaicBrushSize(Math.max(14, Math.min(72, Math.round(v))));
                    }}
                  />
                </div>
              )}

              <div className="panel-actions-row">
                <mdui-button
                  variant="outlined"
                  disabled={layers.length === 0 || undefined}
                  onClick={() =>
                    commitLayers(
                      layers.filter(
                        (l) =>
                          l.kind !== 'mosaic-rect' &&
                          l.kind !== 'mosaic-brush' &&
                          l.kind !== 'blur-rect' &&
                          l.kind !== 'blur-brush'
                      )
                    )
                  }
                >
                  清空打码
                </mdui-button>
                <mdui-button
                  variant="tonal"
                  disabled={!originalCanvas || undefined}
                  onClick={handleQuickSmartMosaic}
                >
                  一键智能打码
                </mdui-button>
              </div>
            </>
          )}

          {mode === 'annotate' && (
            <>
              <div className="panel-header">
                <span className="panel-title">快速批注</span>
                <span className="panel-sub">框选 · 箭头 · 文本 · 钢笔</span>
              </div>

              <div className="chip-row">
                <button
                  className={`tool-chip ${annotateTool === 'rect' ? 'active' : ''}`}
                  onClick={() => setAnnotateTool('rect')}
                >
                  <Square size={14} /> 矩形框
                </button>
                <button
                  className={`tool-chip ${annotateTool === 'arrow' ? 'active' : ''}`}
                  onClick={() => setAnnotateTool('arrow')}
                >
                  <ArrowUpRight size={14} /> 箭头
                </button>
                <button
                  className={`tool-chip ${annotateTool === 'text' ? 'active' : ''}`}
                  onClick={() => setAnnotateTool('text')}
                >
                  <Type size={14} /> 文本
                </button>
                <button
                  className={`tool-chip ${annotateTool === 'pen' ? 'active' : ''}`}
                  onClick={() => setAnnotateTool('pen')}
                >
                  <PenTool size={14} /> 钢笔
                </button>
                <button
                  className={`tool-chip ${annotateTool === 'eraser' ? 'active' : ''}`}
                  onClick={() => setAnnotateTool('eraser')}
                >
                  <Eraser size={14} /> 橡皮擦
                </button>
              </div>

              <div className="slider-block">
                <div className="slider-label-row">
                  <span>批注颜色</span>
                  <span className="slider-value">{strokeColor.toUpperCase()}</span>
                </div>
                <div className="stroke-colors-row">
                  {STROKE_COLORS.map((c) => (
                    <button
                      key={c}
                      className={`color-dot-btn ${strokeColor.toLowerCase() === c.toLowerCase() ? 'active' : ''}`}
                      style={{ background: c }}
                      onClick={() => setStrokeColor(c)}
                    />
                  ))}
                  <label className="color-picker-wrap" title="自定义颜色选择器">
                    <input
                      type="color"
                      className="color-picker-input"
                      value={strokeColor}
                      onChange={(e) => setStrokeColor(e.target.value)}
                    />
                    <span>自定义</span>
                  </label>
                </div>
              </div>

              {annotateTool === 'text' ? (
                <>
                  <div className="slider-block">
                    <div className="slider-label-row">
                      <span>批注文本内容</span>
                      <span className="slider-value">点击图片放置</span>
                    </div>
                    <textarea
                      className="annotate-textarea"
                      value={annotateText}
                      placeholder="输入要添加的批注文字（支持换行），再点击图片放置..."
                      onChange={(e) => setAnnotateText(e.target.value)}
                    />
                  </div>

                  <div className="slider-block">
                    <div className="slider-label-row">
                      <span>文字大小</span>
                      <span className="slider-value">{textFontSize} px</span>
                    </div>
                    <mdui-slider
                      min={14}
                      max={64}
                      step={1}
                      value={textFontSize}
                      onInput={(e: React.FormEvent<HTMLElement>) => {
                        const v = Number((e.currentTarget as HTMLInputElement).value);
                        if (!Number.isNaN(v)) setTextFontSize(Math.max(14, Math.min(64, Math.round(v))));
                      }}
                    />
                  </div>

                  <div className="switch-row">
                    <span>文字半透明底框</span>
                    <mdui-switch
                      checked={textWithBg || undefined}
                      onChange={(e: React.FormEvent<HTMLElement>) =>
                        setTextWithBg(Boolean((e.currentTarget as HTMLInputElement).checked))
                      }
                    />
                  </div>

                  <mdui-button
                    variant="tonal"
                    disabled={!originalCanvas || !annotateText.trim() || undefined}
                    onClick={() => {
                      if (!activeBaseCanvas || !annotateText.trim()) return;
                      const content = annotateText.trim();
                      const scaleFactor = Math.max(1, activeBaseCanvas.width / 760);
                      const preview = content.length > 8 ? `${content.slice(0, 8)}…` : content;
                      handleAddLayer({
                        id: `text-${Date.now()}`,
                        kind: 'text',
                        label: `文本：${preview}`,
                        x: Math.round(activeBaseCanvas.width * 0.35),
                        y: Math.round(activeBaseCanvas.height * 0.45),
                        text: content,
                        color: strokeColor,
                        fontSize: Math.round(textFontSize * scaleFactor),
                        withBackground: textWithBg,
                      });
                      showToast('已添加文本批注到画布');
                    }}
                  >
                    添加到画布中心
                  </mdui-button>
                </>
              ) : (
                <div className="slider-block">
                  <div className="slider-label-row">
                    <span>线条粗细</span>
                    <span className="slider-value">{strokeWidth} px</span>
                  </div>
                  <mdui-slider
                    min={2}
                    max={14}
                    step={1}
                    value={strokeWidth}
                    onInput={(e: React.FormEvent<HTMLElement>) => {
                      const v = Number((e.currentTarget as HTMLInputElement).value);
                      if (!Number.isNaN(v)) setStrokeWidth(Math.max(2, Math.min(14, Math.round(v))));
                    }}
                  />
                </div>
              )}

              {layers.length > 0 && (
                <div className="layer-list">
                  <div className="panel-header">
                    <span className="panel-title" style={{ fontSize: '12px' }}>
                      当前图层 ({layers.length})
                    </span>
                    <button
                      className="mini-action-btn"
                      style={{ color: 'rgb(var(--mdui-color-primary))' }}
                      onClick={() => commitLayers([])}
                    >
                      清空全部
                    </button>
                  </div>
                  {layers
                    .slice(-5)
                    .reverse()
                    .map((l, idx) => (
                      <div key={l.id} className="layer-row">
                        <span>
                          {l.label} #{layers.length - idx}
                        </span>
                        <button
                          className="layer-delete-btn"
                          title="删除图层"
                          onClick={() => handleRemoveLayer(l.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                </div>
              )}
            </>
          )}

          {mode === 'pen' && (
            <>
              <div className="panel-header">
                <span className="panel-title">简易钢笔工具</span>
                <span className="panel-sub">平滑抗锯齿曲线</span>
              </div>

              <div className="chip-row">
                <button
                  className={`tool-chip ${penStyle === 'ballpoint' ? 'active' : ''}`}
                  onClick={() => setPenStyle('ballpoint')}
                >
                  圆珠钢笔
                </button>
                <button
                  className={`tool-chip ${penStyle === 'highlighter' ? 'active' : ''}`}
                  onClick={() => setPenStyle('highlighter')}
                >
                  荧光笔
                </button>
                <button
                  className={`tool-chip ${penStyle === 'dashed' ? 'active' : ''}`}
                  onClick={() => setPenStyle('dashed')}
                >
                  虚线笔
                </button>
                <button
                  className={`tool-chip ${penStyle === 'eraser' ? 'active' : ''}`}
                  onClick={() => setPenStyle('eraser')}
                >
                  <Eraser size={14} /> 橡皮
                </button>
              </div>

              <div className="stroke-colors-row">
                {STROKE_COLORS.map((c) => (
                  <button
                    key={c}
                    className={`color-dot-btn ${strokeColor === c ? 'active' : ''}`}
                    style={{ background: c }}
                    onClick={() => setStrokeColor(c)}
                  />
                ))}
              </div>

              <div className="slider-block">
                <div className="slider-label-row">
                  <span>笔尖粗细</span>
                  <span className="slider-value">{strokeWidth} px</span>
                </div>
                <mdui-slider
                  min={2}
                  max={16}
                  step={1}
                  value={strokeWidth}
                  onInput={(e: React.FormEvent<HTMLElement>) => {
                    const v = Number((e.currentTarget as HTMLInputElement).value);
                    if (!Number.isNaN(v)) setStrokeWidth(Math.max(2, Math.min(16, Math.round(v))));
                  }}
                />
              </div>

              <div className="panel-actions-row">
                <mdui-button
                  variant="outlined"
                  disabled={layers.filter((l) => l.kind === 'pen').length === 0 || undefined}
                  onClick={() => commitLayers(layers.filter((l) => l.kind !== 'pen'))}
                >
                  清除笔迹
                </mdui-button>
                <mdui-button
                  variant="filled"
                  disabled={!originalCanvas || undefined}
                  onClick={handleExportImage}
                >
                  保存 PNG
                </mdui-button>
              </div>
            </>
          )}
        </section>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="mobile-nav">
        {modeItems.map((item) => (
          <button
            key={item.id}
            className={`nav-item-btn ${mode === item.id ? 'active' : ''}`}
            onClick={() => handleSwitchMode(item.id)}
          >
            <span className="nav-pill">{item.icon}</span>
            <span>{item.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
};
