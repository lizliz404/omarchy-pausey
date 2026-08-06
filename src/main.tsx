import React, { useEffect, useMemo, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { listen } from '@tauri-apps/api/event';
import { createPauseyApi, isMockPauseyApi } from './pauseyApi';
import type { CommandName, OverlaySnapshot, Phase, PlatformEnvironment, Snapshot } from './pauseyTypes';
import { fallback, fmt, pct } from './pauseyTypes';
import { initPremiumOnePager } from './lib/premium-one-pager';
import './styles.css';
import './styles/premium-one-pager.css';

const api = createPauseyApi();
const params = new URLSearchParams(location.search);
const isDebugMode = import.meta.env.DEV || params.has('debug') || api.isDemo;

/** User-facing error: what happened + what to try next. */
function friendlyError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (/invoke|tauri|plugin/i.test(raw)) {
    return `Desktop bridge did not respond (${raw}). Retry in a moment, or reopen the app if this keeps happening.`;
  }
  if (/network|fetch|failed to fetch/i.test(raw)) {
    return `Could not refresh state (${raw}). Check your connection and try again.`;
  }
  return `${raw}. Try again, or reload the preview if controls stay stuck.`;
}

function App() {
  const [snapshot, setSnapshot] = useState<Snapshot>(fallback);
  const [workMinutes, setWorkMinutes] = useState(25);
  const [breakMinutes, setBreakMinutes] = useState(2);
  const [warningSeconds, setWarningSeconds] = useState(30);
  const [mode, setMode] = useState<'dashboard' | 'overlay'>(() => params.get('view') === 'overlay' ? 'overlay' : 'dashboard');
  const [error, setError] = useState<string | null>(null);
  const [platformEnv, setPlatformEnv] = useState<PlatformEnvironment | null>(null);
  const [overlaySnapshot, setOverlaySnapshot] = useState<OverlaySnapshot | null>(null);
  const [bypassReason, setBypassReason] = useState('');
  const [settingsStatus, setSettingsStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [settingsHydrated, setSettingsHydrated] = useState(false);

  const remainingBreak = Math.max(0, snapshot.engine.settings.break_seconds - snapshot.engine.break_counted_seconds);
  const failSafeReady = snapshot.engine.phase === 'BreakPaused' && snapshot.engine.ignored_break_seconds >= Math.min(300, Math.max(60, snapshot.engine.settings.break_seconds * 2));
  const escalation = useMemo(() => Math.min(1, snapshot.engine.ignored_break_seconds / 60), [snapshot.engine.ignored_break_seconds]);
  const runningOn = platformEnv?.platform ?? 'preview page';
  const confidenceLabel = platformEnv?.confidence === 'mocked' ? 'demo only' : platformEnv?.confidence ?? 'not active';

  async function refresh() {
    try {
      const next = await api.invoke<Snapshot>('get_state', undefined, () => snapshot);
      setSnapshot(next);
      if (!settingsHydrated) {
        setWorkMinutes(Math.max(1, Math.round(next.engine.settings.work_seconds / 60)));
        setBreakMinutes(Math.max(1, Math.round(next.engine.settings.break_seconds / 60)));
        setWarningSeconds(next.engine.settings.warning_seconds);
        setSettingsHydrated(true);
      }
      if (api.isTauri || api.isDemo) {
        setPlatformEnv(await api.invoke<PlatformEnvironment>('get_platform_environment'));
        setOverlaySnapshot(await api.invoke<OverlaySnapshot>('get_overlay_snapshot'));
      }
      setError(null);
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  async function command(name: CommandName, args?: Record<string, unknown>) {
    try {
      const result = await api.invoke<Snapshot | OverlaySnapshot | void>(name, args, () => undefined);
      if (result && 'engine' in (result as object)) setSnapshot(result as Snapshot);
      if (api.isTauri || api.isDemo) {
        if (name === 'show_overlay' || name === 'hide_overlay') {
          setOverlaySnapshot(await api.invoke<OverlaySnapshot>('get_overlay_snapshot'));
        }
        setSnapshot(await api.invoke<Snapshot>('get_state'));
      }
      setError(null);
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  async function openOverlayPreview() {
    await command('force_break');
    await command('show_overlay');
    setMode('overlay');
  }

  async function saveSettings() {
    setSettingsStatus('saving');
    await command('update_settings', { workSeconds: workMinutes * 60, breakSeconds: breakMinutes * 60, warningSeconds });
    setSettingsStatus('saved');
  }

  useEffect(() => {
    // Calm utility: progress + soft noise + selection/scrollbar/prm. No flashy reveal or chapter dots.
    const teardown = initPremiumOnePager({
      enableChapters: false,
      enableReveal: false,
      enableProgress: true,
      enableNoise: true,
    });
    refresh();
    if (!api.isTauri) return teardown;
    const unlisten = listen<Snapshot>('pausey://state', (event) => setSnapshot(event.payload));
    return () => {
      teardown();
      unlisten.then((fn) => fn());
    };
  }, []);

  useEffect(() => {
    if ((!api.isTauri && !api.isDemo) || !settingsHydrated) return;
    const id = window.setTimeout(() => { saveSettings(); }, 450);
    return () => window.clearTimeout(id);
  }, [workMinutes, breakMinutes, warningSeconds]);

  useEffect(() => {
    if (api.isDemo && isMockPauseyApi(api)) {
      const id = window.setInterval(() => {
        api.tick(1);
        refresh();
      }, 1000);
      return () => window.clearInterval(id);
    }
    if (!api.isTauri) return;
    const id = window.setInterval(() => {
      refresh();
    }, 3000);
    return () => window.clearInterval(id);
  }, []);

  if (mode === 'overlay') {
    return (
      <Overlay
        snapshot={snapshot}
        remainingBreak={remainingBreak}
        escalation={escalation}
        failSafeReady={failSafeReady}
        onBypass={(reason) => command('emergency_bypass', { note: reason })}
        onSafetyRelease={(note) => command('safety_release', { note })}
      />
    );
  }

  return (
    <main className="shell">
      <section className="hero">
        <div>
          <p className="eyebrow">Pausey / forced breaks that mean it</p>
          <h1>Stop negotiating with your break reminder.</h1>
          <p className="subcopy">Pausey actually stops you when it is time: a break only counts when it really happens — locking, sleeping, or hiding the window does not sneak past. Not productivity hype — a gentle but hard-to-fake computer rest gatekeeper.</p>
        </div>
        <div className={`pet phase-${snapshot.engine.phase.toLowerCase()}`} aria-label="Pausey pet">
          <div className="ears"><span /><span /></div>
          <div className="face"><b>•</b><b>•</b><i>ω</i></div>
        </div>
      </section>

      {error && <div className="error" role="alert">{error}</div>}
      {api.isDemo && <div className="notice"><strong>Interactive demo:</strong> try the break flow here. Real desktop enforcement still needs the installed app.</div>}
      {!api.isTauri && !api.isDemo && <div className="notice">Preview page only: the product story is visible, but break controls are disabled. Add <code>?demo=1</code> to try the flow.</div>}

      <section className="grid">
        <div className="card status-card">
          <h2 className="card-title">Break status</h2>
          <div className="phase">{snapshot.engine.phase}</div>
          <div className="meter"><span style={{ width: pct(snapshot.work_progress) }} /></div>
          <div className="row"><span>Focused time</span><strong>{fmt(snapshot.engine.worked_seconds)} / {fmt(snapshot.engine.settings.work_seconds)}</strong></div>
          <div className="meter break"><span style={{ width: pct(snapshot.break_progress) }} /></div>
          <div className="row"><span>Real rest counted</span><strong>{fmt(snapshot.engine.break_counted_seconds)} / {fmt(snapshot.engine.settings.break_seconds)}</strong></div>
          <div className="row danger"><span>Rest that did not count</span><strong>{fmt(snapshot.engine.ignored_break_seconds)}</strong></div>
        </div>

        <div className="card">
          <h2 className="card-title">Your rhythm</h2>
          <label>Work before Pausey steps in<input type="number" value={workMinutes} min={1} onChange={(e) => { setWorkMinutes(Number(e.target.value)); setSettingsStatus('idle'); }} /></label>
          <label>Break you actually owe yourself<input type="number" value={breakMinutes} min={1} onChange={(e) => { setBreakMinutes(Number(e.target.value)); setSettingsStatus('idle'); }} /></label>
          <label>Gentle warning before takeover<input type="number" value={warningSeconds} min={0} onChange={(e) => { setWarningSeconds(Number(e.target.value)); setSettingsStatus('idle'); }} /></label>
          <button onClick={saveSettings}>{settingsStatus === 'saving' ? 'Saving…' : settingsStatus === 'saved' ? 'Saved' : 'Save now'}</button>
          <p className="small">Changes save automatically. The button is there if you want a visible confirmation.</p>
        </div>

        <div className="card">
          <h2 className="card-title">Try a real break</h2>
          <button className="primary" onClick={() => command('force_break')}>Start a break now</button>
          <button onClick={openOverlayPreview}>See the full-screen nudge</button>
          <p className="small">A break only counts when Pausey can still see the break screen and your computer is not quietly escaping through sleep, lock, or display-off loopholes.</p>
          <label>Emergency reason<input value={bypassReason} placeholder="Real emergency, not 'I feel like it'" onChange={(e) => setBypassReason(e.target.value)} /></label>
          <button className="danger-button" disabled={bypassReason.trim().length < 6} onClick={() => command('emergency_bypass', { note: bypassReason.trim() })}>Use emergency bypass</button>
          <p className="small">Emergency bypasses today: {snapshot.engine.emergency_bypasses_today} / {snapshot.engine.settings.max_emergency_bypasses_per_day}</p>
          {failSafeReady && <button className="safe-button" onClick={() => command('safety_release', { note: 'dashboard fail-safe release' })}>Release overlay safely</button>}
          <p className="small">The fail-safe is for broken situations, not skipping. It appears only after Pausey has been unable to count real rest for long enough.</p>
        </div>

        {isDebugMode && <div className="card debug-card">
          <h2 className="card-title">Preview controls</h2>
          <button onClick={() => command('show_overlay')}>Show overlay</button>
          <button onClick={() => command('hide_overlay')}>Hide overlay</button>
          <button onClick={() => setMode('overlay')}>Preview overlay in this window</button>
          <EnvToggle label="Overlay visible" value={snapshot.engine.environment.overlay_visible} onChange={(value) => command('simulate_environment', { ...snapshot.engine.environment, overlayVisible: value })} />
          <EnvToggle label="Display on" value={snapshot.engine.environment.display_on} onChange={(value) => command('simulate_environment', { ...snapshot.engine.environment, displayOn: value })} />
          <EnvToggle label="Session unlocked" value={snapshot.engine.environment.session_unlocked} onChange={(value) => command('simulate_environment', { ...snapshot.engine.environment, sessionUnlocked: value })} />
          <EnvToggle label="System awake" value={snapshot.engine.environment.system_awake} onChange={(value) => command('simulate_environment', { ...snapshot.engine.environment, systemAwake: value })} />
          <p className="small">Use this panel to force BreakPaused, invalid rest, and safety-release flows without rebuilding Tauri.</p>
        </div>}

        <div className="card">
          <h2 className="card-title">Trust boundary</h2>
          <div className="row"><span>Running on</span><strong>{runningOn}</strong></div>
          <div className="row"><span>Rest detection confidence</span><strong>{confidenceLabel}</strong></div>
          <p className="small">Pausey is honest about what it can verify. Browser preview shows the flow; the desktop app is where real enforcement is checked.</p>
          <div className="row"><span>Monitors</span><strong>{overlaySnapshot?.monitors.length ?? 0}</strong></div>
          <div className="row"><span>Overlay windows</span><strong>{overlaySnapshot?.overlay_labels.join(', ') || 'none'}</strong></div>
          {platformEnv?.notes.map((note) => <p className="small" key={note}>{note}</p>)}
        </div>
      </section>

      <section className="card audit" aria-labelledby="audit-title">
        <h2 className="card-title" id="audit-title">Audit trail</h2>
        {snapshot.engine.audit.length === 0 ? (
          <p className="empty-state">Nothing logged yet. Start a break, save settings, or use emergency bypass — Pausey will record what happened here so you can trust the timer.</p>
        ) : (
          snapshot.engine.audit.slice(-12).reverse().map((event, index) => (
            <div className="audit-row" key={`${event.at}-${index}`}><span>{new Date(event.at).toLocaleTimeString()}</span><code>{JSON.stringify(event.kind)}</code><em>{event.note}</em></div>
          ))
        )}
      </section>
    </main>
  );
}

function EnvToggle({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  return <label className="toggle"><span>{label}</span><input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} /></label>;
}

function Overlay({
  snapshot,
  remainingBreak,
  escalation,
  failSafeReady,
  onBypass,
  onSafetyRelease,
}: {
  snapshot: Snapshot;
  remainingBreak: number;
  escalation: number;
  failSafeReady: boolean;
  onBypass: (reason: string) => void;
  onSafetyRelease: (note: string) => void;
}) {
  const monitor = new URLSearchParams(location.search).get('monitor') ?? 'preview';
  const [reason, setReason] = useState('');

  useEffect(() => {
    const releaseKeys = new Set(['Escape', 'F12']);
    const onKeyDown = (event: KeyboardEvent) => {
      if (releaseKeys.has(event.key) || (event.ctrlKey && event.altKey && event.key.toLowerCase() === 'p')) {
        event.preventDefault();
        if (!failSafeReady) return;
        onSafetyRelease(`keyboard fail-safe: ${event.key}`);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [failSafeReady, onSafetyRelease]);

  return (
    <main className="overlay-screen">
      <div className="overlay-bg" />
      <PetOverlay escalation={escalation} phase={snapshot.engine.phase} />
      <div className="overlay-countdown" data-overlay-countdown aria-live="polite">
        <span>{remainingBreak > 0 ? fmt(remainingBreak) : 'Done'}</span>
        <small>{remainingBreak > 0 ? 'left' : 'break complete'}</small>
      </div>
      <section className="overlay-card">
        <p className="eyebrow">Forced break active / {monitor}</p>
        <p>休息时间只在 overlay 存活且环境有效时计入。屏幕关闭、锁屏、睡眠、overlay 消失都不应该被算作完成。</p>
        <div className="meter break large"><span style={{ width: pct(snapshot.break_progress) }} /></div>
        {snapshot.engine.phase === 'BreakPaused' && <div className="paused">Paused: invalid rest conditions detected. This time does not count as rest.</div>}
        <div className="safety-strip" role="status">
          <strong>{failSafeReady ? '异常恢复可用：' : '正常休息不可跳过：'}</strong>
          <span>{failSafeReady ? 'Invalid rest conditions persisted too long. Use Esc / F12 / Ctrl+Alt+P, or click Release safely.' : '倒计时正在推进。合盖、锁屏、隐藏 overlay 不会计入休息，也不会更快结束。'}</span>
        </div>
        {failSafeReady && <button className="safe-button" onClick={() => onSafetyRelease('overlay fail-safe button')}>Release safely</button>}
        <label className="overlay-reason">Emergency reason<input value={reason} placeholder="至少 6 个字符" autoFocus onChange={(e) => setReason(e.target.value)} /></label>
        <button className="danger-button" disabled={reason.trim().length < 6} onClick={() => onBypass(reason.trim())}>Emergency bypass</button>
      </section>
    </main>
  );
}

type GatekeeperMedia = {
  entrySrc: string;
  loopSrc: string;
  posterSrc?: string;
};

const defaultGatekeeperMedia: GatekeeperMedia = {
  entrySrc: '/gatekeepers/pausey-entry.webm',
  loopSrc: '/gatekeepers/pausey-loop.webm',
  posterSrc: '/pausey-icon-512.png',
};

function PetOverlay({ escalation, phase }: { escalation: number; phase: Phase }) {
  const scale = 1 + escalation * 2.1;
  const isPaused = phase === 'BreakPaused';
  const [entryEnded, setEntryEnded] = useState(false);
  const [mediaFailed, setMediaFailed] = useState(false);
  const media = defaultGatekeeperMedia;

  return (
    <div className={`pet-stage ${isPaused ? 'pet-stage-paused' : ''}`} aria-label="Pausey pet gatekeeper">
      <div className="pet-shadow" />
      <div className="gatekeeper-video-stage" aria-hidden={mediaFailed ? 'true' : 'false'}>
        <video
          className={`gatekeeper-video gatekeeper-video-entry ${entryEnded ? 'is-hidden' : ''}`}
          data-gatekeeper-video="entry"
          src={media.entrySrc}
          poster={media.posterSrc}
          preload="auto"
          muted
          playsInline
          autoPlay
          onEnded={() => setEntryEnded(true)}
          onError={() => setMediaFailed(true)}
        />
        <video
          className={`gatekeeper-video gatekeeper-video-loop ${entryEnded ? 'is-active' : ''}`}
          data-gatekeeper-video="loop"
          src={media.loopSrc}
          poster={media.posterSrc}
          preload="auto"
          muted
          playsInline
          loop
          autoPlay={entryEnded}
          onError={() => setMediaFailed(true)}
        />
      </div>
      <div className={`big-pet pet-gatekeeper ${mediaFailed ? 'is-fallback-active' : ''}`} style={{ transform: `translateX(${Math.max(0, 42 - escalation * 58)}vw) scale(${scale})` }}>
        <div className="big-ears"><span /><span /></div>
        <div className="big-face"><b>●</b><b>●</b><i>ω</i></div>
        <div className="pet-tail" />
      </div>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(<App />);
