import React, { useRef } from 'react';

export interface RotaryKnobProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  colorScheme?: 'grey' | 'cream' | 'dark';
  size?: number;
  disabled?: boolean;
  onChange: (next: number) => void;
  testId?: string;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function snapToStep(val: number, min: number, step: number): number {
  const n = Math.round((val - min) / step);
  const res = min + n * step;
  const decimals = (step.toString().split('.')[1] ?? '').length;
  return Number(res.toFixed(Math.min(4, decimals + 1)));
}

export function RotaryKnob({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  colorScheme = 'cream',
  size = 46,
  disabled = false,
  onChange,
  testId,
}: RotaryKnobProps) {
  const dragRef = useRef<{ startY: number; startVal: number } | null>(null);

  const norm = max > min ? (value - min) / (max - min) : 0;
  // Sweep from -135 deg (min) to +135 deg (max)
  const angleDeg = -135 + clamp(norm, 0, 1) * 270;

  const palette =
    colorScheme === 'grey'
      ? { outer: '#647080', inner: '#94a0ae', tick: '#0f172a' }
      : colorScheme === 'dark'
        ? { outer: '#1e293b', inner: '#334155', tick: '#3fe4ff' }
        : { outer: '#cfc4a4', inner: '#ebe2c7', tick: '#1f2937' };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { startY: e.clientY, startVal: value };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || disabled) return;
    const dy = dragRef.current.startY - e.clientY;
    const range = max - min;
    const delta = (dy / 140) * range;
    const raw = clamp(dragRef.current.startVal + delta, min, max);
    const snapped = snapToStep(raw, min, step);
    if (snapped !== value) onChange(snapped);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.preventDefault();
    const dir = e.deltaY < 0 ? 1 : -1;
    const next = snapToStep(clamp(value + dir * step, min, max), min, step);
    onChange(next);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
      e.preventDefault();
      onChange(snapToStep(clamp(value + step, min, max), min, step));
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      e.preventDefault();
      onChange(snapToStep(clamp(value - step, min, max), min, step));
    }
  };

  const precision = step < 0.1 ? 2 : step < 1 ? 1 : 0;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 3,
        userSelect: 'none',
      }}
    >
      <span className="mono" style={{ fontSize: 9.5, letterSpacing: '0.05em', color: 'var(--ink-dim)' }}>
        {label}
      </span>

      <div
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        data-testid={testId}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onWheel={handleWheel}
        onKeyDown={handleKeyDown}
        title={`Drag vertically, scroll, or use arrow keys (${min}..${max} ${unit})`}
        style={{
          width: size,
          height: size,
          cursor: disabled ? 'not-allowed' : 'ns-resize',
          outline: 'none',
          opacity: disabled ? 0.5 : 1,
        }}
      >
        <svg width={size} height={size} viewBox="-30 -30 60 60">
          {[-135, -90, -45, 0, 45, 90, 135].map((deg) => {
            const rad = ((deg - 90) * Math.PI) / 180;
            return (
              <line
                key={deg}
                x1={Math.cos(rad) * 23}
                y1={Math.sin(rad) * 23}
                x2={Math.cos(rad) * 27}
                y2={Math.sin(rad) * 27}
                stroke="rgba(255,255,255,0.28)"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
            );
          })}

          <g transform={`rotate(${angleDeg})`}>
            <circle cx="0" cy="0" r="19" fill={palette.outer} stroke="#0f172a" strokeWidth="1.5" />
            <circle cx="0" cy="0" r="14.5" fill={palette.inner} stroke="rgba(0,0,0,0.2)" strokeWidth="1" />
            <line
              x1="0"
              y1="-4"
              x2="0"
              y2="-17.5"
              stroke={palette.tick}
              strokeWidth="2.6"
              strokeLinecap="round"
            />
          </g>
        </svg>
      </div>

      <span className="mono" style={{ fontSize: 10.5, color: 'var(--ink)' }}>
        {value.toFixed(precision)}
        {unit}
      </span>
    </div>
  );
}
