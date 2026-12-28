import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import Modal from "../../src/components/common/Modal";

export function Fixture() {
  const [lowerOpen, setLowerOpen] = useState(true);
  const [upperOpen, setUpperOpen] = useState(true);
  const [revision, setRevision] = useState(0);
  const [lastClosed, setLastClosed] = useState("");
  const equalLayers = new URLSearchParams(location.search).has("equal");
  const lower = (
    <Modal key="lower" isOpen={lowerOpen} onClose={() => setLowerOpen(false)} zIndex={4950}>
      <h1>Lower modal</h1>
      <button onClick={() => setUpperOpen(true)}>Reopen upper modal</button>
    </Modal>
  );
  const upper = (
    <Modal key="upper" isOpen={upperOpen} onClose={() => {
      setUpperOpen(false);
      setLastClosed(`Upper revision ${revision}`);
    }} zIndex={equalLayers ? 4950 : 4960}>
      <h1>Upper modal</h1>
      <button onClick={() => setRevision((value) => value + 1)}>Update callback</button>
    </Modal>
  );
  return <><output>{lastClosed}</output>{equalLayers ? [lower, upper] : [upper, lower]}</>;
}

createRoot(document.getElementById("root")!).render(<StrictMode><Fixture /></StrictMode>);
