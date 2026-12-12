"""Command-line interface for the Solar Shadowing simulator."""

from __future__ import annotations

import argparse
import csv
import json
from dataclasses import asdict
from datetime import date
from pathlib import Path
from typing import Any

from .analyzer import SimulationConfig, SimulationResult, simulate_day
from .geometry import Obstacle, PanelArray


def load_scene(scene_path: Path) -> tuple[SimulationConfig, list[PanelArray], list[Obstacle]]:
    """Load simulation configuration, panels, and obstacles from a JSON file."""
    raw: dict[str, Any] = json.loads(scene_path.read_text(encoding="utf-8"))
    cfg_raw = raw.get("config", {})
    target_date = date.fromisoformat(cfg_raw.get("date", "2026-06-21"))
    config = SimulationConfig(
        latitude_deg=float(cfg_raw.get("latitude_deg", 37.7749)),
        longitude_deg=float(cfg_raw.get("longitude_deg", -122.4194)),
        target_date=target_date,
        timezone_offset_hours=cfg_raw.get("timezone_offset_hours"),
        albedo=float(cfg_raw.get("albedo", 0.2)),
        sample_cols=int(cfg_raw.get("sample_cols", 8)),
        sample_rows=int(cfg_raw.get("sample_rows", 4)),
        ambient_temp_c=float(cfg_raw.get("ambient_temp_c", 25.0)),
        temp_coeff_per_c=float(cfg_raw.get("temp_coeff_per_c", -0.004)),
        noct_c=float(cfg_raw.get("noct_c", 45.0)),
        weather_derate_factor=float(cfg_raw.get("weather_derate_factor", 1.0)),
    )

    panels = [
        PanelArray(
            id=str(p["id"]),
            name=str(p.get("name", p["id"])),
            x=float(p["x"]),
            y=float(p["y"]),
            z=float(p["z"]),
            width=float(p["width"]),
            height=float(p["height"]),
            tilt_deg=float(p["tilt_deg"]),
            azimuth_deg=float(p["azimuth_deg"]),
            rated_efficiency=float(p.get("rated_efficiency", 0.20)),
        )
        for p in raw.get("panels", [])
    ]

    obstacles = [
        Obstacle(
            id=str(o["id"]),
            name=str(o.get("name", o["id"])),
            kind=o.get("kind", "box"),
            x=float(o["x"]),
            z=float(o["z"]),
            width=float(o["width"]),
            depth=float(o["depth"]),
            height=float(o["height"]),
            y_base=float(o.get("y_base", 0.0)),
        )
        for o in raw.get("obstacles", [])
    ]
    return config, panels, obstacles


def format_hour(hour_float: float) -> str:
    h = int(hour_float)
    m = int(round((hour_float - h) * 60))
    if m == 60:
        h += 1
        m = 0
    return f"{h:02d}:{m:02d}"


def print_summary(result: SimulationResult) -> None:
    """Print formatted hourly table and daily totals."""
    cfg = result.config
    print(f"\nSolar Shadowing Analysis | Date: {cfg.target_date.isoformat()} | Lat: {cfg.latitude_deg:.4f}, Lon: {cfg.longitude_deg:.4f}")
    print("-" * 92)
    print(f"{'Time':>6}  {'Elev':>6}  {'Azim':>6}  {'DNI':>7}  {'Shaded%':>8}  {'Unshaded kW':>11}  {'Effective kW':>12}  {'Loss%':>6}")
    print("-" * 92)
    for step in result.steps:
        if not step.solar.is_daylight and step.unshaded_power_kw == 0.0:
            continue
        print(
            f"{format_hour(step.hour_local):>6}  "
            f"{step.solar.elevation_deg:5.1f}°  "
            f"{step.solar.azimuth_deg:5.1f}°  "
            f"{step.solar.dni_w_m2:7.1f}  "
            f"{step.avg_shaded_fraction * 100:7.1f}%  "
            f"{step.unshaded_power_kw:11.3f}  "
            f"{step.effective_power_kw:12.3f}  "
            f"{step.shading_loss_pct:5.1f}%"
        )
    print("-" * 92)
    print(
        f"Daily Energy: Unshaded = {result.unshaded_energy_kwh:.2f} kWh | "
        f"Effective = {result.effective_energy_kwh:.2f} kWh | "
        f"Shading Loss = {result.shading_loss_kwh:.2f} kWh ({result.shading_loss_pct:.2f}%)"
    )
    print(
        f"Peak Power:   Unshaded = {result.peak_unshaded_kw:.2f} kW  | "
        f"Effective = {result.peak_effective_kw:.2f} kW\n"
    )


def export_csv(result: SimulationResult, csv_path: Path) -> None:
    """Write hourly simulation time-series to CSV."""
    with csv_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow([
            "hour_local",
            "time",
            "elevation_deg",
            "azimuth_deg",
            "dni_w_m2",
            "dhi_w_m2",
            "ghi_w_m2",
            "avg_shaded_fraction",
            "unshaded_power_kw",
            "effective_power_kw",
            "shading_loss_kw",
            "shading_loss_pct",
        ])
        for step in result.steps:
            writer.writerow([
                step.hour_local,
                format_hour(step.hour_local),
                step.solar.elevation_deg,
                step.solar.azimuth_deg,
                step.solar.dni_w_m2,
                step.solar.dhi_w_m2,
                step.solar.ghi_w_m2,
                step.avg_shaded_fraction,
                step.unshaded_power_kw,
                step.effective_power_kw,
                step.shading_loss_kw,
                step.shading_loss_pct,
            ])


def export_json(result: SimulationResult, json_path: Path) -> None:
    """Write full simulation result to JSON."""
    payload = asdict(result)
    payload["config"]["target_date"] = result.config.target_date.isoformat()
    json_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")


def main() -> None:
    default_scene = Path(__file__).resolve().parent.parent / "sample_scene.json"
    parser = argparse.ArgumentParser(description="Solar Shadowing 3D Ray-Casting & Irradiance CLI")
    parser.add_argument("--scene", type=Path, default=default_scene, help="Path to scene JSON file")
    parser.add_argument("--date", type=str, default=None, help="Override date (YYYY-MM-DD)")
    parser.add_argument("--lat", type=float, default=None, help="Override latitude (degrees)")
    parser.add_argument("--lon", type=float, default=None, help="Override longitude (degrees)")
    parser.add_argument("--step", type=float, default=0.5, help="Time step in hours (default: 0.5)")
    parser.add_argument("--csv", type=Path, default=None, help="Optional CSV output path")
    parser.add_argument("--json", type=Path, default=None, help="Optional JSON output path")
    args = parser.parse_args()

    config, panels, obstacles = load_scene(args.scene)
    config = SimulationConfig(
        latitude_deg=args.lat if args.lat is not None else config.latitude_deg,
        longitude_deg=args.lon if args.lon is not None else config.longitude_deg,
        target_date=date.fromisoformat(args.date) if args.date else config.target_date,
        timezone_offset_hours=config.timezone_offset_hours,
        albedo=config.albedo,
        sample_cols=config.sample_cols,
        sample_rows=config.sample_rows,
    )

    result = simulate_day(config, panels, obstacles, step_hours=args.step)
    print_summary(result)

    if args.csv:
        export_csv(result, args.csv)
        print(f"Exported CSV to {args.csv}")
    if args.json:
        export_json(result, args.json)
        print(f"Exported JSON to {args.json}")


if __name__ == "__main__":
    main()
