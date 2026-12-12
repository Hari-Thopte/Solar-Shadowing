import React from 'react';
import { Box, MapPin, Plus, Trash2, Trees } from 'lucide-react';
import { SCENE_PRESETS } from '../solar/defaultScene';
import { Obstacle, ObstacleKind, PanelArray, SimulationConfig } from '../types/solar';

interface SceneSidebarProps {
  presetId: string;
  config: SimulationConfig;
  stepHours: number;
  panels: PanelArray[];
  obstacles: Obstacle[];
  selectedId: string | null;
  onSelectPreset: (presetId: string) => void;
  onChangeConfig: (cfg: SimulationConfig) => void;
  onChangeStepHours: (step: number) => void;
  onBulkTilt: (tilt: number) => void;
  onBulkAzimuth: (az: number) => void;
  onAddPanel: () => void;
  onAddObstacle: (kind: ObstacleKind) => void;
  onTriggerGeoJson: () => void;
  onSelectId: (id: string | null) => void;
  onUpdatePanel: (id: string, patch: Partial<PanelArray>) => void;
  onUpdateObstacle: (id: string, patch: Partial<Obstacle>) => void;
  onDeleteSelected: () => void;
}

export const SceneSidebar: React.FC<SceneSidebarProps> = ({
  presetId,
  config,
  stepHours,
  panels,
  obstacles,
  selectedId,
  onSelectPreset,
  onChangeConfig,
  onChangeStepHours,
  onBulkTilt,
  onBulkAzimuth,
  onAddPanel,
  onAddObstacle,
  onTriggerGeoJson,
  onSelectId,
  onUpdatePanel,
  onUpdateObstacle,
  onDeleteSelected,
}) => {
  const selectedPanel = panels.find((p) => p.id === selectedId) ?? null;
  const selectedObstacle = obstacles.find((o) => o.id === selectedId) ?? null;

  return (
    <aside className="sidebar">
      <section className="panel-card">
        <div className="panel-title">Scene Preset</div>
        <div className="field">
          <select value={presetId} onChange={(e) => onSelectPreset(e.target.value)}>
            {SCENE_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
              </option>
            ))}
          </select>
        </div>
      </section>

      <section className="panel-card">
        <div className="panel-title">Site & Simulation</div>
        <div className="field-grid">
          <div className="field">
            <label>Latitude (°)</label>
            <input
              type="number"
              step="0.1"
              value={config.latitude_deg}
              onChange={(e) => onChangeConfig({ ...config, latitude_deg: Number(e.target.value) })}
            />
          </div>
          <div className="field">
            <label>Longitude (°)</label>
            <input
              type="number"
              step="0.1"
              value={config.longitude_deg}
              onChange={(e) =>
                onChangeConfig({ ...config, longitude_deg: Number(e.target.value) })
              }
            />
          </div>
          <div className="field">
            <label>UTC Offset (h)</label>
            <input
              type="number"
              step="1"
              value={config.timezone_offset_hours}
              onChange={(e) =>
                onChangeConfig({ ...config, timezone_offset_hours: Number(e.target.value) })
              }
            />
          </div>
          <div className="field">
            <label>Albedo</label>
            <input
              type="number"
              step="0.05"
              min="0"
              max="1"
              value={config.albedo}
              onChange={(e) => onChangeConfig({ ...config, albedo: Number(e.target.value) })}
            />
          </div>
          <div className="field">
            <label>Ambient Temp (°C)</label>
            <input
              type="number"
              step="1"
              min="-30"
              max="55"
              value={config.ambient_temp_c ?? 25}
              onChange={(e) =>
                onChangeConfig({ ...config, ambient_temp_c: Number(e.target.value) })
              }
            />
          </div>
          <div className="field">
            <label>Weather Factor</label>
            <input
              type="number"
              step="0.05"
              min="0.1"
              max="1.1"
              value={config.weather_derate_factor ?? 1.0}
              onChange={(e) =>
                onChangeConfig({ ...config, weather_derate_factor: Number(e.target.value) })
              }
            />
          </div>
          <div className="field">
            <label>Time Step</label>
            <select value={stepHours} onChange={(e) => onChangeStepHours(Number(e.target.value))}>
              <option value={0.25}>15 min</option>
              <option value={0.5}>30 min</option>
              <option value={1}>60 min</option>
            </select>
          </div>
          <div className="field">
            <label>All Panels Tilt (°)</label>
            <input
              type="number"
              step="1"
              min="0"
              max="90"
              value={panels[0]?.tilt_deg ?? 28}
              onChange={(e) => onBulkTilt(Number(e.target.value))}
            />
          </div>
          <div className="field">
            <label>All Panels Azim (°)</label>
            <input
              type="number"
              step="5"
              min="0"
              max="360"
              value={panels[0]?.azimuth_deg ?? 180}
              onChange={(e) => onBulkAzimuth(Number(e.target.value))}
            />
          </div>
        </div>
      </section>

      <section className="panel-card">
        <div className="panel-title">
          <span>Scene Objects</span>
          <button
            className="btn"
            style={{ padding: '3px 7px', fontSize: 11 }}
            onClick={onTriggerGeoJson}
            title="Import OSM / GeoJSON Building Footprints"
          >
            <MapPin size={11} /> GeoJSON
          </button>
        </div>
        <div className="btn-row">
          <button className="btn btn-primary" onClick={onAddPanel}>
            <Plus size={13} /> Solar Array
          </button>
          <button className="btn" onClick={() => onAddObstacle('box')}>
            <Box size={13} /> Building
          </button>
          <button className="btn" onClick={() => onAddObstacle('tree')}>
            <Trees size={13} /> Tree
          </button>
          <button className="btn" onClick={() => onAddObstacle('wall')}>
            <Plus size={13} /> Wall
          </button>
        </div>

        <div className="object-list">
          {panels.map((p) => (
            <div
              key={p.id}
              className={`object-item ${selectedId === p.id ? 'selected' : ''}`}
              onClick={() => onSelectId(p.id)}
            >
              <span>PV: {p.name}</span>
              <span style={{ color: '#38bdf8', fontSize: 11 }}>
                {p.width}×{p.height}m
              </span>
            </div>
          ))}
          {obstacles.map((o) => (
            <div
              key={o.id}
              className={`object-item ${selectedId === o.id ? 'selected' : ''}`}
              onClick={() => onSelectId(o.id)}
            >
              <span>{o.name}</span>
              <span style={{ color: '#94a3b8', fontSize: 11 }}>{o.kind}</span>
            </div>
          ))}
        </div>
      </section>

      {selectedPanel && (
        <section className="panel-card">
          <div className="panel-title">
            <span>Panel Inspector</span>
            <button className="btn btn-danger" onClick={onDeleteSelected}>
              <Trash2 size={12} />
            </button>
          </div>
          <div className="field">
            <label>Name</label>
            <input
              value={selectedPanel.name}
              onChange={(e) => onUpdatePanel(selectedPanel.id, { name: e.target.value })}
            />
          </div>
          <div className="field-grid">
            <div className="field">
              <label>X (East +)</label>
              <input
                type="number"
                step="0.5"
                value={selectedPanel.x}
                onChange={(e) => onUpdatePanel(selectedPanel.id, { x: Number(e.target.value) })}
              />
            </div>
            <div className="field">
              <label>Y (Height)</label>
              <input
                type="number"
                step="0.5"
                value={selectedPanel.y}
                onChange={(e) => onUpdatePanel(selectedPanel.id, { y: Number(e.target.value) })}
              />
            </div>
            <div className="field">
              <label>Z (South +)</label>
              <input
                type="number"
                step="0.5"
                value={selectedPanel.z}
                onChange={(e) => onUpdatePanel(selectedPanel.id, { z: Number(e.target.value) })}
              />
            </div>
            <div className="field">
              <label>Tilt (°)</label>
              <input
                type="number"
                step="1"
                min="0"
                max="90"
                value={selectedPanel.tilt_deg}
                onChange={(e) =>
                  onUpdatePanel(selectedPanel.id, { tilt_deg: Number(e.target.value) })
                }
              />
            </div>
            <div className="field">
              <label>Azimuth (°)</label>
              <input
                type="number"
                step="5"
                min="0"
                max="360"
                value={selectedPanel.azimuth_deg}
                onChange={(e) =>
                  onUpdatePanel(selectedPanel.id, { azimuth_deg: Number(e.target.value) })
                }
              />
            </div>
            <div className="field">
              <label>Width (m)</label>
              <input
                type="number"
                step="0.5"
                min="1"
                value={selectedPanel.width}
                onChange={(e) =>
                  onUpdatePanel(selectedPanel.id, { width: Number(e.target.value) })
                }
              />
            </div>
          </div>
        </section>
      )}

      {selectedObstacle && (
        <section className="panel-card">
          <div className="panel-title">
            <span>Obstacle Inspector</span>
            <button className="btn btn-danger" onClick={onDeleteSelected}>
              <Trash2 size={12} />
            </button>
          </div>
          <div className="field">
            <label>Name</label>
            <input
              value={selectedObstacle.name}
              onChange={(e) => onUpdateObstacle(selectedObstacle.id, { name: e.target.value })}
            />
          </div>
          <div className="field-grid">
            <div className="field">
              <label>X (East +)</label>
              <input
                type="number"
                step="0.5"
                value={selectedObstacle.x}
                onChange={(e) =>
                  onUpdateObstacle(selectedObstacle.id, { x: Number(e.target.value) })
                }
              />
            </div>
            <div className="field">
              <label>Z (South +)</label>
              <input
                type="number"
                step="0.5"
                value={selectedObstacle.z}
                onChange={(e) =>
                  onUpdateObstacle(selectedObstacle.id, { z: Number(e.target.value) })
                }
              />
            </div>
            <div className="field">
              <label>Width (m)</label>
              <input
                type="number"
                step="0.5"
                min="0.3"
                value={selectedObstacle.width}
                onChange={(e) =>
                  onUpdateObstacle(selectedObstacle.id, { width: Number(e.target.value) })
                }
              />
            </div>
            <div className="field">
              <label>Depth (m)</label>
              <input
                type="number"
                step="0.5"
                min="0.3"
                value={selectedObstacle.depth}
                onChange={(e) =>
                  onUpdateObstacle(selectedObstacle.id, { depth: Number(e.target.value) })
                }
              />
            </div>
            <div className="field">
              <label>Height (m)</label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                value={selectedObstacle.height}
                onChange={(e) =>
                  onUpdateObstacle(selectedObstacle.id, { height: Number(e.target.value) })
                }
              />
            </div>
            <div className="field">
              <label>Base Y (m)</label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={selectedObstacle.y_base}
                onChange={(e) =>
                  onUpdateObstacle(selectedObstacle.id, { y_base: Number(e.target.value) })
                }
              />
            </div>
          </div>
        </section>
      )}
    </aside>
  );
};
