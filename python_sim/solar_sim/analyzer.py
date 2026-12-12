"""Solar shading and irradiance loss analyzer."""

from __future__ import annotations

import calendar
import math
from dataclasses import dataclass, field
from datetime import date

from .geometry import Obstacle, PanelArray, cast_shadow_ray
from .solar_position import SolarPosition, compute_solar_position, sun_direction_vector


@dataclass(frozen=True)
class SimulationConfig:
    """Site and simulation parameters."""

    latitude_deg: float = 37.7749
    longitude_deg: float = -122.4194
    target_date: date = field(default_factory=lambda: date(2026, 6, 21))
    timezone_offset_hours: float | None = None
    albedo: float = 0.20
    sample_cols: int = 8
    sample_rows: int = 4
    ambient_temp_c: float = 25.0
    temp_coeff_per_c: float = -0.004
    noct_c: float = 45.0
    weather_derate_factor: float = 1.0


@dataclass(frozen=True)
class PanelInstantResult:
    """Shading and irradiance metrics for a single panel array at one instant."""

    panel_id: str
    panel_name: str
    area_m2: float
    shaded_fraction: float
    beam_poa_w_m2: float
    diffuse_poa_w_m2: float
    unshaded_poa_w_m2: float
    effective_poa_w_m2: float
    unshaded_power_kw: float
    effective_power_kw: float
    shading_loss_kw: float
    shading_loss_pct: float


@dataclass(frozen=True)
class InstantResult:
    """Complete simulation snapshot for a single hour."""

    hour_local: float
    solar: SolarPosition
    panels: list[PanelInstantResult]
    total_area_m2: float
    avg_shaded_fraction: float
    unshaded_power_kw: float
    effective_power_kw: float
    shading_loss_kw: float
    shading_loss_pct: float


@dataclass(frozen=True)
class SimulationResult:
    """Full-day simulation summary and time-series."""

    config: SimulationConfig
    step_hours: float
    steps: list[InstantResult]
    unshaded_energy_kwh: float
    effective_energy_kwh: float
    shading_loss_kwh: float
    shading_loss_pct: float
    peak_unshaded_kw: float
    peak_effective_kw: float


@dataclass(frozen=True)
class MonthlyResult:
    """Monthly energy yield and shading loss estimate."""

    month: int
    month_name: str
    days: int
    unshaded_energy_kwh: float
    effective_energy_kwh: float
    shading_loss_kwh: float
    shading_loss_pct: float


@dataclass(frozen=True)
class AnnualResult:
    """12-month annual energy yield and shading breakdown."""

    year: int
    months: list[MonthlyResult]
    unshaded_energy_kwh: float
    effective_energy_kwh: float
    shading_loss_kwh: float
    shading_loss_pct: float


@dataclass(frozen=True)
class FinancialParams:
    """Financial assumptions for payback and LCOE estimation."""

    electricity_rate_per_kwh: float = 0.18
    system_cost_per_kw: float = 1800.0
    annual_opex_per_kw: float = 20.0
    project_lifetime_years: int = 25


@dataclass(frozen=True)
class FinancialResult:
    """Simple PV financial metrics."""

    system_dc_kw: float
    total_capex: float
    annual_savings: float
    simple_payback_years: float | None
    lcoe_per_kwh: float
    lifetime_net_savings: float


