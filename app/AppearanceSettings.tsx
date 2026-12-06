'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { Modal } from './Modal';

const fallbackValues = new Map<string, number>();
const unavailableKeys = new Set<string>();
const settingsEvent = 'overlay-settings-changed';

function readSetting(key: string, defaultValue: number, allowed: (value: number) => boolean) {
  try {
    if (unavailableKeys.has(key)) return fallbackValues.get(key) ?? defaultValue;
    const stored = localStorage.getItem(key);
    if (stored === null || stored.trim() === '') return defaultValue;
    const value = Number(stored);
    return allowed(value) ? value : defaultValue;
  } catch {
    return fallbackValues.get(key) ?? defaultValue;
  }
}

function useNumberSetting(key: string, defaultValue: number, allowed: (value: number) => boolean) {
  const subscribe = useCallback((notify: () => void) => {
    window.addEventListener('storage', notify);
    window.addEventListener(settingsEvent, notify);
    return () => {
      window.removeEventListener('storage', notify);
      window.removeEventListener(settingsEvent, notify);
    };
  }, []);
  const getSnapshot = useCallback(() => readSetting(key, defaultValue, allowed), [key, defaultValue, allowed]);
  const value = useSyncExternalStore(subscribe, getSnapshot, () => defaultValue);

  const setValue = (next: number) => {
    if (!allowed(next)) return;
    fallbackValues.set(key, next);
    try {
      localStorage.setItem(key, String(next));
      unavailableKeys.delete(key);
    } catch {
      unavailableKeys.add(key);
    }
    window.dispatchEvent(new Event(settingsEvent));
  };
  return [value, setValue] as const;
}

const validOpacity = (value: number) => Number.isInteger(value) && value >= 0 && value <= 100;
const validLineCount = (value: number) => Number.isInteger(value) && value >= 1 && value <= 5;
const defaultOpacity = 82;
const defaultLineCount = 5;

export function backgroundStyle(opacity: number) {
  const blur = `blur(${18 * opacity / defaultOpacity}px)`;
  return {
    background: `rgba(8,8,8,${opacity / 100})`,
    backdropFilter: blur,
    WebkitBackdropFilter: blur,
  };
}

export function useAppearanceSettings(windowName: 'main' | 'lyrics') {
  const [opacity, setOpacity] = useNumberSetting(
    `${windowName}-background-opacity`, defaultOpacity, validOpacity,
  );
  const [lineCount, setLineCount] = useNumberSetting('lyrics-line-count', defaultLineCount, validLineCount);
  const reset = () => {
    setOpacity(defaultOpacity);
    if (windowName === 'lyrics') setLineCount(defaultLineCount);
  };
  return { opacity, setOpacity, lineCount, setLineCount, reset };
}

interface AppearanceSettingsProps {
  opacity: number;
  onOpacityChange: (value: number) => void;
  onClose: () => void;
  onReset: () => void;
  lineCount?: number;
  onLineCountChange?: (value: number) => void;
}

export function AppearanceSettings({ opacity, onOpacityChange, onClose, onReset, lineCount, onLineCountChange }: AppearanceSettingsProps) {
  return (
    <Modal className="fixed inset-2 m-0 h-[calc(100%-1rem)] w-[calc(100%-1rem)] max-h-none max-w-none rounded-md bg-neutral-900/95 px-3 py-2 text-white backdrop:bg-transparent" label="Appearance settings" onClose={onClose}>
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Appearance</h2>
        <div className="flex items-center gap-2">
          <button type="button" onClick={onReset} className="rounded px-2 py-1 text-sm hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white">Reset to default</button>
          <button type="button" data-initial-focus onClick={onClose} className="rounded px-2 py-1 text-sm hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white" aria-label="Close settings">Done</button>
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <span className="whitespace-nowrap">Background opacity</span>
        <input
          type="range" min="0" max="100" step="1" value={opacity}
          onChange={(event) => onOpacityChange(Number(event.target.value))}
          className="min-w-0 flex-1 accent-white"
        />
        <span className="w-10 text-right">{opacity}%</span>
      </label>
      {lineCount !== undefined && onLineCountChange && (
        <label className="mt-3 flex items-center justify-between gap-2 text-sm">
          Visible lyric lines
          <select value={lineCount} onChange={(event) => onLineCountChange(Number(event.target.value))} className="rounded bg-neutral-700 px-2 py-1 text-white">
            <option value={1}>1</option>
            <option value={2}>2</option>
            <option value={3}>3</option>
            <option value={4}>4</option>
            <option value={5}>5</option>
          </select>
        </label>
      )}
    </Modal>
  );
}
