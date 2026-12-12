import { formatHour } from './solarMath';
import {
  AnnualResult,
  DaySimulationResult,
  FinancialResult,
  InstantResult,
  SimulationConfig,
} from '../types/solar';

export function downloadCsvReport(
  config: SimulationConfig,
  dayResult: DaySimulationResult,
  annual: AnnualResult,
): void {
  const lines: string[] = [
    `# Solar Shadowing Report,Date,${config.date},Lat,${config.latitude_deg},Lon,${config.longitude_deg}`,
    '',
    'Hourly Simulation',
    'Hour,Time,Elevation(deg),Azimuth(deg),DNI(W/m2),GHI(W/m2),Shaded(%),Unshaded(kW),Effective(kW),Loss(%)',
  ];

  for (const s of dayResult.steps) {
    lines.push(
      [
        s.hour_local,
        formatHour(s.hour_local),
        s.solar.elevation_deg,
        s.solar.azimuth_deg,
        s.solar.dni_w_m2,
        s.solar.ghi_w_m2,
        (s.avg_shaded_fraction * 100).toFixed(1),
        s.unshaded_power_kw,
        s.effective_power_kw,
        s.shading_loss_pct,
      ].join(','),
    );
  }

  lines.push('', 'Monthly Breakdown', 'Month,Days,Unshaded(kWh),Effective(kWh),ShadingLoss(kWh),Loss(%)');
  for (const m of annual.months) {
    lines.push(
      [
        m.month_name,
        m.days,
        m.unshaded_energy_kwh,
        m.effective_energy_kwh,
        m.shading_loss_kwh,
        m.shading_loss_pct,
      ].join(','),
    );
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `solar_shadow_report_${config.date}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function openPrintablePdfReport(
  config: SimulationConfig,
  instant: InstantResult,
  dayResult: DaySimulationResult,
  annual: AnnualResult,
  financials: FinancialResult,
): void {
  const win = window.open('', '_blank', 'width=960,height=800');
  if (!win) return;

  const heatmapsHtml = instant.panels
    .map((p) => {
      const cells = p.shadow_grid
        .map(
          (row) =>
            `<div style="display:flex;gap:3px;">${row
              .map(
                (shaded) =>
                  `<div style="width:18px;height:14px;border-radius:2px;background:${
                    shaded ? '#1e3a8a' : '#facc15'
                  };"></div>`,
              )
              .join('')}</div>`,
        )
        .join('');
      return `
        <div style="border:1px solid #cbd5e1;border-radius:8px;padding:10px;margin-bottom:10px;">
          <div style="display:flex;justify-content:space-between;font-weight:600;margin-bottom:6px;">
            <span>${p.panel_name}</span>
            <span>Shaded: ${(p.shaded_fraction * 100).toFixed(1)}% | Effective: ${p.effective_power_kw.toFixed(2)} kW</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:3px;">${cells}</div>
        </div>`;
    })
    .join('');

  const monthRows = annual.months
    .map(
      (m) =>
        `<tr><td>${m.month_name}</td><td>${m.unshaded_energy_kwh}</td><td>${m.effective_energy_kwh}</td><td>${m.shading_loss_kwh}</td><td>${m.shading_loss_pct}%</td></tr>`,
    )
    .join('');

  win.document.write(`<!doctype html>
<html>
<head>
  <title>Solar Shadowing Report - ${config.date}</title>
  <style>
    body { font-family: Inter, system-ui, sans-serif; color: #0f172a; padding: 28px; max-width: 860px; margin: auto; }
    h1 { margin: 0 0 6px; font-size: 22px; }
    .meta { color: #475569; font-size: 13px; margin-bottom: 18px; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 20px; }
    .card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; }
    .lbl { font-size: 11px; color: #64748b; text-transform: uppercase; }
    .val { font-size: 17px; font-weight: 700; margin-top: 3px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 8px; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 6px 8px; text-align: left; }
    th { background: #f8fafc; }
    @media print { button { display: none; } }
  </style>
</head>
<body>
  <div style="display:flex;justify-content:space-between;align-items:center;">
    <div>
      <h1>Solar Shadowing & Yield Report</h1>
      <div class="meta">Site: ${config.latitude_deg.toFixed(4)}°, ${config.longitude_deg.toFixed(4)}° | Date: ${config.date} | Snapshot: ${formatHour(instant.hour_local)}</div>
    </div>
    <button onclick="window.print()" style="padding:8px 14px;cursor:pointer;">Print / Save PDF</button>
  </div>

  <div class="grid">
    <div class="card"><div class="lbl">Daily Effective</div><div class="val">${dayResult.effective_energy_kwh} kWh</div></div>
    <div class="card"><div class="lbl">Annual Effective</div><div class="val">${annual.effective_energy_kwh} kWh</div></div>
    <div class="card"><div class="lbl">Annual Shading Loss</div><div class="val">${annual.shading_loss_pct}%</div></div>
    <div class="card"><div class="lbl">Payback / LCOE</div><div class="val">${financials.simple_payback_years ?? 'N/A'} yr · $${financials.lcoe_per_kwh}</div></div>
  </div>

  <h2 style="font-size:15px;margin:16px 0 8px;">Array Shadow Heatmaps (Gold = Sunlit, Blue = Shaded)</h2>
  ${heatmapsHtml}

  <h2 style="font-size:15px;margin:18px 0 8px;">Monthly Yield Breakdown</h2>
  <table>
    <thead><tr><th>Month</th><th>Unshaded (kWh)</th><th>Effective (kWh)</th><th>Loss (kWh)</th><th>Loss (%)</th></tr></thead>
    <tbody>${monthRows}</tbody>
  </table>
</body>
</html>`);
  win.document.close();
}
