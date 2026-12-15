import {
  collection,
  doc,
  setDoc,
  getDocs,
  getDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  limit,
  Unsubscribe,
} from 'firebase/firestore';
import { db as firestoreDb, auth, OperationType, sanitizeForFirestore } from '../db/firebase';
import { db as dexieDb } from '../db/db';
import {
  Property,
  RoommateProfile,
  RentalApplication,
  Message,
  NotificationItem,
  User,
  PropertyNeeded,
  PropertyOffer,
  ClassifiedAd,
  ListingReport,
  MaintenanceRequest,
} from '../types';
import { notificationService } from './notificationService';
import { getDefaultPlaceholderForPropertyType } from '../utils/listingImages';

export type CloudSyncVisualState = 'synced' | 'syncing' | 'offline';

export interface CloudSyncSnapshot {
  state: CloudSyncVisualState;
  isOnline: boolean;
  isSyncing: boolean;
  activeOperations: number;
  pendingQueueCount: number;
  lastSyncedAt: number | null;
  initialHydrationDone: boolean;
}

type SyncStatusListener = (snapshot: CloudSyncSnapshot) => void;

function stripPropertyPII(prop: any, docId?: string): Property {
  const { landlordPhone: _lp, landlordEmail: _le, ...rest } = (prop || {}) as Property & { landlordEmail?: string };
  return {
    ...rest,
    id: rest.id || docId || '',
    name: rest.name || 'Unnamed Property',
    propertyType: rest.propertyType || 'House',
    city: rest.city || 'Harare',
    suburb: rest.suburb || 'Central',
    address: rest.address || `${rest.suburb || 'Central'}, ${rest.city || 'Harare'}`,
    rentUsd: typeof rest.rentUsd === 'number' ? rest.rentUsd : 0,
    listingCategory: rest.listingCategory || 'rental',
    availability: rest.availability || 'Immediate',
    moderationStatus: rest.moderationStatus || 'active',
    amenities: Array.isArray(rest.amenities) ? rest.amenities : [],
    photos:
      Array.isArray(rest.photos) && rest.photos.length > 0
        ? rest.photos.slice(0, 3)
        : [getDefaultPlaceholderForPropertyType(rest.propertyType)],
    views: typeof rest.views === 'number' ? rest.views : 0,
    rating: typeof rest.rating === 'number' ? rest.rating : 5.0,
    ratingCount: typeof rest.ratingCount === 'number' ? rest.ratingCount : 0,
    createdAt: rest.createdAt || Date.now(),
    updatedAt: rest.updatedAt || Date.now(),
  };
}

function stripRoommatePII(room: any, docId?: string): RoommateProfile {
  const { phone: _p, email: _e, ...rest } = (room || {}) as RoommateProfile;
  return {
    ...rest,
    id: rest.id || docId || '',
    name: rest.name || 'Roommate Seeker',
    age: rest.age || 20,
    gender: rest.gender || 'Other',
    occupation: rest.occupation || 'Student',
    budgetUsd: typeof rest.budgetUsd === 'number' ? rest.budgetUsd : 0,
    studentStatus: rest.studentStatus || 'Student',
    universityOrWorkplace: rest.universityOrWorkplace || '',
    preferredProvinces: Array.isArray(rest.preferredProvinces) ? rest.preferredProvinces : [],
    preferredCities: Array.isArray(rest.preferredCities) ? rest.preferredCities : [],
    preferredSuburbs: Array.isArray(rest.preferredSuburbs) ? rest.preferredSuburbs : [],
    accommodationTypeWanted: Array.isArray(rest.accommodationTypeWanted) ? rest.accommodationTypeWanted : [],
    moveInDate: rest.moveInDate || '',
    cleanliness: rest.cleanliness || 'Moderate',
    sleepSchedule: rest.sleepSchedule || 'Flexible',
    smokingPreference: rest.smokingPreference || "Doesn't Matter",
    drinkingPreference: rest.drinkingPreference || "Doesn't Matter",
    guestPolicy: rest.guestPolicy || 'Flexible',
    createdAt: rest.createdAt || Date.now(),
  };
}

function stripPropertyNeededPII(req: any, docId?: string): PropertyNeeded {
  const { tenantPhone: _tp, tenantWhatsApp: _tw, tenantEmail: _te, ...rest } = (req || {}) as PropertyNeeded & {
    tenantEmail?: string;
  };
  return {
    ...rest,
    id: rest.id || docId || '',
    tenantId: rest.tenantId || '',
    tenantName: rest.tenantName || 'Tenant Seeker',
    propertyTypeNeeded: rest.propertyTypeNeeded || 'Room',
    locationPreferred: rest.locationPreferred || 'Harare',
    budgetUsd: typeof rest.budgetUsd === 'number' ? rest.budgetUsd : 0,
    createdAt: rest.createdAt || Date.now(),
    status: rest.status || 'active',
  };
}

async function safeBulkPut<T extends { id: string }>(
  table: { bulkPut: (items: T[]) => Promise<any>; put: (item: T) => Promise<any> },
  items: T[]
) {
  if (items.length === 0) return;
  try {
    await table.bulkPut(items);
  } catch (err) {
    console.warn('bulkPut note, using individual put fallback:', err);
    for (const item of items) {
      try {
        await table.put(item);
      } catch (e) {
        console.warn('Individual put fallback error for item:', item.id, e);
      }
    }
  }
}

