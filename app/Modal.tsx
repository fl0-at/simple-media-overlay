'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';

interface ModalProps {
  children: ReactNode;
  className: string;
  label: string;
  onClose: () => void;
}

export function Modal({ children, className, label, onClose }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-initial-focus]')?.focus();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className={className}
      aria-label={label}
      data-no-drag
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      {children}
    </dialog>
  );
}
