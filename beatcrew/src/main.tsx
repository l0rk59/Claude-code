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

// a small handle for automated checks and debugging from the console
(window as unknown as Record<string, unknown>).__beatcrew = { useStore, engine, renderProject, samples, generateBeat, askCrew };

void boot().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
