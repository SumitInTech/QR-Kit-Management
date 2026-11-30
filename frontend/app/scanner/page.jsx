'use client';
export const dynamic = 'force-dynamic';
import { useState, useEffect, useRef, useCallback, Suspense, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  ScanLine, CheckCircle, XCircle, AlertTriangle, ChevronRight, RotateCcw,
  Package, Printer, ArrowRight, History, Zap, Target, Box, Layers, SearchX, Ban,
  Volume2, VolumeX, Lock, Unlock, X,
} from 'lucide-react';
import { getProductionRuns, scanQR, getKit, getKits } from '@/services/api';
import { useToast } from '@/components/ui/Toast';
import { printKitLabel } from '@/utils/printLabel';

const SCAN_HISTORY_MAX = 20;

/** Short display for giant QR payloads: 'upi://pay?pa=X&...' -> 'UPI ID: X'. Full value stays in title tooltip. */
const shortQR = (v) => {
  if (!v) return '—';
  const s = String(v);
  const pa = s.match(/[?&]pa=([^&]+)/);
  if (pa) return `UPI ID: ${pa[1]}`;
  const lbl = s.match(/UPI ID:\s*(\S+)/i);
  if (lbl) return `UPI ID: ${lbl[1]}`;
  return s.length > 34 ? `${s.slice(0, 34)}…` : s;
};

/** Play crisp Web Audio API feedback tones without external audio files. */
const playScanTone = (kind) => {
  if (typeof window === 'undefined') return;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    const beep = (freq, startOffset, duration, type = 'sine', gainVal = 0.14) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
      gain.gain.setValueAtTime(gainVal, ctx.currentTime + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + startOffset);
      osc.stop(ctx.currentTime + startOffset + duration);
    };
    if (kind === 'complete') {
      beep(523.25, 0, 0.11);
      beep(659.25, 0.1, 0.11);
      beep(783.99, 0.2, 0.18);
    } else if (kind === 'ok') {
      beep(587.33, 0, 0.08);
      beep(880, 0.07, 0.13);
    } else if (kind === 'warn') {
      beep(340, 0, 0.11, 'triangle', 0.16);
      beep(340, 0.14, 0.14, 'triangle', 0.16);
    } else {
      beep(210, 0, 0.14, 'sawtooth', 0.12);
      beep(155, 0.14, 0.2, 'sawtooth', 0.12);
    }
    setTimeout(() => { ctx.close().catch(() => {}); }, 600);
  } catch { /* ignore audio context restrictions */ }
};

