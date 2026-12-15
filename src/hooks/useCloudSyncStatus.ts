import { useEffect, useState } from 'react';
import { CloudSyncSnapshot, firebaseSyncService } from '../services/firebaseSync';

export function useCloudSyncStatus(): CloudSyncSnapshot {
  const [status, setStatus] = useState<CloudSyncSnapshot>(() =>
    firebaseSyncService.getSyncStatus()
  );

  useEffect(() => {
    return firebaseSyncService.subscribeSyncStatus(setStatus);
  }, []);

  return status;
}
