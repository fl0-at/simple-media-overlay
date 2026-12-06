// @vitest-environment jsdom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppearanceSettings, backgroundStyle, useAppearanceSettings } from './AppearanceSettings';

function Example({ windowName }: { windowName: 'main' | 'lyrics' }) {
  const { opacity, setOpacity, lineCount, setLineCount, reset } = useAppearanceSettings(windowName);
  return (
    <div style={{ backgroundColor: `rgba(8, 8, 8, ${opacity / 100})` }}>
      <span>Fully opaque content</span>
      <AppearanceSettings opacity={opacity} onOpacityChange={setOpacity} onClose={() => {}} onReset={reset} lineCount={windowName === 'lyrics' ? lineCount : undefined} onLineCountChange={setLineCount} />
    </div>
  );
}

describe('appearance settings', () => {
  let container: HTMLDivElement;
  let root: Root;

  function render(windowName: 'main' | 'lyrics') {
    act(() => root.render(<Example windowName={windowName} />));
  }

  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    HTMLDialogElement.prototype.showModal = vi.fn();
    HTMLDialogElement.prototype.close = vi.fn();
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('keeps defaults for each window and ignores malformed stored values', () => {
    localStorage.setItem('main-background-opacity', '101');
    localStorage.setItem('lyrics-line-count', '6');
    render('main');
    expect(container.querySelector('input')?.value).toBe('82');
    render('lyrics');
    expect(container.querySelector('select')?.value).toBe('5');
    expect(container.querySelector('input')?.value).toBe('82');
  });

  it('updates and persists background opacity separately without fading content', () => {
    render('main');
    const slider = container.querySelector('input')!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    act(() => {
      setValue.call(slider, '25');
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(localStorage.getItem('main-background-opacity')).toBe('25');
    expect(container.firstElementChild?.getAttribute('style')).toContain('0.25');
    expect(container.querySelector('span')?.style.opacity).toBe('');
    render('lyrics');
    expect(container.querySelector('input')?.value).toBe('82');
    render('main');
    expect(container.querySelector('input')?.value).toBe('25');
  });

  it('persists each supported lyric line count', () => {
    render('lyrics');
    const select = container.querySelector('select')!;
    for (const value of ['1', '2', '3', '4', '5']) {
      act(() => {
        select.value = value;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
      expect(localStorage.getItem('lyrics-line-count')).toBe(value);
      expect(select.value).toBe(value);
    }
  });

  it('resets only the current window and persists defaults', () => {
    localStorage.setItem('main-background-opacity', '12');
    localStorage.setItem('lyrics-background-opacity', '34');
    localStorage.setItem('lyrics-line-count', '2');
    render('main');
    act(() => container.querySelector('button')!.click());
    expect(localStorage.getItem('main-background-opacity')).toBe('82');
    expect(localStorage.getItem('lyrics-background-opacity')).toBe('34');
    expect(localStorage.getItem('lyrics-line-count')).toBe('2');
    render('lyrics');
    act(() => container.querySelector('button')!.click());
    expect(container.querySelector('input')?.value).toBe('82');
    expect(container.querySelector('select')?.value).toBe('5');
    expect(localStorage.getItem('lyrics-background-opacity')).toBe('82');
    expect(localStorage.getItem('lyrics-line-count')).toBe('5');
  });

  it('uses the same background color and blur at the same opacity', () => {
    expect(backgroundStyle(82)).toEqual({
      background: 'rgba(8,8,8,0.82)',
      backdropFilter: 'blur(18px)',
      WebkitBackdropFilter: 'blur(18px)',
    });
    expect(backgroundStyle(0).backdropFilter).toBe('blur(0px)');
  });

  it('still changes settings when storage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('unavailable'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('unavailable'); });
    render('lyrics');
    const select = container.querySelector('select')!;
    act(() => {
      select.value = '1';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(select.value).toBe('1');
    act(() => container.querySelector('button')!.click());
    expect(select.value).toBe('5');
  });
});
