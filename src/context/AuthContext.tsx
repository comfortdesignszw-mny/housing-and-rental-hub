import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import {
  User as FirebaseUser,
  onAuthStateChanged,
  signInWithPopup,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  collection,
  getDocs,
} from 'firebase/firestore';
import { auth, db as firestoreDb, handleFirestoreError, OperationType, sanitizeForFirestore } from '../db/firebase';
import { db as dexieDb, clearLocalCache } from '../db/db';
import { User, UserRole } from '../types';
import { firebaseSyncService } from '../services/firebaseSync';
import { notificationService } from '../services/notificationService';

interface AuthContextType {
  currentUser: User | null;
  role: UserRole;
  isAdmin: boolean;
  isAuthenticated: boolean;
  isGuest: boolean;
  isLoading: boolean;
  accountRestrictionNotice: string | null;
  clearAccountRestrictionNotice: () => void;
  loginWithGoogle: () => Promise<boolean>;
  loginWithEmail: (email: string, password?: string) => Promise<boolean>;
  signupWithEmail: (
    name: string,
    email: string,
    password?: string,
    role?: UserRole,
    phone?: string,
    companyName?: string,
    extraFields?: {
      birthDate?: string;
      age?: number;
      ageConfirmed?: boolean;
      whatsappNotificationsEnabled?: boolean;
      emailNotificationsEnabled?: boolean;
    }
  ) => Promise<boolean>;
  updateUserProfile: (userUpdates: Partial<User>) => Promise<void>;
  updateUserRoleByAdmin: (targetUserId: string, newRole: UserRole) => Promise<void>;
  updateUserVerificationByAdmin: (targetUserId: string, verified: boolean) => Promise<void>;
  updateAccountStatusByAdmin: (
    targetUserId: string,
    status: 'active' | 'suspended' | 'banned',
    reason?: string
  ) => Promise<void>;
  loginAsGuest: () => Promise<void>;
  logout: () => Promise<void>;
  allRegisteredUsers: User[];
  refreshRegisteredUsers: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const LOCAL_SESSION_KEY = 'comfort_housing_auth_user_v2';
const NOTIFICATION_SETTINGS_KEY = 'comfort_notification_settings_v1';
const ADMIN_BOOTSTRAP_EMAIL = 'comfort.designszw@gmail.com';

function isVerifiedBootstrapAdminUser(fbUser: FirebaseUser): boolean {
  const emailMatches =
    Boolean(fbUser.email) &&
    fbUser.email!.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL.toLowerCase();
  const isGoogle = fbUser.providerData?.some(p => p.providerId === 'google.com');
  return emailMatches && (Boolean(fbUser.emailVerified) || Boolean(isGoogle));
}

async function purgeSharedDeviceData(): Promise<void> {
  try {
    await clearLocalCache();
  } catch (err) {
    console.warn('Could not clear Dexie cache on wipe:', err);
  }
  try {
    localStorage.removeItem(LOCAL_SESSION_KEY);
    localStorage.removeItem(NOTIFICATION_SETTINGS_KEY);
    sessionStorage.clear();
  } catch (err) {
    console.warn('Could not clear web storage on wipe:', err);
  }
  try {
    await notificationService.clearBadge();
    if (typeof document !== 'undefined') {
      document.title = 'Comfort Property Listings';
    }
  } catch {}
}

export const GUEST_USER: User = {
  id: 'guest_explorer',
  name: 'Guest Explorer',
  email: 'guest@comfort.zw',
  phone: '',
  whatsappNumber: '',
  role: 'guest',
  verified: false,
  createdAt: 0,
  bio: 'Browsing rentals and properties in Guest mode. Sign in to post listings or apply.',
  city: 'Harare',
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Synchronous recovery from persistent storage to avoid authentication flicker across sessions
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    try {
      const cached = localStorage.getItem(LOCAL_SESSION_KEY);
      if (cached) {
        return JSON.parse(cached) as User;
      }
    } catch (err) {
      console.warn('Could not read cached session:', err);
    }
    return GUEST_USER;
  });

  const [isLoading, setIsLoading] = useState(true);
  const [allRegisteredUsers, setAllRegisteredUsers] = useState<User[]>([]);
  const [accountRestrictionNotice, setAccountRestrictionNotice] = useState<string | null>(null);
  const previousUidRef = useRef<string | null>(null);

  const clearAccountRestrictionNotice = useCallback(() => {
    setAccountRestrictionNotice(null);
  }, []);

  // Start continuous public sync immediately for all sessions and devices
  useEffect(() => {
    firebaseSyncService.startPublicSync();
  }, []);

  const refreshRegisteredUsers = useCallback(async () => {
    if (!auth.currentUser || !currentUser || currentUser.role !== 'admin') {
      setAllRegisteredUsers([]);
      return;
    }
    try {
      const usersSnap = await getDocs(collection(firestoreDb, 'users'));
      const list: User[] = [];
      usersSnap.forEach(d => list.push(d.data() as User));
      setAllRegisteredUsers(list);
      await dexieDb.users.bulkPut(list);
    } catch (err) {
      console.warn('Could not load all users from online, falling back to local cache:', err);
      const local = await dexieDb.users.toArray();
      setAllRegisteredUsers(local);
    }
  }, [currentUser]);

  // Sync users only after Firebase Auth is ready and current user is verified admin
  useEffect(() => {
    if (!isLoading && auth.currentUser && currentUser?.role === 'admin') {
      refreshRegisteredUsers();
    } else if (!currentUser || currentUser.role !== 'admin') {
      setAllRegisteredUsers([]);
    }
  }, [isLoading, currentUser?.role, refreshRegisteredUsers]);

  // Online/Offline detection and instant queue flushing are managed centrally by firebaseSyncService.

  // Firebase Auth State Listener with strict role verification, ban checks, & shared-phone isolation
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser: FirebaseUser | null) => {
      if (fbUser) {
        try {
          // If switching to a different account on a shared device, wipe previous user's local data first
          if (previousUidRef.current && previousUidRef.current !== fbUser.uid) {
            firebaseSyncService.stopUserSync();
            firebaseSyncService.stopPublicSync();
            await purgeSharedDeviceData();
            firebaseSyncService.startPublicSync();
          }
          previousUidRef.current = fbUser.uid;

          const userDocRef = doc(firestoreDb, 'users', fbUser.uid);
          let userProfile: User | null = null;

          try {
            const userSnap = await getDoc(userDocRef);
            if (userSnap.exists()) {
              userProfile = userSnap.data() as User;
            }
          } catch (e) {
            console.warn('Network read error, checking local cache:', e);
            userProfile = (await dexieDb.users.get(fbUser.uid)) || null;
          }

          const shouldBeAdmin = isVerifiedBootstrapAdminUser(fbUser);

          // If no user profile exists, create on first signup (Admin requires verified bootstrap email only)
          if (!userProfile) {
            const assignedRole: UserRole = shouldBeAdmin ? 'admin' : 'tenant';

            userProfile = {
              id: fbUser.uid,
              name: fbUser.displayName || fbUser.email?.split('@')[0] || 'Comfort Resident',
              email: fbUser.email || '',
              phone: fbUser.phoneNumber || '',
              whatsappNumber: fbUser.phoneNumber || '',
              role: assignedRole,
              avatar: fbUser.photoURL || undefined,
              verified: shouldBeAdmin,
              accountStatus: 'active',
              createdAt: Date.now(),
              bio: shouldBeAdmin
                ? 'System Administrator - Overseeing Zimbabwe properties, verifications, and platform governance.'
                : 'Zimbabwe resident exploring verified accommodations.',
              city: 'Harare',
            };

            const cleanUserProfile = sanitizeForFirestore(userProfile);
            await setDoc(userDocRef, cleanUserProfile);

            if (shouldBeAdmin) {
              try {
                await setDoc(doc(firestoreDb, 'admins', fbUser.uid), {
                  uid: fbUser.uid,
                  email: fbUser.email,
                  createdAt: Date.now(),
                });
              } catch (admErr) {
                console.warn('Admin bootstrap doc sync note:', admErr);
              }
            }
          } else {
            // Only elevate to admin if verified bootstrap email matches
            if (shouldBeAdmin && userProfile.role !== 'admin') {
              userProfile.role = 'admin';
              userProfile.verified = true;
              try {
                await updateDoc(userDocRef, { role: 'admin', verified: true });
                await setDoc(doc(firestoreDb, 'admins', fbUser.uid), {
                  uid: fbUser.uid,
                  email: fbUser.email,
                  createdAt: Date.now(),
                });
              } catch (admErr) {
                console.warn('Admin elevation sync note:', admErr);
              }
            }
          }

          // Enforce suspended/banned account block
          if (userProfile.accountStatus === 'suspended' || userProfile.accountStatus === 'banned') {
            const statusLabel = userProfile.accountStatus === 'banned' ? 'permanently banned' : 'suspended';
            const reasonText = userProfile.suspendedReason
              ? ` Reason: ${userProfile.suspendedReason}`
              : '';
            setAccountRestrictionNotice(
              `Your account has been ${statusLabel} by the platform administrator.${reasonText}`
            );
            firebaseSyncService.stopUserSync();
            firebaseSyncService.stopPublicSync();
            await purgeSharedDeviceData();
            try {
              await signOut(auth);
            } catch {}
            setCurrentUser(GUEST_USER);
            firebaseSyncService.startPublicSync();
            setIsLoading(false);
            return;
          }

          setAccountRestrictionNotice(null);

          // Cache in Dexie & LocalStorage for active authenticated session
          await dexieDb.users.put(userProfile);
          localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(userProfile));
          setCurrentUser(userProfile);

          // Start authenticated user-specific sync (messages, applications, notifications, reports)
          firebaseSyncService.startUserSync(userProfile.id, userProfile.role === 'admin');
          if (navigator.onLine) {
            void firebaseSyncService.processOfflineQueue();
          }
        } catch (err) {
          console.error('Error hydrating user profile from Firebase:', err);
        }
      } else {
        // No authenticated Firebase user: ensure zero private offline user data remains
        const hadPriorUser = Boolean(previousUidRef.current || localStorage.getItem(LOCAL_SESSION_KEY));
        previousUidRef.current = null;
        firebaseSyncService.stopUserSync();
        setAllRegisteredUsers([]);
        if (hadPriorUser) {
          firebaseSyncService.stopPublicSync();
          await purgeSharedDeviceData();
          firebaseSyncService.startPublicSync();
        } else {
          localStorage.removeItem(LOCAL_SESSION_KEY);
        }
        setCurrentUser(GUEST_USER);
      }
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const loginWithGoogle = async (): Promise<boolean> => {
    try {
      setAccountRestrictionNotice(null);
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
      return true;
    } catch (err) {
      console.error('Google Sign In Error:', err);
      return false;
    }
  };

  const loginWithEmail = async (email: string, password = 'Password@123'): Promise<boolean> => {
    try {
      setAccountRestrictionNotice(null);
      await signInWithEmailAndPassword(auth, email, password);
      return true;
    } catch (err: any) {
      if (err.code === 'auth/user-not-found' || err.code === 'auth/invalid-credential') {
        try {
          await createUserWithEmailAndPassword(auth, email, password);
          return true;
        } catch (signupErr) {
          console.error('Sign in/up error:', signupErr);
          return false;
        }
      }
      console.error('Email login error:', err);
      return false;
    }
  };

  const signupWithEmail = async (
    name: string,
    email: string,
    password = 'Password@123',
    role: UserRole = 'tenant',
    phone = '+263 77 ',
    companyName?: string,
    extraFields?: {
      birthDate?: string;
      age?: number;
      ageConfirmed?: boolean;
      whatsappNotificationsEnabled?: boolean;
      emailNotificationsEnabled?: boolean;
    }
  ): Promise<boolean> => {
    try {
      setAccountRestrictionNotice(null);
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      const uid = cred.user.uid;

      const isBootstrapAdminVerified = isVerifiedBootstrapAdminUser(cred.user);
      // Prevent self-assigning 'admin' unless verified bootstrap admin
      const requestedNonAdminRole: UserRole = role === 'admin' ? 'tenant' : role;
      const finalRole: UserRole = isBootstrapAdminVerified ? 'admin' : requestedNonAdminRole;

      const newUser: User = {
        id: uid,
        name,
        companyName: companyName?.trim() || undefined,
        email,
        phone,
        whatsappNumber: phone,
        role: finalRole,
        // New user accounts start unverified until approved by Admin in Settings > Users
        verified: isBootstrapAdminVerified,
        accountStatus: 'active',
        createdAt: Date.now(),
        city: 'Harare',
        birthDate: extraFields?.birthDate || undefined,
        age: extraFields?.age || undefined,
        ageConfirmed: extraFields?.ageConfirmed ?? true,
        whatsappNotificationsEnabled: extraFields?.whatsappNotificationsEnabled ?? true,
        emailNotificationsEnabled: extraFields?.emailNotificationsEnabled ?? true,
        subscriptionTier: 'free',
        subscriptionStatus: 'none',
        bio: companyName?.trim()
          ? `${companyName.trim()} - Registered Property Management company on Comfort Property Listings.`
          : `${finalRole.replace('_', ' ')} active on Comfort Property Listings.`,
      };

      const cleanUser = sanitizeForFirestore(newUser);
      await setDoc(doc(firestoreDb, 'users', uid), cleanUser);

      if (finalRole === 'admin') {
        await setDoc(doc(firestoreDb, 'admins', uid), {
          uid,
          email,
          createdAt: Date.now(),
        });
      }

      await dexieDb.users.put(newUser);
      localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(newUser));
      setCurrentUser(newUser);
      return true;
    } catch (err: any) {
      if (err.code === 'auth/email-already-in-use') {
        return loginWithEmail(email, password);
      }
      console.error('Signup error:', err);
      return false;
    }
  };

  const updateUserProfile = async (userUpdates: Partial<User>) => {
    if (!currentUser || currentUser.id === 'guest_explorer') return;

    // Never allow client-side role, verified, or accountStatus escalation via profile edit
    const {
      role: _ignoredRole,
      verified: _ignoredVerified,
      accountStatus: _ignoredStatus,
      suspendedReason: _ignoredReason,
      verifiedByAdminAt: _ignoredVerifiedAt,
      ...safeProfileUpdates
    } = userUpdates;

    const updated: User = {
      ...currentUser,
      ...safeProfileUpdates,
      id: currentUser.id,
      role: currentUser.role,
      verified: currentUser.verified,
      accountStatus: currentUser.accountStatus,
      createdAt: currentUser.createdAt,
    };

    if (auth.currentUser && navigator.onLine) {
      try {
        const sanitizedUpdates = sanitizeForFirestore({
          name: updated.name,
          companyName: updated.companyName || '',
          phone: updated.phone,
          whatsappNumber: updated.whatsappNumber || updated.phone,
          bio: updated.bio || '',
          city: updated.city || 'Harare',
          avatar: updated.avatar || '',
          birthDate: updated.birthDate || '',
          age: typeof updated.age === 'number' ? updated.age : 0,
          ageConfirmed: updated.ageConfirmed ?? true,
          whatsappNotificationsEnabled: updated.whatsappNotificationsEnabled ?? true,
          emailNotificationsEnabled: updated.emailNotificationsEnabled ?? true,
          subscriptionTier: updated.subscriptionTier || 'free',
          subscriptionStatus: updated.subscriptionStatus || 'none',
          subscriptionRenewsAt: typeof updated.subscriptionRenewsAt === 'number' ? updated.subscriptionRenewsAt : 0,
          subscriptionAutoRenew: updated.subscriptionAutoRenew ?? false,
          ...(updated.notificationSettings ? { notificationSettings: updated.notificationSettings } : {}),
        });
        await firebaseSyncService.trackCloudSync(() =>
          updateDoc(doc(firestoreDb, 'users', currentUser.id), sanitizedUpdates)
        );
      } catch (err) {
        console.warn('Network update failed, saved locally:', err);
      }
    }

    await dexieDb.users.put(updated);
    localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(updated));
    setCurrentUser(updated);
  };

  const updateUserRoleByAdmin = async (targetUserId: string, newRole: UserRole) => {
    if (!currentUser || currentUser.role !== 'admin') {
      throw new Error('Only an Administrator can change user roles.');
    }

    try {
      await updateDoc(doc(firestoreDb, 'users', targetUserId), {
        role: newRole,
      });

      if (newRole === 'admin') {
        await setDoc(doc(firestoreDb, 'admins', targetUserId), {
          uid: targetUserId,
          createdAt: Date.now(),
        });
      }

      const target = await dexieDb.users.get(targetUserId);
      if (target) {
        target.role = newRole;
        await dexieDb.users.put(target);
      }

      await refreshRegisteredUsers();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${targetUserId}`);
    }
  };

  const updateUserVerificationByAdmin = async (targetUserId: string, verified: boolean) => {
    if (!currentUser || currentUser.role !== 'admin') {
      throw new Error('Only an Administrator can verify accounts.');
    }

    try {
      const verifiedAt = verified ? Date.now() : 0;
      await updateDoc(doc(firestoreDb, 'users', targetUserId), {
        verified,
        ...(verified ? { verifiedByAdminAt: verifiedAt } : {}),
      });

      const target = await dexieDb.users.get(targetUserId);
      if (target) {
        target.verified = verified;
        if (verified) target.verifiedByAdminAt = verifiedAt;
        await dexieDb.users.put(target);
      }

      await refreshRegisteredUsers();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${targetUserId}`);
    }
  };

  const updateAccountStatusByAdmin = async (
    targetUserId: string,
    status: 'active' | 'suspended' | 'banned',
    reason?: string
  ) => {
    if (!currentUser || currentUser.role !== 'admin') {
      throw new Error('Only an Administrator can suspend or ban accounts.');
    }

    try {
      const updates = sanitizeForFirestore({
        accountStatus: status,
        suspendedReason:
          reason?.trim() || (status === 'active' ? '' : `Account ${status} by platform administrator.`),
      });

      await updateDoc(doc(firestoreDb, 'users', targetUserId), updates);

      const target = await dexieDb.users.get(targetUserId);
      if (target) {
        target.accountStatus = status;
        target.suspendedReason = updates.suspendedReason;
        await dexieDb.users.put(target);
      }

      await refreshRegisteredUsers();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${targetUserId}`);
    }
  };

  const loginAsGuest = async () => {
    previousUidRef.current = null;
    firebaseSyncService.stopUserSync();
    firebaseSyncService.stopPublicSync();
    setAllRegisteredUsers([]);
    await purgeSharedDeviceData();
    setCurrentUser(GUEST_USER);
    firebaseSyncService.startPublicSync();
  };

  const logout = async () => {
    previousUidRef.current = null;
    firebaseSyncService.stopUserSync();
    firebaseSyncService.stopPublicSync();
    setAllRegisteredUsers([]);
    try {
      await signOut(auth);
    } catch (e) {
      console.warn('SignOut warning:', e);
    }
    await purgeSharedDeviceData();
    setCurrentUser(GUEST_USER);
    // Restart clean non-PII public catalog sync only
    firebaseSyncService.startPublicSync();
  };

  const isGuest = !currentUser || currentUser.role === 'guest' || currentUser.id === 'guest_explorer';
  const isAdmin = currentUser?.role === 'admin';

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        role: currentUser?.role || 'guest',
        isAdmin,
        isAuthenticated: !!currentUser && !isGuest,
        isGuest,
        isLoading,
        accountRestrictionNotice,
        clearAccountRestrictionNotice,
        loginWithGoogle,
        loginWithEmail,
        signupWithEmail,
        updateUserProfile,
        updateUserRoleByAdmin,
        updateUserVerificationByAdmin,
        updateAccountStatusByAdmin,
        loginAsGuest,
        logout,
        allRegisteredUsers,
        refreshRegisteredUsers,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
