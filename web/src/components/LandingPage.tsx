import React, { useEffect, useMemo, useRef, useState } from 'react';
import { SolarViewport3D } from './SolarViewport3D';
import { DEFAULT_CONFIG, DEFAULT_OBSTACLES, DEFAULT_PANELS } from '../solar/defaultScene';
import { simulateDay, simulateInstant } from '../solar/solarMath';
import { DaySimulationResult } from '../types/solar';
import './landing.css';

interface LandingPageProps {
  onLaunchSimulator: () => void;
}

const START_HOUR = 6.5;
const END_HOUR = 16.5;

function clockLabel(hour: number): { time: string; period: string } {
  let h = Math.floor(hour);
  let m = Math.round((hour - h) * 60);
  if (m === 60) {
    h += 1;
    m = 0;
  }
  const period = h >= 12 ? 'pm' : 'am';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return { time: `${h12}:${String(m).padStart(2, '0')}`, period };
}

const kw = (v: number) => (v >= 10 ? v.toFixed(1) : v.toFixed(2));

/** Day curve: amber fills the gap between what the array could make and what it does make. */
const DayCurve: React.FC<{ day: DaySimulationResult; hour: number }> = ({ day, hour }) => {
  const W = 640;
  const H = 300;
  const pad = { top: 16, right: 12, bottom: 34, left: 40 };
  const steps = day.steps;
  const minH = steps[0].hour_local;
  const maxH = steps[steps.length - 1].hour_local;
  const maxKw = Math.max(1, Math.ceil(day.peak_unshaded_kw));
  const x = (h: number) => pad.left + ((h - minH) / (maxH - minH)) * (W - pad.left - pad.right);
  const y = (v: number) => pad.top + (1 - v / maxKw) * (H - pad.top - pad.bottom);

  const top = steps.map((s) => `${x(s.hour_local).toFixed(1)},${y(s.unshaded_power_kw).toFixed(1)}`);
  const low = steps.map((s) => `${x(s.hour_local).toFixed(1)},${y(s.effective_power_kw).toFixed(1)}`);
  const lostArea = `M${top.join('L')}L${[...low].reverse().join('L')}Z`;
  const madeArea = `M${low.join('L')}L${x(maxH).toFixed(1)},${y(0)}L${x(minH).toFixed(1)},${y(0)}Z`;
  const ticks = [6, 9, 12, 15, 18].filter((t) => t >= minH && t <= maxH);
  const yTicks = Array.from({ length: maxKw + 1 }, (_, i) => i).filter((i) => i % 2 === 0);
  const cx = x(Math.min(maxH, Math.max(minH, hour)));

  return (
    <svg
      className="lp-chart"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label="Power through the day: what the panels could produce, and what they produce with shade"
    >
      {yTicks.map((t) => (
        <g key={t}>
          <line x1={pad.left} x2={W - pad.right} y1={y(t)} y2={y(t)} stroke="#c4d1da" strokeWidth="1" />
          <text x={pad.left - 8} y={y(t) + 4} textAnchor="end">
            {t}
          </text>
        </g>
      ))}
      <text x={pad.left - 8} y={pad.top - 5} textAnchor="end">
        kW
      </text>
      <path d={madeArea} fill="#1d4f91" opacity="0.88" />
      <path d={lostArea} fill="#f0a91c" opacity="0.95" />
      <polyline points={top.join(' ')} fill="none" stroke="#a4630a" strokeWidth="1.5" />
      {ticks.map((t) => (
        <text key={t} x={x(t)} y={H - 10} textAnchor="middle">
          {clockLabel(t).time} {clockLabel(t).period}
        </text>
      ))}
      <line x1={cx} x2={cx} y1={pad.top} y2={H - pad.bottom} stroke="#11202d" strokeWidth="2" />
      <circle cx={cx} cy={H - pad.bottom} r="5" fill="#11202d" />
      <g transform={`translate(${pad.left + 10}, ${pad.top + 14})`}>
        <rect width="12" height="12" y="-10" fill="#1d4f91" />
        <text x="18" fill="#11202d">
          Power you get
        </text>
        <rect width="12" height="12" y="8" fill="#f0a91c" />
        <text x="18" y="18" fill="#11202d">
          Power lost to shade
        </text>
      </g>
    </svg>
  );
};

