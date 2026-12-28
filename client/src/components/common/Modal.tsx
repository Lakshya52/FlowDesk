import React, { useLayoutEffect, useRef } from "react";

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
  zIndex?: number;
  backdropBlur?: boolean;
  overlayClassName?: string;
}

// Use one shared Escape listener so a key press can close at most one modal.
const openModals = new Map<HTMLDivElement, () => void>();
let previousBodyOverflow = "";

function handleModalKeyDown(event: KeyboardEvent) {
  if (event.key !== "Escape" || event.repeat) return;

  let topModal: HTMLDivElement | undefined;
  for (const modal of openModals.keys()) {
    if (!topModal) {
      topModal = modal;
      continue;
    }

    const zIndex = Number(modal.style.zIndex);
    const topZIndex = Number(topModal.style.zIndex);
    // At the same layer, the later element in DOM order is painted on top.
    if (zIndex > topZIndex || (zIndex === topZIndex &&
      (topModal.compareDocumentPosition(modal) & Node.DOCUMENT_POSITION_FOLLOWING))) {
      topModal = modal;
    }
  }

  if (topModal) openModals.get(topModal)?.();
}

const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  children,
  zIndex = 4950, // index.css scale: 4950 modal layer (above sidebar 4900, below toasts 5000)
  backdropBlur = true,
  overlayClassName,
}) => {
  const overlayRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useLayoutEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useLayoutEffect(() => {
    const overlay = overlayRef.current;
    if (!isOpen || !overlay) return;

    if (openModals.size === 0) {
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      window.addEventListener("keydown", handleModalKeyDown);
    }

    openModals.set(overlay, () => onCloseRef.current());
    return () => {
      openModals.delete(overlay);
      if (openModals.size === 0) {
        window.removeEventListener("keydown", handleModalKeyDown);
        document.body.style.overflow = previousBodyOverflow;
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      ref={overlayRef}
      style={{
        position: "fixed",
        inset: 0,
        zIndex,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
        backgroundColor: "rgba(0, 0, 0, 0.5)",
        backdropFilter: backdropBlur ? "blur(4px)" : undefined,
      }}
      className={overlayClassName}
      onClick={onClose}
    >
      <div className={overlayClassName ? `${overlayClassName}-content` : undefined} onClick={(e) => e.stopPropagation()}>{children}</div>
    </div>
  );
};

export default Modal;
