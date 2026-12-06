// @vitest-environment jsdom

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppearanceSettings, useAppearanceSettings } from './AppearanceSettings';

function Example({ windowName }: { windowName: 'main' | 'lyrics' }) {
  const { opacity, setOpacity, lineCount, setLineCount } = useAppearanceSettings(windowName);
  return (
    <div style={{ backgroundColor: `rgba(8, 8, 8, ${opacity / 100})` }}>
      <span>Fully opaque content</span>
      <AppearanceSettings opacity={opacity} onOpacityChange={setOpacity} onClose={() => {}} lineCount={lineCount} onLineCountChange={setLineCount} />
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
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('keeps defaults for each window and ignores malformed stored values', () => {
    localStorage.setItem('main-background-opacity', '101');
    localStorage.setItem('lyrics-line-count', '2');
    render('main');
    expect(container.querySelector('input')?.value).toBe('82');
    expect(container.querySelector('select')?.value).toBe('5');
    render('lyrics');
    expect(container.querySelector('input')?.value).toBe('86');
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
    expect(container.querySelector('input')?.value).toBe('86');
    render('main');
    expect(container.querySelector('input')?.value).toBe('25');
  });

  it('persists the selected lyric line count', () => {
    render('lyrics');
    const select = container.querySelector('select')!;
    act(() => {
      select.value = '3';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(localStorage.getItem('lyrics-line-count')).toBe('3');
    expect(select.value).toBe('3');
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
  });
});