def _dot(a: tuple[float, float, float], b: tuple[float, float, float]) -> float:
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def simulate_instant(
    config: SimulationConfig,
    hour_local: float,
    panels: list[PanelArray],
    obstacles: list[Obstacle],
) -> InstantResult:
    """Run shadow ray-casting and POA irradiance calculation at a single hour."""
    solar = compute_solar_position(
        latitude_deg=config.latitude_deg,
        longitude_deg=config.longitude_deg,
        target_date=config.target_date,
        hour_local=hour_local,
        timezone_offset_hours=config.timezone_offset_hours,
    )

    sun_dir = sun_direction_vector(solar.elevation_deg, solar.azimuth_deg)
    panel_results: list[PanelInstantResult] = []

    total_area = 0.0
    weighted_shade = 0.0
    total_unshaded_kw = 0.0
    total_effective_kw = 0.0

    for panel in panels:
        area = panel.width * panel.height
        total_area += area

        if not solar.is_daylight:
            panel_results.append(
                PanelInstantResult(
                    panel_id=panel.id,
                    panel_name=panel.name,
                    area_m2=round(area, 2),
                    shaded_fraction=0.0,
                    beam_poa_w_m2=0.0,
                    diffuse_poa_w_m2=0.0,
                    unshaded_poa_w_m2=0.0,
                    effective_poa_w_m2=0.0,
                    unshaded_power_kw=0.0,
                    effective_power_kw=0.0,
                    shading_loss_kw=0.0,
                    shading_loss_pct=0.0,
                )
            )
            continue

        normal = panel.normal()
        cos_aoi = max(0.0, _dot(normal, sun_dir))
        tilt_rad = math.radians(panel.tilt_deg)

        beam_poa = solar.dni_w_m2 * cos_aoi
        sky_diffuse = solar.dhi_w_m2 * (1.0 + math.cos(tilt_rad)) * 0.5
        ground_reflected = solar.ghi_w_m2 * config.albedo * (1.0 - math.cos(tilt_rad)) * 0.5
        diffuse_poa = sky_diffuse + ground_reflected

        if cos_aoi <= 0.0:
            # Sun is behind the panel face: no direct beam irradiance, not obstacle-shaded
            shaded_fraction = 0.0
        else:
            samples = panel.sample_points(cols=config.sample_cols, rows=config.sample_rows)
            shaded_count = sum(1 for pt in samples if cast_shadow_ray(pt, sun_dir, obstacles).hit)
            shaded_fraction = shaded_count / len(samples) if samples else 0.0

        unshaded_poa = beam_poa + diffuse_poa
        # Beam irradiance is blocked on shaded fraction; diffuse/albedo remain
        effective_poa = beam_poa * (1.0 - shaded_fraction) + diffuse_poa

        # NOCT cell temperature and weather derating
        unshaded_cell_temp = config.ambient_temp_c + ((config.noct_c - 20.0) / 800.0) * unshaded_poa
        effective_cell_temp = config.ambient_temp_c + ((config.noct_c - 20.0) / 800.0) * effective_poa
        unshaded_temp_factor = max(0.5, 1.0 + config.temp_coeff_per_c * (unshaded_cell_temp - 25.0))
        effective_temp_factor = max(0.5, 1.0 + config.temp_coeff_per_c * (effective_cell_temp - 25.0))
        weather_factor = max(0.0, min(1.2, config.weather_derate_factor))

        unshaded_kw = area * unshaded_poa * panel.rated_efficiency * unshaded_temp_factor * weather_factor / 1000.0
        effective_kw = area * effective_poa * panel.rated_efficiency * effective_temp_factor * weather_factor / 1000.0
        loss_kw = max(0.0, unshaded_kw - effective_kw)
        loss_pct = (loss_kw / unshaded_kw * 100.0) if unshaded_kw > 1e-6 else 0.0

        weighted_shade += shaded_fraction * area
        total_unshaded_kw += unshaded_kw
        total_effective_kw += effective_kw

        panel_results.append(
            PanelInstantResult(
                panel_id=panel.id,
                panel_name=panel.name,
                area_m2=round(area, 2),
                shaded_fraction=round(shaded_fraction, 4),
                beam_poa_w_m2=round(beam_poa, 2),
                diffuse_poa_w_m2=round(diffuse_poa, 2),
                unshaded_poa_w_m2=round(unshaded_poa, 2),
                effective_poa_w_m2=round(effective_poa, 2),
                unshaded_power_kw=round(unshaded_kw, 4),
                effective_power_kw=round(effective_kw, 4),
                shading_loss_kw=round(loss_kw, 4),
                shading_loss_pct=round(loss_pct, 2),
            )
        )

    total_loss_kw = max(0.0, total_unshaded_kw - total_effective_kw)
    total_loss_pct = (total_loss_kw / total_unshaded_kw * 100.0) if total_unshaded_kw > 1e-6 else 0.0
    avg_shade = (weighted_shade / total_area) if total_area > 0.0 else 0.0

    return InstantResult(
        hour_local=round(hour_local, 3),
        solar=solar,
        panels=panel_results,
        total_area_m2=round(total_area, 2),
        avg_shaded_fraction=round(avg_shade, 4),
        unshaded_power_kw=round(total_unshaded_kw, 4),
        effective_power_kw=round(total_effective_kw, 4),
        shading_loss_kw=round(total_loss_kw, 4),
        shading_loss_pct=round(total_loss_pct, 2),
    )


def simulate_day(
    config: SimulationConfig,
    panels: list[PanelArray],
    obstacles: list[Obstacle],
    start_hour: float = 5.0,
    end_hour: float = 20.0,
    step_hours: float = 0.5,
) -> SimulationResult:
    """Integrate shading and power across a full day."""
    steps: list[InstantResult] = []
    hour = start_hour
    while hour <= end_hour + 1e-9:
        steps.append(simulate_instant(config, hour, panels, obstacles))
        hour += step_hours

    unshaded_kwh = sum(s.unshaded_power_kw * step_hours for s in steps)
    effective_kwh = sum(s.effective_power_kw * step_hours for s in steps)
    loss_kwh = max(0.0, unshaded_kwh - effective_kwh)
    loss_pct = (loss_kwh / unshaded_kwh * 100.0) if unshaded_kwh > 1e-6 else 0.0
    peak_unshaded = max((s.unshaded_power_kw for s in steps), default=0.0)
    peak_effective = max((s.effective_power_kw for s in steps), default=0.0)

    return SimulationResult(
        config=config,
        step_hours=step_hours,
        steps=steps,
        unshaded_energy_kwh=round(unshaded_kwh, 3),
        effective_energy_kwh=round(effective_kwh, 3),
        shading_loss_kwh=round(loss_kwh, 3),
        shading_loss_pct=round(loss_pct, 2),
        peak_unshaded_kw=round(peak_unshaded, 3),
        peak_effective_kw=round(peak_effective, 3),
    )


