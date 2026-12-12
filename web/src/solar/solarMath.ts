import {
  AnnualResult,
  DaySimulationResult,
  FinancialParams,
  FinancialResult,
  InstantResult,
  MonthlyResult,
  Obstacle,
  PanelArray,
  PanelInstantResult,
  SimulationConfig,
  SolarPosition,
} from '../types/solar';

type Vec3 = [number, number, number];

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export function dayOfYear(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 6) - 1, d || 21));
  const start = new Date(Date.UTC(dt.getUTCFullYear(), 0, 0));
  return Math.floor((dt.getTime() - start.getTime()) / 86400000);
}

export function sunDirectionVector(elevationDeg: number, azimuthDeg: number): Vec3 {
  const el = elevationDeg * DEG2RAD;
  const az = azimuthDeg * DEG2RAD;
  const cosEl = Math.cos(el);
  return [cosEl * Math.sin(az), Math.sin(el), -cosEl * Math.cos(az)];
}

export function computeSolarPosition(
  latitudeDeg: number,
  longitudeDeg: number,
  dateStr: string,
  hourLocal: number,
  timezoneOffsetHours: number,
): SolarPosition {
  const doy = dayOfYear(dateStr);
  const gamma = ((2 * Math.PI) / 365) * (doy - 1 + (hourLocal - 12) / 24);

  const eqtime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  const timeOffset = eqtime + 4 * longitudeDeg - 60 * timezoneOffsetHours;
  const tst = hourLocal * 60 + timeOffset;
  const hourAngleDeg = tst / 4 - 180;
  const ha = hourAngleDeg * DEG2RAD;

  const lat = latitudeDeg * DEG2RAD;
  const cosZenith = Math.max(
    -1,
    Math.min(1, Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(ha)),
  );
  const zenithRad = Math.acos(cosZenith);
  const zenithDeg = zenithRad * RAD2DEG;
  const elevationDeg = 90 - zenithDeg;

  const sinZenith = Math.sin(zenithRad);
  let azimuthDeg = latitudeDeg >= 0 ? 180 : 0;
  if (sinZenith > 1e-6) {
    const cosAz = Math.max(
      -1,
      Math.min(1, (Math.sin(lat) * cosZenith - Math.sin(decl)) / (Math.cos(lat) * sinZenith)),
    );
    const azDeg = Math.acos(cosAz) * RAD2DEG;
    azimuthDeg = hourAngleDeg > 0 ? (azDeg + 180) % 360 : (540 - azDeg) % 360;
  }

  const isDaylight = elevationDeg > 0.5;
  let airMass = 0;
  let dni = 0;
  let dhi = 0;
  let ghi = 0;

  if (isDaylight) {
    airMass = 1 / (Math.cos(zenithRad) + 0.50572 * Math.pow(96.07995 - zenithDeg, -1.6364));
    const eccentricity = 1 + 0.033 * Math.cos((2 * Math.PI * doy) / 365);
    const i0 = 1367 * eccentricity;
    dni = i0 * Math.pow(0.7, Math.pow(airMass, 0.678));
    const sinEl = Math.sin(elevationDeg * DEG2RAD);
    dhi = 0.12 * dni * sinEl + 20 * sinEl;
    ghi = dni * sinEl + dhi;
  }

  return {
    elevation_deg: Number(elevationDeg.toFixed(2)),
    azimuth_deg: Number(azimuthDeg.toFixed(2)),
    zenith_deg: Number(zenithDeg.toFixed(2)),
    declination_deg: Number((decl * RAD2DEG).toFixed(2)),
    hour_angle_deg: Number(hourAngleDeg.toFixed(2)),
    air_mass: Number(airMass.toFixed(2)),
    dni_w_m2: Number(dni.toFixed(1)),
    dhi_w_m2: Number(dhi.toFixed(1)),
    ghi_w_m2: Number(ghi.toFixed(1)),
    is_daylight: isDaylight,
  };
}

