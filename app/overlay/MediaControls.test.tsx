// @vitest-environment jsdom

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { MediaControls } from './MediaControls';

describe('MediaControls drag targets', () => {
  it('allows dragging empty row space while keeping buttons interactive', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const container = document.createElement('div');
    const root = createRoot(container);
    const render = (sourceAppId: string) => act(() => root.render(
      <MediaControls
        isPlaying={false} isShuffle={false} repeatMode="none" sourceAppId={sourceAppId}
        onPlayPause={() => {}} onPrevious={() => {}} onNext={() => {}} onShuffle={() => {}} onRepeat={() => {}}
      />,
    ));

    try {
      render('chrome');
      const row = container.firstElementChild!;
      expect(row.closest('[data-no-drag]')).toBeNull();
      expect(row.querySelector('#repeat-button')).toBeNull();
      expect(row.querySelector('#shuffle-button')).toBeNull();
      expect(row.querySelectorAll('button[data-no-drag]')).toHaveLength(3);

      render('spotify');
      expect(row.querySelectorAll('button[data-no-drag]')).toHaveLength(5);
      expect(row.querySelector('#repeat-button[data-no-drag]')).not.toBeNull();
      expect(row.querySelector('#shuffle-button[data-no-drag]')).not.toBeNull();
    } finally {
      act(() => root.unmount());
      vi.unstubAllGlobals();
    }
  });
});
