"""Astronomical solar position and clear-sky irradiance calculations."""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import date


@dataclass(frozen=True)
class SolarPosition:
    """Solar angles and clear-sky irradiance components for a given instant."""

    elevation_deg: float
    azimuth_deg: float
    zenith_deg: float
    declination_deg: float
    hour_angle_deg: float
    air_mass: float
    dni_w_m2: float
    dhi_w_m2: float
    ghi_w_m2: float
    is_daylight: bool


def sun_direction_vector(elevation_deg: float, azimuth_deg: float) -> tuple[float, float, float]:
    """Return unit vector (x, y, z) pointing toward the Sun in Y-up coordinates.

    Coordinate convention: +X = East, +Y = Up, -Z = North, +Z = South.
    Azimuth is clockwise from North (0=N, 90=E, 180=S, 270=W).
    """
    el = math.radians(elevation_deg)
    az = math.radians(azimuth_deg)
    cos_el = math.cos(el)
    return (
        cos_el * math.sin(az),
        math.sin(el),
        -cos_el * math.cos(az),
    )


def compute_solar_position(
    latitude_deg: float,
    longitude_deg: float,
    target_date: date,
    hour_local: float,
    timezone_offset_hours: float | None = None,
) -> SolarPosition:
    """Compute solar position and clear-sky irradiance using Spencer/NOAA equations.

    Args:
        latitude_deg: Observer latitude in degrees (+North, -South).
        longitude_deg: Observer longitude in degrees (+East, -West).
        target_date: Calendar date.
        hour_local: Local solar/clock time in fractional hours (0.0 to 24.0).
        timezone_offset_hours: UTC offset in hours. If None, approximated from longitude.
    """
    if timezone_offset_hours is None:
        timezone_offset_hours = round(longitude_deg / 15.0)

    day_of_year = target_date.timetuple().tm_yday
    # Fractional year gamma (radians)
    gamma = (2.0 * math.pi / 365.0) * (day_of_year - 1 + (hour_local - 12.0) / 24.0)

    # Equation of time (minutes)
    eqtime = 229.18 * (
        0.000075
        + 0.001868 * math.cos(gamma)
        - 0.032077 * math.sin(gamma)
        - 0.014615 * math.cos(2.0 * gamma)
        - 0.040849 * math.sin(2.0 * gamma)
    )

    # Solar declination (radians)
    decl = (
        0.006918
        - 0.399912 * math.cos(gamma)
        + 0.070257 * math.sin(gamma)
        - 0.006758 * math.cos(2.0 * gamma)
        + 0.000907 * math.sin(2.0 * gamma)
        - 0.002697 * math.cos(3.0 * gamma)
        + 0.00148 * math.sin(3.0 * gamma)
    )

    # True solar time (minutes)
    time_offset = eqtime + 4.0 * longitude_deg - 60.0 * timezone_offset_hours
    tst = hour_local * 60.0 + time_offset
    hour_angle_deg = (tst / 4.0) - 180.0
    ha = math.radians(hour_angle_deg)

    lat = math.radians(latitude_deg)
    cos_zenith = (
        math.sin(lat) * math.sin(decl)
        + math.cos(lat) * math.cos(decl) * math.cos(ha)
    )
    cos_zenith = max(-1.0, min(1.0, cos_zenith))
    zenith_rad = math.acos(cos_zenith)
    zenith_deg = math.degrees(zenith_rad)
    elevation_deg = 90.0 - zenith_deg

    # Solar azimuth (clockwise from North)
    sin_zenith = math.sin(zenith_rad)
    if sin_zenith > 1e-6:
        cos_az = (
            math.sin(lat) * cos_zenith - math.sin(decl)
        ) / (math.cos(lat) * sin_zenith)
        cos_az = max(-1.0, min(1.0, cos_az))
        az_rad = math.acos(cos_az)
        if hour_angle_deg > 0.0:
            azimuth_deg = (math.degrees(az_rad) + 180.0) % 360.0
        else:
            azimuth_deg = (540.0 - math.degrees(az_rad)) % 360.0
    else:
        azimuth_deg = 180.0 if latitude_deg >= 0 else 0.0

    # Clear-sky irradiance (Kasten & Young air mass + Meinel DNI model)
    is_daylight = elevation_deg > 0.5
    if is_daylight:
        air_mass = 1.0 / (
            math.cos(zenith_rad)
            + 0.50572 * ((96.07995 - zenith_deg) ** -1.6364)
        )
        # Extraterrestrial irradiance adjusted for Earth-Sun distance
        eccentricity = 1.0 + 0.033 * math.cos(2.0 * math.pi * day_of_year / 365.0)
        i0 = 1367.0 * eccentricity
        dni = i0 * (0.7 ** (air_mass ** 0.678))
        dhi = 0.12 * dni * math.sin(math.radians(elevation_deg)) + 20.0 * math.sin(math.radians(elevation_deg))
        ghi = dni * math.sin(math.radians(elevation_deg)) + dhi
    else:
        air_mass = 0.0
        dni = 0.0
        dhi = 0.0
        ghi = 0.0

    return SolarPosition(
        elevation_deg=round(elevation_deg, 4),
        azimuth_deg=round(azimuth_deg, 4),
        zenith_deg=round(zenith_deg, 4),
        declination_deg=round(math.degrees(decl), 4),
        hour_angle_deg=round(hour_angle_deg, 4),
        air_mass=round(air_mass, 4),
        dni_w_m2=round(dni, 2),
        dhi_w_m2=round(dhi, 2),
        ghi_w_m2=round(ghi, 2),
        is_daylight=is_daylight,
    )
