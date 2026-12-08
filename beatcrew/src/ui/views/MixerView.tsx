import { useRef, useState } from 'react';
import type { Track } from '../../core/types';
import { engine } from '../../audio/engine/engine';
import { renderProject } from '../../audio/engine/render';
import { measureLoudness } from '../../audio/dsp/analysis';
import { useStore } from '../../state/store';
import { quickAction } from '../../state/session';
import { useFrame } from '../hooks';
import { Icon } from '../Icon';
import { Slider, TrackEditor } from '../TrackEditor';
import type { LoudnessGoal } from '../../core/types';

const DELAYS: Array<{ v: number; label: string }> = [
  { v: 1, label: '1/16' },
  { v: 2, label: '1/8' },
  { v: 3, label: '1/8 pointée' },
  { v: 4, label: '1/4' },
  { v: 6, label: '1/4 pointée' },
  { v: 8, label: '1/2' },
];

function setMix(id: string, key: string, fn: (t: Track) => void): void {
  useStore.getState().update((p) => {
    const t = p.tracks.find((x) => x.id === id);
    if (t) fn(t as Track);
  }, { coalesce: `mix:${id}:${key}` });
}

function Strip({ track, selected }: { track: Track; selected: boolean }) {
  const meter = useRef<HTMLElement>(null);
  const playing = useStore((s) => s.playing);
  useFrame(() => {
    const lv = engine.levels().get(track.id) ?? 0;
    if (meter.current) meter.current.style.height = `${Math.min(100, Math.sqrt(lv) * 100)}%`;
  }, playing);
  const m = track.mixer;
  return (
    <div className={`strip ${selected ? 'sel' : ''}`} onClick={() => useStore.getState().selectTrack(track.id)}>
      <div className="nm" title={track.name}>
        <span className="dot" style={{ background: track.color }} />
        {track.name}
      </div>
      <div className="fader-wrap">
        <input type="range" min={-40} max={6} step={0.5} value={m.volume} onChange={(e) => setMix(track.id, 'vol', (t) => { t.mixer.volume = +e.target.value; })} aria-label={`Volume ${track.name}`} />
        <div className="meter"><i ref={meter} style={{ height: 0 }} /></div>
      </div>
      <div className="db">{m.volume > 0 ? '+' : ''}{m.volume.toFixed(1)} dB</div>
      <label>Pan</label>
      <input type="range" min={-1} max={1} step={0.01} value={m.pan} onChange={(e) => setMix(track.id, 'pan', (t) => { t.mixer.pan = +e.target.value; })} onDoubleClick={() => setMix(track.id, 'pan', (t) => { t.mixer.pan = 0; })} aria-label="Panoramique" />
      <label>Reverb</label>
      <input type="range" min={0} max={1} step={0.01} value={m.reverb} onChange={(e) => setMix(track.id, 'rev', (t) => { t.mixer.reverb = +e.target.value; })} aria-label="Reverb" />
      <label>Delay</label>
      <input type="range" min={0} max={1} step={0.01} value={m.delay} onChange={(e) => setMix(track.id, 'del', (t) => { t.mixer.delay = +e.target.value; })} aria-label="Delay" />
      <div className="ms" style={{ justifyContent: 'center' }} onClick={(e) => e.stopPropagation()}>
        <button className={`m ${m.mute ? 'on' : ''}`} onClick={() => setMix(track.id, 'mute', (t) => { t.mixer.mute = !t.mixer.mute; })} aria-label="Muet">M</button>
        <button className={`s ${m.solo ? 'on' : ''}`} onClick={() => setMix(track.id, 'solo', (t) => { t.mixer.solo = !t.mixer.solo; })} aria-label="Solo">S</button>
      </div>
    </div>
  );
}

const LOUDNESS: Array<{ id: LoudnessGoal; label: string; hint: string }> = [
  { id: 'streaming', label: 'Streaming', hint: 'Dynamique, vers -13 LUFS : les plateformes baissent les morceaux plus forts, celui-ci garde tout son punch.' },
  { id: 'balanced', label: 'Équilibré', hint: 'Fort mais vivant : le limiteur ne prend que 3 dB aux crêtes (comme les productions que l’équipe a écoutées).' },
  { id: 'loud', label: 'Fort', hint: 'Niveau club ou beat store : plus fort, au prix d’un peu de punch.' },
];

