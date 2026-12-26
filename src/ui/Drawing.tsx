import { useRef } from 'preact/hooks';
import { DRAWING_SIZE, MAX_DRAWING_NUMBERS } from '../engine/game';

/** Ignore movements smaller than this, which keeps drawings small. */
const MIN_STEP = 6;

const pathOf = (stroke: number[]) => {
  // A tap has one point: draw a zero-length line so the round cap shows a dot.
  const points = stroke.length === 2 ? [...stroke, ...stroke] : stroke;
  return `M${points.join(' ')}`;
};

export function Drawing({ strokes, label }: { strokes: number[][]; label: string }) {
  return (
    <svg class="drawing" viewBox={`0 0 ${DRAWING_SIZE} ${DRAWING_SIZE}`} role="img" aria-label={label}>
      {strokes.map((stroke, i) => <path key={i} d={pathOf(stroke)} />)}
    </svg>
  );
}

export function DrawingPad({ strokes, onChange }: { strokes: number[][]; onChange: (s: number[][]) => void }) {
  // Pointer events can outpace rendering, so the live copy is kept outside state.
  const live = useRef(strokes);
  live.current = strokes;
  const pointer = useRef<number | null>(null);

  const set = (next: number[][]) => {
    live.current = next;
    onChange(next);
  };
  const point = (e: PointerEvent): [number, number] => {
    const box = (e.currentTarget as Element).getBoundingClientRect();
    const scale = (v: number, size: number) =>
      Math.round(Math.min(1, Math.max(0, v / size)) * DRAWING_SIZE);
    return [scale(e.clientX - box.left, box.width), scale(e.clientY - box.top, box.height)];
  };
  const hasRoom = () => live.current.reduce((n, s) => n + s.length, 0) + 2 <= MAX_DRAWING_NUMBERS;
  const release = (e: PointerEvent) => {
    if (e.pointerId === pointer.current) pointer.current = null;
  };

  return (
    <div class="pad">
      <svg
        class="drawing"
        data-testid="pad"
        viewBox={`0 0 ${DRAWING_SIZE} ${DRAWING_SIZE}`}
        onPointerDown={(e) => {
          if (pointer.current !== null || !hasRoom()) return;
          pointer.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          set([...live.current, point(e)]);
        }}
        onPointerMove={(e) => {
          if (e.pointerId !== pointer.current || !hasRoom()) return;
          const stroke = live.current.at(-1);
          if (!stroke) return;
          const [x, y] = point(e);
          if (Math.hypot(x - stroke.at(-2)!, y - stroke.at(-1)!) < MIN_STEP) return;
          set([...live.current.slice(0, -1), [...stroke, x, y]]);
        }}
        onPointerUp={release}
        onPointerCancel={release}
      >
        {strokes.map((stroke, i) => <path key={i} d={pathOf(stroke)} />)}
      </svg>
      <div class="row">
        <button type="button" disabled={!strokes.length} onClick={() => set(strokes.slice(0, -1))}>Undo</button>
        <button type="button" disabled={!strokes.length} onClick={() => set([])}>Clear</button>
      </div>
    </div>
  );
}
