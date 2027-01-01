import { AuthConfig, Bundle, UploadMode, User } from '../types/print';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...init,
  });
  const data = await res.json();
  if (!res.ok || data.success === false) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  async getAuthConfig(): Promise<AuthConfig> {
    const data = await requestJson<{ success: boolean } & AuthConfig>('/api/auth/config');
    return {
      googleEnabled: data.googleEnabled,
      googleClientId: data.googleClientId,
      devLoginEnabled: data.devLoginEnabled,
    };
  },

  async getCurrentUser(): Promise<User | null> {
    try {
      const data = await requestJson<{ success: boolean; user: User }>('/api/auth/me');
      return data.user;
    } catch {
      return null;
    }
  },

  async loginWithGoogle(credential: string): Promise<User> {
    const data = await requestJson<{ success: boolean; user: User }>('/api/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential }),
    });
    return data.user;
  },

  async devLogin(email = 'demo@local.dev', name = 'Demo Customer'): Promise<User> {
    const data = await requestJson<{ success: boolean; user: User }>('/api/auth/dev-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, name }),
    });
    return data.user;
  },

  async logout(): Promise<void> {
    await requestJson('/api/auth/logout', { method: 'POST' });
  },

  async uploadBundle(params: {
    files: File[];
    uploadType: UploadMode;
    title?: string;
    allowDownload: boolean;
    autoDeleteAfterPrint: boolean;
    expirationHours: number;
  }): Promise<{ accessKey: string; bundle: Bundle }> {
    const formData = new FormData();
    params.files.forEach((file) => formData.append('files', file));
    formData.append('uploadType', params.uploadType);
    if (params.title) formData.append('title', params.title);
    formData.append('allowDownload', String(params.allowDownload));
    formData.append('autoDeleteAfterPrint', String(params.autoDeleteAfterPrint));
    formData.append('expirationHours', String(params.expirationHours));

    const data = await requestJson<{ success: boolean; accessKey: string; bundle: Bundle }>(
      '/api/bundles',
      {
        method: 'POST',
        body: formData,
      }
    );
    return { accessKey: data.accessKey, bundle: data.bundle };
  },

  async getMyBundles(): Promise<Bundle[]> {
    const data = await requestJson<{ success: boolean; bundles: Bundle[] }>('/api/bundles');
    return data.bundles;
  },

  async updateBundle(
    id: string,
    updates: { allowDownload?: boolean; autoDeleteAfterPrint?: boolean }
  ): Promise<Bundle> {
    const data = await requestJson<{ success: boolean; bundle: Bundle }>(`/api/bundles/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    });
    return data.bundle;
  },

  async deleteBundle(id: string): Promise<void> {
    await requestJson(`/api/bundles/${id}`, { method: 'DELETE' });
  },

  async getStoreBundle(key: string): Promise<Bundle> {
    const normalized = encodeURIComponent(key.trim().toUpperCase());
    const data = await requestJson<{ success: boolean; bundle: Bundle }>(`/api/store/${normalized}`);
    return data.bundle;
  },

  async markStorePrinted(key: string): Promise<{ wiped: boolean; bundle: Bundle }> {
    const normalized = encodeURIComponent(key.trim().toUpperCase());
    return requestJson<{ success: boolean; wiped: boolean; bundle: Bundle }>(
      `/api/store/${normalized}/printed`,
      { method: 'POST' }
    );
  },

  getStoreFileUrl(key: string, fileId: string, download = false): string {
    const normalized = encodeURIComponent(key.trim().toUpperCase());
    return `/api/store/${normalized}/files/${fileId}${download ? '?download=1' : ''}`;
  },

  getOwnerFileUrl(bundleId: string, fileId: string): string {
    return `/api/bundles/${bundleId}/files/${fileId}`;
  },
};
