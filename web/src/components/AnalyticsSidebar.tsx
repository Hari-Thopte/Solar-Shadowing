import React from 'react';
import { formatHour } from '../solar/solarMath';
import {
  AnnualResult,
  DaySimulationResult,
  FinancialParams,
  FinancialResult,
  InstantResult,
} from '../types/solar';
import { AnnualChart } from './AnnualChart';
import { DayChart } from './DayChart';

interface AnalyticsSidebarProps {
  pythonStatus: string | null;
  rightTab: 'day' | 'annual';
  onChangeTab: (tab: 'day' | 'annual') => void;
  hourLocal: number;
  onSelectHour: (h: number) => void;
  instant: InstantResult;
  dayResult: DaySimulationResult;
  annualResult: AnnualResult;
  financialParams: FinancialParams;
  financialResult: FinancialResult;
  onChangeFinancialParams: (params: FinancialParams) => void;
}

export const AnalyticsSidebar: React.FC<AnalyticsSidebarProps> = ({
  pythonStatus,
  rightTab,
  onChangeTab,
  hourLocal,
  onSelectHour,
  instant,
  dayResult,
  annualResult,
  financialParams,
  financialResult,
  onChangeFinancialParams,
}) => (
  <aside className="sidebar sidebar-right">
    {pythonStatus && <div className="api-status">{pythonStatus}</div>}

    <div className="tab-bar">
      <button
        type="button"
        className={`tab-btn ${rightTab === 'day' ? 'active' : ''}`}
        onClick={() => onChangeTab('day')}
      >
        Day & Heatmap
      </button>
      <button
        type="button"
        className={`tab-btn ${rightTab === 'annual' ? 'active' : ''}`}
        onClick={() => onChangeTab('annual')}
      >
        Annual & Finance
      </button>
    </div>

    {rightTab === 'day' ? (
      <>
        <section className="panel-card">
          <div className="panel-title">Instant Output ({formatHour(hourLocal)})</div>
          <div className="metric-grid">
            <div className="metric-box">
              <div className="metric-label">Effective Power</div>
              <div className="metric-value accent">{instant.effective_power_kw.toFixed(2)} kW</div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Unshaded Potential</div>
              <div className="metric-value">{instant.unshaded_power_kw.toFixed(2)} kW</div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Array Shaded</div>
              <div className="metric-value warn">
                {(instant.avg_shaded_fraction * 100).toFixed(1)}%
              </div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Shading Loss</div>
              <div className="metric-value warn">{instant.shading_loss_pct.toFixed(1)}%</div>
            </div>
          </div>
        </section>

        <section className="panel-card">
          <div className="panel-title">Full-Day Energy Yield</div>
          <div className="metric-grid">
            <div className="metric-box">
              <div className="metric-label">Effective Yield</div>
              <div className="metric-value accent">{dayResult.effective_energy_kwh} kWh</div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Unshaded Yield</div>
              <div className="metric-value">{dayResult.unshaded_energy_kwh} kWh</div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Daily Loss</div>
              <div className="metric-value warn">
                {dayResult.shading_loss_kwh} kWh ({dayResult.shading_loss_pct}%)
              </div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Peak Power</div>
              <div className="metric-value">{dayResult.peak_effective_kw} kW</div>
            </div>
          </div>
        </section>

        <section className="panel-card">
          <div className="panel-title">
            <span>Hourly Power Curve (kW)</span>
            <span style={{ fontSize: 10, color: '#64748b' }}>Click to scrub</span>
          </div>
          <DayChart dayResult={dayResult} currentHour={hourLocal} onSelectHour={onSelectHour} />
        </section>

        <section className="panel-card">
          <div className="panel-title">
            <span>Array Shadow Heatmaps</span>
            <span style={{ fontSize: 10, color: '#64748b' }}>Gold=Sun · Blue=Shade</span>
          </div>
          <div className="object-list">
            {instant.panels.map((p) => (
              <div
                key={p.panel_id}
                style={{
                  background: '#0b1120',
                  border: '1px solid #1e293b',
                  borderRadius: 6,
                  padding: '8px 10px',
                  fontSize: 12,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600 }}>
                  <span>{p.panel_name}</span>
                  <span style={{ color: '#38bdf8' }}>{p.effective_power_kw.toFixed(2)} kW</span>
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 11,
                    color: '#94a3b8',
                    marginTop: 3,
                    marginBottom: 6,
                  }}
                >
                  <span>Shaded: {(p.shaded_fraction * 100).toFixed(1)}%</span>
                  <span>POA: {p.effective_poa_w_m2.toFixed(0)} W/m²</span>
                </div>
                <div className="heatmap-grid">
                  {p.shadow_grid.map((row, rIdx) => (
                    <div key={rIdx} className="heatmap-row">
                      {row.map((shaded, cIdx) => (
                        <div
                          key={cIdx}
                          className={`heatmap-cell ${shaded ? 'shaded' : 'sunlit'}`}
                        />
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      </>
    ) : (
      <>
        <section className="panel-card">
          <div className="panel-title">Annual Yield ({annualResult.year})</div>
          <div className="metric-grid">
            <div className="metric-box">
              <div className="metric-label">Annual Effective</div>
              <div className="metric-value accent">
                {annualResult.effective_energy_kwh.toLocaleString()} kWh
              </div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Unshaded Potential</div>
              <div className="metric-value">
                {annualResult.unshaded_energy_kwh.toLocaleString()} kWh
              </div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Annual Shading Loss</div>
              <div className="metric-value warn">{annualResult.shading_loss_pct}%</div>
            </div>
            <div className="metric-box">
              <div className="metric-label">System DC Size</div>
              <div className="metric-value">{financialResult.system_dc_kw} kW</div>
            </div>
          </div>
        </section>

        <section className="panel-card">
          <div className="panel-title">Monthly Breakdown (kWh)</div>
          <AnnualChart annual={annualResult} />
        </section>

        <section className="panel-card">
          <div className="panel-title">Financial Model</div>
          <div className="field-grid">
            <div className="field">
              <label>Rate ($/kWh)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={financialParams.electricity_rate_per_kwh}
                onChange={(e) =>
                  onChangeFinancialParams({
                    ...financialParams,
                    electricity_rate_per_kwh: Number(e.target.value),
                  })
                }
              />
            </div>
            <div className="field">
              <label>Cost ($/kW)</label>
              <input
                type="number"
                step="50"
                min="0"
                value={financialParams.system_cost_per_kw}
                onChange={(e) =>
                  onChangeFinancialParams({
                    ...financialParams,
                    system_cost_per_kw: Number(e.target.value),
                  })
                }
              />
            </div>
          </div>
          <div className="metric-grid">
            <div className="metric-box">
              <div className="metric-label">Simple Payback</div>
              <div className="metric-value accent">
                {financialResult.simple_payback_years ?? 'N/A'} yr
              </div>
            </div>
            <div className="metric-box">
              <div className="metric-label">LCOE</div>
              <div className="metric-value">${financialResult.lcoe_per_kwh}/kWh</div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Annual Net Savings</div>
              <div className="metric-value">${financialResult.annual_net_savings}/yr</div>
            </div>
            <div className="metric-box">
              <div className="metric-label">25-Yr Net Profit</div>
              <div className="metric-value accent">
                ${Math.round(financialResult.lifetime_net_savings).toLocaleString()}
              </div>
            </div>
          </div>
        </section>
      </>
    )}
  </aside>
);
