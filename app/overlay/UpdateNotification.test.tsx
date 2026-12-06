// @vitest-environment jsdom

import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppearanceSettings } from '../AppearanceSettings';
import UpdateNotification from './UpdateNotification';

const listeners = new Map<string, (event: { payload: never }) => void>();

vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async (name: string, callback: (event: { payload: never }) => void) => {
    listeners.set(name, callback);
    return () => listeners.delete(name);
  }),
}));
vi.mock('@tauri-apps/api/app', () => ({ getVersion: vi.fn(async () => '1.0.8') }));

function Example() {
  const [settingsOpen, setSettingsOpen] = useState(false);
  return (
    <>
      <button onClick={() => setSettingsOpen(true)}>Open settings</button>
      <button>Playback</button>
      {settingsOpen && <AppearanceSettings opacity={82} onOpacityChange={() => {}} onReset={() => {}} onClose={() => setSettingsOpen(false)} />}
      <UpdateNotification />
    </>
  );
}

describe('modal overlays', () => {
  let container: HTMLDivElement;
  let root: Root;
  let previousFocus: WeakMap<HTMLDialogElement, HTMLElement>;

  beforeEach(async () => {
    localStorage.clear();
    listeners.clear();
    previousFocus = new WeakMap();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
      previousFocus.set(this, document.activeElement as HTMLElement);
      this.setAttribute('open', '');
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
      this.removeAttribute('open');
      previousFocus.get(this)?.focus();
    });
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root.render(<Example />));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('opens settings modally and restores the gear focus on close and Escape', () => {
    const gear = container.querySelector('button')!;
    for (const escape of [false, true]) {
      gear.focus();
      act(() => gear.click());
      const dialog = container.querySelector<HTMLDialogElement>('dialog')!;
      expect(dialog.open).toBe(true);
      expect(document.activeElement?.getAttribute('aria-label')).toBe('Close settings');
      act(() => {
        if (escape) dialog.dispatchEvent(new Event('cancel', { bubbles: false, cancelable: true }));
        else (dialog.querySelector('[aria-label="Close settings"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('dialog')).toBeNull();
      expect(document.activeElement).toBe(gear);
    }
  });

  it('keeps focus in the notification across updates and returns to settings', () => {
    const gear = container.querySelector('button')!;
    gear.focus();
    act(() => gear.click());
    const settingsButton = container.querySelector<HTMLButtonElement>('[aria-label="Close settings"]')!;
    act(() => listeners.get('update-available')!({ payload: { version: '2', current_version: '1' } as never }));
    const notification = container.querySelector<HTMLDialogElement>('dialog[aria-label="Update notification"]')!;
    const dismiss = notification.querySelector<HTMLButtonElement>('button')!;
    expect(notification.open).toBe(true);
    expect(document.activeElement).toBe(dismiss);
    act(() => listeners.get('update-downloaded')!({ payload: { version: '2', current_version: '1' } as never }));
    expect(container.querySelector('dialog[aria-label="Update notification"]')).toBe(notification);
    expect(document.activeElement).toBe(dismiss);
    act(() => dismiss.click());
    expect(document.activeElement).toBe(settingsButton);
    act(() => settingsButton.click());
    expect(document.activeElement).toBe(gear);
  });

  it('restores playback focus when a notification is dismissed', () => {
    const playback = container.querySelectorAll('button')[1];
    playback.focus();
    act(() => listeners.get('update-error')!({ payload: 'Error' as never }));
    const notification = container.querySelector<HTMLDialogElement>('dialog[aria-label="Update notification"]')!;
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Dismiss update notification');
    act(() => notification.querySelector('button')!.click());
    expect(document.activeElement).toBe(playback);
  });

  it('restores focus after the success notification dismisses automatically', async () => {
    act(() => root.unmount());
    vi.useFakeTimers();
    localStorage.setItem('app-version', '1.0.7');
    root = createRoot(container);
    await act(async () => root.render(<Example />));
    const notification = container.querySelector<HTMLDialogElement>('dialog[aria-label="Update notification"]')!;
    expect(notification.open).toBe(true);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Dismiss update notification');
    act(() => vi.advanceTimersByTime(10000));
    expect(container.querySelector('dialog')).toBeNull();
    expect(document.activeElement).not.toBe(notification.querySelector('button'));
  });
});
