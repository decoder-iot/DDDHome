const tank = 'M8 2h8a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3ZM9 19v3m6-3v3M8 15h8M12 5q-5 7 0 7t0-7Z';

export const views = {
  'gas-water-heater': {
    thumbnail: '<rect x="38" y="4" width="20" height="7" rx="3" fill="#c3d0dc"/><rect x="31" y="9" width="34" height="50" rx="6" fill="#e2e8ee"/><rect x="26" y="12" width="38" height="44" rx="5"/><rect x="34" y="17" width="22" height="9" rx="2" fill="#8e9fb1"/><path d="M38 21.5h6m3 0h8" stroke="#f8fafc" stroke-width="1.6" stroke-linecap="round"/><path d="M34 47h22" stroke="#b4c2cf" stroke-width="2.6" stroke-linecap="round"/><circle cx="58" cy="47" r="2.4" fill="#f8fafc"/>',
    glyph: tank,
    art: `
      <rect x="130" y="9" width="40" height="24" rx="5" fill="url(#@edge)"/>
      <rect x="90" y="21" width="120" height="166" rx="14" fill="url(#@shell)"/>
      <rect x="94" y="24" width="106" height="160" rx="12" fill="url(#@shell)"/>
      <rect x="118" y="47" width="59" height="20" rx="6" fill="url(#@dark)"/>
      <path d="M132 57h30" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>
      <path d="M109 159h76" stroke="#687b8c" stroke-width="7" stroke-linecap="round"/>
      <circle cx="180" cy="159" r="3" fill="currentColor"/>`,
  },
  'electric-water-heater': {
    thumbnail: '<rect x="31" y="8" width="34" height="44" rx="16" fill="#e2e8ee"/><ellipse cx="48" cy="12" rx="14" ry="4" fill="#f8fafc"/><rect x="39" y="40" width="18" height="7" rx="3" fill="#c3d0dc"/><path d="M42 52v6m12-6v6" stroke="#8e9fb1" stroke-width="3" stroke-linecap="round"/><path d="M36 24q6-4 12 0t12 0" stroke="#c3d0dc" stroke-width="2" fill="none"/>',
    glyph: tank,
    art: `
      <path d="M128 167v26m44-26v26" stroke="url(#@metal)" stroke-width="9" stroke-linecap="round"/>
      <rect x="99" y="15" width="102" height="163" rx="35" fill="url(#@shell)"/>
      <path d="M108 37q41 14 84 0M111 163q39 13 78 0" stroke="#708699" stroke-width="2" opacity=".5"/>
      <rect x="123" y="126" width="54" height="23" rx="8" fill="url(#@dark)"/>
      <path d="M136 138h28" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>`,
  },
  'horizontal-water-heater': {
    thumbnail: '<rect x="10" y="12" width="76" height="35" rx="8" fill="#e2e8ee"/><path d="M17 15q-4 14 0 29M79 15q4 14 0 29" stroke="#c3d0dc" stroke-width="2.2" fill="none"/><rect x="36" y="34" width="24" height="7" rx="3" fill="#b4c2cf"/><path d="M48 48v7" stroke="#8e9fb1" stroke-width="3" stroke-linecap="round"/>',
    glyph: 'M5 4h14a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3ZM12 18v3M8 15h8M12 6q-5 6 0 6t0-6Z',
    art: `
      <rect x="145.5" y="150" width="9" height="26" rx="3" fill="url(#@metal)"/>
      <rect x="42" y="54" width="216" height="100" rx="22" fill="url(#@shell)"/>
      <path d="M58 62q-8 42 0 84M242 62q8 42 0 84" stroke="#708699" stroke-width="2" opacity=".5"/>
      <rect x="115" y="116" width="70" height="20" rx="6" fill="url(#@dark)"/>
      <path d="M136 126h28" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>`,
  },
};
