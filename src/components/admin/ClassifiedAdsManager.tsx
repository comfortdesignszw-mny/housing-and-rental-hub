import React, { useState } from 'react';
import { ClassifiedAd } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import { db as firestoreDb, sanitizeForFirestore } from '../../db/firebase';
import { doc, setDoc, deleteDoc } from 'firebase/firestore';
import { offlineSyncService } from '../../services/offlineSync';
import { Plus, Megaphone, Trash2, Edit2, CheckCircle2, X, Phone, MessageSquare, Sparkles, Image as ImageIcon } from 'lucide-react';

export const ClassifiedAdsManager: React.FC = () => {
  const { currentUser } = useAuth();
  const isAdmin = currentUser?.email === 'comfort.designszw@gmail.com' || currentUser?.role === 'admin';

  const ads = useLiveQuery(() => db.classifiedAds.toArray(), [], []) || [];

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAd, setEditingAd] = useState<ClassifiedAd | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('/icon.svg');
  const [contactName, setContactName] = useState(currentUser?.name || 'Comfort Housing Hub Admin');
  const [contactPhone, setContactPhone] = useState(currentUser?.phone || '+263772824132');
  const [whatsappNumber, setWhatsappNumber] = useState(currentUser?.whatsappNumber || '+263772824132');
  const [contactEmail, setContactEmail] = useState(currentUser?.email || 'comfort.designszw@gmail.com');
  const [category, setCategory] = useState<'promotional' | 'classified'>('promotional');
  const [active, setActive] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  if (!isAdmin) {
    return (
      <div className="p-8 text-center bg-white rounded-2xl border border-slate-200">
        <Megaphone className="w-12 h-12 text-slate-400 mx-auto mb-3" />
        <h3 className="text-base font-bold text-slate-900">Admin Restricted Access</h3>
        <p className="text-xs text-slate-500 mt-1">Classified Ads management is reserved for system administrators.</p>
      </div>
    );
  }

  const openCreateModal = () => {
    setEditingAd(null);
    setTitle('');
    setDescription('');
    setImageUrl('/icon.svg');
    setCategory('promotional');
    setActive(true);
    setIsModalOpen(true);
  };

  const openEditModal = (ad: ClassifiedAd) => {
    setEditingAd(ad);
    setTitle(ad.title);
    setDescription(ad.description);
    setImageUrl(ad.imageUrl || '/icon.svg');
    setContactName(ad.contactName);
    setContactPhone(ad.contactPhone);
    setWhatsappNumber(ad.whatsappNumber || ad.contactPhone);
    setContactEmail(ad.contactEmail || '');
    setCategory(ad.category);
    setActive(ad.active);
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;

    const adId = editingAd ? editingAd.id : `ad_${Date.now()}`;
    const newAd: ClassifiedAd = {
      id: adId,
      adminId: currentUser.id,
      title: title.trim(),
      description: description.trim(),
      imageUrl: imageUrl.trim() || '/icon.svg',
      contactName: contactName.trim(),
      contactPhone: contactPhone.trim(),
      whatsappNumber: whatsappNumber.trim(),
      contactEmail: contactEmail.trim(),
      category,
      active,
      createdAt: editingAd ? editingAd.createdAt : Date.now(),
    };

    try {
      await db.classifiedAds.put(newAd);
      if (navigator.onLine) {
        await setDoc(doc(firestoreDb, 'classifiedAds', adId), sanitizeForFirestore(newAd));
      } else {
        await offlineSyncService.enqueueAction('save_classified_ad', newAd);
      }
      setNotice(editingAd ? 'Ad successfully updated!' : 'Ad successfully published!');
      setIsModalOpen(false);
      setTimeout(() => setNotice(null), 3500);
    } catch (err) {
      console.error('Error saving classified ad:', err);
      alert('Failed to save ad. Please check permissions.');
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this ad?')) return;
    try {
      await db.classifiedAds.delete(id);
      if (navigator.onLine) {
        await deleteDoc(doc(firestoreDb, 'classifiedAds', id));
      } else {
        await offlineSyncService.enqueueAction('delete_classified_ad', { id });
      }
      setNotice('Ad deleted successfully.');
      setTimeout(() => setNotice(null), 3000);
    } catch (err) {
      console.error('Error deleting ad:', err);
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
            Publish ads and cinematic 2-minute rotating promotional banners for the home screen
          </p>
        </div>

        <button
          onClick={openCreateModal}
          className="flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer"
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
                <div className="flex items-center gap-3">
                  <img
                    src={ad.imageUrl || '/icon.svg'}
                    alt={ad.title}
                    onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/icon.svg'; }}
                    className="w-16 h-16 rounded-xl object-cover bg-slate-50 border border-slate-200 shrink-0"
                  />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                        ad.category === 'promotional' ? 'bg-amber-100 text-amber-900 border border-amber-200' : 'bg-blue-100 text-blue-900'
                      }`}>
                        {ad.category}
                      </span>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        ad.active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                      }`}>
                        {ad.active ? 'Active' : 'Paused'}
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

              <div className="text-[11px] text-slate-500 bg-slate-50 p-2.5 rounded-xl border border-slate-100 flex items-center justify-between">
                <span>Contact: <strong>{ad.contactName}</strong></span>
                <span className="text-emerald-700 font-semibold">{ad.contactPhone}</span>
              </div>
            </div>

            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
              <span className="text-[10px] text-slate-400">
                Created {new Date(ad.createdAt).toLocaleDateString()}
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => openEditModal(ad)}
                  className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 transition"
                  title="Edit Ad"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => handleDelete(ad.id)}
                  className="p-1.5 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 transition"
                  title="Delete Ad"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        ))}

        {ads.length === 0 && (
          <div className="col-span-full py-12 text-center bg-white rounded-2xl border border-slate-200 text-slate-400">
            <Megaphone className="w-10 h-10 mx-auto mb-2 text-slate-300" />
            <p className="text-xs font-medium">No classified or promotional ads published yet.</p>
            <p className="text-[11px] text-slate-400 mt-0.5">Click "Create New Ad / Banner" above to add your first promotional carousel banner.</p>
          </div>
        )}
      </div>

      {/* Modal for Create/Edit */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white w-full max-w-xl rounded-3xl shadow-2xl overflow-hidden p-6 space-y-5 my-auto animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-full">
                  {editingAd ? 'Edit Ad' : 'New Ad / Banner'}
                </span>
                <h3 className="text-base font-black text-slate-900 mt-1">
                  {editingAd ? 'Modify Classified Ad' : 'Publish Classified or Promotional Ad'}
                </h3>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-800 mb-1">Ad Category *</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as 'promotional' | 'classified')}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-hidden"
                >
                  <option value="promotional">Promotional Ad (Appears on Home Screen Carousel Banner)</option>
                  <option value="classified">Classified Ad (Classifieds Section)</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">Heading / Title of Ad *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Luxury 4-Bedroom Executive Home in Borrowdale - Furnished"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-hidden"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">Property / Ad Image URL (defaults to app 3D icon) *</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    placeholder="/icon.svg or https://images.unsplash.com/..."
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-hidden"
                  />
                  <button
                    type="button"
                    onClick={() => setImageUrl('/icon.svg')}
                    className="px-3 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl font-bold text-slate-700 transition"
                  >
                    Use App 3D Icon
                  </button>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">Description of Ad *</label>
                <textarea
                  required
                  rows={3}
                  placeholder="Provide comprehensive details about the property, services, or promotional advert..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-normal text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-hidden"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-800 mb-1">Contact Name *</label>
                  <input
                    type="text"
                    required
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-hidden"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1">Contact Phone *</label>
                  <input
                    type="text"
                    required
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-hidden"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1">WhatsApp Number *</label>
                  <input
                    type="text"
                    required
                    value={whatsappNumber}
                    onChange={(e) => setWhatsappNumber(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-hidden"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1">Email Address</label>
                  <input
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-hidden"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="adActive"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                />
                <label htmlFor="adActive" className="font-bold text-slate-800 cursor-pointer">
                  Active (Display live on app & promotional carousel banner)
                </label>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold transition shadow-xs"
                >
                  {editingAd ? 'Save Changes' : 'Publish Ad / Banner'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
