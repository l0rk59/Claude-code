import { memo, useEffect, useState } from 'react';
import type { Note, Track } from '../../core/types';
import { BASS_PRESETS, DRUM_LABELS, SYNTH_PRESETS } from '../../core/presets';
import { makeBassTrack, makeDrumTrack, makeSamplerTrack, makeSynthTrack } from '../../core/project';
import { uid } from '../../core/random';
import { engine } from '../../audio/engine/engine';
import { useStore, currentPattern } from '../../state/store';
import { usePlayhead, useSamples } from '../hooks';
import { Icon } from '../Icon';
import { TrackEditor } from '../TrackEditor';

type Tool = 'note' | 'accent' | 'ghost' | 'roll2' | 'roll3' | 'trip';

const TOOLS: Array<{ id: Tool; label: string }> = [
  { id: 'note', label: 'Note' },
  { id: 'accent', label: 'Accent' },
  { id: 'ghost', label: 'Ghost' },
  { id: 'roll2', label: 'Roll ×2' },
  { id: 'roll3', label: 'Roll ×3' },
  { id: 'trip', label: 'Triolet' },
];

function notesFor(tool: Tool, step: number): Note[] {
  switch (tool) {
    case 'accent':
      return [{ step, len: 1, pitch: 60, vel: 1 }];
    case 'ghost':
      return [{ step, len: 1, pitch: 60, vel: 0.45 }];
    case 'roll2':
      return [0, 0.5].map((o, i) => ({ step: step + o, len: 0.5, pitch: 60, vel: 0.6 + i * 0.25 }));
    case 'roll3':
      return [0, 1 / 3, 2 / 3].map((o, i) => ({ step: step + o, len: 1 / 3, pitch: 60, vel: 0.55 + i * 0.17 }));
    case 'trip':
      return [0, 2 / 3, 4 / 3].map((o, i) => ({ step: step + o, len: 2 / 3, pitch: 60, vel: 0.6 + i * 0.15 }));
    default:
      return [{ step, len: 1, pitch: 60, vel: 0.85 }];
  }
}

function toggleDrum(trackId: string, cell: number, tool: Tool): void {
  const st = useStore.getState();
  const patternId = st.patternId;
  const track = st.project.tracks.find((t) => t.id === trackId);
  st.update((p) => {
    const pt = p.patterns.find((x) => x.id === patternId);
    if (!pt) return;
    const list = pt.notes[trackId] ?? [];
    const span = tool === 'trip' ? 2 : 1;
    const inCell = list.filter((n) => n.step >= cell - 0.001 && n.step < cell + span - 0.001);
    const rest = list.filter((n) => !inCell.includes(n));
    const want = notesFor(tool, cell);
    const same = inCell.length === want.length && inCell.every((n, i) => Math.abs(n.vel - want[i].vel) < 0.12);
    pt.notes[trackId] = same ? rest : [...rest, ...want].sort((a, b) => a.step - b.step);
  });
  if (track && !engine.playing) void engine.preview(track, 60, tool === 'ghost' ? 0.45 : tool === 'accent' ? 1 : 0.85);
}

interface RowProps {
  track: Track;
  notes: Note[];
  start: number;
  count: number;
  tool: Tool;
  selected: boolean;
  low: number;
  high: number;
}

