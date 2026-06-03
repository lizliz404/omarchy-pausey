import React, { useEffect, useMemo, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import './styles.css';

type Phase = 'Working' | 'Warning' | 'BreakRequired' | 'BreakActive' | 'BreakPaused' | 'BreakCompleted' | 'EmergencyBypassed';

type AuditEvent = { at: string; kind: unknown; note: string };

type PlatformEnvironment = { platform: string; display_on: boolean; session_unlocked: boolean; system_awake: boolean; confidence: string; notes: string[] };

type OverlaySnapshot = { monitors: { label: string; name?: string; x: number; y: number; width: number; height: number; scale_factor: number }[]; overlay_labels: string[] };

type Snapshot = {
  engine: {
    phase: Phase;
    settings: {
      work_seconds: number;
      break_seconds: number;
      warning_seconds: number;
      max_emergency_bypasses_per_day: number;
    };
    environment: {
      overlay_visible: boolean;
      display_on: boolean;
      session_unlocked: boolean;
      system_awake: boolean;
    };
    worked_seconds: number;
    break_counted_seconds: number;
    ignored_break_seconds: number;
    emergency_bypasses_today: number;
    audit: AuditEvent[];
  };
  break_progress: number;
  work_progress: number;
  should_show_overlay: boolean;
};

const fallback: Snapshot = {
  engine: {
    phase: 'Working',
    settings: { work_seconds: 1500, break_seconds: 120, warning_seconds: 30, max_emergency_bypasses_per_day: 2 },
    environment: { overlay_visible: false, display_on: true, session_unlocked: true, system_awake: true },
    worked_seconds: 0,
    break_counted_seconds: 0,
    ignored_break_seconds: 0,
    emergency_bypasses_today: 0,
    audit: [],
  },
  break_progress: 0,
  work_progress: 0,
  should_show_overlay: false,
};

const isTauri = '__TAURI_INTERNALS__' in window;
const fmt = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
const pct = (value: number) => `${Math.round(value * 100)}%`;

async function safeInvoke<T>(command: string, args?: Record<string, unknown>, local?: () => T): Promise<T> {
  if (!isTauri) {
    if (!local) throw new Error(`Tauri command unavailable in browser preview: ${command}`);
    return local();
  }
  return invoke<T>(command, args);
}

function App() {
  const [snapshot, setSnapshot] = useState<Snapshot>(fallback);
  const [workMinutes, setWorkMinutes] = useState(25);
  const [breakMinutes, setBreakMinutes] = useState(2);
  const [warningSeconds, setWarningSeconds] = useState(30);
  const [mode, setMode] = useState<'dashboard' | 'overlay'>(() => new URLSearchParams(location.search).get('view') === 'overlay' ? 'overlay' : 'dashboard');
  const [error, setError] = useState<string | null>(null);
  const [platformEnv, setPlatformEnv] = useState<PlatformEnvironment | null>(null);
  const [overlaySnapshot, setOverlaySnapshot] = useState<OverlaySnapshot | null>(null);

  const remainingBreak = Math.max(0, snapshot.engine.settings.break_seconds - snapshot.engine.break_counted_seconds);
  const escalation = useMemo(() => Math.min(1, snapshot.engine.ignored_break_seconds / 60), [snapshot.engine.ignored_break_seconds]);

  async function refresh() {
    try {
      const next = await safeInvoke<Snapshot>('get_state', undefined, () => snapshot);
      setSnapshot(next);
      if (isTauri) {
        setPlatformEnv(await invoke<PlatformEnvironment>('get_platform_environment'));
        setOverlaySnapshot(await invoke<OverlaySnapshot>('get_overlay_snapshot'));
      }
      setError(null);
    } catch (err) {
      setError(String(err));
    }
  }

  async function command(name: string, args?: Record<string, unknown>) {
    try {
      const result = await safeInvoke<Snapshot | void>(name, args, () => undefined);
      if (result && 'engine' in (result as object)) setSnapshot(result as Snapshot);
      if (isTauri && (name === 'show_overlay' || name === 'hide_overlay')) {
        setOverlaySnapshot(await invoke<OverlaySnapshot>('get_overlay_snapshot'));
      }
      setError(null);
    } catch (err) {
      setError(String(err));
    }
  }

  useEffect(() => {
    refresh();
    if (!isTauri) return;
    const unlisten = listen<Snapshot>('pausey://state', (event) => setSnapshot(event.payload));
    return () => { unlisten.then((fn) => fn()); };
  }, []);

  useEffect(() => {
    if (!isTauri) return;
    const id = window.setInterval(async () => {
      const next = await invoke<Snapshot>('tick', { seconds: 1 });
      setSnapshot(next);
      if (next.should_show_overlay && !next.engine.environment.overlay_visible) {
        await invoke('show_overlay');
      }
      if (!next.should_show_overlay && next.engine.environment.overlay_visible) {
        await invoke('hide_overlay');
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  if (mode === 'overlay') {
    return <Overlay snapshot={snapshot} remainingBreak={remainingBreak} escalation={escalation} onBypass={() => command('emergency_bypass', { note: 'manual emergency bypass from overlay' })} />;
  }

  return (
    <main className="shell">
      <section className="hero">
        <div>
          <p className="eyebrow">Pausey / Forced Break Foundation</p>
          <h1>别提醒我休息。让我真的停下来。</h1>
          <p className="subcopy">核心不是猫，是不让 display-off / lock / app quit 这种作弊路径被算作休息。猫只是更可爱的执法人员。</p>
        </div>
        <div className={`pet phase-${snapshot.engine.phase.toLowerCase()}`} aria-label="Pausey pet">
          <div className="ears"><span /><span /></div>
          <div className="face"><b>•</b><b>•</b><i>ω</i></div>
        </div>
      </section>

      {error && <div className="error">{error}</div>}
      {!isTauri && <div className="notice">Browser preview mode: UI renders, but Tauri commands are disabled. Use `pnpm tauri dev` for desktop overlay.</div>}

      <section className="grid">
        <div className="card status-card">
          <div className="card-title">Current state</div>
          <div className="phase">{snapshot.engine.phase}</div>
          <div className="meter"><span style={{ width: pct(snapshot.work_progress) }} /></div>
          <div className="row"><span>Worked</span><strong>{fmt(snapshot.engine.worked_seconds)} / {fmt(snapshot.engine.settings.work_seconds)}</strong></div>
          <div className="meter break"><span style={{ width: pct(snapshot.break_progress) }} /></div>
          <div className="row"><span>Valid break counted</span><strong>{fmt(snapshot.engine.break_counted_seconds)} / {fmt(snapshot.engine.settings.break_seconds)}</strong></div>
          <div className="row danger"><span>Ignored / invalid rest</span><strong>{fmt(snapshot.engine.ignored_break_seconds)}</strong></div>
        </div>

        <div className="card">
          <div className="card-title">Settings</div>
          <label>Work minutes<input type="number" value={workMinutes} min={1} onChange={(e) => setWorkMinutes(Number(e.target.value))} /></label>
          <label>Break minutes<input type="number" value={breakMinutes} min={1} onChange={(e) => setBreakMinutes(Number(e.target.value))} /></label>
          <label>Warning seconds<input type="number" value={warningSeconds} min={0} onChange={(e) => setWarningSeconds(Number(e.target.value))} /></label>
          <button onClick={() => command('update_settings', { workSeconds: workMinutes * 60, breakSeconds: breakMinutes * 60, warningSeconds })}>Save settings</button>
        </div>

        <div className="card">
          <div className="card-title">Enforcement controls</div>
          <button className="primary" onClick={() => command('force_break')}>Force break now</button>
          <button onClick={() => command('show_overlay')}>Show overlay</button>
          <button onClick={() => command('hide_overlay')}>Hide overlay (debug)</button>
          <button onClick={() => setMode('overlay')}>Preview overlay in this window</button>
          <button className="danger-button" onClick={() => command('emergency_bypass', { note: 'manual emergency bypass from dashboard' })}>Emergency bypass</button>
        </div>

        <div className="card">
          <div className="card-title">Cheat simulation</div>
          <EnvToggle label="Overlay visible" value={snapshot.engine.environment.overlay_visible} onChange={(value) => command('simulate_environment', { ...snapshot.engine.environment, overlayVisible: value })} />
          <EnvToggle label="Display on" value={snapshot.engine.environment.display_on} onChange={(value) => command('simulate_environment', { ...snapshot.engine.environment, displayOn: value })} />
          <EnvToggle label="Session unlocked" value={snapshot.engine.environment.session_unlocked} onChange={(value) => command('simulate_environment', { ...snapshot.engine.environment, sessionUnlocked: value })} />
          <EnvToggle label="System awake" value={snapshot.engine.environment.system_awake} onChange={(value) => command('simulate_environment', { ...snapshot.engine.environment, systemAwake: value })} />
          <p className="small">这些 toggle 是 MVP 验证用：任何 false 都会暂停 break countdown。</p>
        </div>

        <div className="card">
          <div className="card-title">Desktop adapter</div>
          <div className="row"><span>Platform</span><strong>{platformEnv?.platform ?? 'browser-preview'}</strong></div>
          <div className="row"><span>Signal confidence</span><strong>{platformEnv?.confidence ?? 'none'}</strong></div>
          <div className="row"><span>Monitors</span><strong>{overlaySnapshot?.monitors.length ?? 0}</strong></div>
          <div className="row"><span>Overlay windows</span><strong>{overlaySnapshot?.overlay_labels.join(', ') || 'none'}</strong></div>
          {platformEnv?.notes.map((note) => <p className="small" key={note}>{note}</p>)}
        </div>
      </section>

      <section className="card audit">
        <div className="card-title">Audit trail</div>
        {snapshot.engine.audit.slice(-12).reverse().map((event, index) => (
          <div className="audit-row" key={`${event.at}-${index}`}><span>{new Date(event.at).toLocaleTimeString()}</span><code>{JSON.stringify(event.kind)}</code><em>{event.note}</em></div>
        ))}
      </section>
    </main>
  );
}

function EnvToggle({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  return <label className="toggle"><span>{label}</span><input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} /></label>;
}

function Overlay({ snapshot, remainingBreak, escalation, onBypass }: { snapshot: Snapshot; remainingBreak: number; escalation: number; onBypass: () => void }) {
  const monitor = new URLSearchParams(location.search).get('monitor') ?? 'preview';
  return (
    <main className="overlay-screen">
      <div className="overlay-bg" />
      <PetOverlay escalation={escalation} phase={snapshot.engine.phase} />
      <section className="overlay-card">
        <p className="eyebrow">Forced break active / {monitor}</p>
        <h1>{remainingBreak > 0 ? `${fmt(remainingBreak)} left` : 'Break complete'}</h1>
        <p>屏幕关闭、锁屏、系统睡眠、overlay 不可见，都不算休息。猫不接受会计造假。</p>
        <div className="meter break large"><span style={{ width: pct(snapshot.break_progress) }} /></div>
        {snapshot.engine.phase === 'BreakPaused' && <div className="paused">Paused: invalid rest conditions detected.</div>}
        <button className="danger-button" onClick={onBypass}>Emergency bypass</button>
      </section>
    </main>
  );
}

function PetOverlay({ escalation, phase }: { escalation: number; phase: Phase }) {
  const scale = 1 + escalation * 2.1;
  const isPaused = phase === 'BreakPaused';
  return (
    <div className={`pet-stage ${isPaused ? 'pet-stage-paused' : ''}`} aria-label="Pausey pet gatekeeper">
      <div className="pet-shadow" />
      <div className="big-pet pet-gatekeeper" style={{ transform: `translateX(${Math.max(0, 42 - escalation * 58)}vw) scale(${scale})` }}>
        <div className="big-ears"><span /><span /></div>
        <div className="big-face"><b>●</b><b>●</b><i>ω</i></div>
        <div className="pet-tail" />
      </div>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(<App />);
