import type { FlowerSpecies } from '../types/game';

/**
 * Handcrafted botanical SVG illustrations for every species & hybrid cultivar,
 * plus antique-gold line icons for HUD & tools (zero raw emoji clutter).
 */
export function renderFlowerSvg(species: FlowerSpecies, size = 44, overridePrimary?: string): string {
  const c1 = overridePrimary ?? species.primaryColor;
  const c2 = species.secondaryColor;
  const leaf = species.foliageColor;

  let petals = '';
  switch (species.silhouette) {
    case 'hydrangea':
      petals = `
        <path d="M22 39 L22 25" stroke="${leaf}" stroke-width="2.6" stroke-linecap="round"/>
        <ellipse cx="14" cy="31" rx="6" ry="3.4" transform="rotate(-24 14 31)" fill="${leaf}"/>
        <ellipse cx="30" cy="31" rx="6" ry="3.4" transform="rotate(24 30 31)" fill="${leaf}"/>
        <circle cx="22" cy="18" r="10.5" fill="${c1}" opacity="0.28"/>
        <circle cx="16" cy="16" r="4.6" fill="${c1}"/>
        <circle cx="28" cy="16" r="4.6" fill="${c2}"/>
        <circle cx="22" cy="11.5" r="4.8" fill="${c2}"/>
        <circle cx="15" cy="22" r="4.5" fill="${c2}"/>
        <circle cx="29" cy="22" r="4.5" fill="${c1}"/>
        <circle cx="22" cy="18.5" r="5" fill="${c1}"/>
        <circle cx="22" cy="18.5" r="1.4" fill="#fff8e8"/>
      `;
      break;
    case 'rose':
      petals = `
        <path d="M22 40 L22 25" stroke="${leaf}" stroke-width="2.4" stroke-linecap="round"/>
        <ellipse cx="15" cy="32" rx="5.5" ry="3" transform="rotate(-30 15 32)" fill="${leaf}"/>
        <ellipse cx="29" cy="32" rx="5.5" ry="3" transform="rotate(30 29 32)" fill="${leaf}"/>
        <circle cx="22" cy="17" r="10" fill="${c1}"/>
        <path d="M14 16 C14 10, 30 10, 30 16 C30 23, 14 23, 14 16Z" fill="${c2}" opacity="0.65"/>
        <path d="M16.5 16.5 C16.5 12, 27.5 12, 27.5 16.5 C27.5 21, 16.5 21, 16.5 16.5Z" fill="${c1}"/>
        <path d="M19 16.5 C19 14, 25 14, 25 16.5 C25 19, 19 19, 19 16.5Z" fill="${c2}"/>
      `;
      break;
    case 'lavender':
      petals = `
        <path d="M16 40 L14 15 M22 40 L22 10 M28 40 L30 16" stroke="${leaf}" stroke-width="1.8" stroke-linecap="round"/>
        <ellipse cx="14" cy="16" rx="2.6" ry="6.2" fill="${c1}"/>
        <ellipse cx="22" cy="12.5" rx="3" ry="7.4" fill="${c2}"/>
        <ellipse cx="22" cy="14" rx="2.3" ry="5.5" fill="${c1}"/>
        <ellipse cx="30" cy="17" rx="2.6" ry="6" fill="${c1}"/>
        <ellipse cx="18" cy="33" rx="3.2" ry="1.8" transform="rotate(-40 18 33)" fill="${leaf}"/>
        <ellipse cx="26" cy="33" rx="3.2" ry="1.8" transform="rotate(40 26 33)" fill="${leaf}"/>
      `;
      break;
    case 'sunflower':
      petals = `
        <path d="M22 41 L22 24" stroke="${leaf}" stroke-width="2.6" stroke-linecap="round"/>
        <ellipse cx="15" cy="33" rx="5.5" ry="3.2" transform="rotate(-25 15 33)" fill="${leaf}"/>
        ${Array.from({ length: 10 })
          .map((_, i) => {
            const deg = i * 36;
            return `<ellipse cx="22" cy="9" rx="2.8" ry="6.2" fill="${c1}" transform="rotate(${deg} 22 18)"/>`;
          })
          .join('')}
        <circle cx="22" cy="18" r="5.6" fill="${c2}"/>
        <circle cx="22" cy="18" r="3.4" fill="#4b2912" opacity="0.6"/>
      `;
      break;
    case 'tulip':
      petals = `
        <path d="M22 40 L22 24" stroke="${leaf}" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M22 39 C14 36, 11 28, 13 21 C16 26, 19 32, 22 36 Z" fill="${leaf}"/>
        <path d="M22 39 C30 36, 33 28, 31 21 C28 26, 25 32, 22 36 Z" fill="${leaf}"/>
        <path d="M13 15 C13 24, 17 27, 22 27 C27 27, 31 24, 31 15 L27 10 L22 15 L17 10 Z" fill="${c1}"/>
        <path d="M17 12 C18 22, 20 26, 22 26 C24 26, 26 22, 27 12 L22 8 Z" fill="${c2}" opacity="0.72"/>
      `;
      break;
    case 'cosmos':
      petals = `
        <path d="M22 40 L22 22" stroke="${leaf}" stroke-width="2" stroke-linecap="round"/>
        ${Array.from({ length: 8 })
          .map((_, i) => {
            const deg = i * 45;
            return `<ellipse cx="22" cy="9.5" rx="3.1" ry="6.6" fill="${c1}" opacity="0.92" transform="rotate(${deg} 22 18)"/>`;
          })
          .join('')}
        <circle cx="22" cy="18" r="4.2" fill="${c2}"/>
      `;
      break;
    case 'anemone':
      petals = `
        <path d="M22 40 L22 23" stroke="${leaf}" stroke-width="2.2" stroke-linecap="round"/>
        ${Array.from({ length: 6 })
          .map((_, i) => {
            const deg = i * 60;
            return `<circle cx="22" cy="11.5" r="5.4" fill="${c1}" transform="rotate(${deg} 22 18)"/>`;
          })
          .join('')}
        <circle cx="22" cy="18" r="5" fill="${c2}"/>
        <circle cx="22" cy="18" r="2.2" fill="#59648a"/>
      `;
      break;
    case 'lilyOfValley':
      petals = `
        <path d="M14 40 C10 28, 12 16, 19 10 C18 20, 17 30, 18 40 Z" fill="${leaf}"/>
        <path d="M19 39 C19 23, 21 12, 31 11" fill="none" stroke="${leaf}" stroke-width="2" stroke-linecap="round"/>
        <circle cx="24" cy="17" r="3.4" fill="${c1}"/>
        <circle cx="28" cy="22" r="3.2" fill="${c1}"/>
        <circle cx="31" cy="15.5" r="2.8" fill="${c2}"/>
      `;
      break;
  }

  return `<svg width="${size}" height="${size}" viewBox="0 0 44 44" fill="none" xmlns="http://www.w3.org/2000/svg" class="flower-svg">${petals}</svg>`;
}

