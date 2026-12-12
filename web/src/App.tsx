import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnalyticsSidebar } from './components/AnalyticsSidebar';
import { LandingPage } from './components/LandingPage';
import { SceneSidebar } from './components/SceneSidebar';
import { SimulatorHeader } from './components/SimulatorHeader';
import { CameraPreset, SolarViewport3D } from './components/SolarViewport3D';
import {
  DEFAULT_CONFIG,
  DEFAULT_OBSTACLES,
  DEFAULT_PANELS,
  SCENE_PRESETS,
} from './solar/defaultScene';
import { obstaclesFromGeoJson } from './solar/geojsonImport';
import { downloadCsvReport, openPrintablePdfReport } from './solar/reportExport';
import {
  computeFinancials,
  simulateAnnual,
  simulateDay,
  simulateInstant,
} from './solar/solarMath';
import {
  FinancialParams,
  Obstacle,
  ObstacleKind,
  PanelArray,
  SimulationConfig,
} from './types/solar';

export function App() {
  const [view, setView] = useState<'landing' | 'simulator'>('landing');
  const [presetId, setPresetId] = useState<string>('rooftop-default');
  const [config, setConfig] = useState<SimulationConfig>(DEFAULT_CONFIG);
  const [panels, setPanels] = useState<PanelArray[]>(DEFAULT_PANELS);
  const [obstacles, setObstacles] = useState<Obstacle[]>(DEFAULT_OBSTACLES);
  const [hourLocal, setHourLocal] = useState<number>(16.5);
  const [stepHours, setStepHours] = useState<number>(0.5);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [selectedId, setSelectedId] = useState<string | null>('obs-1');
  const [showRays, setShowRays] = useState<boolean>(true);
  const [rightTab, setRightTab] = useState<'day' | 'annual'>('day');
  const [financialParams, setFinancialParams] = useState<FinancialParams>({
    electricity_rate_per_kwh: 0.18,
    system_cost_per_kw: 1800,
    annual_opex_per_kw: 20,
    project_lifetime_years: 25,
  });
  const [cameraCommand, setCameraCommand] = useState<{ preset: CameraPreset; seq: number } | null>(
    null,
  );
  const [pythonStatus, setPythonStatus] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const geoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setHourLocal((prev) => {
        const next = prev + 0.1;
        return next > 20 ? 5.5 : Number(next.toFixed(2));
      });
    }, 80);
    return () => window.clearInterval(timer);
  }, [isPlaying]);

  const instant = useMemo(
    () => simulateInstant(config, hourLocal, panels, obstacles),
    [config, hourLocal, panels, obstacles],
  );

  const dayResult = useMemo(
    () => simulateDay(config, panels, obstacles, 5, 20, stepHours),
    [config, panels, obstacles, stepHours],
  );

  const annualResult = useMemo(
    () => simulateAnnual(config, panels, obstacles, 1.0),
    [config, panels, obstacles],
  );

  const financialResult = useMemo(
    () => computeFinancials(annualResult.effective_energy_kwh, panels, financialParams),
    [annualResult.effective_energy_kwh, panels, financialParams],
  );

  const resetDemo = () => {
    setPresetId('rooftop-default');
    setConfig(DEFAULT_CONFIG);
    setPanels(DEFAULT_PANELS);
    setObstacles(DEFAULT_OBSTACLES);
    setHourLocal(16.5);
    setStepHours(0.5);
    setIsPlaying(false);
    setSelectedId('obs-1');
    setShowRays(true);
    setPythonStatus('Demo reset to default rooftop scene.');
  };

  const selectPreset = (id: string) => {
    const preset = SCENE_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setPresetId(id);
    setConfig(preset.config);
    setPanels(preset.panels);
    setObstacles(preset.obstacles);
    setSelectedId(null);
  };

  const addPanel = () => {
    const id = `panel-${Date.now().toString().slice(-4)}`;
    setPanels((prev) => [
      ...prev,
      {
        id,
        name: `Roof Array ${prev.length + 1}`,
        x: 0,
        y: 3.2,
        z: -4,
        width: 4.5,
        height: 3.0,
        tilt_deg: 28,
        azimuth_deg: 180,
        rated_efficiency: 0.21,
      },
    ]);
    setSelectedId(id);
  };

  const addObstacle = (kind: ObstacleKind) => {
    const id = `obs-${Date.now().toString().slice(-4)}`;
    const defaults: Record<ObstacleKind, Omit<Obstacle, 'id'>> = {
      box: {
        name: `Building ${obstacles.length + 1}`,
        kind: 'box',
        x: -8,
        z: -3,
        width: 5,
        depth: 5,
        height: 8,
        y_base: 0,
      },
      tree: {
        name: `Tree ${obstacles.length + 1}`,
        kind: 'tree',
        x: 8,
        z: -2,
        width: 4,
        depth: 4,
        height: 7.5,
        y_base: 0,
      },
      wall: {
        name: `Wall ${obstacles.length + 1}`,
        kind: 'wall',
        x: 0,
        z: 6,
        width: 10,
        depth: 0.5,
        height: 4,
        y_base: 0,
      },
    };
    setObstacles((prev) => [...prev, { id, ...defaults[kind] }]);
    setSelectedId(id);
  };

  const deleteSelected = () => {
    if (!selectedId) return;
    setPanels((prev) => prev.filter((p) => p.id !== selectedId));
    setObstacles((prev) => prev.filter((o) => o.id !== selectedId));
    setSelectedId(null);
  };

  const exportScene = () => {
    const payload = JSON.stringify({ config, panels, obstacles }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'solar_scene.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const importScene = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (parsed.config) setConfig(parsed.config);
        if (Array.isArray(parsed.panels)) setPanels(parsed.panels);
        if (Array.isArray(parsed.obstacles)) setObstacles(parsed.obstacles);
        setSelectedId(null);
      } catch {
        setPythonStatus('Invalid scene JSON file.');
      }
    };
    reader.readAsText(file);
  };

  const importGeoJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const imported = obstaclesFromGeoJson(parsed, config.latitude_deg, config.longitude_deg);
        if (imported.length === 0) {
          setPythonStatus('No nearby Polygon buildings found in GeoJSON.');
          return;
        }
        setObstacles((prev) => [...prev, ...imported]);
        setPythonStatus(`Imported ${imported.length} GeoJSON building(s).`);
      } catch {
        setPythonStatus('Invalid GeoJSON file.');
      }
    };
    reader.readAsText(file);
  };

  const verifyWithPython = async () => {
    setPythonStatus('Querying Python engine...');
    try {
      const res = await fetch('/api/simulate/day', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config, panels, obstacles, step_hours: stepHours }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setPythonStatus(
        `Python Engine: ${data.effective_energy_kwh} kWh (${data.shading_loss_pct}% loss)`,
      );
    } catch {
      setPythonStatus('Python API offline (start: python -m solar_sim.api)');
    }
  };

  if (view === 'landing') {
    return (
      <LandingPage
        onLaunchSimulator={() => {
          window.scrollTo({ top: 0 });
          setView('simulator');
        }}
      />
    );
  }

  return (
    <div className="app-shell">
      <SimulatorHeader
        hourLocal={hourLocal}
        dateStr={config.date}
        isPlaying={isPlaying}
        onBackHome={() => setView('landing')}
        onTogglePlay={() => setIsPlaying((p) => !p)}
        onChangeHour={setHourLocal}
        onChangeDate={(d) => setConfig({ ...config, date: d })}
        onResetDemo={resetDemo}
        onExportCsv={() => downloadCsvReport(config, dayResult, annualResult)}
        onExportPdf={() =>
          openPrintablePdfReport(config, instant, dayResult, annualResult, financialResult)
        }
        onVerifyPython={verifyWithPython}
        onExportScene={exportScene}
        onTriggerImportScene={() => fileInputRef.current?.click()}
      />

      <input
        ref={fileInputRef}
        type="file"
        accept=".json"
        style={{ display: 'none' }}
        onChange={importScene}
      />
      <input
        ref={geoInputRef}
        type="file"
        accept=".geojson,.json"
        style={{ display: 'none' }}
        onChange={importGeoJson}
      />

      <main className="main-grid">
        <SceneSidebar
          presetId={presetId}
          config={config}
          stepHours={stepHours}
          panels={panels}
          obstacles={obstacles}
          selectedId={selectedId}
          onSelectPreset={selectPreset}
          onChangeConfig={setConfig}
          onChangeStepHours={setStepHours}
          onBulkTilt={(tilt) =>
            setPanels((prev) => prev.map((p) => ({ ...p, tilt_deg: tilt })))
          }
          onBulkAzimuth={(az) =>
            setPanels((prev) => prev.map((p) => ({ ...p, azimuth_deg: az })))
          }
          onAddPanel={addPanel}
          onAddObstacle={addObstacle}
          onTriggerGeoJson={() => geoInputRef.current?.click()}
          onSelectId={setSelectedId}
          onUpdatePanel={(id, patch) =>
            setPanels((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)))
          }
          onUpdateObstacle={(id, patch) =>
            setObstacles((prev) => prev.map((o) => (o.id === id ? { ...o, ...patch } : o)))
          }
          onDeleteSelected={deleteSelected}
        />

        <section className="viewport-wrap">
          <SolarViewport3D
            config={config}
            hourLocal={hourLocal}
            solar={instant.solar}
            panels={panels}
            obstacles={obstacles}
            selectedId={selectedId}
            onSelect={setSelectedId}
            showRays={showRays}
            cameraCommand={cameraCommand}
          />
          <div className="viewport-hud">
            <div className="hud-pill">Elev: {instant.solar.elevation_deg}°</div>
            <div className="hud-pill">Azim: {instant.solar.azimuth_deg}°</div>
            <div className="hud-pill">DNI: {instant.solar.dni_w_m2} W/m²</div>
            <div className="hud-pill">GHI: {instant.solar.ghi_w_m2} W/m²</div>
          </div>
          <div className="viewport-controls-hud">
            <button
              type="button"
              className={`hud-btn ${showRays ? 'active' : ''}`}
              onClick={() => setShowRays((r) => !r)}
              title="Toggle 3D Sun-Ray Tracing"
            >
              Rays {showRays ? 'ON' : 'OFF'}
            </button>
            {(['iso', 'top', 'south', 'sun'] as CameraPreset[]).map((preset) => (
              <button
                key={preset}
                type="button"
                className="hud-btn"
                onClick={() => setCameraCommand((prev) => ({ preset, seq: (prev?.seq ?? 0) + 1 }))}
              >
                {preset === 'iso'
                  ? '3D'
                  : preset === 'top'
                    ? 'Top'
                    : preset === 'south'
                      ? 'South'
                      : 'Sun View'}
              </button>
            ))}
          </div>
        </section>

        <AnalyticsSidebar
          pythonStatus={pythonStatus}
          rightTab={rightTab}
          onChangeTab={setRightTab}
          hourLocal={hourLocal}
          onSelectHour={setHourLocal}
          instant={instant}
          dayResult={dayResult}
          annualResult={annualResult}
          financialParams={financialParams}
          financialResult={financialResult}
          onChangeFinancialParams={setFinancialParams}
        />
      </main>
    </div>
  );
}

export default App;
