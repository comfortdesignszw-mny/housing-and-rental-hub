import { db } from '../db/db';
import { OfflineQueueItem } from '../types';
import { firebaseSyncService } from './firebaseSync';
import { auth } from '../db/firebase';

export class OfflineSyncService {
  /**
   * Enqueues an offline action into IndexedDB and triggers instant cloud sync
   * whenever an active connection and authenticated session are detected.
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
    await firebaseSyncService.refreshPendingQueueCount();

    // Enforce instant sync to cloud if connection is active
    if (typeof navigator !== 'undefined' && navigator.onLine && auth.currentUser) {
      void firebaseSyncService.processOfflineQueue();
    }

    return queueItem.id;
  }

  /**
   * Delegates queue processing to the unified cloud sync service
   */
  async processQueue(): Promise<{ processed: number; errors: number }> {
    return firebaseSyncService.processOfflineQueue();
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
      await firebaseSyncService.refreshPendingQueueCount();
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
