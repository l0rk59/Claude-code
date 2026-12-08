import { useState } from 'react';
import Anthropic from '@anthropic-ai/sdk';
import { CLAUDE_MODELS, modelInfo, type Effort } from '../../agents/claude/models';
import { describeApiError } from '../../agents/claude/crew';
import { useStore } from '../../state/store';
import { openExternal, platform } from '../../platform';
import { Icon } from '../Icon';

const EFFORTS: Array<{ id: Effort; label: string }> = [
  { id: 'low', label: 'Rapide' },
  { id: 'medium', label: 'Moyen' },
  { id: 'high', label: 'Élevé' },
  { id: 'xhigh', label: 'Très élevé' },
  { id: 'max', label: 'Maximum' },
];

export function SettingsView() {
  const s = useStore((st) => st.settings);
  const set = useStore.getState().setSettings;
  const [show, setShow] = useState(false);
  const [testing, setTesting] = useState(false);

  const test = async () => {
    setTesting(true);
    try {
      const client = new Anthropic({ apiKey: s.apiKey, dangerouslyAllowBrowser: true, maxRetries: 1 });
      const m = await client.models.retrieve(s.model);
      useStore.getState().toast(`Clé valide : ${m.display_name ?? m.id} est disponible.`);
    } catch (e) {
      useStore.getState().toast(describeApiError(e), 'error');
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="view">
      <div className="grid2">
        <div className="card col" style={{ gap: 12 }}>
          <h3>Agents Claude</h3>
          <p className="small muted">
            Sans clé, l’équipe locale fait tout sur l’appareil. Avec ta clé d’API Anthropic, Maestro et ses spécialistes Claude comprennent n’importe quelle demande, écrivent eux-mêmes les notes et délèguent entre eux. L’utilisation est facturée sur ton compte Anthropic.
          </p>
          <div className="field">
            <label>Clé d’API Anthropic</label>
            <div className="row">
              <input className="input grow" type={show ? 'text' : 'password'} value={s.apiKey} placeholder="sk-ant-…" onChange={(e) => set({ apiKey: e.target.value.trim() })} autoComplete="off" spellCheck={false} />
              <button className="btn icon small" onClick={() => setShow(!show)} aria-label={show ? 'Masquer' : 'Afficher'}><Icon name="key" /></button>
            </div>
            <p className="tiny muted">Elle reste sur cet appareil (stockage local de l’app) et n’est envoyée qu’à l’API d’Anthropic.</p>
          </div>
          <div className="row wrap">
            <button className="btn small" disabled={!s.apiKey || testing} onClick={() => void test()}>{testing ? <span className="spinner" /> : <Icon name="bolt" />} Tester la clé</button>
            <button className="btn small ghost" onClick={() => openExternal('https://console.anthropic.com/settings/keys')}>Créer une clé (console Anthropic)</button>
          </div>
          <div className="field">
            <label>Mode par défaut</label>
            <div className="seg">
              <button className={s.agentMode === 'local' ? 'on' : ''} onClick={() => set({ agentMode: 'local' })}>Agents locaux</button>
              <button className={s.agentMode === 'claude' ? 'on' : ''} onClick={() => set({ agentMode: 'claude' })}>Claude</button>
            </div>
          </div>
          <div className="field">
            <label>Modèle de Maestro (producteur)</label>
            <select value={s.model} onChange={(e) => set({ model: e.target.value })}>
              {CLAUDE_MODELS.map((m) => <option key={m.id} value={m.id}>{m.label} — {m.input} $ / {m.output} $ par million de jetons</option>)}
            </select>
            <p className="tiny muted">{modelInfo(s.model).note}</p>
          </div>
          <div className="field">
            <label>Modèle des spécialistes</label>
            <select value={s.specialistModel} onChange={(e) => set({ specialistModel: e.target.value })}>
              {CLAUDE_MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
          </div>
          <div className="row wrap" style={{ gap: 14 }}>
            <div className="field">
              <label>Réflexion de Maestro</label>
              <select value={s.effort} onChange={(e) => set({ effort: e.target.value as Effort })}>
                {EFFORTS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Réflexion des spécialistes</label>
              <select value={s.specialistEffort} onChange={(e) => set({ specialistEffort: e.target.value as Effort })}>
                {EFFORTS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Tours max</label>
              <input className="input" type="number" min={5} max={120} value={s.maxTurns} onChange={(e) => set({ maxTurns: Math.max(5, Math.min(120, +e.target.value || 40)) })} style={{ width: 90 }} />
            </div>
          </div>
        </div>

        <div className="card col" style={{ gap: 12 }}>
          <h3>Préférences</h3>
          <div className="row wrap">
            <button className={`chip ${s.metronome ? 'on' : ''}`} onClick={() => set({ metronome: !s.metronome })}>Métronome</button>
            <button className={`chip ${s.frenchNotes ? 'on' : ''}`} onClick={() => set({ frenchNotes: !s.frenchNotes })}>Notes en Do Ré Mi</button>
          </div>
          <div className="sep" />
          <h3>À propos</h3>
          <p className="small muted">
            BeatCrew 1.0 · {platform.name()} · moteur audio Web Audio, sons de batterie et disques samplés générés par l’app (libres de droits). Projets enregistrés automatiquement sur l’appareil.
          </p>
          <p className="small muted">Raccourcis : espace = lecture, Ctrl+Z / Ctrl+Y = annuler / rétablir, touches 1-4, A-R, Q-F, W-V = pads.</p>
        </div>
      </div>
    </div>
  );
}
