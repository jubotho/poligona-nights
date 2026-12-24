import type { ColourName } from '../data/policeRadio';

/** The colour a person would call a paint (`#rrggbb`) at a glance: its hue, and how pale or dark it is. */
export function colourName(hex: string): ColourName {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255,
    g = ((n >> 8) & 255) / 255,
    b = (n & 255) / 255;
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    span = max - min;
  const light = (max + min) / 2;
  const h = span === 0 ? 0 : max === r ? (((g - b) / span) % 6 + 6) % 6 : max === g ? (b - r) / span + 2 : (r - g) / span + 4;
  const hue = h * 60;
  // how strong the colour is to the eye: a dark or a pale paint shows little of it
  if (max < 0.17) return 'black';
  if (span < 0.075 || (light > 0.85 && span < 0.16)) return light > 0.82 ? 'white' : light > 0.6 ? 'silver' : light > 0.2 ? 'grey' : 'black';
  if (hue < 18 || hue >= 345) return light < 0.4 && max < 0.62 ? (span < 0.2 ? 'brown' : 'darkred') : 'red';
  if (hue < 45) return max < 0.62 ? 'brown' : span < (hue < 30 ? 0.4 : 0.55) ? 'beige' : 'orange';
  if (hue < 70) return light > 0.72 && span < 0.4 ? 'beige' : 'yellow';
  if (hue < 170) return 'green';
  if (hue < 255) return max < 0.42 ? 'darkblue' : light > 0.62 || (hue < 215 && max > 0.75) ? 'lightblue' : 'blue';
  if (hue < 300) return 'purple';
  return 'pink';
}