const Row = memo(function Row({ track, notes, start, count, tool, selected, low, high }: RowProps) {
  const cells = Array.from({ length: count }, (_, i) => start + i);
  const isDrum = track.kind === 'drum';
  const byCell = new Map<number, Note[]>();
  for (const n of notes) {
    const c = Math.floor(n.step + 0.001);
    if (c < start || c >= start + count) continue;
    const arr = byCell.get(c) ?? [];
    arr.push(n);
    byCell.set(c, arr);
  }
  const toggle = (k: 'mute' | 'solo') => useStore.getState().update((p) => {
    const t = p.tracks.find((x) => x.id === track.id);
    if (t) t.mixer[k] = !t.mixer[k];
  });
  return (
    <div className="seq-row">
      <div className={`track-head ${selected ? 'sel' : ''}`} onClick={() => useStore.getState().selectTrack(track.id)}>
        <span className="dot" style={{ background: track.color }} />
        <span className="name" title={track.name}>{track.name}</span>
        <span className="ms" onClick={(e) => e.stopPropagation()}>
          <button className={`m ${track.mixer.mute ? 'on' : ''}`} onClick={() => toggle('mute')} title="Muet" aria-label="Muet">M</button>
          <button className={`s ${track.mixer.solo ? 'on' : ''}`} onClick={() => toggle('solo')} title="Solo" aria-label="Solo">S</button>
        </span>
      </div>
      <div className="steps" style={{ gridTemplateColumns: `repeat(${count}, 1fr)` }}>
        {cells.map((c) => {
          const list = byCell.get(c) ?? [];
          const beat = c % 4 === 0;
          if (isDrum) {
            const on = list.length > 0;
            const vel = on ? Math.max(...list.map((n) => n.vel)) : 0;
            return (
              <button
                key={c}
                className={`step ${beat ? 'beat' : ''} ${on ? 'on' : ''}`}
                style={{ ['--c' as string]: track.color }}
                onClick={() => toggleDrum(track.id, c, tool)}
                aria-label={`Pas ${c + 1}${on ? ' actif' : ''}`}
              >
                {on && <span className="vel" style={{ height: `${Math.round((1 - vel) * 100)}%` }} />}
                {list.length > 1 && <span className="roll">×{list.length}</span>}
              </button>
            );
          }
          return (
            <div
              key={c}
              className={`melodic-cell ${beat ? 'beat' : ''}`}
              style={{ ['--c' as string]: track.color, background: beat ? 'var(--panel3)' : undefined }}
              onClick={() => {
                useStore.getState().selectTrack(track.id);
                useStore.getState().setView('pianoroll');
              }}
            >
              {list.map((n, i) => {
                const y = 1 - (n.pitch - low) / Math.max(1, high - low);
                return (
                  <span
                    key={i}
                    className="n"
                    style={{ left: `${((n.step - c) * 100).toFixed(1)}%`, width: `${Math.min(100 * n.len, 400)}%`, top: `${Math.max(2, Math.min(30, y * 30))}px` }}
                  />
                );
              })}
              {list.some((n) => n.slide) && <span className="slide">↗</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
});

function Playhead({ start, count }: { start: number; count: number }) {
  const pos = usePlayhead();
  const playMode = useStore((s) => s.playMode);
  if (pos < 0 || playMode !== 'pattern') return null;
  const cell = Math.floor(pos);
  if (cell < start || cell >= start + count) return null;
  return <div className="playhead" style={{ left: `calc(${((cell - start) / count) * 100}% )`, width: `calc(100% / ${count})` }} />;
}

function AddTrack() {
  const samples = useSamples();
  const add = (value: string) => {
    if (!value) return;
    const [kind, name] = value.split(':');
    let t: Track;
    if (kind === 'drum') t = makeDrumTrack(name as keyof typeof DRUM_LABELS, { sound: { seed: Math.floor(Math.random() * 9999) } });
    else if (kind === 'synth') t = makeSynthTrack('melody', name, SYNTH_PRESETS[name].label);
    else if (kind === 'bass') t = makeBassTrack(name);
    else t = makeSamplerTrack(name, { name: samples.find((s) => s.id === name)?.name ?? 'Sample', role: 'sample', sampler: { mode: 'chromatic' } });
    useStore.getState().update((p) => {
      p.tracks.push(t);
      for (const pt of p.patterns) pt.notes[t.id] = [];
    });
    useStore.getState().selectTrack(t.id);
  };
  return (
    <select value="" onChange={(e) => add(e.target.value)} aria-label="Ajouter une piste" style={{ maxWidth: 140 }}>
      <option value="">+ Piste</option>
      <optgroup label="Batterie">
        {Object.entries(DRUM_LABELS).map(([k, v]) => <option key={k} value={`drum:${k}`}>{v}</option>)}
      </optgroup>
      <optgroup label="Synthés">
        {Object.entries(SYNTH_PRESETS).map(([k, v]) => <option key={k} value={`synth:${k}`}>{v.label}</option>)}
      </optgroup>
      <optgroup label="Basses">
        {Object.entries(BASS_PRESETS).map(([k, v]) => <option key={k} value={`bass:${k}`}>{v.label}</option>)}
      </optgroup>
      {samples.length > 0 && (
        <optgroup label="Samples">
          {samples.map((s) => <option key={s.id} value={`sampler:${s.id}`}>{s.name}</option>)}
        </optgroup>
      )}
    </select>
  );
}

export function SequencerView() {
  const project = useStore((s) => s.project);
  const pattern = useStore(currentPattern);
  const page = useStore((s) => s.page);
  const selectedId = useStore((s) => s.selectedTrackId);
  const [tool, setTool] = useState<Tool>('note');
  const [wide, setWide] = useState(() => window.innerWidth >= 1300);
  useEffect(() => {
    const on = () => setWide(window.innerWidth >= 1300);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  const perPage = wide && pattern.length >= 32 ? 32 : 16;
  const pages = Math.max(1, Math.ceil(pattern.length / perPage));
  const curPage = Math.min(page, pages - 1);
  const start = curPage * perPage;
  const count = Math.min(perPage, pattern.length - start);
  const selected = project.tracks.find((t) => t.id === selectedId) ?? null;

  const setLength = (len: number) => useStore.getState().update((p) => {
    const pt = p.patterns.find((x) => x.id === pattern.id);
    if (!pt) return;
    if (len > pt.length) {
      // grow by repeating what is there
      for (const id of Object.keys(pt.notes)) {
        const src = pt.notes[id];
        const out = [...src];
        for (let o = pt.length; o < len; o += pt.length) for (const n of src) if (n.step + o < len) out.push({ ...n, step: n.step + o });
        pt.notes[id] = out;
      }
    } else {
      for (const id of Object.keys(pt.notes)) pt.notes[id] = pt.notes[id].filter((n) => n.step < len);
    }
    pt.length = len;
  });

  const newPattern = (copy: boolean) => {
    const id = uid('pat');
    useStore.getState().update((p) => {
      const src = p.patterns.find((x) => x.id === pattern.id)!;
      const notes: Record<string, Note[]> = {};
      for (const t of p.tracks) notes[t.id] = copy ? JSON.parse(JSON.stringify(src.notes[t.id] ?? [])) : [];
      p.patterns.push({ id, name: `${copy ? src.name + ' (copie)' : 'Pattern ' + String.fromCharCode(65 + p.patterns.length)}`, length: src.length, notes });
      if (copy && p.chords[src.id]) p.chords[id] = JSON.parse(JSON.stringify(p.chords[src.id]));
    });
    useStore.getState().selectPattern(id);
  };

  const clearTrack = () => {
    if (!selected) return;
    useStore.getState().update((p) => {
      const pt = p.patterns.find((x) => x.id === pattern.id);
      if (pt) pt.notes[selected.id] = [];
    });
  };

  const renamePattern = (name: string) => useStore.getState().update((p) => {
    const pt = p.patterns.find((x) => x.id === pattern.id);
    if (pt) pt.name = name;
  }, { coalesce: `pname:${pattern.id}` });

  const melodic = project.tracks.filter((t) => t.kind !== 'drum');
  const ranges = new Map<string, [number, number]>();
  for (const t of melodic) {
    const ps = (pattern.notes[t.id] ?? []).map((n) => n.pitch);
    ranges.set(t.id, ps.length ? [Math.min(...ps) - 1, Math.max(...ps) + 1] : [48, 72]);
  }

  return (
    <div className="view">
      <div className="row wrap">
        <input className="input" value={pattern.name} onChange={(e) => renamePattern(e.target.value)} style={{ width: 150 }} aria-label="Nom du pattern" />
        <select value={pattern.length} onChange={(e) => setLength(+e.target.value)} aria-label="Longueur">
          {[16, 32, 64, 128].map((n) => <option key={n} value={n}>{n / 16} mesure{n > 16 ? 's' : ''}</option>)}
        </select>
        <button className="btn small" onClick={() => newPattern(false)}><Icon name="plus" /> Pattern</button>
        <button className="btn small" onClick={() => newPattern(true)}><Icon name="copy" /> Dupliquer</button>
        <div className="spacer" />
        <AddTrack />
      </div>
      <div className="row wrap">
        <div className="seg" role="group" aria-label="Outil">
          {TOOLS.map((t) => (
            <button key={t.id} className={tool === t.id ? 'on' : ''} onClick={() => setTool(t.id)}>{t.label}</button>
          ))}
        </div>
        <div className="spacer" />
        <div className="pager">
          <button className="btn icon small" disabled={curPage === 0} onClick={() => useStore.getState().setPage(curPage - 1)} aria-label="Mesures précédentes"><Icon name="chevronL" /></button>
          <span className="small muted">
            Mesure{perPage > 16 ? 's' : ''} {start / 16 + 1}{perPage > 16 ? `–${(start + count) / 16}` : ''} / {pattern.length / 16}
          </span>
          <button className="btn icon small" disabled={curPage >= pages - 1} onClick={() => useStore.getState().setPage(curPage + 1)} aria-label="Mesures suivantes"><Icon name="chevronR" /></button>
        </div>
      </div>
      <div className="seq">
        {project.tracks.map((t) => (
          <Row
            key={t.id}
            track={t}
            notes={pattern.notes[t.id] ?? []}
            start={start}
            count={count}
            tool={tool}
            selected={t.id === selectedId}
            low={ranges.get(t.id)?.[0] ?? 48}
            high={ranges.get(t.id)?.[1] ?? 72}
          />
        ))}
        <div className="seq-row" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
          <div />
          <div style={{ position: 'relative' }}>
            <Playhead start={start} count={count} />
          </div>
        </div>
      </div>
      {project.tracks.length === 0 && <div className="empty">Aucune piste. Ajoute-en une, ou demande un beat aux agents.</div>}
      {selected && (
        <>
          <div className="row">
            <span className="small muted grow">Piste sélectionnée : réglages du son et du mixage. Les pistes mélodiques s’éditent dans le piano roll.</span>
            <button className="btn small" onClick={clearTrack}><Icon name="eraser" /> Vider dans ce pattern</button>
          </div>
          <TrackEditor track={selected} />
        </>
      )}
    </div>
  );
}
