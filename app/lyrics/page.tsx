'use client';

import { invoke } from '@tauri-apps/api/core';
import { listen, emit } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useEffect, useState, MouseEvent, useRef } from 'react';
import type { CSSProperties } from 'react';
import { WindowControls } from '../WindowControls';
import { AppearanceSettings, useAppearanceSettings } from '../AppearanceSettings';
import { getLyricsErrorDisplay, getRetrySecondsRemaining } from './errors';
import { getVisibleLineRange } from './visibleLines';

interface LyricsData {
  plainLyrics: string | null;
  syncedLyrics: string | null;
  instrumental: boolean;
}

interface LyricsLine {
  timestamp: number; // milliseconds
  text: string;
}

interface MediaUpdatePayload {
  title: string;
  artist: string;
  albumTitle?: string | null;
  durationMs?: number | null;
  positionMs?: number | null;
}

// Add CSS keyframe animations
const styles = `
  @keyframes lyric-activate {
    0% {
      opacity: 0.3;
      transform: scale(1) translateY(0);
    }
    50% {
      opacity: 0.7;
      transform: scale(1.04) translateY(-0.5px);
    }
    100% {
      opacity: 1;
      transform: scale(1.08) translateY(-1px);
    }
  }

  @keyframes lyric-deactivate {
    0% {
      opacity: 1;
      transform: scale(1.08) translateY(-1px);
    }
    100% {
      opacity: 0.3;
      transform: scale(1) translateY(0);
    }
  }

  .lyric-line-active {
    animation: lyric-activate 0.4s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
  }

  .lyric-line-inactive {
    opacity: 0.3;
    transform: scale(1) translateY(0);
  }

  .lyric-line-deactivated {
    animation: lyric-deactivate 0.35s cubic-bezier(0.4, 0, 0.2, 1) forwards;
  }
  
}
`;

