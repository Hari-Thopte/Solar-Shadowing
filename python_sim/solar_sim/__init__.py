"""Solar shadowing simulation and irradiance analysis package."""

from .solar_position import SolarPosition, compute_solar_position, sun_direction_vector
from .geometry import Obstacle, PanelArray, RayHit, ray_intersects_aabb, ray_intersects_cylinder
from .analyzer import (
    AnnualResult,
    FinancialParams,
    FinancialResult,
    MonthlyResult,
    SimulationConfig,
    SimulationResult,
    compute_financials,
    simulate_annual,
    simulate_day,
    simulate_instant,
)
from .geojson_import import obstacles_from_geojson

__all__ = [
    "SolarPosition",
    "compute_solar_position",
    "sun_direction_vector",
    "Obstacle",
    "PanelArray",
    "RayHit",
    "ray_intersects_aabb",
    "ray_intersects_cylinder",
    "AnnualResult",
    "FinancialParams",
    "FinancialResult",
    "MonthlyResult",
    "SimulationConfig",
    "SimulationResult",
    "compute_financials",
    "simulate_annual",
    "simulate_instant",
    "simulate_day",
    "obstacles_from_geojson",
]
