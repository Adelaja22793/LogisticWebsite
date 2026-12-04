// Proof of delivery: photo capture, signature pad and a viewer, shared by the admin and client portal.
import { useEffect, useRef, useState } from "react";
import type { PodImages, ShipmentDelivery } from "./adminStore";

export const podDate = (iso: string) =>
  iso
    ? new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : "";

/** Shrinks a photo to at most 1280px on the long side as a JPEG, so it stays small enough to store. */
export function shrinkImage(file: File, maxSide = 1280): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      let q = 0.75;
      let out = canvas.toDataURL("image/jpeg", q);
      while (out.length > 700_000 && q > 0.3) { q -= 0.15; out = canvas.toDataURL("image/jpeg", q); }
      resolve(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That file is not a photo we can read.")); };
    img.src = url;
  });
}

export function SignaturePad({ onChange }: { onChange: (dataUrl: string | null) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [empty, setEmpty] = useState(true);

  useEffect(() => {
    const c = canvas.current!;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0B1929";
  }, []);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * e.currentTarget.width, y: ((e.clientY - r.top) / r.height) * e.currentTarget.height };
  };
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    const ctx = e.currentTarget.getContext("2d")!;
    const p = point(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + 0.1, p.y + 0.1);
    ctx.stroke();
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const ctx = e.currentTarget.getContext("2d")!;
    const p = point(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false;
    setEmpty(false);
    onChange(canvas.current!.toDataURL("image/png"));
  };
  const clear = () => {
    const c = canvas.current!;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    setEmpty(true);
    onChange(null);
  };

  return (
    <div>
      <canvas
        ref={canvas}
        width={600}
        height={200}
        aria-label="Signature pad"
        className="w-full h-[140px] border border-[#d4cbbf] bg-white touch-none cursor-crosshair"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerLeave={up}
      />
      <div className="flex justify-between text-xs text-[#4a5568] mt-1">
        <span>{empty ? "Receiver signs here with a finger or mouse" : "Signed"}</span>
        <button type="button" onClick={clear} className="text-[#C9A84C] hover:underline">Clear</button>
      </div>
    </div>
  );
}

export function PodViewer({ refNo, delivery, images, loading, error, onClose }: {
  refNo: string;
  delivery: ShipmentDelivery | null | undefined;
  images: PodImages | null;
  loading?: boolean;
  error?: string;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[260] bg-[#0B1929]/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white w-full max-w-lg max-h-[90vh] overflow-y-auto" role="dialog" aria-label="Proof of delivery" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#d4cbbf]">
          <div>
            <div className="serif text-lg text-[#0B1929]">Proof of Delivery</div>
            <div className="mono text-[#C9A84C] text-xs">{refNo}</div>
          </div>
          <button onClick={onClose} className="text-2xl text-[#4a5568] leading-none" aria-label="Close">&times;</button>
        </div>
        <div className="p-6 space-y-4 text-sm">
          {delivery && (
            <div className="bg-[#F5F0E8] border border-[#d4cbbf] px-4 py-3 space-y-1">
              <div><span className="text-[#4a5568]">Received by: </span><strong className="text-[#0B1929]">{delivery.receivedBy || "—"}</strong></div>
              <div><span className="text-[#4a5568]">Delivered: </span><span className="text-[#0B1929]">{podDate(delivery.deliveredAt)}</span></div>
              {delivery.note && <div><span className="text-[#4a5568]">Note: </span><span className="text-[#0B1929]">{delivery.note}</span></div>}
            </div>
          )}
          {loading && <p className="text-[#4a5568]">Loading…</p>}
          {error && <p className="text-red-500">{error}</p>}
          {images?.photo && (
            <div>
              <div className="text-xs text-[#C9A84C] tracking-widest uppercase font-medium mb-2">Delivery photo</div>
              <img src={images.photo} alt="Delivery photo" className="w-full border border-[#d4cbbf]" />
            </div>
          )}
          {images?.signature && (
            <div>
              <div className="text-xs text-[#C9A84C] tracking-widest uppercase font-medium mb-2">Signature</div>
              <img src={images.signature} alt="Receiver signature" className="w-full border border-[#d4cbbf] bg-white" />
            </div>
          )}
          {!loading && !error && images && !images.photo && !images.signature && (
            <p className="text-[#4a5568]">No photo or signature was recorded for this delivery.</p>
          )}
        </div>
      </div>
    </div>
  );
}
