import { useEffect, useState } from 'react';
import { engine } from '../audio/engine/engine';
import { keyShort } from '../core/theory';
import { useStore } from '../state/store';
import { fmtPos, usePlayhead } from './hooks';
import { Icon } from './Icon';

export async function togglePlay(): Promise<void> {
  const s = useStore.getState();
  if (engine.playing) engine.stop();
  else await engine.play(s.playMode, s.patternId);
}

export function Transport() {
  const playing = useStore((s) => s.playing);
  const bpm = useStore((s) => s.project.bpm);
  const swing = useStore((s) => s.project.swing);
  const key = useStore((s) => s.project.key);
  const name = useStore((s) => s.project.name);
  const playMode = useStore((s) => s.playMode);
  const patternId = useStore((s) => s.patternId);
  const patterns = useStore((s) => s.project.patterns);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const metronome = useStore((s) => s.settings.metronome);
  const pos = usePlayhead();
  const [bpmText, setBpmText] = useState(String(bpm));
  useEffect(() => setBpmText(String(bpm)), [bpm]);

  const setBpm = (v: number) => {
    if (!Number.isFinite(v)) return;
    const b = Math.max(40, Math.min(240, Math.round(v * 10) / 10));
    useStore.getState().update((p) => {
      p.bpm = b;
    }, { coalesce: 'bpm' });
  };

  const switchMode = (m: 'pattern' | 'song') => {
    useStore.getState().setPlayMode(m);
    if (engine.playing) void engine.play(m, useStore.getState().patternId);
  };

  const pickPattern = (id: string) => {
    useStore.getState().selectPattern(id);
    if (engine.playing && useStore.getState().playMode === 'pattern') void engine.play('pattern', id);
  };

  return (
    <div className="transport grow">
      <button className={`play ${playing ? 'on' : ''}`} onClick={() => void togglePlay()} title="Lecture / stop (espace)" aria-label={playing ? 'Stop' : 'Lecture'}>
        <Icon name={playing ? 'stop' : 'play'} />
      </button>
      <div className="seg" role="group" aria-label="Mode de lecture">
        <button className={playMode === 'pattern' ? 'on' : ''} onClick={() => switchMode('pattern')}>Pattern</button>
        <button className={playMode === 'song' ? 'on' : ''} onClick={() => switchMode('song')}>Morceau</button>
      </div>
      {playMode === 'pattern' && (
        <select value={patternId} onChange={(e) => pickPattern(e.target.value)} aria-label="Pattern" style={{ maxWidth: 150 }}>
          {patterns.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      )}
      <div className="bpm" title="Tempo">
        <button className="btn ghost icon small" onClick={() => setBpm(bpm - 1)} aria-label="Moins vite"><Icon name="minus" /></button>
        <input
          value={bpmText}
          inputMode="decimal"
          onChange={(e) => setBpmText(e.target.value)}
          onBlur={() => setBpm(parseFloat(bpmText))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
          aria-label="BPM"
        />
        <span>BPM</span>
        <button className="btn ghost icon small" onClick={() => setBpm(bpm + 1)} aria-label="Plus vite"><Icon name="plus" /></button>
      </div>
      <span className="pos hidden-mobile">{fmtPos(pos)}</span>
      <span className="badge hidden-mobile" title="Tonalité">{keyShort(key)}</span>
      <span className="badge hidden-mobile" title="Swing">swing {swing}</span>
      <span className="title hidden-mobile" title={name}>{name}</span>
      <div className="spacer" />
      <button className={`btn icon small ${metronome ? 'on' : ''}`} onClick={() => useStore.getState().setSettings({ metronome: !metronome })} title="Métronome" aria-label="Métronome">
        <Icon name="metronome" />
      </button>
      <button className="btn icon small" disabled={!canUndo} onClick={() => useStore.getState().undo()} title="Annuler (Ctrl+Z)" aria-label="Annuler">
        <Icon name="undo" />
      </button>
      <button className="btn icon small" disabled={!canRedo} onClick={() => useStore.getState().redo()} title="Rétablir (Ctrl+Y)" aria-label="Rétablir">
        <Icon name="redo" />
      </button>
    </div>
  );
}
