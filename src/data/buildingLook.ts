import type { Building } from '../world/OsmParser';
/**
 * GENERIC BUILDING LOOK — the colours and window grids for buildings that have no
 * entry in `buildings.ts`, by OpenStreetMap building kind. Both views pick from
 * these lists with the building's seed, so a block looks the same in 2D and 3D.
 */
export const WALLS: Record<Building['kind'], string[]> = {
  residential: ['#d9ceb5', '#cfc6b4', '#dac3a8', '#c9c5bc', '#d7b999', '#c2cacc', '#d4bfae'],
  office: ['#7f97ab', '#8ea4b3', '#6c8799', '#a3b3bd', '#788c9c'],
  retail: ['#cbc3b6', '#bcab99', '#d3cdc2'],
  industrial: ['#9aa0a3', '#a49b8d', '#8d9089', '#a8a39a'],
  civic: ['#dccba9', '#d5c7b0'],
  house: ['#e4d8c1', '#dac8af', '#e0d2c4'],
  utility: ['#8d8b85', '#99948a'],
  canopy: ['#e6e4de'],
  generic: ['#c5bdae', '#b3ada2', '#cdbfa6', '#a9adb0'],
};
export const ROOFS: Record<Building['kind'], string[]> = {
  residential: ['#5d6067', '#6a665f', '#73767c', '#807a70'],
  office: ['#5f646c', '#4f545c', '#6b7078'],
  retail: ['#aba89f', '#9d9a92', '#b4b0a6'],
  industrial: ['#7c8893', '#8b7262', '#6f7a84', '#8a8d8f'],
  civic: ['#9c4f38', '#857f76'],
  house: ['#a4553a', '#8f4a35', '#7c5a48', '#9a5f44'],
  utility: ['#5c5e62', '#6b6964'],
  canopy: ['#ecebe6', '#e4e2da', '#f1efe8'],
  generic: ['#74777c', '#84807a', '#666a70', '#8c8478'],
};

/** Window grid per building kind: pane pitch (m), band thickness and pier width as fractions. */
export const WINDOW_STYLE: Record<string, { pitch: number; band: number; pier: number }> = {
  residential: { pitch: 2.9, band: 0.46, pier: 0.46 },
  house: { pitch: 3.2, band: 0.4, pier: 0.55 },
  office: { pitch: 2.4, band: 0.7, pier: 0.12 },
  retail: { pitch: 5.5, band: 0.5, pier: 0.3 },
  industrial: { pitch: 7, band: 0.26, pier: 0.5 },
  civic: { pitch: 3.2, band: 0.5, pier: 0.4 },
  generic: { pitch: 3.2, band: 0.44, pier: 0.46 },
};