export const LandingPage: React.FC<LandingPageProps> = ({ onLaunchSimulator }) => {
  const [hour, setHour] = useState<number>(START_HOUR);
  const userTouched = useRef(false);

  // One orchestrated moment: the sun sweeps across the morning once, then the visitor takes over.
  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      setHour(END_HOUR);
      return;
    }
    const duration = 6500;
    const t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      if (userTouched.current) return;
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setHour(START_HOUR + (END_HOUR - START_HOUR) * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const instant = useMemo(
    () => simulateInstant(DEFAULT_CONFIG, hour, DEFAULT_PANELS, DEFAULT_OBSTACLES),
    [hour],
  );
  const day = useMemo(
    () => simulateDay(DEFAULT_CONFIG, DEFAULT_PANELS, DEFAULT_OBSTACLES, 5, 20, 0.5),
    [],
  );

  const clock = clockLabel(hour);
  const scrollTo = (id: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="lp">
      <section className="lp-hero" id="top">
        <nav className="lp-nav" aria-label="Main">
          <a href="#top" className="lp-brand">
            <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
              <circle cx="9" cy="9" r="5" fill="#e89a00" />
              <path d="M3 23 L14 12 H24 L24 23 Z" fill="#1d4f91" />
              <path d="M14 12 L24 23" stroke="#eef3f6" strokeWidth="1.2" />
            </svg>
            Solar Shadowing
          </a>
          <div className="lp-nav-links">
            <a href="#day" onClick={scrollTo('day')}>
              One day
            </a>
            <a href="#measure" onClick={scrollTo('measure')}>
              What it measures
            </a>
            <button type="button" className="lp-btn lp-btn-small" onClick={onLaunchSimulator}>
              Open the simulator
            </button>
          </div>
        </nav>

        <div className="lp-scene" aria-hidden="true">
          <SolarViewport3D
            config={DEFAULT_CONFIG}
            hourLocal={hour}
            solar={instant.solar}
            panels={DEFAULT_PANELS}
            obstacles={DEFAULT_OBSTACLES}
            selectedId={null}
            onSelect={() => {}}
            showRays={false}
            hero
          />
        </div>

        <div className="lp-hero-copy">
          <h1>See which shadows cost your roof power.</h1>
          <p className="lp-lede">
            Drag the time of day. Watch the neighbour&rsquo;s building and the oak tree cross the panels, and read
            how many kilowatts each one takes.
          </p>
          <div className="lp-actions">
            <button type="button" className="lp-btn" onClick={onLaunchSimulator}>
              Open the simulator
            </button>
            <a className="lp-link" href="#day" onClick={scrollTo('day')}>
              See a whole day
            </a>
          </div>
        </div>

        <div className="lp-clock">
          <div className="lp-time">
            {clock.time} {clock.period}
            <small>21 June, San Francisco</small>
          </div>
          <input
            className="lp-range"
            type="range"
            min={5.5}
            max={19.5}
            step={0.05}
            value={hour}
            aria-label="Time of day"
            aria-valuetext={`${clock.time} ${clock.period}`}
            onChange={(e) => {
              userTouched.current = true;
              setHour(Number(e.target.value));
            }}
          />
          <div className="lp-readout">
            <div>
              {instant.solar.is_daylight ? kw(instant.effective_power_kw) : '0.00'} kW<span>making now</span>
            </div>
            <div>
              {Math.round(instant.avg_shaded_fraction * 100)}%<span>of panels shaded</span>
            </div>
          </div>
        </div>
      </section>

      <section className="lp-section" id="day">
        <div className="lp-wrap lp-day">
          <div>
            <h2>
              On the longest day, this roof gives away {day.shading_loss_kwh.toFixed(1)} kWh to shade.
            </h2>
            <p>
              That is {day.shading_loss_pct.toFixed(1)}% of what the panels could make. Most of it comes from the
              building next door, which shades the array from mid-afternoon. The oak tree takes a little more in the
              morning.
            </p>
            <dl>
              <div>
                <dt>Could make</dt>
                <dd>{day.unshaded_energy_kwh.toFixed(1)} kWh</dd>
              </div>
              <div>
                <dt>Actually makes</dt>
                <dd>{day.effective_energy_kwh.toFixed(1)} kWh</dd>
              </div>
              <div>
                <dt>Lost to shade</dt>
                <dd className="lost">{day.shading_loss_kwh.toFixed(1)} kWh</dd>
              </div>
            </dl>
          </div>
          <DayCurve day={day} hour={hour} />
        </div>
      </section>

      <section className="lp-section lp-measure" id="measure">
        <div className="lp-wrap">
          <h2>Three kinds of light reach a panel. The simulator counts each one.</h2>
          <ul>
            <li>
              <h3>Direct sunlight</h3>
              <p>
                A ray runs from every part of each panel toward the sun. If a building, tree or wall is in the way,
                that part is shaded.
              </p>
            </li>
            <li>
              <h3>Light from the sky</h3>
              <p>
                Shade does not take everything. Scattered light from the open sky still reaches a panel that is out
                of direct sun.
              </p>
            </li>
            <li>
              <h3>Reflection from the ground</h3>
              <p>
                Pale ground sends a little light back up onto tilted panels. You set how reflective it is.
              </p>
            </li>
          </ul>
          <p className="lp-note">
            The sun-position maths is the same in this browser app and in the Python tool in the same project, so you
            can check one against the other.
          </p>
        </div>
      </section>

      <section className="lp-section lp-close">
        <div className="lp-wrap">
          <h2>Try it on your own roof.</h2>
          <p>
            Move the panels, add a tree or a building, and change the date or the latitude. The numbers update as you
            go.
          </p>
          <button type="button" className="lp-btn" onClick={onLaunchSimulator}>
            Open the simulator
          </button>
        </div>
      </section>

      <footer className="lp-foot">
        <div className="lp-wrap">
          <span>Solar Shadowing</span>
          <span>Built with React and Three.js, with a Python reference engine.</span>
        </div>
      </footer>
    </div>
  );
};
