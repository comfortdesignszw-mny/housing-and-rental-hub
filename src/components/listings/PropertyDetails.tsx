import React, { useState, useEffect } from 'react';
import { Property } from '../../types';
import { useLiveQuery } from 'dexie-react-hooks';
import { RentalApplicationModal } from './RentalApplicationModal';
import { PropertyReportModal } from './PropertyReportModal';
import {
  X,
  MapPin,
  Bed,
  Bath,
  Sun,
  Droplet,
  Phone,
  MessageSquare,
  Share2,
  Calendar,
  CheckCircle2,
  ShieldCheck,
  Zap,
  Calculator,
  Tag,
  Home,
  Briefcase,
  ShieldAlert,
  Heart,
  Flag,
  ZoomIn,
  ZoomOut,
  ChevronLeft,
  ChevronRight,
  Lock,
  Car,
  Maximize2,
  Gauge,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { db } from '../../db/db';
import { recordPropertyView, recordPropertyRating } from '../../services/statsService';
import { ShareModal } from '../common/ShareModal';
import { NotificationItem, MaintenanceRequest, MaintenanceCategory, MaintenanceUrgency } from '../../types';
import { doc, setDoc, getDoc } from 'firebase/firestore';
import { db as firestoreDb, auth, sanitizeForFirestore } from '../../db/firebase';
import { notificationService } from '../../services/notificationService';
import { offlineSyncService } from '../../services/offlineSync';
import { firebaseSyncService } from '../../services/firebaseSync';
import {
  getDisplayListingPhotos,
  isPlaceholderPhoto,
  getDefaultPlaceholderForPropertyType,
} from '../../utils/listingImages';

interface PropertyDetailsProps {
  property: Property;
  onClose: () => void;
  onStartChat: (recipientId: string, recipientName: string, propertyId: string) => void;
  onOpenAuthModal?: () => void;
}

export const PropertyDetails: React.FC<PropertyDetailsProps> = ({
  property,
  onClose,
  onStartChat,
  onOpenAuthModal,
}) => {
  const { currentUser, isGuest } = useAuth();
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [lightboxZoomed, setLightboxZoomed] = useState(false);
  const [showApplyModal, setShowApplyModal] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [showMaintenanceModal, setShowMaintenanceModal] = useState(false);
  const [maintCategory, setMaintCategory] = useState<MaintenanceCategory>('Plumbing');
  const [maintUrgency, setMaintUrgency] = useState<MaintenanceUrgency>('medium');
  const [maintTitle, setMaintTitle] = useState('');
  const [maintDescription, setMaintDescription] = useState('');
  const [maintSubmitting, setMaintSubmitting] = useState(false);
  const [showCalculator, setShowCalculator] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [userRating, setUserRating] = useState<number | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [fetchedContactPhone, setFetchedContactPhone] = useState<string>('');

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  // Live property subscription so views and ratings update in real time
  const liveProperty = useLiveQuery(() => db.properties.get(property.id), [property.id]);
  const currentProp = liveProperty || property;

  // Track real views on mount
  useEffect(() => {
    if (property.id) {
      recordPropertyView(property.id, 'expand_details');
    }
  }, [property.id]);

  // Fetch isolated contact record only when authenticated (never expose owner phone to guests)
  useEffect(() => {
    let mounted = true;
    if (isGuest || !currentUser || currentUser.id === 'guest_explorer') {
      setFetchedContactPhone('');
      return;
    }

    (async () => {
      try {
        const contactSnap = await getDoc(doc(firestoreDb, 'propertyContacts', property.id));
        if (contactSnap.exists() && mounted) {
          const data = contactSnap.data();
          setFetchedContactPhone(data.whatsappNumber || data.phone || '');
          return;
        }
      } catch {
        // Fallback handled below
      }
      const localUser = await db.users.get(property.landlordId);
      if (mounted && localUser) {
        setFetchedContactPhone(localUser.whatsappNumber || localUser.phone || '');
      }
    })();

    return () => {
      mounted = false;
    };
  }, [property.id, property.landlordId, isGuest, currentUser]);

  // Rent Calculator
  const [monthsAdvance, setMonthsAdvance] = useState(1);
  const totalMoveInCost = currentProp.depositUsd + currentProp.rentUsd * monthsAdvance;

  // Real-time favorite status for this listing
  const isFavorited = useLiveQuery(
    async () => {
      if (!currentUser) return false;
      const record = await db.savedProperties
        .where('userId')
        .equals(currentUser.id)
        .filter(s => s.propertyId === property.id)
        .first();
      return !!record;
    },
    [currentUser?.id, property.id]
  );

  const handleToggleFavorite = async () => {
    if (isGuest || !currentUser || currentUser.id === 'guest_explorer' || !auth.currentUser) {
      showToast('Please sign in or create an account to save properties.');
      if (onOpenAuthModal) onOpenAuthModal();
      return;
    }

    const existing = await db.savedProperties
      .where('userId')
      .equals(currentUser.id)
      .filter(s => s.propertyId === property.id)
      .first();

    if (existing) {
      await db.savedProperties.delete(existing.id);
      showToast('Removed from saved properties.');
    } else {
      await db.savedProperties.add({
        id: `saved_${Date.now()}_${property.id}`,
        userId: currentUser.id,
        propertyId: property.id,
        savedAt: Date.now(),
      });
      showToast('Saved to your favorites!');

      // Trigger notification alert to property owner
      const notifId = `notif_fav_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const senderName = currentUser.name || 'A prospective tenant/seeker';
      const notifItem: NotificationItem = {
        id: notifId,
        userId: property.landlordId,
        title: `Property Favorited: ${property.name}`,
        message: `${senderName} saved your listing "${property.name}" to their favorites.`,
        type: 'property_favorite',
        read: false,
        timestamp: Date.now(),
        actionUrl: `listings?propertyId=${property.id}`,
      };

      try {
        await setDoc(doc(firestoreDb, 'notifications', notifId), sanitizeForFirestore(notifItem), { merge: true });
      } catch (err) {
        console.warn('Could not post favorite notification immediately, queued:', err);
        await offlineSyncService.enqueueAction('send_notification', notifItem);
      }

      if (property.landlordId === currentUser.id) {
        await db.notifications.put(notifItem);
        notificationService.dispatchNotification({
          id: notifId,
          dedupeKey: notifId.startsWith('notif_') ? notifId.slice(6) : notifId,
          userId: property.landlordId,
          title: notifItem.title,
          message: notifItem.message,
          type: 'property_favorite',
          actionUrl: notifItem.actionUrl,
          timestamp: notifItem.timestamp,
        });
      }
    }
  };

  const handleRatingSubmit = async (stars: number) => {
    if (isGuest || !currentUser || currentUser.id === 'guest_explorer') {
      showToast('Please sign in to rate this property listing.');
      if (onOpenAuthModal) onOpenAuthModal();
      return;
    }

    setUserRating(stars);
    const prevRating = currentProp.rating || 0;
    const prevCount = currentProp.ratingCount || 0;
    const newCount = prevCount + 1;
    const updatedRating = prevCount === 0 ? stars : Number(((prevRating * prevCount + stars) / newCount).toFixed(1));

    await recordPropertyRating(property.id, updatedRating, newCount);
    showToast(`Real rating recorded! You rated ${stars} stars.`);

    // Trigger notification to property owner
    const notifId = `notif_rate_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const raterName = currentUser?.name || 'A prospective tenant/seeker';
    const notifItem: NotificationItem = {
      id: notifId,
      userId: property.landlordId,
      title: `Property Rating: ${stars} Stars`,
      message: `${raterName} rated "${property.name}" ${stars}★ (New Average: ${updatedRating}★, Total: ${newCount}).`,
      type: 'property_rating',
      read: false,
      timestamp: Date.now(),
      actionUrl: `listings?propertyId=${property.id}`,
    };

    try {
      await setDoc(doc(firestoreDb, 'notifications', notifId), sanitizeForFirestore(notifItem), { merge: true });
    } catch (err) {
      console.warn('Could not post rating notification immediately, queued:', err);
      await offlineSyncService.enqueueAction('send_notification', notifItem);
    }

    if (property.landlordId === currentUser.id) {
      await db.notifications.put(notifItem);
      notificationService.dispatchNotification({
        id: notifId,
        dedupeKey: notifId.startsWith('notif_') ? notifId.slice(6) : notifId,
        userId: property.landlordId,
        title: notifItem.title,
        message: notifItem.message,
        type: 'property_rating',
        actionUrl: notifItem.actionUrl,
        timestamp: notifItem.timestamp,
      });
    }
  };

  const handleSubmitPropertyMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isGuest || !currentUser || currentUser.id === 'guest_explorer') {
      showToast('Please sign in to submit a repair or maintenance ticket.');
      if (onOpenAuthModal) onOpenAuthModal();
      return;
    }
    if (!maintTitle.trim() || !maintDescription.trim()) return;

    setMaintSubmitting(true);
    try {
      const uid = auth.currentUser?.uid || currentUser.id;
      const now = Date.now();
      const ticketId = `maint_${now}_${Math.random().toString(36).substring(2, 6)}`;
      const newTicket: MaintenanceRequest = {
        id: ticketId,
        propertyId: currentProp.id,
        propertyName: currentProp.name,
        tenantId: uid,
        tenantName: currentUser.name,
        landlordId: currentProp.landlordId,
        category: maintCategory,
        title: maintTitle.trim(),
        description: maintDescription.trim(),
        urgency: maintUrgency,
        status: 'open',
        photos: [],
        reportedAt: now,
        updatedAt: now,
        assignedTo: 'Pending Technician',
      };

      const cleanTicket = sanitizeForFirestore(newTicket);
      await db.maintenanceRequests.put(cleanTicket);

      if (auth.currentUser && navigator.onLine) {
        try {
          await firebaseSyncService.trackCloudSync(async () => {
            await setDoc(doc(firestoreDb, 'maintenanceRequests', ticketId), cleanTicket);
          });
        } catch {
          await offlineSyncService.enqueueAction('submit_maintenance', cleanTicket);
        }
      } else {
        await offlineSyncService.enqueueAction('submit_maintenance', cleanTicket);
      }

      const notifId = `notif_maint_${ticketId}`;
      const ownerNotification: NotificationItem = {
        id: notifId,
        userId: currentProp.landlordId,
        title: `${maintUrgency === 'emergency' ? 'URGENT ' : ''}Repair Ticket: ${currentProp.name}`,
        message: `${currentUser.name} reported a ${maintCategory} (${maintUrgency.toUpperCase()}) issue on "${currentProp.name}": "${newTicket.title}".`,
        type: 'maintenance_update',
        read: false,
        timestamp: now,
        actionUrl: 'landlord?tab=maintenance',
      };
      const cleanNotif = sanitizeForFirestore(ownerNotification);

      if (currentProp.landlordId === uid) {
        await db.notifications.put(cleanNotif);
        notificationService.dispatchNotification({
          ...cleanNotif,
          dedupeKey: `maint_${ticketId}`,
        });
      }

      if (auth.currentUser && navigator.onLine) {
        try {
          await firebaseSyncService.trackCloudSync(async () => {
            await setDoc(doc(firestoreDb, 'notifications', notifId), cleanNotif);
          });
        } catch {
          await offlineSyncService.enqueueAction('send_notification', cleanNotif);
        }
      } else {
        await offlineSyncService.enqueueAction('send_notification', cleanNotif);
      }

      setShowMaintenanceModal(false);
      setMaintTitle('');
      setMaintDescription('');
      showToast('Repair / maintenance ticket submitted and attached to this property!');
    } finally {
      setMaintSubmitting(false);
    }
  };

  const handleShare = () => {
    setShowShareModal(true);
  };

  // Live landlord profile subscription for signed-in users
  const landlordUser = useLiveQuery(() => db.users.get(property.landlordId), [property.landlordId]);
  const activeLandlordPhone = isGuest
    ? ''
    : fetchedContactPhone || landlordUser?.whatsappNumber || landlordUser?.phone || property.landlordPhone || '';
  let cleanPhone = (activeLandlordPhone || '').replace(/\D/g, '');
  if (cleanPhone.startsWith('0') && cleanPhone.length === 10) {
    cleanPhone = '263' + cleanPhone.substring(1);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-2 sm:p-4 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white w-full max-w-3xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[94vh] animate-in fade-in zoom-in-95 duration-200">
        {/* Header Bar */}
        <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            {property.listingCategory === 'sale' ? (
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-500 text-slate-950 font-black uppercase flex items-center gap-1 shadow-xs">
                <Tag className="w-3 h-3 stroke-[2.5]" />
                For Sale
              </span>
            ) : (
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-600 text-white font-bold uppercase flex items-center gap-1 shadow-xs">
                <Home className="w-3 h-3 stroke-[2.5]" />
                For Rent
              </span>
            )}
            <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 font-semibold border border-emerald-500/30">
              {property.propertyType}
            </span>
            <span className="text-xs text-slate-300 hidden sm:inline">
              {property.suburb}, {property.city}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setShowReportModal(true)}
              className="p-1.5 rounded-lg text-slate-300 hover:text-rose-400 hover:bg-slate-800 transition cursor-pointer"
              title="Report fake or unsafe listing"
            >
              <Flag className="w-4 h-4" />
            </button>
            <button
              onClick={handleToggleFavorite}
              className={`p-1.5 rounded-lg transition cursor-pointer ${
                isFavorited
                  ? 'text-rose-500 bg-rose-500/20 hover:bg-rose-500/30'
                  : 'text-slate-300 hover:text-rose-400 hover:bg-slate-800'
              }`}
              title={isFavorited ? 'Remove from favorites' : 'Save to favorites'}
            >
              <Heart className={`w-4 h-4 ${isFavorited ? 'fill-rose-500 text-rose-500' : ''}`} />
            </button>
            <button
              onClick={handleShare}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              title="Share listing"
            >
              <Share2 className="w-4 h-4" />
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              title="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {toastMsg && (
          <div className="bg-emerald-700 text-white text-xs font-semibold py-1.5 px-4 text-center animate-in fade-in duration-200">
            {toastMsg}
          </div>
        )}

        {/* Scrollable Body */}
        <div className="overflow-y-auto flex-1 p-4 sm:p-6 space-y-6">
          {/* Photos Gallery (Tap image to open zoomable lightbox) */}
          {(() => {
            const defaultFallback = getDefaultPlaceholderForPropertyType(currentProp.propertyType);
            const safePhotos = getDisplayListingPhotos(currentProp.photos, currentProp.propertyType);
            const boundedIdx = Math.min(activePhotoIdx, Math.max(0, safePhotos.length - 1));
            const currentPhoto = safePhotos[boundedIdx] || safePhotos[0] || defaultFallback;
            const isPlaceholder = isPlaceholderPhoto(currentPhoto);
            return (
              <div className="space-y-2">
                <div
                  className={`relative aspect-[16/10] sm:aspect-[21/9] w-full rounded-2xl overflow-hidden group cursor-zoom-in ${isPlaceholder ? 'bg-slate-50 flex items-center justify-center' : 'bg-slate-100'}`}
                  onClick={() => {
                    setLightboxZoomed(false);
                    setIsLightboxOpen(true);
                  }}
                >
                  <img
                    src={currentPhoto}
                    alt={property.name}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = defaultFallback;
                    }}
                    className={`w-full h-full transition-transform duration-300 group-hover:scale-102 ${isPlaceholder ? 'object-contain p-8 max-h-72' : 'object-cover'}`}
                  />
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      setLightboxZoomed(false);
                      setIsLightboxOpen(true);
                    }}
                    className="absolute top-2.5 right-2.5 bg-black/70 hover:bg-black/85 backdrop-blur-xs text-white text-[11px] px-2.5 py-1 rounded-lg font-semibold flex items-center gap-1 cursor-pointer"
                    title="Zoom Photo"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                    <span>Zoom</span>
                  </button>
                  <div className="absolute bottom-2 right-2 bg-black/70 backdrop-blur-xs text-white text-[11px] px-2 py-0.5 rounded-lg font-medium">
                    {Math.min(activePhotoIdx + 1, safePhotos.length)} / {safePhotos.length}
                  </div>
                </div>

                {/* Thumbnail Strip */}
                {safePhotos.length > 1 && (
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {safePhotos.map((url, i) => (
                      <button
                        key={i}
                        onClick={() => setActivePhotoIdx(i)}
                        className={`relative w-16 h-12 rounded-lg overflow-hidden shrink-0 border-2 transition cursor-pointer ${
                          activePhotoIdx === i
                            ? 'border-emerald-600 scale-102'
                            : 'border-transparent opacity-70 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={url}
                          alt=""
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = defaultFallback;
                          }}
                          className={`w-full h-full ${isPlaceholderPhoto(url) ? 'object-contain p-1' : 'object-cover'}`}
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Key Title & Pricing Header */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                  {property.propertyType}
                </span>
                {property.listingCategory === 'sale' && (
                  <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold border border-amber-200">
                    Property for Sale
                  </span>
                )}
                {property.availability === 'Occupied' && (
                  <span className="text-xs px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold">
                    {property.listingCategory === 'sale' ? 'Property Sold' : 'Taken / Occupied'}
                  </span>
                )}
                {property.listingCategory !== 'sale' && property.rentBasis && (
                  <span className="text-xs px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium">
                    Billed {property.rentBasis}
                  </span>
                )}
                {property.roomsAvailable !== undefined && property.roomsAvailable > 0 && (
                  <span className="text-xs px-2 py-0.5 rounded-md bg-sky-50 text-sky-800 font-semibold border border-sky-200">
                    {property.roomsAvailable} {property.roomsAvailable === 1 ? 'Room' : 'Rooms'} Available
                  </span>
                )}
              </div>

              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight">
                {property.name}
              </h1>
              <p className="flex items-center gap-1.5 text-slate-500 text-xs sm:text-sm mt-1">
                <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{property.address}</span>
              </p>

              {/* Real Data Stats: Views & Ratings */}
              <div className="flex flex-wrap items-center gap-3 mt-2 text-xs">
                <div className="flex items-center gap-1.5 bg-slate-100 px-2.5 py-1 rounded-lg text-slate-700">
                  <span className="font-bold text-slate-900">{currentProp.views || 0}</span>
                  <span className="text-slate-500">Real Views</span>
                </div>

                {currentProp.ratingCount && currentProp.ratingCount > 0 ? (
                  <div className="flex items-center gap-1.5 bg-amber-50 border border-amber-200/80 px-2.5 py-1 rounded-lg text-amber-900">
                    <span className="text-amber-500 font-bold">★</span>
                    <span className="font-extrabold">{currentProp.rating?.toFixed(1)}</span>
                    <span className="text-amber-700 text-[11px]">
                      ({currentProp.ratingCount} {currentProp.ratingCount === 1 ? 'rating' : 'ratings'})
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-lg text-slate-500">
                    <span className="text-slate-400">★</span>
                    <span>No ratings yet</span>
                  </div>
                )}

                {/* Quick Interactive Rating */}
                <div className="flex items-center gap-1 text-[11px] text-slate-500">
                  <span>Rate:</span>
                  {[1, 2, 3, 4, 5].map(star => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => handleRatingSubmit(star)}
                      className={`text-sm hover:scale-125 transition cursor-pointer ${
                        (userRating !== null && userRating >= star) ||
                        (userRating === null && currentProp.rating && currentProp.rating >= star)
                          ? 'text-amber-400'
                          : 'text-slate-300'
                      }`}
                      title={`Rate ${star} star`}
                    >
                      ★
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="sm:text-right shrink-0">
              <div className="flex items-baseline sm:justify-end gap-1.5 flex-wrap">
                {property.listingCategory === 'sale' ? (
                  <>
                    <span className="text-2xl font-black text-amber-800">
                      ${(property.askingPriceUsd || property.rentUsd).toLocaleString()}
                    </span>
                    <span className="text-xs font-semibold text-amber-900 bg-amber-100 px-2 py-0.5 rounded border border-amber-200">
                      {property.paymentType || 'Once off payment'}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-2xl font-black text-emerald-800">
                      ${property.rentUsd}
                    </span>
                    <span className="text-xs text-slate-500">
                      {property.rentBasis ? `/${property.rentBasis.replace('per ', '')}` : '/month'}
                    </span>
                  </>
                )}
              </div>
              {property.listingCategory === 'sale' ? (
                <p className="text-[11px] text-amber-900 font-semibold mt-1">
                  {property.paymentType === 'Installments'
                    ? 'Payment: Installments • Further installments calculations will be done on successful engagement'
                    : 'Payment: Once off purchase'}
                </p>
              ) : (
                <p className="text-[11px] text-slate-500 mt-1">
                  Deposit: ${property.depositUsd} (Refundable)
                </p>
              )}
              {property.agentFeeUsd ? (
                <p className="text-[11px] text-indigo-700 font-semibold mt-0.5 flex items-center justify-end gap-1">
                  <Briefcase className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Agent Fee: ${property.agentFeeUsd.toLocaleString()}</span>
                </p>
              ) : null}
            </div>
          </div>

          {/* Quick Specs Cards */}
          {property.propertyType === 'Land' ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="bg-emerald-50/70 p-3 rounded-xl border border-emerald-200 flex items-center gap-2.5">
                <Maximize2 className="w-5 h-5 text-emerald-700 shrink-0" />
                <div>
                  <p className="text-[11px] text-emerald-800 uppercase font-bold">Land Size</p>
                  <p className="text-sm font-extrabold text-slate-900">
                    {property.landSize
                      ? `${property.landSize.toLocaleString()} ${property.landSizeUnit || 'm²'}`
                      : 'See Details'}
                  </p>
                </div>
              </div>

              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex items-center gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                <div>
                  <p className="text-[11px] text-slate-500 uppercase font-bold">Unit</p>
                  <p className="text-sm font-extrabold text-slate-900">
                    {property.landSizeUnit === 'ha' ? 'Hectares (ha)' : 'Square Meters (m²)'}
                  </p>
                </div>
              </div>

              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex items-center gap-2.5">
                <Calendar className="w-5 h-5 text-emerald-700 shrink-0" />
                <div>
                  <p className="text-[11px] text-slate-500 uppercase font-bold">Availability</p>
                  <p className="text-sm font-extrabold text-slate-900">{property.availability}</p>
                </div>
              </div>

              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex items-center gap-2.5">
                <Tag className="w-5 h-5 text-emerald-700 shrink-0" />
                <div>
                  <p className="text-[11px] text-slate-500 uppercase font-bold">Listing Type</p>
                  <p className="text-sm font-extrabold text-slate-900">
                    {property.listingCategory === 'sale' ? 'For Sale' : 'For Rent'}
                  </p>
                </div>
              </div>
            </div>
          ) : property.propertyType === 'Vehicle' ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="bg-sky-50/70 p-3 rounded-xl border border-sky-200 flex items-center gap-2.5">
                  <Car className="w-5 h-5 text-sky-700 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[11px] text-sky-800 uppercase font-bold">Vehicle Type</p>
                    <p className="text-sm font-extrabold text-slate-900 truncate">
                      {property.vehicleDetails?.vehicleType || 'Vehicle'}
                    </p>
                  </div>
                </div>

                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex items-center gap-2.5">
                  <Gauge className="w-5 h-5 text-sky-700 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[11px] text-slate-500 uppercase font-bold">Mileage</p>
                    <p className="text-sm font-extrabold text-slate-900 truncate">
                      {property.vehicleDetails?.mileage || '—'}
                    </p>
                  </div>
                </div>

                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex items-center gap-2.5">
                  <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[11px] text-slate-500 uppercase font-bold">Condition</p>
                    <p className="text-sm font-extrabold text-slate-900 truncate">
                      {property.vehicleDetails?.condition || '—'}
                    </p>
                  </div>
                </div>

                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex items-center gap-2.5">
                  <Calendar className="w-5 h-5 text-emerald-700 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[11px] text-slate-500 uppercase font-bold">Availability</p>
                    <p className="text-sm font-extrabold text-slate-900 truncate">
                      {property.availability}
                    </p>
                  </div>
                </div>
              </div>

              {property.vehicleDetails && (
                <div className="bg-gradient-to-r from-sky-50 via-slate-50 to-indigo-50 border border-sky-200 rounded-2xl p-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-sky-950 mb-3 flex items-center gap-1.5">
                    <Car className="w-4 h-4 text-sky-700" />
                    Vehicle Specifications
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                    <div className="bg-white/80 p-2.5 rounded-xl border border-sky-100">
                      <span className="block text-[10px] font-bold uppercase text-slate-500">
                        Vehicle Type
                      </span>
                      <span className="font-bold text-slate-900">
                        {property.vehicleDetails.vehicleType}
                      </span>
                    </div>
                    <div className="bg-white/80 p-2.5 rounded-xl border border-sky-100">
                      <span className="block text-[10px] font-bold uppercase text-slate-500">
                        Make & Model
                      </span>
                      <span className="font-bold text-slate-900">
                        {property.vehicleDetails.makeModel}
                      </span>
                    </div>
                    <div className="bg-white/80 p-2.5 rounded-xl border border-sky-100">
                      <span className="block text-[10px] font-bold uppercase text-slate-500">
                        Colour
                      </span>
                      <span className="font-bold text-slate-900">
                        {property.vehicleDetails.colour}
                      </span>
                    </div>
                    <div className="bg-white/80 p-2.5 rounded-xl border border-sky-100">
                      <span className="block text-[10px] font-bold uppercase text-slate-500">
                        Condition
                      </span>
                      <span className="font-bold text-slate-900">
                        {property.vehicleDetails.condition}
                      </span>
                    </div>
                    <div className="bg-white/80 p-2.5 rounded-xl border border-sky-100">
                      <span className="block text-[10px] font-bold uppercase text-slate-500">
                        Current Mileage (Odometer)
                      </span>
                      <span className="font-bold text-slate-900">
                        {property.vehicleDetails.mileage}
                      </span>
                    </div>
                    {property.vehicleDetails.fuelGauge && (
                      <div className="bg-white/80 p-2.5 rounded-xl border border-sky-100">
                        <span className="block text-[10px] font-bold uppercase text-slate-500">
                          Fuel Gauge
                        </span>
                        <span className="font-bold text-slate-900">
                          {property.vehicleDetails.fuelGauge}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex items-center gap-2.5">
                  <Bed className="w-5 h-5 text-emerald-700 shrink-0" />
                  <div>
                    <p className="text-[11px] text-slate-500 uppercase font-bold">Bedrooms</p>
                    <p className="text-sm font-extrabold text-slate-900">{property.bedrooms} Bed</p>
                  </div>
                </div>

                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex items-center gap-2.5">
                  <Bath className="w-5 h-5 text-emerald-700 shrink-0" />
                  <div>
                    <p className="text-[11px] text-slate-500 uppercase font-bold">Bathrooms</p>
                    <p className="text-sm font-extrabold text-slate-900">{property.bathrooms} Bath</p>
                  </div>
                </div>

                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex items-center gap-2.5">
                  <Calendar className="w-5 h-5 text-emerald-700 shrink-0" />
                  <div>
                    <p className="text-[11px] text-slate-500 uppercase font-bold">Availability</p>
                    <p className="text-sm font-extrabold text-slate-900">{property.availability}</p>
                  </div>
                </div>

                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex items-center gap-2.5">
                  <Zap className="w-5 h-5 text-emerald-700 shrink-0" />
                  <div>
                    <p className="text-[11px] text-slate-500 uppercase font-bold">ZESA Meter</p>
                    <p className="text-sm font-extrabold text-slate-900">Prepaid</p>
                  </div>
                </div>
              </div>

              {/* Zimbabwe Utility Guarantee Highlights */}
              <div className="bg-gradient-to-r from-emerald-50 via-teal-50 to-cyan-50 border border-emerald-200 rounded-2xl p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-900 mb-2 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-700" />
                  Zimbabwe Infrastructure Verification
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="flex items-start gap-2 bg-white/70 p-2.5 rounded-xl border border-emerald-100">
                    <Sun className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <strong className="text-slate-900">Solar Power System:</strong>
                      <p className="text-slate-600 text-[11px]">
                        Installed with battery backup so WiFi, refrigeration & lighting stay active during load shedding.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2 bg-white/70 p-2.5 rounded-xl border border-emerald-100">
                    <Droplet className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                    <div>
                      <strong className="text-slate-900">Reliable Borehole & Tank:</strong>
                      <p className="text-slate-600 text-[11px]">
                        Prolific borehole water connected to pressure booster pump and high-capacity storage tank.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Description */}
          <div>
            <h3 className="text-sm font-bold text-slate-900 mb-2">About This Property</h3>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed whitespace-pre-line">
              {property.description}
            </p>
          </div>

          {/* Amenities Grid */}
          <div>
            <h3 className="text-sm font-bold text-slate-900 mb-2.5">Included Amenities</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {property.amenities.map((amenity, idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-2 p-2 bg-slate-50 border border-slate-200/80 rounded-xl text-xs text-slate-700"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>{amenity}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Purchase Terms / Move-in Cost Estimator (Requirement 1: Remove move-in calculator for sale listings) */}
          {property.listingCategory === 'sale' ? (
            <div className="bg-amber-50/80 border border-amber-200 rounded-2xl p-4 space-y-2">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-amber-600 text-white">
                  <Tag className="w-4 h-4" />
                </div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-amber-950">
                  {property.paymentType === 'Installments'
                    ? 'Installment Purchase Option'
                    : 'Full Once-Off Purchase'}
                </h4>
              </div>
              {property.paymentType === 'Installments' ? (
                <div className="space-y-1 text-xs">
                  <p className="font-extrabold text-amber-950 text-xs">
                    Further installments calculations will be done on successful engagement.
                  </p>
                  <p className="text-[11px] text-amber-800 leading-relaxed">
                    Submit your WhatsApp purchase enquiry order or contact the seller to structure initial deposit, monthly installment amounts, and agreement schedule.
                  </p>
                </div>
              ) : (
                <div className="space-y-1 text-xs text-amber-900">
                  <p className="font-bold text-amber-950">
                    Full Purchase Price: ${(property.askingPriceUsd || property.rentUsd).toLocaleString()} USD
                  </p>
                  <p className="text-[11px] text-amber-800 leading-relaxed">
                    Full once-off purchase payable upon execution of Agreement of Sale and title deeds transfer verification.
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Calculator className="w-4 h-4 text-emerald-700" />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                    Move-In Budget Estimator
                  </h4>
                </div>
                <button
                  onClick={() => setShowCalculator(!showCalculator)}
                  className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                >
                  {showCalculator ? 'Hide' : 'Calculate'}
                </button>
              </div>

              {showCalculator && (
                <div className="space-y-3 pt-2 text-xs text-slate-700 border-t border-slate-200">
                  <div className="flex items-center justify-between">
                    <span>Advance Rent Months:</span>
                    <div className="flex items-center gap-2">
                      {[1, 2, 3].map(m => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setMonthsAdvance(m)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                            monthsAdvance === m
                              ? 'bg-emerald-700 text-white'
                              : 'bg-white border border-slate-300 text-slate-700'
                          }`}
                        >
                          {m} mo
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1 bg-white p-3 rounded-xl border border-slate-200">
                    <div className="flex justify-between">
                      <span>1st Month Rent ({monthsAdvance}x):</span>
                      <span className="font-semibold">${property.rentUsd * monthsAdvance}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Security Deposit (Refundable):</span>
                      <span className="font-semibold">${property.depositUsd}</span>
                    </div>
                    <div className="flex justify-between border-t border-slate-100 pt-1.5 font-bold text-slate-900 text-sm">
                      <span>Estimated Total Move-in:</span>
                      <span className="text-emerald-800">${totalMoveInCost}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 italic text-center pt-2 border-t border-dashed border-slate-200 mt-1">
                      In some cases, agents fees may apply.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Landlord Contact Card (Phone & WhatsApp gated behind Sign In to protect PII) */}
          <div className="bg-slate-900 text-white rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div>
              <p className="text-[10px] text-slate-400 uppercase tracking-widest font-bold">
                Advertised By Landlord / Agent
              </p>
              <h4 className="text-base font-bold text-white mt-0.5">
                {property.landlordName}
              </h4>
              {isGuest ? (
                <p className="text-xs text-amber-300 mt-0.5 flex items-center gap-1">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>Sign in to view verified phone & WhatsApp contact details</span>
                </p>
              ) : (
                <p className="text-xs text-slate-300 mt-0.5">
                  Phone: {activeLandlordPhone || 'Contact via App Chat'}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              {isGuest ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    if (onOpenAuthModal) onOpenAuthModal();
                  }}
                  className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" />
                  Sign In to Contact Owner
                </button>
              ) : (
                <>
                  {cleanPhone && (
                    <>
                      <a
                        href={`tel:${cleanPhone}`}
                        onClick={() => recordPropertyView(property.id, 'cta_click')}
                        className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 bg-white text-slate-900 hover:bg-slate-100 text-xs font-bold px-3 py-2 rounded-xl transition cursor-pointer"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        Call
                      </a>

                      <a
                        href={`https://wa.me/${cleanPhone}?text=${encodeURIComponent(
                          property.listingCategory === 'sale'
                            ? `Hello ${property.landlordName}, I would like to formally enquire about ${property.name}, in ${property.suburb}, ${property.city}. I am Interested to buy, Please reply confirming if the property is still available for sell and the terms of Purchase`
                            : `Hello ${property.landlordName}, I am inquiring about your rental property "${property.name}" on Comfort Property Listings.`
                        )}`}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => recordPropertyView(property.id, 'cta_click')}
                        className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3 py-2 rounded-xl transition cursor-pointer"
                      >
                        WhatsApp
                      </a>
                    </>
                  )}

                  <button
                    onClick={() => {
                      recordPropertyView(property.id, 'chat_click');
                      onClose();
                      onStartChat(property.landlordId, property.landlordName, property.id);
                    }}
                    className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold px-3 py-2 rounded-xl transition border border-slate-700 cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    App Chat
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Safety Report & Rental Maintenance Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs">
            <span className="text-slate-600">
              Need repairs on this listing or spotted an issue?
            </span>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {property.listingCategory !== 'sale' && (
                <button
                  type="button"
                  onClick={() => {
                    if (isGuest || !currentUser || currentUser.id === 'guest_explorer') {
                      showToast('Please sign in to submit a repair or maintenance ticket.');
                      if (onOpenAuthModal) onOpenAuthModal();
                      return;
                    }
                    setShowMaintenanceModal(true);
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg font-bold transition cursor-pointer"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span>Report Repair / Maintenance</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowReportModal(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg font-bold transition cursor-pointer"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>Report Listing</span>
              </button>
            </div>
          </div>

          {/* Sales Transaction Disclaimer Note (Requirement 2) */}
          {property.listingCategory === 'sale' && (
            <div className="p-4 bg-amber-50 border border-amber-300 rounded-2xl text-amber-950 space-y-1.5 shadow-2xs">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
                <span className="font-extrabold text-xs">
                  Important Sales & Legal Paperwork Disclaimer:
                </span>
              </div>
              <p className="text-xs leading-relaxed text-amber-900 font-medium">
                On selling properties, verify all paperwork and proof of payments and make sure you make Agreements of Sale documents before any transactions is finalised. This application does not guarantee any Agreement of Sale or Proof of Payment whatsoever.
              </p>
            </div>
          )}
        </div>

        {/* Footer Fixed Actions */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
          <div className="text-xs">
            <span className="text-slate-500">
              {property.listingCategory === 'sale' ? 'Asking Price: ' : 'Rent: '}
            </span>
            <span className="font-extrabold text-slate-900 text-base">
              ${(property.askingPriceUsd || property.rentUsd).toLocaleString()}
            </span>
            {property.listingCategory !== 'sale' && <span className="text-slate-400">/mo</span>}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                recordPropertyView(property.id, 'apply_click');
                setShowApplyModal(true);
              }}
              className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs sm:text-sm px-5 py-2.5 rounded-xl shadow-sm transition active:scale-95 cursor-pointer"
            >
              {property.listingCategory === 'sale' ? 'Inquire to Purchase' : 'Apply for Rental'}
            </button>
          </div>
        </div>
      </div>

      {/* Apply for Rental Modal */}
      <RentalApplicationModal
        property={currentProp}
        isOpen={showApplyModal}
        onClose={() => setShowApplyModal(false)}
        onSuccess={() => showToast('Application submitted on WhatsApp & recorded!')}
        onOpenAuthModal={() => {
          setShowApplyModal(false);
          onClose();
          if (onOpenAuthModal) onOpenAuthModal();
        }}
      />

      {/* Social Platform Share Modal */}
      {showShareModal && (
        <ShareModal
          isOpen={showShareModal}
          onClose={() => setShowShareModal(false)}
          property={currentProp}
        />
      )}

      {/* Listing Safety Report Modal */}
      {showReportModal && (
        <PropertyReportModal
          property={currentProp}
          isOpen={showReportModal}
          onClose={() => setShowReportModal(false)}
          onRequireAuth={() => {
            onClose();
            if (onOpenAuthModal) onOpenAuthModal();
          }}
        />
      )}

      {/* Property-Attached Repair / Maintenance Ticket Modal */}
      {showMaintenanceModal && (
        <div className="fixed inset-0 z-70 flex items-center justify-center bg-black/65 p-3 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl p-5 space-y-3 animate-in zoom-in-95 duration-150 my-auto">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-blue-50 text-blue-700">
                  <Wrench className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="font-extrabold text-sm text-slate-900">
                    Submit Repair / Maintenance Ticket
                  </h4>
                  <p className="text-[11px] text-slate-500 truncate max-w-[230px]">
                    Attached to: {currentProp.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowMaintenanceModal(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitPropertyMaintenance} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Category</label>
                  <select
                    value={maintCategory}
                    onChange={e => setMaintCategory(e.target.value as MaintenanceCategory)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-xl bg-white"
                  >
                    <option value="Plumbing">Plumbing</option>
                    <option value="Electrical">Electrical</option>
                    <option value="Solar / Power">Solar / Power</option>
                    <option value="Borehole / Water">Borehole / Water</option>
                    <option value="Damage Report">Damage Report</option>
                    <option value="Security / Locks">Security / Locks</option>
                    <option value="Roof / Ceiling">Roof / Ceiling</option>
                    <option value="General Request">General Request</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Urgency</label>
                  <select
                    value={maintUrgency}
                    onChange={e => setMaintUrgency(e.target.value as MaintenanceUrgency)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-xl bg-white"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High (Urgent)</option>
                    <option value="emergency">Emergency</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Issue Summary *</label>
                <input
                  type="text"
                  required
                  maxLength={150}
                  placeholder="e.g. Leaking geyser valve in bathroom"
                  value={maintTitle}
                  onChange={e => setMaintTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Details *</label>
                <textarea
                  rows={3}
                  required
                  maxLength={3000}
                  placeholder="Describe the repair or maintenance issue..."
                  value={maintDescription}
                  onChange={e => setMaintDescription(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowMaintenanceModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-xl font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={maintSubmitting}
                  className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white rounded-xl font-bold cursor-pointer"
                >
                  {maintSubmitting ? 'Sending...' : 'Submit Ticket & Notify Owner'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Interactive Zoomable Photo Lightbox (Pinch-Zoom + Click-to-Zoom 2x) */}
      {isLightboxOpen && (() => {
        const defaultFallback = getDefaultPlaceholderForPropertyType(currentProp.propertyType);
        const safePhotos = getDisplayListingPhotos(currentProp.photos, currentProp.propertyType);
        const boundedIdx = Math.min(activePhotoIdx, Math.max(0, safePhotos.length - 1));
        const currentPhoto = safePhotos[boundedIdx] || safePhotos[0] || defaultFallback;
        return (
          <div
            className="fixed inset-0 z-[80] bg-black/95 flex flex-col justify-between p-3 sm:p-6"
            onClick={() => setIsLightboxOpen(false)}
          >
            <div className="flex items-center justify-between text-white">
              <span className="text-xs sm:text-sm font-bold truncate max-w-[65%]">
                {currentProp.name} ({boundedIdx + 1} / {safePhotos.length})
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={e => {
                    e.stopPropagation();
                    setLightboxZoomed(z => !z);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  {lightboxZoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
                  <span>{lightboxZoomed ? 'Reset Zoom' : 'Zoom 2x'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsLightboxOpen(false)}
                  className="p-2 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div
              className="flex-1 flex items-center justify-center overflow-auto my-3 touch-pinch-zoom"
              onClick={e => e.stopPropagation()}
            >
              <img
                src={currentPhoto}
                alt={property.name}
                onClick={() => setLightboxZoomed(z => !z)}
                onError={e => {
                  (e.currentTarget as HTMLImageElement).src = defaultFallback;
                }}
                className={`max-h-[82vh] max-w-full rounded-xl transition-transform duration-200 select-none ${
                  lightboxZoomed ? 'scale-150 sm:scale-200 cursor-zoom-out' : 'object-contain cursor-zoom-in'
                }`}
              />
            </div>

            {safePhotos.length > 1 && (
              <div className="flex items-center justify-center gap-4" onClick={e => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => {
                    setLightboxZoomed(false);
                    setActivePhotoIdx(prev => (prev - 1 + safePhotos.length) % safePhotos.length);
                  }}
                  className="p-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <span className="text-xs text-slate-300 font-semibold">
                  Tap image to zoom • Pinch to zoom supported
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setLightboxZoomed(false);
                    setActivePhotoIdx(prev => (prev + 1) % safePhotos.length);
                  }}
                  className="p-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
};
