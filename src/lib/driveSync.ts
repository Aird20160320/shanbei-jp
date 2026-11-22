import type { State } from '../types';
import { sanitize } from './storage';

const CLIENT_KEY = 'shanbei-jp-google-client-id';
const TOKEN_KEY = 'shanbei-jp-google-token';
const META_KEY = 'shanbei-jp-sync-meta';
const FILE_NAME = 'shanbei-jp-progress.json';
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';

export type SyncPayload = {
  version: 1;
  updatedAt: number;
  state: State;
};

export type SyncStatus = {
  connected: boolean;
  email: string | null;
  lastSyncAt: number | null;
  lastError: string | null;
  busy: boolean;
};

type TokenResponse = {
  access_token?: string;
  error?: string;
};

type TokenClient = {
  requestAccessToken: (override?: { prompt?: string }) => void;
};

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (response: TokenResponse) => void;
          }) => TokenClient;
          revoke: (token: string, done: () => void) => void;
        };
      };
    };
  }
}

let gisReady: Promise<void> | null = null;
let cachedFileId: string | null = null;
let pushTimer: number | null = null;
let listeners = new Set<(status: SyncStatus) => void>();
let status: SyncStatus = {
  connected: Boolean(typeof sessionStorage !== 'undefined' && sessionStorage.getItem(TOKEN_KEY)),
  email: null,
  lastSyncAt: null,
  lastError: null,
  busy: false,
};

function emit() {
  for (const listener of listeners) listener({ ...status });
}

function setStatus(patch: Partial<SyncStatus>) {
  status = { ...status, ...patch };
  emit();
}

function readMeta(): { lastSyncAt: number | null; updatedAt: number } | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { lastSyncAt?: number | null; updatedAt?: number };
    if (typeof parsed.updatedAt !== 'number') return null;
    return { lastSyncAt: typeof parsed.lastSyncAt === 'number' ? parsed.lastSyncAt : null, updatedAt: parsed.updatedAt };
  } catch {
    return null;
  }
}

function writeMeta(updatedAt: number, synced = true) {
  if (typeof localStorage === 'undefined') return;
  const lastSyncAt = synced ? Date.now() : readMeta()?.lastSyncAt ?? null;
  localStorage.setItem(META_KEY, JSON.stringify({ lastSyncAt, updatedAt }));
  if (synced) setStatus({ lastSyncAt: Date.now(), lastError: null });
}

status.lastSyncAt = readMeta()?.lastSyncAt ?? null;

export function subscribeSyncStatus(listener: (status: SyncStatus) => void): () => void {
  listeners.add(listener);
  listener({ ...status });
  return () => {
    listeners.delete(listener);
  };
}

export function getGoogleClientId(): string {
  if (typeof localStorage === 'undefined') return '';
  return localStorage.getItem(CLIENT_KEY)?.trim() ?? '';
}

export function setGoogleClientId(clientId: string): void {
  if (typeof localStorage === 'undefined') return;
  const value = clientId.trim();
  if (value) localStorage.setItem(CLIENT_KEY, value);
  else localStorage.removeItem(CLIENT_KEY);
}

function readToken(): string | null {
  if (typeof sessionStorage === 'undefined') return null;
  return sessionStorage.getItem(TOKEN_KEY);
}

function writeToken(token: string | null) {
  if (typeof sessionStorage === 'undefined') return;
  if (token) sessionStorage.setItem(TOKEN_KEY, token);
  else sessionStorage.removeItem(TOKEN_KEY);
}

function loadGis(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('当前环境不能连 Google'));
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gisReady) return gisReady;
  gisReady = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-shanbei-gsi]');
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('Google 登录脚本加载失败')));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.dataset.shanbeiGsi = '1';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Google 登录脚本加载失败'));
    document.head.appendChild(script);
  });
  return gisReady;
}

