export type ObstacleKind = 'box' | 'tree' | 'wall';

export interface Obstacle {
  id: string;
  name: string;
  kind: ObstacleKind;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  y_base: number;
}

export interface PanelArray {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  tilt_deg: number;
  azimuth_deg: number;
  rated_efficiency: number;
}

export interface SimulationConfig {
  latitude_deg: number;
  longitude_deg: number;
  date: string; // YYYY-MM-DD
  timezone_offset_hours: number;
  albedo: number;
  ambient_temp_c?: number;
  temp_coeff_per_c?: number;
  noct_c?: number;
  weather_derate_factor?: number;
}

export interface SolarPosition {
  elevation_deg: number;
  azimuth_deg: number;
  zenith_deg: number;
  declination_deg: number;
  hour_angle_deg: number;
  air_mass: number;
  dni_w_m2: number;
  dhi_w_m2: number;
  ghi_w_m2: number;
  is_daylight: boolean;
}

export interface PanelInstantResult {
  panel_id: string;
  panel_name: string;
  area_m2: number;
  shaded_fraction: number;
  shadow_grid: boolean[][]; // rows x cols (true = shaded)
  beam_poa_w_m2: number;
  diffuse_poa_w_m2: number;
  unshaded_poa_w_m2: number;
  effective_poa_w_m2: number;
  unshaded_power_kw: number;
  effective_power_kw: number;
  shading_loss_kw: number;
  shading_loss_pct: number;
}

export interface InstantResult {
  hour_local: number;
  solar: SolarPosition;
  panels: PanelInstantResult[];
  total_area_m2: number;
  avg_shaded_fraction: number;
  unshaded_power_kw: number;
  effective_power_kw: number;
  shading_loss_kw: number;
  shading_loss_pct: number;
}

export interface DaySimulationResult {
  step_hours: number;
  steps: InstantResult[];
  unshaded_energy_kwh: number;
  effective_energy_kwh: number;
  shading_loss_kwh: number;
  shading_loss_pct: number;
  peak_unshaded_kw: number;
  peak_effective_kw: number;
}

export interface MonthlyResult {
  month: number;
  month_name: string;
  days: number;
  unshaded_energy_kwh: number;
  effective_energy_kwh: number;
  shading_loss_kwh: number;
  shading_loss_pct: number;
}

export interface AnnualResult {
  year: number;
  months: MonthlyResult[];
  unshaded_energy_kwh: number;
  effective_energy_kwh: number;
  shading_loss_kwh: number;
  shading_loss_pct: number;
}

export interface FinancialParams {
  electricity_rate_per_kwh: number;
  system_cost_per_kw: number;
  annual_opex_per_kw: number;
  project_lifetime_years: number;
}

export interface FinancialResult {
  system_dc_kw: number;
  total_capex: number;
  annual_gross_savings: number;
  annual_opex: number;
  annual_net_savings: number;
  simple_payback_years: number | null;
  lcoe_per_kwh: number;
  lifetime_net_savings: number;
}
