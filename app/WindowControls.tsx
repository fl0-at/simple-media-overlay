'use client';

import { Pin, PinOff, Settings, X } from 'lucide-react';
import { MouseEvent } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';

interface WindowControlsProps {
  pinned: boolean;
  onPinToggle: (e: MouseEvent<HTMLButtonElement>) => void;
  onPinPress?: (e: MouseEvent<HTMLButtonElement>) => void;
  onClose?: () => void | Promise<void>;
  onSettings: () => void;
}

export function WindowControls({ pinned, onPinToggle, onPinPress, onClose, onSettings }: WindowControlsProps) {
  const handleClose = async () => {
    if (onClose) {
      await onClose();
    } else {
      const window = getCurrentWindow();
      await window.close();
    }
  };

  return (
    <div className="flex gap-2" data-no-drag>
      <button
        type="button"
        onClick={onSettings}
        data-no-drag
        className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 transition-colors flex items-center justify-center text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        aria-label="Open settings"
        title="Settings"
      >
        <Settings size={14} />
      </button>
      {/* Pin button */}
      <button
        onMouseDown={onPinPress}
        onClick={onPinToggle}
        data-no-drag
        className={`relative w-8 h-8 rounded-full transition-colors flex items-center justify-center overflow-hidden ${
          pinned
            ? 'bg-white hover:bg-white/80 text-black'
            : 'bg-white/10 hover:bg-white/20 text-white'
        } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white`}
        aria-label={pinned ? 'Unpin overlay' : 'Pin overlay'}
        aria-pressed={pinned}
        title={pinned ? 'Unpin' : 'Pin'}
      >
        {pinned ? <PinOff size={14} /> : <Pin size={14} />}
      </button>
      
      {/* Close button */}
      <button
        onClick={handleClose}
        data-no-drag
        className="w-8 h-8 rounded-full bg-white/10 hover:bg-red-500/80 transition-colors flex items-center justify-center text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        aria-label="Close window"
        title="Close"
      >
        <X size={14} />
      </button>
    </div>
  );
}