def simulate_annual(
    config: SimulationConfig,
    panels: list[PanelArray],
    obstacles: list[Obstacle],
    step_hours: float = 1.0,
) -> AnnualResult:
    """Estimate annual energy yield by simulating the 15th of each month."""
    year = config.target_date.year
    months: list[MonthlyResult] = []
    total_unshaded = 0.0
    total_effective = 0.0

    for month in range(1, 13):
        days = calendar.monthrange(year, month)[1]
        rep_date = date(year, month, 15)
        month_cfg = SimulationConfig(
            latitude_deg=config.latitude_deg,
            longitude_deg=config.longitude_deg,
            target_date=rep_date,
            timezone_offset_hours=config.timezone_offset_hours,
            albedo=config.albedo,
            sample_cols=config.sample_cols,
            sample_rows=config.sample_rows,
        )
        day_res = simulate_day(month_cfg, panels, obstacles, start_hour=0.0, end_hour=23.5, step_hours=step_hours)
        m_unshaded = day_res.unshaded_energy_kwh * days
        m_effective = day_res.effective_energy_kwh * days
        m_loss = max(0.0, m_unshaded - m_effective)
        m_loss_pct = (m_loss / m_unshaded * 100.0) if m_unshaded > 1e-6 else 0.0

        total_unshaded += m_unshaded
        total_effective += m_effective

        months.append(
            MonthlyResult(
                month=month,
                month_name=calendar.month_abbr[month],
                days=days,
                unshaded_energy_kwh=round(m_unshaded, 2),
                effective_energy_kwh=round(m_effective, 2),
                shading_loss_kwh=round(m_loss, 2),
                shading_loss_pct=round(m_loss_pct, 2),
            )
        )

    total_loss = max(0.0, total_unshaded - total_effective)
    total_loss_pct = (total_loss / total_unshaded * 100.0) if total_unshaded > 1e-6 else 0.0
    return AnnualResult(
        year=year,
        months=months,
        unshaded_energy_kwh=round(total_unshaded, 2),
        effective_energy_kwh=round(total_effective, 2),
        shading_loss_kwh=round(total_loss, 2),
        shading_loss_pct=round(total_loss_pct, 2),
    )


def compute_financials(
    annual_effective_kwh: float,
    panels: list[PanelArray],
    params: FinancialParams | None = None,
) -> FinancialResult:
    """Compute simple payback period, LCOE, and lifetime net savings."""
    p = params or FinancialParams()
    system_dc_kw = sum(panel.width * panel.height * panel.rated_efficiency for panel in panels)
    total_capex = system_dc_kw * p.system_cost_per_kw
    annual_opex = system_dc_kw * p.annual_opex_per_kw
    gross_savings = annual_effective_kwh * p.electricity_rate_per_kwh
    net_annual_savings = gross_savings - annual_opex

    payback: float | None = (
        round(total_capex / net_annual_savings, 2) if net_annual_savings > 1e-6 else None
    )
    lifetime_energy = annual_effective_kwh * p.project_lifetime_years
    lifetime_cost = total_capex + annual_opex * p.project_lifetime_years
    lcoe = (lifetime_cost / lifetime_energy) if lifetime_energy > 1e-6 else 0.0
    lifetime_net = gross_savings * p.project_lifetime_years - lifetime_cost

    return FinancialResult(
        system_dc_kw=round(system_dc_kw, 3),
        total_capex=round(total_capex, 2),
        annual_savings=round(net_annual_savings, 2),
        simple_payback_years=payback,
        lcoe_per_kwh=round(lcoe, 4),
        lifetime_net_savings=round(lifetime_net, 2),
    )


_MONTH_NAMES = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
]
_DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]


@dataclass(frozen=True)
class MonthlyResult:
    """Monthly energy yield summary scaled from representative 21st-of-month day."""

    month: int
    month_name: str
    days: int
    unshaded_energy_kwh: float
    effective_energy_kwh: float
    shading_loss_kwh: float
    shading_loss_pct: float


