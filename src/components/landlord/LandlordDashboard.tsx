import React, { useState } from 'react';
import { Property, Tenant, RentPayment, RentalApplication, NotificationItem } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import { db as firestoreDb, auth, sanitizeForFirestore } from '../../db/firebase';
import { doc, updateDoc, setDoc, deleteDoc, deleteField } from 'firebase/firestore';
import { offlineSyncService } from '../../services/offlineSync';
import { firebaseSyncService } from '../../services/firebaseSync';
import { TenantManagement } from './TenantManagement';
import { RentCollection } from './RentCollection';
import { LeaseManagement } from './LeaseManagement';
import { MaintenanceTracker } from './MaintenanceTracker';
import { CreateListingModal } from '../listings/CreateListingModal';
import { PropertyDetails } from '../listings/PropertyDetails';
import { TenantOffersSection } from '../tenants/TenantOffersSection';
import { ClassifiedAdsManager } from '../admin/ClassifiedAdsManager';
import {
  getPrimaryListingPhoto,
  isPlaceholderPhoto,
  stripPlaceholderPhotos,
  getDefaultPlaceholderForPropertyType,
} from '../../utils/listingImages';
import {
  Building2,
  Users,
  DollarSign,
  Wrench,
  FileText,
  TrendingUp,
  AlertCircle,
  Plus,
  CheckCircle2,
  Edit3,
  Trash2,
  Eye,
  Star,
  Clock,
  Check,
  RotateCcw,
  ExternalLink,
  MessageSquare,
  Calendar,
  Phone,
  Mail,
  UserCheck,
  CheckCircle,
  Image as ImageIcon,
} from 'lucide-react';

interface LandlordDashboardProps {
  onOpenCreateListing: () => void;
  onOpenCreatePropertyNeeded?: () => void;
  onStartChat: (recipientId: string, recipientName: string) => void;
  initialSubTab?: string;
  highlightedOfferId?: string;
}

