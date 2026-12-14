import React from 'react';
import { X, Scale } from 'lucide-react';

interface TermsOfServiceModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const TermsOfServiceModal: React.FC<TermsOfServiceModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-70 flex items-center justify-center bg-black/60 p-3 sm:p-4 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-150">
      <div className="bg-white w-full max-w-3xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] my-auto animate-in zoom-in-95 duration-150 border border-slate-200">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400">
              <Scale className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-base sm:text-lg">
                Terms of Service &amp; Community Safety Rules
              </h3>
              <p className="text-xs text-slate-300">
                Comfort Property Listings • Effective December 2026
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            aria-label="Close Terms of Service"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 text-xs sm:text-sm text-slate-600 leading-relaxed">
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 text-xs text-emerald-900 font-medium">
            Please read these Terms of Service carefully before creating an account, publishing property listings, submitting accommodation requests, reporting listings, or engaging in rental communications on Comfort Property Listings.
          </div>

          <section className="space-y-2">
            <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-1.5">
              <span>1. Acceptance of Terms &amp; Nature of Platform</span>
            </h4>
            <p>
              By accessing or using <strong>Comfort Property Listings</strong> (&quot;the Platform&quot;), accessible via web browser or installed progressive web application (PWA), you agree to be bound by these Terms of Service and all applicable laws and regulations of the Republic of Zimbabwe. If you do not agree with any of these terms, you are prohibited from using or accessing this platform.
            </p>
            <p>
              Comfort Property Listings operates as a digital housing marketplace and management platform connecting landlords, property managers, registered real estate agents, tenants, and roommate seekers across Zimbabwean cities including Harare, Bulawayo, Gweru, Mutare, Chinhoyi, Masvingo, Victoria Falls, and surrounding districts. Comfort Property Listings is not an estate agency itself, does not own advertised properties, and does not hold security deposits or rental payments in escrow.
            </p>
          </section>

          <section className="space-y-2">
            <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-1.5">
              <span>2. User Account Categories, Admin Verification &amp; Account Enforcement</span>
            </h4>
            <p>
              The Platform enforces strict role-based access control (RBAC) and administrator-governed verification:
            </p>
            <ul className="list-disc pl-5 space-y-1 text-slate-600">
              <li>
                <strong>Guests &amp; Public Visitors:</strong> May browse global public property listings, promotional and classified advertisements, roommate matching profiles, and tenant accommodation demands in read-only mode. Guests cannot view protected private contact numbers or submit applications, ratings, reports, or messages without signing in.
              </li>
              <li>
                <strong>Tenants:</strong> May browse listings, save favorites, submit verified rental applications, rate listings, post &quot;Properties Needed&quot; requests, search for roommates, and initiate encrypted in-app or WhatsApp communications. Tenants cannot create or edit landlord property listings.
              </li>
              <li>
                <strong>Landlords, Property Managers &amp; Real Estate Agents:</strong> Authorized within <strong>Listings Management</strong> to publish residential or commercial properties for rent or sale, manage units, issue digital rent receipts, track leases and repairs, and respond to tenant demands. Agents must comply with the Estate Agents Act [Chapter 27:05] of Zimbabwe.
              </li>
              <li>
                <strong>Account Verification Badge:</strong> Newly created accounts start in an unverified state. Platform Administrators review and approve verification status in <em>Settings &gt; Users</em> and may revoke verification at any time.
              </li>
              <li>
                <strong>Role Integrity &amp; Account Suspension/Banning:</strong> Users may only create and edit their own profile and listings, and are strictly prohibited from attempting to escalate account privileges. Administrators hold exclusive authority to assign roles, suspend accounts temporarily, or permanently ban accounts that violate safety policies. Suspended or banned accounts are automatically signed out across devices.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-1.5">
              <span>3. Property Listings, Photo Limits, Custom Options &amp; Utility Disclosures</span>
            </h4>
            <p>
              Users who list properties (for rent or for sale) represent and warrant that:
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                <strong>Accurate Pricing &amp; Custom Terms:</strong> All details—including monthly USD rent or asking price, security deposit requirements, bedroom/bathroom counts, suburb, availability dates, and any custom entries provided via &quot;Other (Specify)&quot; fields (property type, rent pricing basis, custom amenities, or sale payment terms)—are truthful and non-misleading.
              </li>
              <li>
                <strong>Upload Cap &amp; Default Placeholder Media:</strong> Each property listing supports a maximum of <strong>three (3) uploaded photos</strong>, compressed on-device for fast loading. If no property photo is uploaded, the Platform automatically displays the official 3D Comfort Property Listings icon as the listing placeholder image.
              </li>
              <li>
                <strong>Global Public Visibility &amp; Contact Isolation:</strong> Public non-personal listing details sync globally to signed-in users and guest browsers. Owner phone numbers and email addresses are stored in isolated private contact records accessible only to signed-in users engaging with the listing.
              </li>
              <li>
                <strong>Zimbabwe Utility &amp; Status Disclosures:</strong> Disclosures regarding Borehole water, ZESA prepaid meters, Solar power systems, and municipal water schedules must be accurate. Properties marked &quot;Occupied&quot; or &quot;Taken&quot; expire from public search after 24 hours.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-1.5">
              <span>4. Listing Safety Reporting, Moderation &amp; Enforcement</span>
            </h4>
            <p>
              To protect property seekers from fraud and abuse, signed-in users may report any listing via the <strong>Report Listing</strong> action. Valid report categories include:
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Fake / Scam Listings:</strong> Phantom properties, impersonation, or deceptive advance-fee demands.</li>
              <li><strong>Copyright Violations:</strong> Unauthorized use of third-party photographs, watermarks, logos, or descriptions.</li>
              <li><strong>Nudity or Explicit Content:</strong> Any sexually explicit, obscene, or non-consensual imagery or media.</li>
              <li><strong>Sexual Harassment:</strong> Coercive, harassing, or abusive sexual solicitation or remarks.</li>
              <li><strong>Incitement of Public Unrest:</strong> Hate speech, threats of violence, or content inciting public disorder.</li>
              <li><strong>Other Policy Violations:</strong> Any other safety or compliance concern, with a mandatory written specification explaining the issue.</li>
            </ul>
            <p>
              All safety reports are routed directly to the Administrator review queue. Submitting false, malicious, or bad-faith reports is prohibited. When an Administrator approves a safety report, the reported listing is immediately hidden or removed from public view, and the listing owner&apos;s account may be <strong>suspended</strong> or <strong>permanently banned</strong> with an instant status notification.
            </p>
          </section>

          <section className="space-y-2">
            <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-1.5">
              <span>5. Promotional Carousel Banners &amp; Classified Advertisements</span>
            </h4>
            <p>
              Platform Administrators may publish verified <strong>Promotional Ads</strong> (displayed as rotating featured banners at the top of the Listings screen) and <strong>Classified Ads</strong> (displayed globally in the Classifieds section). Promotional and Classified advertisements may feature compressed uploaded images, verified image links, descriptions, and direct advertiser contact details for both signed-in users and guests. Advertisers remain solely responsible for the accuracy and legality of promoted offers.
            </p>
          </section>

          <section className="space-y-2">
            <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-1.5">
              <span>6. Tenant Accommodation Demands (&quot;Properties Needed&quot;)</span>
            </h4>
            <p>
              Registered tenants may post legitimate accommodation demands specifying desired suburbs, room types, and maximum budgets. Landlords and verified agents may submit offers directly through the app or WhatsApp. When a tenant marks a request as &quot;Property Found&quot;, the listing displays a verified badge, disables incoming offers, and disappears from public view after 24 hours.
            </p>
          </section>

          <section className="space-y-2">
            <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-1.5">
              <span>7. Direct Communication &amp; Advance-Fee Safety Warning</span>
            </h4>
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-xs">
              <strong>CRITICAL SAFETY NOTICE:</strong> Never send advance rent payments, viewing fees, or security deposits via EcoCash, InnBucks, Mukuru, or bank transfer prior to physically inspecting the premises in person and verifying the identity and ownership documents of the landlord or authorized agent. Comfort Property Listings will never request payment on behalf of an owner.
            </div>
            <p>
              Comfort Property Listings facilitates direct encrypted in-app messaging and WhatsApp links between consenting signed-in parties. Harassment, discrimination, fraud, or spam via platform communication channels results in immediate account suspension or permanent banning.
            </p>
          </section>

          <section className="space-y-2">
            <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-1.5">
              <span>8. Offline-First Sync, Conflict Resolution &amp; Shared-Phone Logout Wipe</span>
            </h4>
            <p>
              Comfort Property Listings uses an offline-first local IndexedDB cache paired with cloud synchronization and Firebase App Check bot protection:
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li>Offline edits are queued securely under your authenticated user ID and reconciled against newer cloud updates (server-wins conflict protection) upon reconnection.</li>
              <li><strong>Shared-Device Privacy Guarantee:</strong> To protect users on shared or borrowed phones, signing out, entering Guest mode, or switching accounts immediately clears all private cached data—including messages, saved favorites, contacts, applications, notifications, reports, and offline queues—from the device.</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-1.5">
              <span>9. User Data Rights: Backup, Restore &amp; Complete Account Wipe</span>
            </h4>
            <ul className="list-disc pl-5 space-y-1">
              <li>Users retain ownership of their data and may export a machine-readable JSON backup of their account records at any time.</li>
              <li>Users may restore eligible account records from verified JSON backup files (subject to the 3-photo-per-listing limit and contact isolation rules).</li>
              <li>Users may execute a permanent &quot;Delete my Account and Data&quot; wipe, purging profile records, published listings, accommodation requests, roommate profiles, and local device caches.</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-1.5">
              <span>10. User-Uploaded Content, Media &amp; Copyright Disclaimer (DMCA Agent Filed)</span>
            </h4>
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-950 text-xs space-y-1.5">
              <p className="font-bold">
                ABSOLUTE DEVELOPER &amp; SYSTEM LIABILITY DISCLAIMER:
              </p>
              <p>
                Comfort Property Listings, Comfort Designs, and the application system developers operate strictly as a technical intermediary and hosting provider. <strong>The app developers and platform operators are NOT liable for any property photographs, floor plans, blueprints, architectural drawings, documents, or media files uploaded by third-party users if they violate or infringe any domestic or international copyright law, trademark, or intellectual property right.</strong>
              </p>
              <p>
                Users who upload property photos, advertisements, or media warrant that they hold full copyright ownership or express written authorization and agree to indemnify the platform developers against third-party claims.
              </p>
            </div>
            <p className="text-xs text-slate-600">
              In addition to using the in-app <strong>Report Listing &rarr; Copyright Violation</strong> tool, rights holders may send formal notices to our designated <strong>Copyright &amp; DMCA Agent</strong>:
            </p>
            <ul className="list-disc pl-5 space-y-1 text-xs text-slate-700">
              <li><strong>Designated Agent:</strong> Comfort Compliance &amp; Copyright Officer</li>
              <li><strong>Direct Notice Email:</strong> comfort.designszw@gmail.com</li>
              <li><strong>Compliance Telephone / WhatsApp:</strong> +263 772 824 132</li>
              <li><strong>Jurisdiction:</strong> Harare, Zimbabwe</li>
              <li>Verified infringing listings and images are removed promptly and offending accounts may be suspended or banned.</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-1.5">
              <span>11. Age Gate &amp; Age Restrictions (Strictly Above 16 Years)</span>
            </h4>
            <p>
              Comfort Property Listings enforces a strict age gate. You must be <strong>above 16 years of age (17 years or older)</strong> to register an individual account or execute rental transactions.
            </p>
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-950 text-xs">
              <strong>Juvenile Registration Policy:</strong> Independent registration by individuals aged 16 or younger is strictly prohibited. A parent or legal guardian must create, control, and administer any account on a juvenile&apos;s behalf.
            </div>
          </section>

          <section className="space-y-2">
            <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-1.5">
              <span>12. Push Notifications, Sound Alerts, App Icon Badges &amp; Property Maintenance Tickets</span>
            </h4>
            <p>
              Real-time push alerts, audible alert chimes, notification-area icons, top-bar notification tiles, device wake/vibration, and cumulative unread counters on the Comfort Property Listings app icon trigger automatically for incoming property applications or buyer enquiries, &quot;Properties Needed&quot; offers and acceptance/decline replies, property-attached repair/maintenance tickets and status updates, direct messages, property ratings, favorites, and moderation updates. Every repair or maintenance ticket submitted on the Platform must be linked to a verified property listing and is synchronized securely with Cloud Firestore for both the reporter and listing owner. Users maintain full control in <strong>Notification Settings</strong> and Profile Settings to switch between silent mode, custom alert sounds, wake-device alerts, top-bar tiles, or unsubscribe from WhatsApp/Email alerts at any time. All pages and listing photo viewers support standard pinch-to-zoom accessibility.
            </p>
          </section>

          <section className="space-y-2">
            <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-1.5">
              <span>13. Pro Subscriptions, Intellectual Property &amp; Governing Law</span>
            </h4>
            <p>
              Paid Landlord Pro and Agent Portfolio Pro tiers auto-renew per cycle with 3-day advance reminders and one-click cancellation without penalties. All platform interfaces, code architecture, and the 3D Comfort Property Listings brand assets belong exclusively to <strong>Comfort Designs</strong>. To the fullest extent permitted by law, Comfort Property Listings and Comfort Designs are not liable for indirect or consequential damages arising from user disputes, property viewings, or lease defaults. These Terms are governed by the laws of the Republic of Zimbabwe.
            </p>
          </section>

          <section className="space-y-1 pt-2 border-t border-slate-200 text-xs text-slate-500">
            <p>For questions, abuse appeals, or formal legal notices, contact: <strong>comfort.designszw@gmail.com</strong></p>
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
            I Understand &amp; Agree
          </button>
        </div>
      </div>
    </div>
  );
};
