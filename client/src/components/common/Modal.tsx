import React, { useEffect } from "react";

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
  zIndex?: number;
  backdropBlur?: boolean;
  overlayClassName?: string;
}

const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  children,
  zIndex = 4950, // index.css scale: 4950 modal layer (above sidebar 4900, below toasts 5000)
  backdropBlur = true,
  overlayClassName,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
      document.body.style.overflow = ""; // double-clear for safety
    };
  }, [isOpen, onClose]);

  // Safety net: if this modal is not open, ensure body overflow is reset
  useEffect(() => {
    if (!isOpen) {
      document.body.style.overflow = "";
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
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