export const LandlordDashboard: React.FC<LandlordDashboardProps> = ({
  onOpenCreateListing,
  onOpenCreatePropertyNeeded,
  onStartChat,
  initialSubTab,
  highlightedOfferId,
}) => {
  const { currentUser, role, isGuest } = useAuth();
  const isTenant = role === 'tenant';

  const resolveSubTab = (tab?: string) => {
    if (tab === 'offers' || tab === 'property_offers') return 'property_offers' as const;
    if (tab === 'maintenance') return 'maintenance' as const;
    if (tab === 'applications' && role !== 'tenant') return 'applications' as const;
    if (tab === 'properties' && role !== 'tenant') return 'properties' as const;
    if (tab === 'tenants' && role !== 'tenant') return 'tenants' as const;
    if (tab === 'rent') return 'rent' as const;
    if (tab === 'leases') return 'leases' as const;
    if (tab === 'classified_ads') return 'classified_ads' as const;
    if (tab === 'overview') return 'overview' as const;
    return null;
  };

  const [activeSubTab, setActiveSubTab] = useState<
    'overview' | 'properties' | 'applications' | 'tenants' | 'rent' | 'leases' | 'maintenance' | 'property_offers' | 'classified_ads'
  >(() => {
    return resolveSubTab(initialSubTab) || (role === 'tenant' ? 'property_offers' : 'overview');
  });

  React.useEffect(() => {
    const resolved = resolveSubTab(initialSubTab);
    if (resolved) {
      setActiveSubTab(resolved);
    }
  }, [initialSubTab, role]);

  React.useEffect(() => {
    firebaseSyncService.refreshPublicCatalog(false);
  }, []);

  const [editingProperty, setEditingProperty] = useState<Property | null>(null);
  const [editingFocusPhotos, setEditingFocusPhotos] = useState(false);
  const [previewingProperty, setPreviewingProperty] = useState<Property | null>(null);
  const [propertyToDelete, setPropertyToDelete] = useState<{ id: string; name: string } | null>(null);
  const [dashboardNotice, setDashboardNotice] = useState<string | null>(null);

  const showNotice = (msg: string) => {
    setDashboardNotice(msg);
    setTimeout(() => setDashboardNotice(null), 4000);
  };

  // Load incoming offers count for tenant
  const pendingOffersCount: number =
    useLiveQuery(
      async () => {
        if (!currentUser) return 0;
        return db.propertyOffers
          .where('tenantId')
          .equals(currentUser.id)
          .filter(o => o.status === 'pending')
          .count();
      },
      [currentUser?.id],
      0
    ) || 0;

  // Load properties
  const properties: Property[] =
    useLiveQuery(
      async () => {
        if (!currentUser) return [];
        return db.properties.where('landlordId').equals(currentUser.id).toArray();
      },
      [currentUser?.id],
      []
    ) || [];

  // Load applications for landlord properties
  const applications: RentalApplication[] =
    useLiveQuery(
      async () => {
        if (!currentUser) return [];
        return db.applications
          .where('landlordId')
          .equals(currentUser.id)
          .reverse()
          .sortBy('appliedAt');
      },
      [currentUser?.id],
      []
    ) || [];

  // Load tenants
  const tenants: Tenant[] =
    useLiveQuery(
      async () => {
        if (!currentUser) return [];
        return db.tenants.where('landlordId').equals(currentUser.id).toArray();
      },
      [currentUser?.id],
      []
    ) || [];

  // Load payments
  const payments: RentPayment[] =
    useLiveQuery(
      async () => {
        if (!currentUser) return [];
        return db.rentPayments.where('landlordId').equals(currentUser.id).toArray();
      },
      [currentUser?.id],
      []
    ) || [];

  const pendingApplicationsCount = applications.filter(a => a.status === 'pending').length;

  // Load maintenance (open tickets where user is either listing owner or tenant reporter)
  const openMaintenance: number =
    useLiveQuery(
      async () => {
        if (!currentUser) return 0;
        const [asLandlord, asTenant] = await Promise.all([
          db.maintenanceRequests.where('landlordId').equals(currentUser.id).toArray(),
          db.maintenanceRequests.where('tenantId').equals(currentUser.id).toArray(),
        ]);
        const seen = new Set<string>();
        let openCount = 0;
        for (const item of [...asLandlord, ...asTenant]) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            if (item.status !== 'resolved' && item.status !== 'closed') {
              openCount++;
            }
          }
        }
        return openCount;
      },
      [currentUser?.id],
      0
    ) || 0;

  // Real stats calculations
  const totalViews = properties.reduce((sum, p) => sum + (p.views || 0), 0);
  const ratedProperties = properties.filter(p => (p.ratingCount || 0) > 0);
  const avgRating =
    ratedProperties.length > 0
      ? (
          ratedProperties.reduce((sum, p) => sum + (p.rating || 0), 0) /
          ratedProperties.length
        ).toFixed(1)
      : '5.0';

  // Revenue metrics
  const monthlyRevenueExpected = tenants.reduce((sum, t) => sum + t.rentAmount, 0);
  const monthlyRevenueCollected = payments
    .filter(p => p.status === 'paid')
    .reduce((sum, p) => sum + p.amount, 0);

  const occupancyRate =
    properties.length > 0
      ? Math.min(100, Math.round((tenants.length / Math.max(1, properties.length * 2)) * 100))
      : 100;

  const isTenantView = role === 'tenant';

  // One-tap toggle Taken / Occupied (24hr countdown)
  const handleToggleOccupied = async (property: Property) => {
    const isNowOccupied = property.availability !== 'Occupied';
    const now = Date.now();

    if (!isNowOccupied) {
      const updates = {
        availability: 'Immediate' as const,
        occupiedAt: 0,
        updatedAt: now,
      };

      await db.properties.update(property.id, updates);

      if (navigator.onLine) {
        try {
          await firebaseSyncService.trackCloudSync(async () => {
            await updateDoc(doc(firestoreDb, 'properties', property.id), {
              ...sanitizeForFirestore(updates),
              landlordPhone: deleteField(),
              landlordEmail: deleteField(),
            });
          });
        } catch (err) {
          console.warn('Could not sync availability update online, enqueued:', err);
          await offlineSyncService.enqueueAction('update_listing', { id: property.id, ...updates });
        }
      } else {
        await offlineSyncService.enqueueAction('update_listing', { id: property.id, ...updates });
      }

      showNotice(`"${property.name}" is now marked Available and active in public search.`);
    } else {
      const updates = {
        availability: 'Occupied' as const,
        occupiedAt: now,
        updatedAt: now,
      };

      await db.properties.update(property.id, updates);

      if (navigator.onLine) {
        try {
          await firebaseSyncService.trackCloudSync(async () => {
            await updateDoc(doc(firestoreDb, 'properties', property.id), {
              ...sanitizeForFirestore(updates),
              landlordPhone: deleteField(),
              landlordEmail: deleteField(),
            });
          });
        } catch (err) {
          console.warn('Could not sync availability update online, enqueued:', err);
          await offlineSyncService.enqueueAction('update_listing', { id: property.id, ...updates });
        }
      } else {
        await offlineSyncService.enqueueAction('update_listing', { id: property.id, ...updates });
      }

      showNotice(
        `"${property.name}" marked Taken/Occupied. It will remain visible for 24 hours in listings then automatically archive from public search.`
      );
    }
  };

  const getTakenStatus = (property: Property) => {
    if (property.availability !== 'Occupied' || !property.occupiedAt) {
      return null;
    }
    const elapsed = Date.now() - property.occupiedAt;
    const remainingMs = 24 * 60 * 60 * 1000 - elapsed;
    if (remainingMs <= 0) {
      return {
        isExpired: true,
        text: 'Expired from Public Search (>24h)',
      };
    }
    const hours = Math.floor(remainingMs / (1000 * 60 * 60));
    const mins = Math.floor((remainingMs % (1000 * 60 * 60)) / (1000 * 60));
    return {
      isExpired: false,
      text: `Taken • Disappears in ${hours}h ${mins}m`,
    };
  };

  const confirmDeleteProperty = async () => {
    if (!propertyToDelete) return;
    const id = propertyToDelete.id;
    const name = propertyToDelete.name;

    await db.properties.delete(id);
    await db.savedProperties.where('propertyId').equals(id).delete();
    await db.applications.where('propertyId').equals(id).delete();
    if (navigator.onLine) {
      try {
        await firebaseSyncService.trackCloudSync(async () => {
          await deleteDoc(doc(firestoreDb, 'properties', id));
        });
      } catch (err) {
        console.warn('Could not delete property from Firestore immediately:', err);
      }
    }

    showNotice(`Property "${name}" has been permanently deleted.`);
    setPropertyToDelete(null);
  };

  const handleUpdateApplicationStatus = async (
    app: RentalApplication,
    newStatus: 'approved' | 'rejected'
  ) => {
    await db.applications.update(app.id, { status: newStatus });

    if (auth.currentUser && navigator.onLine) {
      try {
        await firebaseSyncService.trackCloudSync(() =>
          updateDoc(doc(firestoreDb, 'applications', app.id), { status: newStatus })
        );
      } catch (err) {
        console.warn('Application status update note:', err);
        await offlineSyncService.enqueueAction('submit_application', { ...app, status: newStatus });
      }
    } else {
      await offlineSyncService.enqueueAction('submit_application', { ...app, status: newStatus });
    }

    const now = Date.now();
    const notifId = `notif_app_upd_${app.id}_${newStatus}`;
    const notifItem: NotificationItem = {
      id: notifId,
      userId: app.applicantId,
      title: `Application ${newStatus === 'approved' ? 'Approved!' : 'Declined'}: ${app.propertyName}`,
      message: `Your application for "${app.propertyName}" has been ${newStatus} by the property owner.`,
      type: 'application_update',
      read: false,
      timestamp: now,
      actionUrl: `listings?propertyId=${app.propertyId}`,
    };

    if (auth.currentUser && navigator.onLine) {
      try {
        await firebaseSyncService.trackCloudSync(() =>
          setDoc(doc(firestoreDb, 'notifications', notifId), sanitizeForFirestore(notifItem), { merge: true })
        );
      } catch (err) {
        console.warn('Could not send application decision notification immediately, queued:', err);
        await offlineSyncService.enqueueAction('send_notification', notifItem);
      }
    } else {
      await offlineSyncService.enqueueAction('send_notification', notifItem);
    }

    showNotice(`Application from ${app.applicantName} marked ${newStatus.toUpperCase()}. Applicant notified.`);
  };

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-4 py-4 space-y-4">
      {/* Toast Notice */}
      {dashboardNotice && (
        <div className="bg-emerald-800 text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-md flex items-center justify-between animate-in fade-in duration-200">
          <span>{dashboardNotice}</span>
          <button
            onClick={() => setDashboardNotice(null)}
            className="text-emerald-200 hover:text-white ml-2 text-xs font-bold"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Header Banner */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
            {isGuest ? 'Guest View Mode' : isTenantView ? 'Tenant Portal' : 'Property Management Suite'}
          </span>
          <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight mt-1">
            {isTenantView ? 'My Tenancy & Accommodation' : 'Listings Management'}
          </h1>
          <p className="text-xs text-slate-500">
            {isGuest
              ? 'Guest access is read-only. Guests are permitted to apply for rentals; listing management is restricted to registered landlords.'
              : isTenantView
              ? 'View your rent receipts, submit repair tickets, and inspect lease terms offline.'
              : 'Full CRUD management: Create, read, update, delete, one-tap mark taken (24h visibility), and real-time view tracking.'}
          </p>
        </div>

        {!isTenantView && !isGuest && (
          <button
            onClick={onOpenCreateListing}
            className="flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold shadow-2xs transition self-start sm:self-auto cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>+ Add Property Listing</span>
          </button>
        )}

        {isTenantView && !isGuest && onOpenCreatePropertyNeeded && (
          <button
            onClick={onOpenCreatePropertyNeeded}
            className="flex items-center gap-1.5 px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-bold shadow-2xs transition self-start sm:self-auto cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>+ Create Rental Property Needed</span>
          </button>
        )}
      </div>

      {/* Guest Mode Restriction Notice Banner */}
      {isGuest && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div>
            <h4 className="font-bold text-amber-900">Guest Browsing Active (Strict Permissions)</h4>
            <p className="text-amber-800 text-[11px] mt-0.5">
              You are exploring without an account with read-only permissions. You can view all listings and apply for rentals freely. To manage properties, leases, or tenancies, switch to a Landlord account.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenCreateListing}
            className="px-3.5 py-1.5 bg-amber-800 hover:bg-amber-900 text-white font-bold rounded-xl text-xs transition cursor-pointer self-start sm:self-auto shrink-0"
          >
            Sign In / Add Property
          </button>
        </div>
      )}

      {/* KPI Cards (Landlord / Manager view) with Real Views & Ratings Stats */}
      {!isTenantView && (
        <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs">
            <div className="flex items-center justify-between text-slate-400">
              <span className="text-[10px] font-bold uppercase tracking-wider">
                Properties / Units
              </span>
              <Building2 className="w-4 h-4 text-emerald-700" />
            </div>
            <p className="text-xl font-black text-slate-900 mt-1">
              {properties.length}{' '}
              <span className="text-xs text-slate-400 font-normal">Managed</span>
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {tenants.length} occupied units
            </p>
          </div>

          <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs">
            <div className="flex items-center justify-between text-slate-400">
              <span className="text-[10px] font-bold uppercase tracking-wider">
                Real Stats: Views
              </span>
              <Eye className="w-4 h-4 text-blue-600" />
            </div>
            <p className="text-xl font-black text-blue-800 mt-1">
              {totalViews}{' '}
              <span className="text-xs text-slate-400 font-normal">Real Views</span>
            </p>
            <p className="text-[11px] text-blue-600 font-semibold mt-0.5">
              Across all your listings
            </p>
          </div>

          <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs">
            <div className="flex items-center justify-between text-slate-400">
              <span className="text-[10px] font-bold uppercase tracking-wider">
                Average Rating
              </span>
              <Star className="w-4 h-4 text-amber-500 fill-amber-400" />
            </div>
            <p className="text-xl font-black text-amber-700 mt-1">
              {avgRating} <span className="text-xs text-slate-400 font-normal">/ 5.0</span>
            </p>
            <p className="text-[11px] text-amber-600 font-semibold mt-0.5">
              Tenant verified ratings
            </p>
          </div>

          <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs">
            <div className="flex items-center justify-between text-slate-400">
              <span className="text-[10px] font-bold uppercase tracking-wider">
                Monthly Expected
              </span>
              <DollarSign className="w-4 h-4 text-emerald-700" />
            </div>
            <p className="text-xl font-black text-slate-900 mt-1">
              ${monthlyRevenueExpected}{' '}
              <span className="text-xs text-slate-400 font-normal">USD</span>
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              ${monthlyRevenueCollected} collected
            </p>
          </div>

          <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs col-span-2 lg:col-span-1">
            <div className="flex items-center justify-between text-slate-400">
              <span className="text-[10px] font-bold uppercase tracking-wider">
                Applications
              </span>
              <FileText className="w-4 h-4 text-emerald-600" />
            </div>
            <p className="text-xl font-black text-emerald-800 mt-1">
              {applications.length}{' '}
              <span className="text-xs text-slate-400 font-normal">Received</span>
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {openMaintenance} open repair tickets
            </p>
          </div>
        </div>
      )}

      {/* Sub-tab Navigation (3 side by side per row, wrapping cleanly without overflow on phone view) */}
      <div className="grid grid-cols-3 gap-1.5 sm:gap-2 bg-slate-100 p-1.5 rounded-2xl w-full max-w-full overflow-hidden">
        {/* Primary Tab for Tenant: Property Owners Offers */}
        {isTenantView && (
          <button
            onClick={() => setActiveSubTab('property_offers')}
            className={`w-full min-w-0 min-h-[42px] px-1.5 sm:px-3 py-2 text-[11px] sm:text-xs font-bold rounded-xl transition text-center cursor-pointer flex items-center justify-center gap-1 leading-tight ${
              activeSubTab === 'property_offers'
                ? 'bg-teal-700 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 bg-white/70'
            }`}
          >
            <span className="break-words">Property Owners Offers</span>
            {pendingOffersCount > 0 && (
              <span
                className={`shrink-0 px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                  activeSubTab === 'property_offers' ? 'bg-white text-teal-800' : 'bg-teal-700 text-white animate-pulse'
                }`}
              >
                {pendingOffersCount}
              </span>
            )}
          </button>
        )}

        <button
          onClick={() => setActiveSubTab('overview')}
          className={`w-full min-w-0 min-h-[42px] px-1.5 sm:px-3 py-2 text-[11px] sm:text-xs font-bold rounded-xl transition text-center cursor-pointer flex items-center justify-center leading-tight ${
            activeSubTab === 'overview'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <span className="break-words">Overview</span>
        </button>

        {!isTenantView && (
          <button
            onClick={() => setActiveSubTab('properties')}
            className={`w-full min-w-0 min-h-[42px] px-1.5 sm:px-3 py-2 text-[11px] sm:text-xs font-bold rounded-xl transition text-center cursor-pointer flex items-center justify-center leading-tight ${
              activeSubTab === 'properties'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span className="break-words">My Listings ({properties.length})</span>
          </button>
        )}

        {!isTenantView && (
          <button
            onClick={() => setActiveSubTab('applications')}
            className={`w-full min-w-0 min-h-[42px] px-1.5 sm:px-3 py-2 text-[11px] sm:text-xs font-bold rounded-xl transition text-center cursor-pointer flex items-center justify-center gap-1 leading-tight ${
              activeSubTab === 'applications'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span className="break-words">Applications ({applications.length})</span>
            {pendingApplicationsCount > 0 && (
              <span className="shrink-0 px-1.5 py-0.2 rounded-full text-[10px] font-black bg-emerald-600 text-white animate-pulse">
                {pendingApplicationsCount}
              </span>
            )}
          </button>
        )}

        {!isTenantView && (
          <button
            onClick={() => setActiveSubTab('tenants')}
            className={`w-full min-w-0 min-h-[42px] px-1.5 sm:px-3 py-2 text-[11px] sm:text-xs font-bold rounded-xl transition text-center cursor-pointer flex items-center justify-center leading-tight ${
              activeSubTab === 'tenants'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span className="break-words">Tenants ({tenants.length})</span>
          </button>
        )}

        <button
          onClick={() => setActiveSubTab('rent')}
          className={`w-full min-w-0 min-h-[42px] px-1.5 sm:px-3 py-2 text-[11px] sm:text-xs font-bold rounded-xl transition text-center cursor-pointer flex items-center justify-center leading-tight ${
            activeSubTab === 'rent'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <span className="break-words">Rent & Receipts</span>
        </button>

        <button
          onClick={() => setActiveSubTab('leases')}
          className={`w-full min-w-0 min-h-[42px] px-1.5 sm:px-3 py-2 text-[11px] sm:text-xs font-bold rounded-xl transition text-center cursor-pointer flex items-center justify-center leading-tight ${
            activeSubTab === 'leases'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <span className="break-words">Leases</span>
        </button>

        <button
          onClick={() => setActiveSubTab('maintenance')}
          className={`w-full min-w-0 min-h-[42px] px-1.5 sm:px-3 py-2 text-[11px] sm:text-xs font-bold rounded-xl transition text-center cursor-pointer flex items-center justify-center gap-1 leading-tight ${
            activeSubTab === 'maintenance'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <span className="break-words">Repairs ({openMaintenance})</span>
          {openMaintenance > 0 && (
            <span className="shrink-0 w-2 h-2 rounded-full bg-amber-500 animate-pulse" aria-hidden="true" />
          )}
        </button>

        {!isTenantView && (
          <button
            onClick={() => setActiveSubTab('property_offers')}
            className={`w-full min-w-0 min-h-[42px] px-1.5 sm:px-3 py-2 text-[11px] sm:text-xs font-bold rounded-xl transition text-center cursor-pointer flex items-center justify-center gap-1 leading-tight ${
              activeSubTab === 'property_offers'
                ? 'bg-teal-700 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span className="break-words">Tenant Demands & Offers</span>
          </button>
        )}

        {(currentUser?.email === 'comfort.designszw@gmail.com' || currentUser?.role === 'admin') && (
          <button
            onClick={() => setActiveSubTab('classified_ads')}
            className={`w-full min-w-0 min-h-[42px] px-1.5 sm:px-3 py-2 text-[11px] sm:text-xs font-bold rounded-xl transition text-center cursor-pointer flex items-center justify-center gap-1 leading-tight ${
              activeSubTab === 'classified_ads'
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span className="break-words">Classified & Promo Ads</span>
          </button>
        )}
      </div>

      {/* Subtab Contents */}
      {activeSubTab === 'classified_ads' && <ClassifiedAdsManager />}

      {activeSubTab === 'overview' && (
        <div className="space-y-4">
          {/* Quick Properties Overview */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-sm">
                Managed Properties ({properties.length})
              </h3>
              {!isTenantView && (
                <button
                  onClick={() => setActiveSubTab('properties')}
                  className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                >
                  Manage Listings (Full CRUD) →
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {properties.slice(0, 4).map(p => {
                const thumbPhoto = getPrimaryListingPhoto(p.photos, p.propertyType);
                const defaultFallback = getDefaultPlaceholderForPropertyType(p.propertyType);
                return (
                <div
                  key={p.id}
                  onClick={() => setPreviewingProperty(p)}
                  className="flex items-center gap-3 p-3 bg-slate-50 hover:bg-slate-100 rounded-xl border border-slate-200 transition cursor-pointer"
                >
                  <img
                    src={thumbPhoto}
                    alt={p.name}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = defaultFallback;
                    }}
                    className={`w-14 h-14 rounded-lg ${isPlaceholderPhoto(thumbPhoto) ? 'object-contain p-1.5 bg-white border border-slate-200' : 'object-cover'}`}
                  />
                  <div className="flex-1 min-w-0">
                    <h4 className="font-bold text-slate-900 text-xs truncate">
                      {p.name}
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      {p.suburb}, {p.city} • ${p.rentUsd} {p.rentBasis ? `(${p.rentBasis})` : '/mo'}
                    </p>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 font-semibold">
                        {p.availability}
                      </span>
                      <span className="text-[10px] text-slate-500 flex items-center gap-0.5">
                        <Eye className="w-3 h-3 text-slate-400" /> {p.views || 0} views
                      </span>
                      <span className="text-[10px] text-amber-700 flex items-center gap-0.5">
                        <Star className="w-3 h-3 fill-amber-400 text-amber-400" /> {p.rating || 5.0}
                      </span>
                    </div>
                  </div>
                </div>
                );
              })}
            </div>
          </div>

          {/* Quick Actions */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <h3 className="font-bold text-slate-900 text-sm">
              Quick Rental Management Actions
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <button
                onClick={() => setActiveSubTab('properties')}
                className="p-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-left transition cursor-pointer"
              >
                <Building2 className="w-5 h-5 text-emerald-700 mb-1" />
                <strong className="block text-slate-900">Manage Properties (CRUD)</strong>
                <span className="text-slate-500 text-[11px]">
                  Add, edit, delete, mark taken (24h countdown), track views
                </span>
              </button>

              <button
                onClick={() => setActiveSubTab('applications')}
                className="p-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-left transition cursor-pointer"
              >
                <FileText className="w-5 h-5 text-emerald-700 mb-1" />
                <strong className="block text-slate-900">Rental Applications</strong>
                <span className="text-slate-500 text-[11px]">
                  View tenant applications with move-in dates & WhatsApp replies
                </span>
              </button>

              <button
                onClick={() => setActiveSubTab('rent')}
                className="p-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-left transition cursor-pointer"
              >
                <DollarSign className="w-5 h-5 text-emerald-700 mb-1" />
                <strong className="block text-slate-900">Record Rent Payment</strong>
                <span className="text-slate-500 text-[11px]">
                  Generate official EcoCash, USD Cash or InnBucks receipts
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtab: Properties Full CRUD View */}
      {activeSubTab === 'properties' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200">
            <div>
              <h3 className="font-bold text-slate-900 text-base">
                Your Property Listings & Inventory ({properties.length})
              </h3>
              <p className="text-xs text-slate-500">
                Full CRUD control: Create listings, update details, delete, mark taken/occupied with 24h automatic countdown, and inspect real views and ratings.
              </p>
            </div>
            <button
              onClick={onOpenCreateListing}
              className="flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold shadow-xs transition cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>+ Add New Property</span>
            </button>
          </div>

          {properties.length === 0 ? (
            <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center space-y-3">
              <Building2 className="w-12 h-12 text-slate-300 mx-auto" />
              <h4 className="font-bold text-slate-800 text-sm">No Property Listings Yet</h4>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Advertise your house, flat, cottage, or room to prospective tenants in Zimbabwe. Works 100% offline!
              </p>
              <button
                onClick={onOpenCreateListing}
                className="px-4 py-2 bg-emerald-700 text-white rounded-xl text-xs font-bold hover:bg-emerald-800 transition cursor-pointer"
              >
                Create First Listing
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {properties.map(property => {
                const isOccupied = property.availability === 'Occupied';
                const takenInfo = getTakenStatus(property);
                const thumbPhoto = getPrimaryListingPhoto(property.photos, property.propertyType);
                const realPhotoCount = stripPlaceholderPhotos(property.photos).length;
                const defaultFallback = getDefaultPlaceholderForPropertyType(property.propertyType);

                return (
                  <div
                    key={property.id}
                    className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4"
                  >
                    <div className="flex items-start sm:items-center gap-3.5 flex-1 min-w-0">
                      <div className="relative shrink-0">
                        <img
                          src={thumbPhoto}
                          alt={property.name}
                          onClick={() => setPreviewingProperty(property)}
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = defaultFallback;
                          }}
                          className={`w-20 h-20 rounded-xl ${isPlaceholderPhoto(thumbPhoto) ? 'object-contain p-2 bg-slate-50 border border-slate-200' : 'object-cover'} cursor-pointer hover:opacity-90 transition`}
                          title="Click to view details"
                        />
                        {realPhotoCount > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingFocusPhotos(true);
                              setEditingProperty(property);
                            }}
                            className="absolute -bottom-1.5 -right-1.5 px-1.5 py-0.5 rounded-full bg-slate-900/90 hover:bg-emerald-700 text-white text-[9px] font-extrabold shadow-xs flex items-center gap-0.5 cursor-pointer"
                            title="Manage, swap, replace, or remove listing photos"
                          >
                            <ImageIcon className="w-2.5 h-2.5" />
                            <span>{realPhotoCount}</span>
                          </button>
                        )}
                      </div>

                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4
                            onClick={() => setPreviewingProperty(property)}
                            className="font-extrabold text-slate-900 text-sm hover:text-emerald-700 cursor-pointer transition truncate"
                          >
                            {property.name}
                          </h4>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold">
                            {property.propertyType}
                          </span>
                          {property.propertyType === 'Land' && property.landSize && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-semibold border border-emerald-200">
                              {property.landSize.toLocaleString()} {property.landSizeUnit || 'm²'}
                            </span>
                          )}
                          {property.propertyType === 'Vehicle' && property.vehicleDetails && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-50 text-sky-900 font-semibold border border-sky-200">
                              {property.vehicleDetails.makeModel} • {property.vehicleDetails.mileage}
                            </span>
                          )}
                          {property.roomsAvailable !== undefined && property.roomsAvailable > 0 && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-50 text-sky-800 font-semibold border border-sky-200">
                              {property.roomsAvailable} Rooms Open
                            </span>
                          )}
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              isOccupied
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {isOccupied ? 'TAKEN / OCCUPIED' : 'AVAILABLE'}
                          </span>
                          {takenInfo && (
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border flex items-center gap-1 ${
                                takenInfo.isExpired
                                  ? 'bg-slate-100 text-slate-600 border-slate-300'
                                  : 'bg-rose-50 text-rose-700 border-rose-200 animate-pulse'
                              }`}
                            >
                              <Clock className="w-2.5 h-2.5" />
                              {takenInfo.text}
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-slate-500">
                          {property.address} • {property.suburb}, {property.city}
                        </p>

                        <div className="flex flex-wrap items-center gap-4 text-xs pt-0.5">
                          <span className="font-extrabold text-slate-900">
                            ${property.rentUsd}{' '}
                            <span className="text-slate-500 text-[11px] font-normal">
                              {property.rentBasis || '/month'}
                            </span>
                          </span>

                          <span className="text-slate-600 flex items-center gap-1">
                            <Eye className="w-3.5 h-3.5 text-blue-500" />
                            <span className="font-semibold text-slate-800">{property.views || 0}</span> real views
                          </span>

                          <span className="text-amber-800 flex items-center gap-1 font-semibold">
                            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                            <span>{property.rating || 5.0} ({property.ratingCount || 1} ratings)</span>
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Landlord Action Buttons - Full CRUD */}
                    <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-end border-t md:border-t-0 pt-3 md:pt-0 border-slate-100">
                      {/* One-tap Taken / Occupied Button */}
                      <button
                        onClick={() => handleToggleOccupied(property)}
                        className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition shadow-2xs cursor-pointer ${
                          isOccupied
                            ? 'bg-amber-100 hover:bg-amber-200 text-amber-900'
                            : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                        }`}
                        title={
                          isOccupied
                            ? 'Make this listing available again on public search'
                            : 'Mark as taken. It will remain visible for 24h then disappear from listings'
                        }
                      >
                        {isOccupied ? (
                          <>
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Mark Available</span>
                          </>
                        ) : (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Mark Taken / Occupied</span>
                          </>
                        )}
                      </button>

                      {/* Read / View Details Button */}
                      <button
                        onClick={() => setPreviewingProperty(property)}
                        className="flex items-center gap-1 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-semibold transition cursor-pointer"
                        title="View full listing details as tenant"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>View</span>
                      </button>

                      {/* Manage / Swap / Replace Photos Button */}
                      <button
                        onClick={() => {
                          setEditingFocusPhotos(true);
                          setEditingProperty(property);
                        }}
                        className="flex items-center gap-1 px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold transition cursor-pointer"
                        title="Remove, replace, or swap listing photos & preview cover"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>Photos{realPhotoCount > 0 ? ` (${realPhotoCount})` : ''}</span>
                      </button>

                      {/* Update / Edit Button */}
                      <button
                        onClick={() => {
                          setEditingFocusPhotos(false);
                          setEditingProperty(property);
                        }}
                        className="flex items-center gap-1 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-semibold transition cursor-pointer"
                        title="Edit property details"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>

                      {/* Delete Button */}
                      <button
                        onClick={() => setPropertyToDelete({ id: property.id, name: property.name })}
                        className="p-2 text-rose-600 hover:bg-rose-50 rounded-xl transition border border-rose-200 cursor-pointer"
                        title="Delete property listing"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Subtab: Applications Received */}
      {activeSubTab === 'applications' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200">
            <h3 className="font-bold text-slate-900 text-base">
              Rental Applications Received ({applications.length})
            </h3>
            <p className="text-xs text-slate-500">
              When tenants submit an application on WhatsApp or in-app, their complete details and messages appear here instantly.
            </p>
          </div>

          {applications.length === 0 ? (
            <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center space-y-2">
              <FileText className="w-10 h-10 text-slate-300 mx-auto" />
              <h4 className="font-bold text-slate-800 text-sm">No Applications Yet</h4>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                When prospective tenants apply for your listed properties, all their verified contact details and messages will be listed here.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {applications.map(app => {
                let cleanPhone = app.applicantPhone.replace(/\D/g, '');
                if (cleanPhone.startsWith('0') && cleanPhone.length === 10) {
                  cleanPhone = '263' + cleanPhone.substring(1);
                }
                const waUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(
                  `Hello ${app.applicantName}, I am following up on your rental application for "${app.propertyName}" on Comfort Property Listings.`
                )}`;

                return (
                  <div
                    key={app.id}
                    className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-bold border border-emerald-200">
                            {app.propertyName}
                          </span>
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-full font-extrabold uppercase ${
                              app.status === 'approved'
                                ? 'bg-emerald-100 text-emerald-800'
                                : app.status === 'rejected'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {app.status}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            Applied {new Date(app.appliedAt).toLocaleDateString()}
                          </span>
                        </div>
                        <h4 className="font-extrabold text-slate-900 text-sm mt-1">
                          Applicant: {app.applicantName}
                        </h4>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {app.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleUpdateApplicationStatus(app, 'approved')}
                              className="flex items-center gap-1 px-2.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer"
                            >
                              <CheckCircle className="w-3.5 h-3.5" />
                              <span>Approve</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateApplicationStatus(app, 'rejected')}
                              className="flex items-center gap-1 px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold transition cursor-pointer"
                            >
                              <span>Decline</span>
                            </button>
                          </>
                        )}
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition shadow-xs"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          <span>WhatsApp Applicant</span>
                        </a>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-100">
                      <div>
                        <span className="block text-[10px] text-slate-400 uppercase font-bold">
                          Phone Number
                        </span>
                        <span className="font-semibold text-slate-900">{app.applicantPhone}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-slate-400 uppercase font-bold">
                          Email Address
                        </span>
                        <span className="font-semibold text-slate-900 truncate block">
                          {app.applicantEmail}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-slate-400 uppercase font-bold">
                          Proposed Move-In
                        </span>
                        <span className="font-semibold text-slate-900">{app.proposedMoveInDate}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-slate-400 uppercase font-bold">
                          Occupants
                        </span>
                        <span className="font-semibold text-slate-900">
                          {app.occupantsCount} {app.occupantsCount === 1 ? 'Person' : 'People'}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-slate-400 uppercase font-bold">
                          Employment
                        </span>
                        <span className="font-semibold text-slate-900">{app.employmentStatus}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-slate-400 uppercase font-bold">
                          Monthly Income
                        </span>
                        <span className="font-semibold text-emerald-800">
                          {app.monthlyIncomeUsd ? `$${app.monthlyIncomeUsd} USD` : 'Not specified'}
                        </span>
                      </div>
                    </div>

                    {app.message && (
                      <div className="text-xs bg-white p-2.5 rounded-lg border border-slate-200">
                        <span className="font-bold text-slate-700 block mb-0.5">Message:</span>
                        <p className="text-slate-600 italic">"{app.message}"</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeSubTab === 'tenants' && (
        <TenantManagement onStartChat={onStartChat} />
      )}

      {activeSubTab === 'rent' && (
        <RentCollection />
      )}

      {activeSubTab === 'leases' && (
        <LeaseManagement />
      )}

      {activeSubTab === 'maintenance' && (
        <MaintenanceTracker />
      )}

      {activeSubTab === 'property_offers' && (
        <TenantOffersSection
          onOpenCreateNeeded={onOpenCreatePropertyNeeded || (() => {})}
          onStartChat={(recId, recName) => onStartChat(recId, recName)}
          highlightedOfferId={highlightedOfferId}
        />
      )}

      {/* Edit Property Modal */}
      {editingProperty && (
        <CreateListingModal
          propertyToEdit={editingProperty}
          initialFocusPhotos={editingFocusPhotos}
          onClose={() => {
            setEditingProperty(null);
            setEditingFocusPhotos(false);
          }}
          onCreated={() => {
            setEditingProperty(null);
            setEditingFocusPhotos(false);
            showNotice('Property listing successfully updated!');
          }}
        />
      )}

      {/* Preview Property Modal (Read Action) */}
      {previewingProperty && (
        <PropertyDetails
          property={previewingProperty}
          onClose={() => setPreviewingProperty(null)}
          onStartChat={(recId, recName, propId) => {
            setPreviewingProperty(null);
            onStartChat(recId, recName);
          }}
        />
      )}

      {/* Custom Confirmation Modal for Deleting Property */}
      {propertyToDelete && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-5 max-w-sm w-full space-y-4 shadow-2xl animate-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="p-2.5 bg-rose-100 rounded-xl">
                <Trash2 className="w-5 h-5 text-rose-600" />
              </div>
              <h4 className="font-extrabold text-slate-900 text-sm">
                Delete Property Listing?
              </h4>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Are you sure you want to permanently delete{' '}
              <strong className="text-slate-900">"{propertyToDelete.name}"</strong>?
              This listing will be removed from your database and offline storage.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPropertyToDelete(null)}
                className="px-3.5 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteProperty}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer"
              >
                Yes, Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
