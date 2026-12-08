import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './ui/styles.css';
import { App } from './ui/App';
import { boot } from './state/session';
import { useStore } from './state/store';
import { engine } from './audio/engine/engine';
import { renderProject } from './audio/engine/render';
import { samples } from './audio/samples';
import { generateBeat, askCrew } from './state/session';
import { detectKey, estimateBpm, measureLoudness } from './audio/dsp/analysis';

// Browsers and the Android WebView only let audio start inside a user
// gesture: the first touch anywhere creates and resumes the audio context,
// so playback started later (after the agents finish) is heard.
const unlock = () => {
  void engine.ensure().then((ctx) => {
    if (ctx.state === 'running') {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    }
  });
};
window.addEventListener('pointerdown', unlock, true);
window.addEventListener('keydown', unlock, true);

// a small handle for automated checks and debugging from the console
(window as unknown as Record<string, unknown>).__beatcrew = { useStore, engine, renderProject, samples, generateBeat, askCrew, analysis: { detectKey, estimateBpm, measureLoudness } };

void boot().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
