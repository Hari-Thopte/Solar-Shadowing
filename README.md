# Solar Shadowing Simulator

A **3D Solar Shadowing & Irradiance Analysis** project featuring:
1. **`python_sim/`** — Pure-Python solar position, 3D ray-casting shadow engine, POA irradiance & energy loss analyzer, CLI, HTTP JSON API, and unit tests.
2. **`web/`** — Interactive React + TypeScript + Three.js 3D web application with a live 3D solar-day landing page, real-time `PCFSoftShadowMap` shadows, 3D sun-ray visualization, hourly/annual yield curves, financial model, and optional Python API verification.

---

## 1. Python Simulation & Analysis Tool (`python_sim/`)

No external Python packages are required (standard library only).

### Run Unit Tests
From the repository root or `python_sim/`:
```sh
python -m unittest discover -s python_sim/tests -v
```
Or with `pytest` (if installed):
```sh
pytest
```

### Run CLI Analysis
```sh
cd python_sim
python -m solar_sim.cli --step 1.0
```
Optional flags:
- `--scene path/to/scene.json`
- `--date 2026-12-21`
- `--lat 37.7749 --lon -122.4194`
- `--csv output.csv --json output.json`

### Run Python JSON API Server (for Web App integration)
```sh
cd python_sim
python -m solar_sim.api --port 8000
```

---

## 2. Interactive 3D Web App (`web/`)

### Install & Start Dev Server
```sh
cd web
npm install
npm run dev
```
Open `http://localhost:5173` in your browser.

### Run Web Unit Tests
```sh
cd web
npm test
```

### Production Build
```sh
cd web
npm run build
```

---

## 3. Architecture & Design Notes

- **Dual-Engine Parity (`python_sim` ↔ `web/src/solar/solarMath.ts`)**: Both engines implement identical Spencer/NOAA solar position equations, Kasten & Young air mass + Meinel clear-sky DNI/DHI/GHI, and 3D ray-AABB / ray-cylinder shadow intersection. This lets the browser run at 60 fps offline while allowing exact cross-verification against the Python HTTP API (`/api/simulate/day`, `/api/simulate/annual`).
- **Coordinate System**: Right-handed Y-up world coordinates (`+X` East, `+Y` Up, `-Z` North, `+Z` South) with compass azimuth clockwise from North (`0°` N, `90°` E, `180°` S, `270°` W). Three.js panel orientation uses `Matrix4.makeBasis(u, v, n)` so the 3D mesh matches the ray-caster's `samplePanelPoints` basis identically.
- **Modular Frontend**: `App.tsx` orchestrates state between `SimulatorHeader` (with **Reset Demo**), `SceneSidebar` (presets, site/array controls, GeoJSON import, object inspector), `SolarViewport3D` (Three.js `PCFSoftShadowMap` + sun rays), and `AnalyticsSidebar` (`Day & Heatmap` and `Annual & Finance` tabs).
- **Zero-Dependency Python Core**: `python_sim` uses only the Python standard library (`math`, `dataclasses`, `json`, `http.server`, `unittest`) so it installs cleanly via `pyproject.toml` with no native wheel build requirements.

---

## 4. Limitations & Known Issues

- **Clear-Sky Irradiance Model**: Irradiance uses a clear-sky air-mass model rather than historical TMY/satellite cloud-cover weather files; real-world annual yields will be lower in overcast climates.
- **GeoJSON Building Approximation**: Imported OSM/GeoJSON polygons are converted to axis-aligned bounding boxes (`Obstacle(kind="box")`) using `height` or `building:levels × 3.2m`; pitched roofs and non-rectangular footprints are approximated by their bounding box.
- **Static Albedo & Diffuse**: Ground-reflected albedo is treated as a uniform site constant, and diffuse sky irradiance uses an isotropic Liu-Jordan model without horizon sky-view masking.
- **Walkthrough / Demo**: Use the **Reset Demo** button in the simulator top bar at any time to restore the default rooftop scene, or switch between presets in the left sidebar.

