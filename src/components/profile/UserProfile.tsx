import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { db, clearLocalCache } from '../../db/db';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ShieldCheck,
  CheckCircle2,
  Database,
  Edit3,
  MessageCircle,
  X,
  Phone,
  Mail,
  MapPin,
  RefreshCw,
  Search,
  UserCheck,
  Users,
  LogIn,
  AlertCircle,
  Download,
  Upload,
  HardDrive,
  LogOut,
  AlertTriangle,
  Sparkles,
  Clock,
  Building2,
  DollarSign,
  Eye,
  Heart,
  Share2,
  Trash2,
  Plus,
  Bell,
  BellOff,
  Crown,
  Calendar,
  Volume2,
  VolumeX,
  Zap,
  LayoutTemplate,
  SlidersHorizontal,
  BadgeCheck,
  Ban,
  Flag,
  ShieldAlert,
} from 'lucide-react';
import { UserRole, User, PropertyNeeded, ListingReport, ListingReportReason, NotificationItem } from '../../types';
import { compressImage } from '../../services/imageCompression';
import { db as firestoreDb, auth, sanitizeForFirestore } from '../../db/firebase';
import { doc, updateDoc, deleteDoc, setDoc } from 'firebase/firestore';
import { EditPropertyNeededModal } from '../tenants/EditPropertyNeededModal';
import { ShareModal } from '../common/ShareModal';
import { DeleteAccountModal } from './DeleteAccountModal';
import { RestoreAccountModal } from './RestoreAccountModal';
import { RenewalTermsModal } from '../legal/RenewalTermsModal';
import { CopyrightAgentModal } from '../legal/CopyrightAgentModal';
import { NotificationSettingsModal } from '../notifications/NotificationSettingsModal';
import { notificationService } from '../../services/notificationService';
import { firebaseSyncService } from '../../services/firebaseSync';
import { offlineSyncService } from '../../services/offlineSync';
import {
  exportAccountData,
  downloadAccountDataFile,
  wipeAccountAndData,
  RestoreResult,
} from '../../services/accountDataService';

interface UserProfileProps {
  onOpenAuthModal?: () => void;
  onOpenCreatePropertyNeeded?: () => void;
}

