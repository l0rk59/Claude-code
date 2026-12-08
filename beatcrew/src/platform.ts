// What differs between Android (Capacitor), Windows / Linux (Electron) and
// a plain browser: mostly how files are saved.

import { Capacitor } from '@capacitor/core';

interface NativeBridge {
  saveFile(name: string, data: Uint8Array): Promise<string | null>;
  openExternal(url: string): Promise<void>;
  platform: string;
}

declare global {
  interface Window {
    beatcrewNative?: NativeBridge;
  }
}

/** Web demo build (published as a Claude artifact): no downloads, no network, no microphone. */
export const DEMO = import.meta.env.VITE_DEMO === '1';

/** confirm() is refused inside sandboxed frames: the demo asks nothing. */
export function confirmAction(message: string): boolean {
  if (DEMO) return true;
  try {
    return window.confirm(message);
  } catch {
    return true;
  }
}

export const platform = {
  isElectron: typeof window !== 'undefined' && !!window.beatcrewNative,
  isAndroid: Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android',
  isNative: Capacitor.isNativePlatform(),
  name(): string {
    if (window.beatcrewNative) return window.beatcrewNative.platform === 'win32' ? 'Windows' : window.beatcrewNative.platform;
    if (Capacitor.isNativePlatform()) return Capacitor.getPlatform();
    return 'web';
  },
};

function toBase64(bytes: Uint8Array): string {
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(s);
}

/**
 * Saves a file where the user can find it. Returns a short description of
 * where it went (or null if cancelled).
 */
export async function saveFile(name: string, data: Uint8Array, mime: string): Promise<string | null> {
  if (DEMO) throw new Error('Les exports se font dans l’app Android ou Windows : cette démo web ne peut pas télécharger de fichiers.');
  if (window.beatcrewNative) {
    return window.beatcrewNative.saveFile(name, data);
  }
  if (Capacitor.isNativePlatform()) {
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const { Share } = await import('@capacitor/share');
    const written = await Filesystem.writeFile({ path: name, data: toBase64(data), directory: Directory.Cache, recursive: true });
    try {
      await Share.share({ title: name, files: [written.uri], dialogTitle: 'Enregistrer ou envoyer' });
    } catch {
      // the user closed the share sheet: the file stays in the app cache
    }
    return 'partagé';
  }
  const blob = new Blob([data as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'téléchargé';
}

export function pickFile(accept: string, multiple = false): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.style.display = 'none';
    input.onchange = () => {
      resolve(input.files ? [...input.files] : []);
      input.remove();
    };
    document.body.appendChild(input);
    input.click();
  });
}

export function openExternal(url: string): void {
  if (window.beatcrewNative) void window.beatcrewNative.openExternal(url);
  else window.open(url, '_blank', 'noopener');
}
