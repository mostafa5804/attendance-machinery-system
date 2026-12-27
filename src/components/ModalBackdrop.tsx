"use client";

import React, { useRef } from "react";

interface Props {
  children: React.ReactNode;
  onClose?: () => void;
  closeOnBackdrop?: boolean;
}

/**
 * Safe modal backdrop wrapper.
 * - For all form/edit/allocation modals (`closeOnBackdrop = false`, default):
 *   backdrop clicks or stray mouse drags NEVER close the modal or lose unsaved data.
 *   Users exit strictly via the explicit close (`×`) or Cancel buttons.
 * - For read-only print preview modals (`closeOnBackdrop = true`):
 *   requires BOTH `mousedown` AND `mouseup` to occur directly on the backdrop element,
 *   preventing accidental closure when dragging/selecting text inside the modal.
 */
export function ModalBackdrop({ children, onClose, closeOnBackdrop = false }: Props) {
  const downOnBackdrop = useRef(false);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        downOnBackdrop.current = e.target === e.currentTarget;
      }}
      onMouseUp={(e) => {
        if (closeOnBackdrop && onClose && downOnBackdrop.current && e.target === e.currentTarget) {
          onClose();
        }
        downOnBackdrop.current = false;
      }}
    >
      {children}
    </div>
  );
}