export const UserProfile: React.FC<UserProfileProps> = ({
  onOpenAuthModal,
  onOpenCreatePropertyNeeded,
}) => {
  const {
    currentUser,
    role,
    isAdmin,
    isGuest,
    isLoading,
    isAuthenticated,
    updateUserProfile,
    updateUserRoleByAdmin,
    updateUserVerificationByAdmin,
    updateAccountStatusByAdmin,
    allRegisteredUsers,
    refreshRegisteredUsers,
    logout,
  } = useAuth();

  // Navigation tab inside Profile: profile overview vs manage needed properties vs admin vs cache
  const [activeProfileTab, setActiveProfileTab] = useState<'profile' | 'needed_properties' | 'admin' | 'db'>('profile');

  useEffect(() => {
    firebaseSyncService.refreshPublicCatalog();
  }, []);

  // Properties Needed CRUD states
  const [editingPropertyNeeded, setEditingPropertyNeeded] = useState<PropertyNeeded | null>(null);
  const [sharingPropertyNeeded, setSharingPropertyNeeded] = useState<PropertyNeeded | null>(null);
  const [confirmDeleteRequestId, setConfirmDeleteRequestId] = useState<string | null>(null);
  const [confirmClearCache, setConfirmClearCache] = useState(false);

  // Live query for tenant's own property needed requests
  const myPropertiesNeeded = useLiveQuery(
    async () => {
      if (!currentUser) return [];
      return db.propertiesNeeded
        .where('tenantId')
        .equals(currentUser.id)
        .reverse()
        .sortBy('createdAt');
    },
    [currentUser?.id]
  ) || [];

  // Admin Listing Safety Reports queue
  const safetyReports: ListingReport[] =
    useLiveQuery(
      async () => {
        if (!isAdmin) return [];
        return db.reports.reverse().sortBy('createdAt');
      },
      [isAdmin]
    ) || [];

  const [processingReportId, setProcessingReportId] = useState<string | null>(null);
  const [reportFilterStatus, setReportFilterStatus] = useState<'all' | 'pending' | 'resolved'>('pending');

  // Admin users directory filtering
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);

  // Edit Profile modal state
  const [showEditProfileModal, setShowEditProfileModal] = useState(false);
  const [editName, setEditName] = useState(currentUser?.name || '');
  const [editPhone, setEditPhone] = useState(currentUser?.phone || '');
  const [editWhatsapp, setEditWhatsapp] = useState(
    currentUser?.whatsappNumber || currentUser?.phone || ''
  );
  const [editCity, setEditCity] = useState(currentUser?.city || 'Harare');
  const [editBio, setEditBio] = useState(currentUser?.bio || '');
  const [editBirthDate, setEditBirthDate] = useState(currentUser?.birthDate || '');
  const [editAvatar, setEditAvatar] = useState(currentUser?.avatar || '');
  const [avatarUploading, setAvatarUploading] = useState(false);
  const editAvatarFileRef = useRef<HTMLInputElement>(null);

  const calculateAge = (dobString: string): number => {
    if (!dobString) return 0;
    const dob = new Date(dobString);
    if (isNaN(dob.getTime())) return 0;
    const today = new Date();
    let age = today.getFullYear() - dob.getFullYear();
    const monthDiff = today.getMonth() - dob.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dob.getDate())) {
      age--;
    }
    return age;
  };

  // Status feedback toast
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Account Data Backup, Restore, and Wipe states
  const [showDeleteAccountModal, setShowDeleteAccountModal] = useState(false);
  const [showRestoreAccountModal, setShowRestoreAccountModal] = useState(false);
  const [isBackingUp, setIsBackingUp] = useState(false);

  const handleBackupAccountData = async () => {
    if (!currentUser || isGuest) return;
    setIsBackingUp(true);
    try {
      const blob = await exportAccountData(currentUser);
      downloadAccountDataFile(blob, currentUser.name);
      showToast('Account data backup downloaded successfully (JSON).');
    } catch (err: any) {
      console.error('Backup error:', err);
      showToast('Error exporting backup: ' + (err?.message || 'unknown error'));
    } finally {
      setIsBackingUp(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    if (!currentUser || isGuest) return;
    try {
      await wipeAccountAndData(currentUser);
      setShowDeleteAccountModal(false);
      showToast('Your account and all associated data have been permanently wiped.');
      await logout();
    } catch (err: any) {
      console.error('Account wipe error:', err);
      showToast('Error wiping account: ' + (err?.message || 'unknown error'));
    }
  };

  const handleRestoreSuccess = (result: RestoreResult) => {
    showToast(
      `Account data restored successfully: ${result.propertiesCount} properties, ${result.requestsCount} accommodation requests restored.`
    );
  };

  // Renewal Terms, Copyright Agent & Notification Settings modals state
  const [showRenewalTermsModal, setShowRenewalTermsModal] = useState(false);
  const [showCopyrightAgentModal, setShowCopyrightAgentModal] = useState(false);
  const [showNotificationSettingsModal, setShowNotificationSettingsModal] = useState(false);

  // Unsubscribe & Notification alerts toggle handlers
  const handleToggleWhatsappAlerts = async () => {
    if (!currentUser || isGuest) return;
    const currentVal = currentUser.whatsappNotificationsEnabled !== false;
    await updateUserProfile({ whatsappNotificationsEnabled: !currentVal });
    showToast(
      !currentVal
        ? 'Subscribed to WhatsApp rental & match alerts.'
        : 'Unsubscribed from WhatsApp alerts. Automated messages are muted.'
    );
  };

  const handleToggleEmailAlerts = async () => {
    if (!currentUser || isGuest) return;
    const currentVal = currentUser.emailNotificationsEnabled !== false;
    await updateUserProfile({ emailNotificationsEnabled: !currentVal });
    showToast(
      !currentVal
        ? 'Subscribed to Email alerts.'
        : 'Unsubscribed from Email alerts. Notification emails are muted.'
    );
  };

  const handleUnsubscribeAllAlerts = async () => {
    if (!currentUser || isGuest) return;
    await updateUserProfile({
      whatsappNotificationsEnabled: false,
      emailNotificationsEnabled: false,
    });
    showToast('Unsubscribed from ALL WhatsApp and Email alerts. Your device alerts are muted.');
  };

  const handleSubscribeAllAlerts = async () => {
    if (!currentUser || isGuest) return;
    await updateUserProfile({
      whatsappNotificationsEnabled: true,
      emailNotificationsEnabled: true,
    });
    showToast('Resubscribed to WhatsApp and Email rental alerts.');
  };

  // Pro Subscription Upgrade & Auto-Renew toggles
  const handleToggleAutoRenew = async () => {
    if (!currentUser || isGuest) return;
    const currentVal = currentUser.subscriptionAutoRenew === true;
    await updateUserProfile({ subscriptionAutoRenew: !currentVal });
    showToast(
      !currentVal
        ? 'Auto-renewal enabled for next billing cycle.'
        : 'Auto-renewal cancelled. Your Pro access remains active until expiration.'
    );
  };

  const handleActivateProTier = async (tier: 'pro' | 'agent_pro') => {
    if (!currentUser || isGuest) return;
    const renewsAt = Date.now() + 30 * 24 * 60 * 60 * 1000;
    await updateUserProfile({
      subscriptionTier: tier,
      subscriptionStatus: 'active',
      subscriptionRenewsAt: renewsAt,
      subscriptionAutoRenew: true,
    });
    showToast(
      `Upgraded to ${tier === 'agent_pro' ? 'Agent Portfolio Pro' : 'Landlord Pro'}! Renewal terms applied.`
    );
  };

  // Live local cache stats
  const propCount = useLiveQuery(() => db.properties.count(), []) ?? 0;
  const tenantCount = useLiveQuery(() => db.tenants.count(), []) ?? 0;
  const roommateCount = useLiveQuery(() => db.roommateProfiles.count(), []) ?? 0;
  const msgCount = useLiveQuery(() => db.messages.count(), []) ?? 0;
  const appCount = useLiveQuery(() => db.applications.count(), []) ?? 0;

  useEffect(() => {
    if (!isLoading && isAdmin && auth.currentUser) {
      refreshRegisteredUsers();
    }
  }, [isLoading, isAdmin, refreshRegisteredUsers]);

  const handleOpenEdit = () => {
    if (!currentUser) return;
    setEditName(currentUser.name);
    setEditPhone(currentUser.phone);
    setEditWhatsapp(currentUser.whatsappNumber || currentUser.phone || '');
    setEditCity(currentUser.city || 'Harare');
    setEditBio(currentUser.bio || '');
    setEditAvatar(currentUser.avatar || '');
    setEditBirthDate(currentUser.birthDate || '');
    setShowEditProfileModal(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;

    let calculatedAge: number | undefined = undefined;
    if (editBirthDate) {
      const userAge = calculateAge(editBirthDate);
      if (userAge <= 16) {
        showToast('Age Restriction: You must be above 16 years old. Juveniles must have a parent or guardian control the account.');
        return;
      }
      calculatedAge = userAge;
    }

    const newPhone = editPhone.trim();
    const newWhatsapp = editWhatsapp.trim() || newPhone;

    await updateUserProfile({
      name: editName.trim(),
      phone: newPhone,
      whatsappNumber: newWhatsapp,
      city: editCity.trim(),
      bio: editBio.trim(),
      avatar: editAvatar.trim(),
      birthDate: editBirthDate || undefined,
      age: calculatedAge !== undefined ? calculatedAge : currentUser.age,
      ageConfirmed: true,
    });

    // Sync updated WhatsApp number to private /propertyContacts records for properties published by this user
    try {
      const userProps = await db.properties.where('landlordId').equals(currentUser.id).toArray();
      const now = Date.now();
      for (const p of userProps) {
        await db.properties.update(p.id, {
          landlordPhone: newWhatsapp || newPhone,
        });
        try {
          await setDoc(
            doc(firestoreDb, 'propertyContacts', p.id),
            sanitizeForFirestore({
              id: p.id,
              ownerId: currentUser.id,
              phone: newPhone || undefined,
              whatsappNumber: newWhatsapp || newPhone || undefined,
              email: currentUser.email || undefined,
              updatedAt: now,
            }),
            { merge: true }
          );
        } catch (propErr) {
          console.warn('Could not sync private property contact to Firestore:', propErr);
        }
      }
    } catch (err) {
      console.warn('Could not sync landlord phone across properties:', err);
    }

    setShowEditProfileModal(false);
    showToast('Profile details & WhatsApp communications line updated successfully!');
  };

  const handleAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setAvatarUploading(true);
    try {
      const compressed = await compressImage(file, 400, 400, 0.8);
      setEditAvatar(compressed.dataUrl);
      showToast('Profile image uploaded and compressed from device!');
    } catch (err) {
      console.error('Failed to compress avatar', err);
      const reader = new FileReader();
      reader.onload = ev => {
        if (ev.target?.result) {
          setEditAvatar(ev.target.result as string);
        }
      };
      reader.readAsDataURL(file);
    } finally {
      setAvatarUploading(false);
    }
  };

  const handleRoleChangeByAdmin = async (targetUserId: string, newRole: UserRole) => {
    setUpdatingUserId(targetUserId);
    try {
      await updateUserRoleByAdmin(targetUserId, newRole);
      showToast(`User role updated to ${newRole.toUpperCase()} successfully.`);
    } catch (err: any) {
      showToast(`Failed to update role: ${err.message || 'Permission denied'}`);
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleToggleVerifyByAdmin = async (targetUserId: string, nextVerified: boolean) => {
    setUpdatingUserId(targetUserId);
    try {
      await updateUserVerificationByAdmin(targetUserId, nextVerified);
      showToast(
        nextVerified
          ? 'User account verified successfully.'
          : 'User account verification removed.'
      );
    } catch (err: any) {
      showToast(`Failed to update verification: ${err.message || 'Permission denied'}`);
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleAccountStatusByAdmin = async (
    targetUserId: string,
    status: 'active' | 'suspended' | 'banned',
    reason?: string
  ) => {
    setUpdatingUserId(targetUserId);
    try {
      await updateAccountStatusByAdmin(targetUserId, status, reason);
      showToast(`Account status updated to ${status.toUpperCase()}.`);
    } catch (err: any) {
      showToast(`Failed to update account status: ${err.message || 'Permission denied'}`);
    } finally {
      setUpdatingUserId(null);
    }
  };

  const reportReasonLabels: Record<ListingReportReason, string> = {
    fake: 'Fake Listing',
    copyright: 'Copyright Violation',
    nudity: 'Nudity / Explicit Content',
    sexual_harassment: 'Sexual Harassment',
    public_unrest: 'Incitement of Public Unrest',
    other: 'Other Safety Concern',
  };

  const handleResolveReport = async (
    report: ListingReport,
    action: 'approved_suspended' | 'approved_banned' | 'dismissed'
  ) => {
    if (!currentUser || !isAdmin) return;
    setProcessingReportId(report.id);
    const now = Date.now();
    const reasonText = reportReasonLabels[report.reason] || report.reason;

    try {
      const reportUpdates = sanitizeForFirestore({
        status: action,
        reviewedByAdminId: currentUser.id,
        reviewedAt: now,
      });

      await db.reports.update(report.id, reportUpdates);
      await updateDoc(doc(firestoreDb, 'reports', report.id), reportUpdates);

      if (action === 'approved_suspended' || action === 'approved_banned') {
        const nextAccountStatus = action === 'approved_banned' ? 'banned' : 'suspended';
        const moderationMessage = `Your account has been ${nextAccountStatus} following an approved listing safety report (${reasonText}) on "${report.propertyTitle}".`;

        await updateAccountStatusByAdmin(report.landlordId, nextAccountStatus, moderationMessage);

        const nextModerationStatus = action === 'approved_banned' ? 'removed' : 'hidden_by_admin';
        await db.properties.update(report.propertyId, {
          moderationStatus: nextModerationStatus,
          updatedAt: now,
        });
        try {
          await updateDoc(doc(firestoreDb, 'properties', report.propertyId), {
            moderationStatus: nextModerationStatus,
            updatedAt: now,
          });
        } catch (propErr) {
          console.warn('Could not update reported property moderation status:', propErr);
        }

        // Notify reported user
        const ownerNotifId = `notif_mod_${report.id}_${now}`;
        const ownerNotif: NotificationItem = {
          id: ownerNotifId,
          userId: report.landlordId,
          title: `Account ${nextAccountStatus === 'banned' ? 'Banned' : 'Suspended'}`,
          message: moderationMessage,
          type: 'account_status',
          read: false,
          timestamp: now,
          actionUrl: 'profile',
        };
        await setDoc(doc(firestoreDb, 'notifications', ownerNotifId), sanitizeForFirestore(ownerNotif));

        // Notify reporter that action was taken
        const reporterNotifId = `notif_rep_${report.id}_${now}`;
        const reporterNotif: NotificationItem = {
          id: reporterNotifId,
          userId: report.reporterId,
          title: 'Safety Report Approved',
          message: `Thank you. Your report on "${report.propertyTitle}" (${reasonText}) was approved and action has been taken.`,
          type: 'account_status',
          read: false,
          timestamp: now,
          actionUrl: 'listings',
        };
        await setDoc(doc(firestoreDb, 'notifications', reporterNotifId), sanitizeForFirestore(reporterNotif));
      }

      showToast(
        action === 'dismissed'
          ? 'Report dismissed.'
          : action === 'approved_banned'
          ? `Report approved: ${report.landlordName} banned and listing removed.`
          : `Report approved: ${report.landlordName} suspended and listing hidden.`
      );
    } catch (err: any) {
      console.error('Report moderation error:', err);
      showToast(`Could not process report: ${err?.message || 'Permission denied'}`);
    } finally {
      setProcessingReportId(null);
    }
  };

  const handleTogglePropertyNeededFound = async (item: PropertyNeeded) => {
    const isNowFound = item.status !== 'found';
    const nextStatus = isNowFound ? 'found' : 'active';
    const updatedFoundAt = isNowFound ? Date.now() : undefined;
    const now = Date.now();

    try {
      await db.propertiesNeeded.update(item.id, {
        status: nextStatus as any,
        foundAt: updatedFoundAt,
        updatedAt: now,
      });

      if (navigator.onLine && auth.currentUser) {
        try {
          await firebaseSyncService.trackCloudSync(async () => {
            await updateDoc(doc(firestoreDb, 'propertiesNeeded', item.id), {
              status: nextStatus,
              foundAt: updatedFoundAt || null,
              updatedAt: now,
            });
          });
        } catch (fErr) {
          console.warn('Could not sync found status to Firestore, queued:', fErr);
          await offlineSyncService.enqueueAction('update_property_needed', {
            id: item.id,
            tenantId: item.tenantId,
            status: nextStatus,
            foundAt: updatedFoundAt,
            updatedAt: now,
          });
        }
      } else {
        await offlineSyncService.enqueueAction('update_property_needed', {
          id: item.id,
          tenantId: item.tenantId,
          status: nextStatus,
          foundAt: updatedFoundAt,
          updatedAt: now,
        });
      }

      showToast(
        isNowFound
          ? 'Marked as Found! Listing shows "Property Found" badge, disables offers, and automatically disappears after 24 hours.'
          : 'Re-activated in public listings! Offers can now be received.'
      );
    } catch (err) {
      console.error('Error toggling found status:', err);
      showToast('Error updating status.');
    }
  };

  const executeDeletePropertyNeeded = async (item: PropertyNeeded) => {
    try {
      await db.propertiesNeeded.delete(item.id);
      if (navigator.onLine && auth.currentUser) {
        try {
          await firebaseSyncService.trackCloudSync(async () => {
            await deleteDoc(doc(firestoreDb, 'propertiesNeeded', item.id));
          });
        } catch (fErr) {
          console.warn('Could not delete request from Firestore, queued:', fErr);
          await offlineSyncService.enqueueAction('delete_property_needed', {
            id: item.id,
            tenantId: item.tenantId,
          });
        }
      } else {
        await offlineSyncService.enqueueAction('delete_property_needed', {
          id: item.id,
          tenantId: item.tenantId,
        });
      }
      setConfirmDeleteRequestId(null);
      showToast('Accommodation request deleted successfully.');
    } catch (err) {
      console.error('Error deleting property needed:', err);
      showToast('Error deleting request.');
    }
  };

  const executeClearCache = async () => {
    await clearLocalCache();
    setConfirmClearCache(false);
    showToast('Local offline cache cleared.');
  };

  const roleDescriptions: Record<UserRole, string> = {
    tenant: 'Search listings, compare properties, apply for rentals, find roommates, and chat with landlords.',
    landlord: 'Create listings, manage units, issue rent receipts, track lease expirations, and oversee repairs.',
    property_manager: 'Manage multiple portfolios across Harare & Bulawayo with bulk reporting.',
    agent: 'Enlist rental and selling properties, represent landlords & sellers, and include agent commission fees.',
    admin: 'Platform moderation, user role governance (RBAC), verification badge approval, and system settings.',
    guest: 'Browse app listings and properties with read-only permissions; sign in to apply or list.',
  };

  const currentWhatsapp = currentUser?.whatsappNumber || currentUser?.phone || 'Not configured';

  // Filtered users for Admin view
  const filteredUsers = allRegisteredUsers.filter(u => {
    const matchSearch =
      u.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.phone?.toLowerCase().includes(searchTerm.toLowerCase());
    const matchRole = roleFilter === 'all' || u.role === roleFilter;
    return matchSearch && matchRole;
  });

  // In Guest Mode: Just show the Guest Explorer card without internal database metrics or cache controls
  if (isGuest) {
    return (
      <div className="max-w-xl mx-auto px-4 py-10 space-y-4">
        {/* Toast Feedback */}
        {toastMessage && (
          <div className="bg-slate-900 text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-md flex items-center justify-between animate-in fade-in duration-150">
            <span>{toastMessage}</span>
            <button
              onClick={() => setToastMessage(null)}
              className="text-slate-400 hover:text-white ml-2 text-xs font-bold cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        <div className="bg-white rounded-3xl border border-slate-200 p-8 shadow-xs text-center space-y-5">
          <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-800 text-2xl font-bold flex items-center justify-center mx-auto shadow-2xs">
            G
          </div>
          <div className="space-y-1.5">
            <h2 className="text-xl font-extrabold text-slate-900">
              Guest Explorer
            </h2>
            <span className="inline-block text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 uppercase border border-slate-200">
              Guest Mode
            </span>
            <p className="text-xs sm:text-sm text-slate-500 max-w-sm mx-auto leading-relaxed pt-1">
              You are currently browsing Comfort Property Listings in guest mode. Sign in or register to publish rental properties, apply directly, and connect with verified roommates across Zimbabwe.
            </p>
          </div>

          <div className="pt-2">
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="inline-flex items-center gap-2 px-6 py-2.5 bg-emerald-700 hover:bg-emerald-800 active:scale-95 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>Sign In / Create Account</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-4 py-4 space-y-5">
      {/* Toast Feedback */}
      {toastMessage && (
        <div className="bg-slate-900 text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-md flex items-center justify-between animate-in fade-in duration-150">
          <span>{toastMessage}</span>
          <button
            onClick={() => setToastMessage(null)}
            className="text-slate-400 hover:text-white ml-2 text-xs font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* User Info Card (Profile Read & Update) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="relative">
              {currentUser?.avatar ? (
                <img
                  src={currentUser.avatar}
                  alt={currentUser.name}
                  className="w-16 h-16 rounded-2xl object-cover border-2 border-emerald-500 shadow-sm"
                />
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-800 text-xl font-bold flex items-center justify-center">
                  {currentUser?.name?.charAt(0).toUpperCase() || 'U'}
                </div>
              )}
              {currentUser?.verified && (
                <span className="absolute -bottom-1 -right-1 p-0.5 bg-emerald-600 text-white rounded-full">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                </span>
              )}
            </div>

            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-extrabold text-slate-900">
                  {currentUser?.name || 'Guest Explorer'}
                </h2>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                    role === 'admin'
                      ? 'bg-amber-100 text-amber-900 border border-amber-300'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}
                >
                  {role.replace('_', ' ')}
                </span>
              </div>
              <p className="text-xs text-slate-500 flex items-center gap-2 flex-wrap">
                <span>{currentUser?.email || 'No email attached'}</span>
                {currentUser?.phone && (
                  <>
                    <span>•</span>
                    <span>{currentUser.phone}</span>
                  </>
                )}
                {currentUser?.age ? (
                  <>
                    <span>•</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                      <ShieldCheck className="w-3 h-3 text-emerald-600" />
                      <span>{currentUser.age} yrs • Age Verified (Above 16)</span>
                    </span>
                  </>
                ) : currentUser?.birthDate ? (
                  <>
                    <span>•</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                      <ShieldCheck className="w-3 h-3 text-emerald-600" />
                      <span>Age Verified (Above 16)</span>
                    </span>
                  </>
                ) : null}
              </p>
              <p className="text-[11px] text-slate-400">
                Location: {currentUser?.city || 'Harare, Zimbabwe'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!isGuest && (
              <>
                <button
                  type="button"
                  onClick={handleOpenEdit}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold transition cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit Profile</span>
                </button>
                <button
                  type="button"
                  onClick={() => logout()}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold transition cursor-pointer"
                  title="Sign out of account"
                >
                  <LogOut className="w-3.5 h-3.5 text-slate-500" />
                  <span>Sign Out</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Dedicated WhatsApp Communications and Alerts Strip */}
        <div className="p-3 bg-emerald-50/70 border border-emerald-200/80 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <div className="p-1.5 bg-emerald-600 text-white rounded-lg shrink-0">
              <MessageCircle className="w-4 h-4" />
            </div>
            <div>
              <span className="font-bold text-emerald-950 block">
                WhatsApp Communications Line:
              </span>
              <span className="text-emerald-800 font-mono font-semibold">
                {currentWhatsapp}
              </span>
            </div>
          </div>
          <p className="text-[11px] text-emerald-700 sm:text-right">
            Synced with real-time in-app messaging and notification alerts.
          </p>
        </div>

        <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-100 leading-relaxed">
          {currentUser?.bio || roleDescriptions[role]}
        </p>
      </div>

      {/* Profile Section Navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveProfileTab('profile')}
          className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer shrink-0 ${
            activeProfileTab === 'profile'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <UserCheck className="w-3.5 h-3.5" />
          <span>Profile Overview</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveProfileTab('needed_properties')}
          className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer shrink-0 ${
            activeProfileTab === 'needed_properties'
              ? 'bg-teal-700 text-white shadow-xs'
              : 'bg-white border border-slate-200 text-teal-800 hover:bg-teal-50'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-teal-500" />
          <span>Manage Needed Properties</span>
          <span
            className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
              activeProfileTab === 'needed_properties'
                ? 'bg-white text-teal-800'
                : 'bg-teal-100 text-teal-800'
            }`}
          >
            {myPropertiesNeeded.length}
          </span>
        </button>

        {isAdmin && (
          <button
            type="button"
            onClick={() => setActiveProfileTab('admin')}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer shrink-0 ${
              activeProfileTab === 'admin'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'bg-white border border-slate-200 text-amber-800 hover:bg-amber-50'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Admin Users & RBAC</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setActiveProfileTab('db')}
          className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer shrink-0 ${
            activeProfileTab === 'db'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Database className="w-3.5 h-3.5" />
          <span>Cloud & Cache</span>
        </button>
      </div>

      {/* TAB 1: PROFILE OVERVIEW */}
      {activeProfileTab === 'profile' && (
        <div className="space-y-4">
          {/* Quick shortcut to Manage Needed Properties for Tenants */}
          {(role === 'tenant' || role === 'admin') && (
            <div className="bg-gradient-to-r from-teal-50 to-emerald-50 rounded-2xl border border-teal-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-teal-100 text-teal-800 rounded-xl shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-extrabold text-teal-950 text-sm">
                    Manage Your Needed Properties ({myPropertiesNeeded.length} Active)
                  </h4>
                  <p className="text-xs text-teal-800 leading-tight">
                    Edit accommodation requests, toggle "Property Found" (with 24h automatic disappearing countdown), or review offers.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveProfileTab('needed_properties')}
                  className="px-3.5 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer"
                >
                  Manage Needed Properties
                </button>
                {onOpenCreatePropertyNeeded && (
                  <button
                    type="button"
                    onClick={onOpenCreatePropertyNeeded}
                    className="p-2 bg-white border border-teal-300 hover:bg-teal-50 text-teal-800 rounded-xl text-xs font-bold transition cursor-pointer"
                    title="Post New Rental Need"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MANAGE NEEDED PROPERTIES (CRUD MANAGEMENT FOR TENANT ACCOUNT) */}
      {activeProfileTab === 'needed_properties' && (
        <div className="bg-white rounded-2xl border border-teal-200/90 p-5 shadow-2xs space-y-4 animate-in fade-in duration-150">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-teal-100 pb-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-teal-100 text-teal-800">
                  <Sparkles className="w-5 h-5" />
                </div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Manage Needed Properties
                </h3>
              </div>
              <p className="text-xs text-slate-500">
                Update your accommodation requests, manage budget & locations, toggle "Property Found" status (with 24h automatic disappearance), or delete listings.
              </p>
            </div>

            {onOpenCreatePropertyNeeded && (
              <button
                type="button"
                onClick={onOpenCreatePropertyNeeded}
                className="flex items-center gap-1.5 px-4 py-2 bg-teal-700 hover:bg-teal-800 active:scale-98 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer self-start sm:self-auto shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>+ Post Rental Need</span>
              </button>
            )}
          </div>

          {/* List of Requests */}
          {myPropertiesNeeded.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center mx-auto">
                <Sparkles className="w-6 h-6" />
              </div>
              <h4 className="font-extrabold text-slate-800 text-sm">
                No accommodation requests published yet
              </h4>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Need accommodation in Harare, Bulawayo, or anywhere in Zimbabwe? Post your room requirements, location, and monthly budget to receive direct offers from verified landlords and agents.
              </p>
              {onOpenCreatePropertyNeeded && (
                <button
                  type="button"
                  onClick={onOpenCreatePropertyNeeded}
                  className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-bold transition inline-flex items-center gap-1.5 shadow-2xs cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Post Your Rental Need</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {myPropertiesNeeded.map(req => {
                const isFound = req.status === 'found' || req.status === 'fulfilled';
                const foundTimestamp = req.foundAt || req.updatedAt || req.createdAt;
                const elapsed = Date.now() - foundTimestamp;
                const remainingMs = 24 * 60 * 60 * 1000 - elapsed;
                const remainingHours = Math.max(1, Math.ceil(remainingMs / (1000 * 60 * 60)));

                return (
                  <div
                    key={req.id}
                    className="p-4 rounded-xl border border-slate-200 hover:border-teal-300 transition bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        {isFound ? (
                          <span className="bg-emerald-600 text-white text-[10px] font-black px-2 py-0.5 rounded-full shadow-xs flex items-center gap-1 uppercase">
                            <CheckCircle2 className="w-3 h-3 text-white" />
                            <span>Property Found 🎉 • Disappears in {remainingHours}h</span>
                          </span>
                        ) : (
                          <span className="bg-teal-100 text-teal-800 text-[10px] font-extrabold px-2 py-0.5 rounded-full uppercase border border-teal-200">
                            Active in Listings
                          </span>
                        )}
                        <span className="text-[11px] text-slate-400">
                          Posted {new Date(req.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                        </span>
                      </div>

                      <h4 className="font-extrabold text-slate-900 text-sm sm:text-base">
                        {req.propertyTypeNeeded} in {req.locationPreferred}
                      </h4>

                      <div className="flex items-center gap-3 text-xs text-slate-600 flex-wrap">
                        <span>
                          Budget: <strong className="text-emerald-700 font-black">${req.budgetUsd}/mo</strong>
                        </span>
                        <span>•</span>
                        <span>Move-in: <strong>{req.availabilityDate}</strong></span>
                        <span>•</span>
                        <span>Offers: <strong className="text-teal-800 font-bold">{req.offersCount || 0}</strong></span>
                        <span>•</span>
                        <span className="flex items-center gap-0.5">
                          <Eye className="w-3 h-3 text-slate-400" />
                          <span>{req.views || 0} views</span>
                        </span>
                      </div>

                      {req.amenitiesPreferred && req.amenitiesPreferred.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-1">
                          {req.amenitiesPreferred.slice(0, 4).map(a => (
                            <span
                              key={a}
                              className="text-[10px] bg-white border border-slate-200 text-slate-700 px-1.5 py-0.2 rounded"
                            >
                              {a}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Actions: Status Toggle, Edit, Share, Delete */}
                    <div className="flex items-center gap-1.5 shrink-0 self-start sm:self-auto flex-wrap">
                      {/* Status Toggle */}
                      <button
                        type="button"
                        onClick={() => handleTogglePropertyNeededFound(req)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1 cursor-pointer border ${
                          isFound
                            ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                            : 'bg-emerald-600 text-white hover:bg-emerald-700 border-emerald-600 shadow-2xs'
                        }`}
                        title={isFound ? 'Re-activate request' : 'Mark as found (disappears after 24 hours)'}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{isFound ? 'Re-activate' : 'Mark Found 🎉'}</span>
                      </button>

                      {/* Edit Button */}
                      <button
                        type="button"
                        onClick={() => setEditingPropertyNeeded(req)}
                        className="px-3 py-1.5 rounded-xl text-xs font-bold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 transition flex items-center gap-1 cursor-pointer"
                        title="Edit accommodation request"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-slate-600" />
                        <span>Edit</span>
                      </button>

                      {/* Share Button */}
                      <button
                        type="button"
                        onClick={() => setSharingPropertyNeeded(req)}
                        className="p-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-600 transition cursor-pointer"
                        title="Share request to social media"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                      </button>

                      {/* Delete Button with inline confirmation */}
                      {confirmDeleteRequestId === req.id ? (
                        <div className="flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-xl px-2 py-1">
                          <button
                            type="button"
                            onClick={() => executeDeletePropertyNeeded(req)}
                            className="px-2 py-0.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-[10px] font-bold cursor-pointer"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteRequestId(null)}
                            className="px-2 py-0.5 bg-white border border-slate-300 text-slate-600 rounded-lg text-[10px] font-semibold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteRequestId(req.id)}
                          className="p-2 rounded-xl border border-slate-200 hover:bg-rose-50 hover:text-rose-600 text-slate-400 transition cursor-pointer"
                          title="Delete request"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SECTION VISIBILITY GUARD: Only Admin sees the Registered Users, Verification, Account Governance & Safety Reports */}
      {isAdmin && (activeProfileTab === 'admin' || activeProfileTab === 'profile') && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border-2 border-amber-300 p-5 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-amber-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-amber-100 text-amber-800 rounded-xl">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2 flex-wrap">
                    <span>Users, Verification & Account Governance</span>
                    <span className="text-xs bg-amber-200 text-amber-900 px-2 py-0.5 rounded-full font-bold">
                      Admin RBAC
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500">
                    Total {allRegisteredUsers.length} registered accounts. Verify new users, assign roles, and suspend or ban abusive accounts.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={refreshRegisteredUsers}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition cursor-pointer self-start sm:self-auto"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh Users</span>
              </button>
            </div>

            {/* Search & Filter Controls */}
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Search registered users by name, email, or phone..."
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-emerald-500 outline-hidden"
                />
              </div>
              <select
                value={roleFilter}
                onChange={e => setRoleFilter(e.target.value as any)}
                className="px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white font-medium outline-hidden"
              >
                <option value="all">All Roles ({allRegisteredUsers.length})</option>
                <option value="admin">Admins</option>
                <option value="landlord">Landlords</option>
                <option value="tenant">Tenants</option>
                <option value="property_manager">Property Managers</option>
                <option value="agent">Agents</option>
              </select>
            </div>

            {/* User Table List */}
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
                  <tr>
                    <th className="px-3 py-2.5">User</th>
                    <th className="px-3 py-2.5">Email / Phone</th>
                    <th className="px-3 py-2.5">Verification & Status</th>
                    <th className="px-3 py-2.5">Role</th>
                    <th className="px-3 py-2.5 text-right">Governance Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                        No registered users found matching the filter.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map(user => {
                      const accountStatus = user.accountStatus || 'active';
                      return (
                        <tr key={user.id} className="hover:bg-slate-50/60 transition">
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-2">
                              <div className="w-7 h-7 rounded-full bg-slate-200 overflow-hidden shrink-0">
                                {user.avatar ? (
                                  <img src={user.avatar} alt="" className="w-full h-full object-cover" />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center font-bold text-slate-600 text-xs">
                                    {user.name.charAt(0).toUpperCase()}
                                  </div>
                                )}
                              </div>
                              <div>
                                <span className="font-bold text-slate-900 block truncate max-w-[150px]">
                                  {user.name}
                                </span>
                                <span className="text-[10px] text-slate-400">
                                  Joined: {new Date(user.createdAt).toLocaleDateString()}
                                </span>
                              </div>
                            </div>
                          </td>

                          <td className="px-3 py-3">
                            <span className="text-slate-800 font-mono text-[11px] block truncate max-w-[180px]">
                              {user.email}
                            </span>
                            <span className="text-[10px] text-slate-500 font-mono">
                              {user.whatsappNumber || user.phone || 'No phone'}
                            </span>
                          </td>

                          <td className="px-3 py-3 space-y-1">
                            <div className="flex flex-wrap items-center gap-1">
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1 ${
                                  user.verified
                                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                    : 'bg-slate-100 text-slate-600 border border-slate-200'
                                }`}
                              >
                                <BadgeCheck className="w-3 h-3" />
                                {user.verified ? 'Verified' : 'Unverified'}
                              </span>

                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-block ${
                                  accountStatus === 'banned'
                                    ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                    : accountStatus === 'suspended'
                                    ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                    : 'bg-sky-50 text-sky-700 border border-sky-200'
                                }`}
                              >
                                {accountStatus.toUpperCase()}
                              </span>
                            </div>
                            {user.id !== currentUser?.id && (
                              <button
                                type="button"
                                disabled={updatingUserId === user.id}
                                onClick={() => handleToggleVerifyByAdmin(user.id, !user.verified)}
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border transition cursor-pointer disabled:opacity-50 ${
                                  user.verified
                                    ? 'bg-white border-slate-300 text-slate-600 hover:bg-slate-100'
                                    : 'bg-emerald-700 border-emerald-700 text-white hover:bg-emerald-800'
                                }`}
                              >
                                {user.verified ? 'Revoke Verification' : 'Verify Account'}
                              </button>
                            )}
                          </td>

                          <td className="px-3 py-3">
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-block ${
                                user.role === 'admin'
                                  ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                  : user.role === 'landlord'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : user.role === 'property_manager'
                                  ? 'bg-purple-100 text-purple-800'
                                  : 'bg-blue-100 text-blue-800'
                              }`}
                            >
                              {user.role.toUpperCase()}
                            </span>
                          </td>

                          <td className="px-3 py-3 text-right">
                            <div className="flex flex-col items-end gap-1.5">
                              <select
                                value={user.role}
                                disabled={updatingUserId === user.id || user.id === currentUser?.id}
                                onChange={e => handleRoleChangeByAdmin(user.id, e.target.value as UserRole)}
                                className="px-2 py-1 border border-slate-300 rounded-lg text-xs bg-white font-medium outline-hidden disabled:opacity-50 cursor-pointer"
                              >
                                <option value="tenant">Tenant</option>
                                <option value="landlord">Landlord</option>
                                <option value="property_manager">Property Manager</option>
                                <option value="agent">Agent</option>
                                <option value="admin">Administrator</option>
                              </select>

                              {user.id !== currentUser?.id && (
                                <div className="flex items-center gap-1 flex-wrap justify-end">
                                  {accountStatus !== 'active' ? (
                                    <button
                                      type="button"
                                      disabled={updatingUserId === user.id}
                                      onClick={() => handleAccountStatusByAdmin(user.id, 'active')}
                                      className="px-2 py-0.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold cursor-pointer disabled:opacity-50"
                                    >
                                      Reactivate
                                    </button>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        disabled={updatingUserId === user.id}
                                        onClick={() =>
                                          handleAccountStatusByAdmin(
                                            user.id,
                                            'suspended',
                                            'Temporarily suspended by administrator review.'
                                          )
                                        }
                                        className="px-2 py-0.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold cursor-pointer disabled:opacity-50"
                                      >
                                        Suspend
                                      </button>
                                      <button
                                        type="button"
                                        disabled={updatingUserId === user.id}
                                        onClick={() =>
                                          handleAccountStatusByAdmin(
                                            user.id,
                                            'banned',
                                            'Permanently banned for violating platform safety policies.'
                                          )
                                        }
                                        className="px-2 py-0.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 text-[10px] font-bold cursor-pointer disabled:opacity-50"
                                      >
                                        Ban
                                      </button>
                                    </>
                                  )}
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Listing Safety Reports Queue */}
          <div className="bg-white rounded-2xl border-2 border-rose-200 p-5 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-rose-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-rose-100 text-rose-700 rounded-xl">
                  <Flag className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2 flex-wrap">
                    <span>Listing Safety Reports Queue</span>
                    <span className="text-xs bg-rose-100 text-rose-800 px-2 py-0.5 rounded-full font-bold">
                      {safetyReports.filter(r => r.status === 'pending').length} Pending
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500">
                    Review fake listings, copyright violations, explicit content, or harassment reports. Approving hides/removes the listing and suspends or bans the owner.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl self-start sm:self-auto text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setReportFilterStatus('pending')}
                  className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                    reportFilterStatus === 'pending' ? 'bg-white text-rose-700 shadow-2xs' : 'text-slate-600'
                  }`}
                >
                  Pending ({safetyReports.filter(r => r.status === 'pending').length})
                </button>
                <button
                  type="button"
                  onClick={() => setReportFilterStatus('resolved')}
                  className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                    reportFilterStatus === 'resolved' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                  }`}
                >
                  Resolved ({safetyReports.filter(r => r.status !== 'pending').length})
                </button>
                <button
                  type="button"
                  onClick={() => setReportFilterStatus('all')}
                  className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                    reportFilterStatus === 'all' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                  }`}
                >
                  All ({safetyReports.length})
                </button>
              </div>
            </div>

            {(() => {
              const filteredReports = safetyReports.filter(r => {
                if (reportFilterStatus === 'pending') return r.status === 'pending';
                if (reportFilterStatus === 'resolved') return r.status !== 'pending';
                return true;
              });

              if (filteredReports.length === 0) {
                return (
                  <div className="text-center py-6 bg-slate-50 rounded-xl border border-dashed border-slate-200 text-xs text-slate-500">
                    No {reportFilterStatus === 'all' ? '' : reportFilterStatus} listing reports at this time.
                  </div>
                );
              }

              return (
                <div className="space-y-3">
                  {filteredReports.map(report => {
                    const isPending = report.status === 'pending';
                    const isBusy = processingReportId === report.id;
                    return (
                      <div
                        key={report.id}
                        className={`p-4 rounded-xl border space-y-2.5 ${
                          isPending ? 'bg-rose-50/40 border-rose-200' : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200">
                                {reportReasonLabels[report.reason] || report.reason}
                              </span>
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                                  report.status === 'pending'
                                    ? 'bg-amber-100 text-amber-800'
                                    : report.status === 'approved_banned'
                                    ? 'bg-rose-600 text-white'
                                    : report.status === 'approved_suspended'
                                    ? 'bg-amber-600 text-white'
                                    : 'bg-slate-200 text-slate-700'
                                }`}
                              >
                                {report.status.replace('_', ' ')}
                              </span>
                              <span className="text-[10px] text-slate-400">
                                {new Date(report.createdAt).toLocaleString()}
                              </span>
                            </div>

                            <h4 className="font-extrabold text-xs sm:text-sm text-slate-900">
                              Listing: {report.propertyTitle}
                            </h4>
                            <p className="text-[11px] text-slate-600">
                              Reported Owner: <strong className="text-slate-900">{report.landlordName}</strong> • Reported by:{' '}
                              <strong>{report.reporterName}</strong>
                              {report.reporterEmail ? ` (${report.reporterEmail})` : ''}
                            </p>
                          </div>

                          {isPending && (
                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleResolveReport(report, 'approved_suspended')}
                                className="px-2.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 transition cursor-pointer disabled:opacity-50"
                              >
                                <ShieldAlert className="w-3.5 h-3.5" />
                                <span>Approve & Suspend</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleResolveReport(report, 'approved_banned')}
                                className="px-2.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 transition cursor-pointer disabled:opacity-50"
                              >
                                <Ban className="w-3.5 h-3.5" />
                                <span>Approve & Ban</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleResolveReport(report, 'dismissed')}
                                className="px-2.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 rounded-lg text-[11px] font-semibold transition cursor-pointer disabled:opacity-50"
                              >
                                Dismiss
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="p-2.5 bg-white rounded-lg border border-slate-200 text-xs text-slate-700 leading-relaxed">
                          <span className="font-bold text-slate-900">Report Details: </span>
                          {report.details}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Offline Database Storage & Scalability Metrics */}
      {(activeProfileTab === 'db' || activeProfileTab === 'profile') && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Database className="w-5 h-5 text-emerald-700" />
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Firestore Cloud Persistence & Local IndexedDB Cache
                </h3>
                <p className="text-xs text-slate-500">
                  Scalable cloud database with horizontal load balancing and high-speed local offline caching.
                </p>
              </div>
            </div>
          </div>

          {/* Database Metric Badges */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
              <span className="text-[10px] text-slate-400 font-bold uppercase block">
                Properties
              </span>
              <span className="text-base font-extrabold text-slate-900">
                {propCount}
              </span>
              <span className="text-[10px] text-slate-500 block">Listings cached</span>
            </div>

            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
              <span className="text-[10px] text-slate-400 font-bold uppercase block">
                Applications
              </span>
              <span className="text-base font-extrabold text-slate-900">
                {appCount}
              </span>
              <span className="text-[10px] text-slate-500 block">Rental dossiers</span>
            </div>

            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
              <span className="text-[10px] text-slate-400 font-bold uppercase block">
                Roommates
              </span>
              <span className="text-base font-extrabold text-slate-900">
                {roommateCount}
              </span>
              <span className="text-[10px] text-slate-500 block">Matching profiles</span>
            </div>

            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
              <span className="text-[10px] text-slate-400 font-bold uppercase block">
                Tenants & Leases
              </span>
              <span className="text-base font-extrabold text-slate-900">
                {tenantCount}
              </span>
              <span className="text-[10px] text-slate-500 block">Tenancies managed</span>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-xs">
            {confirmClearCache ? (
              <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl">
                <span className="text-amber-900 font-semibold">
                  Clear local offline cache? Public data re-syncs when online.
                </span>
                <button
                  type="button"
                  onClick={executeClearCache}
                  className="px-2.5 py-1 bg-amber-700 hover:bg-amber-800 text-white rounded-lg font-bold cursor-pointer"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearCache(false)}
                  className="px-2.5 py-1 bg-white border border-slate-300 text-slate-700 rounded-lg font-medium cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearCache(true)}
                className="px-3 py-1.5 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-xl font-medium transition cursor-pointer"
              >
                Clear Local Cache
              </button>
            )}
          </div>
        </div>
      )}

      {/* Account Data Management & Privacy Control Section */}
      {!isGuest && currentUser && (activeProfileTab === 'profile' || activeProfileTab === 'db') && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-slate-900 text-emerald-400">
                <HardDrive className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Account Data Management & Sovereignty
                </h3>
                <p className="text-xs text-slate-500">
                  Backup your account data, restore from JSON files, or permanently delete your account and data.
                </p>
              </div>
            </div>
            <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full w-fit">
              JSON Backup & Restore
            </span>
          </div>

          {/* Action Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {/* 1. Backup my Account Data */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-slate-50 transition flex flex-col justify-between space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-bold text-xs sm:text-sm text-slate-900">
                    <Download className="w-4 h-4 text-emerald-600" />
                    <span>Backup my Account Data</span>
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 bg-white border border-slate-200 px-2 py-0.5 rounded-md">
                    Export JSON
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Export a full, machine-readable JSON backup containing your user profile, published properties, accommodation requests, roommate dossiers, and saved listings.
                </p>
              </div>

              <button
                type="button"
                onClick={handleBackupAccountData}
                disabled={isBackingUp}
                className="w-full py-2.5 px-4 bg-emerald-700 hover:bg-emerald-800 active:scale-98 text-white rounded-xl text-xs font-bold transition shadow-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isBackingUp ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Preparing JSON Backup...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5" />
                    <span>Backup my Account Data</span>
                  </>
                )}
              </button>
            </div>

            {/* 2. Restore My Account Data */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-slate-50 transition flex flex-col justify-between space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-bold text-xs sm:text-sm text-slate-900">
                    <Upload className="w-4 h-4 text-teal-600" />
                    <span>Restore My Account Data</span>
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-teal-700 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded-md">
                    Import JSON
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Restore or migrate your account records, properties, and accommodation requests quickly by uploading a valid Comfort Property Listings JSON backup file.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowRestoreAccountModal(true)}
                className="w-full py-2.5 px-4 bg-teal-700 hover:bg-teal-800 active:scale-98 text-white rounded-xl text-xs font-bold transition shadow-xs flex items-center justify-center gap-2 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Restore My Account Data</span>
              </button>
            </div>
          </div>

          {/* 3. Danger Zone: Delete my Account and Data */}
          <div className="mt-2 p-4 rounded-xl border border-rose-200 bg-rose-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1 max-w-xl">
              <div className="flex items-center gap-2 text-rose-900 font-extrabold text-xs sm:text-sm">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>Delete my Account and Data</span>
              </div>
              <p className="text-xs text-rose-800 leading-relaxed">
                Permanently purge your account, published listings, accommodation requests, and local device records. Features a warning and a second confirmation button to avoid deleting data by mistake.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowDeleteAccountModal(true)}
              className="py-2.5 px-4 bg-rose-600 hover:bg-rose-700 active:scale-98 text-white rounded-xl text-xs font-extrabold transition shadow-xs flex items-center justify-center gap-2 cursor-pointer shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete my Account and Data</span>
            </button>
          </div>
        </div>
      )}

      {/* Device Notification Alerts & Unsubscribe Controls Card */}
      {!isGuest && currentUser && (activeProfileTab === 'profile' || activeProfileTab === 'db') && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-slate-900 text-emerald-400">
                <Bell className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Notification Alerts & Unsubscribe Controls
                </h3>
                <p className="text-xs text-slate-500">
                  Total user control over automated messaging and device behaviour. Unsubscribe at any time.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleUnsubscribeAllAlerts}
                className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5"
              >
                <BellOff className="w-3.5 h-3.5 text-rose-600" />
                <span>Unsubscribe All</span>
              </button>
              <button
                type="button"
                onClick={handleSubscribeAllAlerts}
                className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5"
              >
                <Bell className="w-3.5 h-3.5 text-emerald-600" />
                <span>Re-subscribe All</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {/* WhatsApp Notification Alert Control */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-slate-50 transition flex flex-col justify-between space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-bold text-xs sm:text-sm text-slate-900">
                    <MessageCircle className="w-4 h-4 text-emerald-600" />
                    <span>WhatsApp Rental & Match Alerts</span>
                  </div>
                  <span
                    className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md ${
                      currentUser.whatsappNotificationsEnabled !== false
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {currentUser.whatsappNotificationsEnabled !== false ? 'Subscribed' : 'Unsubscribed'}
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Sends direct, non-intrusive notifications when matching rentals, tenant demands, or roommate inquiries occur in your selected Zimbabwe locations.
                </p>
              </div>

              <div className="flex items-center justify-between pt-1 border-t border-slate-200/80">
                <span className="text-[11px] text-slate-500 font-mono">
                  {currentUser.whatsappNumber || currentUser.phone || 'Number linked'}
                </span>
                <button
                  type="button"
                  onClick={handleToggleWhatsappAlerts}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    currentUser.whatsappNotificationsEnabled !== false
                      ? 'bg-rose-100 hover:bg-rose-200 text-rose-800'
                      : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                  }`}
                >
                  {currentUser.whatsappNotificationsEnabled !== false
                    ? 'Unsubscribe from WhatsApp'
                    : 'Subscribe to WhatsApp Alerts'}
                </button>
              </div>
            </div>

            {/* Email Notification Alert Control */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-slate-50 transition flex flex-col justify-between space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-bold text-xs sm:text-sm text-slate-900">
                    <Mail className="w-4 h-4 text-teal-600" />
                    <span>Email Dossiers & Update Alerts</span>
                  </div>
                  <span
                    className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md ${
                      currentUser.emailNotificationsEnabled !== false
                        ? 'bg-teal-100 text-teal-800'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {currentUser.emailNotificationsEnabled !== false ? 'Subscribed' : 'Unsubscribed'}
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Dispatches periodic rental summaries, lease renewal reminders, and application receipts to your registered email address.
                </p>
              </div>

              <div className="flex items-center justify-between pt-1 border-t border-slate-200/80">
                <span className="text-[11px] text-slate-500 truncate max-w-[150px]">
                  {currentUser.email}
                </span>
                <button
                  type="button"
                  onClick={handleToggleEmailAlerts}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    currentUser.emailNotificationsEnabled !== false
                      ? 'bg-rose-100 hover:bg-rose-200 text-rose-800'
                      : 'bg-teal-700 hover:bg-teal-800 text-white'
                  }`}
                >
                  {currentUser.emailNotificationsEnabled !== false
                    ? 'Unsubscribe from Email'
                    : 'Subscribe to Email Alerts'}
                </button>
              </div>
            </div>
          </div>

          {/* Advanced Notification Options: Sound, Silent, Wake Device & Top Bar Tile */}
          <div className="pt-3 border-t border-slate-200 bg-slate-50 p-4 rounded-xl space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <h4 className="font-extrabold text-xs text-slate-900">
                    Push Notifications, Alert Sounds, Wake Device & Top Bar Tile
                  </h4>
                  <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded-full">
                    Total Device Control
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Choose notification options suitable for you: silent mode, sound chimes, screen wake, and floating top bar notification tile.
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowNotificationSettingsModal(true)}
                  className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition shadow-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Configure Options</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await notificationService.dispatchNotification({
                      id: `test_profile_${Date.now()}`,
                      title: 'Comfort Property Listings Alert',
                      message: 'Verified notification test: Chime sound, screen wake, and top bar notification tile active!',
                      type: 'property_match',
                      actionUrl: 'listings',
                      timestamp: Date.now(),
                    });
                    showToast('Notification test triggered: Playing chime, waking screen & dropping top bar tile.');
                  }}
                  className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300 rounded-xl text-xs font-bold transition cursor-pointer"
                >
                  Test Alert
                </button>
              </div>
            </div>

            {/* Quick status indicators */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
              <div className="p-2 bg-white rounded-lg border border-slate-200 flex items-center gap-1.5">
                {notificationService.getSettings().silentMode ? (
                  <VolumeX className="w-3.5 h-3.5 text-rose-600" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 text-emerald-600" />
                )}
                <span>
                  <strong>Alert Mode:</strong>{' '}
                  {notificationService.getSettings().silentMode ? 'Silent' : 'Sound On'}
                </span>
              </div>

              <div className="p-2 bg-white rounded-lg border border-slate-200 flex items-center gap-1.5">
                <Zap
                  className={`w-3.5 h-3.5 ${
                    notificationService.getSettings().wakeDeviceEnabled
                      ? 'text-amber-600 fill-amber-500'
                      : 'text-slate-400'
                  }`}
                />
                <span>
                  <strong>Wake Device:</strong>{' '}
                  {notificationService.getSettings().wakeDeviceEnabled ? 'Enabled' : 'Disabled'}
                </span>
              </div>

              <div className="p-2 bg-white rounded-lg border border-slate-200 flex items-center gap-1.5">
                <LayoutTemplate
                  className={`w-3.5 h-3.5 ${
                    notificationService.getSettings().topBarTileEnabled
                      ? 'text-teal-600'
                      : 'text-slate-400'
                  }`}
                />
                <span>
                  <strong>Top Bar Tile:</strong>{' '}
                  {notificationService.getSettings().topBarTileEnabled ? 'Active' : 'Muted'}
                </span>
              </div>

              <div className="p-2 bg-white rounded-lg border border-slate-200 flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5 text-indigo-600" />
                <span>
                  <strong>Tone:</strong>{' '}
                  <span className="capitalize">{notificationService.getSettings().soundChoice}</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Pro Subscriptions & Renewal Terms Card */}
      {!isGuest && currentUser && (activeProfileTab === 'profile' || activeProfileTab === 'db') && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-amber-500/20 text-amber-700">
                <Crown className="w-5 h-5 stroke-[2.3]" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Pro Subscriptions & Renewal Management
                </h3>
                <p className="text-xs text-slate-500">
                  Elevate your listings with verified status, auto-renewal transparency, and featured visibility.
                </p>
              </div>
            </div>

            {/* Renewal terms button */}
            <button
              type="button"
              onClick={() => setShowRenewalTermsModal(true)}
              className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition shadow-xs flex items-center gap-1.5 cursor-pointer w-fit"
            >
              <RefreshCw className="w-3.5 h-3.5 text-emerald-400" />
              <span>Renewal Terms</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-1">
              <span className="text-[10px] text-slate-400 font-bold uppercase block">Current Tier</span>
              <span className="font-extrabold text-slate-900 text-sm block">
                {currentUser.subscriptionTier === 'agent_pro'
                  ? 'Agent Portfolio Pro ($120/yr)'
                  : currentUser.subscriptionTier === 'pro'
                  ? 'Landlord Pro ($15/mo)'
                  : 'Free Explorer Tier'}
              </span>
              <span className="text-[11px] text-emerald-700 font-semibold block">
                {currentUser.subscriptionStatus === 'active' ? '● Active Subscription' : 'Standard Free Access'}
              </span>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-1">
              <span className="text-[10px] text-slate-400 font-bold uppercase block">Automatic Renewal</span>
              <span className="font-extrabold text-slate-900 text-sm block">
                {currentUser.subscriptionAutoRenew ? 'Enabled (Auto-Renews)' : 'Cancelled / Manual'}
              </span>
              <span className="text-[11px] text-slate-500 block">
                Cancel auto-renewal anytime with one click.
              </span>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-1">
              <span className="text-[10px] text-slate-400 font-bold uppercase block">Next Renewal Cycle</span>
              <span className="font-extrabold text-slate-900 text-sm block">
                {currentUser.subscriptionRenewsAt
                  ? new Date(currentUser.subscriptionRenewsAt).toLocaleDateString()
                  : 'N/A (Free Plan)'}
              </span>
              <span className="text-[11px] text-slate-500 block">
                Pre-billing notice sent 3 days before charge.
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleActivateProTier('pro')}
                className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer flex items-center gap-1.5"
              >
                <Crown className="w-3.5 h-3.5" />
                <span>Activate Landlord Pro ($15/mo)</span>
              </button>
              {currentUser.subscriptionStatus === 'active' && (
                <button
                  type="button"
                  onClick={handleToggleAutoRenew}
                  className="px-3 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-bold transition cursor-pointer"
                >
                  {currentUser.subscriptionAutoRenew ? 'Cancel Auto-Renewal' : 'Enable Auto-Renewal'}
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowCopyrightAgentModal(true)}
              className="text-xs text-slate-500 hover:text-rose-600 font-semibold underline underline-offset-2 cursor-pointer"
            >
              DMCA Copyright Agent & Developer Disclaimer
            </button>
          </div>
        </div>
      )}

      {/* Edit Property Needed Modal */}
      {editingPropertyNeeded && (
        <EditPropertyNeededModal
          isOpen={!!editingPropertyNeeded}
          propertyNeeded={editingPropertyNeeded}
          onClose={() => setEditingPropertyNeeded(null)}
          onUpdated={() => showToast('Accommodation request updated successfully!')}
        />
      )}

      {/* Social Platform Share Modal for Property Needed */}
      {sharingPropertyNeeded && (
        <ShareModal
          isOpen={!!sharingPropertyNeeded}
          propertyNeeded={sharingPropertyNeeded}
          onClose={() => setSharingPropertyNeeded(null)}
        />
      )}

      {/* Edit Profile Details Modal */}
      {showEditProfileModal && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/65 p-3 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden p-5 animate-in zoom-in-95 duration-150 my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="font-extrabold text-base text-slate-900">
                  Edit Profile Details
                </h3>
                <p className="text-xs text-slate-500">
                  Update contact information, location, and WhatsApp rental communications.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowEditProfileModal(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="mt-4 space-y-3.5 text-xs">
              {/* Avatar Upload */}
              <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
                <div className="w-14 h-14 rounded-2xl overflow-hidden border-2 border-emerald-500 shrink-0 bg-slate-200">
                  {editAvatar ? (
                    <img src={editAvatar} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center font-bold text-slate-400">
                      {editName.charAt(0).toUpperCase() || 'U'}
                    </div>
                  )}
                </div>
                <div className="flex-1 space-y-1">
                  <span className="font-semibold text-slate-800 block text-[11px]">
                    Profile Photo
                  </span>
                  <input
                    type="file"
                    ref={editAvatarFileRef}
                    accept="image/*"
                    onChange={handleAvatarFile}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => editAvatarFileRef.current?.click()}
                    disabled={avatarUploading}
                    className="px-3 py-1 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg text-[11px] font-semibold text-slate-700 transition cursor-pointer"
                  >
                    {avatarUploading ? 'Processing...' : 'Upload Image from Device'}
                  </button>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={e => setEditName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-hidden"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Primary Phone Number
                  </label>
                  <input
                    type="tel"
                    required
                    value={editPhone}
                    onChange={e => {
                      const newPhone = e.target.value;
                      const prevPhone = editPhone;
                      setEditPhone(newPhone);
                      // Auto-suggest the same number for WhatsApp if empty or previously matching
                      if (!editWhatsapp || editWhatsapp === prevPhone || editWhatsapp === '+263 77 ') {
                        setEditWhatsapp(newPhone);
                      }
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-hidden"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-semibold text-emerald-800">
                      WhatsApp Communications Number
                    </label>
                    {editPhone && editWhatsapp !== editPhone && (
                      <button
                        type="button"
                        onClick={() => setEditWhatsapp(editPhone)}
                        className="text-[10px] text-emerald-700 hover:text-emerald-900 font-semibold underline cursor-pointer"
                      >
                        Same as phone
                      </button>
                    )}
                  </div>
                  <input
                    type="tel"
                    required
                    value={editWhatsapp}
                    onChange={e => setEditWhatsapp(e.target.value)}
                    placeholder="+263 77 123 4567"
                    className="w-full px-3 py-2 border border-emerald-400 bg-emerald-50/40 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-hidden"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  City / Town
                </label>
                <input
                  type="text"
                  required
                  value={editCity}
                  onChange={e => setEditCity(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-hidden"
                />
              </div>

              {/* Date of Birth & Age Gate */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="block font-semibold text-slate-700">
                    Date of Birth (Age Gate: Above 16 Only)
                  </label>
                  {editBirthDate && (
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        calculateAge(editBirthDate) > 16
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {calculateAge(editBirthDate)} yrs old
                    </span>
                  )}
                </div>
                <div className="relative">
                  <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="date"
                    max={new Date().toISOString().split('T')[0]}
                    value={editBirthDate}
                    onChange={e => setEditBirthDate(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-hidden font-medium"
                  />
                </div>
                {editBirthDate && calculateAge(editBirthDate) <= 16 && (
                  <p className="text-[10px] text-rose-600 font-semibold pt-0.5">
                    Age restriction: Must be above 16 years old. Juveniles must have their guardian create and control their account instead.
                  </p>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Bio / About
                </label>
                <textarea
                  rows={3}
                  value={editBio}
                  onChange={e => setEditBio(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-hidden"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowEditProfileModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-xl text-slate-700 font-semibold hover:bg-slate-50 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold transition shadow-xs cursor-pointer"
                >
                  Save Profile Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Account & Data Wipe Modal with Double Confirmation */}
      {showDeleteAccountModal && currentUser && (
        <DeleteAccountModal
          isOpen={showDeleteAccountModal}
          user={currentUser}
          onClose={() => setShowDeleteAccountModal(false)}
          onConfirmDelete={handleConfirmDeleteAccount}
        />
      )}

      {/* Restore Account Data Modal with JSON File Upload */}
      {showRestoreAccountModal && currentUser && (
        <RestoreAccountModal
          isOpen={showRestoreAccountModal}
          currentUser={currentUser}
          onClose={() => setShowRestoreAccountModal(false)}
          onRestoreSuccess={handleRestoreSuccess}
        />
      )}

      {/* Pro Subscription Renewal Terms Modal */}
      {showRenewalTermsModal && (
        <RenewalTermsModal
          isOpen={showRenewalTermsModal}
          onClose={() => setShowRenewalTermsModal(false)}
        />
      )}

      {/* DMCA & Copyright Agent Information Modal */}
      {showCopyrightAgentModal && (
        <CopyrightAgentModal
          isOpen={showCopyrightAgentModal}
          onClose={() => setShowCopyrightAgentModal(false)}
        />
      )}

      {/* Notification Options & Alert Settings Modal */}
      {showNotificationSettingsModal && (
        <NotificationSettingsModal
          isOpen={showNotificationSettingsModal}
          onClose={() => setShowNotificationSettingsModal(false)}
          onSaved={() => showToast('Notification options updated successfully!')}
        />
      )}
    </div>
  );
};