@dataclass(frozen=True)
class AnnualResult:
    """Full-year solar yield and shading loss breakdown."""

    year: int
    months: list[MonthlyResult]
    unshaded_energy_kwh: float
    effective_energy_kwh: float
    shading_loss_kwh: float
    shading_loss_pct: float


@dataclass(frozen=True)
class FinancialParams:
    """Simple PV financial parameters."""

    electricity_rate_per_kwh: float = 0.18
    system_cost_per_kw: float = 1800.0
    annual_opex_per_kw: float = 20.0
    project_lifetime_years: int = 25


@dataclass(frozen=True)
class FinancialResult:
    """Payback period, LCOE, and lifetime savings estimate."""

    system_dc_kw: float
    total_capex: float
    annual_gross_savings: float
    annual_opex: float
    annual_net_savings: float
    simple_payback_years: float | None
    lcoe_per_kwh: float
    lifetime_net_savings: float


def simulate_annual(
    config: SimulationConfig,
    panels: list[PanelArray],
    obstacles: list[Obstacle],
    step_hours: float = 1.0,
) -> AnnualResult:
    """Estimate annual energy yield by simulating the 15th of each month (00:00-23:00)."""
    year = config.target_date.year
    months: list[MonthlyResult] = []
    total_unshaded = 0.0
    total_effective = 0.0

    for idx in range(12):
        month_num = idx + 1
        days = _DAYS_IN_MONTH[idx]
        rep_cfg = SimulationConfig(
            latitude_deg=config.latitude_deg,
            longitude_deg=config.longitude_deg,
            target_date=date(year, month_num, 15),
            timezone_offset_hours=config.timezone_offset_hours,
            albedo=config.albedo,
            sample_cols=config.sample_cols,
            sample_rows=config.sample_rows,
            ambient_temp_c=config.ambient_temp_c,
            temp_coeff_per_c=config.temp_coeff_per_c,
            noct_c=config.noct_c,
            weather_derate_factor=config.weather_derate_factor,
        )
        day_res = simulate_day(rep_cfg, panels, obstacles, start_hour=0.0, end_hour=23.0, step_hours=step_hours)
        m_unshaded = day_res.unshaded_energy_kwh * days
        m_effective = day_res.effective_energy_kwh * days
        m_loss = max(0.0, m_unshaded - m_effective)
        m_loss_pct = (m_loss / m_unshaded * 100.0) if m_unshaded > 1e-6 else 0.0

        total_unshaded += m_unshaded
        total_effective += m_effective

        months.append(
            MonthlyResult(
                month=month_num,
                month_name=_MONTH_NAMES[idx],
                days=days,
                unshaded_energy_kwh=round(m_unshaded, 1),
                effective_energy_kwh=round(m_effective, 1),
                shading_loss_kwh=round(m_loss, 1),
                shading_loss_pct=round(m_loss_pct, 2),
            )
        )

    total_loss = max(0.0, total_unshaded - total_effective)
    total_loss_pct = (total_loss / total_unshaded * 100.0) if total_unshaded > 1e-6 else 0.0

    return AnnualResult(
        year=year,
        months=months,
        unshaded_energy_kwh=round(total_unshaded, 1),
        effective_energy_kwh=round(total_effective, 1),
        shading_loss_kwh=round(total_loss, 1),
        shading_loss_pct=round(total_loss_pct, 2),
    )


def compute_financials(
    annual_effective_kwh: float,
    panels: list[PanelArray],
    params: FinancialParams | None = None,
) -> FinancialResult:
    """Compute simple payback period, LCOE, and lifetime net savings."""
    p = params or FinancialParams()
    # Standard STC irradiance 1000 W/m2 = 1 kW/m2
    system_dc_kw = sum(panel.width * panel.height * panel.rated_efficiency for panel in panels)
    capex = system_dc_kw * p.system_cost_per_kw
    gross_savings = annual_effective_kwh * p.electricity_rate_per_kwh
    opex = system_dc_kw * p.annual_opex_per_kw
    net_savings = gross_savings - opex

    payback: float | None = None
    if net_savings > 1e-6:
        payback = round(capex / net_savings, 2)

    lifetime_kwh = annual_effective_kwh * p.project_lifetime_years
    lifetime_cost = capex + opex * p.project_lifetime_years
    lcoe = (lifetime_cost / lifetime_kwh) if lifetime_kwh > 1e-6 else 0.0
    lifetime_net = net_savings * p.project_lifetime_years - capex

    return FinancialResult(
        system_dc_kw=round(system_dc_kw, 2),
        total_capex=round(capex, 2),
        annual_gross_savings=round(gross_savings, 2),
        annual_opex=round(opex, 2),
        annual_net_savings=round(net_savings, 2),
        simple_payback_years=payback,
        lcoe_per_kwh=round(lcoe, 4),
        lifetime_net_savings=round(lifetime_net, 2),
    )
