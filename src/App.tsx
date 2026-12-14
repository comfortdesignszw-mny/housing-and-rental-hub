/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { initializeDatabase } from './db/db';
import { Header } from './components/common/Header';
import { Navigation, NavTab } from './components/common/Navigation';
import { OfflineBanner } from './components/common/OfflineBanner';
import { PropertyList } from './components/listings/PropertyList';
import { CreateListingModal } from './components/listings/CreateListingModal';
import { RoommateHub } from './components/roommates/RoommateHub';
import { LandlordDashboard } from './components/landlord/LandlordDashboard';
import { MessagingHub } from './components/messages/MessagingHub';
import { NotificationsDrawer } from './components/notifications/NotificationsDrawer';
import { UserProfile } from './components/profile/UserProfile';
import { AuthModal } from './components/common/AuthModal';
import { CreatePropertyNeededModal } from './components/tenants/CreatePropertyNeededModal';
import { Footer } from './components/common/Footer';
import { TermsOfServiceModal } from './components/legal/TermsOfServiceModal';
import { PrivacyPolicyModal } from './components/legal/PrivacyPolicyModal';
import { RenewalTermsModal } from './components/legal/RenewalTermsModal';
import { CopyrightAgentModal } from './components/legal/CopyrightAgentModal';
import { TopBarNotificationTile } from './components/notifications/TopBarNotificationTile';
import { NotificationSettingsModal } from './components/notifications/NotificationSettingsModal';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db/db';
import { notificationService } from './services/notificationService';