function rayIntersectsAabb(origin: Vec3, dir: Vec3, bmin: Vec3, bmax: Vec3): boolean {
  let tmin = 1e-4;
  let tmax = Infinity;
  for (let i = 0; i < 3; i++) {
    const d = dir[i];
    const o = origin[i];
    if (Math.abs(d) < 1e-9) {
      if (o < bmin[i] || o > bmax[i]) return false;
    } else {
      const inv = 1 / d;
      let t1 = (bmin[i] - o) * inv;
      let t2 = (bmax[i] - o) * inv;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return false;
    }
  }
  return tmin > 1e-4;
}

function rayIntersectsCylinder(
  origin: Vec3,
  dir: Vec3,
  cx: number,
  cz: number,
  yMin: number,
  yMax: number,
  radius: number,
): boolean {
  const ox = origin[0] - cx;
  const oz = origin[2] - cz;
  const dx = dir[0];
  const dz = dir[2];
  const a = dx * dx + dz * dz;

  if (a > 1e-9) {
    const b = 2 * (ox * dx + oz * dz);
    const c = ox * ox + oz * oz - radius * radius;
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sq = Math.sqrt(disc);
      for (const t of [(-b - sq) / (2 * a), (-b + sq) / (2 * a)]) {
        if (t > 1e-4) {
          const yHit = origin[1] + t * dir[1];
          if (yHit >= yMin && yHit <= yMax) return true;
        }
      }
    }
  }

  if (Math.abs(dir[1]) > 1e-9) {
    for (const capY of [yMin, yMax]) {
      const tCap = (capY - origin[1]) / dir[1];
      if (tCap > 1e-4) {
        const hx = ox + tCap * dx;
        const hz = oz + tCap * dz;
        if (hx * hx + hz * hz <= radius * radius) return true;
      }
    }
  }
  return false;
}

function isPointShaded(origin: Vec3, sunDir: Vec3, obstacles: Obstacle[]): boolean {
  for (const obs of obstacles) {
    if (obs.kind === 'tree') {
      const radius = Math.max(obs.width, obs.depth) * 0.5;
      const trunkR = Math.max(0.18, radius * 0.16);
      const trunkH = obs.height * 0.42;
      if (
        rayIntersectsCylinder(origin, sunDir, obs.x, obs.z, obs.y_base, obs.y_base + trunkH, trunkR) ||
        rayIntersectsCylinder(
          origin,
          sunDir,
          obs.x,
          obs.z,
          obs.y_base + obs.height * 0.3,
          obs.y_base + obs.height,
          radius,
        )
      ) {
        return true;
      }
    } else {
      const hw = obs.width * 0.5;
      const hd = obs.depth * 0.5;
      if (
        rayIntersectsAabb(
          origin,
          sunDir,
          [obs.x - hw, obs.y_base, obs.z - hd],
          [obs.x + hw, obs.y_base + obs.height, obs.z + hd],
        )
      ) {
        return true;
      }
    }
  }
  return false;
}

export function panelNormal(panel: PanelArray): Vec3 {
  const t = panel.tilt_deg * DEG2RAD;
  const a = panel.azimuth_deg * DEG2RAD;
  return [Math.sin(t) * Math.sin(a), Math.cos(t), -Math.sin(t) * Math.cos(a)];
}

function samplePanelPoints(panel: PanelArray, cols = 8, rows = 4): Vec3[] {
  const t = panel.tilt_deg * DEG2RAD;
  const a = panel.azimuth_deg * DEG2RAD;
  const u: Vec3 = [Math.cos(a), 0, Math.sin(a)];
  const v: Vec3 = [-Math.cos(t) * Math.sin(a), Math.sin(t), Math.cos(t) * Math.cos(a)];
  const n = panelNormal(panel);
  const eps = 0.02;
  const cx = panel.x + n[0] * eps;
  const cy = panel.y + n[1] * eps;
  const cz = panel.z + n[2] * eps;

  const pts: Vec3[] = [];
  for (let r = 0; r < rows; r++) {
    const fv = ((r + 0.5) / rows - 0.5) * panel.height;
    for (let c = 0; c < cols; c++) {
      const fu = ((c + 0.5) / cols - 0.5) * panel.width;
      pts.push([
        cx + u[0] * fu + v[0] * fv,
        cy + u[1] * fu + v[1] * fv,
        cz + u[2] * fu + v[2] * fv,
      ]);
    }
  }
  return pts;
}

