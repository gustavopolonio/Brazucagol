import { createPortal } from "react-dom";

/** Covers the page between the tap and the download of the scene. */
export function PenaltyLoading() {
  return createPortal(
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/60">
      <p className="rounded-full bg-black/60 px-5 py-3 text-base font-black text-white" role="status">Carregando...</p>
    </div>,
    document.body,
  );
}