export default function LyricsPage() {
  const [lyrics, setLyrics] = useState<LyricsData | null>(null);
  const [parsedLyrics, setParsedLyrics] = useState<LyricsLine[]>([]);
  const [currentPosition, setCurrentPosition] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const [retryAt, setRetryAt] = useState(0);
  const [retrySecondsRemaining, setRetrySecondsRemaining] = useState(0);
  const [pinned, setPinned] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { opacity, setOpacity, lineCount, setLineCount } = useAppearanceSettings('lyrics');
  const dragRegionProps = pinned ? {} : { 'data-tauri-drag-region': '' };
  
  // Centralized ripple state for all overlay ripples
  const [ripples, setRipples] = useState<Array<{ id: number; x: number; y: number; size: number }>>([]);
  
  const overlayRef = useRef<HTMLDivElement>(null);
  const currentWindowRef = useRef<ReturnType<typeof getCurrentWindow> | null>(null);
  const noLyricsTimeoutRef = useRef<number | null>(null);
  const fetchRequestIdRef = useRef(0);
  const closingRef = useRef(false);

  useEffect(() => {
    if (!retryAt) return;
    const timer = window.setInterval(() => {
      const remaining = getRetrySecondsRemaining(retryAt);
      setRetrySecondsRemaining(remaining);
      if (remaining === 0) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [retryAt]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      currentWindowRef.current = getCurrentWindow();
      currentWindowRef.current.show()
        .then(() => currentWindowRef.current?.setFocus())
        .catch((e: unknown) => {
          console.error('lyrics window show/focus failed', e);
        });
    } catch {
      currentWindowRef.current = null;
    }
  }, []);

  // Clear any pending "no lyrics" timeout when component unmounts
  useEffect(() => {
    return () => {
      if (noLyricsTimeoutRef.current) {
        clearTimeout(noLyricsTimeoutRef.current);
        noLyricsTimeoutRef.current = null;
      }
    };
  }, []);
  const [lastFetchParams, setLastFetchParams] = useState<{ title: string; artist: string; album?: string | null; duration?: number | null } | null>(null);

  // Parse LRC format synced lyrics
  const parseSyncedLyrics = (syncedLyrics: string): LyricsLine[] => {
    const lines: LyricsLine[] = [];
    const lrcRegex = /\[(\d{2}):(\d{2})\.(\d{2,3})\](.*)/g;

    let match;
    while ((match = lrcRegex.exec(syncedLyrics)) !== null) {
      const minutes = parseInt(match[1], 10);
      const seconds = parseInt(match[2], 10);
      const centiseconds = match[3].length === 2 ? parseInt(match[3], 10) : parseInt(match[3], 10) / 10;
      const timestamp = (minutes * 60 + seconds) * 1000 + centiseconds * 10;
      const text = match[4].trim();

      lines.push({ timestamp, text });
    }

    return lines.sort((a, b) => a.timestamp - b.timestamp);
  };

  const handleClose = async () => {
    // Stop focus/visibility handlers from issuing IPC calls while the webview is torn down.
    closingRef.current = true;
    await emit('lyrics-window-closed');
    if (currentWindowRef.current) {
      await currentWindowRef.current.close();
    } else {
      const win = await getCurrentWindow();
      await win.close();
    }
  };

  const fetchLyrics = async (title: string, artist: string, albumTitle?: string | null, durationMs?: number | null) => {
    const requestId = ++fetchRequestIdRef.current;

    // Early return if title or artist is missing — debounce to avoid flicker
    if (!title.trim() || !artist.trim()) {
      setCanRetry(false);
      setRetryAt(0);
      setRetrySecondsRemaining(0);
      if (noLyricsTimeoutRef.current) {
        clearTimeout(noLyricsTimeoutRef.current);
        noLyricsTimeoutRef.current = null;
      }
      noLyricsTimeoutRef.current = window.setTimeout(() => {
        if (requestId !== fetchRequestIdRef.current) return;
        setLoading(false);
        setError('No lyrics available');
        setCanRetry(false);
        setLyrics(null);
        setParsedLyrics([]);
        noLyricsTimeoutRef.current = null;
      }, 500);

      return;
    }

    // Cancel any pending "no lyrics" timeout when we have valid metadata
    if (noLyricsTimeoutRef.current) {
      clearTimeout(noLyricsTimeoutRef.current);
      noLyricsTimeoutRef.current = null;
    }

    setLoading(true);
    setError(null);
    setCanRetry(false);
    setRetryAt(0);
    setRetrySecondsRemaining(0);

    try {
      const result = await invoke<LyricsData>('fetch_lyrics', {
        trackName: title,
        artistName: artist,
        albumName: albumTitle,
        durationMs,
      });

      if (requestId !== fetchRequestIdRef.current) return;

      setLyrics(result);

      if (result.syncedLyrics) {
        setParsedLyrics(parseSyncedLyrics(result.syncedLyrics));
      } else {
        setParsedLyrics([]);
      }
    } catch (e) {
      if (requestId !== fetchRequestIdRef.current) return;

      console.warn('Lyrics fetch failed:', e);
      const display = getLyricsErrorDisplay(e);
      setError(display.message);
      setCanRetry(display.canRetry);
      setRetryAt(display.retryAfterSeconds > 0 ? Date.now() + display.retryAfterSeconds * 1000 : 0);
      setRetrySecondsRemaining(display.retryAfterSeconds);

      setLyrics(null);
      setParsedLyrics([]);
    } finally {
      if (requestId === fetchRequestIdRef.current) {
        setLoading(false);
      }
    }
  };

  const handleRetry = () => {
    if (lastFetchParams && canRetry && !loading && getRetrySecondsRemaining(retryAt) === 0) {
      fetchLyrics(
        lastFetchParams.title,
        lastFetchParams.artist,
        lastFetchParams.album,
        lastFetchParams.duration
      );
    }
  };

  const triggerRipple = (e: MouseEvent<HTMLButtonElement>) => {
    if (!overlayRef.current) return;
    const buttonRect = e.currentTarget.getBoundingClientRect();
    const overlayRect = overlayRef.current.getBoundingClientRect();
    const size = Math.max(buttonRect.width, buttonRect.height);
    // Calculate center of button relative to overlay
    const x = (buttonRect.left + buttonRect.width / 2) - overlayRect.left;
    const y = (buttonRect.top + buttonRect.height / 2) - overlayRect.top;
    const ripple = {
      id: Date.now() + Math.random(),
      x,
      y,
      size,
    };
    setRipples((prev) => [...prev, ripple]);
  };

  const handlePinPress = (e: MouseEvent<HTMLButtonElement>) => {
    triggerRipple(e);
  };

  const handlePinToggle = async (_e: MouseEvent<HTMLButtonElement>) => {
    setPinned(!pinned);
  };

  const handleWindowDragStart = (e: React.MouseEvent<HTMLElement>) => {
    if (pinned || e.button !== 0) {
      return;
    }

    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, textarea, select, [data-no-drag]')) {
      return;
    }

    if (currentWindowRef.current) {
      currentWindowRef.current.startDragging().catch((error: unknown) => {
        console.error('lyrics startDragging failed', error);
      });
    } else {
      try {
        getCurrentWindow().startDragging().catch((error: unknown) => {
          console.error('lyrics startDragging failed', error);
        });
      } catch (e: unknown) {
        console.error('lyrics startDragging failed', e);
      }
    }
  };


  // Handle context menu prevention
  useEffect(() => {
    (async () => {
      const win = currentWindowRef.current ?? getCurrentWindow();
      try {
        invoke('configure_window_menu', { window: win });
      } catch {
        // ignore
      }
    })();
  }, []);

  // Always prevent webview context menu (native Windows menu with Move/Close will show instead)
  useEffect(() => {
    const handleContextMenu = async (e: Event) => {
      // Always prevent webview menu
      e.preventDefault();
      // When pinned, also prevent native menu via the custom window procedure
      if (pinned) {
        return false;
      }
    };

    document.addEventListener('contextmenu', handleContextMenu);
    return () => document.removeEventListener('contextmenu', handleContextMenu);
  }, [pinned]);

  useEffect(() => {
    let unlistenMedia: (() => void) | null = null;
    let unlistenPosition: (() => void) | null = null;
    let currentTrackKey = '';

    const setupListeners = async () => {
      // Listen for media changes to refetch lyrics
      unlistenMedia = await listen<MediaUpdatePayload>('media-updated', async (event) => {
        const { title, artist, albumTitle, durationMs } = event.payload;
        const trackKey = `${artist}|${title}`;

        // Only fetch if the track actually changed
        if (trackKey === currentTrackKey) {
          return;
        }

        currentTrackKey = trackKey;

        // Immediately show loading while metadata/lyrics settle and clear any pending "no lyrics" timeout
        setLoading(true);
        setError(null);
        if (noLyricsTimeoutRef.current) {
          clearTimeout(noLyricsTimeoutRef.current);
          noLyricsTimeoutRef.current = null;
        }

        setLastFetchParams({ title, artist, album: albumTitle, duration: durationMs });
        await fetchLyrics(title, artist, albumTitle, durationMs);
      });

      // Listen for position updates
      unlistenPosition = await listen<{ positionMs: number }>('playback-position', (event) => {
        setCurrentPosition(event.payload.positionMs);
      });

      // Request initial media info
      try {
        await invoke('refresh_media_snapshot');
      } catch (e) {
        console.error('Failed to refresh media snapshot:', e);
      }
    };

    setupListeners();

    return () => {
      if (unlistenMedia) unlistenMedia();
      if (unlistenPosition) unlistenPosition();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const window = currentWindowRef.current ?? getCurrentWindow();
    let unlistenFocusChanged: (() => void) | undefined;

    window.setAlwaysOnTop(true).catch((e: unknown) => {
      console.error('lyrics setAlwaysOnTop failed', e);
    });

    window.setShadow(false).catch(() => {
      // Unsupported on Linux; ignore.
    });

    const reassertTopmost = () => {
      if (closingRef.current || document.visibilityState !== 'visible') {
        return;
      }
      window.setAlwaysOnTop(true).catch(() => {
        // Best effort on Linux window managers.
      });
    };

    window.onFocusChanged(({ payload: focused }: { payload: boolean }) => {
      if (!focused) {
        reassertTopmost();
      }
    }).then((unlisten) => {
      unlistenFocusChanged = unlisten;
    }).catch(() => {
      // Ignore if unavailable.
    });

    document.addEventListener('visibilitychange', reassertTopmost);

    return () => {
      document.removeEventListener('visibilitychange', reassertTopmost);
      unlistenFocusChanged?.();
    };
  }, []);

  const renderLyrics = () => {
    if (loading) {
      return (
        <div className="flex flex-col justify-center h-full px-6 space-y-1.5">
          <div className="h-4 bg-white/10 rounded animate-pulse mx-auto w-2/4"></div>
          <div className="h-4 bg-white/10 rounded animate-pulse mx-auto w-3/4"></div>
          <div className="h-5 bg-white/20 rounded animate-pulse mx-auto w-5/6"></div>
          <div className="h-4 bg-white/10 rounded animate-pulse mx-auto w-3/4"></div>
          <div className="h-4 bg-white/10 rounded animate-pulse mx-auto w-2/4"></div>
        </div>
      );
    }

    if (error) {
      return (
        <div className="flex flex-col items-center justify-center h-full text-white/60 px-4 text-center space-y-3">
          <p className="text-base">{error}</p>
          {canRetry && (
            <button
              onClick={handleRetry}
              disabled={retrySecondsRemaining > 0}
              className="px-4 py-2 bg-white/10 hover:bg-white/20 disabled:opacity-50 disabled:cursor-not-allowed rounded-full text-sm text-white transition-colors"
            >
              {retrySecondsRemaining > 0 ? `Retry in ${retrySecondsRemaining}s` : 'Retry'}
            </button>
          )}
        </div>
      );
    }

    if (!lyrics) {
      return (
        <div className="flex items-center justify-center h-full text-white/60">
          No media playing
        </div>
      );
    }

    if (lyrics.instrumental) {
      return (
        <div className="flex items-center justify-center h-full text-white/60">
          ♪ Instrumental ♪
        </div>
      );
    }

    // Show synced lyrics if available
    if (parsedLyrics.length > 0) {
      // Show lyrics slightly ahead of actual position for better reading experience
      const LYRICS_OFFSET_MS = 250;
      const adjustedPosition = currentPosition + LYRICS_OFFSET_MS;
      // Find current line index
      const currentIndex = parsedLyrics.findIndex((line, idx) => {
        const nextLine = parsedLyrics[idx + 1];
        return adjustedPosition >= line.timestamp && (!nextLine || adjustedPosition < nextLine.timestamp);
      });

      const safeIndex = currentIndex === -1 ? 0 : currentIndex;
      const { start: startIdx, end: endIdx } = getVisibleLineRange(currentIndex, parsedLyrics.length, lineCount);
      const visibleLines = parsedLyrics.slice(startIdx, endIdx);

      // calculate ripple translate so ripple centers on the active line in the visible window
      const visibleCount = visibleLines.length;
      const centerIndex = Math.floor(visibleCount / 2);
      const activeVisibleIndex = safeIndex - startIdx;
      const LINE_HEIGHT_PX = 20; // adjust to match your rendered line-height
      const rippleTranslateY = (activeVisibleIndex - centerIndex) * LINE_HEIGHT_PX;

      return (
        <div
          className="flex flex-col justify-center h-full px-6 space-y-1.5 lyrics-ripple"
          style={{ '--ripple-translate-y': `${rippleTranslateY}px` } as CSSProperties}
        >
          {visibleLines.map((line, idx, allLines) => {
            const actualIdx = startIdx + idx;
            const nextLine = parsedLyrics[actualIdx + 1];
            const isActive = adjustedPosition >= line.timestamp && (!nextLine || adjustedPosition < nextLine.timestamp);                        
            return (
              <div
                key={actualIdx}
                className={`text-center leading-tight text-[15px] ${isActive ? 'lyric-line-active' : idx === allLines.length - 1 ? 'lyric-line-inactive' : 'lyric-line-deactivated'}`}
                style={{
                  color: isActive ? 'rgba(255, 255, 255, 1)' : 'rgba(255, 255, 255, 0.3)',
                  fontWeight: isActive ? 600 : 400,
                  textShadow: isActive ? '0 0 12px rgba(255, 255, 255, 0.3)' : 'none',
                }}
              >
                {line.text || '♪'}
              </div>
            );
          })}
        </div>        
      );
    }

    return (
      <div className="flex items-center justify-center h-full text-white/60">
        No synced lyrics available
      </div>
    );
  };

  return (
    <>
      <style>{styles}</style>
      <div
        ref={overlayRef}
        key="lyrics-overlay-container"
        className="w-screen h-screen flex flex-col relative overflow-hidden rounded-lg border border-white/10"
        onMouseDown={handleWindowDragStart}
        style={{
          background: `rgba(10,10,10,${opacity / 100})`,
          backdropFilter: `blur(${18 * opacity / 86}px)`,
          WebkitBackdropFilter: `blur(${18 * opacity / 86}px)`,
          userSelect: 'none',
        } as never}
      >
        {settingsOpen && <AppearanceSettings opacity={opacity} onOpacityChange={setOpacity} onClose={() => setSettingsOpen(false)} lineCount={lineCount} onLineCountChange={setLineCount} />}
        {/* Background ripples */}
        {ripples.map((ripple) => (
          <span
            key={ripple.id}
            className="absolute rounded-full bg-white/30 animate-ripple pointer-events-none"
            style={{
              width: ripple.size * 2,
              height: ripple.size * 2,
              left: ripple.x - ripple.size,
              top: ripple.y - ripple.size,
              zIndex: 0,
            }}
            onAnimationEnd={() => setRipples((prev) => prev.filter(r => r.id !== ripple.id))}
          />
        ))}
        {/* Header with controls */}
        <div
          className="flex items-center justify-between px-3 py-2.5 border-b border-white/10"
          {...dragRegionProps}
        >
          <div className="text-white/60 text-sm font-medium">
            <span>Lyrics provided by </span>
            <a
              href="https://lrclib.net"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-bold text-white"
              data-no-drag
              title="https://lrclib.net"
            >
              LRC Library
            </a>
          </div>
          <div className="flex gap-2" data-no-drag>
            <WindowControls pinned={pinned} onPinPress={handlePinPress} onPinToggle={handlePinToggle} onClose={handleClose} onSettings={() => setSettingsOpen(true)} />
          </div>
        </div>

        {/* Lyrics content */}
        <div className="flex-1 overflow-hidden" {...dragRegionProps}>
          {renderLyrics()}
        </div>
      </div>
    </>
  );
}