export function simulateInstant(
  config: SimulationConfig,
  hourLocal: number,
  panels: PanelArray[],
  obstacles: Obstacle[],
): InstantResult {
  const solar = computeSolarPosition(
    config.latitude_deg,
    config.longitude_deg,
    config.date,
    hourLocal,
    config.timezone_offset_hours,
  );
  const sunDir = sunDirectionVector(solar.elevation_deg, solar.azimuth_deg);

  const panelResults: PanelInstantResult[] = [];
  let totalArea = 0;
  let weightedShade = 0;
  let totalUnshadedKw = 0;
  let totalEffectiveKw = 0;

  for (const panel of panels) {
    const area = panel.width * panel.height;
    totalArea += area;

    if (!solar.is_daylight) {
      panelResults.push({
        panel_id: panel.id,
        panel_name: panel.name,
        area_m2: Number(area.toFixed(2)),
        shaded_fraction: 0,
        shadow_grid: Array.from({ length: 4 }, () => Array(8).fill(false)),
        beam_poa_w_m2: 0,
        diffuse_poa_w_m2: 0,
        unshaded_poa_w_m2: 0,
        effective_poa_w_m2: 0,
        unshaded_power_kw: 0,
        effective_power_kw: 0,
        shading_loss_kw: 0,
        shading_loss_pct: 0,
      });
      continue;
    }

    const n = panelNormal(panel);
    const cosAoi = Math.max(0, n[0] * sunDir[0] + n[1] * sunDir[1] + n[2] * sunDir[2]);
    const tiltRad = panel.tilt_deg * DEG2RAD;
    const beamPoa = solar.dni_w_m2 * cosAoi;
    const skyDiffuse = solar.dhi_w_m2 * (1 + Math.cos(tiltRad)) * 0.5;
    const groundReflected = solar.ghi_w_m2 * config.albedo * (1 - Math.cos(tiltRad)) * 0.5;
    const diffusePoa = skyDiffuse + groundReflected;

    const cols = 8;
    const rows = 4;
    const shadowGrid: boolean[][] = Array.from({ length: rows }, () => Array(cols).fill(false));
    let shadedFraction = 0;
    if (cosAoi > 0) {
      const pts = samplePanelPoints(panel, cols, rows);
      let shadedCount = 0;
      pts.forEach((pt, idx) => {
        const shaded = isPointShaded(pt, sunDir, obstacles);
        const r = Math.floor(idx / cols);
        const c = idx % cols;
        shadowGrid[r][c] = shaded;
        if (shaded) shadedCount++;
      });
      shadedFraction = pts.length > 0 ? shadedCount / pts.length : 0;
    }

    const unshadedPoa = beamPoa + diffusePoa;
    const effectivePoa = beamPoa * (1 - shadedFraction) + diffusePoa;

    // NOCT cell temperature and weather derating
    const ambTemp = config.ambient_temp_c ?? 25;
    const tempCoeff = config.temp_coeff_per_c ?? -0.004;
    const noct = config.noct_c ?? 45;
    const weatherFactor = Math.max(0, Math.min(1.2, config.weather_derate_factor ?? 1.0));
    const unshadedCellTemp = ambTemp + ((noct - 20) / 800) * unshadedPoa;
    const effectiveCellTemp = ambTemp + ((noct - 20) / 800) * effectivePoa;
    const unshadedTempFactor = Math.max(0.5, 1 + tempCoeff * (unshadedCellTemp - 25));
    const effectiveTempFactor = Math.max(0.5, 1 + tempCoeff * (effectiveCellTemp - 25));

    const unshadedKw =
      (area * unshadedPoa * panel.rated_efficiency * unshadedTempFactor * weatherFactor) / 1000;
    const effectiveKw =
      (area * effectivePoa * panel.rated_efficiency * effectiveTempFactor * weatherFactor) / 1000;
    const lossKw = Math.max(0, unshadedKw - effectiveKw);
    const lossPct = unshadedKw > 1e-6 ? (lossKw / unshadedKw) * 100 : 0;

    weightedShade += shadedFraction * area;
    totalUnshadedKw += unshadedKw;
    totalEffectiveKw += effectiveKw;

    panelResults.push({
      panel_id: panel.id,
      panel_name: panel.name,
      area_m2: Number(area.toFixed(2)),
      shaded_fraction: Number(shadedFraction.toFixed(4)),
      shadow_grid: shadowGrid,
      beam_poa_w_m2: Number(beamPoa.toFixed(1)),
      diffuse_poa_w_m2: Number(diffusePoa.toFixed(1)),
      unshaded_poa_w_m2: Number(unshadedPoa.toFixed(1)),
      effective_poa_w_m2: Number(effectivePoa.toFixed(1)),
      unshaded_power_kw: Number(unshadedKw.toFixed(3)),
      effective_power_kw: Number(effectiveKw.toFixed(3)),
      shading_loss_kw: Number(lossKw.toFixed(3)),
      shading_loss_pct: Number(lossPct.toFixed(1)),
    });
  }

  const totalLossKw = Math.max(0, totalUnshadedKw - totalEffectiveKw);
  const totalLossPct = totalUnshadedKw > 1e-6 ? (totalLossKw / totalUnshadedKw) * 100 : 0;
  const avgShade = totalArea > 0 ? weightedShade / totalArea : 0;

  return {
    hour_local: Number(hourLocal.toFixed(2)),
    solar,
    panels: panelResults,
    total_area_m2: Number(totalArea.toFixed(2)),
    avg_shaded_fraction: Number(avgShade.toFixed(4)),
    unshaded_power_kw: Number(totalUnshadedKw.toFixed(3)),
    effective_power_kw: Number(totalEffectiveKw.toFixed(3)),
    shading_loss_kw: Number(totalLossKw.toFixed(3)),
    shading_loss_pct: Number(totalLossPct.toFixed(1)),
  };
}

