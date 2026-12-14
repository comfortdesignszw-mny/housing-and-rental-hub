import React, { useState, useMemo } from 'react';
import { ClassifiedAd } from '../../types';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import {
  Megaphone,
  Phone,
  MessageSquare,
  Mail,
  X,
  ShieldCheck,
  Sparkles,
  ExternalLink,
} from 'lucide-react';

interface ClassifiedAdsSectionProps {
  searchQuery?: string;
  initialCategory?: 'all' | 'classified' | 'promotional';
  hideHeader?: boolean;
}

export const ClassifiedAdsSection: React.FC<ClassifiedAdsSectionProps> = ({
  searchQuery = '',
  initialCategory = 'all',
  hideHeader = false,
}) => {
  const allAds =
    useLiveQuery(
      async () => db.classifiedAds.orderBy('createdAt').reverse().toArray(),
      [],
      []
    ) || [];

  const [categoryFilter, setCategoryFilter] = useState<'all' | 'classified' | 'promotional'>(initialCategory);
  const [selectedAd, setSelectedAd] = useState<ClassifiedAd | null>(null);

  const activeAds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allAds.filter(ad => {
      if (!ad.active) return false;
      if (categoryFilter !== 'all' && ad.category !== categoryFilter) return false;
      if (q) {
        const hay = `${ad.title} ${ad.description} ${ad.contactName} ${ad.contactPhone}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allAds, categoryFilter, searchQuery]);

  const classifiedCount = allAds.filter(a => a.active && a.category === 'classified').length;
  const promoCount = allAds.filter(a => a.active && a.category === 'promotional').length;

  return (
    <>
      <div className="space-y-4">
        {/* Category sub-filter bar */}
        {!hideHeader && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50/60 border border-amber-200/80 p-3 rounded-2xl">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-100 text-amber-800 shrink-0">
              <Megaphone className="w-4 h-4" />
            </div>
            <div>
              <h4 className="font-extrabold text-xs text-amber-950">
                Global Classified & Promotional Adverts
              </h4>
              <p className="text-[11px] text-amber-800">
                Verified adverts published globally for all residents, landlords, and guests
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-amber-200">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`px-3 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                categoryFilter === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              All ({classifiedCount + promoCount})
            </button>
            <button
              type="button"
              onClick={() => setCategoryFilter('classified')}
              className={`px-3 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                categoryFilter === 'classified'
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              Classifieds ({classifiedCount})
            </button>
            <button
              type="button"
              onClick={() => setCategoryFilter('promotional')}
              className={`px-3 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                categoryFilter === 'promotional'
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              Promotional ({promoCount})
            </button>
          </div>
        </div>
        )}

        {/* Ads Grid */}
        {activeAds.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center space-y-2 shadow-2xs">
            <Megaphone className="w-10 h-10 text-slate-300 mx-auto" />
            <h3 className="font-extrabold text-slate-900 text-sm">
              No active classified adverts right now
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Global promotional banners and classified listings published by administrators appear here automatically for every user and guest.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {activeAds.map(ad => {
              const isDefaultIcon = (ad.imageUrl || '/icon.svg') === '/icon.svg';
              const cleanPhone = (ad.whatsappNumber || ad.contactPhone || '').replace(/\D/g, '');
              return (
                <div
                  key={ad.id}
                  onClick={() => setSelectedAd(ad)}
                  className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
                >
                  <div>
                    <div className="relative aspect-[16/10] w-full bg-slate-100 overflow-hidden">
                      <img
                        src={ad.imageUrl || '/icon.svg'}
                        alt={ad.title}
                        onError={e => {
                          (e.currentTarget as HTMLImageElement).src = '/icon.svg';
                        }}
                        className={`w-full h-full ${
                          isDefaultIcon ? 'object-contain p-5 bg-slate-50' : 'object-cover'
                        } group-hover:scale-103 transition-transform duration-300`}
                      />
                      <span
                        className={`absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wide shadow-xs flex items-center gap-1 ${
                          ad.category === 'promotional'
                            ? 'bg-emerald-700 text-white'
                            : 'bg-blue-700 text-white'
                        }`}
                      >
                        {ad.category === 'promotional' ? (
                          <>
                            <Sparkles className="w-3 h-3" /> Promotional
                          </>
                        ) : (
                          'Classified'
                        )}
                      </span>
                    </div>

                    <div className="p-4 space-y-2">
                      <h3 className="font-extrabold text-sm text-slate-900 line-clamp-2 group-hover:text-emerald-700 transition">
                        {ad.title}
                      </h3>
                      <p className="text-xs text-slate-600 line-clamp-3 leading-relaxed">
                        {ad.description}
                      </p>
                    </div>
                  </div>

                  <div className="px-4 py-3 bg-slate-50 border-t border-slate-100 space-y-2.5">
                    <div className="flex items-center justify-between text-[11px] text-slate-600">
                      <span className="truncate font-semibold">{ad.contactName}</span>
                      <span className="text-emerald-700 font-bold shrink-0">
                        {ad.contactPhone}
                      </span>
                    </div>

                    <div
                      className="flex items-center gap-2"
                      onClick={e => e.stopPropagation()}
                    >
                      {cleanPhone && (
                        <a
                          href={`https://wa.me/${cleanPhone}?text=Hi%20${encodeURIComponent(
                            ad.contactName
                          )},%20I%20saw%20your%20ad%20"${encodeURIComponent(
                            ad.title
                          )}"%20on%20Comfort%20Housing%20Hub.`}
                          target="_blank"
                          rel="noreferrer"
                          className="flex-1 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition"
                        >
                          <MessageSquare className="w-3 h-3" />
                          <span>WhatsApp</span>
                        </a>
                      )}
                      <a
                        href={`tel:${ad.contactPhone}`}
                        className="flex-1 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition"
                      >
                        <Phone className="w-3 h-3" />
                        <span>Call</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => setSelectedAd(ad)}
                        className="px-2.5 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 rounded-lg text-[11px] font-bold transition cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Full Ad Detail Modal */}
      {selectedAd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden p-6 space-y-5 my-auto animate-in zoom-in-95 duration-150 text-slate-900">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-full">
                  {selectedAd.category === 'promotional'
                    ? 'Promotional Advertisement'
                    : 'Classified Advertisement'}
                </span>
                <h3 className="text-base font-black text-slate-900 mt-1">
                  {selectedAd.title}
                </h3>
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
                  <p className="text-slate-700 flex items-center gap-1">
                    <Mail className="w-3.5 h-3.5 text-slate-500" />
                    <span>{selectedAd.contactEmail}</span>
                  </p>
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
                  )},%20I%20saw%20your%20ad%20"${encodeURIComponent(
                    selectedAd.title
                  )}"%20on%20Comfort%20Housing%20Hub.`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold text-center transition shadow-xs"
                >
                  Open WhatsApp Chat
                </a>
                <a
                  href={`tel:${selectedAd.contactPhone}`}
                  className="flex-1 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold text-center transition shadow-xs"
                >
                  Call Now
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
