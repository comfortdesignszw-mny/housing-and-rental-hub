import { db } from '../db/db';
import { OfflineQueueItem, Message, RentalApplication, Property } from '../types';
import { db as firestoreDb, sanitizeForFirestore } from '../db/firebase';
import { doc, setDoc } from 'firebase/firestore';

export class OfflineSyncService {
  private isSyncing = false;

  /**
   * Enqueues an offline action into IndexedDB
   */
  async enqueueAction(
    actionType: OfflineQueueItem['actionType'],
    payload: any
  ): Promise<string> {
    const queueItem: OfflineQueueItem = {
      id: `queue_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      actionType,
      payload,
      status: 'pending',
      createdAt: Date.now(),
      retryCount: 0,
    };

    await db.offlineQueue.add(queueItem);
    return queueItem.id;
  }

  /**
   * Process all pending offline queue items with ownership & conflict checks
   */
  async processQueue(): Promise<{ processed: number; errors: number }> {
    if (this.isSyncing) return { processed: 0, errors: 0 };
    const { auth } = await import('../db/firebase');
    const activeUid = auth.currentUser?.uid;
    if (!activeUid) return { processed: 0, errors: 0 };

    this.isSyncing = true;

    let processed = 0;
    let errors = 0;

    try {
      const pendingItems = await db.offlineQueue
        .where('status')
        .equals('pending')
        .toArray();

      for (const item of pendingItems) {
        try {
          await db.offlineQueue.update(item.id, { status: 'syncing' });

          // 1. Send Message
          if (item.actionType === 'send_message') {
            const msg = item.payload as Message;
            if (msg && msg.id && msg.senderId === activeUid) {
              const cleanMsg = sanitizeForFirestore({ ...msg, status: 'sent' });
              await setDoc(doc(firestoreDb, 'messages', msg.id), cleanMsg);
              await db.messages.update(msg.id, { status: 'sent' });
            } else {
              await db.offlineQueue.delete(item.id);
              continue;
            }
          }

          // 2. Submit Rental Application
          else if (item.actionType === 'submit_application') {
            const app = item.payload as RentalApplication;
            if (app && app.id && app.applicantId === activeUid) {
              const cleanApp = sanitizeForFirestore(app);
              await setDoc(doc(firestoreDb, 'applications', app.id), cleanApp);
            } else {
              await db.offlineQueue.delete(item.id);
              continue;
            }
          }

          // 3. Update Listing (check remote timestamp before overwriting)
          else if (item.actionType === 'update_listing') {
            const id = item.payload?.id;
            if (id) {
              const { getDoc } = await import('firebase/firestore');
              const propRef = doc(firestoreDb, 'properties', id);
              const remoteSnap = await getDoc(propRef);
              const remoteUpdatedAt = remoteSnap.exists() ? (remoteSnap.data()?.updatedAt || 0) : 0;
              if (remoteUpdatedAt > (item.createdAt || 0)) {
                const { landlordPhone: _lp, landlordEmail: _le, ...safeRemote } = remoteSnap.data() as any;
                await db.properties.put(safeRemote);
              } else {
                const dataToUpdate = item.payload.updates ? item.payload.updates : { ...item.payload };
                delete dataToUpdate.id;
                delete dataToUpdate.landlordPhone;
                delete dataToUpdate.landlordEmail;
                if (Array.isArray(dataToUpdate.photos)) {
                  dataToUpdate.photos = dataToUpdate.photos.slice(0, 3);
                }
                const cleanData = sanitizeForFirestore(dataToUpdate);
                await setDoc(propRef, cleanData, { merge: true });
              }
            }
          }

          // 4. Create Listing
          else if (item.actionType === 'create_listing') {
            const prop = item.payload as Property;
            if (prop && prop.id && prop.landlordId === activeUid) {
              const { landlordPhone: _lp, landlordEmail: _le, ...safeProp } = prop as any;
              const cleanProp = sanitizeForFirestore({
                ...safeProp,
                photos: Array.isArray(prop.photos) ? prop.photos.slice(0, 3) : [],
              });
              await setDoc(doc(firestoreDb, 'properties', prop.id), cleanProp, { merge: true });
            } else {
              await db.offlineQueue.delete(item.id);
              continue;
            }
          }

          // 5. Rent Payment
          else if (item.actionType === 'record_payment') {
            const payment = sanitizeForFirestore(item.payload);
            if (payment && payment.id) {
              await setDoc(doc(firestoreDb, 'rentPayments', payment.id), payment, { merge: true });
            }
          }

          // 6. Submit Maintenance
          else if (item.actionType === 'submit_maintenance') {
            const ticket = sanitizeForFirestore(item.payload);
            if (ticket && ticket.id) {
              await setDoc(doc(firestoreDb, 'maintenanceRequests', ticket.id), ticket, { merge: true });
            }
          }

          // 7. Update Maintenance Status
          else if (item.actionType === 'update_maintenance_status') {
            const { id, ...data } = item.payload;
            if (id) {
              await setDoc(doc(firestoreDb, 'maintenanceRequests', id), sanitizeForFirestore(data), { merge: true });
            }
          }

          // 8. Create Property Needed (Tenant Request without PII)
          else if (item.actionType === 'create_property_needed') {
            const { tenantPhone: _tp, tenantWhatsApp: _tw, tenantEmail: _te, ...safeReq } = item.payload || {};
            const req = sanitizeForFirestore(safeReq);
            if (req && req.id && req.tenantId === activeUid) {
              await setDoc(doc(firestoreDb, 'propertiesNeeded', req.id), req, { merge: true });
            } else {
              await db.offlineQueue.delete(item.id);
              continue;
            }
          }

          // 9. Make Property Offer
          else if (item.actionType === 'make_property_offer') {
            const offer = sanitizeForFirestore(item.payload);
            if (offer && offer.id && offer.landlordId === activeUid) {
              await setDoc(doc(firestoreDb, 'propertyOffers', offer.id), offer, { merge: true });
            } else {
              await db.offlineQueue.delete(item.id);
              continue;
            }
          }

          // 10. Submit Listing Safety Report
          else if (item.actionType === 'submit_report') {
            const report = sanitizeForFirestore(item.payload);
            if (report && report.id && report.reporterId === activeUid) {
              await setDoc(doc(firestoreDb, 'reports', report.id), report);
            } else {
              await db.offlineQueue.delete(item.id);
              continue;
            }
          }

          // 11. Send Persistent Notification
          else if (item.actionType === 'send_notification') {
            const notif = sanitizeForFirestore(item.payload);
            if (notif && notif.id && notif.userId) {
              await setDoc(doc(firestoreDb, 'notifications', notif.id), notif, { merge: true });
            } else {
              await db.offlineQueue.delete(item.id);
              continue;
            }
          }

          // Mark item as synced
          await db.offlineQueue.update(item.id, { status: 'synced' });
          processed++;
        } catch (err: any) {
          const isPermError =
            err?.code === 'permission-denied' ||
            err?.message?.includes('Missing or insufficient permissions') ||
            err?.message?.includes('permission');
          console.warn(`OfflineSync: Queue item ${item.id} sync note:`, err?.message || err);
          errors++;
          // If unauthorized, permission denied, or retried too many times, dismiss it from the queue cleanly
          if (isPermError || item.retryCount >= 2) {
            console.info(`OfflineSync: Dismissing un-syncable queue item ${item.id}.`);
            await db.offlineQueue.delete(item.id);
          } else {
            await db.offlineQueue.update(item.id, {
              status: 'failed',
              retryCount: item.retryCount + 1,
              errorMessage: err?.message || 'Sync error',
            });
          }
        }
      }
    } finally {
      this.isSyncing = false;
    }

    return { processed, errors };
  }

  /**
   * Purge stuck failed items caused by old permission roadblocks
   */
  async purgeStalePermissionQueue(): Promise<void> {
    try {
      const failed = await db.offlineQueue.where('status').equals('failed').toArray();
      for (const item of failed) {
        if (
          item.errorMessage?.includes('permission') ||
          item.errorMessage?.includes('Missing or insufficient permissions') ||
          item.retryCount >= 2
        ) {
          await db.offlineQueue.delete(item.id);
        }
      }
    } catch (e) {
      console.warn('Queue purge note:', e);
    }
  }

  /**
   * Clear synced items older than 24 hours to keep IndexedDB lean
   */
  async cleanupSynced(): Promise<void> {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    await db.offlineQueue
      .where('status')
      .equals('synced')
      .filter(item => item.createdAt < cutoff)
      .delete();
  }
}

export const offlineSyncService = new OfflineSyncService();
