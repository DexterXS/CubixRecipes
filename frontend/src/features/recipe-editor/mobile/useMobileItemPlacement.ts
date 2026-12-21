import { useCallback, useEffect, useReducer, useRef } from 'react';

import type { MobileCraftsTab } from './MobileCraftsNavigation';
import type { MobileCraftsSheetSize } from './MobileCraftsSheet';

export type MobileItemSource = 'nei' | 'favorites' | 'craft' | 'other';

export type MobilePanelBehavior = 'auto' | 'persistent' | 'single';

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
  previousSheetSize: MobileCraftsSheetSize;
  previousTab: Exclude<MobileCraftsTab, 'craft'>;
  scopeKey: string;
  revision: number;
}

interface MobilePlacementState {
  session: MobilePlacementSession | null;
  pendingReturn: MobilePlacementSession | null;
}

type MobilePlacementAction =
  | { type: 'PICK'; session: MobilePlacementSession; behavior: MobilePanelBehavior }
  | { type: 'RELEASE'; behavior: MobilePanelBehavior }
  | { type: 'CANCEL' }
  | { type: 'CONSUME_RETURN' };

const EMPTY_STATE: MobilePlacementState = { session: null, pendingReturn: null };

function placementReducer(state: MobilePlacementState, action: MobilePlacementAction): MobilePlacementState {
  switch (action.type) {
    case 'PICK':
      return action.behavior === 'auto'
        ? { session: action.session, pendingReturn: null }
        : EMPTY_STATE;
    case 'RELEASE':
      return action.behavior === 'auto' && state.session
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

const MOBILE_PANEL_BEHAVIOR_STORAGE_PREFIX = 'cubixrecipes:mobile-item-panel-behavior:v1';

export function mobilePanelBehaviorStorageKey(userEmail: string | null | undefined, serverId: string | null | undefined): string {
  const user = encodeURIComponent(userEmail?.trim().toLowerCase() || 'anonymous');
  const server = encodeURIComponent(serverId || 'none');
  return `${MOBILE_PANEL_BEHAVIOR_STORAGE_PREFIX}:${user}:${server}`;
}

export function loadMobilePanelBehavior(userEmail: string | null | undefined, serverId: string | null | undefined): MobilePanelBehavior {
  if (typeof window === 'undefined') return 'auto';
  try {
    const value = window.localStorage.getItem(mobilePanelBehaviorStorageKey(userEmail, serverId));
    return value === 'auto' || value === 'persistent' || value === 'single' ? value : 'auto';
  } catch {
    return 'auto';
  }
}

export function saveMobilePanelBehavior(userEmail: string | null | undefined, serverId: string | null | undefined, behavior: MobilePanelBehavior): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(mobilePanelBehaviorStorageKey(userEmail, serverId), behavior);
  } catch {
    // User preferences are best effort when storage is unavailable or restricted.
  }
}

interface UseMobileItemPlacementOptions {
  behavior: MobilePanelBehavior;
  signal?: MobilePlacementSignal | null;
  signals?: readonly MobilePlacementSignal[];
  scopeKey: string;
  activeTab: MobileCraftsTab;
  sheetSizes: Record<Exclude<MobileCraftsTab, 'craft'>, MobileCraftsSheetSize>;
  setActiveTab: (tab: MobileCraftsTab) => void;
  setSheetSize: (tab: Exclude<MobileCraftsTab, 'craft'>, size: MobileCraftsSheetSize) => void;
}

export function useMobileItemPlacement({
  behavior,
  signal,
  signals,
  scopeKey,
  activeTab,
  sheetSizes,
  setActiveTab,
  setSheetSize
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
    // A preference change is an explicit mode transition. It must not leave a
    // return request from the previous mode waiting in the reducer.
    cancelSession();
  }, [behavior, cancelSession]);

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
          previousSheetSize: sheetSizes[previousTab],
          previousTab,
          scopeKey,
          revision: nextSignal.id
        };
        dispatch({ type: 'PICK', session, behavior });
        handledReturnRevisionRef.current = null;
        if (behavior === 'auto' || behavior === 'single') {
          setActiveTab('craft');
        }
        continue;
      }

      if (nextSignal.type === 'RELEASE_ON_BACKGROUND' || nextSignal.type === 'RELEASE_BY_BUTTON') {
        dispatch({ type: 'RELEASE', behavior });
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
  }, [behavior, cancelSession, scopeKey, setActiveTab, sheetSizes, signal, signals]);

  useEffect(() => {
    const pending = state.pendingReturn;
    if (!pending) return;
    if (
      pending.scopeKey !== scopeKey
      || behavior !== 'auto'
      || (activeTab !== 'craft' && activeTab !== pending.previousTab)
    ) {
      cancelSession();
      return;
    }
    if (handledReturnRevisionRef.current === pending.revision) return;
    handledReturnRevisionRef.current = pending.revision;
    setSheetSize(pending.previousTab, pending.previousSheetSize);
    setActiveTab(pending.previousTab);
    dispatch({ type: 'CONSUME_RETURN' });
  }, [activeTab, behavior, cancelSession, scopeKey, setActiveTab, setSheetSize, state.pendingReturn]);

  useEffect(() => () => {
    dispatch({ type: 'CANCEL' });
  }, []);

  return {
    hasSession: Boolean(state.session),
    cancelSession
  };
}