class FirebaseSyncService {
  private publicUnsubscribers: Unsubscribe[] = [];
  private userUnsubscribers: Unsubscribe[] = [];
  private isProcessingQueue = false;
  private isPublicSyncRunning = false;
  private currentSyncedUserId: string | null = null;
  private activeOperations = 0;
  private pendingQueueCount = 0;
  private isOnlineState = typeof navigator !== 'undefined' ? navigator.onLine : true;
  private lastSyncedAt: number | null = null;
  private lastPublicRefreshAt = 0;
  private inFlightRefresh: Promise<void> | null = null;
  private initialPublicCollectionsLoaded = new Set<string>();
  private initialHydrationDone = false;
  private listeners = new Set<SyncStatusListener>();

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        this.isOnlineState = true;
        this.emitSyncStatus();
        void this.syncNow();
      });

      window.addEventListener('offline', () => {
        this.isOnlineState = false;
        this.emitSyncStatus();
      });

      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && navigator.onLine) {
          this.isOnlineState = true;
          void this.refreshPendingQueueCount().then(count => {
            if (count > 0) {
              void this.processOfflineQueue();
            } else {
              void this.refreshPublicCatalog(false);
            }
          });
        }
      });

      void this.refreshPendingQueueCount();
    }
  }

  public getSyncStatus(): CloudSyncSnapshot {
    const online = typeof navigator !== 'undefined' ? navigator.onLine && this.isOnlineState : this.isOnlineState;
    const isSyncing =
      online &&
      (this.activeOperations > 0 ||
        this.isProcessingQueue ||
        (this.isPublicSyncRunning && !this.initialHydrationDone));

    const state: CloudSyncVisualState = !online
      ? 'offline'
      : isSyncing
      ? 'syncing'
      : 'synced';

    return {
      state,
      isOnline: online,
      isSyncing,
      activeOperations: this.activeOperations,
      pendingQueueCount: this.pendingQueueCount,
      lastSyncedAt: this.lastSyncedAt,
      initialHydrationDone: this.initialHydrationDone,
    };
  }

  public subscribeSyncStatus(listener: SyncStatusListener): () => void {
    this.listeners.add(listener);
    listener(this.getSyncStatus());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitSyncStatus() {
    const snap = this.getSyncStatus();
    this.listeners.forEach(listener => {
      try {
        listener(snap);
      } catch {
        // Ignore subscriber error
      }
    });
  }

  public async refreshPendingQueueCount(): Promise<number> {
    try {
      const count = await dexieDb.offlineQueue
        .filter(item => item.status === 'pending' || item.status === 'syncing')
        .count();
      this.pendingQueueCount = count;
      this.emitSyncStatus();
      return count;
    } catch {
      return this.pendingQueueCount;
    }
  }

  public beginSyncOperation() {
    this.activeOperations++;
    this.emitSyncStatus();
  }

  public endSyncOperation(markSuccess = true) {
    this.activeOperations = Math.max(0, this.activeOperations - 1);
    if (markSuccess && this.isOnlineState) {
      this.lastSyncedAt = Date.now();
    }
    this.emitSyncStatus();
  }

  /**
   * Wraps any cloud write or read task so the top-bar sync indicator reflects active sync
   * immediately on data entry and confirms with a green cloud on completion.
   */
  public async trackCloudSync<T>(task: () => Promise<T>): Promise<T> {
    this.beginSyncOperation();
    let succeeded = false;
    try {
      const result = await task();
      succeeded = true;
      return result;
    } finally {
      this.endSyncOperation(succeeded);
    }
  }

  /**
   * Immediately flushes pending offline writes and pulls latest global data from Firestore.
   */
  public async syncNow(): Promise<void> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.isOnlineState = false;
      this.emitSyncStatus();
      return;
    }
    this.isOnlineState = true;
    this.emitSyncStatus();

    await Promise.allSettled([
      this.processOfflineQueue(),
      this.refreshPublicCatalog(true),
    ]);
  }

  private markCollectionHydrated(name: string, fromCache: boolean) {
    this.initialPublicCollectionsLoaded.add(name);
    if (
      !this.initialHydrationDone &&
      (this.initialPublicCollectionsLoaded.has('properties') ||
        this.initialPublicCollectionsLoaded.size >= 2)
    ) {
      this.initialHydrationDone = true;
      if (!fromCache && this.isOnlineState) {
        this.lastSyncedAt = Date.now();
      }
      this.emitSyncStatus();
    } else if (!fromCache && this.isOnlineState) {
      this.lastSyncedAt = Date.now();
      this.emitSyncStatus();
    }
  }

  private handleListenerError(error: unknown, path: string, requiresAuth: boolean) {
    if (requiresAuth && !auth.currentUser) {
      // Listener received teardown callback after sign-out; ignore cleanly
      return;
    }
    const errMsg = error instanceof Error ? error.message : String(error);
    if (errMsg.includes('the client is offline') || errMsg.includes('unavailable')) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        this.isOnlineState = false;
      }
      this.initialHydrationDone = true;
      this.emitSyncStatus();
      return;
    }
    console.warn(
      `Firestore sync notice (${OperationType.LIST} ${path}):`,
      errMsg
    );
  }

  /**
   * Refreshes the public catalog from Firestore into local Dexie cache immediately.
   * Deduplicated & throttled unless force=true so tab navigation stays instant.
   */
  public async refreshPublicCatalog(force = false): Promise<void> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.isOnlineState = false;
      this.initialHydrationDone = true;
      this.emitSyncStatus();
      return;
    }

    const now = Date.now();
    if (!force && this.isPublicSyncRunning && this.initialHydrationDone && now - this.lastPublicRefreshAt < 15000) {
      return;
    }

    if (this.inFlightRefresh) {
      return this.inFlightRefresh;
    }

    this.inFlightRefresh = (async () => {
      this.beginSyncOperation();
      let succeeded = false;
      try {
        const [propSnap, roomSnap, neededSnap, adSnap] = await Promise.allSettled([
          getDocs(query(collection(firestoreDb, 'properties'), limit(200))),
          getDocs(query(collection(firestoreDb, 'roommateProfiles'), limit(200))),
          getDocs(query(collection(firestoreDb, 'propertiesNeeded'), limit(200))),
          getDocs(query(collection(firestoreDb, 'classifiedAds'), limit(200))),
        ]);

        if (propSnap.status === 'fulfilled' && !propSnap.value.empty) {
          const props: Property[] = [];
          propSnap.value.forEach(d => props.push(stripPropertyPII(d.data(), d.id)));
          await safeBulkPut(dexieDb.properties, props);
        }

        if (roomSnap.status === 'fulfilled' && !roomSnap.value.empty) {
          const rooms: RoommateProfile[] = [];
          roomSnap.value.forEach(d => rooms.push(stripRoommatePII(d.data(), d.id)));
          await safeBulkPut(dexieDb.roommateProfiles, rooms);
        }

        if (neededSnap.status === 'fulfilled' && !neededSnap.value.empty) {
          const neededList: PropertyNeeded[] = [];
          neededSnap.value.forEach(d => neededList.push(stripPropertyNeededPII(d.data(), d.id)));
          await safeBulkPut(dexieDb.propertiesNeeded, neededList);
        }

        if (adSnap.status === 'fulfilled' && !adSnap.value.empty) {
          const adsList: ClassifiedAd[] = [];
          adSnap.value.forEach(d => adsList.push(d.data() as ClassifiedAd));
          await safeBulkPut(dexieDb.classifiedAds, adsList);
        }

        // Purge any stuck queue items with permission errors from previous runs
        const staleQueue = await dexieDb.offlineQueue.where('status').equals('failed').toArray();
        for (const sq of staleQueue) {
          if (
            sq.errorMessage?.includes('permission') ||
            sq.errorMessage?.includes('Missing or insufficient permissions') ||
            sq.retryCount >= 2
          ) {
            await dexieDb.offlineQueue.delete(sq.id);
          }
        }

        this.lastPublicRefreshAt = Date.now();
        this.initialHydrationDone = true;
        succeeded = true;
        await this.refreshPendingQueueCount();
      } catch (err) {
        console.warn('Public cloud cache hydration note:', err);
        this.initialHydrationDone = true;
      } finally {
        this.inFlightRefresh = null;
        this.endSyncOperation(succeeded);
      }
    })();

    return this.inFlightRefresh;
  }

  /**
   * Starts live public listeners immediately without blocking on prior getDocs roundtrips.
   * Runs for all users, all sessions, and all guest browsers across devices.
   */
  public startPublicSync() {
    if (this.isPublicSyncRunning) {
      return;
    }
    this.isPublicSyncRunning = true;
    this.emitSyncStatus();

    // Fail-safe hydration mark if offline or network stalls on cold start
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        if (!this.initialHydrationDone) {
          this.initialHydrationDone = true;
          this.emitSyncStatus();
        }
      }, 2500);
    }

    // 1. Real-time Properties Listener (all sessions, all devices, including guests)
    const propertiesPath = 'properties';
    const unsubProps = onSnapshot(
      query(collection(firestoreDb, propertiesPath), limit(200)),
      async snapshot => {
        try {
          const props: Property[] = [];
          const remoteIds = new Set<string>();
          snapshot.forEach(docSnap => {
            props.push(stripPropertyPII(docSnap.data(), docSnap.id));
            remoteIds.add(docSnap.id);
          });

          for (const change of snapshot.docChanges()) {
            if (change.type === 'removed') {
              await dexieDb.properties.delete(change.doc.id);
            }
          }

          if (!snapshot.metadata.fromCache && remoteIds.size < 200) {
            const pendingQueue = await dexieDb.offlineQueue
              .filter(q => q.actionType === 'create_listing' || q.actionType === 'update_listing')
              .toArray();
            const pendingIds = new Set(pendingQueue.map(q => q.payload?.id).filter(Boolean));
            const localProps = await dexieDb.properties.toArray();
            for (const localProp of localProps) {
              if (!remoteIds.has(localProp.id) && !pendingIds.has(localProp.id)) {
                await dexieDb.properties.delete(localProp.id);
              }
            }
          }

          if (props.length > 0) {
            await safeBulkPut(dexieDb.properties, props);
          }
          this.markCollectionHydrated('properties', snapshot.metadata.fromCache);
        } catch (syncErr) {
          console.error('Properties sync error:', syncErr);
          this.markCollectionHydrated('properties', true);
        }
      },
      error => {
        this.handleListenerError(error, propertiesPath, false);
      }
    );
    this.publicUnsubscribers.push(unsubProps);

    // 2. Real-time Roommate Matching Profiles Listener (all sessions, all devices, including guests)
    const roommatesPath = 'roommateProfiles';
    const unsubRoommates = onSnapshot(
      query(collection(firestoreDb, roommatesPath), limit(200)),
      async snapshot => {
        try {
          const profiles: RoommateProfile[] = [];
          const remoteIds = new Set<string>();
          snapshot.forEach(docSnap => {
            profiles.push(stripRoommatePII(docSnap.data(), docSnap.id));
            remoteIds.add(docSnap.id);
          });

          for (const change of snapshot.docChanges()) {
            if (change.type === 'removed') {
              await dexieDb.roommateProfiles.delete(change.doc.id);
            }
          }

          if (!snapshot.metadata.fromCache && remoteIds.size < 200) {
            const localProfiles = await dexieDb.roommateProfiles.toArray();
            for (const localProf of localProfiles) {
              if (!remoteIds.has(localProf.id)) {
                await dexieDb.roommateProfiles.delete(localProf.id);
              }
            }
          }

          if (profiles.length > 0) {
            await safeBulkPut(dexieDb.roommateProfiles, profiles);
          }
          this.markCollectionHydrated('roommateProfiles', snapshot.metadata.fromCache);
        } catch (syncErr) {
          console.error('Roommate sync error:', syncErr);
          this.markCollectionHydrated('roommateProfiles', true);
        }
      },
      error => {
        this.handleListenerError(error, roommatesPath, false);
      }
    );
    this.publicUnsubscribers.push(unsubRoommates);

    // 3. Real-time Properties Needed Listener (Tenant Accommodation Demands)
    const neededPath = 'propertiesNeeded';
    const unsubNeeded = onSnapshot(
      query(collection(firestoreDb, neededPath), limit(200)),
      async snapshot => {
        try {
          const needed: PropertyNeeded[] = [];
          const remoteIds = new Set<string>();
          snapshot.forEach(docSnap => {
            needed.push(stripPropertyNeededPII(docSnap.data(), docSnap.id));
            remoteIds.add(docSnap.id);
          });

          for (const change of snapshot.docChanges()) {
            if (change.type === 'removed') {
              await dexieDb.propertiesNeeded.delete(change.doc.id);
            }
          }

          if (!snapshot.metadata.fromCache && remoteIds.size < 200) {
            const pendingQueue = await dexieDb.offlineQueue
              .filter(q => q.actionType === 'create_property_needed' || q.actionType === 'update_property_needed')
              .toArray();
            const pendingIds = new Set(pendingQueue.map(q => q.payload?.id).filter(Boolean));
            const localNeeded = await dexieDb.propertiesNeeded.toArray();
            for (const localItem of localNeeded) {
              if (!remoteIds.has(localItem.id) && !pendingIds.has(localItem.id)) {
                await dexieDb.propertiesNeeded.delete(localItem.id);
              }
            }
          }

          if (needed.length > 0) {
            await safeBulkPut(dexieDb.propertiesNeeded, needed);
          }
          this.markCollectionHydrated('propertiesNeeded', snapshot.metadata.fromCache);
        } catch (syncErr) {
          console.error('PropertiesNeeded sync error:', syncErr);
          this.markCollectionHydrated('propertiesNeeded', true);
        }
      },
      error => {
        this.handleListenerError(error, neededPath, false);
      }
    );
    this.publicUnsubscribers.push(unsubNeeded);

    // 4. Real-time Classified Ads & Promotional Banners Listener (active public ads for guests/users)
    const adsPath = 'classifiedAds';
    const unsubAds = onSnapshot(
      query(collection(firestoreDb, adsPath), limit(200)),
      async snapshot => {
        try {
          const ads: ClassifiedAd[] = [];
          const remoteIds = new Set<string>();
          snapshot.forEach(docSnap => {
            const data = docSnap.data() as ClassifiedAd;
            ads.push(data);
            remoteIds.add(docSnap.id);
          });

          if (!snapshot.metadata.fromCache && remoteIds.size < 200) {
            const pendingQueue = await dexieDb.offlineQueue
              .where('actionType')
              .equals('save_classified_ad')
              .toArray();
            const pendingIds = new Set(pendingQueue.map(q => q.payload?.id).filter(Boolean));
            const localAds = await dexieDb.classifiedAds.toArray();
            for (const localAd of localAds) {
              if (!remoteIds.has(localAd.id) && !pendingIds.has(localAd.id)) {
                await dexieDb.classifiedAds.delete(localAd.id);
              }
            }
          }

          if (ads.length > 0) {
            await safeBulkPut(dexieDb.classifiedAds, ads);
          }
          this.markCollectionHydrated('classifiedAds', snapshot.metadata.fromCache);
        } catch (syncErr) {
          console.error('ClassifiedAds sync error:', syncErr);
          this.markCollectionHydrated('classifiedAds', true);
        }
      },
      error => {
        this.handleListenerError(error, adsPath, false);
      }
    );
    this.publicUnsubscribers.push(unsubAds);
  }

  /**
   * Stops public listeners (e.g. during logout cache wipe before restarting clean public sync)
   */
  public stopPublicSync() {
    this.publicUnsubscribers.forEach(unsub => unsub());
    this.publicUnsubscribers = [];
    this.isPublicSyncRunning = false;
    this.initialPublicCollectionsLoaded.clear();
    this.initialHydrationDone = false;
    this.emitSyncStatus();
  }

  /**
   * Starts authenticated user-specific listeners:
   * Real-time encrypted messages, rental applications, user notifications, reports, and admin user directory.
   */
  public startUserSync(userId: string, isAdmin: boolean) {
    if (this.currentSyncedUserId === userId) return;
    this.stopUserSync();
    this.currentSyncedUserId = userId;

    try {
      // 1. Messages Listener (where user is recipient)
      let isInitialMsgsLoad = true;
      const messagesPath = 'messages';
      const unsubRecvMsgs = onSnapshot(
        query(collection(firestoreDb, messagesPath), where('recipientId', '==', userId)),
        async snapshot => {
          const msgs: Message[] = [];
          snapshot.forEach(docSnap => {
            msgs.push(docSnap.data() as Message);
          });
          if (msgs.length > 0) {
            await dexieDb.messages.bulkPut(msgs);
          }

          if (!isInitialMsgsLoad) {
            snapshot.docChanges().forEach(change => {
              if (change.type === 'added') {
                const msg = change.doc.data() as Message;
                notificationService.dispatchNotification({
                  id: msg.id,
                  title: `Message from ${msg.senderName || 'Tenant / Landlord'}`,
                  message: msg.content || 'Sent you a new rental message.',
                  type: 'message',
                  actionUrl: `messages?user=${msg.senderId}&name=${encodeURIComponent(msg.senderName || 'User')}`,
                  timestamp: msg.timestamp,
                });
              }
            });
          }
          isInitialMsgsLoad = false;
        },
        error => {
          this.handleListenerError(error, messagesPath, true);
        }
      );
      this.userUnsubscribers.push(unsubRecvMsgs);

      // 2. Messages Listener (where user is sender)
      const unsubSentMsgs = onSnapshot(
        query(collection(firestoreDb, messagesPath), where('senderId', '==', userId)),
        async snapshot => {
          const msgs: Message[] = [];
          snapshot.forEach(docSnap => {
            msgs.push(docSnap.data() as Message);
          });
          if (msgs.length > 0) {
            await dexieDb.messages.bulkPut(msgs);
          }
        },
        error => {
          this.handleListenerError(error, messagesPath, true);
        }
      );
      this.userUnsubscribers.push(unsubSentMsgs);

      // 3. Rental Applications Listener (as applicant)
      let isInitialApplicantApps = true;
      const appsPath = 'applications';
      const unsubApplicant = onSnapshot(
        query(collection(firestoreDb, appsPath), where('applicantId', '==', userId)),
        async snapshot => {
          const apps: RentalApplication[] = [];
          snapshot.forEach(docSnap => {
            apps.push(docSnap.data() as RentalApplication);
          });
          snapshot.docChanges().forEach(async change => {
            if (change.type === 'removed') {
              await dexieDb.applications.delete(change.doc.id);
            } else if (change.type === 'modified' && !isInitialApplicantApps) {
              const app = change.doc.data() as RentalApplication;
              if (app.status === 'approved' || app.status === 'rejected') {
                notificationService.dispatchNotification({
                  id: `app_upd_${app.id}_${app.status}`,
                  dedupeKey: `app_upd_${app.id}_${app.status}`,
                  userId,
                  title: `Application ${app.status === 'approved' ? 'Approved!' : 'Updated'}: ${app.propertyName}`,
                  message: `Your rental/enquiry application for "${app.propertyName}" was ${app.status}.`,
                  type: 'application_update',
                  actionUrl: `listings?propertyId=${app.propertyId}`,
                  timestamp: Date.now(),
                });
              }
            }
          });
          if (apps.length > 0) {
            await dexieDb.applications.bulkPut(apps);
          }
          isInitialApplicantApps = false;
        },
        error => {
          this.handleListenerError(error, appsPath, true);
        }
      );
      this.userUnsubscribers.push(unsubApplicant);

      // 4. Rental Applications Listener (as landlord)
      let isInitialLandlordApps = true;
      const unsubLandlordApps = onSnapshot(
        query(collection(firestoreDb, appsPath), where('landlordId', '==', userId)),
        async snapshot => {
          const apps: RentalApplication[] = [];
          snapshot.forEach(docSnap => {
            apps.push(docSnap.data() as RentalApplication);
          });
          snapshot.docChanges().forEach(async change => {
            if (change.type === 'removed') {
              await dexieDb.applications.delete(change.doc.id);
            }
          });
          if (apps.length > 0) {
            await dexieDb.applications.bulkPut(apps);
          }

          if (!isInitialLandlordApps) {
            snapshot.docChanges().forEach(change => {
              if (change.type === 'added') {
                const app = change.doc.data() as RentalApplication;
                if (app.applicantId !== userId) {
                  notificationService.dispatchNotification({
                    id: app.id,
                    dedupeKey: `app_${app.id}`,
                    userId,
                    title: `New Application for ${app.propertyName}`,
                    message: `${app.applicantName} applied for "${app.propertyName}". Proposed date: ${app.proposedMoveInDate}.`,
                    type: 'application_update',
                    actionUrl: 'landlord?tab=applications',
                    timestamp: app.appliedAt,
                  });
                }
              }
            });
          }
          isInitialLandlordApps = false;
        },
        error => {
          this.handleListenerError(error, appsPath, true);
        }
      );
      this.userUnsubscribers.push(unsubLandlordApps);

      // 5. Notifications Listener
      let isInitialNotifLoad = true;
      const notifsPath = 'notifications';
      const unsubNotifs = onSnapshot(
        query(collection(firestoreDb, notifsPath), where('userId', '==', userId)),
        async snapshot => {
          const notifs: NotificationItem[] = [];
          snapshot.forEach(docSnap => {
            notifs.push(docSnap.data() as NotificationItem);
          });
          snapshot.docChanges().forEach(async change => {
            if (change.type === 'removed') {
              await dexieDb.notifications.delete(change.doc.id);
            }
          });
          if (notifs.length > 0) {
            await dexieDb.notifications.bulkPut(notifs);
          }

          if (!isInitialNotifLoad) {
            snapshot.docChanges().forEach(change => {
              if (change.type === 'added') {
                const notif = change.doc.data() as NotificationItem;
                if (!notif.read) {
                  const dedupeKey = notif.id.startsWith('notif_') ? notif.id.slice(6) : notif.id;
                  notificationService.dispatchNotification({
                    id: notif.id,
                    dedupeKey,
                    userId: notif.userId,
                    title: notif.title,
                    message: notif.message,
                    type: notif.type,
                    actionUrl: notif.actionUrl,
                    timestamp: notif.timestamp,
                  });
                }
              }
            });
          }
          isInitialNotifLoad = false;
        },
        error => {
          this.handleListenerError(error, notifsPath, true);
        }
      );
      this.userUnsubscribers.push(unsubNotifs);

      // 6. Property Offers Listener (where user is tenant recipient)
      let isInitialOffersLoad = true;
      const offersPath = 'propertyOffers';
      const unsubTenantOffers = onSnapshot(
        query(collection(firestoreDb, offersPath), where('tenantId', '==', userId)),
        async snapshot => {
          const offers: PropertyOffer[] = [];
          snapshot.forEach(docSnap => {
            offers.push(docSnap.data() as PropertyOffer);
          });
          snapshot.docChanges().forEach(async change => {
            if (change.type === 'removed') {
              await dexieDb.propertyOffers.delete(change.doc.id);
            } else if (change.type === 'added' && !isInitialOffersLoad) {
              const offer = change.doc.data() as PropertyOffer;
              if (offer.landlordId !== userId) {
                notificationService.dispatchNotification({
                  id: offer.id,
                  dedupeKey: `offer_${offer.id}`,
                  userId,
                  title: `New Property Offer: ${offer.propertyName}`,
                  message: `${offer.landlordName} sent an offer for ${offer.propertyType} ($${offer.rentUsd}/mo in ${offer.location}).`,
                  type: 'property_offer',
                  actionUrl: `landlord?tab=offers&offerId=${offer.id}`,
                  timestamp: offer.createdAt,
                });
              }
            }
          });
          if (offers.length > 0) {
            await dexieDb.propertyOffers.bulkPut(offers);
          }
          isInitialOffersLoad = false;
        },
        error => {
          this.handleListenerError(error, offersPath, true);
        }
      );
      this.userUnsubscribers.push(unsubTenantOffers);

      // 7. Property Offers Listener (where user is landlord/agent sender)
      let isInitialLandlordOffers = true;
      const unsubLandlordOffers = onSnapshot(
        query(collection(firestoreDb, offersPath), where('landlordId', '==', userId)),
        async snapshot => {
          const offers: PropertyOffer[] = [];
          snapshot.forEach(docSnap => {
            offers.push(docSnap.data() as PropertyOffer);
          });
          snapshot.docChanges().forEach(async change => {
            if (change.type === 'removed') {
              await dexieDb.propertyOffers.delete(change.doc.id);
            } else if (change.type === 'modified' && !isInitialLandlordOffers) {
              const offer = change.doc.data() as PropertyOffer;
              if (offer.status === 'accepted' || offer.status === 'declined') {
                notificationService.dispatchNotification({
                  id: `offer_reply_${offer.id}_${offer.status}`,
                  dedupeKey: `offer_reply_${offer.id}_${offer.status}`,
                  userId,
                  title: `Property Offer ${offer.status === 'accepted' ? 'Accepted!' : 'Declined'}: ${offer.propertyName}`,
                  message: `${offer.tenantName || 'A tenant'} ${offer.status} your offer for "${offer.propertyName}" ($${offer.rentUsd}/mo).`,
                  type: 'property_offer',
                  actionUrl: `landlord?tab=property_offers&offerId=${offer.id}`,
                  timestamp: Date.now(),
                });
              }
            }
          });
          if (offers.length > 0) {
            await dexieDb.propertyOffers.bulkPut(offers);
          }
          isInitialLandlordOffers = false;
        },
        error => {
          this.handleListenerError(error, offersPath, true);
        }
      );
      this.userUnsubscribers.push(unsubLandlordOffers);

      // 7b. Maintenance / Repair Tickets Listeners (Property Owner & Tenant Reporter)
      const maintenancePath = 'maintenanceRequests';
      let isInitialLandlordMaint = true;
      const unsubLandlordMaint = onSnapshot(
        query(collection(firestoreDb, maintenancePath), where('landlordId', '==', userId)),
        async snapshot => {
          const tickets: MaintenanceRequest[] = [];
          snapshot.forEach(docSnap => {
            tickets.push(docSnap.data() as MaintenanceRequest);
          });
          snapshot.docChanges().forEach(async change => {
            if (change.type === 'removed') {
              await dexieDb.maintenanceRequests.delete(change.doc.id);
            } else if (change.type === 'added' && !isInitialLandlordMaint) {
              const ticket = change.doc.data() as MaintenanceRequest;
              if (ticket.tenantId !== userId) {
                notificationService.dispatchNotification({
                  id: ticket.id,
                  dedupeKey: `maint_${ticket.id}`,
                  userId,
                  title: `New Repair Ticket: ${ticket.propertyName}`,
                  message: `[${(ticket.urgency || 'medium').toUpperCase()}] ${ticket.title} reported for "${ticket.propertyName}".`,
                  type: 'maintenance_update',
                  actionUrl: 'landlord?tab=maintenance',
                  timestamp: ticket.reportedAt,
                });
              }
            }
          });
          if (tickets.length > 0) {
            await dexieDb.maintenanceRequests.bulkPut(tickets);
          }
          isInitialLandlordMaint = false;
        },
        error => {
          this.handleListenerError(error, maintenancePath, true);
        }
      );
      this.userUnsubscribers.push(unsubLandlordMaint);

      let isInitialTenantMaint = true;
      const unsubTenantMaint = onSnapshot(
        query(collection(firestoreDb, maintenancePath), where('tenantId', '==', userId)),
        async snapshot => {
          const tickets: MaintenanceRequest[] = [];
          snapshot.forEach(docSnap => {
            tickets.push(docSnap.data() as MaintenanceRequest);
          });
          snapshot.docChanges().forEach(async change => {
            if (change.type === 'removed') {
              await dexieDb.maintenanceRequests.delete(change.doc.id);
            } else if (change.type === 'modified' && !isInitialTenantMaint) {
              const ticket = change.doc.data() as MaintenanceRequest;
              if (ticket.landlordId !== userId) {
                notificationService.dispatchNotification({
                  id: `maint_upd_${ticket.id}_${ticket.status}`,
                  dedupeKey: `maint_upd_${ticket.id}_${ticket.status}`,
                  userId,
                  title: `Repair ${ticket.status.replace('_', ' ').toUpperCase()}: ${ticket.propertyName}`,
                  message: `Your ticket "${ticket.title}" for "${ticket.propertyName}" is now ${ticket.status.replace('_', ' ')}.`,
                  type: 'maintenance_update',
                  actionUrl: 'landlord?tab=maintenance',
                  timestamp: ticket.updatedAt || ticket.resolvedAt || Date.now(),
                });
              }
            }
          });
          if (tickets.length > 0) {
            await dexieDb.maintenanceRequests.bulkPut(tickets);
          }
          isInitialTenantMaint = false;
        },
        error => {
          this.handleListenerError(error, maintenancePath, true);
        }
      );
      this.userUnsubscribers.push(unsubTenantMaint);

      // 8. Admin-only listeners: Registered Users, All Classified Ads (including drafts), & Safety Reports
      if (isAdmin) {
        const usersPath = 'users';
        const unsubUsers = onSnapshot(
          collection(firestoreDb, usersPath),
          async snapshot => {
            const users: User[] = [];
            snapshot.forEach(docSnap => {
              users.push(docSnap.data() as User);
            });
            if (users.length > 0) {
              await dexieDb.users.bulkPut(users);
            }
          },
          error => {
            this.handleListenerError(error, usersPath, true);
          }
        );
        this.userUnsubscribers.push(unsubUsers);

        const adminAdsUnsub = onSnapshot(
          query(collection(firestoreDb, 'classifiedAds'), limit(200)),
          async snapshot => {
            const ads: ClassifiedAd[] = [];
            snapshot.forEach(docSnap => {
              ads.push(docSnap.data() as ClassifiedAd);
            });
            if (ads.length > 0) {
              await dexieDb.classifiedAds.bulkPut(ads);
            }
          },
          error => {
            this.handleListenerError(error, 'classifiedAds', true);
          }
        );
        this.userUnsubscribers.push(adminAdsUnsub);

        let isInitialReportsLoad = true;
        const reportsPath = 'reports';
        const unsubAdminReports = onSnapshot(
          query(collection(firestoreDb, reportsPath), limit(200)),
          async snapshot => {
            const reports: ListingReport[] = [];
            snapshot.forEach(docSnap => {
              reports.push(docSnap.data() as ListingReport);
            });
            snapshot.docChanges().forEach(async change => {
              if (change.type === 'removed') {
                await dexieDb.reports.delete(change.doc.id);
              } else if (change.type === 'added' && !isInitialReportsLoad) {
                const rep = change.doc.data() as ListingReport;
                if (rep.status === 'pending') {
                  notificationService.dispatchNotification({
                    id: rep.id,
                    title: `Safety Report: ${rep.propertyTitle}`,
                    message: `${rep.reporterName} reported "${rep.propertyTitle}" (${rep.reason}). Review in Settings > Users.`,
                    type: 'report_submitted',
                    actionUrl: 'profile?tab=admin',
                    timestamp: rep.createdAt,
                  });
                }
              }
            });
            if (reports.length > 0) {
              await dexieDb.reports.bulkPut(reports);
            }
            isInitialReportsLoad = false;
          },
          error => {
            this.handleListenerError(error, reportsPath, true);
          }
        );
        this.userUnsubscribers.push(unsubAdminReports);
      } else {
        // Non-admins can view their own submitted reports
        const unsubMyReports = onSnapshot(
          query(collection(firestoreDb, 'reports'), where('reporterId', '==', userId), limit(50)),
          async snapshot => {
            const reports: ListingReport[] = [];
            snapshot.forEach(docSnap => {
              reports.push(docSnap.data() as ListingReport);
            });
            if (reports.length > 0) {
              await dexieDb.reports.bulkPut(reports);
            }
          },
          error => {
            this.handleListenerError(error, 'reports', true);
          }
        );
        this.userUnsubscribers.push(unsubMyReports);
      }
    } catch (err) {
      console.warn('User sync setup warning:', err);
    }
  }

  /**
   * Stops authenticated user listeners, but keeps public sync running
   */
  public stopUserSync() {
    this.userUnsubscribers.forEach(unsub => unsub());
    this.userUnsubscribers = [];
    this.currentSyncedUserId = null;
  }

  private itemBelongsToUser(actionType: string, payload: any, currentUid: string): boolean {
    if (!payload) return false;
    switch (actionType) {
      case 'send_message':
        return payload.senderId === currentUid;
      case 'create_listing':
      case 'update_listing':
        return !payload.landlordId || payload.landlordId === currentUid;
      case 'submit_application':
        return payload.applicantId === currentUid;
      case 'record_payment':
      case 'submit_maintenance':
      case 'update_maintenance_status':
        return payload.landlordId === currentUid || payload.tenantId === currentUid;
      case 'create_property_needed':
      case 'update_property_needed':
      case 'delete_property_needed':
        return payload.tenantId === currentUid;
      case 'make_property_offer':
        return payload.landlordId === currentUid;
      case 'submit_report':
        return payload.reporterId === currentUid;
      case 'send_notification':
        return Boolean(payload.id && payload.userId);
      case 'save_classified_ad':
      case 'delete_classified_ad':
        return true; // guarded by Firestore isAdmin()
      default:
        return false;
    }
  }

  /**
   * Process pending offline changes from Dexie queue to Firestore with conflict & ownership protection
   */
  public async processOfflineQueue(): Promise<{ processed: number; errors: number }> {
    if (this.isProcessingQueue) return { processed: 0, errors: 0 };
    const activeUid = auth.currentUser?.uid;
    if (!navigator.onLine || !activeUid) {
      await this.refreshPendingQueueCount();
      return { processed: 0, errors: 0 };
    }

    this.isProcessingQueue = true;
    this.beginSyncOperation();
    let processed = 0;
    let errors = 0;

    try {
      const pendingItems = await dexieDb.offlineQueue
        .where('status')
        .anyOf('pending', 'failed')
        .toArray();

      for (const item of pendingItems) {
        if (!this.itemBelongsToUser(item.actionType, item.payload, activeUid)) {
          await dexieDb.offlineQueue.delete(item.id);
          continue;
        }

        try {
          await dexieDb.offlineQueue.update(item.id, { status: 'syncing' });

          if (item.actionType === 'send_message') {
            const message = sanitizeForFirestore(item.payload as Message);
            await setDoc(doc(firestoreDb, 'messages', message.id), message);
            await dexieDb.messages.update(message.id, { status: 'sent' });
          } else if (item.actionType === 'create_listing') {
            const property = sanitizeForFirestore(stripPropertyPII(item.payload as Property));
            await setDoc(doc(firestoreDb, 'properties', property.id), property);
          } else if (item.actionType === 'update_listing') {
            const id = item.payload?.id;
            if (id) {
              const docRef = doc(firestoreDb, 'properties', id);
              const remoteSnap = await getDoc(docRef);
              const remoteUpdatedAt = remoteSnap.exists() ? (remoteSnap.data()?.updatedAt || 0) : 0;
              if (remoteUpdatedAt > (item.createdAt || 0)) {
                // Conflict resolution: newer server update wins
                await dexieDb.properties.put(stripPropertyPII(remoteSnap.data() as Property));
              } else {
                const rawUpdate = item.payload.updates ? item.payload.updates : { ...item.payload };
                delete rawUpdate.id;
                delete rawUpdate.landlordPhone;
                delete rawUpdate.landlordEmail;
                if (Array.isArray(rawUpdate.photos)) {
                  rawUpdate.photos = rawUpdate.photos.slice(0, 3);
                }
                await setDoc(docRef, sanitizeForFirestore(rawUpdate), { merge: true });
              }
            }
          } else if (item.actionType === 'submit_application') {
            const app = sanitizeForFirestore(item.payload as RentalApplication);
            await setDoc(doc(firestoreDb, 'applications', app.id), app, { merge: true });
          } else if (item.actionType === 'record_payment') {
            const payment = sanitizeForFirestore(item.payload);
            if (payment && payment.id) {
              await setDoc(doc(firestoreDb, 'rentPayments', payment.id), payment, { merge: true });
            }
          } else if (item.actionType === 'submit_maintenance') {
            const ticket = sanitizeForFirestore(item.payload);
            if (ticket && ticket.id) {
              await setDoc(doc(firestoreDb, 'maintenanceRequests', ticket.id), ticket, { merge: true });
            }
          } else if (item.actionType === 'update_maintenance_status') {
            const { id, ...data } = item.payload;
            if (id) {
              await setDoc(doc(firestoreDb, 'maintenanceRequests', id), sanitizeForFirestore(data), { merge: true });
            }
          } else if (item.actionType === 'create_property_needed') {
            const req = sanitizeForFirestore(stripPropertyNeededPII(item.payload as PropertyNeeded));
            if (req && req.id) {
              await setDoc(doc(firestoreDb, 'propertiesNeeded', req.id), req, { merge: true });
            }
          } else if (item.actionType === 'update_property_needed') {
            const req = sanitizeForFirestore(item.payload || {});
            if (req && req.id) {
              const { id: reqId, tenantPhone: _tp, tenantWhatsApp: _tw, tenantEmail: _te, tenantId: _tid, updates: nestedUpdates, ...flatUpdates } = req;
              const updates = sanitizeForFirestore(nestedUpdates || flatUpdates);
              await setDoc(doc(firestoreDb, 'propertiesNeeded', reqId), updates, { merge: true });
            }
          } else if (item.actionType === 'delete_property_needed') {
            const reqId = item.payload?.id;
            if (reqId) {
              await deleteDoc(doc(firestoreDb, 'propertiesNeeded', reqId));
            }
          } else if (item.actionType === 'make_property_offer') {
            const offer = sanitizeForFirestore(item.payload as PropertyOffer);
            if (offer && offer.id) {
              await setDoc(doc(firestoreDb, 'propertyOffers', offer.id), offer, { merge: true });
            }
          } else if (item.actionType === 'save_classified_ad') {
            const ad = sanitizeForFirestore(item.payload as ClassifiedAd);
            if (ad && ad.id) {
              await setDoc(doc(firestoreDb, 'classifiedAds', ad.id), ad, { merge: true });
            }
          } else if (item.actionType === 'delete_classified_ad') {
            const id = item.payload?.id;
            if (id) {
              await deleteDoc(doc(firestoreDb, 'classifiedAds', id));
            }
          } else if (item.actionType === 'submit_report') {
            const report = sanitizeForFirestore(item.payload as ListingReport);
            if (report && report.id) {
              await setDoc(doc(firestoreDb, 'reports', report.id), report);
            }
          } else if (item.actionType === 'send_notification') {
            const notif = sanitizeForFirestore(item.payload as NotificationItem);
            if (notif && notif.id) {
              await setDoc(doc(firestoreDb, 'notifications', notif.id), notif, { merge: true });
            }
          }

          await dexieDb.offlineQueue.update(item.id, { status: 'synced' });
          processed++;
        } catch (err: any) {
          const isPermError =
            err?.code === 'permission-denied' ||
            err?.message?.includes('Missing or insufficient permissions') ||
            err?.message?.includes('permission');
          console.warn(`FirebaseSync: Queue item ${item.id} sync note:`, err?.message || err);
          errors++;
          if (isPermError || item.retryCount >= 2) {
            console.info(`FirebaseSync: Dismissing un-syncable queue item ${item.id}.`);
            await dexieDb.offlineQueue.delete(item.id);
          } else {
            await dexieDb.offlineQueue.update(item.id, {
              status: 'failed',
              retryCount: item.retryCount + 1,
              errorMessage: err instanceof Error ? err.message : String(err),
            });
          }
        }
      }
    } finally {
      this.isProcessingQueue = false;
      await this.refreshPendingQueueCount();
      this.endSyncOperation(errors === 0);
    }

    return { processed, errors };
  }
}

export const firebaseSyncService = new FirebaseSyncService();
