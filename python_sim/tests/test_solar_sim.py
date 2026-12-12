"""Unit tests for the solar_sim Python simulation package."""

from __future__ import annotations

import sys
import unittest
from datetime import date
from pathlib import Path

_PYTHON_SIM_DIR = str(Path(__file__).resolve().parent.parent)
if _PYTHON_SIM_DIR not in sys.path:
    sys.path.insert(0, _PYTHON_SIM_DIR)

from solar_sim.analyzer import (
    FinancialParams,
    SimulationConfig,
    compute_financials,
    simulate_annual,
    simulate_day,
    simulate_instant,
)
from solar_sim.geojson_import import obstacles_from_geojson
from solar_sim.geometry import Obstacle, PanelArray, cast_shadow_ray, ray_intersects_aabb
from solar_sim.solar_position import compute_solar_position, sun_direction_vector


class TestSolarPosition(unittest.TestCase):
    def test_summer_solstice_higher_than_winter_solstice(self) -> None:
        summer = compute_solar_position(37.7749, -122.4194, date(2026, 6, 21), 13.0, -7)
        winter = compute_solar_position(37.7749, -122.4194, date(2026, 12, 21), 12.0, -8)
        self.assertTrue(summer.is_daylight)
        self.assertTrue(winter.is_daylight)
        self.assertGreater(summer.elevation_deg, winter.elevation_deg + 40.0)

    def test_midnight_is_not_daylight(self) -> None:
        night = compute_solar_position(37.7749, -122.4194, date(2026, 6, 21), 0.0, -7)
        self.assertFalse(night.is_daylight)
        self.assertEqual(night.dni_w_m2, 0.0)
        self.assertLess(night.elevation_deg, 0.0)

    def test_sun_direction_unit_length(self) -> None:
        vx, vy, vz = sun_direction_vector(45.0, 180.0)
        mag = (vx * vx + vy * vy + vz * vz) ** 0.5
        self.assertAlmostEqual(mag, 1.0, places=6)
        self.assertGreater(vz, 0.0)  # South is +Z


class TestShadowGeometry(unittest.TestCase):
    def test_ray_hits_box_obstacle(self) -> None:
        hit = ray_intersects_aabb((0.0, 1.0, 0.0), (1.0, 0.2, 0.0), (4.0, 0.0, -2.0), (6.0, 5.0, 2.0))
        self.assertIsNotNone(hit)
        self.assertAlmostEqual(hit, 4.0, places=5)

    def test_ray_misses_box_obstacle(self) -> None:
        hit = ray_intersects_aabb((0.0, 1.0, 0.0), (-1.0, 0.2, 0.0), (4.0, 0.0, -2.0), (6.0, 5.0, 2.0))
        self.assertIsNone(hit)

    def test_tree_obstacle_casts_shadow(self) -> None:
        tree = Obstacle(id="t1", name="Oak", kind="tree", x=5.0, z=0.0, width=4.0, depth=4.0, height=8.0)
        hit = cast_shadow_ray((0.0, 2.0, 0.0), (0.95, 0.31, 0.0), [tree])
        self.assertTrue(hit.hit)
        self.assertEqual(hit.obstacle_id, "t1")


class TestAnalyzer(unittest.TestCase):
    def test_obstacle_reduces_power(self) -> None:
        cfg = SimulationConfig(
            latitude_deg=37.7749,
            longitude_deg=-122.4194,
            target_date=date(2026, 6, 21),
            timezone_offset_hours=-7,
        )
        panel = PanelArray(
            id="p1",
            name="Test Array",
            x=0.0,
            y=2.0,
            z=0.0,
            width=4.0,
            height=2.0,
            tilt_deg=25.0,
            azimuth_deg=180.0,
        )
        # Morning sun comes from East (+X); place tall building on East side
        east_building = Obstacle(
            id="b1",
            name="East Tower",
            kind="box",
            x=6.0,
            z=0.0,
            width=4.0,
            depth=10.0,
            height=12.0,
        )

        clear = simulate_instant(cfg, 8.5, [panel], [])
        shaded = simulate_instant(cfg, 8.5, [panel], [east_building])

        self.assertEqual(clear.avg_shaded_fraction, 0.0)
        self.assertGreater(shaded.avg_shaded_fraction, 0.5)
        self.assertLess(shaded.effective_power_kw, clear.effective_power_kw)

    def test_full_day_energy_balance(self) -> None:
        cfg = SimulationConfig(
            latitude_deg=37.7749,
            longitude_deg=-122.4194,
            target_date=date(2026, 6, 21),
            timezone_offset_hours=-7,
        )
        panel = PanelArray(
            id="p1",
            name="Test Array",
            x=0.0,
            y=2.0,
            z=0.0,
            width=5.0,
            height=3.0,
            tilt_deg=28.0,
            azimuth_deg=180.0,
        )
        wall = Obstacle(
            id="w1",
            name="South Wall",
            kind="wall",
            x=0.0,
            z=3.0,
            width=10.0,
            depth=0.5,
            height=5.0,
        )
        day_res = simulate_day(cfg, [panel], [wall], step_hours=1.0)
        self.assertGreater(day_res.unshaded_energy_kwh, 0.0)
        self.assertGreaterEqual(day_res.unshaded_energy_kwh, day_res.effective_energy_kwh)
        self.assertAlmostEqual(
            day_res.unshaded_energy_kwh - day_res.effective_energy_kwh,
            day_res.shading_loss_kwh,
            places=2,
        )

    def test_sun_behind_panel_not_counted_as_obstacle_shaded(self) -> None:
        cfg = SimulationConfig(
            latitude_deg=37.7749,
            longitude_deg=-122.4194,
            target_date=date(2026, 6, 21),
            timezone_offset_hours=-7,
        )
        # Steep South-facing panel; at 06:00 sun is in ENE (behind panel face)
        panel = PanelArray(
            id="p1",
            name="Steep South",
            x=0.0,
            y=2.0,
            z=0.0,
            width=4.0,
            height=2.0,
            tilt_deg=45.0,
            azimuth_deg=180.0,
        )
        res = simulate_instant(cfg, 6.0, [panel], [])
        self.assertEqual(res.avg_shaded_fraction, 0.0)
        self.assertEqual(res.shading_loss_pct, 0.0)


