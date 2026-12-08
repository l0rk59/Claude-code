import { useEffect, useRef } from 'react';
import { useStore, type View } from '../state/store';
import { stopCrew } from '../state/session';
import { Icon, Logo } from './Icon';
import { DEMO } from '../platform';
import { Transport, togglePlay } from './Transport';
import { AgentsView } from './views/AgentsView';
import { SequencerView } from './views/SequencerView';
import { PianoRollView } from './views/PianoRollView';
import { PadsView } from './views/PadsView';
import { SamplerView } from './views/SamplerView';
import { MixerView } from './views/MixerView';
import { SongView } from './views/SongView';
import { ProjectView } from './views/ProjectView';
import { SettingsView } from './views/SettingsView';

const NAV: Array<{ id: View; label: string; icon: string }> = [
  { id: 'agents', label: 'Agents', icon: 'agents' },
  { id: 'sequencer', label: 'Séquenceur', icon: 'grid' },
  { id: 'pianoroll', label: 'Piano roll', icon: 'piano' },
  { id: 'pads', label: 'Pads', icon: 'pads' },
  { id: 'sampler', label: 'Sampler', icon: 'wave' },
  { id: 'mixer', label: 'Mixeur', icon: 'sliders' },
  { id: 'song', label: 'Morceau', icon: 'timeline' },
  { id: 'project', label: 'Projet', icon: 'folder' },
  { id: 'settings', label: 'Réglages', icon: 'settings' },
];

function CurrentView({ view }: { view: View }) {
  switch (view) {
    case 'agents':
      return <AgentsView />;
    case 'sequencer':
      return <SequencerView />;
    case 'pianoroll':
      return <PianoRollView />;
    case 'pads':
      return <PadsView />;
    case 'sampler':
      return <SamplerView />;
    case 'mixer':
      return <MixerView />;
    case 'song':
      return <SongView />;
    case 'project':
      return <ProjectView />;
    case 'settings':
      return <SettingsView />;
  }
}

export function App() {
  const view = useStore((s) => s.view);
  const toasts = useStore((s) => s.toasts);
  const busy = useStore((s) => s.busy);
  const busyLabel = useStore((s) => s.busyLabel);
  const mainRef = useRef<HTMLElement>(null);

  // every screen opens at its top (the scroll area is shared)
  useEffect(() => {
    mainRef.current?.scrollTo(0, 0);
  }, [view]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.code === 'KeyZ' && !e.shiftKey && !typing) {
        e.preventDefault();
        useStore.getState().undo();
      } else if (mod && (e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey)) && !typing) {
        e.preventDefault();
        useStore.getState().redo();
      } else if (e.code === 'Space' && !typing && useStore.getState().view !== 'pads') {
        e.preventDefault();
        void togglePlay();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="app">
      <div className="logo"><Logo /></div>
      <header className="topbar">
        <Transport />
      </header>
      <nav className="nav" aria-label="Navigation">
        {NAV.map((n) => (
          <button key={n.id} className={view === n.id ? 'on' : ''} onClick={() => useStore.getState().setView(n.id)} aria-current={view === n.id ? 'page' : undefined}>
            <Icon name={n.icon} />
            {n.label}
          </button>
        ))}
      </nav>
      <main className="main" ref={mainRef}>
        {DEMO && (
          <div className="demo-banner">
            Démo web : les agents locaux, le séquenceur, le piano roll, les pads, le sampler (import de sons, digger) et le mixeur marchent ici. Exports, micro et agents Claude sont dans l’app Android et Windows.
          </div>
        )}
        <CurrentView view={view} />
      </main>
      {busy && view !== 'agents' && (
        <div className="busy" role="status">
          <span className="spinner" />
          {busyLabel}
          <button className="btn small" onClick={() => stopCrew()}>Arrêter</button>
        </div>
      )}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`} onClick={() => useStore.getState().dismissToast(t.id)}>
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}
