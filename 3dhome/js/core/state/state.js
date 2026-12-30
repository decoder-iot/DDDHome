import { layoutState } from './layout-state.js';
import { floorState } from './floor-state.js';
import { deviceState } from './device-records.js';
import { editorState } from './editor-state.js';
import { selectionState } from './selection-state.js';
import { viewState } from './view-state.js';
import { connectionState } from './connection-state.js';

// Transitional flat interface for snapshot / multi-domain transactions.
// Every property has exactly one owner. No copying or dual writes.
export const state = {};
for (const slice of [layoutState, floorState, deviceState, editorState, selectionState, viewState, connectionState]) {
  for (const key of Object.keys(slice)) {
    Object.defineProperty(state, key, {
      enumerable: true,
      get: () => slice[key],
      set: value => { slice[key] = value; },
    });
  }
}

export function nextId(prefix) {
  return `${prefix}-${layoutState.idSeq++}`;
}

export function nextFloorId() {
  return `floor-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function defaultFloorName() {
  return `${floorState.floorsStore.length + 1}F`;
}

export function bumpIdSeqFromLists(...lists) {
  let maxN = layoutState.idSeq;
  for (const list of lists) {
    for (const item of list) {
      const id = typeof item === "string" ? item : item?.id;
      const m = String(id || "").match(/(\d+)$/);
      if (m) maxN = Math.max(maxN, Number(m[1]) + 1);
    }
  }
  layoutState.idSeq = maxN;
}
