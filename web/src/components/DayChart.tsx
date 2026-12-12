import React from 'react';
import { formatHour } from '../solar/solarMath';
import { DaySimulationResult } from '../types/solar';

interface DayChartProps {
  dayResult: DaySimulationResult;
  currentHour: number;
  onSelectHour: (hour: number) => void;
}

export const DayChart: React.FC<DayChartProps> = ({ dayResult, currentHour, onSelectHour }) => {
  const steps = dayResult.steps;
  if (steps.length === 0) return null;

  const width = 520;
  const height = 160;
  const pad = { top: 14, right: 14, bottom: 26, left: 36 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const minH = steps[0].hour_local;
  const maxH = steps[steps.length - 1].hour_local;
  const maxKw = Math.max(1, dayResult.peak_unshaded_kw * 1.12);

  const xFor = (h: number) => pad.left + ((h - minH) / Math.max(1, maxH - minH)) * plotW;
  const yFor = (kw: number) => pad.top + plotH - (kw / maxKw) * plotH;

  const unshadedPts = steps.map((s) => `${xFor(s.hour_local).toFixed(1)},${yFor(s.unshaded_power_kw).toFixed(1)}`).join(' ');
  const effectivePts = steps.map((s) => `${xFor(s.hour_local).toFixed(1)},${yFor(s.effective_power_kw).toFixed(1)}`).join(' ');

  const effectiveArea = [
    `${xFor(minH).toFixed(1)},${(pad.top + plotH).toFixed(1)}`,
    effectivePts,
    `${xFor(maxH).toFixed(1)},${(pad.top + plotH).toFixed(1)}`,
  ].join(' ');

  const curX = xFor(Math.min(maxH, Math.max(minH, currentHour)));

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="day-chart-svg"
      onClick={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const relX = ((e.clientX - rect.left) / rect.width) * width;
        const clamped = Math.min(pad.left + plotW, Math.max(pad.left, relX));
        const h = minH + ((clamped - pad.left) / plotW) * (maxH - minH);
        onSelectHour(Math.round(h * 4) / 4);
      }}
    >
      {/* Horizontal grid */}
      {[0, 0.5, 1].map((f) => {
        const y = pad.top + plotH * (1 - f);
        const val = (maxKw * f).toFixed(1);
        return (
          <g key={f}>
            <line x1={pad.left} y1={y} x2={pad.left + plotW} y2={y} stroke="#334155" strokeDasharray="3 3" />
            <text x={pad.left - 6} y={y + 3} textAnchor="end" fill="#94a3b8" fontSize="10">
              {val}
            </text>
          </g>
        );
      })}

      {/* Effective power fill */}
      <polygon points={effectiveArea} fill="rgba(56, 189, 248, 0.22)" />

      {/* Unshaded potential line */}
      <polyline
        fill="none"
        stroke="#f59e0b"
        strokeWidth="1.75"
        strokeDasharray="4 3"
        points={unshadedPts}
      />

      {/* Effective power line */}
      <polyline fill="none" stroke="#38bdf8" strokeWidth="2.25" points={effectivePts} />

      {/* Current time cursor */}
      <line x1={curX} y1={pad.top} x2={curX} y2={pad.top + plotH} stroke="#f8fafc" strokeWidth="1.25" />

      {/* X-axis labels */}
      {[6, 9, 12, 15, 18].map((h) => (
        <text key={h} x={xFor(h)} y={height - 6} textAnchor="middle" fill="#94a3b8" fontSize="10">
          {formatHour(h)}
        </text>
      ))}
    </svg>
  );
};