function ScannerInner() {
  const params = useSearchParams();
  const runIdParam = params.get('run_id');
  const [runs, setRuns] = useState([]);
  const [runId, setRunId] = useState(runIdParam || '');
  const [run, setRun] = useState(null);
  const [qrInput, setQrInput] = useState('');
  const [scanning, setScanning] = useState(false);
  const [lastResult, setLastResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [currentKit, setCurrentKit] = useState(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [focusLock, setFocusLock] = useState(true);
  const [flashTone, setFlashTone] = useState(null);
  const inputRef = useRef();
  const flashTimerRef = useRef(null);
  const { addToast } = useToast();

  useEffect(() => {
    try {
      const saved = localStorage.getItem('scanner_sound');
      if (saved === 'false') setSoundEnabled(false);
    } catch { /* ignore */ }
  }, []);

  const toggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      try { localStorage.setItem('scanner_sound', String(next)); } catch { /* ignore */ }
      if (next) playScanTone('ok');
      return next;
    });
  };

  const triggerFeedback = useCallback((tone, audioKind) => {
    setFlashTone(tone);
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => setFlashTone(null), 550);
    if (soundEnabled) playScanTone(audioKind);
  }, [soundEnabled]);

  // Keyboard-wedge auto-focus lock: keeps input ready for hardware QR scanners
  useEffect(() => {
    if (!run || !focusLock) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setQrInput('');
        setLastResult(null);
        inputRef.current?.focus();
        return;
      }
      const tag = document.activeElement?.tagName;
      if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [run, focusLock]);

  const loadCurrentKit = useCallback(async (rid) => {
    if (!rid) return;
    try {
      const list = await getKits(rid, 'IN_PROGRESS', 1, 1);
      if (list.total > 0) {
        const detail = await getKit(list.items[0].id);
        setCurrentKit(detail);
      } else {
        setCurrentKit(null);
      }
    } catch { /* kit panel stays empty until first scan */ }
  }, []);

  const loadRuns = useCallback(() => {
    return getProductionRuns().then((r) => {
      const active = r.filter(x => ['READY', 'IN_PROGRESS'].includes(x.status));
      setRuns(active);
      if (runIdParam) {
        const found = r.find(x => x.id === runIdParam);
        if (found) setRun(found);
      }
    }).catch(() => {});
  }, [runIdParam]);

  useEffect(() => {
    loadRuns();
  }, [loadRuns]);

  useEffect(() => {
    if (runIdParam) loadCurrentKit(runIdParam);
  }, [runIdParam, loadCurrentKit]);

  const selectRun = (id) => {
    setRunId(id);
    const found = runs.find(r => r.id === id);
    setRun(found || null);
    setLastResult(null);
    setHistory([]);
    setCurrentKit(null);
    loadCurrentKit(id);
    setTimeout(() => inputRef.current?.focus(), 100);
  };

  const handleScan = async (e) => {
    e.preventDefault();
    const code = qrInput.trim();
    if (!code || !runId) return;
    setScanning(true);
    setQrInput('');
    try {
      const result = await scanQR(code, runId);
      setLastResult(result);
      setHistory(h => [{ ...result, ts: new Date().toLocaleTimeString() }, ...h].slice(0, SCAN_HISTORY_MAX));
      if (result.status === 'ACCEPTED') {
        const isDone = result.kit_status === 'COMPLETED' || result.moq_complete;
        triggerFeedback('ok', isDone ? 'complete' : 'ok');
        if (result.kit_status === 'COMPLETED') {
          setCurrentKit(null);
          loadCurrentKit(runId);
        } else if (result.kit_id) {
          getKit(result.kit_id).then(setCurrentKit).catch(() => {});
        }
        if (result.moq_complete) addToast(`MOQ Complete! Master Box ${result.master_box_number} created!`, 'success');
        else if (result.kit_status === 'COMPLETED') addToast(`Kit ${result.kit_number} completed!`, 'success');
      } else if (result.status === 'DUPLICATE' || result.status === 'WRONG_COMPONENT') {
        triggerFeedback('warn', 'warn');
      } else {
        triggerFeedback('bad', 'bad');
      }
    } catch (err) {
      setLastResult({ status: 'ERROR', qr_code: code, message: err.message });
      triggerFeedback('bad', 'bad');
      addToast(err.message, 'error');
    } finally {
      setScanning(false);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  };

  const printCompletedKit = async () => {
    if (!lastResult?.kit_id) return;
    try {
      const detail = await getKit(lastResult.kit_id);
      printKitLabel({
        ...detail,
        run_number: detail.run_number || run?.run_number,
        client_name: run?.client_name,
        job_code: run?.job_code,
        lot_name: detail.lot_name || run?.lot_name,
      });
    } catch (err) { addToast(err.message, 'error'); }
  };

  // ── Session scoreboard (derived from this shift's scan feed) ──
  const stats = useMemo(() => {
    const scans = history.length;
    const ok = history.filter(h => h.status === 'ACCEPTED').length;
    const bad = scans - ok;
    let streak = 0;
    for (const h of history) {
      if (h.status === 'ACCEPTED') streak += 1;
      else break;
    }
    return { scans, ok, bad, streak, rate: scans ? Math.round((ok / scans) * 100) : 100 };
  }, [history]);

  const doneCount = lastResult?.production_progress?.completed_kits ?? run?.completed_kits ?? 0;
  const moqTarget = run?.moq || 1;
  const remaining = Math.max(0, moqTarget - doneCount);
  const moqPct = Math.min(100, Math.round((doneCount / moqTarget) * 100));

  const kitComps = currentKit?.components || [];
  const kitDone = currentKit?.total_consumed || 0;
  const kitTotal = currentKit?.total_required || 1;
  const kitPct = Math.min(100, Math.round((kitDone / kitTotal) * 100));
  const firstOpen = kitComps.findIndex(c => !c.qr_code);
  const upNext = firstOpen >= 0 ? kitComps[firstOpen].component_type_name : (lastResult?.next_component || null);

  const verdict = lastResult?.status || null;
  const verdictTone = verdict === 'ACCEPTED' ? 'ok'
    : verdict === 'DUPLICATE' || verdict === 'WRONG_COMPONENT' ? 'warn'
    : verdict ? 'bad' : null;
  const verdictIcon = verdict === 'ACCEPTED' ? <CheckCircle size={30} />
    : verdict === 'DUPLICATE' || verdict === 'WRONG_COMPONENT' ? <AlertTriangle size={30} />
    : verdict === 'NOT_FOUND' ? <SearchX size={30} />
    : verdict ? <XCircle size={30} /> : null;

  return (
    <div className="sd">
      <style>{`
.sd-head{display:flex;align-items:center;gap:14px;margin-bottom:16px;flex-wrap:wrap}
.sd-logo{width:48px;height:48px;border-radius:14px;background:var(--brand-gradient,var(--primary));display:flex;align-items:center;justify-content:center;color:#fff;box-shadow:var(--brand-glow);flex-shrink:0}
.sd-title{font-size:22px;font-weight:800;letter-spacing:-0.02em;line-height:1.1}
.sd-sub{font-size:12.5px;color:var(--text-secondary);margin-top:2px}
.sd-head .spacer{flex:1}
.sd-run-chip{display:flex;align-items:center;gap:10px;padding:8px 8px 8px 14px;border:1px solid var(--border);border-radius:12px;background:var(--surface);box-shadow:var(--shadow-card)}
.sd-moq{margin-bottom:16px;overflow:hidden;position:relative}
.sd-moq-top{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;margin-bottom:10px}
.sd-moq-num{font-size:26px;font-weight:800;letter-spacing:-0.02em;font-variant-numeric:tabular-nums}
.sd-moq-num small{font-size:13px;font-weight:600;color:var(--text-muted)}
.sd-score{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:16px}
.sd-stat{border:1px solid var(--border);border-radius:12px;background:var(--surface);padding:10px 14px;box-shadow:var(--shadow-card);display:flex;align-items:center;gap:10px;min-width:0}
.sd-stat b{font-size:20px;font-weight:800;font-variant-numeric:tabular-nums;line-height:1}
.sd-stat span{font-size:11px;color:var(--text-muted);font-weight:600;text-transform:uppercase;letter-spacing:.06em}
.sd-stat .ic{width:34px;height:34px;border-radius:10px;display:flex;align-items:center;justify-content:center;flex-shrink:0;background:var(--bg-secondary);border:1px solid var(--border);color:var(--text-secondary)}
.sd-deck{display:grid;grid-template-columns:300px minmax(0,1fr) 300px;gap:16px;align-items:start}
.sd-panel{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-lg);box-shadow:var(--shadow-card);overflow:hidden}
.sd-panel-h{padding:12px 16px;border-bottom:1px solid var(--border);display:flex;align-items:center;gap:8px;font-size:12px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:var(--text-secondary)}
.sd-panel-b{padding:16px}
.sd-kitnum{font-family:'Courier New',monospace;font-weight:800;font-size:19px}
.sd-ring{position:relative;width:76px;height:76px;flex-shrink:0}
.sd-ring-c{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:14px;font-variant-numeric:tabular-nums}
.sd-station{display:flex;gap:10px;align-items:flex-start;padding:10px;border-radius:10px;border:1px solid transparent;transition:border-color .2s,background .2s}
.sd-station + .sd-station{margin-top:6px}
.sd-station.done{background:var(--success-bg)}
.sd-station.now{background:var(--primary-light);border-color:var(--primary);box-shadow:0 0 0 3px var(--input-focus-ring)}
[data-theme="dark"] .sd-station.now{background:rgba(59,130,246,.12)}
.sd-station.todo{background:var(--bg-secondary);opacity:.75}
.sd-dot{width:26px;height:26px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:800;flex-shrink:0;margin-top:1px}
.sd-station.done .sd-dot{background:var(--success);color:#fff}
.sd-station.now .sd-dot{background:var(--primary);color:#fff;animation:pulse 1.4s infinite}
.sd-station.todo .sd-dot{background:var(--border);color:var(--text-muted)}
.sd-station .nm{font-size:13.5px;font-weight:700}
.sd-station .vl{font-family:'Courier New',monospace;font-size:11.5px;color:var(--text-secondary);margin-top:1px;word-break:break-all}
.sd-console{position:relative;transition:box-shadow .2s,border-color .2s}
.sd-console.flash-ok{border-color:var(--success);box-shadow:0 0 0 4px rgba(22,163,74,.25)}
.sd-console.flash-warn{border-color:var(--warning);box-shadow:0 0 0 4px rgba(217,119,6,.25)}
.sd-console.flash-bad{border-color:var(--danger);box-shadow:0 0 0 4px rgba(220,38,38,.25)}
.sd-input-wrap{position:relative}
.sd-clear-btn{position:absolute;right:12px;top:50%;transform:translateY(-50%);width:30px;height:30px;border-radius:8px;border:1px solid var(--border);background:var(--bg-secondary);color:var(--text-secondary);display:flex;align-items:center;justify-content:center;cursor:pointer}
.sd-clear-btn:hover{color:var(--text);background:var(--surface)}
.sd-input-wrap.scanning .scanner-input-large{border-color:var(--primary)}
.sd-scanline{position:absolute;left:14px;right:14px;top:8px;height:3px;border-radius:3px;background:linear-gradient(90deg,transparent,var(--primary),transparent);box-shadow:0 0 12px var(--primary);animation:sdSlide 1.1s ease-in-out infinite;display:none}
.sd-input-wrap.scanning .sd-scanline{display:block}
@keyframes sdSlide{0%{top:8px;opacity:0}25%{opacity:1}100%{top:calc(100% - 11px);opacity:0}}
.sd-upnext{display:flex;align-items:center;gap:10px;margin-top:12px;padding:10px 14px;border-radius:10px;background:var(--primary-light);border:1px dashed var(--primary);font-size:13px}
[data-theme="dark"] .sd-upnext{background:rgba(59,130,246,.12)}
.sd-verdict{margin-top:14px;border-radius:var(--radius-lg);border:1.5px solid;overflow:hidden;animation:scaleIn .22s ease}
.sd-verdict.ok{background:var(--success-bg);border-color:var(--success-border)}
.sd-verdict.warn{background:var(--warning-bg);border-color:var(--warning-border)}
.sd-verdict.bad{background:var(--danger-bg);border-color:var(--danger-border)}
.sd-vhead{display:flex;gap:12px;align-items:center;padding:16px 16px 12px}
.sd-vicon{width:52px;height:52px;border-radius:16px;display:flex;align-items:center;justify-content:center;color:#fff;flex-shrink:0}
.sd-verdict.ok .sd-vicon{background:linear-gradient(135deg,#22c55e,#15803d);box-shadow:0 6px 18px rgba(22,163,74,.4)}
.sd-verdict.warn .sd-vicon{background:linear-gradient(135deg,#fbbf24,#d97706);box-shadow:0 6px 18px rgba(245,158,11,.4)}
.sd-verdict.bad .sd-vicon{background:linear-gradient(135deg,#f87171,#b91c1c);box-shadow:0 6px 18px rgba(220,38,38,.4)}
.sd-vstatus{font-size:20px;font-weight:800;letter-spacing:.02em}
.sd-vmsg{font-size:13px;color:var(--text-secondary);margin-top:2px}
.sd-vbody{padding:0 16px 16px}
.sd-duel{display:grid;grid-template-columns:1fr auto 1fr;gap:10px;align-items:stretch;margin-top:4px}
.sd-side{border-radius:10px;padding:12px;background:var(--tile-bg);border:1px solid var(--border);text-align:center}
.sd-side .k{font-size:10.5px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:var(--text-muted)}
.sd-side .v{font-size:15px;font-weight:800;margin-top:4px}
.sd-vs{align-self:center;width:38px;height:38px;border-radius:50%;background:var(--text);color:var(--bg);display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;flex-shrink:0}
.sd-hint{margin-top:10px;padding:11px 13px;border-radius:10px;background:var(--tile-bg);border:1px dashed var(--border-strong);font-size:13px}
.sd-meta{margin-top:8px;font-size:12px;color:var(--text-muted)}
.sd-trace{margin-top:10px;display:flex;flex-direction:column}
.sd-trow{display:flex;gap:12px;align-items:flex-start}
.sd-tdot{display:flex;flex-direction:column;align-items:center;flex-shrink:0}
.sd-tdot i{width:11px;height:11px;border-radius:50%;background:var(--primary);box-shadow:0 0 0 3px var(--primary-light);margin-top:4px}
.sd-tdot::after{content:'';width:2px;flex:1;min-height:18px;background:var(--border);margin-top:3px}
.sd-trow:last-child .sd-tdot::after{display:none}
.sd-trow .lk{font-size:10.5px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--text-muted)}
.sd-trow .vl{font-size:13.5px;font-weight:700;margin-top:1px}
.sd-trow .sub{font-size:12px;color:var(--text-secondary)}
.sd-steps{margin:10px 0 0;padding:0;list-style:none;display:flex;flex-direction:column;gap:8px;font-size:13px}
.sd-steps li{display:flex;gap:10px;align-items:flex-start;background:var(--tile-bg);border:1px solid var(--border);border-radius:9px;padding:9px 11px}
.sd-steps b{width:20px;height:20px;border-radius:50%;background:var(--primary);color:#fff;font-size:11px;display:flex;align-items:center;justify-content:center;flex-shrink:0;margin-top:1px}
.sd-celeb{margin-top:12px;border-radius:12px;padding:16px;text-align:center;background:linear-gradient(135deg,#16a34a,#065f46);color:#fff;box-shadow:0 10px 26px rgba(22,163,74,.4);animation:scaleIn .25s ease}
.sd-moq-celeb{margin-top:12px;border-radius:12px;padding:18px;text-align:center;background:linear-gradient(135deg,#2563eb,#6d28d9);color:#fff;box-shadow:0 10px 26px rgba(37,99,235,.45);animation:scaleIn .25s ease}
.sd-feed{display:flex;flex-direction:column;gap:8px;max-height:560px;overflow-y:auto}
.sd-fitem{display:flex;gap:10px;align-items:center;padding:9px 11px;border-radius:10px;border:1px solid var(--border);background:var(--surface);animation:riseIn .25s ease}
.sd-fdot{width:9px;height:9px;border-radius:50%;flex-shrink:0}
.sd-fitem .qr{font-family:'Courier New',monospace;font-size:12px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sd-fitem .mt{font-size:11px;color:var(--text-muted)}
.sd-pick{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px}
.sd-run{width:100%;text-align:left;padding:16px;border:1.5px solid var(--border);border-radius:var(--radius-lg);background:var(--surface);box-shadow:var(--shadow-card);display:flex;gap:12px;align-items:center;transition:border-color .15s,transform .15s}
.sd-run:hover{border-color:var(--primary);transform:translateY(-2px)}
@media(max-width:1280px){.sd-deck{grid-template-columns:280px minmax(0,1fr)}.sd-feed-col{grid-column:1/-1}.sd-feed{max-height:300px}}
@media(max-width:860px){.sd-deck{grid-template-columns:1fr}.sd-score{grid-template-columns:repeat(2,1fr)}.sd-duel{grid-template-columns:1fr}.sd-vs{justify-self:center;transform:rotate(90deg)}}
`}</style>

      {/* ── Header ── */}
      <div className="sd-head">
        <div className="sd-logo"><ScanLine size={24} /></div>
        <div>
          <div className="eyebrow">Assembly line · live</div>
          <div className="sd-title">Scan Deck</div>
          <div className="sd-sub">Scan components to assemble kits — verdict in under a second</div>
        </div>
        <div className="spacer" />
        {run && (
          <div className="sd-run-chip" style={{ flexWrap: 'wrap' }}>
            <span className="live-dot" />
            <span className="font-mono" style={{ fontWeight: 800 }}>{run.run_number}</span>
            <span className="badge badge-secondary">{run.status}</span>
            <button
              type="button"
              className={`btn btn-sm ${soundEnabled ? 'btn-secondary' : 'btn-ghost'}`}
              onClick={toggleSound}
              title={soundEnabled ? 'Mute scan audio cues' : 'Enable scan audio cues'}
            >
              {soundEnabled ? <Volume2 size={13} /> : <VolumeX size={13} />}
              {soundEnabled ? 'Sound' : 'Muted'}
            </button>
            <button
              type="button"
              className={`btn btn-sm ${focusLock ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => {
                setFocusLock(v => !v);
                setTimeout(() => inputRef.current?.focus(), 50);
              }}
              title="Keep scan input focused for hardware barcode/QR wedge scanners"
            >
              {focusLock ? <Lock size={13} /> : <Unlock size={13} />}
              {focusLock ? 'Focus Lock' : 'Unlocked'}
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => { setRun(null); setRunId(''); setLastResult(null); }}>
              <RotateCcw size={13} /> Switch
            </button>
          </div>
        )}
      </div>

      {!run ? (
        <div className="card" style={{ maxWidth: 860 }}>
          <div className="card-header">
            <div className="card-title">Select production run</div>
            <div className="card-subtitle">Only READY and IN_PROGRESS runs accept scans</div>
          </div>
          {runs.length === 0 ? (
            <div className="empty-state" style={{ padding: '32px 0' }}>
              <div className="empty-state-title">No active runs</div>
              <div className="empty-state-desc">Start a production run first, then return here to scan.</div>
            </div>
          ) : (
            <div className="sd-pick">
              {runs.map(r => {
                const rp = Math.min(100, Math.round(((r.completed_kits || 0) / (r.moq || 1)) * 100));
                return (
                  <button key={r.id} className="sd-run" onClick={() => selectRun(r.id)}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="font-mono" style={{ fontWeight: 800, fontSize: 16 }}>{r.run_number}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                        {r.kit_type_code} · MOQ {r.moq} · {r.completed_kits}/{r.moq} kits · {r.lot_name}
                      </div>
                      <div className="progress-bar" style={{ marginTop: 8 }}>
                        <div className="progress-fill" style={{ width: `${rp}%` }} />
                      </div>
                    </div>
                    <ChevronRight size={18} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* ── MOQ mission bar ── */}
          <div className="card sd-moq">
            <div className="sd-moq-top">
              <span className="badge badge-primary">MISSION · {run.run_number}</span>
              <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{run.kit_type_code} · {run.lot_name} · {run.client_name}</span>
              <div className="spacer" style={{ flex: 1 }} />
              <div className="sd-moq-num">{doneCount}<small> / {moqTarget} kits · {remaining} to go</small></div>
            </div>
            <div className="progress-bar">
              <div className="progress-fill" style={{ width: `${moqPct}%` }} />
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 5 }}>{moqPct}% of MOQ · {run.status}</div>
          </div>

          {/* ── Shift scoreboard ── */}
          <div className="sd-score">
            <div className="sd-stat"><span className="ic"><Zap size={16} /></span><div><b>{stats.scans}</b><br /><span>Scans</span></div></div>
            <div className="sd-stat"><span className="ic" style={{ color: 'var(--success)' }}><Target size={16} /></span><div><b>{stats.rate}%</b><br /><span>Accept rate</span></div></div>
            <div className="sd-stat"><span className="ic" style={{ color: 'var(--warning)' }}><History size={16} /></span><div><b>{stats.streak}</b><br /><span>Streak</span></div></div>
            <div className="sd-stat"><span className="ic" style={{ color: 'var(--primary)' }}><Package size={16} /></span><div><b>{currentKit ? kitDone : 0}/{currentKit ? kitTotal : '–'}</b><br /><span>Open kit</span></div></div>
          </div>

          <div className="sd-deck">
            {/* ── LEFT · kit assembly tracker ── */}
            <section className="sd-panel">
              <div className="sd-panel-h"><Layers size={14} /> Kit assembly</div>
              <div className="sd-panel-b">
                {!currentKit ? (
                  <div style={{ textAlign: 'center', padding: '28px 8px', color: 'var(--text-muted)', fontSize: 13 }}>
                    <Package size={30} style={{ margin: '0 auto 10px', opacity: 0.5 }} />
                    Line idle.<br />Scan the first component to open a kit.
                  </div>
                ) : (
                  <>
                    <div style={{ display: 'flex', gap: 14, alignItems: 'center', marginBottom: 14 }}>
                      <div className="sd-ring">
                        <svg width="76" height="76" viewBox="0 0 76 76">
                          <circle cx="38" cy="38" r="31" fill="none" stroke="var(--border)" strokeWidth="8" />
                          <circle cx="38" cy="38" r="31" fill="none" stroke="var(--success)" strokeWidth="8"
                            strokeLinecap="round" strokeDasharray={194.8} strokeDashoffset={194.8 - (194.8 * kitPct) / 100}
                            transform="rotate(-90 38 38)" style={{ transition: 'stroke-dashoffset .5s' }} />
                        </svg>
                        <div className="sd-ring-c">{kitDone}/{kitTotal}</div>
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '.1em', color: 'var(--text-muted)' }}>OPEN KIT</div>
                        <div className="sd-kitnum">{currentKit.kit_number}</div>
                      </div>
                    </div>
                    <div>
                      {kitComps.map((c, i) => {
                        const done = !!c.qr_code;
                        const now = i === firstOpen;
                        return (
                          <div key={c.id || i} className={`sd-station${done ? ' done' : now ? ' now' : ' todo'}`}>
                            <span className="sd-dot">{done ? '✓' : now ? '→' : i + 1}</span>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div className="nm">{c.component_type_name}</div>
                              <div className="vl" title={c.qr_code || ''}>{c.qr_code ? shortQR(c.qr_code) : (now ? 'awaiting scan…' : 'queued')}</div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </section>

            {/* ── CENTER · scan console + verdict ── */}
            <section className={`sd-panel sd-console${flashTone ? ` flash-${flashTone}` : ''}`}>
              <div className="sd-panel-h">
                <ScanLine size={14} /> Scan console
                <span style={{ marginLeft: 'auto', fontSize: 10.5, fontWeight: 700, color: focusLock ? 'var(--success)' : 'var(--text-muted)' }}>
                  {focusLock ? '● WEDGE FOCUS LOCKED' : '○ MANUAL FOCUS'}
                </span>
              </div>
              <div className="sd-panel-b">
                <form onSubmit={handleScan}>
                  <div className={`sd-input-wrap${scanning ? ' scanning' : ''}`}>
                    <div className="sd-scanline" />
                    <input
                      ref={inputRef}
                      className="scanner-input-large"
                      style={{ paddingRight: qrInput ? 48 : undefined }}
                      placeholder="Scan or type QR… (Esc to clear)"
                      value={qrInput}
                      onChange={e => setQrInput(e.target.value)}
                      onBlur={() => {
                        if (focusLock && !scanning) {
                          setTimeout(() => {
                            const activeTag = document.activeElement?.tagName;
                            if (activeTag === 'BODY' || !activeTag) inputRef.current?.focus();
                          }, 80);
                        }
                      }}
                      autoFocus
                      autoComplete="off"
                      disabled={scanning}
                    />
                    {qrInput && !scanning && (
                      <button
                        type="button"
                        className="sd-clear-btn"
                        onClick={() => { setQrInput(''); inputRef.current?.focus(); }}
                        title="Clear input (Esc)"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                    <button type="submit" className="btn btn-primary" style={{ flex: 1, height: 50, fontSize: 15 }} disabled={!qrInput.trim() || scanning}>
                      {scanning ? '◌ Reading…' : <><Zap size={17} /> Submit scan · Enter</>}
                    </button>
                    {(qrInput || lastResult) && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ height: 50 }}
                        onClick={() => { setQrInput(''); setLastResult(null); inputRef.current?.focus(); }}
                        title="Clear input and verdict (Esc)"
                      >
                        <X size={16} /> Clear
                      </button>
                    )}
                  </div>
                </form>

                {upNext && !lastResult && (
                  <div className="sd-upnext"><ArrowRight size={15} color="var(--primary)" /><span>Line is waiting for <b>&nbsp;{upNext}</b></span></div>
                )}

                {lastResult && (
                  <div key={`${lastResult.qr_code}-${lastResult.ts || ''}-${lastResult.status}`} className={`sd-verdict ${verdictTone}`}>
                    <div className="sd-vhead">
                      <div className="sd-vicon">{verdictIcon}</div>
                      <div style={{ minWidth: 0 }}>
                        <div className="sd-vstatus">{lastResult.status.replace(/_/g, ' ')}</div>
                        <div className="sd-vmsg">{lastResult.message}</div>
                      </div>
                    </div>
                    <div className="sd-vbody">
                      {lastResult.status === 'ACCEPTED' && (
                        <>
                          <div className="sd-duel" style={{ gridTemplateColumns: '1fr 1fr' }}>
                            <div className="sd-side"><div className="k">Component</div><div className="v">{lastResult.component_name}</div></div>
                            <div className="sd-side"><div className="k">Kit</div><div className="v font-mono">{lastResult.kit_number}</div></div>
                          </div>
                          {lastResult.next_component && (
                            <div className="sd-upnext"><ArrowRight size={15} color="var(--primary)" /><span>Up next: <b>&nbsp;{lastResult.next_component}</b></span></div>
                          )}
                        </>
                      )}

                      {lastResult.status === 'WRONG_COMPONENT' && (
                        <>
                          <div className="sd-duel">
                            <div className="sd-side" style={{ borderColor: 'var(--primary)' }}>
                              <div className="k">Kit needs</div>
                              <div className="v" style={{ color: 'var(--primary)' }}>{lastResult.expected_component || '—'}</div>
                            </div>
                            <div className="sd-vs">VS</div>
                            <div className="sd-side">
                              <div className="k">QR belongs to</div>
                              <div className="v">{lastResult.owner_component || lastResult.component_name || '—'}</div>
                              {lastResult.owner_status && (
                                <span className={`badge ${lastResult.owner_status === 'AVAILABLE' ? 'badge-success' : lastResult.owner_status === 'CONSUMED' ? 'badge-warning' : 'badge-danger'}`} style={{ marginTop: 6 }}>
                                  {lastResult.owner_status === 'AVAILABLE' ? 'Not used yet' : lastResult.owner_status === 'CONSUMED' ? 'Already used' : lastResult.owner_status}
                                </span>
                              )}
                            </div>
                          </div>
                          {lastResult.usage_hint && <div className="sd-hint">💡 {lastResult.usage_hint}</div>}
                          {lastResult.normalized_from && (
                            <div className="sd-meta">Read as <span className="font-mono" title={lastResult.qr_code}>{shortQR(lastResult.qr_code)}</span> from label <span className="font-mono" title={lastResult.normalized_from}>{shortQR(lastResult.normalized_from)}</span></div>
                          )}
                          {lastResult.used_in?.kit_number && (
                            <div className="sd-trace">
                              {[
                                ['Used in kit', <span key="k" className="font-mono">{lastResult.used_in.kit_number}</span>, null],
                                ['Used on', lastResult.used_in.scanned_at ? new Date(lastResult.used_in.scanned_at).toLocaleString() : '—', `${lastResult.used_in.run_number || ''}${lastResult.used_in.master_box_number ? ` → packed in ${lastResult.used_in.master_box_number}` : ''}`],
                              ].map(([k, v, sub], i) => (
                                <div key={i} className="sd-trow">
                                  <span className="sd-tdot"><i /></span>
                                  <div><div className="lk">{k}</div><div className="vl">{v}</div>{sub && <div className="sub">{sub}</div>}</div>
                                </div>
                              ))}
                            </div>
                          )}
                        </>
                      )}

                      {lastResult.status === 'NOT_FOUND' && (
                        <>
                          <div className="sd-duel" style={{ gridTemplateColumns: '1fr 1fr' }}>
                            <div className="sd-side"><div className="k">Searched</div><div className="v font-mono" title={lastResult.searched_as || lastResult.qr_code} style={{ fontSize: 13, wordBreak: 'break-all' }}>{shortQR(lastResult.searched_as || lastResult.qr_code)}</div></div>
                            <div className="sd-side"><div className="k">Kit needs</div><div className="v">{lastResult.expected_component || '—'}</div></div>
                          </div>
                          {lastResult.usage_hint && <div className="sd-hint">💡 {lastResult.usage_hint}</div>}
                          <ol className="sd-steps">
                            <li><b>1</b><span><strong>Lot check</strong> — scanner only searches <span className="font-mono">{run.lot_name}</span>. Right lot?</span></li>
                            <li><b>2</b><span><strong>Exact value</strong> — copy from the excel cell, not the printed label line.</span></li>
                            <li><b>3</b><span><strong>Right column</strong> — a UPI ID never matches a QR payload and vice versa.</span></li>
                          </ol>
                        </>
                      )}

                      {lastResult.status === 'DUPLICATE' && (
                        <div className="sd-trace">
                          {[
                            ['Already in', <span key="k" className="font-mono">{lastResult.duplicate_detail?.kit_number || lastResult.already_in_kit || '—'}</span>, `${lastResult.duplicate_detail?.component_name || lastResult.component_name || ''}`],
                            ['First scanned', lastResult.duplicate_detail?.scanned_at ? new Date(lastResult.duplicate_detail.scanned_at).toLocaleString() : '—', lastResult.duplicate_detail?.scanned_by ? `by ${lastResult.duplicate_detail.scanned_by}` : null],
                            ['Run / box', <span key="r" className="font-mono">{lastResult.duplicate_detail?.run_number || '—'}{lastResult.duplicate_detail?.master_box_number ? ` → ${lastResult.duplicate_detail.master_box_number}` : ''}</span>, `Kit is ${lastResult.duplicate_detail?.kit_status || '—'}`],
                          ].map(([k, v, sub], i) => (
                            <div key={i} className="sd-trow">
                              <span className="sd-tdot"><i /></span>
                              <div><div className="lk">{k}</div><div className="vl">{v}</div>{sub && <div className="sub">{sub}</div>}</div>
                            </div>
                          ))}
                          {lastResult.usage_hint && <div className="sd-hint">💡 {lastResult.usage_hint}</div>}
                        </div>
                      )}

                      {(lastResult.status === 'REJECTED' || lastResult.status === 'ERROR') && (
                        <div className="sd-hint"><Ban size={13} style={{ display: 'inline', verticalAlign: -2 }} /> {lastResult.rejected_reason || lastResult.message}</div>
                      )}

                      {lastResult.kit_status === 'COMPLETED' && lastResult.kit_qr_code && (
                        <div className="sd-celeb">
                          <div style={{ fontWeight: 800, fontSize: 16 }}>✓ Kit {lastResult.kit_number} complete</div>
                          {lastResult.kit_qr_image && (
                            <img src={`data:image/png;base64,${lastResult.kit_qr_image}`} alt="Kit QR"
                              style={{ width: 150, height: 150, borderRadius: 10, margin: '12px auto', display: 'block', background: '#fff', padding: 6 }} />
                          )}
                          <div className="font-mono" style={{ fontWeight: 700, marginBottom: 12 }}>{lastResult.kit_qr_code}</div>
                          <button className="btn btn-secondary" onClick={printCompletedKit}><Printer size={15} /> Print kit label</button>
                        </div>
                      )}

                      {lastResult.moq_complete && (
                        <div className="sd-moq-celeb">
                          <div style={{ fontWeight: 800, fontSize: 19 }}>MOQ complete 🎉</div>
                          <div style={{ fontSize: 14, marginTop: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                            <Box size={16} /> Master Box <strong className="font-mono">{lastResult.master_box_number}</strong> sealed
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* ── RIGHT · live feed ── */}
            <aside className="sd-panel sd-feed-col">
              <div className="sd-panel-h">
                <History size={14} /> Live feed
                <span style={{ marginLeft: 'auto' }} />
                {history.length > 0 && (
                  <button className="btn btn-ghost btn-sm" onClick={() => setHistory([])}>Clear</button>
                )}
              </div>
              <div className="sd-panel-b">
                {history.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '28px 8px', color: 'var(--text-muted)', fontSize: 13 }}>
                    No scans yet.<br />Every scan lands here instantly.
                  </div>
                ) : (
                  <div className="sd-feed">
                    {history.map((h, i) => (
                      <div key={i} className="sd-fitem">
                        <span className="sd-fdot" style={{ background: h.status === 'ACCEPTED' ? 'var(--success)' : h.status === 'DUPLICATE' || h.status === 'WRONG_COMPONENT' ? 'var(--warning)' : 'var(--danger)' }} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div className="qr" title={h.qr_code}>{shortQR(h.qr_code)}</div>
                          <div className="mt">{h.component_name || h.status} · {h.ts}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}

export default function ScannerPage() {
  return (
    <Suspense fallback={<div className="skeleton skeleton-card" />}>
      <ScannerInner />
    </Suspense>
  );
}
