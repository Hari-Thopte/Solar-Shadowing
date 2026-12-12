"""HTTP integration / contract tests for the solar_sim API server."""

from __future__ import annotations

import json
import sys
import threading
import unittest
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

_PYTHON_SIM_DIR = str(Path(__file__).resolve().parent.parent)
if _PYTHON_SIM_DIR not in sys.path:
    sys.path.insert(0, _PYTHON_SIM_DIR)

from solar_sim.api import SolarApiHandler


class TestSolarApiContract(unittest.TestCase):
    server: ThreadingHTTPServer
    thread: threading.Thread
    base_url: str
    sample_payload: dict

    @classmethod
    def setUpClass(cls) -> None:
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), SolarApiHandler)
        port = cls.server.server_address[1]
        cls.base_url = f"http://127.0.0.1:{port}"
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

        sample_path = Path(_PYTHON_SIM_DIR) / "sample_scene.json"
        cls.sample_payload = json.loads(sample_path.read_text(encoding="utf-8"))

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()
        cls.server.server_close()

    def _post(self, path: str, body: dict) -> dict:
        req = urllib.request.Request(
            f"{self.base_url}{path}",
            data=json.dumps(body).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=5) as resp:
            self.assertEqual(resp.status, 200)
            return json.loads(resp.read().decode("utf-8"))

    def test_health_endpoint(self) -> None:
        with urllib.request.urlopen(f"{self.base_url}/api/health", timeout=5) as resp:
            self.assertEqual(resp.status, 200)
            data = json.loads(resp.read().decode("utf-8"))
        self.assertEqual(data["status"], "ok")

    def test_instant_contract(self) -> None:
        data = self._post("/api/simulate/instant", {**self.sample_payload, "hour_local": 17.0})
        self.assertIn("solar", data)
        self.assertIn("panels", data)
        self.assertGreater(data["avg_shaded_fraction"], 0.4)
        self.assertGreater(data["effective_power_kw"], 0.0)

    def test_day_contract(self) -> None:
        data = self._post("/api/simulate/day", {**self.sample_payload, "step_hours": 1.0})
        self.assertIn("steps", data)
        self.assertGreater(data["effective_energy_kwh"], 40.0)
        self.assertGreater(data["unshaded_energy_kwh"], data["effective_energy_kwh"])

    def test_annual_and_financial_contract(self) -> None:
        data = self._post(
            "/api/simulate/annual",
            {
                **self.sample_payload,
                "step_hours": 2.0,
                "financials": {"electricity_rate_per_kwh": 0.22, "system_cost_per_kw": 1800},
            },
        )
        self.assertEqual(len(data["annual"]["months"]), 12)
        self.assertGreater(data["annual"]["effective_energy_kwh"], 5000.0)
        self.assertGreater(data["financials"]["annual_net_savings"], 0.0)
        self.assertIsNotNone(data["financials"]["simple_payback_years"])


if __name__ == "__main__":
    unittest.main()
