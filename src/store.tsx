import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useReducer } from 'react';
import {
  fetchAccount,
  fetchAccountState,
  loginAccount,
  logoutAccount,
  pushAccountState,
  registerAccount,
  scheduleAccountPush,
} from './lib/account';
import { reducer, type Action } from './lib/reducer';
import { loadState, readLocalUpdatedAt, saveState, touchLocalUpdatedAt } from './lib/storage';
import type { State } from './types';

const StoreContext = createContext<{ state: State; dispatch: (action: Action) => void } | null>(null);

type AccountApi = {
  username: string | null;
  busy: boolean;
  login: (username: string, password: string) => Promise<void>;
  register: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AccountContext = createContext<AccountApi | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, () => loadState());
  const [username, setUsername] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [busy, setBusy] = useState(false);
  const stateRef = useRef(state);
  const skipSave = useRef(true);
  stateRef.current = state;

  useEffect(() => {
    saveState(state);
    if (skipSave.current) {
      skipSave.current = false;
      return;
    }
    touchLocalUpdatedAt();
    if (hydrated && username) scheduleAccountPush(state);
  }, [state, hydrated, username]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const name = await fetchAccount();
      if (cancelled) return;
      if (name) {
        const remote = await fetchAccountState().catch(() => null);
        const seen = readLocalUpdatedAt();
        if (!cancelled && remote && remote.updatedAt > seen) {
          dispatch({ type: 'replace', state: remote.state, now: Date.now() });
        }
        if (!cancelled) setUsername(name);
      }
      if (!cancelled) {
        setHydrated(true);
        dispatch({ type: 'tick', now: Date.now() });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function adopt(name: string) {
    const remote = await fetchAccountState().catch(() => null);
    const seen = readLocalUpdatedAt();
    if (remote && remote.updatedAt > seen) {
      dispatch({ type: 'replace', state: remote.state, now: Date.now() });
    } else {
      await pushAccountState(stateRef.current, Date.now());
    }
    setUsername(name);
    setHydrated(true);
  }

  const account: AccountApi = {
    username,
    busy,
    login: async (name, password) => {
      setBusy(true);
      try {
        await adopt(await loginAccount(name, password));
      } finally {
        setBusy(false);
      }
    },
    register: async (name, password) => {
      setBusy(true);
      try {
        await adopt(await registerAccount(name, password));
      } finally {
        setBusy(false);
      }
    },
    logout: async () => {
      setBusy(true);
      try {
        await logoutAccount();
        setUsername(null);
      } finally {
        setBusy(false);
      }
    },
  };

  return (
    <StoreContext.Provider value={{ state, dispatch }}>
      <AccountContext.Provider value={account}>{children}</AccountContext.Provider>
    </StoreContext.Provider>
  );
}

export function useStore() {
  const context = useContext(StoreContext);
  if (!context) throw new Error('学习状态还没有准备好');
  return context;
}

export function useAccount() {
  const context = useContext(AccountContext);
  if (!context) throw new Error('账号还没有准备好');
  return context;
}
