import { normalizeModelPalette } from "../../domain/layout/model-palette.js";

export const layoutState = {
  idSeq: 1,
  zones: [],
  floorBounds: null,
  floorHeight: undefined,
  sceneTags: [],
  modelPalette: normalizeModelPalette(),
};