class TestEdgeCasesAndFeatures(unittest.TestCase):
    def test_high_latitude_polar_night_and_midnight_sun(self) -> None:
        # Tromso, Norway (69.65 N, 18.96 E, UTC+1)
        panel = PanelArray(
            id="p1",
            name="Arctic Array",
            x=0.0,
            y=2.0,
            z=0.0,
            width=4.0,
            height=2.0,
            tilt_deg=45.0,
            azimuth_deg=180.0,
        )
        # Polar night: Dec 21 yields 0 kWh
        winter_cfg = SimulationConfig(
            latitude_deg=69.65,
            longitude_deg=18.96,
            target_date=date(2026, 12, 21),
            timezone_offset_hours=1,
        )
        winter_day = simulate_day(winter_cfg, [panel], [], start_hour=0.0, end_hour=23.0, step_hours=1.0)
        self.assertEqual(winter_day.unshaded_energy_kwh, 0.0)

        # Polar day (midnight sun): Jun 21 at 00:00 solar elevation > 0
        midnight = compute_solar_position(69.65, 18.96, date(2026, 6, 21), 0.5, 2)
        self.assertTrue(midnight.is_daylight)
        self.assertGreater(midnight.elevation_deg, 1.0)

    def test_southern_hemisphere_north_facing_panel(self) -> None:
        # Sydney (-33.87 S, 151.21 E, UTC+10)
        cfg = SimulationConfig(
            latitude_deg=-33.87,
            longitude_deg=151.21,
            target_date=date(2026, 12, 21),
            timezone_offset_hours=10,
        )
        north_panel = PanelArray(
            id="syd-1",
            name="North Array",
            x=0.0,
            y=2.0,
            z=0.0,
            width=4.0,
            height=2.0,
            tilt_deg=30.0,
            azimuth_deg=0.0,
        )
        south_panel = PanelArray(
            id="syd-2",
            name="South Array",
            x=0.0,
            y=2.0,
            z=0.0,
            width=4.0,
            height=2.0,
            tilt_deg=30.0,
            azimuth_deg=180.0,
        )
        res_n = simulate_instant(cfg, 12.0, [north_panel], [])
        res_s = simulate_instant(cfg, 12.0, [south_panel], [])
        self.assertGreater(res_n.effective_power_kw, res_s.effective_power_kw)

    def test_leap_year_date_and_complex_multi_building_scene(self) -> None:
        cfg = SimulationConfig(
            latitude_deg=40.7128,
            longitude_deg=-74.006,
            target_date=date(2024, 2, 29),
            timezone_offset_hours=-5,
        )
        panels = [
            PanelArray("p1", "Array 1", -3.0, 3.0, 0.0, 4.0, 2.5, 30.0, 180.0, 0.21),
            PanelArray("p2", "Array 2", 3.0, 3.0, 0.0, 4.0, 2.5, 30.0, 180.0, 0.21),
        ]
        obstacles = [
            Obstacle("b1", "East Tower", "box", 10.0, 1.0, 5.0, 8.0, 14.0),
            Obstacle("b2", "West Tower", "box", -10.0, 1.0, 5.0, 8.0, 14.0),
            Obstacle("t1", "South Tree", "tree", 0.0, 6.0, 4.0, 4.0, 8.0),
            Obstacle("w1", "Parapet", "wall", 0.0, 3.5, 12.0, 0.4, 3.8),
        ]
        day = simulate_day(cfg, panels, obstacles, step_hours=1.0)
        self.assertGreater(day.unshaded_energy_kwh, day.effective_energy_kwh)
        self.assertGreater(day.shading_loss_pct, 10.0)

    def test_annual_yield_and_financial_model(self) -> None:
        cfg = SimulationConfig(
            latitude_deg=37.7749,
            longitude_deg=-122.4194,
            target_date=date(2026, 6, 21),
            timezone_offset_hours=-7,
        )
        panels = [PanelArray("p1", "Main", 0.0, 3.0, 0.0, 6.0, 4.0, 28.0, 180.0, 0.20)]
        obstacles = [Obstacle("b1", "West Bldg", "box", -9.0, 1.0, 4.0, 6.0, 9.0)]
        annual = simulate_annual(cfg, panels, obstacles, step_hours=2.0)
        self.assertEqual(len(annual.months), 12)
        self.assertGreater(annual.effective_energy_kwh, 1000.0)
        # June should produce more than December in Northern Hemisphere
        self.assertGreater(annual.months[5].effective_energy_kwh, annual.months[11].effective_energy_kwh)

        fin = compute_financials(
            annual.effective_energy_kwh,
            panels,
            FinancialParams(electricity_rate_per_kwh=0.20, system_cost_per_kw=1800.0),
        )
        self.assertGreater(fin.annual_net_savings, 0.0)
        self.assertIsNotNone(fin.simple_payback_years)
        self.assertGreater(fin.lcoe_per_kwh, 0.0)
        self.assertLess(fin.lcoe_per_kwh, 0.20)

    def test_geojson_building_footprint_import(self) -> None:
        geojson = {
            "type": "FeatureCollection",
            "features": [
                {
                    "type": "Feature",
                    "properties": {"name": "Adjacent Office", "building:levels": "4"},
                    "geometry": {
                        "type": "Polygon",
                        "coordinates": [[
                            [-122.4193, 37.7749],
                            [-122.4192, 37.7749],
                            [-122.4192, 37.7750],
                            [-122.4193, 37.7750],
                            [-122.4193, 37.7749],
                        ]],
                    },
                }
            ],
        }
        obs = obstacles_from_geojson(geojson, origin_lat=37.7749, origin_lon=-122.4194)
        self.assertEqual(len(obs), 1)
        self.assertEqual(obs[0].name, "Adjacent Office")
        self.assertAlmostEqual(obs[0].height, 12.8, places=1)
        self.assertGreater(obs[0].width, 5.0)

    def test_weather_and_temperature_derating(self) -> None:
        panel = [PanelArray("p1", "Main", 0.0, 3.0, 0.0, 5.0, 3.0, 25.0, 180.0, 0.21)]
        cool_clear = simulate_instant(
            SimulationConfig(ambient_temp_c=10.0, weather_derate_factor=1.0, timezone_offset_hours=-7),
            13.0,
            panel,
            [],
        )
        hot_hazy = simulate_instant(
            SimulationConfig(ambient_temp_c=40.0, weather_derate_factor=0.75, timezone_offset_hours=-7),
            13.0,
            panel,
            [],
        )
        self.assertLess(hot_hazy.effective_power_kw, cool_clear.effective_power_kw * 0.75)

    def test_complex_multi_array_and_vegetation_scene(self) -> None:
        cfg = SimulationConfig(
            latitude_deg=37.7749,
            longitude_deg=-122.4194,
            target_date=date(2026, 9, 22),
            timezone_offset_hours=-7,
            ambient_temp_c=28.0,
            weather_derate_factor=0.92,
        )
        panels = [
            PanelArray("m1", "North West", -4.2, 4.0, -4.0, 5.5, 3.0, 26.0, 180.0, 0.21),
            PanelArray("m2", "North East", 4.2, 4.0, -4.0, 5.5, 3.0, 26.0, 180.0, 0.21),
            PanelArray("m3", "Carport W", -4.2, 2.8, 3.2, 5.0, 3.2, 18.0, 165.0, 0.21),
            PanelArray("m4", "Carport E", 4.2, 2.8, 3.2, 5.0, 3.2, 18.0, 195.0, 0.21),
        ]
        obstacles = [
            Obstacle("b1", "West Hall", "box", -12.0, -1.0, 5.5, 12.0, 11.0),
            Obstacle("b2", "East Lab", "box", 12.5, -2.0, 5.0, 10.0, 9.5),
            Obstacle("t1", "Oak NW", "tree", -8.5, 6.5, 4.4, 4.4, 8.5),
            Obstacle("t2", "Cypress SE", "tree", 8.5, 7.5, 3.6, 3.6, 9.5),
            Obstacle("t3", "Maple", "tree", 0.0, 8.2, 4.8, 4.8, 7.8),
            Obstacle("w1", "Parapet", "wall", 0.0, -1.2, 14.0, 0.4, 3.6),
        ]
        day = simulate_day(cfg, panels, obstacles, step_hours=1.0)
        self.assertGreater(day.effective_energy_kwh, 30.0)
        self.assertGreater(day.shading_loss_pct, 5.0)


if __name__ == "__main__":
    unittest.main()
