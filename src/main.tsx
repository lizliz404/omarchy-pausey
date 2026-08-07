import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { listen } from '@tauri-apps/api/event';
import { createPauseyApi, isMockPauseyApi } from './pauseyApi';
import type { CommandName, OverlaySnapshot, Phase, PlatformEnvironment, Snapshot } from './pauseyTypes';
import { fallback, fmt, latestTerminalOutcome, pct, phaseCopy } from './pauseyTypes';
import { initPremiumOnePager } from './lib/premium-one-pager';
import './styles.css';
import './styles/premium-one-pager.css';

const api = createPauseyApi();
const params = new URLSearchParams(location.search);
const overlayRouteLocked = params.get('view') === 'overlay';
// Debug / simulation toggles teach loopholes — never imply they are product controls.
const isDebugMode = import.meta.env.DEV || params.has('debug');

/** User-facing error: what happened + what to try next. */
function friendlyError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (/invoke|tauri|plugin/i.test(raw)) {
    return `Desktop bridge did not respond (${raw}). Retry in a moment, or reopen the app if this keeps happening.`;
  }
  if (/network|fetch|failed to fetch/i.test(raw)) {
    return `Could not refresh state (${raw}). Check your connection and try again.`;
  }
  if (/bypass limit/i.test(raw)) {
    return `${raw}. You are out of emergency escapes for today — finish a real break or wait for the fail-safe.`;
  }
  return `${raw}. Try again, or reload the preview if controls stay stuck.`;
}

