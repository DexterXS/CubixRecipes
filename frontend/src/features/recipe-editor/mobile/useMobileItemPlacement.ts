import { useCallback, useEffect, useReducer, useRef } from 'react';

import type { MobileCraftsTab } from './MobileCraftsNavigation';

export type MobileItemSource = 'nei' | 'favorites' | 'craft' | 'other';

export type MobilePlacementEventType =
  | 'PICK_FROM_NEI'
  | 'PICK_FROM_FAVORITES'
  | 'PICK_FROM_GRID'
  | 'PLACE_ITEM'
  | 'RELEASE_ON_BACKGROUND'
  | 'RELEASE_BY_BUTTON'
  | 'DISMISS_PANEL'
  | 'OPEN_OTHER_PANEL'
  | 'CHANGE_SERVER'
  | 'LOAD_RECIPE'
  | 'CHANGE_WORKSPACE'
  | 'CANCEL_SESSION'
  | 'PICK_FROM_OTHER';

export interface MobilePlacementSignal {
  id: number;
  type: MobilePlacementEventType;
  source?: MobileItemSource;
  raw?: string | null;
  reason?: string;
  scopeKey?: string;
}

export interface MobilePlacementSession {
  source: 'nei' | 'favorites';
  selectedRaw: string;
  previousTab: Exclude<MobileCraftsTab, 'craft'>;
  scopeKey: string;
  revision: number;
}

interface MobilePlacementState {
  session: MobilePlacementSession | null;
  pendingReturn: MobilePlacementSession | null;
}

type MobilePlacementAction =
  | { type: 'PICK'; session: MobilePlacementSession }
  | { type: 'RELEASE' }
  | { type: 'CANCEL' }
  | { type: 'CONSUME_RETURN' };

const EMPTY_STATE: MobilePlacementState = { session: null, pendingReturn: null };

function placementReducer(state: MobilePlacementState, action: MobilePlacementAction): MobilePlacementState {
  switch (action.type) {
    case 'PICK':
      return { session: action.session, pendingReturn: null };
    case 'RELEASE':
      return state.session
        ? { session: state.session, pendingReturn: state.session }
        : EMPTY_STATE;
    case 'CONSUME_RETURN':
      return { session: null, pendingReturn: null };
    case 'CANCEL':
      return EMPTY_STATE;
    default:
      return state;
  }
}

interface UseMobileItemPlacementOptions {
  signal?: MobilePlacementSignal | null;
  signals?: readonly MobilePlacementSignal[];
  scopeKey: string;
  activeTab: MobileCraftsTab;
  setActiveTab: (tab: MobileCraftsTab) => void;
}

export function useMobileItemPlacement({
  signal,
  signals,
  scopeKey,
  activeTab,
  setActiveTab
}: UseMobileItemPlacementOptions) {
  const [state, dispatch] = useReducer(placementReducer, EMPTY_STATE);
  const initialSignalIdRef = useRef<number | null>(null);
  if (initialSignalIdRef.current === null) {
    initialSignalIdRef.current = signals?.reduce((maximum, nextSignal) => Math.max(maximum, nextSignal.id), 0) ?? 0;
  }
  const lastSignalIdRef = useRef(initialSignalIdRef.current);
  const scopeRef = useRef(scopeKey);
  const handledReturnRevisionRef = useRef<number | null>(null);

  const cancelSession = useCallback(() => {
    handledReturnRevisionRef.current = null;
    dispatch({ type: 'CANCEL' });
  }, []);

  useEffect(() => {
    if (scopeRef.current === scopeKey) return;
    scopeRef.current = scopeKey;
    cancelSession();
  }, [cancelSession, scopeKey]);

  useEffect(() => {
    const eventStream = signals ?? (signal ? [signal] : []);
    const pendingSignals = eventStream
      .filter((nextSignal) => nextSignal.id > lastSignalIdRef.current)
      .sort((left, right) => left.id - right.id);
    if (!pendingSignals.length) return;

    for (const nextSignal of pendingSignals) {
      lastSignalIdRef.current = nextSignal.id;
      if (nextSignal.scopeKey && nextSignal.scopeKey !== scopeKey) continue;

      if (nextSignal.type === 'PICK_FROM_NEI' || nextSignal.type === 'PICK_FROM_FAVORITES') {
        const source = nextSignal.type === 'PICK_FROM_NEI' ? 'nei' : 'favorites';
        if (!nextSignal.raw) {
          cancelSession();
          continue;
        }
        const previousTab = source as Exclude<MobileCraftsTab, 'craft'>;
        const session: MobilePlacementSession = {
          source,
          selectedRaw: nextSignal.raw,
          previousTab,
          scopeKey,
          revision: nextSignal.id
        };
        dispatch({ type: 'PICK', session });
        handledReturnRevisionRef.current = null;
        setActiveTab('craft');
        continue;
      }

      if (nextSignal.type === 'RELEASE_ON_BACKGROUND' || nextSignal.type === 'RELEASE_BY_BUTTON') {
        dispatch({ type: 'RELEASE' });
        continue;
      }

      if (
        nextSignal.type === 'OPEN_OTHER_PANEL'
        || nextSignal.type === 'DISMISS_PANEL'
        || nextSignal.type === 'CHANGE_SERVER'
        || nextSignal.type === 'LOAD_RECIPE'
        || nextSignal.type === 'CHANGE_WORKSPACE'
        || nextSignal.type === 'CANCEL_SESSION'
        || nextSignal.type === 'PICK_FROM_GRID'
        || nextSignal.type === 'PICK_FROM_OTHER'
      ) {
        cancelSession();
      }
    }
  }, [cancelSession, scopeKey, setActiveTab, signal, signals]);

  useEffect(() => {
    const pending = state.pendingReturn;
    if (!pending) return;
    if (
      pending.scopeKey !== scopeKey
      || (activeTab !== 'craft' && activeTab !== pending.previousTab)
    ) {
      cancelSession();
      return;
    }
    if (handledReturnRevisionRef.current === pending.revision) return;
    handledReturnRevisionRef.current = pending.revision;
    setActiveTab(pending.previousTab);
    dispatch({ type: 'CONSUME_RETURN' });
  }, [activeTab, cancelSession, scopeKey, setActiveTab, state.pendingReturn]);

  useEffect(() => () => {
    dispatch({ type: 'CANCEL' });
  }, []);

  return {
    hasSession: Boolean(state.session),
    cancelSession
  };
}
