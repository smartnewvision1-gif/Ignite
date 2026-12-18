import { useEffect, useRef, useState } from 'react';
import { Check, Download, RotateCcw, Trash2, Upload } from 'lucide-react';

interface CoverPatch {
  x: number; // normalized 0..1
  y: number;
  w: number;
  h: number;
  title: string;
  subtitle: string;
  style: 'royal' | 'white' | 'gold';
}

interface PhotoRebranderProps {
  defaultPhone: string;
  onAttachPhoto: (dataUrl: string) => void;
  onSendToGallery?: (blob: Blob, fileName: string) => Promise<void> | void;
}

const STYLE_PALETTE = {
  royal: { bg: '#0F276F', border: '#F59E0B', title: '#FFFFFF', subtitle: '#FCD34D' },
  white: { bg: '#FFFFFF', border: '#1B43B8', title: '#0F276F', subtitle: '#B47100' },
  gold: { bg: '#F59E0B', border: '#0F276F', title: '#0A1B4D', subtitle: '#0F276F' },
} as const;

export function PhotoRebrander({
  defaultPhone,
  onAttachPhoto,
  onSendToGallery,
}: PhotoRebranderProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageDims, setImageDims] = useState({ w: 800, h: 600 });
  const [patches, setPatches] = useState<CoverPatch[]>([]);
  const [draft, setDraft] = useState<CoverPatch | null>(null);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);

  const [labelTitle, setLabelTitle] = useState('IGNITE DRIVING ACADEMY');
  const [labelPhone, setLabelPhone] = useState(defaultPhone);
  const [plateStyle, setPlateStyle] = useState<'royal' | 'white' | 'gold'>('royal');
  const [attachedOk, setAttachedOk] = useState(false);
  const [gallerySavedOk, setGallerySavedOk] = useState(false);

  useEffect(() => {
    setLabelPhone(defaultPhone);
  }, [defaultPhone]);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 1200;
        const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
        imgRef.current = img;
        setImageDims({
          w: Math.round(img.naturalWidth * scale),
          h: Math.round(img.naturalHeight * scale),
        });
        setPatches([]);
        setDraft(null);
        setImageLoaded(true);
        setAttachedOk(false);
      };
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
  }

  function getNormPoint(e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!imageLoaded) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getNormPoint(e);
    setDragStart(pt);
    setDraft({
      x: pt.x,
      y: pt.y,
      w: 0,
      h: 0,
      title: labelTitle.trim(),
      subtitle: labelPhone.trim(),
      style: plateStyle,
    });
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!dragStart) return;
    const pt = getNormPoint(e);
    setDraft({
      x: Math.min(dragStart.x, pt.x),
      y: Math.min(dragStart.y, pt.y),
      w: Math.abs(pt.x - dragStart.x),
      h: Math.abs(pt.y - dragStart.y),
      title: labelTitle.trim(),
      subtitle: labelPhone.trim(),
      style: plateStyle,
    });
  }

  function handlePointerUp() {
    if (draft && draft.w > 0.025 && draft.h > 0.02) {
      setPatches((prev) => [...prev, draft]);
      setAttachedOk(false);
    }
    setDragStart(null);
    setDraft(null);
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img || !imageLoaded) return;

    canvas.width = imageDims.w;
    canvas.height = imageDims.h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const all = draft ? [...patches, draft] : patches;
    for (const p of all) {
      const rx = p.x * canvas.width;
      const ry = p.y * canvas.height;
      const rw = p.w * canvas.width;
      const rh = p.h * canvas.height;
      if (rw < 4 || rh < 4) continue;

      const colors = STYLE_PALETTE[p.style];
      const radius = Math.min(10, rw * 0.08, rh * 0.16);

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, rh, radius);
      ctx.fillStyle = colors.bg;
      ctx.fill();
      ctx.lineWidth = Math.max(2, Math.min(4, rh * 0.06));
      ctx.strokeStyle = colors.border;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const maxTextW = rw * 0.9;

      if (p.title && p.subtitle) {
        const titleSize = Math.max(10, Math.min(rh * 0.36, rw * 0.12));
        const subSize = Math.max(9, Math.min(rh * 0.32, rw * 0.11));
        ctx.fillStyle = colors.title;
        ctx.font = `800 ${titleSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
        ctx.fillText(p.title, rx + rw / 2, ry + rh * 0.36, maxTextW);

        ctx.fillStyle = colors.subtitle;
        ctx.font = `700 ${subSize}px "IBM Plex Mono", monospace`;
        ctx.fillText(p.subtitle, rx + rw / 2, ry + rh * 0.71, maxTextW);
      } else {
        const single = p.title || p.subtitle;
        if (single) {
          const size = Math.max(10, Math.min(rh * 0.5, rw * 0.14));
          ctx.fillStyle = colors.title;
          ctx.font = `800 ${size}px "Plus Jakarta Sans", system-ui, sans-serif`;
          ctx.fillText(single, rx + rw / 2, ry + rh / 2, maxTextW);
        }
      }
      ctx.restore();
    }
  }, [imageLoaded, imageDims, patches, draft]);

  function exportDataUrl(): string | null {
    const canvas = canvasRef.current;
    if (!canvas || !imageLoaded) return null;
    return canvas.toDataURL('image/jpeg', 0.86);
  }

  function handleDownload() {
    const url = exportDataUrl();
    if (!url) return;
    const link = document.createElement('a');
    link.href = url;
    link.download = `ignite-rebranded-pass-${Date.now()}.jpg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  function handleAttach() {
    const url = exportDataUrl();
    if (!url) return;
    onAttachPhoto(url);
    setAttachedOk(true);
  }

  function handleSendToGallery() {
    const canvas = canvasRef.current;
    if (!canvas || !imageLoaded || !onSendToGallery) return;
    canvas.toBlob(
      async (blob) => {
        if (!blob) return;
        await onSendToGallery(blob, `ignite-rebranded-pass-${Date.now()}.jpg`);
        setGallerySavedOk(true);
        window.setTimeout(() => setGallerySavedOk(false), 2600);
      },
      'image/jpeg',
      0.88
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Car Pass Photo Rebrander</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Upload any Lucky Driving School car photo, then drag a box over the old name or phone number to replace it with Ignite Driving Academy.
          </p>
        </div>
        <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg cursor-pointer whitespace-nowrap">
          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
          Upload Photo
          <input type="file" accept="image/*" onChange={handleFileChange} className="sr-only" />
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Replacement name</label>
          <input
            type="text"
            value={labelTitle}
            onChange={(e) => setLabelTitle(e.target.value)}
            className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Replacement phone</label>
          <input
            type="text"
            value={labelPhone}
            onChange={(e) => setLabelPhone(e.target.value)}
            className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Plate style</label>
          <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-100 rounded-lg border border-slate-200">
            {(['royal', 'white', 'gold'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setPlateStyle(s)}
                className={`py-1 text-xs font-medium rounded-md capitalize ${
                  plateStyle === s ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      </div>

      {imageLoaded ? (
        <div className="space-y-3">
          <div className="rounded-lg overflow-hidden border border-slate-300 bg-slate-950">
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              className="w-full h-auto block cursor-crosshair touch-none"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={patches.length === 0}
                onClick={() => setPatches((prev) => prev.slice(0, -1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Undo
              </button>
              <button
                type="button"
                disabled={patches.length === 0}
                onClick={() => setPatches([])}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 disabled:opacity-40 rounded-lg"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Clear ({patches.length})
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Download JPG
              </button>
              {onSendToGallery && (
                <button
                  type="button"
                  onClick={handleSendToGallery}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg"
                >
                  {gallerySavedOk ? <Check className="w-3.5 h-3.5" /> : null}
                  {gallerySavedOk ? 'Added to Pass Gallery' : 'Add to Pass Gallery'}
                </button>
              )}
              <button
                type="button"
                onClick={handleAttach}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
              >
                {attachedOk ? <Check className="w-3.5 h-3.5" /> : null}
                {attachedOk ? 'Attached to Review Form' : 'Use in New Review'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="border border-dashed border-slate-300 rounded-lg p-8 text-center text-xs text-slate-500 bg-[#F7F8FB]">
          Select a car or learner pass photo above. You can drag multiple plates (for example over both the door sticker and roof box).
        </div>
      )}
    </div>
  );
}
