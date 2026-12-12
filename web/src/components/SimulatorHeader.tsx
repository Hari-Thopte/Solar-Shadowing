import React from 'react';
import {
  ArrowLeft,
  Download,
  FileSpreadsheet,
  Pause,
  Play,
  Printer,
  RefreshCw,
  RotateCcw,
  Sun,
  Upload,
} from 'lucide-react';
import { formatHour } from '../solar/solarMath';

interface SimulatorHeaderProps {
  hourLocal: number;
  dateStr: string;
  isPlaying: boolean;
  onBackHome: () => void;
  onTogglePlay: () => void;
  onChangeHour: (h: number) => void;
  onChangeDate: (d: string) => void;
  onResetDemo: () => void;
  onExportCsv: () => void;
  onExportPdf: () => void;
  onVerifyPython: () => void;
  onExportScene: () => void;
  onTriggerImportScene: () => void;
}

export const SimulatorHeader: React.FC<SimulatorHeaderProps> = ({
  hourLocal,
  dateStr,
  isPlaying,
  onBackHome,
  onTogglePlay,
  onChangeHour,
  onChangeDate,
  onResetDemo,
  onExportCsv,
  onExportPdf,
  onVerifyPython,
  onExportScene,
  onTriggerImportScene,
}) => (
  <header className="top-bar no-print">
    <div className="brand">
      <button type="button" className="btn" onClick={onBackHome} title="Back to Front Page">
        <ArrowLeft size={14} />
        <span>Home</span>
      </button>
      <Sun size={18} color="#facc15" />
      <span>Solar Shadowing 3D</span>
    </div>

    <div className="time-controls">
      <button
        className="btn btn-amber"
        onClick={onTogglePlay}
        title="Play/Pause solar day"
      >
        {isPlaying ? <Pause size={14} /> : <Play size={14} />}
        <span>{isPlaying ? 'Pause' : 'Animate'}</span>
      </button>
      <input
        type="range"
        min={5}
        max={20}
        step={0.05}
        value={hourLocal}
        onChange={(e) => onChangeHour(Number(e.target.value))}
        className="time-slider"
      />
      <span className="time-badge">{formatHour(hourLocal)}</span>
      <input
        type="date"
        value={dateStr}
        onChange={(e) => onChangeDate(e.target.value)}
        style={{
          background: '#0b1120',
          border: '1px solid #334155',
          color: '#f8fafc',
          borderRadius: 6,
          padding: '4px 8px',
          fontSize: 12,
        }}
      />
    </div>

    <div className="top-actions">
      <button className="btn" onClick={onResetDemo} title="Reset scene and time to demo defaults">
        <RotateCcw size={13} />
        <span>Reset Demo</span>
      </button>
      <button className="btn" onClick={onExportCsv} title="Export Hourly & Monthly CSV Report">
        <FileSpreadsheet size={13} />
        <span>CSV</span>
      </button>
      <button className="btn" onClick={onExportPdf} title="Open Printable PDF Report with Heatmaps">
        <Printer size={13} />
        <span>PDF</span>
      </button>
      <button className="btn" onClick={onVerifyPython} title="Run same scene on Python API">
        <RefreshCw size={13} />
        <span>Python API</span>
      </button>
      <button className="btn" onClick={onExportScene} title="Export Scene JSON">
        <Download size={13} />
        <span>Export</span>
      </button>
      <button className="btn" onClick={onTriggerImportScene} title="Import Scene JSON">
        <Upload size={13} />
        <span>Import</span>
      </button>
    </div>
  </header>
);