function requestToken(prompt: '' | 'consent'): Promise<string> {
  const clientId = getGoogleClientId();
  if (!clientId) return Promise.reject(new Error('先填 Google OAuth Client ID'));
  return loadGis().then(
    () =>
      new Promise((resolve, reject) => {
        if (!window.google?.accounts?.oauth2) {
          reject(new Error('Google 登录还没准备好'));
          return;
        }
        const client = window.google.accounts.oauth2.initTokenClient({
          client_id: clientId,
          scope: SCOPE,
          callback: (response) => {
            if (response.error || !response.access_token) {
              reject(new Error(response.error || '没有拿到授权'));
              return;
            }
            writeToken(response.access_token);
            setStatus({ connected: true, lastError: null });
            resolve(response.access_token);
          },
        });
        client.requestAccessToken({ prompt });
      }),
  );
}

async function ensureToken(interactive: boolean): Promise<string> {
  const existing = readToken();
  if (existing) return existing;
  return requestToken(interactive ? 'consent' : '');
}

async function driveFetch(path: string, init: RequestInit = {}, interactive = false): Promise<Response> {
  const token = await ensureToken(interactive);
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(`https://www.googleapis.com${path}`, { ...init, headers });
  if (response.status !== 401) return response;
  writeToken(null);
  setStatus({ connected: false });
  const retryToken = await requestToken(interactive ? 'consent' : '');
  headers.set('Authorization', `Bearer ${retryToken}`);
  return fetch(`https://www.googleapis.com${path}`, { ...init, headers });
}

function multipartBody(metadata: Record<string, unknown>, payload: SyncPayload): { body: Blob; contentType: string } {
  const boundary = `shanbei_${Math.random().toString(36).slice(2)}`;
  const chunks = [
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`,
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(payload)}\r\n`,
    `--${boundary}--\r\n`,
  ];
  return {
    body: new Blob(chunks, { type: `multipart/related; boundary=${boundary}` }),
    contentType: `multipart/related; boundary=${boundary}`,
  };
}

async function findFileId(interactive = false): Promise<string | null> {
  if (cachedFileId) return cachedFileId;
  const query = encodeURIComponent(`name='${FILE_NAME}' and trashed=false`);
  const response = await driveFetch(
    `/drive/v3/files?spaces=appDataFolder&q=${query}&fields=files(id,name)`,
    {},
    interactive,
  );
  if (!response.ok) throw new Error(`查找云端进度失败（${response.status}）`);
  const data = (await response.json()) as { files?: Array<{ id: string }> };
  cachedFileId = data.files?.[0]?.id ?? null;
  return cachedFileId;
}

async function downloadPayload(fileId: string, interactive = false): Promise<SyncPayload | null> {
  const response = await driveFetch(`/drive/v3/files/${fileId}?alt=media`, {}, interactive);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`下载云端进度失败（${response.status}）`);
  const data = (await response.json()) as Partial<SyncPayload>;
  if (data.version !== 1 || typeof data.updatedAt !== 'number' || !data.state) return null;
  return {
    version: 1,
    updatedAt: data.updatedAt,
    state: sanitize(data.state, Date.now()),
  };
}

async function uploadPayload(payload: SyncPayload, interactive = false): Promise<void> {
  const fileId = await findFileId(interactive);
  const metadata = fileId ? { name: FILE_NAME } : { name: FILE_NAME, parents: ['appDataFolder'] };
  const { body, contentType } = multipartBody(metadata, payload);
  const path = fileId
    ? `/upload/drive/v3/files/${fileId}?uploadType=multipart`
    : '/upload/drive/v3/files?uploadType=multipart';
  const response = await driveFetch(
    path,
    {
      method: fileId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': contentType },
      body,
    },
    interactive,
  );
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`上传云端进度失败（${response.status}${detail ? `: ${detail.slice(0, 120)}` : ''}）`);
  }
  const data = (await response.json()) as { id?: string };
  if (data.id) cachedFileId = data.id;
  writeMeta(payload.updatedAt, true);
}

