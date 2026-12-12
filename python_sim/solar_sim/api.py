"""Lightweight HTTP JSON API server for the Solar Shadowing simulator."""

from __future__ import annotations

import argparse
import json
from dataclasses import asdict
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

from .analyzer import (
    FinancialParams,
    SimulationConfig,
    compute_financials,
    simulate_annual,
    simulate_day,
    simulate_instant,
)
from .geometry import Obstacle, PanelArray


def _parse_payload(raw: dict[str, Any]) -> tuple[SimulationConfig, list[PanelArray], list[Obstacle]]:
    cfg_raw = raw.get("config", {})
    config = SimulationConfig(
        latitude_deg=float(cfg_raw.get("latitude_deg", 37.7749)),
        longitude_deg=float(cfg_raw.get("longitude_deg", -122.4194)),
        target_date=date.fromisoformat(cfg_raw.get("date", "2026-06-21")),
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


class SolarApiHandler(BaseHTTPRequestHandler):
    """Handles CORS-enabled JSON simulation requests."""

    def _send_json(self, status: int, data: dict[str, Any]) -> None:
        body = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:
        self._send_json(204, {})

    def do_GET(self) -> None:
        if self.path == "/api/health":
            self._send_json(200, {"status": "ok", "engine": "solar_sim-python"})
            return
        self._send_json(404, {"error": "Not found"})

    def do_POST(self) -> None:
        try:
            length = int(self.headers.get("Content-Length", "0"))
            raw = json.loads(self.rfile.read(length).decode("utf-8"))
            config, panels, obstacles = _parse_payload(raw)

            if self.path == "/api/simulate/instant":
                hour = float(raw.get("hour_local", 12.0))
                res = simulate_instant(config, hour, panels, obstacles)
                self._send_json(200, asdict(res))
                return

            if self.path == "/api/simulate/day":
                step = float(raw.get("step_hours", 0.5))
                res = simulate_day(config, panels, obstacles, step_hours=step)
                payload = asdict(res)
                payload["config"]["target_date"] = res.config.target_date.isoformat()
                self._send_json(200, payload)
                return

            if self.path == "/api/simulate/annual":
                step = float(raw.get("step_hours", 1.0))
                annual = simulate_annual(config, panels, obstacles, step_hours=step)
                fin_raw = raw.get("financials") or {}
                fin_params = FinancialParams(
                    electricity_rate_per_kwh=float(fin_raw.get("electricity_rate_per_kwh", 0.18)),
                    system_cost_per_kw=float(fin_raw.get("system_cost_per_kw", 1800.0)),
                    annual_opex_per_kw=float(fin_raw.get("annual_opex_per_kw", 20.0)),
                    project_lifetime_years=int(fin_raw.get("project_lifetime_years", 25)),
                )
                financials = compute_financials(annual.effective_energy_kwh, panels, fin_params)
                self._send_json(200, {"annual": asdict(annual), "financials": asdict(financials)})
                return

            if self.path == "/api/simulate/annual":
                step = float(raw.get("step_hours", 1.0))
                res = simulate_annual(config, panels, obstacles, step_hours=step)
                fin_raw = raw.get("financials") or {}
                fin_params = FinancialParams(
                    electricity_rate_per_kwh=float(fin_raw.get("electricity_rate_per_kwh", 0.18)),
                    system_cost_per_kw=float(fin_raw.get("system_cost_per_kw", 1800.0)),
                    annual_opex_per_kw=float(fin_raw.get("annual_opex_per_kw", 20.0)),
                    project_lifetime_years=int(fin_raw.get("project_lifetime_years", 25)),
                )
                fin = compute_financials(res.effective_energy_kwh, panels, fin_params)
                payload = asdict(res)
                payload["financials"] = asdict(fin)
                self._send_json(200, payload)
                return

            if self.path == "/api/simulate/annual":
                step = float(raw.get("step_hours", 1.0))
                res = simulate_annual(config, panels, obstacles, step_hours=step)
                fin_raw = raw.get("financials") or {}
                fin_params = FinancialParams(
                    electricity_rate_per_kwh=float(fin_raw.get("electricity_rate_per_kwh", 0.18)),
                    system_cost_per_kw=float(fin_raw.get("system_cost_per_kw", 1800.0)),
                    annual_opex_per_kw=float(fin_raw.get("annual_opex_per_kw", 20.0)),
                    project_lifetime_years=int(fin_raw.get("project_lifetime_years", 25)),
                )
                fin = compute_financials(res.effective_energy_kwh, panels, fin_params)
                self._send_json(200, {"annual": asdict(res), "financials": asdict(fin)})
                return

            if self.path == "/api/simulate/annual":
                step = float(raw.get("step_hours", 1.0))
                annual = simulate_annual(config, panels, obstacles, step_hours=step)
                fin_raw = raw.get("financials") or {}
                fin_params = FinancialParams(
                    electricity_rate_per_kwh=float(fin_raw.get("electricity_rate_per_kwh", 0.18)),
                    system_cost_per_kw=float(fin_raw.get("system_cost_per_kw", 1800.0)),
                    annual_opex_per_kw=float(fin_raw.get("annual_opex_per_kw", 20.0)),
                    project_lifetime_years=int(fin_raw.get("project_lifetime_years", 25)),
                )
                fin = compute_financials(annual.effective_energy_kwh, panels, fin_params)
                self._send_json(200, {"annual": asdict(annual), "financials": asdict(fin)})
                return

            self._send_json(404, {"error": "Not found"})
        except Exception as exc:
            self._send_json(400, {"error": str(exc)})


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Solar Shadowing Python API server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()

    server = ThreadingHTTPServer((args.host, args.port), SolarApiHandler)
    print(f"Solar Shadowing API listening on http://{args.host}:{args.port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down API server.")
        server.server_close()


if __name__ == "__main__":
    main()
