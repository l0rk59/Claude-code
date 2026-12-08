import { useEffect, useMemo, useRef, useState } from 'react';
import type { Track } from '../../core/types';
import { midiToName, scaleRange } from '../../core/theory';
import { stepSeconds } from '../../core/project';
import { engine } from '../../audio/engine/engine';
import { useStore, currentPattern } from '../../state/store';
import { Icon } from '../Icon';

const KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyZ', 'KeyX', 'KeyC', 'KeyV'];
const KEY_LABELS = ['1', '2', '3', '4', 'A', 'Z', 'E', 'R', 'Q', 'S', 'D', 'F', 'W', 'X', 'C', 'V'];
const RATES: Array<{ label: string; steps: number }> = [
  { label: '1/8', steps: 2 },
  { label: '1/16', steps: 1 },
  { label: '1/32', steps: 0.5 },
  { label: '1/16 T', steps: 2 / 3 },
];

interface PadDef {
  track: Track;
  pitch: number;
  label: string;
}

export function PadsView() {
  const project = useStore((s) => s.project);
  const pattern = useStore(currentPattern);
  const recording = useStore((s) => s.recording);
  const playing = useStore((s) => s.playing);
  const playMode = useStore((s) => s.playMode);
  const [source, setSource] = useState('kit');
  const [vel, setVel] = useState(0.9);
  const [repeat, setRepeat] = useState(false);
  const [rate, setRate] = useState(1);
  const [quant, setQuant] = useState(1);
  const [lit, setLit] = useState<Set<number>>(new Set());
  const timers = useRef(new Map<number, ReturnType<typeof setInterval>>());

  const choppers = project.tracks.filter((t) => t.kind === 'sampler' && t.sampler?.mode === 'slices');
  const melodic = project.tracks.filter((t) => t.kind === 'synth' || t.kind === 'bass' || (t.kind === 'sampler' && t.sampler?.mode !== 'slices'));

  const pads: Array<PadDef | null> = useMemo(() => {
    const out: Array<PadDef | null> = [];
    if (source === 'kit') {
      for (const t of project.tracks.filter((x) => x.kind === 'drum').slice(0, 16)) out.push({ track: t, pitch: 60, label: t.name });
    } else if (source.startsWith('chops:')) {
      const t = project.tracks.find((x) => x.id === source.slice(6));
      if (t?.sampler) t.sampler.slices.slice(0, 16).forEach((_, i) => out.push({ track: t, pitch: 60 + i, label: `Chop ${i + 1}` }));
    } else if (source.startsWith('keys:')) {
      const t = project.tracks.find((x) => x.id === source.slice(5));
      if (t) {
        const base = t.kind === 'bass' ? 28 : 55;
        scaleRange(project.key, base, base + 30).slice(0, 16).forEach((p) => out.push({ track: t, pitch: p, label: midiToName(p) }));
      }
    }
    while (out.length < 16) out.push(null);
    return out;
  }, [source, project.tracks, project.key]);

  const record = (pad: PadDef) => {
    const st = useStore.getState();
    if (!st.recording || !engine.playing || st.playMode !== 'pattern') return;
    const pos = engine.position();
    if (pos < 0) return;
    const L = pattern.length;
    const step = ((Math.round(pos / quant) * quant) % L + L) % L;
    st.update((p) => {
      const pt = p.patterns.find((x) => x.id === st.patternId);
      if (!pt) return;
      const list = pt.notes[pad.track.id] ?? [];
      if (list.some((n) => Math.abs(n.step - step) < 0.01 && n.pitch === pad.pitch)) return;
      pt.notes[pad.track.id] = [...list, { step, len: pad.track.kind === 'drum' ? 1 : Math.max(1, quant * 2), pitch: pad.pitch, vel }].sort((a, b) => a.step - b.step);
    }, { coalesce: 'pads-rec' });
  };

  const trigger = (i: number) => {
    const pad = pads[i];
    if (!pad) return;
    void engine.preview(pad.track, pad.pitch, vel, pad.track.kind === 'drum' ? 0.5 : 0.35);
    record(pad);
    setLit((s) => new Set(s).add(i));
    setTimeout(() => setLit((s) => {
      const n = new Set(s);
      n.delete(i);
      return n;
    }), 110);
  };

  const down = (i: number) => {
    trigger(i);
    if (repeat) {
      const ms = stepSeconds(project.bpm) * rate * 1000;
      const id = setInterval(() => trigger(i), ms);
      timers.current.set(i, id);
    }
  };

  const up = (i: number) => {
    const id = timers.current.get(i);
    if (id) clearInterval(id);
    timers.current.delete(i);
  };

  useEffect(() => {
    const held = new Set<number>();
    const kd = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || e.ctrlKey || e.metaKey) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (engine.playing) engine.stop();
        else void engine.play(useStore.getState().playMode, useStore.getState().patternId);
        return;
      }
      const i = KEYS.indexOf(e.code);
      if (i < 0 || held.has(i)) return;
      e.preventDefault();
      held.add(i);
      down(i);
    };
    const ku = (e: KeyboardEvent) => {
      const i = KEYS.indexOf(e.code);
      if (i < 0) return;
      held.delete(i);
      up(i);
    };
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    return () => {
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      for (const id of timers.current.values()) clearInterval(id);
      timers.current.clear();
    };
  });

  return (
    <div className="view">
      <div className="row wrap">
        <select value={source} onChange={(e) => setSource(e.target.value)} aria-label="Source des pads">
          <option value="kit">Kit de batterie</option>
          {choppers.map((t) => <option key={t.id} value={`chops:${t.id}`}>Chops : {t.name}</option>)}
          {melodic.map((t) => <option key={t.id} value={`keys:${t.id}`}>Gamme : {t.name}</option>)}
        </select>
        <button
          className={`btn small ${recording ? 'on' : ''}`}
          onClick={() => useStore.getState().setRecording(!recording)}
          title="Enregistre ce que tu joues dans le pattern pendant la lecture"
          style={recording ? { borderColor: 'var(--danger)', color: '#ffb3c0' } : undefined}
        >
          <Icon name="record" /> Enregistrer
        </button>
        <select value={quant} onChange={(e) => setQuant(+e.target.value)} aria-label="Quantification">
          <option value={1}>Quantif. 1/16</option>
          <option value={2}>Quantif. 1/8</option>
          <option value={0.5}>Quantif. 1/32</option>
          <option value={0.001}>Sans quantif.</option>
        </select>
        <button className={`chip ${repeat ? 'on' : ''}`} onClick={() => setRepeat(!repeat)}>Note repeat</button>
        {repeat && (
          <div className="seg">
            {RATES.map((r) => <button key={r.label} className={rate === r.steps ? 'on' : ''} onClick={() => setRate(r.steps)}>{r.label}</button>)}
          </div>
        )}
        <label className="row small" style={{ gap: 6 }}>
          Vélocité
          <input type="range" min={0.1} max={1} step={0.01} value={vel} onChange={(e) => setVel(+e.target.value)} style={{ width: 100 }} />
        </label>
      </div>
      {recording && (!playing || playMode !== 'pattern') && (
        <p className="small" style={{ color: 'var(--warn)' }}>Lance la lecture en mode Pattern pour enregistrer ce que tu joues.</p>
      )}
      <div className="pads">
        {pads.map((p, i) => (
          <div
            key={i}
            className={`pad ${lit.has(i) ? 'hit' : ''}`}
            style={{ ['--c' as string]: p?.track.color ?? 'var(--panel3)', opacity: p ? 1 : 0.35 }}
            onPointerDown={(e) => {
              e.preventDefault();
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              down(i);
            }}
            onPointerUp={() => up(i)}
            onPointerCancel={() => up(i)}
            role="button"
            aria-label={p ? `Pad ${i + 1} : ${p.label}` : `Pad ${i + 1} vide`}
          >
            <span className="bar" />
            <b>{p?.label ?? '—'}</b>
            <span>{KEY_LABELS[i]}</span>
          </div>
        ))}
      </div>
      <p className="keyboard-hint" style={{ textAlign: 'center' }}>Clavier : rangées 1-4, A-R, Q-F, W-V (selon la position des touches). Espace : lecture.</p>
    </div>
  );
}
