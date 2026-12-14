import {
  collection,
  doc,
  setDoc,
  getDocs,
  getDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  limit,
  Unsubscribe,
} from 'firebase/firestore';
import { db as firestoreDb, auth, handleFirestoreError, OperationType, sanitizeForFirestore } from '../db/firebase';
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
} from '../types';
import { notificationService } from './notificationService';

class FirebaseSyncService {
  private publicUnsubscribers: Unsubscribe[] = [];
  private userUnsubscribers: Unsubscribe[] = [];
  private isProcessingQueue = false;
  private isPublicSyncRunning = false;
  private currentSyncedUserId: string | null = null;

  /**
   * Starts live public listeners for Properties and Roommate Matching.
   * Runs for all users, all sessions, and all guest browsers across devices.
   */
  public async startPublicSync() {
    if (this.isPublicSyncRunning) return;
    this.isPublicSyncRunning = true;

    // Fast initial population from Firestore into IndexedDB cache
    try {
      const [propSnap, roomSnap, neededSnap, adSnap] = await Promise.allSettled([
        getDocs(query(collection(firestoreDb, 'properties'), limit(200))),
        getDocs(query(collection(firestoreDb, 'roommateProfiles'), limit(200))),
        getDocs(query(collection(firestoreDb, 'propertiesNeeded'), limit(200))),
        getDocs(query(collection(firestoreDb, 'classifiedAds'), limit(200))),
      ]);

      if (propSnap.status === 'fulfilled' && !propSnap.value.empty) {
        const props: Property[] = [];
        propSnap.value.forEach(d => props.push(d.data() as Property));
        await dexieDb.properties.bulkPut(props);
      }

      if (roomSnap.status === 'fulfilled' && !roomSnap.value.empty) {
        const rooms: RoommateProfile[] = [];
        roomSnap.value.forEach(d => rooms.push(d.data() as RoommateProfile));
        await dexieDb.roommateProfiles.bulkPut(rooms);
      }

      if (neededSnap.status === 'fulfilled' && !neededSnap.value.empty) {
        const neededList: PropertyNeeded[] = [];
        neededSnap.value.forEach(d => neededList.push(d.data() as PropertyNeeded));
        await dexieDb.propertiesNeeded.bulkPut(neededList);
      }

      if (adSnap.status === 'fulfilled' && !adSnap.value.empty) {
        const adsList: ClassifiedAd[] = [];
        adSnap.value.forEach(d => adsList.push(d.data() as ClassifiedAd));
        await dexieDb.classifiedAds.bulkPut(adsList);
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
    } catch (err) {
      console.warn('Initial public cloud cache hydration note:', err);
    }

    // 1. Real-time Properties Listener (all sessions, all devices, including guests)
    const propertiesPath = 'properties';
    const unsubProps = onSnapshot(
      collection(firestoreDb, propertiesPath),
      async snapshot => {
        try {
          const props: Property[] = [];
          snapshot.forEach(docSnap => {
            props.push(docSnap.data() as Property);
          });

          // Only delete specific documents that were explicitly removed on Firestore
          snapshot.docChanges().forEach(async change => {
            if (change.type === 'removed') {
              await dexieDb.properties.delete(change.doc.id);
            }
          });

          if (props.length > 0) {
            await dexieDb.properties.bulkPut(props);
          }
        } catch (syncErr) {
          console.error('Properties sync error:', syncErr);
        }
      },
      error => {
        handleFirestoreError(error, OperationType.LIST, propertiesPath);
      }
    );
    this.publicUnsubscribers.push(unsubProps);

    // 2. Real-time Roommate Matching Profiles Listener (all sessions, all devices, including guests)
    const roommatesPath = 'roommateProfiles';
    const unsubRoommates = onSnapshot(
      collection(firestoreDb, roommatesPath),
      async snapshot => {
        try {
          const profiles: RoommateProfile[] = [];
          snapshot.forEach(docSnap => {
            profiles.push(docSnap.data() as RoommateProfile);
          });

          snapshot.docChanges().forEach(async change => {
            if (change.type === 'removed') {
              await dexieDb.roommateProfiles.delete(change.doc.id);
            }
          });

          if (profiles.length > 0) {
            await dexieDb.roommateProfiles.bulkPut(profiles);
          }
        } catch (syncErr) {
          console.error('Roommate sync error:', syncErr);
        }
      },
      error => {
        handleFirestoreError(error, OperationType.LIST, roommatesPath);
      }
    );
    this.publicUnsubscribers.push(unsubRoommates);

    // 3. Real-time Properties Needed Listener (Tenant Accommodation Requests)
    const neededPath = 'propertiesNeeded';
    const unsubNeeded = onSnapshot(
      collection(firestoreDb, neededPath),
      async snapshot => {
        try {
          const needed: PropertyNeeded[] = [];
          snapshot.forEach(docSnap => {
            needed.push(docSnap.data() as PropertyNeeded);
          });

          snapshot.docChanges().forEach(async change => {
            if (change.type === 'removed') {
              await dexieDb.propertiesNeeded.delete(change.doc.id);
            }
          });

          if (needed.length > 0) {
            await dexieDb.propertiesNeeded.bulkPut(needed);
          }
        } catch (syncErr) {
          console.error('PropertiesNeeded sync error:', syncErr);
        }
      },
      error => {
        handleFirestoreError(error, OperationType.LIST, neededPath);
      }
    );
    this.publicUnsubscribers.push(unsubNeeded);

    // 4. Real-time Classified Ads & Promotional Banners Listener (global to all users and guests)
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

          // Remove any ads deleted from Firestore (unless pending local offline upload)
          if (!snapshot.metadata.fromCache) {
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
            await dexieDb.classifiedAds.bulkPut(ads);
          }
        } catch (syncErr) {
          console.error('ClassifiedAds sync error:', syncErr);
        }
      },
      error => {
        handleFirestoreError(error, OperationType.LIST, adsPath);
      }
    );
    this.publicUnsubscribers.push(unsubAds);
  }

  /**
   * Starts authenticated user-specific listeners:
   * Real-time encrypted messages, rental applications, user notifications, and admin user directory.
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
          handleFirestoreError(error, OperationType.LIST, messagesPath);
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
          handleFirestoreError(error, OperationType.LIST, messagesPath);
        }
      );
      this.userUnsubscribers.push(unsubSentMsgs);

      // 3. Rental Applications Listener (as applicant)
      const appsPath = 'applications';
      const unsubApplicant = onSnapshot(
        query(collection(firestoreDb, appsPath), where('applicantId', '==', userId)),
        async snapshot => {
          const apps: RentalApplication[] = [];
          snapshot.forEach(docSnap => {
            apps.push(docSnap.data() as RentalApplication);
          });
          if (apps.length > 0) {
            await dexieDb.applications.bulkPut(apps);
          }
        },
        error => {
          handleFirestoreError(error, OperationType.LIST, appsPath);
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
          if (apps.length > 0) {
            await dexieDb.applications.bulkPut(apps);
          }

          if (!isInitialLandlordApps) {
            snapshot.docChanges().forEach(change => {
              if (change.type === 'added') {
                const app = change.doc.data() as RentalApplication;
                notificationService.dispatchNotification({
                  id: app.id,
                  title: `New Rental Application for ${app.propertyName}`,
                  message: `${app.applicantName} applied for "${app.propertyName}". Proposed move-in: ${app.proposedMoveInDate}.`,
                  type: 'application_update',
                  actionUrl: 'landlord',
                  timestamp: app.appliedAt,
                });
              }
            });
          }
          isInitialLandlordApps = false;
        },
        error => {
          handleFirestoreError(error, OperationType.LIST, appsPath);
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
          if (notifs.length > 0) {
            await dexieDb.notifications.bulkPut(notifs);
          }

          if (!isInitialNotifLoad) {
            snapshot.docChanges().forEach(change => {
              if (change.type === 'added') {
                const notif = change.doc.data() as NotificationItem;
                if (!notif.read) {
                  notificationService.dispatchNotification({
                    id: notif.id,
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
          handleFirestoreError(error, OperationType.LIST, notifsPath);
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
              notificationService.dispatchNotification({
                id: offer.id,
                title: `New Property Offer: ${offer.propertyName}`,
                message: `${offer.landlordName} sent an offer for ${offer.propertyType} ($${offer.rentUsd}/mo in ${offer.location}).`,
                type: 'property_offer',
                actionUrl: `landlord?tab=offers&offerId=${offer.id}`,
                timestamp: offer.createdAt,
              });
            }
          });
          if (offers.length > 0) {
            await dexieDb.propertyOffers.bulkPut(offers);
          }
          isInitialOffersLoad = false;
        },
        error => {
          handleFirestoreError(error, OperationType.LIST, offersPath);
        }
      );
      this.userUnsubscribers.push(unsubTenantOffers);

      // 7. Property Offers Listener (where user is landlord/agent sender)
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
            }
          });
          if (offers.length > 0) {
            await dexieDb.propertyOffers.bulkPut(offers);
          }
        },
        error => {
          handleFirestoreError(error, OperationType.LIST, offersPath);
        }
      );
      this.userUnsubscribers.push(unsubLandlordOffers);

      // 8. Registered Users Directory (Admin RBAC only)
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
            handleFirestoreError(error, OperationType.LIST, usersPath);
          }
        );
        this.userUnsubscribers.push(unsubUsers);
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

  /**
   * Process pending offline changes from Dexie queue to Firestore
   */
  public async processOfflineQueue(): Promise<{ processed: number; errors: number }> {
    if (this.isProcessingQueue) return { processed: 0, errors: 0 };
    if (!navigator.onLine || !auth.currentUser) return { processed: 0, errors: 0 };

    this.isProcessingQueue = true;
    let processed = 0;
    let errors = 0;

    try {
      const pendingItems = await dexieDb.offlineQueue
        .where('status')
        .equals('pending')
        .toArray();

      for (const item of pendingItems) {
        try {
          await dexieDb.offlineQueue.update(item.id, { status: 'syncing' });

          if (item.actionType === 'send_message') {
            const message = sanitizeForFirestore(item.payload as Message);
            await setDoc(doc(firestoreDb, 'messages', message.id), message);
            await dexieDb.messages.update(message.id, { status: 'sent' });
          } else if (item.actionType === 'create_listing') {
            const property = sanitizeForFirestore(item.payload as Property);
            await setDoc(doc(firestoreDb, 'properties', property.id), property);
          } else if (item.actionType === 'update_listing') {
            const id = item.payload?.id;
            if (id) {
              const dataToUpdate = item.payload.updates ? item.payload.updates : { ...item.payload };
              delete dataToUpdate.id;
              await setDoc(doc(firestoreDb, 'properties', id), sanitizeForFirestore(dataToUpdate), { merge: true });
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
            const req = sanitizeForFirestore(item.payload as PropertyNeeded);
            if (req && req.id) {
              await setDoc(doc(firestoreDb, 'propertiesNeeded', req.id), req, { merge: true });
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
    }

    return { processed, errors };
  }
}

export const firebaseSyncService = new FirebaseSyncService();
