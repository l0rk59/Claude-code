import { useEffect, useState } from 'react';
import { GENRES } from '../../agents/genres';
import { keyLabel } from '../../core/theory';
import { songSteps } from '../../core/project';
import { useStore } from '../../state/store';
import { db, type ProjectInfo } from '../../state/db';
import { exportMidi, exportProjectFile, exportStems, exportWav, importAudio } from '../../state/files';
import { importProject, newEmptyProject, openStoredProject, saveNow } from '../../state/session';
import { pickFile, platform, confirmAction } from '../../platform';
import { Icon } from '../Icon';

export function ProjectView() {
  const project = useStore((s) => s.project);
  const playMode = useStore((s) => s.playMode);
  const patternId = useStore((s) => s.patternId);
  const [list, setList] = useState<ProjectInfo[]>([]);
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const toast = useStore.getState().toast;

  const refresh = () => {
    if (db.available()) void db.listProjects().then(setList).catch(() => setList([]));
  };
  useEffect(refresh, [project.id]);

  const run = async (label: string, fn: () => Promise<string | null | void>) => {
    setBusy(label);
    try {
      const where = await fn();
      if (where) toast(`Fichier ${where}.`);
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy('');
      setProgress(null);
    }
  };

  const seconds = Math.round((songSteps(project) / 4) * (60 / project.bpm));
  const genre = GENRES.find((g) => g.id === project.genre);

  return (
    <div className="view">
      <div className="grid2">
        <div className="card col">
          <h3>Ce projet</h3>
          <input className="input" value={project.name} onChange={(e) => useStore.getState().update((p) => { p.name = e.target.value; }, { coalesce: 'pname' })} aria-label="Nom du projet" />
          <dl className="kv">
            <dt>Style</dt><dd>{genre?.name ?? 'libre'}{project.mood ? ` · ${project.mood}` : ''}</dd>
            {project.crew?.vision && <><dt>Direction</dt><dd>{project.crew.vision.lane} · {project.crew.vision.color.join(', ')}</dd></>}
            <dt>Tempo</dt><dd>{project.bpm} BPM · swing {project.swing}{project.swingUnit === 2 ? ' (croches)' : ''}</dd>
            <dt>Tonalité</dt><dd>{keyLabel(project.key)}</dd>
            <dt>Pistes</dt><dd>{project.tracks.length} · {project.patterns.length} patterns · {project.sections.length} sections</dd>
            <dt>Durée</dt><dd>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</dd>
            {project.crew?.review && <><dt>Écoute</dt><dd>{Object.entries(project.crew.review).map(([k, v]) => `${k} ${v}`).join(' · ')}</dd></>}
          </dl>
          {project.crew?.vision && <p className="small muted">Signature : {project.crew.vision.signature}.</p>}
          <div className="row wrap">
            <button className="btn small" onClick={() => void run('Nouveau projet…', async () => { await saveNow(); await newEmptyProject(); })}><Icon name="plus" /> Nouveau projet vide</button>
          </div>
        </div>

        <div className="card col">
          <h3>Exporter</h3>
          <p className="small muted">Le rendu se fait sur l’appareil{platform.isAndroid ? ', puis Android propose de l’enregistrer ou de l’envoyer' : ''}.</p>
          <div className="row wrap">
            <button className="btn small primary" disabled={!!busy} onClick={() => void run('Rendu du morceau…', () => exportWav(project, 'song'))}><Icon name="download" /> WAV du morceau</button>
            <button className="btn small" disabled={!!busy} onClick={() => void run('Rendu de la boucle…', () => exportWav(project, 'pattern', patternId))}><Icon name="download" /> WAV de la boucle</button>
            <button className="btn small" disabled={!!busy} onClick={() => void run('Rendu des stems…', () => exportStems(project, playMode, patternId, (d, t) => setProgress(t ? d / t : 0)))}><Icon name="layers" /> Stems (ZIP)</button>
            <button className="btn small" disabled={!!busy} onClick={() => void run('MIDI…', () => exportMidi(project, playMode, patternId))}><Icon name="piano" /> MIDI</button>
            <button className="btn small" disabled={!!busy} onClick={() => void run('Projet…', () => exportProjectFile(project))}><Icon name="folder" /> Fichier projet (.beatcrew)</button>
          </div>
          {busy && (
            <div className="col">
              <div className="row small"><span className="spinner" /> {busy}</div>
              {progress !== null && <div className="progress"><i style={{ width: `${Math.round(progress * 100)}%` }} /></div>}
            </div>
          )}
          <p className="tiny muted">Stems et MIDI suivent le mode de lecture choisi en haut ({playMode === 'song' ? 'morceau' : 'pattern'}).</p>
        </div>

        <div className="card col">
          <h3>Importer</h3>
          <div className="row wrap">
            <button className="btn small" onClick={() => void pickFile('.beatcrew,application/zip').then((f) => f[0] && run('Ouverture…', async () => {
              await saveNow();
              await importProject(new Uint8Array(await f[0].arrayBuffer()));
              useStore.getState().toast('Projet ouvert.');
            }))}>
              <Icon name="upload" /> Ouvrir un .beatcrew
            </button>
            <button className="btn small" onClick={() => void pickFile('audio/*,.wav,.mp3,.ogg,.flac,.m4a', true).then((f) => void (f.length > 0 && run('Import…', async () => {
              const m = await importAudio(f);
              useStore.getState().toast(`${m.length} son${m.length > 1 ? 's' : ''} ajouté${m.length > 1 ? 's' : ''} au sampler.`);
            })))}>
              <Icon name="wave" /> Importer des sons
            </button>
          </div>
        </div>
      </div>

      <div className="card col">
        <div className="row">
          <h3 className="grow">Mes projets</h3>
          <span className="small muted">enregistrés automatiquement sur cet appareil</span>
        </div>
        {list.length === 0 && <div className="empty small">Aucun projet enregistré pour l’instant.</div>}
        {list.map((p) => (
          <div key={p.id} className="lib-item" style={{ cursor: 'default' }}>
            <Icon name="folder" size={18} />
            <div className="meta">
              <b>{p.name}{p.id === project.id ? ' (ouvert)' : ''}</b>
              <span className="tiny muted">{GENRES.find((g) => g.id === p.genre)?.name ?? 'libre'} · {Math.round(p.bpm)} BPM · {new Date(p.updatedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</span>
            </div>
            {p.id !== project.id && (
              <>
                <button className="btn small" onClick={() => void run('Ouverture…', async () => { await openStoredProject(p.id); })}>Ouvrir</button>
                <button className="btn icon small danger" aria-label="Supprimer" onClick={() => {
                  if (confirmAction(`Supprimer « ${p.name} » ?`)) void db.deleteProject(p.id).then(refresh);
                }}><Icon name="trash" /></button>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
