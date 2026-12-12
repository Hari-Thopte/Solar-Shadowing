"""3D geometry primitives and ray-casting shadow intersection tests."""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Literal


Vec3 = tuple[float, float, float]


@dataclass(frozen=True)
class Obstacle:
    """3D shadow-casting obstacle in Y-up world coordinates (meters).

    x, z represent the center on the ground plane; y_base is the bottom elevation.
    kind='box' uses width (X), depth (Z), height (Y).
    kind='tree' models a trunk + spherical/cylindrical canopy bounded by width/height.
    """

    id: str
    name: str
    kind: Literal["box", "tree", "wall"]
    x: float
    z: float
    width: float
    depth: float
    height: float
    y_base: float = 0.0

    def aabb_bounds(self) -> tuple[Vec3, Vec3]:
        """Return (min_corner, max_corner) for box/wall bounding volume."""
        half_w = self.width * 0.5
        half_d = self.depth * 0.5
        return (
            (self.x - half_w, self.y_base, self.z - half_d),
            (self.x + half_w, self.y_base + self.height, self.z + half_d),
        )


@dataclass(frozen=True)
class PanelArray:
    """Solar photovoltaic panel array in Y-up world coordinates (meters)."""

    id: str
    name: str
    x: float
    y: float
    z: float
    width: float
    height: float
    tilt_deg: float
    azimuth_deg: float
    rated_efficiency: float = 0.20

    def normal(self) -> Vec3:
        """Unit surface normal of the panel front face."""
        tilt = math.radians(self.tilt_deg)
        az = math.radians(self.azimuth_deg)
        return (
            math.sin(tilt) * math.sin(az),
            math.cos(tilt),
            -math.sin(tilt) * math.cos(az),
        )

    def local_axes(self) -> tuple[Vec3, Vec3, Vec3]:
        """Return orthonormal basis (u_width, v_slope, normal) for the panel."""
        tilt = math.radians(self.tilt_deg)
        az = math.radians(self.azimuth_deg)
        u = (math.cos(az), 0.0, math.sin(az))
        v = (
            -math.cos(tilt) * math.sin(az),
            math.sin(tilt),
            math.cos(tilt) * math.cos(az),
        )
        n = self.normal()
        return u, v, n

    def sample_points(self, cols: int = 8, rows: int = 4) -> list[Vec3]:
        """Generate a uniform grid of 3D sample points across the panel surface."""
        u, v, n = self.local_axes()
        # Small offset along normal prevents self-intersection at grazing angles
        eps = 0.02
        cx = self.x + n[0] * eps
        cy = self.y + n[1] * eps
        cz = self.z + n[2] * eps

        points: list[Vec3] = []
        for r in range(rows):
            fv = ((r + 0.5) / rows - 0.5) * self.height
            for c in range(cols):
                fu = ((c + 0.5) / cols - 0.5) * self.width
                px = cx + u[0] * fu + v[0] * fv
                py = cy + u[1] * fu + v[1] * fv
                pz = cz + u[2] * fu + v[2] * fv
                points.append((px, py, pz))
        return points


@dataclass(frozen=True)
class RayHit:
    """Result of a shadow ray intersection test."""

    hit: bool
    distance: float | None = None
    obstacle_id: str | None = None


def ray_intersects_aabb(
    origin: Vec3,
    direction: Vec3,
    bmin: Vec3,
    bmax: Vec3,
    t_min_eps: float = 1e-4,
) -> float | None:
    """Slab method ray-AABB intersection. Returns hit distance t > t_min_eps or None."""
    tmin = t_min_eps
    tmax = float("inf")

    for i in range(3):
        d = direction[i]
        o = origin[i]
        if abs(d) < 1e-9:
            if o < bmin[i] or o > bmax[i]:
                return None
        else:
            inv_d = 1.0 / d
            t1 = (bmin[i] - o) * inv_d
            t2 = (bmax[i] - o) * inv_d
            if t1 > t2:
                t1, t2 = t2, t1
            tmin = max(tmin, t1)
            tmax = min(tmax, t2)
            if tmin > tmax:
                return None
    return tmin if tmin > t_min_eps else None


def ray_intersects_cylinder(
    origin: Vec3,
    direction: Vec3,
    center_x: float,
    center_z: float,
    y_min: float,
    y_max: float,
    radius: float,
    t_min_eps: float = 1e-4,
) -> float | None:
    """Intersect ray with a vertical finite cylinder (used for tree trunks/canopies)."""
    ox = origin[0] - center_x
    oz = origin[2] - center_z
    dx = direction[0]
    dz = direction[2]

    a = dx * dx + dz * dz
    best_t: float | None = None

    if a > 1e-9:
        b = 2.0 * (ox * dx + oz * dz)
        c = ox * ox + oz * oz - radius * radius
        disc = b * b - 4.0 * a * c
        if disc >= 0.0:
            sqrt_disc = math.sqrt(disc)
            for t in ((-b - sqrt_disc) / (2.0 * a), (-b + sqrt_disc) / (2.0 * a)):
                if t > t_min_eps:
                    y_hit = origin[1] + t * direction[1]
                    if y_min <= y_hit <= y_max:
                        if best_t is None or t < best_t:
                            best_t = t

    # Check top and bottom caps
    if abs(direction[1]) > 1e-9:
        for cap_y in (y_min, y_max):
            t_cap = (cap_y - origin[1]) / direction[1]
            if t_cap > t_min_eps:
                hx = ox + t_cap * dx
                hz = oz + t_cap * dz
                if hx * hx + hz * hz <= radius * radius:
                    if best_t is None or t_cap < best_t:
                        best_t = t_cap

    return best_t


def ray_intersects_obstacle(origin: Vec3, direction: Vec3, obstacle: Obstacle) -> float | None:
    """Test whether a ray toward the Sun hits the given obstacle."""
    if obstacle.kind == "tree":
        radius = max(obstacle.width, obstacle.depth) * 0.5
        trunk_r = max(0.18, radius * 0.16)
        trunk_h = obstacle.height * 0.42
        canopy_y_min = obstacle.y_base + obstacle.height * 0.30
        canopy_y_max = obstacle.y_base + obstacle.height

        t_trunk = ray_intersects_cylinder(
            origin,
            direction,
            obstacle.x,
            obstacle.z,
            obstacle.y_base,
            obstacle.y_base + trunk_h,
            trunk_r,
        )
        t_canopy = ray_intersects_cylinder(
            origin,
            direction,
            obstacle.x,
            obstacle.z,
            canopy_y_min,
            canopy_y_max,
            radius,
        )
        hits = [t for t in (t_trunk, t_canopy) if t is not None]
        return min(hits) if hits else None

    bmin, bmax = obstacle.aabb_bounds()
    return ray_intersects_aabb(origin, direction, bmin, bmax)


def cast_shadow_ray(origin: Vec3, sun_dir: Vec3, obstacles: list[Obstacle]) -> RayHit:
    """Cast a shadow ray from origin toward sun_dir against all obstacles."""
    best_t: float | None = None
    best_id: str | None = None
    for obs in obstacles:
        t = ray_intersects_obstacle(origin, sun_dir, obs)
        if t is not None and (best_t is None or t < best_t):
            best_t = t
            best_id = obs.id
    return RayHit(hit=best_t is not None, distance=best_t, obstacle_id=best_id)
