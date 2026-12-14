import React, { useState, useEffect } from 'react';
import { ClassifiedAd } from '../../types';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import { Sparkles, ChevronLeft, ChevronRight, Phone, MessageSquare, X, ShieldCheck } from 'lucide-react';

export const PromotionalCarousel: React.FC = () => {
  const ads =
    useLiveQuery(
      async () => db.classifiedAds.orderBy('createdAt').reverse().toArray(),
      [],
      []
    ) || [];

  const promoAds = ads.filter(ad => ad.active === true && ad.category === 'promotional');

  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [selectedAd, setSelectedAd] = useState<ClassifiedAd | null>(null);

  useEffect(() => {
    if (promoAds.length > 0 && currentIndex >= promoAds.length) {
      setCurrentIndex(0);
    }
  }, [promoAds.length, currentIndex]);

  // Rotate every 2 minutes (120,000 ms)
  useEffect(() => {
    if (promoAds.length <= 1 || isPaused) return;
    const interval = setInterval(() => {
      setCurrentIndex(prev => (prev + 1) % promoAds.length);
    }, 120000);
    return () => clearInterval(interval);
  }, [promoAds.length, isPaused]);

  if (promoAds.length === 0) return null;

  const currentAd = promoAds[currentIndex % promoAds.length];
  if (!currentAd) return null;

  const cleanPhone = (currentAd.whatsappNumber || currentAd.contactPhone || '').replace(/\D/g, '');
  const isDefaultIcon = (currentAd.imageUrl || '/icon.svg') === '/icon.svg';

  return (
    <>
      <div
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
        className="relative my-2 mx-auto max-w-6xl px-1 sm:px-4"
      >
        <div className="relative overflow-hidden rounded-2xl bg-slate-950 shadow-xl border border-white/25 ring-1 ring-emerald-400/20 text-white group">
          {/* Layer 1: Attached/Uploaded Image as Full-Bleed Banner Background */}
          <img
            src={currentAd.imageUrl || '/icon.svg'}
            alt=""
            aria-hidden="true"
            onError={e => {
              (e.currentTarget as HTMLImageElement).src = '/icon.svg';
            }}
            className={`absolute inset-0 w-full h-full pointer-events-none select-none transition-transform duration-700 group-hover:scale-105 ${
              isDefaultIcon
                ? 'object-contain p-4 opacity-25 scale-105'
                : 'object-cover scale-105 opacity-75'
            }`}
          />

          {/* Layer 2: Frosted Glassmorphism Overlay & High-Contrast Scrim */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-slate-950/88 via-slate-900/76 to-emerald-950/78 backdrop-blur-md pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-b from-white/12 via-transparent to-black/35 ring-1 ring-inset ring-white/20 rounded-2xl pointer-events-none"
          />

          {/* Layer 3: Glassmorphic Foreground Content + Matching Image Slot */}
          <div className="relative z-10 p-3.5 sm:p-5 flex flex-col sm:flex-row sm:items-stretch gap-3 sm:gap-4">
            {/* Mobile Top Row: Thumbnail + Title/Badge */}
            <div className="flex items-start gap-3 sm:contents">
              {/* Thumbnail Image (Same Image Placed in Banner Image Slot) */}
              <div
                onClick={() => setSelectedAd(currentAd)}
                className="relative w-20 h-20 sm:w-32 sm:h-32 rounded-xl overflow-hidden bg-slate-900/70 border-2 border-white/40 ring-1 ring-black/25 shrink-0 shadow-lg cursor-pointer"
              >
                <img
                  src={currentAd.imageUrl || '/icon.svg'}
                  alt={currentAd.title}
                  onError={e => {
                    (e.currentTarget as HTMLImageElement).src = '/icon.svg';
                  }}
                  className={`w-full h-full ${
                    isDefaultIcon ? 'object-contain p-2.5 bg-slate-900/90' : 'object-cover'
                  } group-hover:scale-105 transition-transform duration-300`}
                />
                <span className="absolute top-1 left-1 px-1.5 py-0.2 rounded bg-emerald-600/95 backdrop-blur-xs text-white text-[8px] font-black uppercase tracking-wider shadow-xs">
                  Ad
                </span>
              </div>

              {/* Mobile-only Title & Badge beside Thumbnail */}
              <div className="flex-1 min-w-0 sm:hidden space-y-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[9px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-500/35 backdrop-blur-sm text-emerald-100 border border-emerald-300/40 inline-flex items-center gap-1 shadow-xs">
                    <Sparkles className="w-2.5 h-2.5" /> Featured Promo
                  </span>
                  {promoAds.length > 1 && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setCurrentIndex((currentIndex - 1 + promoAds.length) % promoAds.length)
                        }
                        className="p-1 rounded-md bg-white/15 hover:bg-white/25 backdrop-blur-sm border border-white/20 text-white transition cursor-pointer"
                        title="Previous"
                      >
                        <ChevronLeft className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setCurrentIndex((currentIndex + 1) % promoAds.length)}
                        className="p-1 rounded-md bg-white/15 hover:bg-white/25 backdrop-blur-sm border border-white/20 text-white transition cursor-pointer"
                        title="Next"
                      >
                        <ChevronRight className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
                <h4
                  onClick={() => setSelectedAd(currentAd)}
                  className="text-sm font-black text-white leading-snug line-clamp-2 cursor-pointer drop-shadow-sm"
                >
                  {currentAd.title}
                </h4>
              </div>
            </div>

            {/* Main Content Column */}
            <div className="flex-1 min-w-0 flex flex-col justify-between gap-2.5">
              <div className="space-y-1.5">
                {/* Desktop Title & Badge */}
                <div className="hidden sm:flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-500/35 backdrop-blur-sm text-emerald-100 border border-emerald-300/40 flex items-center gap-1 shadow-xs">
                      <Sparkles className="w-2.5 h-2.5" /> Featured Promo
                    </span>
                    <span className="text-[10px] text-slate-200/90 font-medium drop-shadow-xs">
                      {currentIndex + 1} of {promoAds.length} • Rotates 2m
                    </span>
                  </div>
                  {promoAds.length > 1 && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setCurrentIndex((currentIndex - 1 + promoAds.length) % promoAds.length)
                        }
                        className="p-1 rounded-md bg-white/15 hover:bg-white/25 backdrop-blur-sm border border-white/20 text-white transition cursor-pointer"
                        title="Previous"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setCurrentIndex((currentIndex + 1) % promoAds.length)}
                        className="p-1 rounded-md bg-white/15 hover:bg-white/25 backdrop-blur-sm border border-white/20 text-white transition cursor-pointer"
                        title="Next"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <h4
                  onClick={() => setSelectedAd(currentAd)}
                  className="hidden sm:block text-base sm:text-lg font-black text-white leading-snug line-clamp-2 cursor-pointer drop-shadow-sm"
                >
                  {currentAd.title}
                </h4>

                {/* High-Contrast Frosted Reading Surface for Description */}
                <p className="text-xs sm:text-[13px] text-white/95 font-medium leading-relaxed line-clamp-5 sm:line-clamp-4 whitespace-pre-line drop-shadow-xs bg-black/25 backdrop-blur-xs rounded-xl px-3 py-2 border border-white/10">
                  {currentAd.description}
                </p>
              </div>

              {/* Contact & Actions Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/20">
                <span className="text-[11px] text-emerald-200 font-bold truncate drop-shadow-xs">
                  {currentAd.contactName} • {currentAd.contactPhone}
                </span>

                <div className="flex items-center gap-1.5 shrink-0">
                  {cleanPhone && (
                    <a
                      href={`https://wa.me/${cleanPhone}?text=Hi%20${encodeURIComponent(
                        currentAd.contactName
                      )},%20I%20saw%20your%20promotional%20ad%20"${encodeURIComponent(
                        currentAd.title
                      )}"%20on%20Comfort%20Property%20Listings.`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[11px] font-bold transition shadow-sm border border-emerald-400/30"
                      title="WhatsApp Advertiser"
                    >
                      <MessageSquare className="w-3 h-3" />
                      <span>WhatsApp</span>
                    </a>
                  )}

                  <a
                    href={`tel:${currentAd.contactPhone}`}
                    className="flex items-center gap-1 px-2.5 py-1.5 bg-white/15 hover:bg-white/25 backdrop-blur-sm text-white rounded-lg text-[11px] font-bold transition border border-white/25"
                    title="Call Advertiser"
                  >
                    <Phone className="w-3 h-3" />
                    <span className="hidden xs:inline">Call</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => setSelectedAd(currentAd)}
                    className="px-2.5 py-1.5 bg-white/15 hover:bg-white/25 backdrop-blur-sm text-white rounded-lg text-[11px] font-bold transition border border-white/25 cursor-pointer"
                  >
                    Details
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Full Details Modal for Selected Ad */}
      {selectedAd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden p-6 space-y-5 my-auto animate-in zoom-in-95 duration-150 text-slate-900">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-full">
                  Promotional Advertisement
                </span>
                <h3 className="text-base font-black text-slate-900 mt-1">{selectedAd.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAd(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="aspect-[16/9] w-full rounded-2xl overflow-hidden bg-slate-100 border border-slate-200 flex items-center justify-center">
                <img
                  src={selectedAd.imageUrl || '/icon.svg'}
                  alt={selectedAd.title}
                  onError={e => {
                    (e.currentTarget as HTMLImageElement).src = '/icon.svg';
                  }}
                  className={`w-full h-full ${
                    (selectedAd.imageUrl || '/icon.svg') === '/icon.svg'
                      ? 'object-contain p-6 bg-slate-50'
                      : 'object-cover'
                  }`}
                />
              </div>

              <div>
                <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Ad Description
                </h4>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                  {selectedAd.description}
                </p>
              </div>

              <div className="bg-emerald-50/70 p-3.5 rounded-xl border border-emerald-200 space-y-1 text-xs">
                <div className="font-bold text-emerald-950 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>Advertiser Contact Details</span>
                </div>
                <p className="text-slate-700">
                  Name: <strong>{selectedAd.contactName}</strong>
                </p>
                <p className="text-slate-700">
                  Phone / WhatsApp:{' '}
                  <strong className="text-emerald-700">{selectedAd.contactPhone}</strong>
                </p>
                {selectedAd.contactEmail && (
                  <p className="text-slate-700">Email: {selectedAd.contactEmail}</p>
                )}
              </div>

              <div className="pt-2 flex gap-3">
                <a
                  href={`https://wa.me/${(
                    selectedAd.whatsappNumber ||
                    selectedAd.contactPhone ||
                    ''
                  ).replace(/\D/g, '')}?text=Hi%20${encodeURIComponent(
                    selectedAd.contactName
                  )},%20I%20saw%20your%20promotional%20ad%20"${encodeURIComponent(
                    selectedAd.title
                  )}"%20on%20Comfort%20Property%20Listings.`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold text-center transition shadow-xs"
                >
                  Open WhatsApp Chat
                </a>
                <a
                  href={`tel:${selectedAd.contactPhone}`}
                  className="flex-1 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold text-center transition shadow-xs flex items-center justify-center gap-1.5"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Call Now</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
