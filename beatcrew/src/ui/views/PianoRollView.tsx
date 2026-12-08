import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Note, Track } from '../../core/types';
import { midiToName, mod, scalePitchClasses } from '../../core/theory';
import { engine } from '../../audio/engine/engine';
import { useStore, currentPattern } from '../../state/store';
import { useFrame } from '../hooks';
import { Icon } from '../Icon';

const LOW = 24;
const HIGH = 96;
const BLACK = new Set([1, 3, 6, 8, 10]);
const SNAPS: Array<{ label: string; v: number }> = [
  { label: '1/4', v: 4 },
  { label: '1/8', v: 2 },
  { label: '1/16', v: 1 },
  { label: '1/32', v: 0.5 },
  { label: '1/16 T', v: 2 / 3 },
];

type Drag =
  | { kind: 'new'; index: number; startStep: number }
  | { kind: 'move'; index: number; dStep: number; dPitch: number; moved: boolean; orig: Note }
  | { kind: 'resize'; index: number; moved: boolean }
  | { kind: 'erase' };

export function PianoRollView() {
  const project = useStore((s) => s.project);
  const pattern = useStore(currentPattern);
  const selectedId = useStore((s) => s.selectedTrackId);
  const frenchNotes = useStore((s) => s.settings.frenchNotes);
  const melodic = project.tracks.filter((t) => t.kind !== 'drum');
  const track: Track | undefined = melodic.find((t) => t.id === selectedId) ?? melodic[0];
  const [tool, setTool] = useState<'draw' | 'erase'>('draw');
  const [snap, setSnap] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [vel, setVel] = useState(0.85);
  const [slide, setSlide] = useState(false);
  const [ghosts, setGhosts] = useState(true);
  const [scaleOnly, setScaleOnly] = useState(true);
  const mobile = typeof window !== 'undefined' && window.innerWidth < 820;
  const rowH = mobile ? 20 : 16;
  const cellW = 22 * zoom * (mobile ? 1.1 : 1);
  const slices = track?.kind === 'sampler' && track.sampler?.mode === 'slices' ? track.sampler.slices.length : 0;
  const low = slices ? 60 : LOW;
  const high = slices ? 60 + Math.max(1, slices) - 1 : HIGH;
  const rows = high - low + 1;
  const width = pattern.length * cellW;
  const height = rows * rowH;
  const gridRef = useRef<HTMLCanvasElement>(null);
  const keysRef = useRef<HTMLCanvasElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const notes = useMemo(() => (track ? pattern.notes[track.id] ?? [] : []), [pattern, track]);
  const scale = useMemo(() => new Set(scalePitchClasses(project.key)), [project.key]);
  const chords = project.chords[pattern.id] ?? [];

  const yOf = (pitch: number) => (high - pitch) * rowH;
  const pitchAt = (y: number) => high - Math.floor(y / rowH);
  const stepAt = (x: number) => x / cellW;
  const snapStep = (s: number) => Math.max(0, Math.floor(s / snap + 1e-6) * snap);

  const setNotes = useCallback(
    (fn: (list: Note[]) => Note[], coalesce?: string) => {
      if (!track) return;
      useStore.getState().update((p) => {
        const pt = p.patterns.find((x) => x.id === pattern.id);
        if (!pt) return;
        pt.notes[track.id] = fn(pt.notes[track.id] ?? []).filter((n) => n.step < pt.length).sort((a, b) => a.step - b.step);
      }, coalesce ? { coalesce } : undefined);
    },
    [track, pattern.id],
  );

  // draw
  useEffect(() => {
    const c = gridRef.current;
    const k = keysRef.current;
    if (!c || !k) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.ceil(width * dpr);
    c.height = Math.ceil(height * dpr);
    c.style.width = `${width}px`;
    c.style.height = `${height}px`;
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (let p = low; p <= high; p++) {
      const y = yOf(p);
      const pc = mod(p, 12);
      const inScale = scale.has(pc);
      g.fillStyle = BLACK.has(pc) ? '#11141c' : '#161a25';
      if (scaleOnly && inScale && !slices) g.fillStyle = BLACK.has(pc) ? '#171c2a' : '#1c2233';
      if (pc === mod(project.key.root, 12) && !slices) g.fillStyle = '#232a40';
      g.fillRect(0, y, width, rowH);
      g.fillStyle = '#0f1219';
      g.fillRect(0, y + rowH - 1, width, 1);
    }
    for (let s = 0; s <= pattern.length; s += snap >= 1 ? snap : 1) {
      const x = Math.round(s * cellW);
      g.fillStyle = s % 16 === 0 ? '#3a4360' : s % 4 === 0 ? '#2a3146' : '#1d2333';
      g.fillRect(x, 0, 1, height);
    }
    if (ghosts && track) {
      g.fillStyle = 'rgba(255,255,255,0.08)';
      for (const t of project.tracks) {
        if (t.id === track.id || t.kind === 'drum' || (t.kind === 'sampler' && t.sampler?.mode === 'slices')) continue;
        for (const n of pattern.notes[t.id] ?? []) {
          if (n.pitch < low || n.pitch > high) continue;
          g.fillRect(n.step * cellW + 1, yOf(n.pitch) + 2, Math.max(3, n.len * cellW - 2), rowH - 4);
        }
      }
    }
    if (track) {
      for (const n of notes) {
        if (n.pitch < low || n.pitch > high) continue;
        const x = n.step * cellW;
        const y = yOf(n.pitch);
        const w = Math.max(4, n.len * cellW - 1);
        g.globalAlpha = 0.45 + n.vel * 0.55;
        g.fillStyle = track.color;
        g.beginPath();
        g.roundRect(x + 0.5, y + 1, w, rowH - 2, 3);
        g.fill();
        g.globalAlpha = 1;
        g.fillStyle = 'rgba(0,0,0,0.35)';
        g.fillRect(x + w - 3, y + 3, 2, rowH - 6);
        if (n.slide) {
          g.fillStyle = '#0b0d12';
          g.font = `${rowH - 6}px sans-serif`;
          g.fillText('↗', x + 3, y + rowH - 4);
        }
      }
    }
    // keys
    const kw = 52;
    k.width = Math.ceil(kw * dpr);
    k.height = Math.ceil(height * dpr);
    k.style.width = `${kw}px`;
    k.style.height = `${height}px`;
    const kg = k.getContext('2d')!;
    kg.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (let p = low; p <= high; p++) {
      const y = yOf(p);
      const pc = mod(p, 12);
      kg.fillStyle = slices ? '#1c2130' : BLACK.has(pc) ? '#0d0f14' : '#d8dce6';
      kg.fillRect(0, y, kw, rowH - 1);
      kg.fillStyle = slices ? '#c9cfdd' : BLACK.has(pc) ? '#8c94a8' : '#1a1f2d';
      kg.font = `${Math.min(11, rowH - 5)}px sans-serif`;
      const label = slices ? `Chop ${p - 59}` : pc === 0 || rowH >= 18 ? midiToName(p, frenchNotes) : '';
      if (label) kg.fillText(label, 4, y + rowH - 5);
    }
  }, [width, height, rowH, cellW, low, high, notes, pattern, project.tracks, project.key, scale, scaleOnly, ghosts, track, snap, slices, frenchNotes]);

  // keep the keys aligned with the grid
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => {
      if (keysRef.current) keysRef.current.style.transform = `translateY(${-el.scrollTop}px)`;
      if (headRef.current) headRef.current.style.transform = `translateX(${-el.scrollLeft}px)`;
    };
    el.addEventListener('scroll', onScroll);
    return () => el.removeEventListener('scroll', onScroll);
  }, []);

  // start centred on the notes
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ps = notes.map((n) => n.pitch);
    const center = ps.length ? (Math.min(...ps) + Math.max(...ps)) / 2 : 60;
    el.scrollTop = Math.max(0, yOf(Math.round(center)) - el.clientHeight / 2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track?.id]);

  const playhead = useRef<HTMLDivElement>(null);
  const playing = useStore((s) => s.playing);
  const playMode = useStore((s) => s.playMode);
  useFrame(() => {
    const el = playhead.current;
    if (!el) return;
    const pos = engine.position();
    el.style.display = pos >= 0 && playMode === 'pattern' ? 'block' : 'none';
    el.style.transform = `translateX(${pos * cellW}px)`;
  }, playing);

  const hit = (x: number, y: number) => {
    const s = stepAt(x);
    const p = pitchAt(y);
    for (let i = notes.length - 1; i >= 0; i--) {
      const n = notes[i];
      if (n.pitch === p && s >= n.step && s <= n.step + n.len) return { index: i, nearEnd: (n.step + n.len - s) * cellW < Math.min(10, n.len * cellW * 0.35) };
    }
    return null;
  };

  const audition = (pitch: number) => {
    if (track && !engine.playing) void engine.preview(track, pitch, vel, 0.35);
  };

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!track) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    e.currentTarget.setPointerCapture(e.pointerId);
    const h = hit(x, y);
    if (tool === 'erase' || e.button === 2) {
      drag.current = { kind: 'erase' };
      if (h) setNotes((l) => l.filter((_, i) => i !== h.index), 'erase');
      return;
    }
    if (h) {
      const n = notes[h.index];
      drag.current = h.nearEnd ? { kind: 'resize', index: h.index, moved: false } : { kind: 'move', index: h.index, dStep: stepAt(x) - n.step, dPitch: 0, moved: false, orig: n };
      audition(n.pitch);
      return;
    }
    let pitch = pitchAt(y);
    if (scaleOnly && !slices && !scale.has(mod(pitch, 12))) pitch = pitch - 1;
    const step = snapStep(stepAt(x));
    const len = Math.max(snap, track.kind === 'bass' ? 2 : snap);
    const note: Note = { step, len, pitch, vel, ...(slide ? { slide: true } : {}) };
    setNotes((l) => [...l, note]);
    const index = [...notes, note].sort((a, b) => a.step - b.step).indexOf(note);
    drag.current = { kind: 'new', index, startStep: step };
    audition(pitch);
  };

  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d || !track) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    if (d.kind === 'erase') {
      const h = hit(x, y);
      if (h) setNotes((l) => l.filter((_, i) => i !== h.index), 'erase');
      return;
    }
    const current = useStore.getState().project.patterns.find((p) => p.id === pattern.id)?.notes[track.id] ?? [];
    if (d.kind === 'new' || d.kind === 'resize') {
      const n = current[d.index];
      if (!n) return;
      const end = Math.max(n.step + snap, snapStep(stepAt(x)) + snap);
      if (Math.abs(end - n.step - n.len) > 1e-6) {
        if (d.kind === 'resize') d.moved = true;
        setNotes((l) => l.map((m, i) => (i === d.index ? { ...m, len: end - m.step } : m)), `len:${d.index}`);
      }
    } else if (d.kind === 'move') {
      const step = snapStep(stepAt(x) - d.dStep + snap / 2);
      let pitch = Math.max(low, Math.min(high, pitchAt(y)));
      if (scaleOnly && !slices && !scale.has(mod(pitch, 12))) pitch -= 1;
      const n = current[d.index];
      if (!n) return;
      if (n.step !== step || n.pitch !== pitch) {
        d.moved = true;
        if (n.pitch !== pitch) audition(pitch);
        setNotes((l) => l.map((m, i) => (i === d.index ? { ...m, step, pitch } : m)), `move:${d.index}`);
        // the list is re-sorted: follow the note
        const after = useStore.getState().project.patterns.find((p) => p.id === pattern.id)?.notes[track.id] ?? [];
        const ni = after.findIndex((m) => m.step === step && m.pitch === pitch);
        if (ni >= 0) d.index = ni;
      }
    }
  };

  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d && (d.kind === 'move' || d.kind === 'resize') && !d.moved) {
      // a tap on a note deletes it
      setNotes((l) => l.filter((_, i) => i !== d.index));
    }
  };

  if (!track) {
    return (
      <div className="view">
        <div className="empty">Pas de piste mélodique. Ajoute un synthé, une basse ou un sample dans le séquenceur, ou lance les agents.</div>
      </div>
    );
  }

  return (
    <div className="view fill">
      <div className="row wrap">
        <select value={track.id} onChange={(e) => useStore.getState().selectTrack(e.target.value)} aria-label="Piste">
          {melodic.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <div className="seg" role="group" aria-label="Outil">
          <button className={tool === 'draw' ? 'on' : ''} onClick={() => setTool('draw')} title="Dessiner (toucher une note la supprime)"><Icon name="pencil" size={16} /></button>
          <button className={tool === 'erase' ? 'on' : ''} onClick={() => setTool('erase')} title="Effacer"><Icon name="eraser" size={16} /></button>
        </div>
        <select value={snap} onChange={(e) => setSnap(+e.target.value)} aria-label="Grille">
          {SNAPS.map((s) => <option key={s.label} value={s.v}>Grille {s.label}</option>)}
        </select>
        <label className="row small" style={{ gap: 6 }}>
          Vélocité
          <input type="range" min={0.1} max={1} step={0.01} value={vel} onChange={(e) => setVel(+e.target.value)} style={{ width: 90 }} />
        </label>
        {track.kind === 'bass' && <button className={`chip ${slide ? 'on' : ''}`} onClick={() => setSlide(!slide)}>Glissé</button>}
        <button className={`chip ${scaleOnly ? 'on' : ''}`} onClick={() => setScaleOnly(!scaleOnly)}>Gamme</button>
        <button className={`chip ${ghosts ? 'on' : ''}`} onClick={() => setGhosts(!ghosts)}>Autres pistes</button>
        <div className="spacer" />
        <button className="btn icon small" onClick={() => setZoom((z) => Math.max(0.4, z / 1.25))} aria-label="Dézoomer"><Icon name="minus" /></button>
        <button className="btn icon small" onClick={() => setZoom((z) => Math.min(4, z * 1.25))} aria-label="Zoomer"><Icon name="plus" /></button>
        <button className="btn small" onClick={() => setNotes(() => [])}><Icon name="trash" /> Vider</button>
      </div>
      <div style={{ overflow: 'hidden', marginLeft: 53, height: 20, position: 'relative' }}>
        <div ref={headRef} style={{ position: 'absolute', left: 0, top: 0, height: 20, width }}>
          {chords.map((c, i) => (
            <span key={i} className="tiny" style={{ position: 'absolute', left: c.bar * 16 * cellW + 4, top: 2, color: 'var(--accent-2)', fontWeight: 700 }}>{c.name}</span>
          ))}
          {Array.from({ length: pattern.length / 16 }, (_, b) => (
            <span key={`b${b}`} className="tiny faint" style={{ position: 'absolute', left: b * 16 * cellW + 4, top: 2, transform: 'translateY(0)', marginLeft: chords.some((c) => c.bar === b) ? 44 : 0 }}>{b + 1}</span>
          ))}
        </div>
      </div>
      <div className="roll-wrap">
        <div className="roll-keys" style={{ width: 52 }}>
          <canvas ref={keysRef} onPointerDown={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            audition(pitchAt(e.clientY - r.top));
          }} />
        </div>
        <div className="roll-scroll" ref={scrollRef}>
          <div style={{ position: 'relative', width, height }}>
            <canvas
              ref={gridRef}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onContextMenu={(e) => e.preventDefault()}
            />
            <div ref={playhead} style={{ position: 'absolute', top: 0, left: 0, width: 2, height, background: 'var(--accent-2)', pointerEvents: 'none', display: 'none' }} />
          </div>
        </div>
      </div>
      <p className="keyboard-hint">Clique ou glisse pour créer une note (la tirer allonge), déplace-la en la faisant glisser, tire son bord droit pour la longueur, touche-la sans bouger pour la supprimer. Clic droit : effacer.</p>
    </div>
  );
}
