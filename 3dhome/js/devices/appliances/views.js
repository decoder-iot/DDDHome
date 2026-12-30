export const views = {
  'bath-heater': {
    thumbnail: '<rect x="7" y="15" width="82" height="40" rx="6" fill="#c3d0dc"/><rect x="7" y="11" width="82" height="40" rx="6"/><rect x="11" y="15" width="32" height="32" rx="4" fill="#e7edf3"/><rect x="48" y="15" width="36" height="20" rx="3" fill="#c3d0dc"/><path d="M51 19h30m-30 4h30m-30 4h30m-30 4h30"/><rect x="48" y="39" width="36" height="7" rx="3" fill="#b7c4d1"/>',
    art: `
      <rect x="18" y="52" width="264" height="134" rx="18" fill="url(#@metal)"/>
      <rect x="18" y="42" width="264" height="132" rx="18" fill="url(#@shell)" stroke="#d5e2f0"/>
      <rect x="30" y="54" width="108" height="108" rx="10" fill="#ebf5ff" stroke="#738aa2"/>
      <rect class="lamp-radiance" x="30" y="54" width="108" height="108" rx="10" fill="#ffdfab"/>
      <rect x="149" y="54" width="120" height="73" rx="9" fill="url(#@dark)"/>
      <path d="M157 63h104m-104 11h104m-104 11h104m-104 11h104m-104 11h104m-104 11h104" stroke="#acbfce" stroke-width="5" stroke-linecap="round"/>
      <rect x="149" y="134" width="120" height="28" rx="9" fill="url(#@metal)"/>
      <rect x="153" y="139" width="112" height="13" rx="5" fill="url(#@shell)"/>`,
  },
  'air-purifier': {
    thumbnail: '<rect x="32" y="9" width="32" height="51" rx="6" fill="#e2e8ee"/><path d="M32 10h32v22q-16 4-32 0Z"/><rect x="32" y="4" width="32" height="12" rx="6"/><ellipse cx="48" cy="10" rx="11" ry="3.5" fill="#b4c2cf"/><circle cx="48" cy="23" r="4" fill="#a8b6c5"/><path d="M36 38v15m4-15v16m4-16v17m4-17v17m4-17v17m4-17v16m4-16v15"/>',
    art: `
      <rect x="91" y="42" width="118" height="156" rx="22" fill="url(#@shell)" stroke="url(#@edge)"/>
      <path d="M91 113q59 15 118 0" stroke="#849aaf" stroke-width="2"/>
      <path d="M102 127v45m12-43v48m12-46v49m12-48v49m12-49v49m12-49v49m12-50v49m12-51v48m12-50v45" stroke="#71869a" stroke-linecap="round" stroke-width="5"/>
      <rect x="91" y="13" width="118" height="52" rx="23" fill="url(#@shell)" stroke="#ecf4fc"/>
      <g transform="translate(150 39) scale(1 .43)">
        <circle r="48" fill="url(#@dark)"/>
        <circle r="32" fill="none" stroke="#b4c7db" stroke-width="29" stroke-dasharray="3 4"/>
        <circle r="14" fill="url(#@shell)"/>
      </g>
      <circle cx="150" cy="90" r="17" fill="url(#@dark)"/>
      <circle class="lamp-radiance" cx="150" cy="90" r="12" stroke="currentColor" stroke-width="2.5"/>`,
  },
  'exhaust-fan': {
    thumbnail: '<rect x="22" y="6" width="52" height="52" rx="6"/><circle cx="48" cy="32" r="22" fill="#c3d0dc"/>' +
    [0,72,144,216,288].map(angle => `<path transform="rotate(${angle} 48 32)" d="M46 29Q49 23 42 18C43 10 63 12 50 29Z"/>`).join('') + '<circle cx="48" cy="32" r="5"/>',
    art: `
      <rect x="55" y="19" width="190" height="184" rx="22" fill="url(#@metal)"/>
      <rect x="55" y="10" width="190" height="184" rx="22" fill="url(#@shell)" stroke="#d6e5fa"/>
      <g transform="translate(80 32)">
        <circle cx="70" cy="70" r="78" fill="url(#@dark)" stroke="#71889d" stroke-width="5"/>
        <g class="fan-rotor">
          ${Array.from({ length: 5 }, (_, i) => `<path transform="rotate(${72 * i} 70 70)" d="M63 58Q76 37 52 15C43 2 117 -5 94 34L77 60Z" fill="url(#@shell)"/>`).join('')}
        </g>
        <circle cx="70" cy="70" r="55" stroke="#c4d3df" stroke-width="3"/>
        <circle cx="70" cy="70" r="20" fill="url(#@shell)" stroke="url(#@edge)"/>
      </g>`,
  },
  'smart-plug': {
    thumbnail: '<rect x="22" y="6" width="52" height="52" rx="7" fill="#d5dfe7"/><rect x="25" y="9" width="46" height="46" rx="5"/><path d="M41 16v6m14-6v6m-7 4v6m-10 9 3-6m17 6-3-6" stroke="#6a7d92" stroke-width="3" stroke-linecap="round"/><rect x="40" y="47" width="16" height="4" rx="2" fill="#d5dfe7"/>',
    art: `
      <rect x="63" y="30" width="174" height="174" rx="21" fill="url(#@metal)"/>
      <rect x="63" y="21" width="174" height="174" rx="21" fill="url(#@shell)" stroke="#ebf3ff"/>
      <path d="M128 52v19m44-19v19m-22 12v18m-34 31 10-17m58 17-10-17" stroke="#22354b" stroke-linecap="round" stroke-width="9"/>
      <rect x="122" y="155" width="56" height="16" rx="8" fill="url(#@metal)"/>
      <circle cx="191" cy="163" r="4" fill="#31465d"/><circle class="lamp-radiance" cx="191" cy="163" r="4" fill="currentColor"/>`,
  },
  'camera': {
    thumbnail: '<rect x="30" y="10" width="36" height="36" rx="7" fill="#e2e8ee"/><rect x="25" y="13" width="38" height="30" rx="6"/><path d="M36 24a12 12 0 1 1 0 9" fill="none" stroke="#f8fafc" stroke-width="2"/><circle cx="41" cy="28.5" r="5" fill="#8e9fb1"/><circle cx="41" cy="28.5" r="2" fill="#f8fafc"/><circle cx="55" cy="20" r="1.8" fill="#f8fafc"/><path d="M44 46v6m-8-4 3 5m13-5-3 5" stroke="#c3d0dc" stroke-width="2" stroke-linecap="round"/>',
    art: `
      <rect x="58" y="18" width="184" height="150" rx="30" fill="url(#@metal)"/>
      <rect x="58" y="10" width="184" height="148" rx="29" fill="url(#@shell)" stroke="#d6e5fa"/>
      <circle cx="150" cy="84" r="56" fill="url(#@dark)" stroke="url(#@edge)" stroke-width="3"/>
      <circle cx="150" cy="84" r="42" fill="#0a1826"/>
      <circle cx="150" cy="84" r="30" fill="url(#@dark)" stroke="#3c577233" stroke-width="8"/>
      <circle cx="150" cy="84" r="17" fill="#050d18"/>
      <path d="M150 67a17 17 0 0 1 14 26" stroke="#9fd4ff" stroke-opacity=".8" stroke-width="3" stroke-linecap="round"/>
      <circle cx="150" cy="84" r="7" fill="url(#@tint)"/>
      <circle cx="150" cy="84" r="3.4" fill="#eaf6ff"/>
      <path d="M96 44a64 64 0 0 1 34-18" stroke="#cfe2f5" stroke-width="3" stroke-linecap="round" opacity=".7"/>
      <circle cx="196" cy="52" r="5" fill="#132538" stroke="#5d7690" stroke-width="2"/>
      <circle class="lamp-radiance" cx="196" cy="52" r="4" fill="currentColor"/>
      <path d="M116 132h68M126 146h48" stroke="#7e97b3" stroke-width="6" stroke-linecap="round"/>
      <ellipse cx="150" cy="188" rx="88" ry="12" fill="url(#@bloom)" opacity=".4"/>`,
  },
  'water-purifier': {
    thumbnail: '<rect x="34" y="26" width="28" height="30" rx="5" fill="#e2e8ee"/><rect x="29" y="29" width="30" height="24" rx="4"/><path d="M36 34h16M36 40h16M36 46h16" stroke="#c3d0dc" stroke-width="2.4" stroke-linecap="round"/><rect x="32" y="12" width="32" height="10" rx="4"/><ellipse cx="48" cy="22" rx="14" ry="4" fill="#8e9fb1"/><path d="M58 16h8v5h-6" stroke="#f8fafc" stroke-width="2" fill="none"/><path d="M64 24q4 2 0 4" stroke="#c3d0dc" stroke-width="1.6" fill="none"/><path d="M42 56v4h12v-4" stroke="#c3d0dc" stroke-width="2" fill="none"/>',
    art: `
      <rect x="92" y="72" width="116" height="118" rx="18" fill="url(#@metal)"/>
      <rect x="92" y="64" width="116" height="116" rx="17" fill="url(#@shell)" stroke="#d6e5fa"/>
      <rect x="104" y="78" width="92" height="88" rx="10" fill="url(#@dark)" stroke="url(#@edge)" stroke-width="2"/>
      <path d="M116 94h68M116 106h52M116 118h68" stroke="#7e97b3" stroke-width="5" stroke-linecap="round" opacity=".75"/>
      <path d="M150 168c14 0 26 9 26 21H124c0-12 12-21 26-21Z" fill="url(#@tint)" fill-opacity=".35"/>
      <rect x="104" y="30" width="92" height="26" rx="12" fill="url(#@shell)" stroke="#d6e5fa"/>
      <rect x="116" y="36" width="68" height="14" rx="7" fill="url(#@dark)"/>
      <path d="M128 43h34" stroke="currentColor" stroke-width="4" stroke-linecap="round" opacity=".8"/>
      <path d="M196 44h26l8 8v10h-18l-6-6" stroke="url(#@shell)" stroke-width="7" fill="none" stroke-linecap="round"/>
      <path d="M222 66q8 4 0 8" stroke="#9fd4ff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".8"/>
      <ellipse cx="150" cy="196" rx="66" ry="9" fill="url(#@bloom)" opacity=".45"/>`,
  },
};
