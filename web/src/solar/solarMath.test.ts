import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, DEFAULT_OBSTACLES, DEFAULT_PANELS, SCENE_PRESETS } from './defaultScene';
import { obstaclesFromGeoJson } from './geojsonImport';
import {
  computeFinancials,
  computeSolarPosition,
  simulateAnnual,
  simulateDay,
  simulateInstant,
  sunDirectionVector,
} from './solarMath';

describe('solarMath vs Python solar_sim reference outputs', () => {
  it('matches Python solar position at 13:00 on summer solstice', () => {
    const pos = computeSolarPosition(
      DEFAULT_CONFIG.latitude_deg,
      DEFAULT_CONFIG.longitude_deg,
      DEFAULT_CONFIG.date,
      13.0,
      DEFAULT_CONFIG.timezone_offset_hours,
    );
    expect(pos.is_daylight).toBe(true);
    expect(pos.elevation_deg).toBeCloseTo(75.48, 1);
    expect(pos.azimuth_deg).toBeCloseTo(169.87, 1);
    expect(pos.dni_w_m2).toBeCloseTo(918.6, 0);
  });

  it('produces unit-length sun direction vector pointing South (+Z) at 180 deg', () => {
    const [vx, vy, vz] = sunDirectionVector(45, 180);
    const mag = Math.hypot(vx, vy, vz);
    expect(mag).toBeCloseTo(1, 6);
    expect(vz).toBeGreaterThan(0);
  });

  it('matches Python unshaded peak output at 13:00 with NOCT derating', () => {
    const res = simulateInstant(DEFAULT_CONFIG, 13.0, DEFAULT_PANELS, DEFAULT_OBSTACLES);
    expect(res.avg_shaded_fraction).toBe(0);
    expect(res.effective_power_kw).toBeCloseTo(7.0025, 2);
  });

  it('matches Python shaded output at 17:00 (West Neighbor Building shadow)', () => {
    const res = simulateInstant(DEFAULT_CONFIG, 17.0, DEFAULT_PANELS, DEFAULT_OBSTACLES);
    expect(res.avg_shaded_fraction).toBeCloseTo(0.4773, 3);
    expect(res.unshaded_power_kw).toBeCloseTo(3.8959, 2);
    expect(res.effective_power_kw).toBeCloseTo(2.3363, 2);
  });

  it('does not count sun-behind-panel at 06:00 as obstacle shading', () => {
    const res = simulateInstant(DEFAULT_CONFIG, 6.0, DEFAULT_PANELS, DEFAULT_OBSTACLES);
    expect(res.avg_shaded_fraction).toBe(0);
    expect(res.shading_loss_pct).toBe(0);
  });

  it('matches Python full-day energy yield and shading loss', () => {
    const day = simulateDay(DEFAULT_CONFIG, DEFAULT_PANELS, DEFAULT_OBSTACLES, 5, 20, 0.5);
    expect(day.unshaded_energy_kwh).toBeCloseTo(54.98, 1);
    expect(day.effective_energy_kwh).toBeCloseTo(50.44, 1);
    expect(day.shading_loss_kwh).toBeCloseTo(4.54, 1);
    expect(day.shading_loss_pct).toBeCloseTo(8.26, 0);
  });

  it('applies temperature and weather derating and simulates multi-array + vegetation preset', () => {
    const cool = simulateInstant(
      { ...DEFAULT_CONFIG, ambient_temp_c: 10, weather_derate_factor: 1.0 },
      13.0,
      DEFAULT_PANELS,
      [],
    );
    const hotOvercast = simulateInstant(
      { ...DEFAULT_CONFIG, ambient_temp_c: 40, weather_derate_factor: 0.7 },
      13.0,
      DEFAULT_PANELS,
      [],
    );
    expect(hotOvercast.effective_power_kw).toBeLessThan(cool.effective_power_kw * 0.7);

    const campus = SCENE_PRESETS.find((p) => p.id === 'multi-array-campus');
    expect(campus).toBeDefined();
    const campusDay = simulateDay(campus!.config, campus!.panels, campus!.obstacles, 5, 20, 1.0);
    expect(campusDay.effective_energy_kwh).toBeGreaterThan(20);
    expect(campusDay.shading_loss_pct).toBeGreaterThan(0);
  });

  it('produces 8x4 shadow heatmap grid and annual/financial estimates', () => {
    const inst = simulateInstant(DEFAULT_CONFIG, 17.0, DEFAULT_PANELS, DEFAULT_OBSTACLES);
    expect(inst.panels[0].shadow_grid.length).toBe(4);
    expect(inst.panels[0].shadow_grid[0].length).toBe(8);

    const annual = simulateAnnual(DEFAULT_CONFIG, DEFAULT_PANELS, DEFAULT_OBSTACLES, 2.0);
    expect(annual.months.length).toBe(12);
    expect(annual.effective_energy_kwh).toBeGreaterThan(5000);
    expect(annual.months[5].effective_energy_kwh).toBeGreaterThan(
      annual.months[11].effective_energy_kwh,
    );

    const fin = computeFinancials(annual.effective_energy_kwh, DEFAULT_PANELS);
    expect(fin.simple_payback_years).not.toBeNull();
    expect(fin.lcoe_per_kwh).toBeGreaterThan(0);
    expect(fin.lcoe_per_kwh).toBeLessThan(0.18);
  });

  it('imports GeoJSON building footprints into local 3D obstacles', () => {
    const geojson = {
      features: [
        {
          properties: { name: 'Adjacent Office', 'building:levels': '4' },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [-122.4193, 37.7749],
                [-122.4192, 37.7749],
                [-122.4192, 37.775],
                [-122.4193, 37.775],
                [-122.4193, 37.7749],
              ],
            ],
          },
        },
      ],
    };
    const obs = obstaclesFromGeoJson(geojson, 37.7749, -122.4194);
    expect(obs.length).toBe(1);
    expect(obs[0].name).toBe('Adjacent Office');
    expect(obs[0].height).toBeCloseTo(12.8, 1);
  });
});
