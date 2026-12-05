import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Auth, GoogleAuthProvider, Unsubscribe, User, getRedirectResult, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut as firebaseSignOut } from 'firebase/auth';
import { getDefaultFirebaseContext, resolveFirebaseContext } from '../firebase';
import { RemoteStorageService } from './remote-storage.service';
import { StorageProviderService } from './storage-provider.service';

export type UserRole = 'admin' | 'writer' | 'reviewer';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatarBg: string;
  photoURL?: string;
  createdAt: number;
}

const GUEST_USER: UserProfile = {
  id: 'guest',
  name: 'Guest Writer',
  email: 'Local device vault (Sign in to sync)',
  role: 'writer',
  avatarBg: '#78716c',
  createdAt: Date.now()
};

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private remoteStorage = inject(RemoteStorageService);
  private storageProvider = inject(StorageProviderService);
  private readonly STORAGE_KEY = 'eloqui_auth_user';
  private readonly USERS_STORAGE_KEY = 'eloqui_registered_users';

  readonly firebaseUser = signal<User | null>(null);
  readonly authReady = signal<boolean>(false);
  readonly isSigningIn = signal<boolean>(false);
  readonly authError = signal<string | null>(null);
  readonly popupBlockedFallbackPrompt = signal<'google' | 'drive' | null>(null);
  readonly activeFirebaseProjectId = signal<string>(getDefaultFirebaseContext().projectId);

  // In-memory only OAuth access token for Google Drive (never persisted to localStorage/sessionStorage)
  readonly driveAccessToken = signal<string | null>(null);
  readonly hasDriveToken = computed(() => !!this.driveAccessToken());

  readonly currentUser = signal<UserProfile>(GUEST_USER);
  readonly isAuthenticated = signal<boolean>(false);
  readonly allUsers = signal<UserProfile[]>(this.loadRegisteredUsers());

  readonly isCloudAuthenticated = computed(() => !!this.firebaseUser());
  readonly cloudUid = computed(() => this.firebaseUser()?.uid || null);

  private activeAuthInstance: Auth = getDefaultFirebaseContext().auth;
  private activeProviderInstance: GoogleAuthProvider = getDefaultFirebaseContext().provider;
  private unsubscribeAuth: Unsubscribe | null = null;
  private boundContextSignature = '';

  // Role permissions
  readonly canEdit = computed(() => {
    const role = this.currentUser().role;
    return role === 'admin' || role === 'writer';
  });

  readonly canManageModels = computed(() => {
    return this.currentUser().role === 'admin' || this.currentUser().role === 'writer';
  });

  readonly canManageBYOK = computed(() => {
    return this.currentUser().role === 'admin' || this.currentUser().role === 'writer';
  });

  readonly canAccessPrivacy = computed(() => {
    return this.currentUser().role === 'admin' || this.currentUser().role === 'writer';
  });

  readonly roleLabel = computed(() => {
    if (!this.isCloudAuthenticated()) {
      return 'Local Guest';
    }
    return this.storageProvider.isCustomFirebase() ? 'BYO Cloud Owner' : 'Cloud Owner';
  });

  constructor() {
    effect(() => {
      const cfg = this.storageProvider.config();
      const useCustom = cfg.provider === 'custom_firebase';
      const customSig = useCustom ? JSON.stringify(cfg.customFirebaseConfig || {}) : 'default';

      if (customSig !== this.boundContextSignature) {
        this.boundContextSignature = customSig;
        void this.bindAuthContext(useCustom, cfg.customFirebaseConfig);
      }
    });
  }

  private async bindAuthContext(useCustom: boolean, customConfig: any) {
    try {
      const ctx = await resolveFirebaseContext(useCustom, customConfig);
      this.activeAuthInstance = ctx.auth;
      this.activeProviderInstance = ctx.provider;
      this.activeFirebaseProjectId.set(ctx.projectId);

      if (this.unsubscribeAuth) {
        this.unsubscribeAuth();
        this.unsubscribeAuth = null;
      }

      this.remoteStorage.clearSessionCache();
      this.authReady.set(false);

      // Recover OAuth/Firebase session seamlessly when returning from a Firefox/mobile redirect flow
      void getRedirectResult(ctx.auth)
        .then(result => {
          if (result) {
            const credential = GoogleAuthProvider.credentialFromResult(result);
            if (credential?.accessToken) {
              this.driveAccessToken.set(credential.accessToken);
            }
            this.popupBlockedFallbackPrompt.set(null);
          }
        })
        .catch(err => {
          if (err?.code && err.code !== 'auth/no-auth-event') {
            console.warn('Redirect sign-in notice:', err.message || err.code);
          }
        });

      const defaultCtx = getDefaultFirebaseContext();
      if (defaultCtx.auth !== ctx.auth) {
        void getRedirectResult(defaultCtx.auth)
          .then(result => {
            if (result) {
              const credential = GoogleAuthProvider.credentialFromResult(result);
              if (credential?.accessToken) {
                this.driveAccessToken.set(credential.accessToken);
              }
              this.popupBlockedFallbackPrompt.set(null);
            }
          })
          .catch(() => {});
      }

      this.unsubscribeAuth = onAuthStateChanged(ctx.auth, async user => {
        this.firebaseUser.set(user);
        if (user) {
          const profile: UserProfile = {
            id: user.uid,
            name: user.displayName || user.email?.split('@')[0] || 'Eloqui Writer',
            email: user.email || '',
            role: 'admin',
            avatarBg: '#7c3aed',
            photoURL: user.photoURL || undefined,
            createdAt: user.metadata?.creationTime
              ? new Date(user.metadata.creationTime).getTime()
              : Date.now()
          };
          this.saveCurrent(profile);
          this.isAuthenticated.set(true);
          this.authError.set(null);

          try {
            await this.remoteStorage.ensureUserPrivateProfile(user);
          } catch (err) {
            console.warn('Could not sync user private profile:', err);
          }
        } else {
          this.isAuthenticated.set(false);
          this.currentUser.set(GUEST_USER);
          this.driveAccessToken.set(null);
          this.remoteStorage.clearSessionCache();
        }
        this.authReady.set(true);
      });
    } catch (err: any) {
      this.authError.set(err?.message || 'Failed to initialize Firebase authentication.');
      this.authReady.set(true);
    }
  }

  private loadRegisteredUsers(): UserProfile[] {
    try {
      const stored = localStorage.getItem(this.USERS_STORAGE_KEY);
      if (stored) {
        const users = JSON.parse(stored);
        if (Array.isArray(users) && users.length > 0) return users;
      }
    } catch (e) {
      console.warn('Registered users read failed', e);
    }
    return [];
  }

  private saveCurrent(user: UserProfile) {
    this.currentUser.set(user);
    try {
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(user));
    } catch {}
  }

  private saveUsersList(users: UserProfile[]) {
    this.allUsers.set(users);
    try {
      localStorage.setItem(this.USERS_STORAGE_KEY, JSON.stringify(users));
    } catch {}
  }

  async signInWithGoogle(): Promise<boolean> {
    this.isSigningIn.set(true);
    this.authError.set(null);
    this.popupBlockedFallbackPrompt.set(null);
    try {
      const cfg = this.storageProvider.config();
      const ctx = await resolveFirebaseContext(
        cfg.provider === 'custom_firebase',
        cfg.customFirebaseConfig
      );
      this.activeAuthInstance = ctx.auth;
      this.activeProviderInstance = ctx.provider;
      const result = await signInWithPopup(ctx.auth, ctx.provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        this.driveAccessToken.set(credential.accessToken);
      }
      return true;
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        this.popupBlockedFallbackPrompt.set('google');
        this.authError.set('Sign-in popup was closed before completing login. You can also try Redirect Sign-In below.');
      } else if (code === 'auth/popup-blocked' || code === 'auth/cancelled-popup-request' || code === 'auth/operation-not-supported-in-this-environment') {
        this.popupBlockedFallbackPrompt.set('google');
        this.authError.set('Sign-in popup was blocked by your browser, Firefox tracking protection, or Opera Ad Blocker. Allow popups or use Redirect Sign-In below.');
      } else if (code === 'auth/unauthorized-domain') {
        this.authError.set('This domain is not authorized in your Firebase Auth settings.');
      } else {
        this.popupBlockedFallbackPrompt.set('google');
        this.authError.set(err?.message || 'Google Sign-In failed. Please try again or use Redirect Sign-In.');
      }
      return false;
    } finally {
      this.isSigningIn.set(false);
    }
  }

  async signInWithGoogleRedirect(): Promise<void> {
    this.isSigningIn.set(true);
    this.authError.set(null);
    this.popupBlockedFallbackPrompt.set(null);
    try {
      const cfg = this.storageProvider.config();
      const ctx = await resolveFirebaseContext(
        cfg.provider === 'custom_firebase',
        cfg.customFirebaseConfig
      );
      this.activeAuthInstance = ctx.auth;
      this.activeProviderInstance = ctx.provider;
      await signInWithRedirect(ctx.auth, ctx.provider);
    } catch (err: any) {
      this.isSigningIn.set(false);
      this.authError.set(err?.message || 'Redirect sign-in failed to initialize.');
    }
  }

  async connectGoogleDrive(): Promise<string | null> {
    this.isSigningIn.set(true);
    this.authError.set(null);
    this.popupBlockedFallbackPrompt.set(null);
    try {
      // Use Eloqui's provisioned OAuth Firebase context so Google Drive works regardless of selected DB provider
      const defaultCtx = getDefaultFirebaseContext();
      const result = await signInWithPopup(defaultCtx.auth, defaultCtx.provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.accessToken) {
        throw new Error('Google Drive access token was not returned. Please grant Google Drive file permission.');
      }
      this.driveAccessToken.set(credential.accessToken);
      return credential.accessToken;
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        this.popupBlockedFallbackPrompt.set('drive');
        this.authError.set('Google Drive connection popup was closed before finishing.');
      } else if (code === 'auth/popup-blocked' || code === 'auth/cancelled-popup-request') {
        this.popupBlockedFallbackPrompt.set('drive');
        this.authError.set('Popup was blocked by your browser, Firefox tracking protection, or Opera Ad Blocker. Allow popups or use Redirect Sign-In.');
      } else {
        this.authError.set(err?.message || 'Google Drive connection failed.');
      }
      return null;
    } finally {
      this.isSigningIn.set(false);
    }
  }

  async connectGoogleDriveRedirect(): Promise<void> {
    this.isSigningIn.set(true);
    this.authError.set(null);
    this.popupBlockedFallbackPrompt.set(null);
    try {
      const defaultCtx = getDefaultFirebaseContext();
      await signInWithRedirect(defaultCtx.auth, defaultCtx.provider);
    } catch (err: any) {
      this.isSigningIn.set(false);
      this.authError.set(err?.message || 'Google Drive redirect sign-in failed.');
    }
  }

  async signOut(): Promise<void> {
    this.authError.set(null);
    this.driveAccessToken.set(null);
    try {
      await firebaseSignOut(this.activeAuthInstance);
    } catch (err: any) {
      this.authError.set(err?.message || 'Sign out failed.');
    }
  }

  async logout(): Promise<void> {
    await this.signOut();
  }

  switchProfile(userId: string) {
    const user = this.allUsers().find(u => u.id === userId);
    if (user) {
      this.saveCurrent(user);
    }
  }

  updateRole(newRole: UserRole) {
    const user = this.currentUser();
    if (!user) return;
    const updated: UserProfile = { ...user, role: newRole };
    this.saveCurrent(updated);
    const users = this.allUsers().map(u => (u.id === updated.id ? updated : u));
    this.saveUsersList(users);
  }

  signUp(name: string, email: string, role: UserRole): UserProfile {
    const colors = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#3b82f6', '#8b5cf6'];
    const newUser: UserProfile = {
      id: 'usr_' + Math.random().toString(36).substring(2, 9),
      name,
      email,
      role,
      avatarBg: colors[Math.floor(Math.random() * colors.length)],
      createdAt: Date.now()
    };
    const updated = [...this.allUsers(), newUser];
    this.saveUsersList(updated);
    this.saveCurrent(newUser);
    return newUser;
  }
}
