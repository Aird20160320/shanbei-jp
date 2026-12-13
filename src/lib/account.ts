import type { State } from '../types';
import { sanitize } from './storage';

export type AccountState = {
  version: 1;
  updatedAt: number;
  state: State;
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: 'include',
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || '没能连上账号服务');
  }
  return data;
}

export async function fetchAccount(): Promise<string | null> {
  try {
    const data = await request<{ username: string | null }>('/api/me');
    return data.username ?? null;
  } catch {
    return null;
  }
}

export async function registerAccount(username: string, password: string): Promise<string> {
  const data = await request<{ username: string }>('/api/register', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  return data.username;
}

export async function loginAccount(username: string, password: string): Promise<string> {
  const data = await request<{ username: string }>('/api/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  return data.username;
}

export async function logoutAccount(): Promise<void> {
  await request('/api/logout', { method: 'POST', body: '{}' });
}

export async function fetchAccountState(): Promise<AccountState | null> {
  const data = await request<{ version: number; updatedAt: number; state: unknown }>('/api/state');
  if (!data.state || data.version !== 1) return null;
  return { version: 1, updatedAt: data.updatedAt, state: sanitize(data.state) };
}

export async function pushAccountState(state: State, updatedAt: number): Promise<void> {
  await request('/api/state', {
    method: 'PUT',
    body: JSON.stringify({ version: 1, updatedAt, state }),
  });
}

let pushTimer: number | null = null;

export function scheduleAccountPush(state: State): void {
  if (pushTimer) window.clearTimeout(pushTimer);
  const updatedAt = Date.now();
  pushTimer = window.setTimeout(() => {
    void pushAccountState(state, updatedAt).catch(() => undefined);
  }, 800);
}
