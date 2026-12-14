import React from 'react';
import { X, Lock } from 'lucide-react';

interface PrivacyPolicyModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PrivacyPolicyModal: React.FC<PrivacyPolicyModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-70 flex items-center justify-center bg-black/60 p-3 sm:p-4 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-150">
      <div className="bg-white w-full max-w-3xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] my-auto animate-in zoom-in-95 duration-150 border border-slate-200">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-base sm:text-lg">
                Privacy Policy &amp; Data Protection Notice
              </h3>
              <p className="text-xs text-slate-300">
                Comfort Property Listings • Effective December 2026
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            aria-label="Close Privacy Policy"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 text-xs sm:text-sm text-slate-600 leading-relaxed">
          <div className="bg-teal-50 border border-teal-200 rounded-xl p-3.5 text-xs text-teal-950 font-medium">
            At Comfort Property Listings, built by Comfort Designs, your privacy, contact isolation, and shared-device data safety are core architectural commitments. This policy explains what data we collect, how sensitive contact information is isolated, and how your device clears private records on logout.
          </div>

          <section className="space-y-2">
            <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-1.5">
              <span>1. Information We Collect</span>
            </h4>
            <p>We collect only the information required to facilitate safe housing discovery and tenancy management:</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                <strong>Account, Verification &amp; Status Metadata:</strong> Name, email address, Zimbabwean mobile phone number, WhatsApp number, city/town, optional biography, avatar photo, account verification badge status, and moderation status (active, suspended, or banned).
              </li>
              <li>
                <strong>Property Listing Data:</strong> Property title, description, rental/sale price and custom pricing or payment basis, suburb/city, amenities, availability status, up to three (3) compressed property photographs (or default 3D platform icon), and aggregate ratings/view counts.
              </li>
              <li>
                <strong>Tenant Demands &amp; Roommate Profiles:</strong> Room preferences, budgets, target suburbs, move-in dates, and lifestyle preferences.
              </li>
              <li>
                <strong>Tenancy, Application &amp; Encrypted Messaging Records:</strong> Rental/sale applications, digital rent receipts, lease records, property-attached repair and maintenance tickets (linked to a specific listing ID and property owner), and end-to-end encrypted direct chat messages.
              </li>
              <li>
                <strong>Listing Safety Reports:</strong> When you report a listing (fake/scam, copyright violation, nudity, sexual harassment, incitement of public unrest, or other specified reason), we record the report category, your written explanation, target listing/owner ID, and your reporter identity strictly for Administrator safety review.
              </li>
              <li>
                <strong>Promotional &amp; Classified Advertisements:</strong> Ad headings, descriptions, compressed images or URLs, and business contact details published by Platform Administrators.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-1.5">
              <span>2. How We Use Your Information</span>
            </h4>
            <p>Your information is used strictly to operate and safeguard the platform:</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>To connect property seekers with verified landlords, property managers, and registered agents across Zimbabwe.</li>
              <li>To generate direct WhatsApp, call, and encrypted in-app message links for signed-in users engaging with a listing or request.</li>
              <li>To deliver real-time push alerts, audible chimes, notification-area icons, and unread app icon badge counters for listing applications, Properties Needed offers and replies, property-attached repair/maintenance tickets, ratings, favorites, messages, and moderation updates synced across your devices.</li>
              <li>To verify accounts, prevent automated abuse via Firebase App Check, and investigate user-submitted listing safety reports.</li>
            </ul>
            <p className="font-semibold text-slate-900">
              We do not sell, rent, or monetize your personal information or contact details to third-party data brokers or advertisers.
            </p>
          </section>

          <section className="space-y-2">
            <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-1.5">
              <span>3. Personal Data (PII) Isolation &amp; Role-Based Security</span>
            </h4>
            <p>
              Comfort Property Listings separates public housing details from private personal contact information:
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                <strong>Private Contact Isolation:</strong> Landlord, tenant, and roommate phone numbers, WhatsApp numbers, and email addresses are stripped from public listing catalogs and stored in dedicated, non-listable private contact collections accessible only to signed-in users on verified record lookup—never exposed to anonymous web scrapers or guest browsers.
              </li>
              <li>
                <strong>Strict Owner &amp; Admin Access Control:</strong> Security rules enforce that users can only read and modify their own user profiles, applications, notifications, and owned listings. Only verified Platform Administrators possess platform-wide moderation, account verification, and suspension/ban governance privileges.
              </li>
              <li>
                <strong>Safety Report Confidentiality:</strong> Safety reports are readable only by the reporting user and Platform Administrators, never publicly exposed.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-1.5">
              <span>4. Offline Sync &amp; Automatic Shared-Phone Logout Wipe</span>
            </h4>
            <div className="p-3 bg-slate-100 border border-slate-200 rounded-xl space-y-2 text-xs">
              <p className="font-bold text-slate-900">
                Zero leftover private data after logout on shared devices:
              </p>
              <ul className="list-disc pl-5 space-y-1 text-slate-700">
                <li>
                  <strong>Authenticated Offline Queueing:</strong> Offline actions are validated against your authenticated user ID and reconciled against newer cloud updates to prevent sync conflicts or cross-account leakage.
                </li>
                <li>
                  <strong>Instant Device Wipe on Sign-Out or Account Switch:</strong> Logging out, switching to Guest Explorer mode, signing into a different account, or triggering an Admin suspension immediately clears local IndexedDB tables, session tokens, localStorage/sessionStorage caches, notification badges, and pending queues from the phone, leaving only clean public non-PII listings.
                </li>
              </ul>
            </div>
          </section>

          <section className="space-y-2">
            <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-1.5">
              <span>5. Complete User Control: Backup, Restore &amp; Data Wipe</span>
            </h4>
            <ul className="list-disc pl-5 space-y-1 text-slate-700">
              <li>
                <strong>Backup My Account Data:</strong> Export a machine-readable JSON backup of your profile, properties, accommodation demands, roommate profile, and saved listings.
              </li>
              <li>
                <strong>Restore My Account Data:</strong> Restore eligible records from a valid JSON backup file into your authenticated account.
              </li>
              <li>
                <strong>Delete My Account and Data:</strong> Execute a permanent, irreversible purge of your account profile, listings, requests, roommate dossier, and local device cache.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-1.5">
              <span>6. Third-Party Services &amp; Self-Hosted Typography</span>
            </h4>
            <p>
              Comfort Property Listings integrates with Firebase Authentication, Google Cloud Firestore, Firebase App Check (reCAPTCHA v3 bot verification where configured), WhatsApp deep-links, and the Web Share API. To prevent external font-server IP tracking, Comfort Property Listings does not load external font CDNs and renders using self-hosted system typography.
            </p>
          </section>

          <section className="space-y-2">
            <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-1.5">
              <span>7. Juvenile Privacy Protection (Above 16 Years Only)</span>
            </h4>
            <p>
              Account registration is strictly limited to individuals <strong>above 16 years of age (17 years or older)</strong>. We do not knowingly collect personal information from juveniles aged 16 or younger; housing searches for juveniles must be managed by a parent or legal guardian.
            </p>
          </section>

          <section className="space-y-2">
            <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-1.5">
              <span>8. User-Uploaded Files &amp; Copyright Safe Harbor</span>
            </h4>
            <p>
              Listing uploads are limited to 3 images per property and compressed on-device. <strong>The app developers and platform operators are not liable for photographs or documents uploaded by third-party users in violation of copyright or trademark laws.</strong> Copyright holders may report listings directly in-app or contact our Copyright Agent (<em>comfort.designszw@gmail.com</em>, WhatsApp <em>+263 772 824 132</em>).
            </p>
          </section>

          <section className="space-y-2">
            <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-1.5">
              <span>9. Notification Preferences, Badge Counters &amp; Unsubscribe Rights</span>
            </h4>
            <p>
              You control push notifications, custom alert chimes, silent mode, wake-device alerts, top-bar notification tiles, cumulative unread app icon badge counters, and WhatsApp/Email alert subscriptions inside Notification Settings and Profile Settings at any time. Clearing notifications removes them from your local device and cloud notification inbox and resets the app icon counter.
            </p>
          </section>

          <section className="space-y-2">
            <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-1.5">
              <span>10. Compliance with Zimbabwean Data Protection Legislation</span>
            </h4>
            <p>
              Comfort Property Listings adheres to the principles of lawful processing, purpose limitation, transparency, and data minimization set forth in the <strong>Cyber and Data Protection Act [Chapter 12:07] of Zimbabwe</strong>.
            </p>
          </section>

          <section className="space-y-1 pt-2 border-t border-slate-200 text-xs text-slate-500">
            <p>For privacy inquiries or data rights requests, contact our privacy desk: <strong>comfort.designszw@gmail.com</strong></p>
            <p>@2026 Comfort Property Listings. All Rights Reserved. Designed by Comfort Designs - +263772824132</p>
          </section>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl text-xs transition cursor-pointer"
          >
            Close Privacy Policy
          </button>
        </div>
      </div>
    </div>
  );
};
