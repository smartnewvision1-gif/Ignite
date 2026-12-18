import { useState } from 'react';
import {
  AlertTriangle,
  Compass,
  ExternalLink,
  Image as ImageIcon,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Navigation,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  COVENTRY_ROUNDABOUTS,
  getGoogleMapsSearchUrl,
  getOpenStreetMapEmbedUrl,
  getSatelliteEmbedUrl,
  type RoundaboutArea,
  type RoundaboutGuideItem,
} from '../data/roundaboutsData';

const AREAS: RoundaboutArea[] = ['All', 'Bedworth', 'Exhall', 'Coventry', 'Nuneaton'];

const DIFFICULTY_STYLE: Record<RoundaboutGuideItem['difficulty'], string> = {
  High: 'text-rose-800 bg-rose-50 border-rose-200',
  'Medium-High': 'text-amber-900 bg-amber-50 border-amber-200',
  Medium: 'text-emerald-800 bg-emerald-50 border-emerald-200',
};

const PHOTO_SCALES = [
  { label: '1× Fit', className: 'w-full' },
  { label: '1.4×', className: 'w-[140%]' },
  { label: '1.8×', className: 'w-[180%]' },
  { label: '2.2× Max', className: 'w-[220%]' },
] as const;

export function RoundaboutsGuide() {
  const [selectedArea, setSelectedArea] = useState<RoundaboutArea>('All');
  const [liveMapCards, setLiveMapCards] = useState<Record<string, boolean>>({});
  const [osmCards, setOsmCards] = useState<Record<string, boolean>>({});
  const [upscaled, setUpscaled] = useState<RoundaboutGuideItem | null>(null);
  const [modalMode, setModalMode] = useState<'photo' | 'map' | 'osm'>('photo');
  const [photoScaleIdx, setPhotoScaleIdx] = useState<number>(0);
  const [modalZoom, setModalZoom] = useState<number>(19);
  const [enhancedContrast, setEnhancedContrast] = useState<boolean>(true);

  const visibleRoundabouts =
    selectedArea === 'All'
      ? COVENTRY_ROUNDABOUTS
      : COVENTRY_ROUNDABOUTS.filter((r) => r.area === selectedArea);

  function openUpscale(item: RoundaboutGuideItem, preferredMode?: 'photo' | 'map' | 'osm') {
    setUpscaled(item);
    setModalMode(preferredMode ?? (item.satelliteImage ? 'photo' : osmCards[item.id] ? 'osm' : 'map'));
    setPhotoScaleIdx(0);
    setModalZoom(Math.min(20, item.defaultZoom + 1));
    setEnhancedContrast(true);
  }

  return (
    <section id="roundabouts" className="py-16 md:py-24 border-t border-slate-200 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
          <div className="max-w-2xl">
            <p className="text-base font-medium text-[#1B43B8] mb-2">
              Local DVLA practical test hotspots · Real aerial &amp; satellite views
            </p>
            <h2 className="text-3xl md:text-4xl font-bold tracking-tight text-slate-900">
              Coventry, Bedworth &amp; Nuneaton Roundabout Guide.
            </h2>
            <p className="text-base text-[#475569] mt-2 leading-[1.5]">
              Study exact lane markings and road exits from above before your lesson or driving test.
              Switch between verified aerial photos and live satellite maps, or click{' '}
              <span className="font-medium text-slate-900">Upscale Satellite</span> to zoom in closely.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg self-start lg:self-auto">
            {AREAS.map((area) => (
              <button
                key={area}
                type="button"
                onClick={() => setSelectedArea(area)}
                className={`min-h-[44px] px-4 py-2 text-base font-medium rounded-md transition-colors whitespace-nowrap ${
                  selectedArea === area
                    ? 'bg-[#1B43B8] text-white shadow-xs'
                    : 'text-[#475569] hover:text-slate-900'
                }`}
              >
                {area}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {visibleRoundabouts.map((item) => {
            const hasPhoto = Boolean(item.satelliteImage);
            const showLiveMap = !hasPhoto || Boolean(liveMapCards[item.id]);
            const showOsm = showLiveMap && Boolean(osmCards[item.id]);

            return (
              <article
                key={item.id}
                className="bg-[#F7F8FB] border border-slate-200 rounded-2xl overflow-hidden flex flex-col leading-[1.5]"
              >
                {/* Cropped high-res aerial photo or interactive satellite/OSM map */}
                <div className="relative w-full aspect-[4/3] bg-slate-900 overflow-hidden border-b border-slate-200">
                  {showOsm ? (
                    <iframe
                      title={`Interactive road map of ${item.name}`}
                      src={getOpenStreetMapEmbedUrl(item.lat, item.lng)}
                      loading="lazy"
                      referrerPolicy="no-referrer-when-downgrade"
                      className="w-full h-full border-0"
                    />
                  ) : showLiveMap ? (
                    <iframe
                      title={`Live satellite view of ${item.name}`}
                      src={getSatelliteEmbedUrl(item.mapQuery, item.defaultZoom)}
                      loading="lazy"
                      referrerPolicy="no-referrer-when-downgrade"
                      className="w-full h-full border-0 satellite-enhanced"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => openUpscale(item, 'photo')}
                      aria-label={`Open upscaled aerial view of ${item.name}`}
                      className="block w-full h-full overflow-hidden group cursor-zoom-in"
                    >
                      <img
                        src={item.satelliteImage}
                        alt={`Aerial satellite photograph of ${item.name} at ${item.location}`}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover object-center satellite-enhanced transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    </button>
                  )}

                  <div className="absolute top-3 left-3 inline-flex items-center p-1 rounded-lg bg-[#0A1B4D]/92 backdrop-blur-xs border border-white/25 text-base font-semibold">
                    {hasPhoto && (
                      <button
                        type="button"
                        onClick={() => {
                          setLiveMapCards((prev) => ({ ...prev, [item.id]: false }));
                          setOsmCards((prev) => ({ ...prev, [item.id]: false }));
                        }}
                        className={`min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-md transition-colors ${
                          !showLiveMap ? 'bg-white text-[#0A1B4D]' : 'text-white hover:text-[#FAE392]'
                        }`}
                      >
                        <ImageIcon className="w-4 h-4" aria-hidden="true" />
                        Aerial
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setLiveMapCards((prev) => ({ ...prev, [item.id]: true }));
                        setOsmCards((prev) => ({ ...prev, [item.id]: false }));
                      }}
                      className={`min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-md transition-colors ${
                        showLiveMap && !showOsm ? 'bg-white text-[#0A1B4D]' : 'text-white hover:text-[#FAE392]'
                      }`}
                    >
                      <MapIcon className="w-4 h-4" aria-hidden="true" />
                      {hasPhoto ? 'Live Map' : 'Satellite'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLiveMapCards((prev) => ({ ...prev, [item.id]: true }));
                        setOsmCards((prev) => ({ ...prev, [item.id]: true }));
                      }}
                      className={`min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-md transition-colors ${
                        showOsm ? 'bg-white text-[#0A1B4D]' : 'text-white hover:text-[#FAE392]'
                      }`}
                    >
                      Street Map
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => openUpscale(item, showOsm ? 'osm' : showLiveMap ? 'map' : 'photo')}
                    aria-label={`Upscale satellite view of ${item.name}`}
                    className="absolute top-3 right-3 min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 text-base font-semibold text-white bg-[#0A1B4D]/92 hover:bg-[#1B43B8] backdrop-blur-xs border border-white/25 rounded-lg shadow-md transition-colors whitespace-nowrap"
                  >
                    <Maximize2 className="w-4 h-4" aria-hidden="true" />
                    Upscale
                  </button>
                </div>

                {/* Details & coaching notes */}
                <div className="p-6 flex-1 flex flex-col justify-between space-y-5 leading-[1.5]">
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                      <span className="inline-flex items-center gap-1 font-medium text-[#1B43B8]">
                        <MapPin className="w-4 h-4" aria-hidden="true" />
                        {item.area} · <span className="font-mono tracking-[0.04em]">{item.postcode}</span>
                      </span>
                      <span
                        className={`px-2.5 py-1 font-medium border rounded ${DIFFICULTY_STYLE[item.difficulty]}`}
                      >
                        {item.difficulty} difficulty
                      </span>
                    </div>

                    <div>
                      <h3 className="text-xl font-bold tracking-tight text-slate-900">{item.name}</h3>
                      <p className="text-[13px] text-[#475569] mt-0.5">{item.location}</p>
                    </div>

                    <p className="text-base text-slate-700 leading-[1.5]">{item.summary}</p>

                    <div className="pt-2 space-y-1.5">
                      <p className="text-[13px] font-semibold text-slate-900 uppercase tracking-[0.05em]">
                        Key lane discipline notes
                      </p>
                      <ul className="space-y-1.5 text-base text-[#475569]">
                        {item.laneTips.map((tip) => (
                          <li key={tip} className="flex items-start gap-2">
                            <Compass
                              className="w-4 h-4 text-[#1B43B8] shrink-0 mt-1"
                              aria-hidden="true"
                            />
                            <span>{tip}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => openUpscale(item)}
                      className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-base font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg transition-colors whitespace-nowrap"
                    >
                      <ZoomIn className="w-4 h-4" aria-hidden="true" />
                      Upscale &amp; Full Exits
                    </button>
                    <a
                      href={getGoogleMapsSearchUrl(item.searchQuery || item.mapQuery)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-base font-medium text-slate-800 hover:text-[#1B43B8] bg-white border border-slate-300 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Navigation className="w-4 h-4" aria-hidden="true" />
                      Open in Google Maps
                      <ExternalLink className="w-4 h-4" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* High-Zoom Upscaled Satellite Modal */}
      {upscaled && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="upscaled-roundabout-title"
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
          onClick={() => setUpscaled(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 w-full max-w-5xl max-h-[92vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-4 sm:px-6 py-4 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3
                  id="upscaled-roundabout-title"
                  className="text-lg sm:text-xl font-bold text-slate-900 truncate"
                >
                  {upscaled.name} — Upscaled View
                </h3>
                <p className="text-[13px] text-[#475569] truncate">
                  {upscaled.location} · {upscaled.postcode} · {upscaled.difficulty} difficulty
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUpscaled(null)}
                aria-label="Close upscaled view"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-[#475569] hover:text-slate-900 rounded-lg hover:bg-slate-100 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Mode, Zoom & Clarity Toolbar */}
            <div className="px-4 sm:px-6 py-3 bg-[#F7F8FB] border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex p-0.5 bg-slate-200 rounded-lg text-base font-medium mr-1">
                  {upscaled.satelliteImage && (
                    <button
                      type="button"
                      onClick={() => setModalMode('photo')}
                      className={`min-h-[44px] px-3 py-1.5 rounded-md ${
                        modalMode === 'photo' ? 'bg-white text-slate-900 shadow-xs' : 'text-[#475569]'
                      }`}
                    >
                      Aerial Photo
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setModalMode('map')}
                    className={`min-h-[44px] px-3 py-1.5 rounded-md ${
                      modalMode === 'map' ? 'bg-white text-slate-900 shadow-xs' : 'text-[#475569]'
                    }`}
                  >
                    Live Satellite
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalMode('osm')}
                    className={`min-h-[44px] px-3 py-1.5 rounded-md ${
                      modalMode === 'osm' ? 'bg-white text-slate-900 shadow-xs' : 'text-[#475569]'
                    }`}
                  >
                    Street Map
                  </button>
                </div>

                {modalMode === 'photo' && upscaled.satelliteImage ? (
                  <div className="flex items-center gap-1">
                    {PHOTO_SCALES.map((preset, idx) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setPhotoScaleIdx(idx)}
                        className={`min-h-[44px] px-3 py-1.5 text-base font-mono font-medium rounded-md border transition-colors ${
                          photoScaleIdx === idx
                            ? 'bg-[#1B43B8] text-white border-[#1B43B8]'
                            : 'bg-white text-slate-700 border-slate-300 hover:border-slate-400'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setPhotoScaleIdx((i) => Math.max(0, i - 1))}
                      aria-label="Zoom out"
                      className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center bg-white border border-slate-300 rounded-md text-slate-700 hover:bg-slate-50"
                    >
                      <ZoomOut className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPhotoScaleIdx((i) => Math.min(PHOTO_SCALES.length - 1, i + 1))
                      }
                      aria-label="Zoom in"
                      className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center bg-white border border-slate-300 rounded-md text-slate-700 hover:bg-slate-50"
                    >
                      <ZoomIn className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-1">
                    {[17, 18, 19, 20].map((z) => (
                      <button
                        key={z}
                        type="button"
                        onClick={() => setModalZoom(z)}
                        className={`min-h-[44px] px-3 py-1.5 text-base font-mono font-medium rounded-md border transition-colors ${
                          modalZoom === z
                            ? 'bg-[#1B43B8] text-white border-[#1B43B8]'
                            : 'bg-white text-slate-700 border-slate-300 hover:border-slate-400'
                        }`}
                      >
                        {z}×{z === 20 ? ' Max' : ''}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEnhancedContrast((v) => !v)}
                  className={`min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 text-base font-medium rounded-md border transition-colors whitespace-nowrap ${
                    enhancedContrast
                      ? 'bg-amber-50 text-amber-900 border-amber-300'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  {enhancedContrast ? 'Lane Contrast: ON' : 'Lane Contrast: OFF'}
                </button>
                <a
                  href={getGoogleMapsSearchUrl(upscaled.searchQuery || upscaled.mapQuery)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 text-base font-semibold text-white bg-[#0F276F] hover:bg-[#1B43B8] rounded-md whitespace-nowrap"
                >
                  Launch Google Maps
                  <ExternalLink className="w-4 h-4" aria-hidden="true" />
                </a>
              </div>
            </div>

            {/* Large Viewport */}
            {modalMode === 'photo' && upscaled.satelliteImage ? (
              <div className="w-full max-h-[540px] bg-slate-950 overflow-auto">
                <div
                  className={`${PHOTO_SCALES[photoScaleIdx].className} aspect-[4/3] mx-auto overflow-hidden transition-[width] duration-200`}
                >
                  <img
                    src={upscaled.satelliteImage}
                    alt={`High-resolution upscaled aerial view of ${upscaled.name}`}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className={`w-full h-full object-cover object-center ${
                      enhancedContrast ? 'satellite-enhanced' : ''
                    }`}
                  />
                </div>
              </div>
            ) : modalMode === 'osm' ? (
              <div className="w-full h-[380px] sm:h-[480px] bg-slate-900 overflow-hidden">
                <iframe
                  key={`${upscaled.id}-osm`}
                  title={`Interactive OpenStreetMap view of ${upscaled.name}`}
                  src={getOpenStreetMapEmbedUrl(upscaled.lat, upscaled.lng, 0.0028)}
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  className="w-full h-full border-0"
                />
              </div>
            ) : (
              <div className="w-full h-[380px] sm:h-[480px] bg-slate-900 overflow-hidden">
                <iframe
                  key={`${upscaled.id}-${modalZoom}`}
                  title={`High-resolution live satellite view of ${upscaled.name}`}
                  src={getSatelliteEmbedUrl(upscaled.mapQuery, modalZoom)}
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  className={`w-full h-full border-0 transition-[filter] ${
                    enhancedContrast ? 'satellite-enhanced' : ''
                  }`}
                />
              </div>
            )}

            {/* Detailed Briefing Grid */}
            <div className="p-5 sm:p-6 grid grid-cols-1 md:grid-cols-2 gap-6 leading-[1.5]">
              <div className="space-y-3">
                <h4 className="text-base font-bold text-slate-900">Key Lane Tips &amp; Exits</h4>
                <p className="text-[13px] text-[#1B43B8] font-medium">
                  Test area: {upscaled.area} ({upscaled.postcode})
                </p>
                <ul className="space-y-1.5 text-base text-slate-700 list-disc pl-5">
                  {upscaled.laneTips.map((tip) => (
                    <li key={tip}>{tip}</li>
                  ))}
                </ul>
              </div>

              <div className="space-y-3">
                <h4 className="text-base font-bold text-slate-900">DVSA Examiner Watchouts</h4>
                <ul className="space-y-2 text-base text-slate-700">
                  {upscaled.examinerWatchouts.map((fault) => (
                    <li key={fault} className="flex items-start gap-2">
                      <AlertTriangle
                        className="w-4 h-4 text-[#D98A00] shrink-0 mt-1"
                        aria-hidden="true"
                      />
                      <span>{fault}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
