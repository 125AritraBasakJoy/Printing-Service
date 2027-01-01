export type UploadMode = 'single' | 'bundle';

export type BundleStatus = 'active' | 'printed' | 'wiped';

export interface User {
  id: string;
  googleSub: string;
  email: string;
  name: string;
  avatarUrl: string;
  createdAt: string;
}

export interface AuthConfig {
  googleEnabled: boolean;
  googleClientId: string | null;
  devLoginEnabled: boolean;
}

export interface DocumentItem {
  id: string;
  originalName: string;
  mimeType: string;
  fileSize: number;
  createdAt?: string;
}

export interface Bundle {
  id: string;
  accessKey: string;
  title: string;
  uploadType: UploadMode;
  allowDownload: boolean;
  autoDeleteAfterPrint: boolean;
  status: BundleStatus;
  expiresAt: string;
  createdAt: string;
  documents: DocumentItem[];
}
