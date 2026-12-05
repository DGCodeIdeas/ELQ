import { FirebaseApp, deleteApp, getApps, initializeApp } from 'firebase/app';
import { Auth, GoogleAuthProvider, getAuth } from 'firebase/auth';
import { Firestore, doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { CustomFirebaseConfig } from './services/storage-provider.service';

const defaultApp = initializeApp(firebaseConfig);

export const SCOPES = ['https://www.googleapis.com/auth/drive.file'] as const;

const defaultDatabaseId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;
export const db = defaultDatabaseId ? getFirestore(defaultApp, defaultDatabaseId) : getFirestore(defaultApp);
export const auth = getAuth(defaultApp);
export const googleProvider = new GoogleAuthProvider();

for (const scope of SCOPES) {
  googleProvider.addScope(scope);
}

googleProvider.setCustomParameters({
  prompt: 'select_account'
});

const CUSTOM_APP_NAME = 'eloqui-custom-firebase';
let activeCustomApp: FirebaseApp | null = null;
let activeCustomSignature = '';

export interface FirebaseContext {
  auth: Auth;
  db: Firestore;
  provider: GoogleAuthProvider;
  isCustom: boolean;
  projectId: string;
}

export function getDefaultFirebaseContext(): FirebaseContext {
  return {
    auth,
    db,
    provider: googleProvider,
    isCustom: false,
    projectId: firebaseConfig.projectId
  };
}

export async function resolveFirebaseContext(
  useCustom: boolean,
  customConfig: CustomFirebaseConfig | null
): Promise<FirebaseContext> {
  if (
    !useCustom ||
    !customConfig ||
    !customConfig.apiKey?.trim() ||
    !customConfig.authDomain?.trim() ||
    !customConfig.projectId?.trim()
  ) {
    return getDefaultFirebaseContext();
  }

  const sig = JSON.stringify({
    apiKey: customConfig.apiKey.trim(),
    authDomain: customConfig.authDomain.trim(),
    projectId: customConfig.projectId.trim(),
    firestoreDatabaseId: customConfig.firestoreDatabaseId?.trim() || '',
    appId: customConfig.appId?.trim() || ''
  });

  if (!activeCustomApp || activeCustomSignature !== sig) {
    const existing = getApps().find(a => a.name === CUSTOM_APP_NAME);
    if (existing) {
      await deleteApp(existing);
    }
    activeCustomApp = initializeApp(
      {
        apiKey: customConfig.apiKey.trim(),
        authDomain: customConfig.authDomain.trim(),
        projectId: customConfig.projectId.trim(),
        storageBucket: customConfig.storageBucket?.trim() || undefined,
        messagingSenderId: customConfig.messagingSenderId?.trim() || undefined,
        appId: customConfig.appId?.trim() || undefined
      },
      CUSTOM_APP_NAME
    );
    activeCustomSignature = sig;
  }

  const customDbId = customConfig.firestoreDatabaseId?.trim();
  const customDb = customDbId ? getFirestore(activeCustomApp, customDbId) : getFirestore(activeCustomApp);
  const customAuth = getAuth(activeCustomApp);
  const customProvider = new GoogleAuthProvider();
  for (const scope of SCOPES) {
    customProvider.addScope(scope);
  }
  customProvider.setCustomParameters({ prompt: 'select_account' });

  return {
    auth: customAuth,
    db: customDb,
    provider: customProvider,
    isCustom: true,
    projectId: customConfig.projectId.trim()
  };
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write'
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  activeAuth: Auth = auth
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: activeAuth.currentUser?.uid,
      email: activeAuth.currentUser?.email,
      emailVerified: activeAuth.currentUser?.emailVerified,
      isAnonymous: activeAuth.currentUser?.isAnonymous,
      tenantId: activeAuth.currentUser?.tenantId,
      providerInfo:
        activeAuth.currentUser?.providerData?.map(provider => ({
          providerId: provider.providerId,
          email: provider.email
        })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
