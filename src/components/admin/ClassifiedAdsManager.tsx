import React, { useState } from 'react';
import { ClassifiedAd } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import { db as firestoreDb, auth, sanitizeForFirestore } from '../../db/firebase';
import { doc, setDoc, deleteDoc } from 'firebase/firestore';
import { offlineSyncService } from '../../services/offlineSync';
import { firebaseSyncService } from '../../services/firebaseSync';
import { compressImageToMaxBytes, formatBytes } from '../../services/imageCompression';
import {
  Plus,
  Megaphone,
  Trash2,
  Edit2,
  CheckCircle2,
  X,
  Upload,
  Link as LinkIcon,
  AlertCircle,
  Eye,
  EyeOff,
  Sparkles,
} from 'lucide-react';

export const ClassifiedAdsManager: React.FC = () => {
  const { currentUser } = useAuth();
  const isAdmin =
    currentUser?.email === 'comfort.designszw@gmail.com' || currentUser?.role === 'admin';

  const ads =
    useLiveQuery(() => db.classifiedAds.orderBy('createdAt').reverse().toArray(), [], []) || [];

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAd, setEditingAd] = useState<ClassifiedAd | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('/icon.svg');
  const [imageMode, setImageMode] = useState<'upload' | 'url' | 'default'>('upload');
  const [urlInput, setUrlInput] = useState('');
  const [compressing, setCompressing] = useState(false);
  const [compressStats, setCompressStats] = useState<string | null>(null);

  const [contactName, setContactName] = useState(
    currentUser?.name || 'Comfort Property Listings Admin'
  );
  const [contactPhone, setContactPhone] = useState(currentUser?.phone || '+263772824132');
  const [whatsappNumber, setWhatsappNumber] = useState(
    currentUser?.whatsappNumber || '+263772824132'
  );
  const [contactEmail, setContactEmail] = useState(
    currentUser?.email || 'comfort.designszw@gmail.com'
  );
  const [category, setCategory] = useState<'promotional' | 'classified'>('promotional');
  const [active, setActive] = useState(true);

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  if (!isAdmin) {
    return (
      <div className="p-8 text-center bg-white rounded-2xl border border-slate-200">
        <Megaphone className="w-12 h-12 text-slate-400 mx-auto mb-3" />
        <h3 className="text-base font-bold text-slate-900">Admin Restricted Access</h3>
        <p className="text-xs text-slate-500 mt-1">
          Classified Ads management is reserved for system administrators.
        </p>
      </div>
    );
  }

  const openCreateModal = () => {
    setEditingAd(null);
    setTitle('');
    setDescription('');
    setImageUrl('/icon.svg');
    setImageMode('upload');
    setUrlInput('');
    setCompressStats(null);
    setFormError(null);
    setContactName(currentUser?.name || 'Comfort Property Listings Admin');
    setContactPhone(currentUser?.phone || '+263772824132');
    setWhatsappNumber(currentUser?.whatsappNumber || currentUser?.phone || '+263772824132');
    setContactEmail(currentUser?.email || 'comfort.designszw@gmail.com');
    setCategory('promotional');
    setActive(true);
    setIsModalOpen(true);
  };

  const openEditModal = (ad: ClassifiedAd) => {
    setEditingAd(ad);
    setTitle(ad.title);
    setDescription(ad.description);
    const existingImg = ad.imageUrl || '/icon.svg';
    setImageUrl(existingImg);
    const detectedMode: 'upload' | 'url' | 'default' =
      ad.imageSourceType ||
      (existingImg.startsWith('data:image/')
        ? 'upload'
        : existingImg === '/icon.svg'
        ? 'default'
        : 'url');
    setImageMode(detectedMode);
    setUrlInput(detectedMode === 'url' ? existingImg : '');
    setCompressStats(
      detectedMode === 'upload' && existingImg.startsWith('data:image/')
        ? `Compressed upload loaded (${formatBytes(Math.round((existingImg.length * 3) / 4))})`
        : null
    );
    setFormError(null);
    setContactName(ad.contactName);
    setContactPhone(ad.contactPhone);
    setWhatsappNumber(ad.whatsappNumber || ad.contactPhone);
    setContactEmail(ad.contactEmail || '');
    setCategory(ad.category);
    setActive(ad.active);
    setIsModalOpen(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFormError(null);
    setCompressing(true);
    try {
      const result = await compressImageToMaxBytes(file, 320000);
      if (result.dataUrl.length > 480000) {
        setFormError(
          'Image is too large even after compression. Please pick a smaller photo or use an Image URL.'
        );
        return;
      }
      setImageUrl(result.dataUrl);
      setImageMode('upload');
      const savedPct = Math.max(
        0,
        Math.round(
          ((result.originalSizeBytes - result.compressedSizeBytes) /
            (result.originalSizeBytes || 1)) *
            100
        )
      );
      setCompressStats(
        `Compressed ${formatBytes(result.originalSizeBytes)} → ${formatBytes(
          result.compressedSizeBytes
        )} (${savedPct}% space saved)`
      );
    } catch (err) {
      console.error('Ad image compression failed:', err);
      setFormError('Could not process the selected image file. Please try another photo.');
    } finally {
      setCompressing(false);
      e.target.value = '';
    }
  };

  const handleUrlChange = (val: string) => {
    setUrlInput(val);
    setImageMode('url');
    setCompressStats(null);
    setImageUrl(val.trim() || '/icon.svg');
  };

  const handleUseDefaultIcon = () => {
    setImageMode('default');
    setUrlInput('');
    setCompressStats(null);
    setImageUrl('/icon.svg');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setFormError(null);

    const resolvedImage =
      imageMode === 'url'
        ? urlInput.trim() || '/icon.svg'
        : imageUrl.trim() || '/icon.svg';

    if (resolvedImage.length > 495000) {
      setFormError('Image data exceeds database limit. Please upload a smaller image or use a URL.');
      return;
    }

    setSaving(true);
    const now = Date.now();
    const adId = editingAd ? editingAd.id : `ad_${now}`;
    const resolvedAdminId = editingAd
      ? editingAd.adminId
      : auth.currentUser?.uid || currentUser.id;

    const newAd: ClassifiedAd = {
      id: adId,
      adminId: resolvedAdminId,
      title: title.trim(),
      description: description.trim(),
      imageUrl: resolvedImage,
      imageSourceType: resolvedImage === '/icon.svg' ? 'default' : imageMode,
      contactName: contactName.trim(),
      contactPhone: contactPhone.trim(),
      whatsappNumber: whatsappNumber.trim() || contactPhone.trim(),
      contactEmail: contactEmail.trim(),
      category,
      active,
      createdAt: editingAd ? editingAd.createdAt : now,
      updatedAt: now,
    };

    try {
      await db.classifiedAds.put(newAd);
      if (navigator.onLine && auth.currentUser) {
        await firebaseSyncService.trackCloudSync(async () => {
          await setDoc(doc(firestoreDb, 'classifiedAds', adId), sanitizeForFirestore(newAd));
        });
      } else {
        await offlineSyncService.enqueueAction('save_classified_ad', newAd);
      }
      setNotice(
        editingAd
          ? 'Ad successfully updated & synced globally!'
          : 'Ad successfully published globally for all users & guests!'
      );
      setIsModalOpen(false);
      setTimeout(() => setNotice(null), 4000);
    } catch (err: any) {
      console.error('Error saving classified ad:', err);
      setFormError(
        err?.message?.includes('permission')
          ? 'Permission denied while saving ad to Firestore. Make sure you are signed in with the Admin account.'
          : 'Failed to save ad to cloud database. Please check your connection and try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (ad: ClassifiedAd) => {
    const updated: ClassifiedAd = {
      ...ad,
      active: !ad.active,
      updatedAt: Date.now(),
    };
    try {
      await db.classifiedAds.put(updated);
      if (navigator.onLine && auth.currentUser) {
        await firebaseSyncService.trackCloudSync(async () => {
          await setDoc(doc(firestoreDb, 'classifiedAds', ad.id), sanitizeForFirestore(updated));
        });
      } else {
        await offlineSyncService.enqueueAction('save_classified_ad', updated);
      }
      setNotice(
        `"${ad.title}" is now ${updated.active ? 'Active globally' : 'Paused'}.`
      );
      setTimeout(() => setNotice(null), 3000);
    } catch (err) {
      console.error('Failed to toggle ad status:', err);
    }
  };

  const confirmDelete = async (id: string) => {
    try {
      await db.classifiedAds.delete(id);
      if (navigator.onLine && auth.currentUser) {
        await firebaseSyncService.trackCloudSync(async () => {
          await deleteDoc(doc(firestoreDb, 'classifiedAds', id));
        });
      } else {
        await offlineSyncService.enqueueAction('delete_classified_ad', { id });
      }
      setPendingDeleteId(null);
      setNotice('Ad deleted from global listings.');
      setTimeout(() => setNotice(null), 3000);
    } catch (err) {
      console.error('Error deleting ad:', err);
      setPendingDeleteId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
            Admin Classified & Promotional Hub
          </span>
          <h2 className="text-lg font-black text-slate-900 mt-1">
            Classified Adverts & Promotional Banners
          </h2>
          <p className="text-xs text-slate-500">
            Publish global promotional banners (rotating every 2 mins at the top of Listings) & classified ads visible to every user and guest.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Create New Ad / Banner</span>
        </button>
      </div>

      {notice && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Ads List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {ads.map(ad => (
          <div
            key={ad.id}
            className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs flex flex-col justify-between group"
          >
            <div className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={ad.imageUrl || '/icon.svg'}
                    alt={ad.title}
                    onError={e => {
                      (e.currentTarget as HTMLImageElement).src = '/icon.svg';
                    }}
                    className={`w-16 h-16 rounded-xl ${
                      ad.imageUrl === '/icon.svg'
                        ? 'object-contain p-2 bg-slate-50'
                        : 'object-cover bg-slate-50'
                    } border border-slate-200 shrink-0`}
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                          ad.category === 'promotional'
                            ? 'bg-amber-100 text-amber-900 border border-amber-200'
                            : 'bg-blue-100 text-blue-900 border border-blue-200'
                        }`}
                      >
                        {ad.category === 'promotional' ? 'Promotional Banner' : 'Classified Ad'}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          ad.active
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {ad.active ? 'Global Live' : 'Paused'}
                      </span>
                    </div>
                    <h3 className="font-extrabold text-sm text-slate-900 mt-1 line-clamp-1">
                      {ad.title}
                    </h3>
                  </div>
                </div>
              </div>

              <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                {ad.description}
              </p>

              <div className="text-[11px] text-slate-500 bg-slate-50 p-2.5 rounded-xl border border-slate-100 flex items-center justify-between gap-2">
                <span className="truncate">
                  Owner: <strong>{ad.contactName}</strong>
                </span>
                <span className="text-emerald-700 font-semibold shrink-0">{ad.contactPhone}</span>
              </div>
            </div>

            {pendingDeleteId === ad.id ? (
              <div className="px-4 py-2.5 bg-rose-50 border-t border-rose-200 flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-rose-900">Delete this global ad?</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingDeleteId(null)}
                    className="px-2.5 py-1 bg-white border border-slate-300 text-slate-700 rounded-lg font-bold hover:bg-slate-100 transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => confirmDelete(ad.id)}
                    className="px-2.5 py-1 bg-rose-600 text-white rounded-lg font-bold hover:bg-rose-700 transition cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ) : (
              <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
                <span className="text-[10px] text-slate-400">
                  Published {new Date(ad.createdAt).toLocaleDateString()}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleToggleActive(ad)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition flex items-center gap-1 cursor-pointer ${
                      ad.active
                        ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                    }`}
                    title={ad.active ? 'Pause Ad' : 'Activate Ad'}
                  >
                    {ad.active ? (
                      <>
                        <EyeOff className="w-3 h-3" /> Pause
                      </>
                    ) : (
                      <>
                        <Eye className="w-3 h-3" /> Activate
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(ad)}
                    className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                    title="Edit Ad"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDeleteId(ad.id)}
                    className="p-1.5 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 transition cursor-pointer"
                    title="Delete Ad"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}

        {ads.length === 0 && (
          <div className="col-span-full py-12 text-center bg-white rounded-2xl border border-slate-200 text-slate-400">
            <Megaphone className="w-10 h-10 mx-auto mb-2 text-slate-300" />
            <p className="text-xs font-medium">No classified or promotional ads published yet.</p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Click "Create New Ad / Banner" above to publish globally for all users and guests.
            </p>
          </div>
        )}
      </div>

      {/* Modal for Create/Edit */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white w-full max-w-xl rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] my-auto animate-in zoom-in-95 duration-150">
            <div className="px-6 py-4 flex items-center justify-between border-b border-slate-100 shrink-0">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-full">
                  {editingAd ? 'Edit Ad' : 'New Ad / Banner'}
                </span>
                <h3 className="text-base font-black text-slate-900 mt-1">
                  {editingAd ? 'Modify Classified Ad' : 'Publish Classified or Promotional Ad'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleSubmit}
              className="p-6 space-y-4 text-xs overflow-y-auto flex-1"
            >
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-800 mb-1">Ad Category *</label>
                <select
                  value={category}
                  onChange={e => setCategory(e.target.value as 'promotional' | 'classified')}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-hidden"
                >
                  <option value="promotional">
                    Promotional Ad (Top Carousel Banner on Listings + Global)
                  </option>
                  <option value="classified">
                    Classified Ad (Classifieds Section + Global View)
                  </option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">
                  Heading / Title of Ad *
                </label>
                <input
                  type="text"
                  required
                  maxLength={150}
                  placeholder="e.g. Luxury 4-Bedroom Executive Home in Borrowdale - Furnished"
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-hidden"
                />
              </div>

              {/* Dual Image Selector: Upload Compressed Photo OR Paste Image URL OR Default 3D Icon */}
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="font-bold text-slate-800">
                    Ad / Property Image (Compressed Upload or URL) *
                  </label>
                  <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setImageMode('upload')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition cursor-pointer ${
                        imageMode === 'upload'
                          ? 'bg-emerald-700 text-white shadow-2xs'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <Upload className="w-3 h-3" />
                      <span>Upload</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setImageMode('url')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition cursor-pointer ${
                        imageMode === 'url'
                          ? 'bg-emerald-700 text-white shadow-2xs'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <LinkIcon className="w-3 h-3" />
                      <span>Image URL</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleUseDefaultIcon}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition cursor-pointer ${
                        imageMode === 'default'
                          ? 'bg-emerald-700 text-white shadow-2xs'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>3D Icon</span>
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  {/* Live Image Preview */}
                  <div className="w-20 h-20 rounded-xl overflow-hidden bg-white border border-slate-200 shrink-0 flex items-center justify-center shadow-2xs">
                    <img
                      src={imageUrl || '/icon.svg'}
                      alt="Ad Preview"
                      onError={e => {
                        (e.currentTarget as HTMLImageElement).src = '/icon.svg';
                      }}
                      className={`w-full h-full ${
                        imageUrl === '/icon.svg' ? 'object-contain p-2' : 'object-cover'
                      }`}
                    />
                  </div>

                  {/* Active Mode Input */}
                  <div className="flex-1 space-y-2 min-w-0">
                    {imageMode === 'upload' && (
                      <div className="space-y-1.5">
                        <label className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-xl font-bold transition cursor-pointer">
                          <Upload className="w-4 h-4 shrink-0" />
                          <span>
                            {compressing
                              ? 'Compressing image...'
                              : imageUrl.startsWith('data:image/')
                              ? 'Change Uploaded Image'
                              : 'Choose Image from Device'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleImageUpload}
                            disabled={compressing}
                            className="hidden"
                          />
                        </label>
                        <p className="text-[10px] text-slate-500">
                          Auto-compressed on-device to WebP/JPEG (~50–250 KB) to save cloud database space.
                        </p>
                      </div>
                    )}

                    {imageMode === 'url' && (
                      <div className="space-y-1.5">
                        <input
                          type="url"
                          placeholder="https://example.com/property-photo.jpg"
                          value={urlInput}
                          onChange={e => handleUrlChange(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-medium text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-hidden"
                        />
                        <p className="text-[10px] text-slate-500">
                          Paste any direct image link. Falls back to the app 3D icon if unavailable.
                        </p>
                      </div>
                    )}

                    {imageMode === 'default' && (
                      <p className="text-[11px] text-slate-600 font-medium">
                        Using official Comfort Property Listings 3D <strong>icon.svg</strong> as the ad graphic.
                      </p>
                    )}

                    {compressStats && (
                      <p className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-1 rounded-lg border border-emerald-200 inline-block">
                        {compressStats}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">Description of Ad *</label>
                <textarea
                  required
                  rows={3}
                  maxLength={5000}
                  placeholder="Provide comprehensive details about the property, services, or promotional advert..."
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-normal text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-hidden"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    Ad Owner / Contact Name *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={contactName}
                    onChange={e => setContactName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-hidden"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1">Contact Phone *</label>
                  <input
                    type="text"
                    required
                    maxLength={50}
                    value={contactPhone}
                    onChange={e => setContactPhone(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-hidden"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1">WhatsApp Number *</label>
                  <input
                    type="text"
                    required
                    maxLength={50}
                    value={whatsappNumber}
                    onChange={e => setWhatsappNumber(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-hidden"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1">Email Address</label>
                  <input
                    type="email"
                    maxLength={150}
                    value={contactEmail}
                    onChange={e => setContactEmail(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-hidden"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="adActive"
                  checked={active}
                  onChange={e => setActive(e.target.checked)}
                  className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                />
                <label htmlFor="adActive" className="font-bold text-slate-800 cursor-pointer">
                  Active (Publish globally for all signed-in users & guests)
                </label>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || compressing}
                  className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white rounded-xl font-bold transition shadow-xs cursor-pointer"
                >
                  {saving
                    ? 'Publishing...'
                    : editingAd
                    ? 'Save & Sync Changes'
                    : 'Publish Ad Globally'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
