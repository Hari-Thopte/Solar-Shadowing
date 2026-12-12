"""Import building footprints from GeoJSON / OpenStreetMap FeatureCollections."""

from __future__ import annotations

import math
from typing import Any

from .geometry import Obstacle

_EARTH_RADIUS_M = 6_371_000.0


def _latlon_to_local_xz(
    lat: float,
    lon: float,
    origin_lat: float,
    origin_lon: float,
) -> tuple[float, float]:
    """Convert (lat, lon) to local Y-up (x=East, z=South) meters around origin."""
    lat_rad = math.radians(origin_lat)
    dx = math.radians(lon - origin_lon) * _EARTH_RADIUS_M * math.cos(lat_rad)
    dz = -math.radians(lat - origin_lat) * _EARTH_RADIUS_M
    return dx, dz


def _parse_height(props: dict[str, Any], default_height: float) -> float:
    raw_h = props.get("height")
    if raw_h is not None:
        try:
            cleaned = str(raw_h).lower().replace("m", "").strip()
            val = float(cleaned)
            if val > 0:
                return val
        except ValueError:
            pass

    levels = props.get("building:levels") or props.get("levels")
    if levels is not None:
        try:
            val = float(levels) * 3.2
            if val > 0:
                return val
        except ValueError:
            pass

    return default_height


def _extract_rings(geometry: dict[str, Any]) -> list[list[list[float]]]:
    gtype = geometry.get("type")
    coords = geometry.get("coordinates") or []
    if gtype == "Polygon" and coords:
        return [coords[0]]
    if gtype == "MultiPolygon" and coords:
        return [poly[0] for poly in coords if poly]
    return []


def obstacles_from_geojson(
    geojson: dict[str, Any],
    origin_lat: float,
    origin_lon: float,
    default_height: float = 8.0,
    max_distance_m: float = 120.0,
) -> list[Obstacle]:
    """Convert GeoJSON building polygons into local 3D box Obstacle instances."""
    features = geojson.get("features") or []
    obstacles: list[Obstacle] = []

    for idx, feat in enumerate(features):
        geom = feat.get("geometry")
        if not geom:
            continue
        props = feat.get("properties") or {}
        rings = _extract_rings(geom)
        if not rings:
            continue

        height = _parse_height(props, default_height)
        name = str(props.get("name") or props.get("building") or f"OSM Building {idx + 1}")
        if name == "yes":
            name = f"OSM Building {idx + 1}"

        for r_idx, ring in enumerate(rings):
            if len(ring) < 3:
                continue
            pts = [_latlon_to_local_xz(pt[1], pt[0], origin_lat, origin_lon) for pt in ring]
            xs = [p[0] for p in pts]
            zs = [p[1] for p in pts]
            cx = (min(xs) + max(xs)) * 0.5
            cz = (min(zs) + max(zs)) * 0.5
            if math.hypot(cx, cz) > max_distance_m:
                continue

            width = max(1.0, max(xs) - min(xs))
            depth = max(1.0, max(zs) - min(zs))
            obstacles.append(
                Obstacle(
                    id=f"geo-{idx}-{r_idx}",
                    name=name,
                    kind="box",
                    x=round(cx, 2),
                    z=round(cz, 2),
                    width=round(width, 2),
                    depth=round(depth, 2),
                    height=round(height, 2),
                    y_base=0.0,
                )
            )

    return obstacles
