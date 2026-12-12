import React from 'react';
import { AnnualResult } from '../types/solar';

interface AnnualChartProps {
  annual: AnnualResult;
}

export const AnnualChart: React.FC<AnnualChartProps> = ({ annual }) => {
  const months = annual.months;
  if (months.length === 0) return null;

  const width = 520;
  const height = 165;
  const pad = { top: 14, right: 12, bottom: 26, left: 40 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxKwh = Math.max(10, ...months.map((m) => m.unshaded_energy_kwh)) * 1.1;
  const barStep = plotW / months.length;
  const barW = barStep * 0.62;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="day-chart-svg" style={{ cursor: 'default' }}>
      {[0, 0.5, 1].map((f) => {
        const y = pad.top + plotH * (1 - f);
        const val = Math.round(maxKwh * f);
        return (
          <g key={f}>
            <line x1={pad.left} y1={y} x2={pad.left + plotW} y2={y} stroke="#334155" strokeDasharray="3 3" />
            <text x={pad.left - 6} y={y + 3} textAnchor="end" fill="#94a3b8" fontSize="9">
              {val}
            </text>
          </g>
        );
      })}

      {months.map((m, i) => {
        const x = pad.left + i * barStep + (barStep - barW) * 0.5;
        const effH = (m.effective_energy_kwh / maxKwh) * plotH;
        const lossH = (m.shading_loss_kwh / maxKwh) * plotH;
        const effY = pad.top + plotH - effH;
        const lossY = effY - lossH;

        return (
          <g key={m.month}>
            <rect x={x} y={effY} width={barW} height={effH} rx={2} fill="#38bdf8" />
            {lossH > 0.5 && (
              <rect x={x} y={lossY} width={barW} height={lossH} rx={2} fill="#fb923c" opacity={0.85} />
            )}
            <text
              x={x + barW * 0.5}
              y={height - 7}
              textAnchor="middle"
              fill="#94a3b8"
              fontSize="9"
            >
              {m.month_name}
            </text>
          </g>
        );
      })}
    </svg>
  );
};