export function simulateDay(
  config: SimulationConfig,
  panels: PanelArray[],
  obstacles: Obstacle[],
  startHour = 5,
  endHour = 20,
  stepHours = 0.5,
): DaySimulationResult {
  const steps: InstantResult[] = [];
  for (let h = startHour; h <= endHour + 1e-9; h += stepHours) {
    steps.push(simulateInstant(config, h, panels, obstacles));
  }

  const unshadedKwh = steps.reduce((acc, s) => acc + s.unshaded_power_kw * stepHours, 0);
  const effectiveKwh = steps.reduce((acc, s) => acc + s.effective_power_kw * stepHours, 0);
  const lossKwh = Math.max(0, unshadedKwh - effectiveKwh);
  const lossPct = unshadedKwh > 1e-6 ? (lossKwh / unshadedKwh) * 100 : 0;
  const peakUnshaded = Math.max(0, ...steps.map((s) => s.unshaded_power_kw));
  const peakEffective = Math.max(0, ...steps.map((s) => s.effective_power_kw));

  return {
    step_hours: stepHours,
    steps,
    unshaded_energy_kwh: Number(unshadedKwh.toFixed(2)),
    effective_energy_kwh: Number(effectiveKwh.toFixed(2)),
    shading_loss_kwh: Number(lossKwh.toFixed(2)),
    shading_loss_pct: Number(lossPct.toFixed(1)),
    peak_unshaded_kw: Number(peakUnshaded.toFixed(2)),
    peak_effective_kw: Number(peakEffective.toFixed(2)),
  };
}

