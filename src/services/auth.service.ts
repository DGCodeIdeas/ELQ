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

export interface AuthTransitionEvent {
  prevUid: string | null;
  nextUser: User | null;
  isInitialBoot: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private remoteStorage = inject(RemoteStorageService);
  private storageProvider = inject(StorageProviderService);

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

  readonly isCloudAuthenticated = computed(() => !!this.firebaseUser());
  readonly cloudUid = computed(() => this.firebaseUser()?.uid || null);

  private activeAuthInstance: Auth = getDefaultFirebaseContext().auth;
  private activeProviderInstance: GoogleAuthProvider = getDefaultFirebaseContext().provider;
  private unsubscribeAuth: Unsubscribe | null = null;
  private boundContextSignature = '';

  private previousCloudUid: string | null | undefined = undefined;
  private initialBootDispatched = false;
  private transitionLock: Promise<void> = Promise.resolve();
  private authTransitionHandler: ((event: AuthTransitionEvent) => Promise<void>) | null = null;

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

  registerTransitionHandler(handler: (event: AuthTransitionEvent) => Promise<void>) {
    this.authTransitionHandler = handler;
    if (this.previousCloudUid !== undefined && !this.initialBootDispatched) {
      this.initialBootDispatched = true;
      const user = this.firebaseUser();
      this.transitionLock = this.transitionLock.then(async () => {
        try {
          await handler({ prevUid: null, nextUser: user, isInitialBoot: true });
        } catch (err) {
          console.error('Deferred initial transition failed:', err);
        }
      });
    }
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

      this.unsubscribeAuth = onAuthStateChanged(ctx.auth, user => {
        this.transitionLock = this.transitionLock.then(async () => {
          const isInitialBoot = this.previousCloudUid === undefined;
          const prevUid = isInitialBoot ? null : (this.previousCloudUid ?? null);
          const nextUid = user?.uid || null;

          if (!isInitialBoot && prevUid === nextUid) {
            this.authReady.set(true);
            return;
          }

          if (user) {
            const profile: UserProfile = {
              id: user.uid,
              name: user.displayName || user.email?.split('@')[0] || 'Eloqui Writer',
              email: user.email || '',
              role: 'admin',
              avatarBg: '#6750A4',
              photoURL: user.photoURL || undefined,
              createdAt: user.metadata?.creationTime
                ? new Date(user.metadata.creationTime).getTime()
                : Date.now()
            };
            this.currentUser.set(profile);
            this.isAuthenticated.set(true);
            this.authError.set(null);
          } else {
            this.isAuthenticated.set(false);
            this.currentUser.set(GUEST_USER);
            this.driveAccessToken.set(null);
            this.remoteStorage.clearSessionCache();
          }

          if (this.authTransitionHandler) {
            this.initialBootDispatched = true;
            try {
              await this.authTransitionHandler({ prevUid, nextUser: user, isInitialBoot });
            } catch (err) {
              console.error('Account transition handler failed:', err);
            }
          }

          if (user) {
            try {
              await this.remoteStorage.ensureUserPrivateProfile(user);
            } catch (err) {
              console.warn('Could not sync user private profile:', err);
            }
          }

          this.firebaseUser.set(user);
          this.previousCloudUid = nextUid;
          this.authReady.set(true);
        });
      });
    } catch (err: any) {
      this.authError.set(err?.message || 'Failed to initialize Firebase authentication.');
      if (this.previousCloudUid === undefined) {
        this.previousCloudUid = null;
        if (this.authTransitionHandler && !this.initialBootDispatched) {
          this.initialBootDispatched = true;
          await this.authTransitionHandler({ prevUid: null, nextUser: null, isInitialBoot: true }).catch(() => {});
        }
      }
      this.authReady.set(true);
    }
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
}