export const UI_ICONS: Record<string, string> = {
  logo: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 21V9"/><path d="M12 13C8 13 5 10 5 6c4 0 7 3 7 7Z"/><path d="M12 11c4 0 7-3 7-7-4 0-7 3-7 7Z"/><circle cx="12" cy="6" r="2"/></svg>`,
  plant: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 21v-9"/><path d="M12 12c-4.5 0-7-2.8-7-7 4.2 0 7 2.5 7 7Z"/><path d="M12 15c4.5 0 7-2.8 7-7-4.2 0-7 2.5-7 7Z"/></svg>`,
  build: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/><path d="M9.5 20v-6h5v6"/></svg>`,
  breed: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M7 3c0 5 10 5 10 10s-10 5-10 8"/><path d="M17 3c0 5-10 5-10 10s10 5 10 8"/><path d="M8.5 7h7M8.5 17h7"/></svg>`,
  florist: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8.5" r="3"/><circle cx="8" cy="11" r="2.6"/><circle cx="16" cy="11" r="2.6"/><path d="M8 14l4 7 4-7"/></svg>`,
  warehouse: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 8l8-4 8 4v9l-8 4-8-4V8Z"/><path d="M4 8l8 4 8-4M12 12v9"/></svg>`,
  till: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M15 4l5 5-9 9H6v-5l9-9Z"/><path d="M4 21h16"/></svg>`,
  sow: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><ellipse cx="8" cy="10" rx="2.5" ry="4" transform="rotate(-25 8 10)"/><ellipse cx="16" cy="9" rx="2.5" ry="4" transform="rotate(25 16 9)"/><ellipse cx="12" cy="16" rx="2.5" ry="4"/></svg>`,
  water: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3.5C12 3.5 6 10.5 6 14.5a6 6 0 0 0 12 0C18 10.5 12 3.5 12 3.5Z"/></svg>`,
  fertilize: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M7 8h10l1 12H6L7 8Z"/><path d="M9 8V5h6v3"/><path d="M12 12v5M9.5 14.5h5"/></svg>`,
  prune: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="7" cy="17" r="2.5"/><circle cx="17" cy="17" r="2.5"/><path d="M8.5 15L17 5M15.5 15L7 5"/></svg>`,
  harvest: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 11h14l-1.5 8h-11L5 11Z"/><path d="M8 11c0-3.5 1.8-6 4-6s4 2.5 4 6"/></svg>`,
  transplant: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3v18M3 12h18"/><path d="M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/></svg>`,
  boxSelect: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="4" width="16" height="16" rx="2" stroke-dasharray="3 2.5"/><path d="M9 12h6M12 9v6"/></svg>`,
  map: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2V6Z"/><path d="M9 4v14M15 6v14"/></svg>`,
  journal: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 4h11a3 3 0 0 1 3 3v13H7a2 2 0 0 1-2-2V4Z"/><path d="M9 9h6M9 13h4"/></svg>`,
  shop: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 9l1.5-5h13L20 9"/><path d="M5 9v10h14V9"/><path d="M9 19v-5h6v5"/></svg>`,
  camera: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 8h4l2-3h4l2 3h4v11H4V8Z"/><circle cx="12" cy="13.5" r="3.2"/></svg>`,
  rotate: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/></svg>`,
  zoomIn: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4M11 8v6M8 11h6"/></svg>`,
  zoomOut: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4M8 11h6"/></svg>`,
  check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`,
  sun: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1"/></svg>`,
  soundOn: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M11 5L6 9H3v6h3l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"/></svg>`,
  soundOff: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M11 5L6 9H3v6h3l5 4V5Z"/><path d="M16 9l5 6M21 9l-5 6"/></svg>`,
  info: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/></svg>`,
  pollinate: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="2.5"/><path d="M12 4v3M12 17v3M4 12h3M17 12h3M6.5 6.5l2 2M15.5 15.5l2 2M17.5 6.5l-2 2M8.5 15.5l-2 2"/></svg>`,
};