export function formatHour(hourFloat: number): string {
  let h = Math.floor(hourFloat);
  let m = Math.round((hourFloat - h) * 60);
  if (m === 60) {
    h += 1;
    m = 0;
  }
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function simulateAnnual(
  config: SimulationConfig,
  panels: PanelArray[],
  obstacles: Obstacle[],
  stepHours = 1.0,
): AnnualResult {
  const year = Number(config.date.split('-')[0]) || 2026;
  const months: MonthlyResult[] = [];
  let totalUnshaded = 0;
  let totalEffective = 0;

  for (let idx = 0; idx < 12; idx++) {
    const mNum = idx + 1;
    const days = DAYS_IN_MONTH[idx];
    const repDate = `${year}-${String(mNum).padStart(2, '0')}-15`;
    const dayRes = simulateDay({ ...config, date: repDate }, panels, obstacles, 0, 23, stepHours);
    const mUnshaded = dayRes.unshaded_energy_kwh * days;
    const mEffective = dayRes.effective_energy_kwh * days;
    const mLoss = Math.max(0, mUnshaded - mEffective);
    const mLossPct = mUnshaded > 1e-6 ? (mLoss / mUnshaded) * 100 : 0;

    totalUnshaded += mUnshaded;
    totalEffective += mEffective;

    months.push({
      month: mNum,
      month_name: MONTH_NAMES[idx],
      days,
      unshaded_energy_kwh: Number(mUnshaded.toFixed(1)),
      effective_energy_kwh: Number(mEffective.toFixed(1)),
      shading_loss_kwh: Number(mLoss.toFixed(1)),
      shading_loss_pct: Number(mLossPct.toFixed(2)),
    });
  }

  const totalLoss = Math.max(0, totalUnshaded - totalEffective);
  const totalLossPct = totalUnshaded > 1e-6 ? (totalLoss / totalUnshaded) * 100 : 0;

  return {
    year,
    months,
    unshaded_energy_kwh: Number(totalUnshaded.toFixed(1)),
    effective_energy_kwh: Number(totalEffective.toFixed(1)),
    shading_loss_kwh: Number(totalLoss.toFixed(1)),
    shading_loss_pct: Number(totalLossPct.toFixed(2)),
  };
}

export function computeFinancials(
  annualEffectiveKwh: number,
  panels: PanelArray[],
  params: FinancialParams = {
    electricity_rate_per_kwh: 0.18,
    system_cost_per_kw: 1800,
    annual_opex_per_kw: 20,
    project_lifetime_years: 25,
  },
): FinancialResult {
  const systemDcKw = panels.reduce((acc, p) => acc + p.width * p.height * p.rated_efficiency, 0);
  const capex = systemDcKw * params.system_cost_per_kw;
  const grossSavings = annualEffectiveKwh * params.electricity_rate_per_kwh;
  const opex = systemDcKw * params.annual_opex_per_kw;
  const netSavings = grossSavings - opex;
  const payback = netSavings > 1e-6 ? Number((capex / netSavings).toFixed(2)) : null;

  const lifetimeKwh = annualEffectiveKwh * params.project_lifetime_years;
  const lifetimeCost = capex + opex * params.project_lifetime_years;
  const lcoe = lifetimeKwh > 1e-6 ? lifetimeCost / lifetimeKwh : 0;
  const lifetimeNet = netSavings * params.project_lifetime_years - capex;

  return {
    system_dc_kw: Number(systemDcKw.toFixed(2)),
    total_capex: Number(capex.toFixed(2)),
    annual_gross_savings: Number(grossSavings.toFixed(2)),
    annual_opex: Number(opex.toFixed(2)),
    annual_net_savings: Number(netSavings.toFixed(2)),
    simple_payback_years: payback,
    lcoe_per_kwh: Number(lcoe.toFixed(4)),
    lifetime_net_savings: Number(lifetimeNet.toFixed(2)),
  };
}