function MainAppContent() {
  const { isGuest, currentUser, accountRestrictionNotice, clearAccountRestrictionNotice } = useAuth();
  const [currentTab, setCurrentTab] = useState<NavTab>('listings');
  const [showCreateListing, setShowCreateListing] = useState(false);
  const [showCreatePropertyNeeded, setShowCreatePropertyNeeded] = useState(false);
  const [landlordSubTab, setLandlordSubTab] = useState<string | undefined>(undefined);
  const [highlightedOfferId, setHighlightedOfferId] = useState<string | undefined>(undefined);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showNotificationSettings, setShowNotificationSettings] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [showRenewalTerms, setShowRenewalTerms] = useState(false);
  const [showCopyrightAgent, setShowCopyrightAgent] = useState(false);

  // Cross-component direct chat state
  const [chatRecipientId, setChatRecipientId] = useState<string | null>(null);
  const [chatRecipientName, setChatRecipientName] = useState<string | null>(null);
  const [chatPropertyId, setChatPropertyId] = useState<string | null>(null);

  // Real-time unread messages & notification counters across the application
  const unreadNotifsCount = useLiveQuery(
    async () => {
      if (!currentUser || isGuest) return 0;
      return db.notifications
        .filter(n => n.userId === currentUser.id && !n.read)
        .count();
    },
    [currentUser?.id, isGuest]
  ) || 0;

  const unreadMsgsCount = useLiveQuery(
    async () => {
      if (!currentUser || isGuest) return 0;
      return db.messages
        .where('recipientId')
        .equals(currentUser.id)
        .filter(m => m.status !== 'read')
        .count();
    },
    [currentUser?.id, isGuest]
  ) || 0;

  const totalUnreadCount = unreadNotifsCount + unreadMsgsCount;

  // Sync native app badge icon counter and page title so users see unread counts even when app is closed or on phone launcher
  useEffect(() => {
    notificationService.updateBadge(totalUnreadCount);
    const baseTitle = 'Comfort Property Listings';
    document.title = totalUnreadCount > 0 ? `(${totalUnreadCount}) ${baseTitle}` : baseTitle;
  }, [totalUnreadCount]);

  const handleStartChat = (
    recipientId: string,
    recipientName: string,
    propertyId?: string
  ) => {
    if (isGuest) {
      setShowAuthModal(true);
      return;
    }
    setChatRecipientId(recipientId);
    setChatRecipientName(recipientName);
    setChatPropertyId(propertyId || null);
    setCurrentTab('messages');
  };

  const handleOpenCreateListing = () => {
    if (isGuest) {
      setShowAuthModal(true);
      return;
    }
    setShowCreateListing(true);
  };

  const handleOpenCreatePropertyNeeded = () => {
    if (isGuest) {
      setShowAuthModal(true);
      return;
    }
    setShowCreatePropertyNeeded(true);
  };

  const handleNotificationSelectAction = (url?: string) => {
    setShowNotifications(false);
    if (!url) return;
    if (url.startsWith('messages')) {
      const queryPart = url.includes('?') ? url.split('?')[1] : '';
      const params = new URLSearchParams(queryPart);
      const userId = params.get('user');
      const userName = params.get('name') || 'User';
      if (userId) {
        handleStartChat(userId, decodeURIComponent(userName));
      } else {
        setCurrentTab('messages');
      }
    } else if (url.startsWith('landlord')) {
      const queryPart = url.includes('?') ? url.split('?')[1] : '';
      const params = new URLSearchParams(queryPart);
      const tab = params.get('tab');
      const offerId = params.get('offerId');
      if (tab) {
        setLandlordSubTab(tab);
      }
      if (offerId) {
        setHighlightedOfferId(offerId);
      }
      setCurrentTab('landlord');
    } else if (url.startsWith('listings')) {
      setCurrentTab('listings');
    } else if (url.startsWith('profile')) {
      setCurrentTab('profile');
    }
  };

  // Service worker & native browser notification click listener
  useEffect(() => {
    const onCustomNavigate = (event: Event) => {
      const detail = (event as CustomEvent)?.detail;
      if (detail?.actionUrl) {
        handleNotificationSelectAction(detail.actionUrl);
      }
    };
    window.addEventListener('comfort-notification-navigate', onCustomNavigate);

    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      const handler = (event: MessageEvent) => {
        if (event.data?.type === 'NOTIFICATION_CLICKED' && event.data?.actionUrl) {
          handleNotificationSelectAction(event.data.actionUrl);
        }
      };
      navigator.serviceWorker.addEventListener('message', handler);
      return () => {
        window.removeEventListener('comfort-notification-navigate', onCustomNavigate);
        navigator.serviceWorker.removeEventListener('message', handler);
      };
    }

    return () => {
      window.removeEventListener('comfort-notification-navigate', onCustomNavigate);
    };
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans selection:bg-emerald-500 selection:text-white pb-20 md:pb-8">
      {/* Interactive Top Bar Notification Tile */}
      <TopBarNotificationTile
        onSelectAction={handleNotificationSelectAction}
        onOpenSettings={() => setShowNotificationSettings(true)}
      />

      {/* Offline Status & Sync Queue Banner */}
      <OfflineBanner />

      {/* Main App Bar Header */}
      <Header
        onOpenNotifications={() => setShowNotifications(true)}
        onOpenNotificationSettings={() => setShowNotificationSettings(true)}
        onOpenMessages={() => {
          if (isGuest) {
            setShowAuthModal(true);
          } else {
            setCurrentTab('messages');
          }
        }}
        onOpenCreateListing={handleOpenCreateListing}
        onOpenCreatePropertyNeeded={handleOpenCreatePropertyNeeded}
        onOpenAuthModal={() => setShowAuthModal(true)}
      />

      {/* Desktop Navigation Tabs */}
      <Navigation
        currentTab={currentTab}
        onTabChange={tab => {
          setCurrentTab(tab);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      {/* Account Suspension / Ban Notice Banner */}
      {accountRestrictionNotice && (
        <div className="bg-rose-700 text-white px-4 py-3 text-xs font-bold flex items-center justify-between gap-3 shadow-md z-40">
          <span>{accountRestrictionNotice}</span>
          <button
            type="button"
            onClick={clearAccountRestrictionNotice}
            className="px-2.5 py-1 bg-white/20 hover:bg-white/30 rounded-lg text-[11px] font-extrabold shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1">
        {currentTab === 'listings' && (
          <PropertyList
            onOpenCreateListing={handleOpenCreateListing}
            onOpenCreatePropertyNeeded={handleOpenCreatePropertyNeeded}
            onStartChat={handleStartChat}
            onOpenAuthModal={() => setShowAuthModal(true)}
          />
        )}

        {currentTab === 'roommates' && (
          <RoommateHub
            onStartChat={handleStartChat}
            onOpenAuthModal={() => setShowAuthModal(true)}
          />
        )}

        {currentTab === 'landlord' && !isGuest && (
          <LandlordDashboard
            initialSubTab={landlordSubTab}
            highlightedOfferId={highlightedOfferId}
            onOpenCreateListing={handleOpenCreateListing}
            onOpenCreatePropertyNeeded={handleOpenCreatePropertyNeeded}
            onStartChat={handleStartChat}
          />
        )}

        {currentTab === 'messages' && (
          <MessagingHub
            initialRecipientId={chatRecipientId}
            initialRecipientName={chatRecipientName}
            initialPropertyId={chatPropertyId}
            onClearInitial={() => {
              setChatRecipientId(null);
              setChatRecipientName(null);
            }}
            onNavigateToListings={() => setCurrentTab('listings')}
            onOpenAuthModal={() => setShowAuthModal(true)}
          />
        )}

        {currentTab === 'profile' && (
          <UserProfile
            onOpenAuthModal={() => setShowAuthModal(true)}
            onOpenCreatePropertyNeeded={handleOpenCreatePropertyNeeded}
          />
        )}
      </main>

      {/* App Footer with Legal Links, Copyright and Brand Statement */}
      <Footer
        onNavigateTab={tab => {
          setCurrentTab(tab);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenTerms={() => setShowTerms(true)}
        onOpenPrivacy={() => setShowPrivacy(true)}
        onOpenRenewalTerms={() => setShowRenewalTerms(true)}
        onOpenCopyrightAgent={() => setShowCopyrightAgent(true)}
        onOpenAuth={() => setShowAuthModal(true)}
      />

      {/* Create Listing Modal */}
      {showCreateListing && (
        <CreateListingModal
          onClose={() => setShowCreateListing(false)}
          onCreated={() => {
            setCurrentTab('listings');
          }}
        />
      )}

      {/* Create Rental Property Needed Modal (Tenant Request) */}
      {showCreatePropertyNeeded && (
        <CreatePropertyNeededModal
          isOpen={showCreatePropertyNeeded}
          onClose={() => setShowCreatePropertyNeeded(false)}
          onCreated={() => {
            setCurrentTab('listings');
          }}
        />
      )}

      {/* In-App Notifications Drawer */}
      <NotificationsDrawer
        isOpen={showNotifications}
        onClose={() => setShowNotifications(false)}
        onSelectAction={handleNotificationSelectAction}
        onOpenNotificationSettings={() => {
          setShowNotifications(false);
          setShowNotificationSettings(true);
        }}
      />

      {/* Firebase Authentication Modal */}
      <AuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        onAuthenticated={() => {
          setCurrentTab('profile');
        }}
      />

      {/* Terms of Service Legal Modal */}
      {showTerms && (
        <TermsOfServiceModal
          isOpen={showTerms}
          onClose={() => setShowTerms(false)}
        />
      )}

      {/* Privacy Policy Legal Modal */}
      {showPrivacy && (
        <PrivacyPolicyModal
          isOpen={showPrivacy}
          onClose={() => setShowPrivacy(false)}
        />
      )}

      {/* Pro Subscription Renewal Terms Modal */}
      {showRenewalTerms && (
        <RenewalTermsModal
          isOpen={showRenewalTerms}
          onClose={() => setShowRenewalTerms(false)}
        />
      )}

      {/* DMCA Copyright Agent Modal */}
      {showCopyrightAgent && (
        <CopyrightAgentModal
          isOpen={showCopyrightAgent}
          onClose={() => setShowCopyrightAgent(false)}
        />
      )}

      {/* Notification Options & Alert Settings Modal */}
      {showNotificationSettings && (
        <NotificationSettingsModal
          isOpen={showNotificationSettings}
          onClose={() => setShowNotificationSettings(false)}
        />
      )}
    </div>
  );
}

export default function App() {
  // Initialize local offline database on startup
  useEffect(() => {
    initializeDatabase();
  }, []);

  return (
    <AuthProvider>
      <MainAppContent />
    </AuthProvider>
  );
}
