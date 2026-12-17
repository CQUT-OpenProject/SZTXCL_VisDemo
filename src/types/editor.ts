export type EditorMode = 'process' | 'transform' | 'mosaic' | 'annotate' | 'pen';

export type CropAspect = 'free' | '1:1' | '4:3' | '16:9' | '3:4';

export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type ProcessAlgorithm = 'segment' | 'edge' | 'detect' | 'match';

export type MosaicShape = 'rect' | 'brush';

export type MosaicEffect = 'pixel' | 'blur';

export type AnnotateTool = 'rect' | 'arrow' | 'text' | 'pen' | 'eraser';

export type PenStyle = 'ballpoint' | 'highlighter' | 'dashed' | 'eraser';

export interface ThemeSeed {
  id: string;
  name: string;
  hex: string;
}

export const THEME_SEEDS: ThemeSeed[] = [
  { id: 'purple', name: '经典紫', hex: '#6750A4' },
  { id: 'blue', name: '科技蓝', hex: '#0061A4' },
  { id: 'green', name: '森林绿', hex: '#386A20' },
  { id: 'orange', name: '活力橙', hex: '#9C4100' },
  { id: 'pink', name: '樱花粉', hex: '#984061' },
  { id: 'teal', name: '深海青', hex: '#006874' },
];

export const STROKE_COLORS: string[] = [
  '#E53935',
  '#FB8C00',
  '#FDD835',
  '#43A047',
  '#1E88E5',
  '#1D1B20',
  '#FFFFFF',
];

export interface Point {
  x: number;
  y: number;
}

export type LayerItem =
  | {
      id: string;
      kind: 'rect';
      label: string;
      x: number;
      y: number;
      w: number;
      h: number;
      color: string;
      strokeWidth: number;
    }
  | {
      id: string;
      kind: 'arrow';
      label: string;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      color: string;
      strokeWidth: number;
    }
  | {
      id: string;
      kind: 'text';
      label: string;
      x: number;
      y: number;
      text: string;
      color: string;
      fontSize: number;
      withBackground: boolean;
    }
  | {
      id: string;
      kind: 'pen';
      label: string;
      points: Point[];
      color: string;
      strokeWidth: number;
      penStyle: Exclude<PenStyle, 'eraser'>;
    }
  | {
      id: string;
      kind: 'mosaic-rect';
      label: string;
      x: number;
      y: number;
      w: number;
      h: number;
      pixelSize: number;
    }
  | {
      id: string;
      kind: 'mosaic-brush';
      label: string;
      points: Point[];
      brushSize: number;
      pixelSize: number;
    }
  | {
      id: string;
      kind: 'blur-rect';
      label: string;
      x: number;
      y: number;
      w: number;
      h: number;
      blurRadius: number;
    }
  | {
      id: string;
      kind: 'blur-brush';
      label: string;
      points: Point[];
      brushSize: number;
      blurRadius: number;
    };

export interface DetectionBox {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  confidence: number;
}

export interface ProcessStats {
  algorithm: ProcessAlgorithm;
  summary: string;
  elapsedMs: number;
}
