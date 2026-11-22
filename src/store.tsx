import { createContext, useContext, useEffect, useReducer, type ReactNode } from 'react';
import { pullCloudState, readLocalUpdatedAt, schedulePushCloudState } from './lib/driveSync';
import { reducer, type Action } from './lib/reducer';
import { loadState, saveState } from './lib/storage';
import type { State } from './types';

const StoreContext = createContext<{ state: State; dispatch: (action: Action) => void } | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, () => loadState());

  useEffect(() => {
    saveState(state);
    schedulePushCloudState(state);
  }, [state]);

  useEffect(() => {
    dispatch({ type: 'tick', now: Date.now() });
    let cancelled = false;
    void (async () => {
      const remote = await pullCloudState(readLocalUpdatedAt());
      if (cancelled || !remote) return;
      dispatch({ type: 'replace', state: remote.state, now: Date.now() });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return <StoreContext.Provider value={{ state, dispatch }}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const context = useContext(StoreContext);
  if (!context) throw new Error('学习状态还没有准备好');
  return context;
}
