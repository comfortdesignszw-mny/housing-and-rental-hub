import React, { useState, useEffect, useMemo } from 'react';
import {
  MaintenanceRequest,
  MaintenanceCategory,
  MaintenanceUrgency,
  MaintenanceStatus,
  Property,
  NotificationItem,
} from '../../types';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import { db as firestoreDb, auth, sanitizeForFirestore } from '../../db/firebase';
import { doc, setDoc } from 'firebase/firestore';
import { useAuth } from '../../context/AuthContext';
import {
  Wrench,
  Plus,
  CheckCircle2,
  User,
  X,
  Building2,
  MapPin,
  AlertTriangle,
} from 'lucide-react';
import { offlineSyncService } from '../../services/offlineSync';
import { firebaseSyncService } from '../../services/firebaseSync';
import { notificationService } from '../../services/notificationService';

interface MaintenanceTrackerProps {
  preselectedPropertyId?: string;
  autoOpenModal?: boolean;
}

export const MaintenanceTracker: React.FC<MaintenanceTrackerProps> = ({
  preselectedPropertyId,
  autoOpenModal,
}) => {
  const { currentUser, role, isGuest } = useAuth();
  const [showSubmitModal, setShowSubmitModal] = useState(!!autoOpenModal);
  const [filterCategory, setFilterCategory] = useState<string>('All');
  const [filterPropertyId, setFilterPropertyId] = useState<string>('All');
  const [formError, setFormError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const showNotice = (msg: string) => {
    setStatusNotice(msg);
    setTimeout(() => setStatusNotice(null), 4000);
  };

  // Load all real property listings so every repair ticket is attached to an actual listing
  const allProperties: Property[] =
    useLiveQuery(
      async () => {
        const list = await db.properties.toArray();
        const now = Date.now();
        return list.filter(p => {
          if (p.availability === 'Occupied' && p.occupiedAt) {
            return now - p.occupiedAt < 24 * 60 * 60 * 1000;
          }
          return true;
        });
      },
      [],
      []
    ) || [];

  // Load user's active leases to prioritize rented properties at the top of selector
  const myLeasedPropertyIds = useLiveQuery(
    async () => {
      if (!currentUser) return new Set<string>();
      const leases = await db.leases.where('tenantId').equals(currentUser.id).toArray();
      return new Set(leases.map(l => l.propertyId));
    },
    [currentUser?.id],
    new Set<string>()
  );

  const sortedSelectableProperties = useMemo(() => {
    if (!currentUser) return allProperties;
    return [...allProperties].sort((a, b) => {
      const aMine = myLeasedPropertyIds.has(a.id) || a.landlordId === currentUser.id ? 0 : 1;
      const bMine = myLeasedPropertyIds.has(b.id) || b.landlordId === currentUser.id ? 0 : 1;
      if (aMine !== bMine) return aMine - bMine;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }, [allProperties, currentUser, myLeasedPropertyIds]);

  // Load all maintenance requests where the signed-in user is either the reporter (tenant/user) or the listing owner (landlord)
  const tickets: MaintenanceRequest[] =
    useLiveQuery(
      async () => {
        if (!currentUser || isGuest) return [];
        const uid = auth.currentUser?.uid || currentUser.id;
        const asTenant = await db.maintenanceRequests.where('tenantId').equals(uid).toArray();
        const asLandlord = await db.maintenanceRequests.where('landlordId').equals(uid).toArray();
        const mergedMap = new Map<string, MaintenanceRequest>();
        for (const t of [...asTenant, ...asLandlord]) {
          mergedMap.set(t.id, t);
        }
        return Array.from(mergedMap.values()).sort((a, b) => (b.reportedAt || 0) - (a.reportedAt || 0));
      },
      [currentUser?.id, isGuest, role],
      []
    ) || [];

  // Form State
  const [selectedPropertyId, setSelectedPropertyId] = useState<string>(preselectedPropertyId || '');
  const [category, setCategory] = useState<MaintenanceCategory>('Plumbing');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [urgency, setUrgency] = useState<MaintenanceUrgency>('medium');
  const [assignedTo, setAssignedTo] = useState('');
  const [estimatedCost, setEstimatedCost] = useState<number>(20);

  useEffect(() => {
    if (preselectedPropertyId) {
      setSelectedPropertyId(preselectedPropertyId);
    } else if (!selectedPropertyId && sortedSelectableProperties.length > 0) {
      const leasedMatch = sortedSelectableProperties.find(p => myLeasedPropertyIds.has(p.id));
      if (leasedMatch) {
        setSelectedPropertyId(leasedMatch.id);
      }
    }
  }, [preselectedPropertyId, sortedSelectableProperties, selectedPropertyId, myLeasedPropertyIds]);

  const selectedProperty = useMemo(
    () => allProperties.find(p => p.id === selectedPropertyId) || null,
    [allProperties, selectedPropertyId]
  );

  const categories: MaintenanceCategory[] = [
    'Plumbing',
    'Electrical',
    'Solar / Power',
    'Borehole / Water',
    'Damage Report',
    'Security / Locks',
    'Roof / Ceiling',
    'General Request',
  ];

  const handleStatusChange = async (ticket: MaintenanceRequest, newStatus: MaintenanceStatus) => {
    const uid = auth.currentUser?.uid || currentUser?.id;
    if (!uid || (ticket.landlordId !== uid && role !== 'admin')) {
      return;
    }

    const now = Date.now();
    const updateData: Partial<MaintenanceRequest> = {
      status: newStatus,
      resolvedAt: newStatus === 'resolved' || newStatus === 'closed' ? now : undefined,
      updatedAt: now,
    };

    await db.maintenanceRequests.update(ticket.id, updateData);

    const firestorePayload = sanitizeForFirestore({
      id: ticket.id,
      ...updateData,
    });

    if (auth.currentUser && navigator.onLine) {
      try {
        await firebaseSyncService.trackCloudSync(async () => {
          await setDoc(doc(firestoreDb, 'maintenanceRequests', ticket.id), sanitizeForFirestore(updateData), {
            merge: true,
          });
        });
      } catch (err) {
        console.warn('Could not sync maintenance status update online, enqueued:', err);
        await offlineSyncService.enqueueAction('update_maintenance_status', firestorePayload);
      }
    } else {
      await offlineSyncService.enqueueAction('update_maintenance_status', firestorePayload);
    }

    // Notify the tenant/reporter of repair status progress
    if (ticket.tenantId && ticket.tenantId !== uid) {
      const notifId = `notif_maint_upd_${ticket.id}_${newStatus}_${now}`;
      const statusLabel = newStatus.replace('_', ' ').toUpperCase();
      const tenantNotification: NotificationItem = {
        id: notifId,
        userId: ticket.tenantId,
        title: `Repair Ticket ${statusLabel}: ${ticket.propertyName}`,
        message: `Your maintenance ticket "${ticket.title}" for "${ticket.propertyName}" has been updated to ${statusLabel}.`,
        type: 'maintenance_update',
        read: false,
        timestamp: now,
        actionUrl: 'landlord?tab=maintenance',
      };

      const cleanNotif = sanitizeForFirestore(tenantNotification);
      if (auth.currentUser && navigator.onLine) {
        try {
          await setDoc(doc(firestoreDb, 'notifications', notifId), cleanNotif);
        } catch {
          await offlineSyncService.enqueueAction('send_notification', cleanNotif);
        }
      } else {
        await offlineSyncService.enqueueAction('send_notification', cleanNotif);
      }
    }

    showNotice(`Ticket "${ticket.title}" updated to ${newStatus.replace('_', ' ')}.`);
  };

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (isGuest || !currentUser || currentUser.id === 'guest_explorer') {
      setFormError('Please sign in to submit a repair or maintenance ticket.');
      return;
    }

    if (!selectedProperty) {
      setFormError('Please select the property listing this repair or maintenance ticket is attached to.');
      return;
    }

    if (!title.trim() || !description.trim()) {
      setFormError('Please fill in the issue summary and detailed description.');
      return;
    }

    setIsSubmitting(true);
    try {
      const uid = auth.currentUser?.uid || currentUser.id;
      const now = Date.now();
      const ticketId = `maint_${now}_${Math.random().toString(36).substring(2, 6)}`;

      const newTicket: MaintenanceRequest = {
        id: ticketId,
        propertyId: selectedProperty.id,
        propertyName: selectedProperty.name,
        tenantId: uid,
        tenantName: currentUser.name,
        landlordId: selectedProperty.landlordId,
        category,
        title: title.trim(),
        description: description.trim(),
        urgency,
        status: 'open',
        photos: [],
        reportedAt: now,
        updatedAt: now,
        estimatedCost: Number(estimatedCost || 0),
        assignedTo: assignedTo.trim() || 'Pending Technician',
      };

      const cleanTicket = sanitizeForFirestore(newTicket);
      await db.maintenanceRequests.put(cleanTicket);

      if (auth.currentUser && navigator.onLine) {
        try {
          await firebaseSyncService.trackCloudSync(async () => {
            await setDoc(doc(firestoreDb, 'maintenanceRequests', ticketId), cleanTicket);
          });
        } catch (err) {
          console.warn('Could not save maintenance ticket online, enqueued:', err);
          await offlineSyncService.enqueueAction('submit_maintenance', cleanTicket);
        }
      } else {
        await offlineSyncService.enqueueAction('submit_maintenance', cleanTicket);
      }

      // Send persistent real-time notification to the attached listing's owner
      const notifId = `notif_maint_${ticketId}`;
      const ownerNotification: NotificationItem = {
        id: notifId,
        userId: selectedProperty.landlordId,
        title: `${urgency === 'emergency' ? 'URGENT ' : ''}Repair Ticket: ${selectedProperty.name}`,
        message: `${currentUser.name} submitted a ${category} (${urgency.toUpperCase()}) maintenance ticket attached to "${selectedProperty.name}": "${newTicket.title}".`,
        type: 'maintenance_update',
        read: false,
        timestamp: now,
        actionUrl: 'landlord?tab=maintenance',
      };

      const cleanNotif = sanitizeForFirestore(ownerNotification);
      if (selectedProperty.landlordId === uid) {
        await db.notifications.put(cleanNotif);
        notificationService.dispatchNotification({
          ...cleanNotif,
          dedupeKey: `maint_${ticketId}`,
        });
      }

      if (auth.currentUser && navigator.onLine) {
        try {
          await setDoc(doc(firestoreDb, 'notifications', notifId), cleanNotif);
        } catch (notifErr) {
          console.warn('Could not post maintenance notification online, enqueued:', notifErr);
          await offlineSyncService.enqueueAction('send_notification', cleanNotif);
        }
      } else {
        await offlineSyncService.enqueueAction('send_notification', cleanNotif);
      }

      setShowSubmitModal(false);
      setTitle('');
      setDescription('');
      setAssignedTo('');
      showNotice(`Maintenance ticket submitted and attached to "${selectedProperty.name}".`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const uniqueTicketProperties = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of tickets) {
      if (t.propertyId) {
        map.set(t.propertyId, t.propertyName || t.propertyId);
      }
    }
    return Array.from(map.entries());
  }, [tickets]);

  const filteredTickets = tickets.filter(t => {
    const matchCategory = filterCategory === 'All' || t.category === filterCategory;
    const matchProp = filterPropertyId === 'All' || t.propertyId === filterPropertyId;
    return matchCategory && matchProp;
  });

  const currentUid = auth.currentUser?.uid || currentUser?.id;

  return (
    <div className="space-y-4">
      {statusNotice && (
        <div className="bg-emerald-800 text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-md flex items-center justify-between animate-in fade-in duration-200">
          <span>{statusNotice}</span>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="text-emerald-200 hover:text-white ml-2 text-xs font-bold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-extrabold text-slate-900">
            Maintenance &amp; Repair Tickets ({tickets.length})
          </h3>
          <p className="text-xs text-slate-500">
            Every repair or maintenance ticket is attached to a verified property listing and notifies the property owner immediately.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setFormError(null);
            setShowSubmitModal(true);
          }}
          className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold shadow-2xs transition cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Report Repair / Maintenance</span>
        </button>
      </div>

      {/* Category & Attached Property Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setFilterCategory('All')}
            className={`px-3 py-1 rounded-full text-xs font-medium shrink-0 transition cursor-pointer ${
              filterCategory === 'All'
                ? 'bg-slate-900 text-white font-semibold'
                : 'bg-white text-slate-600 border border-slate-200'
            }`}
          >
            All Issues
          </button>
          {categories.map(c => (
            <button
              key={c}
              type="button"
              onClick={() => setFilterCategory(c)}
              className={`px-3 py-1 rounded-full text-xs font-medium shrink-0 transition cursor-pointer ${
                filterCategory === c
                  ? 'bg-slate-900 text-white font-semibold'
                  : 'bg-white text-slate-600 border border-slate-200'
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        {uniqueTicketProperties.length > 0 && (
          <select
            value={filterPropertyId}
            onChange={e => setFilterPropertyId(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 shrink-0"
          >
            <option value="All">All Property Listings</option>
            {uniqueTicketProperties.map(([propId, propName]) => (
              <option key={propId} value={propId}>
                {propName}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Ticket List */}
      {filteredTickets.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
          <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
          <h4 className="font-bold text-slate-900 text-sm">No active maintenance issues</h4>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Select any property listing to log a plumbing, electrical, solar, borehole, or structural repair ticket.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredTickets.map(ticket => {
            const attachedProp = allProperties.find(p => p.id === ticket.propertyId);
            const isOwner = currentUid && (ticket.landlordId === currentUid || role === 'admin');

            return (
              <div
                key={ticket.id}
                className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-3 flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-100">
                          {ticket.category}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {new Date(ticket.reportedAt).toLocaleDateString([], {
                            month: 'short',
                            day: 'numeric',
                          })}
                        </span>
                      </div>
                      <h4 className="font-bold text-slate-900 text-sm mt-1">
                        {ticket.title}
                      </h4>
                    </div>

                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                        ticket.status === 'resolved' || ticket.status === 'closed'
                          ? 'bg-emerald-100 text-emerald-800'
                          : ticket.status === 'in_progress'
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {ticket.status.replace('_', ' ').toUpperCase()}
                    </span>
                  </div>

                  {/* Attached Property Listing Badge */}
                  <div className="flex items-center gap-2 p-2 rounded-xl bg-teal-50/70 border border-teal-200/80 text-xs">
                    <Building2 className="w-4 h-4 text-teal-700 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <span className="block font-bold text-teal-950 truncate">
                        Listing: {ticket.propertyName || attachedProp?.name || 'Attached Property'}
                      </span>
                      <span className="text-[11px] text-teal-800 flex items-center gap-1 truncate">
                        {attachedProp ? (
                          <>
                            <MapPin className="w-3 h-3 shrink-0" />
                            <span>
                              {attachedProp.suburb}, {attachedProp.city} • Reported by {ticket.tenantName}
                            </span>
                          </>
                        ) : (
                          <span>Reported by: {ticket.tenantName}</span>
                        )}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                    {ticket.description}
                  </p>

                  <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-500">
                    <span>
                      Urgency: <strong className="text-slate-800 uppercase">{ticket.urgency}</strong>
                    </span>
                    <span>
                      Est. Cost: <strong className="text-slate-800">${ticket.estimatedCost || 0} USD</strong>
                    </span>
                  </div>

                  {ticket.assignedTo && (
                    <p className="text-[11px] text-slate-600 flex items-center gap-1">
                      <User className="w-3 h-3 text-slate-400" />
                      <span>
                        Tech Assigned: <strong>{ticket.assignedTo}</strong>
                      </span>
                    </p>
                  )}
                </div>

                {/* Status Update Quick Bar (Attached Property Owner / Admin) */}
                {isOwner && (
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span className="text-[11px] text-slate-400 font-medium">Update Status:</span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleStatusChange(ticket, 'in_progress')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                          ticket.status === 'in_progress'
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        In Progress
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStatusChange(ticket, 'resolved')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                          ticket.status === 'resolved'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        Resolved
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Report Maintenance Modal */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-2 sm:p-4 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden p-5 animate-in zoom-in-95 duration-150 my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-blue-50 text-blue-700">
                  <Wrench className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900">
                    Submit Repair / Maintenance Ticket
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Attach this ticket to a property listing so the owner receives an instant alert.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitTicket} className="mt-4 space-y-3 text-xs">
              {formError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Mandatory Property Listing Selector */}
              <div>
                <label className="block font-bold text-slate-800 mb-1">
                  Attach to Property Listing <span className="text-rose-500">*</span>
                </label>
                {sortedSelectableProperties.length === 0 ? (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                    No property listings found in your local cache yet. Please wait for listings to sync or publish a listing first.
                  </div>
                ) : (
                  <select
                    required
                    value={selectedPropertyId}
                    onChange={e => setSelectedPropertyId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white font-semibold text-slate-800"
                  >
                    <option value="">Select the property listing...</option>
                    {sortedSelectableProperties.map(p => (
                      <option key={p.id} value={p.id}>
                        {p.name} — {p.suburb}, {p.city} ({p.propertyType})
                      </option>
                    ))}
                  </select>
                )}

                {selectedProperty && (
                  <div className="mt-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] flex items-center justify-between gap-2">
                    <span className="font-semibold truncate">
                      Attached to: <strong>{selectedProperty.name}</strong>
                    </span>
                    <span className="text-emerald-700 shrink-0">
                      Owner: {selectedProperty.landlordName}
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-800 mb-1">Issue Category</label>
                  <select
                    value={category}
                    onChange={e => setCategory(e.target.value as MaintenanceCategory)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
                  >
                    {categories.map(c => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1">Urgency Level</label>
                  <select
                    value={urgency}
                    onChange={e => setUrgency(e.target.value as MaintenanceUrgency)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
                  >
                    <option value="low">Low (Standard)</option>
                    <option value="medium">Medium (Requires attention)</option>
                    <option value="high">High (Urgent)</option>
                    <option value="emergency">Emergency (Burst pipe / No power)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">
                  Issue Summary / Title *
                </label>
                <input
                  type="text"
                  required
                  maxLength={150}
                  placeholder="e.g. Borehole pressure pump not activating"
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">
                  Detailed Description *
                </label>
                <textarea
                  rows={3}
                  required
                  maxLength={3000}
                  placeholder="Explain exactly what happens, when it started, and whether electricity or water is interrupted..."
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    Assigned Technician (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    placeholder="e.g. Tendai Electrician"
                    value={assignedTo}
                    onChange={e => setAssignedTo(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    Estimated Cost (USD)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={estimatedCost}
                    onChange={e => setEstimatedCost(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowSubmitModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-xl font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || sortedSelectableProperties.length === 0}
                  className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white rounded-xl font-bold cursor-pointer"
                >
                  {isSubmitting ? 'Submitting...' : 'Submit Ticket & Notify Owner'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
