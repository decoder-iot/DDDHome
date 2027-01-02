const speaker = 'M9 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM7 8h10M7 12h10M12 3v2';
const tv = 'M3 4h18v12H3zM9 20h6m-3-4v4';
const vacuum = 'M12 6a9 7 0 1 0 .01 0Zm0 3.4a3.2 2.5 0 1 0 .01 0Z';

export const views = {
  'smart-speaker': {
    thumbnail: '<ellipse cx="48" cy="56" rx="17" ry="4.5" fill="#c3d0dc"/><rect x="33" y="16" width="30" height="40" rx="12" fill="#e2e8ee"/><path d="M36 26h24M36 32h24M36 38h24M36 44h24" stroke="#c3d0dc" stroke-width="1.8" stroke-linecap="round"/><ellipse cx="48" cy="17" rx="15" ry="5" fill="#b4c2cf"/><ellipse cx="48" cy="16" rx="11" ry="3.4" fill="none" stroke="#f8fafc" stroke-width="2"/>',
    glyph: speaker,
    art: `
      <rect x="106" y="52" width="88" height="140" rx="30" fill="url(#@metal)"/>
      <rect x="106" y="44" width="88" height="140" rx="29" fill="url(#@shell)" stroke="#ebf3ff"/>
      <path d="M118 70h64M118 84h64M118 98h64M118 112h64M118 126h64M118 140h64M118 154h64" stroke="#7e97b3" stroke-width="2.4" stroke-linecap="round" opacity=".45"/>
      <ellipse cx="150" cy="48" rx="44" ry="12" fill="url(#@dark)" stroke="url(#@edge)" stroke-width="2"/>
      <g class="lamp-radiance">
        <ellipse cx="150" cy="46" rx="38" ry="9.5" fill="none" stroke="currentColor" stroke-width="5" opacity=".9"/>
        <ellipse cx="150" cy="46" rx="27" ry="6.5" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="2"/>
      </g>
      <path d="M138 168h24" stroke="#536b85" stroke-width="3" stroke-linecap="round"/>`,
  },
  'monitor-tv': {
    thumbnail: '<rect x="10" y="12" width="76" height="44" rx="5" fill="#e2e8ee"/><rect x="7" y="9" width="76" height="42" rx="4"/><rect x="13" y="15" width="64" height="30" rx="2" fill="#b4c2cf"/><path d="M41 51v8m-9 2h18" stroke="#8e9fb1" stroke-width="3" stroke-linecap="round"/>',
    glyph: tv,
    art: `
      <rect x="42" y="30" width="216" height="132" rx="12" fill="url(#@metal)"/>
      <rect x="42" y="24" width="216" height="130" rx="11" fill="url(#@shell)" stroke="#ebf3ff"/>
      <rect x="52" y="34" width="196" height="110" rx="6" fill="url(#@dark)"/>
      <path d="M60 42h180v94H60Z" fill="#0b1c2e"/>
      <path class="lamp-radiance" d="M74 122q30-52 62-30t44-26 46 20" stroke="currentColor" stroke-width="3.4" fill="none" stroke-linecap="round" opacity=".8"/>
      <path d="M138 156h24v22h-24Z" fill="url(#@metal)"/>
      <rect x="106" y="178" width="88" height="10" rx="5" fill="url(#@metal)"/>`,
  },
  'robot-vacuum': {
    thumbnail: '<ellipse cx="48" cy="40" rx="30" ry="12" fill="#c3d0dc"/><path d="M18 36a30 12 0 0 1 60 0v4a30 12 0 0 1-60 0Z" fill="#b4c2cf"/><ellipse cx="48" cy="36" rx="30" ry="12" fill="#e2e8ee"/><circle cx="48" cy="30" r="7" fill="#8e9fb1"/><circle cx="48" cy="30" r="3.4" fill="#f8fafc"/>',
    glyph: vacuum,
    art: `
      <ellipse cx="150" cy="150" rx="98" ry="34" fill="url(#@shadow)" opacity=".6"/>
      <path d="M52 128a98 34 0 0 1 196 0v14a98 34 0 0 1-196 0Z" fill="url(#@metal)"/>
      <ellipse cx="150" cy="128" rx="98" ry="34" fill="url(#@shell)" stroke="#ebf3ff" stroke-width="2"/>
      <ellipse cx="150" cy="126" rx="78" ry="26" fill="none" stroke="#7e97b3" stroke-width="2.4" opacity=".55"/>
      <circle cx="150" cy="112" r="22" fill="url(#@dark)" stroke="url(#@edge)" stroke-width="2.4"/>
      <circle cx="150" cy="112" r="12" fill="#0a1826"/>
      <path class="lamp-radiance" d="M150 104v8m6-6-6 6" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M96 148h20m68 0h20" stroke="#7e97b3" stroke-width="3" stroke-linecap="round" opacity=".6"/>`,
  },
};
