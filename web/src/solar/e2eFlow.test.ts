import { describe, expect, it } from 'vitest';
import { SCENE_PRESETS } from './defaultScene';
import { obstaclesFromGeoJson } from './geojsonImport';
import {
  computeFinancials,
  simulateAnnual,
  simulateDay,
  simulateInstant,
} from './solarMath';

describe('End-to-end happy path: preset + GeoJSON + heatmap + annual + finance', () => {
  it('runs full pipeline from site preset and GeoJSON import to financial payback', () => {
    const preset = SCENE_PRESETS[0];
    const geoBuildings = obstaclesFromGeoJson(
      {
        features: [
          {
            properties: { name: 'Neighbor Annex', height: '11m' },
            geometry: {
              type: 'Polygon',
              coordinates: [
                [
                  [-122.4193, 37.77488],
                  [-122.41925, 37.77488],
                  [-122.41925, 37.77492],
                  [-122.4193, 37.77492],
                  [-122.4193, 37.77488],
                ],
              ],
            },
          },
        ],
      },
      preset.config.latitude_deg,
      preset.config.longitude_deg,
    );

    expect(geoBuildings).toHaveLength(1);
    const allObstacles = [...preset.obstacles, ...geoBuildings];

    const instant = simulateInstant(preset.config, 16.5, preset.panels, allObstacles);
    expect(instant.panels).toHaveLength(preset.panels.length);
    expect(instant.panels[0].shadow_grid).toHaveLength(4);
    expect(instant.panels[0].shadow_grid[0]).toHaveLength(8);

    const day = simulateDay(preset.config, preset.panels, allObstacles, 5, 20, 0.5);
    expect(day.effective_energy_kwh).toBeGreaterThan(0);
    expect(day.unshaded_energy_kwh).toBeGreaterThanOrEqual(day.effective_energy_kwh);

    const annual = simulateAnnual(preset.config, preset.panels, allObstacles, 2.0);
    expect(annual.months).toHaveLength(12);
    expect(annual.effective_energy_kwh).toBeGreaterThan(5000);

    const financials = computeFinancials(annual.effective_energy_kwh, preset.panels);
    expect(financials.system_dc_kw).toBeGreaterThan(5);
    expect(financials.simple_payback_years).not.toBeNull();
    expect(financials.lcoe_per_kwh).toBeGreaterThan(0);
  });
});
