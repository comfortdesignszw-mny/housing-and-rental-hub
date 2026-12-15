import React, { useState } from 'react';
import { ListingReport, ListingReportReason, Property } from '../../types';
import { db } from '../../db/db';
import { db as firestoreDb, auth, sanitizeForFirestore } from '../../db/firebase';
import { doc, setDoc } from 'firebase/firestore';
import { useAuth } from '../../context/AuthContext';
import { offlineSyncService } from '../../services/offlineSync';
import { firebaseSyncService } from '../../services/firebaseSync';
import { X, Flag, ShieldAlert, CheckCircle2, AlertCircle } from 'lucide-react';

interface PropertyReportModalProps {
  property: Property;
  isOpen: boolean;
  onClose: () => void;
  onRequireAuth?: () => void;
}

const REPORT_REASONS: { value: ListingReportReason; label: string; desc: string }[] = [
  {
    value: 'fake',
    label: 'Fake / Scam Listing',
    desc: 'Fraudulent listing, fake photos, or deceptive deposit/advance fee request.',
  },
  {
    value: 'copyright',
    label: 'Copyright Violation',
    desc: 'Unauthorized use of copyrighted property photos, logos, or descriptions.',
  },
  {
    value: 'nudity',
    label: 'Nudity / Explicit Content',
    desc: 'Inappropriate, sexually explicit, or non-consensual imagery.',
  },
  {
    value: 'sexual_harassment',
    label: 'Sexual Harassment',
    desc: 'Harassing, coercive, or abusive sexual language or solicitation.',
  },
  {
    value: 'public_unrest',
    label: 'Incitement of Public Unrest',
    desc: 'Content promoting violence, hate speech, or public disorder.',
  },
  {
    value: 'other',
    label: 'Other (Please Specify)',
    desc: 'Any other policy violation or safety concern — written explanation required.',
  },
];

export const PropertyReportModal: React.FC<PropertyReportModalProps> = ({
  property,
  isOpen,
  onClose,
  onRequireAuth,
}) => {
  const { currentUser, isGuest } = useAuth();
  const [reason, setReason] = useState<ListingReportReason>('fake');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!currentUser || isGuest || currentUser.id === 'guest_explorer' || !auth.currentUser) {
      if (onRequireAuth) {
        onClose();
        onRequireAuth();
      } else {
        setErrorMsg('Please sign in to submit a safety report.');
      }
      return;
    }

    const trimmedDetails = details.trim();
    if (trimmedDetails.length < 5) {
      setErrorMsg('Please specify details (at least 5 characters) explaining why you are reporting this listing.');
      return;
    }

    setSubmitting(true);
    try {
      const reportId = `rep_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const report: ListingReport = {
        id: reportId,
        propertyId: property.id,
        propertyTitle: (property.name || 'Property').slice(0, 150),
        landlordId: property.landlordId,
        landlordName: (property.landlordName || 'Owner').slice(0, 100),
        reporterId: auth.currentUser.uid,
        reporterName: (currentUser.name || 'Resident').slice(0, 100),
        reporterEmail: currentUser.email ? currentUser.email.slice(0, 150) : undefined,
        reason,
        details: trimmedDetails.slice(0, 2000),
        status: 'pending',
        createdAt: Date.now(),
      };

      const cleanReport = sanitizeForFirestore(report);
      await db.reports.put(cleanReport);

      if (navigator.onLine) {
        try {
          await firebaseSyncService.trackCloudSync(async () => {
            await setDoc(doc(firestoreDb, 'reports', reportId), cleanReport);
          });
        } catch (cloudErr) {
          console.warn('Could not upload report immediately, queued for sync:', cloudErr);
          await offlineSyncService.enqueueAction('submit_report', cleanReport);
        }
      } else {
        await offlineSyncService.enqueueAction('submit_report', cleanReport);
      }

      setSubmitted(true);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to submit report. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-3 sm:p-4 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-200">
        <div className="px-5 py-4 bg-rose-950 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Flag className="w-5 h-5 text-rose-400" />
            <div>
              <h2 className="font-bold text-base">Report Listing</h2>
              <p className="text-[11px] text-rose-200 truncate max-w-[260px] sm:max-w-xs">
                {property.name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-rose-200 hover:text-white rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {submitted ? (
          <div className="p-6 text-center space-y-4">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-extrabold text-slate-900">
                Report Submitted to Administrators
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Thank you for helping keep Comfort Property Listings safe. Our admin team will review this report and suspend or ban offending accounts where warranted.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold cursor-pointer"
            >
              Close
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto text-xs">
            {isGuest && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Please sign in to submit an official abuse report.</span>
                </div>
                {onRequireAuth && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onRequireAuth();
                    }}
                    className="px-3 py-1 bg-amber-600 text-white rounded-lg font-bold shrink-0 cursor-pointer"
                  >
                    Sign In
                  </button>
                )}
              </div>
            )}

            {errorMsg && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 flex items-start gap-2 font-medium">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="space-y-2">
              <label className="block font-bold text-slate-800">
                Reason for Report *
              </label>
              <div className="space-y-1.5">
                {REPORT_REASONS.map(item => (
                  <label
                    key={item.value}
                    className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition ${
                      reason === item.value
                        ? 'border-rose-500 bg-rose-50/70'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <input
                      type="radio"
                      name="report_reason"
                      checked={reason === item.value}
                      onChange={() => setReason(item.value)}
                      className="mt-0.5 text-rose-600 focus:ring-rose-500"
                    />
                    <div>
                      <p className="font-bold text-slate-900">{item.label}</p>
                      <p className="text-[11px] text-slate-500">{item.desc}</p>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label className="block font-bold text-slate-800">
                Specify Details * {reason === 'other' && <span className="text-rose-600">(Required)</span>}
              </label>
              <textarea
                rows={3}
                required
                placeholder={
                  reason === 'other'
                    ? 'Please specify the exact issue or policy violation...'
                    : 'Provide specific details to help our administrators investigate this listing...'
                }
                value={details}
                onChange={e => setDetails(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-rose-500 outline-hidden text-xs"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 border border-slate-300 rounded-xl text-slate-700 font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-xl font-bold disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>{submitting ? 'Submitting...' : 'Submit Report'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