function App() {
  const [snapshot, setSnapshot] = useState<Snapshot>(fallback);
  const [workMinutes, setWorkMinutes] = useState(25);
  const [breakSeconds, setBreakSeconds] = useState(120);
  const [warningSeconds, setWarningSeconds] = useState(30);
  const [mode, setMode] = useState<'dashboard' | 'overlay'>(() => overlayRouteLocked ? 'overlay' : 'dashboard');
  const [error, setError] = useState<string | null>(null);
  const [platformEnv, setPlatformEnv] = useState<PlatformEnvironment | null>(null);
  const [overlaySnapshot, setOverlaySnapshot] = useState<OverlaySnapshot | null>(null);
  const [bypassReason, setBypassReason] = useState('');
  const [settingsStatus, setSettingsStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [settingsHydrated, setSettingsHydrated] = useState(false);
  const [outcomeDismissed, setOutcomeDismissed] = useState<string | null>(null);
  const savingRef = useRef(false);

  const remainingBreak = Math.max(0, snapshot.engine.settings.break_seconds - snapshot.engine.break_counted_seconds);
  const failSafeReady = snapshot.engine.phase === 'BreakPaused' && snapshot.engine.ignored_break_seconds >= Math.min(300, Math.max(60, snapshot.engine.settings.break_seconds * 2));
  const escalation = useMemo(() => Math.min(1, snapshot.engine.ignored_break_seconds / 60), [snapshot.engine.ignored_break_seconds]);
  const runningOn = platformEnv?.platform ?? 'preview page';
  const confidenceLabel = platformEnv?.confidence === 'mocked' ? 'mocked / not OS-verified' : platformEnv?.confidence ?? 'not active';
  const copy = phaseCopy[snapshot.engine.phase];
  const outcome = latestTerminalOutcome(snapshot.engine.audit);
  const showOutcome = outcome && outcome.at !== outcomeDismissed && !snapshot.should_show_overlay;

  async function refresh() {
    try {
      const next = await api.invoke<Snapshot>('get_state', undefined, () => snapshot);
      setSnapshot(next);
      if (!settingsHydrated) {
        setWorkMinutes(Math.max(0.1, next.engine.settings.work_seconds / 60));
        setBreakSeconds(next.engine.settings.break_seconds);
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
      return true;
    } catch (err) {
      setError(friendlyError(err));
      return false;
    }
  }

  async function startBreakNow() {
    const ok = await command('force_break');
    if (ok) setMode('overlay');
  }

  async function openOverlayPreview() {
    const ok = await command('force_break');
    if (!ok) return;
    await command('show_overlay');
    setMode('overlay');
  }

  async function saveSettings() {
    if (savingRef.current) return;
    savingRef.current = true;
    setSettingsStatus('saving');
    const ok = await command('update_settings', {
      workSeconds: Math.round(workMinutes * 60),
      breakSeconds,
      warningSeconds,
    });
    setSettingsStatus(ok ? 'saved' : 'error');
    savingRef.current = false;
  }

  useEffect(() => {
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
    const id = window.setTimeout(() => { void saveSettings(); }, 450);
    return () => window.clearTimeout(id);
  }, [workMinutes, breakSeconds, warningSeconds, settingsHydrated]);

  useEffect(() => {
    if (api.isDemo && isMockPauseyApi(api)) {
      const id = window.setInterval(() => {
        api.tick(1);
        void refresh();
      }, 1000);
      return () => window.clearInterval(id);
    }
    if (!api.isTauri) return;
    const id = window.setInterval(() => {
      void refresh();
    }, 3000);
    return () => window.clearInterval(id);
  }, []);

  // Demo / preview: break phases own the viewport so users do not sit on a dashboard while rest is owed.
  useEffect(() => {
    if (overlayRouteLocked) {
      setMode('overlay');
      return;
    }
    if (snapshot.should_show_overlay) setMode('overlay');
    else setMode('dashboard');
  }, [snapshot.should_show_overlay, snapshot.engine.phase]);

  if (mode === 'overlay') {
    return (
      <Overlay
        snapshot={snapshot}
        remainingBreak={remainingBreak}
        escalation={escalation}
        failSafeReady={failSafeReady}
        onBypass={async (reason) => {
          const ok = await command('emergency_bypass', { note: reason });
          if (ok && !overlayRouteLocked) setMode('dashboard');
        }}
        onSafetyRelease={async (note) => {
          const ok = await command('safety_release', { note });
          if (ok && !overlayRouteLocked) setMode('dashboard');
        }}
      />
    );
  }

  return (
    <main className="shell">
      <section className="hero">
        <div>
          <p className="eyebrow">Pausey / earned rest, not a cute timer</p>
          <h1>Stop negotiating with your break reminder.</h1>
          <p className="subcopy">
            Pausey only counts a break when you actually get a visible, awake, unlocked chance to leave work.
            Locking, sleeping, or hiding the gatekeeper does not finish the timer. Firm — not malware.
          </p>
        </div>
        <div className={`pet phase-${snapshot.engine.phase.toLowerCase()}`} aria-label="Pausey pet" aria-hidden="true">
          <div className="ears"><span /><span /></div>
          <div className="face"><b>•</b><b>•</b><i>ω</i></div>
        </div>
      </section>

      {error && <div className="error" role="alert">{error}</div>}
      {api.isDemo && (
        <div className="notice" role="status">
          <strong>Interactive demo (mocked signals):</strong> every control works in the browser.
          Overlay / lock / sleep toggles are simulations — real OS enforcement still needs the desktop app.
        </div>
      )}
      {!api.isTauri && !api.isDemo && (
        <div className="notice">
          Static preview: break controls are disabled. Remove <code>?static=1</code> / <code>?demo=0</code> for the interactive demo.
        </div>
      )}
      {showOutcome && outcome && (
        <div className={`outcome outcome-${outcome.kind.toLowerCase()}`} role="status">
          <div>
            <strong>{phaseCopy[outcome.kind].title}</strong>
            <span>{phaseCopy[outcome.kind].detail}</span>
            <em>{outcome.note}</em>
          </div>
          <button type="button" className="ghost-button" onClick={() => setOutcomeDismissed(outcome.at)}>Dismiss</button>
        </div>
      )}

      <section className="grid">
        <div className="card status-card">
          <h2 className="card-title">Break status</h2>
          <div className="phase" aria-live="polite">{copy.title}</div>
          <p className="phase-detail">{copy.detail}</p>
          <div className="meter" aria-hidden="true"><span style={{ width: pct(snapshot.work_progress) }} /></div>
          <div className="row"><span>Focused time</span><strong>{fmt(snapshot.engine.worked_seconds)} / {fmt(snapshot.engine.settings.work_seconds)}</strong></div>
          <div className="meter break" aria-hidden="true"><span style={{ width: pct(snapshot.break_progress) }} /></div>
          <div className="row"><span>Real rest counted</span><strong>{fmt(snapshot.engine.break_counted_seconds)} / {fmt(snapshot.engine.settings.break_seconds)}</strong></div>
          <div className="row danger"><span>Rest that did not count</span><strong>{fmt(snapshot.engine.ignored_break_seconds)}</strong></div>
        </div>

        <div className="card">
          <h2 className="card-title">Your rhythm</h2>
          <label>Work before Pausey steps in (minutes)
            <input type="number" value={workMinutes} min={0.1} step={0.5} onChange={(e) => { setWorkMinutes(Number(e.target.value)); setSettingsStatus('idle'); }} />
          </label>
          <label>Break you actually owe (seconds)
            <input type="number" value={breakSeconds} min={5} step={5} onChange={(e) => { setBreakSeconds(Number(e.target.value)); setSettingsStatus('idle'); }} />
          </label>
          <label>Gentle warning before takeover (seconds)
            <input type="number" value={warningSeconds} min={0} step={5} onChange={(e) => { setWarningSeconds(Number(e.target.value)); setSettingsStatus('idle'); }} />
          </label>
          <button type="button" onClick={() => void saveSettings()}>
            {settingsStatus === 'saving' ? 'Saving…' : settingsStatus === 'saved' ? 'Saved' : settingsStatus === 'error' ? 'Save failed — retry' : 'Save now'}
          </button>
          <p className="small">Changes save automatically{api.isDemo ? ' (demo keeps them in this browser)' : ''}.</p>
        </div>

        <div className="card">
          <h2 className="card-title">Try a real break</h2>
          <button type="button" className="primary" onClick={() => void startBreakNow()} disabled={!api.isTauri && !api.isDemo}>
            Start a break now
          </button>
          <button type="button" onClick={() => void openOverlayPreview()} disabled={!api.isTauri && !api.isDemo}>
            Open the full-screen gatekeeper
          </button>
          <p className="small">
            A counted second requires a visible gatekeeper plus an awake, unlocked session.
            Skipping is not winning — only earned rest completes the break.
          </p>
        </div>

        <div className="card">
          <h2 className="card-title">Trust boundary</h2>
          <div className="row"><span>Running on</span><strong>{runningOn}</strong></div>
          <div className="row"><span>Rest detection confidence</span><strong>{confidenceLabel}</strong></div>
          <p className="small">
            Pausey stays honest about what it can verify. Mocked demo signals prove the state machine;
            Windows/macOS validation is where enforcement claims become real.
          </p>
          <div className="row"><span>Monitors</span><strong>{overlaySnapshot?.monitors.length ?? 0}</strong></div>
          <div className="row"><span>Overlay windows</span><strong>{overlaySnapshot?.overlay_labels.join(', ') || 'none'}</strong></div>
          {platformEnv?.notes.map((note) => <p className="small" key={note}>{note}</p>)}
        </div>

        <div className="card emergency-card">
          <h2 className="card-title">Emergency only</h2>
          <p className="small">
            Bypass is a logged safety valve with a daily quota — never a completed break.
            Prefer finishing the rest, or wait for fail-safe if the gatekeeper is stuck invalid.
          </p>
          <label>Emergency reason
            <input value={bypassReason} placeholder="Real emergency, not “I feel like it”" onChange={(e) => setBypassReason(e.target.value)} />
          </label>
          <button
            type="button"
            className="danger-button"
            disabled={bypassReason.trim().length < 6 || (!api.isTauri && !api.isDemo)}
            onClick={() => void command('emergency_bypass', { note: bypassReason.trim() })}
          >
            Use emergency bypass
          </button>
          <p className="small">
            Emergency bypasses today: {snapshot.engine.emergency_bypasses_today} / {snapshot.engine.settings.max_emergency_bypasses_per_day}
          </p>
          {failSafeReady && (
            <button type="button" className="safe-button" onClick={() => void command('safety_release', { note: 'dashboard fail-safe release' })}>
              Release overlay safely
            </button>
          )}
          <p className="small">Fail-safe appears only after invalid rest lasts long enough. It is not a skip button.</p>
        </div>

        {isDebugMode && (
          <div className="card debug-card">
            <h2 className="card-title">Debug / simulation</h2>
            <p className="small">Dev only. These toggles invent OS signals so you can rehearse Pause / fail-safe — they are not product affordances.</p>
            <button type="button" onClick={() => void command('show_overlay')}>Show overlay</button>
            <button type="button" onClick={() => void command('hide_overlay')}>Hide overlay</button>
            <button type="button" onClick={() => setMode('overlay')}>Preview overlay in this window</button>
            <EnvToggle
              label="Overlay visible"
              value={snapshot.engine.environment.overlay_visible}
              onChange={(value) => void command('simulate_environment', { ...snapshot.engine.environment, overlayVisible: value })}
            />
            <EnvToggle
              label="Display on"
              value={snapshot.engine.environment.display_on}
              onChange={(value) => void command('simulate_environment', { ...snapshot.engine.environment, displayOn: value })}
            />
            <EnvToggle
              label="Session unlocked"
              value={snapshot.engine.environment.session_unlocked}
              onChange={(value) => void command('simulate_environment', { ...snapshot.engine.environment, sessionUnlocked: value })}
            />
            <EnvToggle
              label="System awake"
              value={snapshot.engine.environment.system_awake}
              onChange={(value) => void command('simulate_environment', { ...snapshot.engine.environment, systemAwake: value })}
            />
          </div>
        )}
      </section>

      <section className="card faq" aria-labelledby="faq-title">
        <h2 className="card-title" id="faq-title">FAQ</h2>
        <div className="faq-item">
          <h3 className="faq-q">What is Pausey?</h3>
          <p className="small">
            Pausey is a desktop rest gatekeeper for Windows, macOS, and Linux.
            It only counts a break when the overlay is visible and the session is awake and unlocked.
          </p>
        </div>
        <div className="faq-item">
          <h3 className="faq-q">Do lock, sleep, or hide-window tricks count as rest?</h3>
          <p className="small">
            No. Locking the session, sleeping the system, or hiding the gatekeeper does not finish the timer — those seconds are not counted rest.
          </p>
        </div>
        <div className="faq-item">
          <h3 className="faq-q">Is emergency bypass a completed break?</h3>
          <p className="small">
            No. Emergency bypass is a logged safety valve with a daily quota.
            Fail-safe release appears only after invalid rest lasts long enough — it is not a skip button or a completed break.
          </p>
        </div>
      </section>

      <section className="card audit" aria-labelledby="audit-title">
        <h2 className="card-title" id="audit-title">Audit trail</h2>
        {snapshot.engine.audit.length === 0 ? (
          <p className="empty-state">Nothing logged yet. Start a break, save settings, or use emergency bypass — Pausey records what happened so the timer stays trustworthy.</p>
        ) : (
          snapshot.engine.audit.slice(-12).reverse().map((event, index) => (
            <div className="audit-row" key={`${event.at}-${index}`}>
              <span>{new Date(event.at).toLocaleTimeString()}</span>
              <code>{JSON.stringify(event.kind)}</code>
              <em>{event.note}</em>
            </div>
          ))
        )}
      </section>
    </main>
  );
}

function EnvToggle({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="toggle">
      <span>{label}</span>
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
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
  const copy = phaseCopy[snapshot.engine.phase];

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
    <main className="overlay-screen" role="dialog" aria-modal="true" aria-labelledby="overlay-title" aria-describedby="overlay-copy">
      <div className="overlay-bg" />
      <PetOverlay escalation={escalation} phase={snapshot.engine.phase} />
      <div className="overlay-countdown" data-overlay-countdown aria-live="polite">
        <span>{remainingBreak > 0 ? fmt(remainingBreak) : 'Done'}</span>
        <small>{remainingBreak > 0 ? 'left' : 'break complete'}</small>
      </div>
      <section className="overlay-card">
        <p className="eyebrow" id="overlay-title">Forced break / {monitor}</p>
        <p id="overlay-copy">{copy.detail} Rest only counts while this gatekeeper stays visible and your session stays awake and unlocked.</p>
        <div className="meter break large" aria-hidden="true"><span style={{ width: pct(snapshot.break_progress) }} /></div>
        {snapshot.engine.phase === 'BreakPaused' && (
          <div className="paused" role="status">Paused: invalid rest conditions. This time does not count.</div>
        )}
        <div className="safety-strip" role="status">
          <strong>{failSafeReady ? 'Safety recovery available' : 'Normal rest cannot be skipped'}</strong>
          <span>
            {failSafeReady
              ? 'Invalid rest lasted too long. Esc / F12 / Ctrl+Alt+P, or Release safely. This is not a completed break.'
              : 'Countdown advances only on valid rest. Lid-close, lock, sleep, or hiding the overlay will not finish faster.'}
          </span>
        </div>
        {failSafeReady && (
          <button type="button" className="safe-button" onClick={() => onSafetyRelease('overlay fail-safe button')}>
            Release safely
          </button>
        )}
        <details className="overlay-emergency">
          <summary>Emergency bypass (logged, limited)</summary>
          <label className="overlay-reason">
            Emergency reason
            <input value={reason} placeholder="At least 6 characters" autoFocus onChange={(e) => setReason(e.target.value)} />
          </label>
          <button type="button" className="danger-button" disabled={reason.trim().length < 6} onClick={() => onBypass(reason.trim())}>
            Use emergency bypass
          </button>
        </details>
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