function MasterPanel() {
  const master = useStore((s) => s.project.master);
  const fx = useStore((s) => s.project.fx);
  const playing = useStore((s) => s.playing);
  const meter = useRef<HTMLElement>(null);
  const [lufs, setLufs] = useState<string>('');
  const [measuring, setMeasuring] = useState(false);
  useFrame(() => {
    if (meter.current) meter.current.style.height = `${Math.min(100, Math.sqrt(engine.masterLevel()) * 100)}%`;
  }, playing);
  const up = (key: string, fn: (p: ReturnType<typeof useStore.getState>['project']) => void) =>
    useStore.getState().update((p) => fn(p as never), { coalesce: `master:${key}` });
  const pct = (v: number) => `${Math.round(v * 100)} %`;
  const measure = async () => {
    setMeasuring(true);
    try {
      const st = useStore.getState();
      const audio = await renderProject(st.project, { mode: st.playMode, patternId: st.patternId, loops: 2, tail: 0.5 });
      const l = measureLoudness(audio);
      setLufs(`${l.lufs.toFixed(1)} LUFS intégrés · max court terme ${l.shortTermMax.toFixed(1)} · crête vraie ${l.truePeakDb.toFixed(1)} dBTP`);
    } finally {
      setMeasuring(false);
    }
  };
  return (
    <div className="grid2">
      <div className="card col">
        <div className="row">
          <h3 className="grow">Master</h3>
          <div className="meter" style={{ height: 40, width: 10 }}><i ref={meter} style={{ height: 0 }} /></div>
        </div>
        <Slider label="Volume" value={master.volume} min={-24} max={6} step={0.5} fmt={(v) => `${v.toFixed(1)} dB`} onChange={(v) => up('vol', (p) => { p.master.volume = v; })} />
        <Slider label="Gain limiteur" value={master.drive} min={-20} max={18} step={0.5} fmt={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`} onChange={(v) => up('drive', (p) => { p.master.drive = v; })} />
        <Slider label="Plafond" value={master.ceiling} min={-6} max={0} step={0.1} fmt={(v) => `${v.toFixed(1)} dB`} onChange={(v) => up('ceil', (p) => { p.master.ceiling = v; })} />
        <Slider label="Glue" value={master.glue} min={0} max={1} fmt={pct} onChange={(v) => up('glue', (p) => { p.master.glue = v; })} />
        <Slider label="Saturation" value={master.saturation} min={0} max={1} fmt={pct} onChange={(v) => up('sat', (p) => { p.master.saturation = v; })} />
        <Slider label="Vinyle" value={master.lofi} min={0} max={1} fmt={pct} onChange={(v) => up('lofi', (p) => { p.master.lofi = v; })} />
        <Slider label="Largeur" value={master.width} min={0} max={2} fmt={pct} onChange={(v) => up('width', (p) => { p.master.width = v; })} />
        <Slider label="Graves" value={master.eqLow} min={-12} max={12} step={0.5} fmt={(v) => `${v.toFixed(1)} dB`} onChange={(v) => up('eql', (p) => { p.master.eqLow = v; })} />
        <Slider label="Bas-médium" value={master.eqLowMid ?? 0} min={-8} max={8} step={0.5} fmt={(v) => `${v.toFixed(1)} dB`} onChange={(v) => up('eqlm', (p) => { p.master.eqLowMid = v; })} />
        <Slider label="Présence" value={master.eqPresence ?? 0} min={-8} max={8} step={0.5} fmt={(v) => `${v.toFixed(1)} dB`} onChange={(v) => up('eqp', (p) => { p.master.eqPresence = v; })} />
        <Slider label="Aigus" value={master.eqHigh} min={-12} max={12} step={0.5} fmt={(v) => `${v.toFixed(1)} dB`} onChange={(v) => up('eqh', (p) => { p.master.eqHigh = v; })} />
        <div className="field">
          <label>Volume visé par le master auto</label>
          <div className="seg" role="group" aria-label="Volume visé">
            {LOUDNESS.map((g) => (
              <button key={g.id} className={(master.loudness ?? 'balanced') === g.id ? 'on' : ''} title={g.hint} onClick={() => up('goal', (p) => { p.master.loudness = g.id; })}>{g.label}</button>
            ))}
          </div>
          <p className="tiny muted">{LOUDNESS.find((g) => g.id === (master.loudness ?? 'balanced'))!.hint}</p>
        </div>
        <div className="row wrap">
          <button className="btn small" onClick={() => void measure()} disabled={measuring}>{measuring ? <span className="spinner" /> : <Icon name="info" />} Mesurer le volume</button>
          <button className="btn small accent" onClick={() => void quickAction('master')}><Icon name="wand" /> Master auto</button>
        </div>
        {lufs && <p className="small muted">{lufs}</p>}
      </div>
      <div className="card col">
        <h3>Retours d’effets</h3>
        <Slider label="Taille reverb" value={fx.reverbSize} min={0.3} max={8} step={0.1} fmt={(v) => `${v.toFixed(1)} s`} onChange={(v) => up('rsize', (p) => { p.fx.reverbSize = v; })} />
        <Slider label="Couleur reverb" value={fx.reverbTone} min={0} max={1} fmt={pct} onChange={(v) => up('rtone', (p) => { p.fx.reverbTone = v; })} />
        <div className="slider">
          <span>Delay</span>
          <select value={fx.delaySteps} onChange={(e) => up('dsteps', (p) => { p.fx.delaySteps = +e.target.value; })} aria-label="Temps de delay">
            {DELAYS.map((d) => <option key={d.v} value={d.v}>{d.label}</option>)}
          </select>
          <span />
        </div>
        <Slider label="Répétitions" value={fx.delayFeedback} min={0} max={0.85} fmt={pct} onChange={(v) => up('dfb', (p) => { p.fx.delayFeedback = v; })} />
        <Slider label="Couleur delay" value={fx.delayTone} min={0} max={1} fmt={pct} onChange={(v) => up('dtone', (p) => { p.fx.delayTone = v; })} />
        <button className="btn small accent" onClick={() => void quickAction('mix')}><Icon name="wand" /> Mix auto (Mixo écoute chaque piste)</button>
      </div>
    </div>
  );
}

export function MixerView() {
  const tracks = useStore((s) => s.project.tracks);
  const selectedId = useStore((s) => s.selectedTrackId);
  const selected = tracks.find((t) => t.id === selectedId);
  return (
    <div className="view">
      <div className="mixer">
        {tracks.map((t) => <Strip key={t.id} track={t} selected={t.id === selectedId} />)}
      </div>
      <MasterPanel />
      {selected && <TrackEditor track={selected} />}
    </div>
  );
}