export async function connectGoogleDrive(): Promise<void> {
  setStatus({ busy: true, lastError: null });
  try {
    await requestToken('consent');
    const about = await driveFetch('/drive/v3/about?fields=user(emailAddress,displayName)', {}, true);
    if (about.ok) {
      const data = (await about.json()) as { user?: { emailAddress?: string; displayName?: string } };
      setStatus({
        connected: true,
        email: data.user?.emailAddress || data.user?.displayName || '已连接',
        busy: false,
      });
    } else {
      setStatus({ connected: true, email: '已连接', busy: false });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : '连接失败';
    setStatus({ connected: false, email: null, busy: false, lastError: message });
    throw error;
  }
}

export async function disconnectGoogleDrive(): Promise<void> {
  const token = readToken();
  writeToken(null);
  cachedFileId = null;
  if (token && window.google?.accounts?.oauth2) {
    await new Promise<void>((resolve) => {
      window.google!.accounts.oauth2.revoke(token, () => resolve());
    });
  }
  setStatus({ connected: false, email: null, lastError: null, busy: false });
}

export function readLocalUpdatedAt(): number {
  return readMeta()?.updatedAt ?? 0;
}

export function touchLocalUpdatedAt(updatedAt = Date.now()): number {
  writeMeta(updatedAt, false);
  return updatedAt;
}

export async function pullCloudState(localUpdatedAt: number): Promise<SyncPayload | null> {
  if (!getGoogleClientId()) return null;
  setStatus({ busy: true, lastError: null });
  try {
    if (!readToken()) {
      try {
        await requestToken('');
      } catch {
        setStatus({ busy: false, connected: false });
        return null;
      }
    }
    const fileId = await findFileId(false);
    if (!fileId) {
      setStatus({ busy: false, connected: true });
      return null;
    }
    const remote = await downloadPayload(fileId, false);
    setStatus({ busy: false, connected: true });
    if (!remote) return null;
    if (remote.updatedAt <= localUpdatedAt) {
      writeMeta(Math.max(remote.updatedAt, localUpdatedAt), true);
      return null;
    }
    writeMeta(remote.updatedAt, true);
    return remote;
  } catch (error) {
    const message = error instanceof Error ? error.message : '同步失败';
    setStatus({ busy: false, lastError: message });
    return null;
  }
}

export async function pushCloudState(state: State, updatedAt = Date.now()): Promise<void> {
  if (!getGoogleClientId() || !readToken()) return;
  setStatus({ busy: true, lastError: null });
  try {
    await uploadPayload({ version: 1, updatedAt, state }, false);
    setStatus({ busy: false, connected: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : '上传失败';
    setStatus({ busy: false, lastError: message });
  }
}

export function schedulePushCloudState(state: State): void {
  if (!getGoogleClientId() || !readToken()) return;
  if (pushTimer) window.clearTimeout(pushTimer);
  const updatedAt = touchLocalUpdatedAt();
  pushTimer = window.setTimeout(() => {
    void pushCloudState(state, updatedAt);
  }, 1200);
}

export async function syncNow(state: State): Promise<{ action: 'pulled' | 'pushed' | 'same'; state?: State }> {
  setStatus({ busy: true, lastError: null });
  try {
    await ensureToken(true);
    const localUpdatedAt = readLocalUpdatedAt() || Date.now();
    const fileId = await findFileId(true);
    if (!fileId) {
      const updatedAt = Date.now();
      await uploadPayload({ version: 1, updatedAt, state }, true);
      setStatus({ busy: false, connected: true });
      return { action: 'pushed' };
    }
    const remote = await downloadPayload(fileId, true);
    if (!remote || remote.updatedAt < localUpdatedAt) {
      await uploadPayload({ version: 1, updatedAt: Date.now(), state }, true);
      setStatus({ busy: false, connected: true });
      return { action: 'pushed' };
    }
    if (remote.updatedAt > localUpdatedAt) {
      writeMeta(remote.updatedAt, true);
      setStatus({ busy: false, connected: true });
      return { action: 'pulled', state: remote.state };
    }
    writeMeta(localUpdatedAt, true);
    setStatus({ busy: false, connected: true });
    return { action: 'same' };
  } catch (error) {
    const message = error instanceof Error ? error.message : '同步失败';
    setStatus({ busy: false, lastError: message });
    throw error;
  }
}
