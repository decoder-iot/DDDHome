export const views = {
  'ceiling-light': {
    thumbnail: '<rect x="24" y="12" width="48" height="26" rx="11" fill="#d5dfe7"/><rect x="17" y="18" width="62" height="33" rx="13" fill="#e2e8ee"/><rect x="17" y="24" width="62" height="29" rx="12"/>',
  },
  'downlight': {
    thumbnail: '<ellipse cx="48" cy="20" rx="19" ry="7" fill="#d5dfe7"/><rect x="20" y="19" width="56" height="26" rx="12"/><ellipse cx="48" cy="39" rx="28" ry="11"/><ellipse cx="48" cy="39" rx="19" ry="8" fill="#b4c2cf"/><ellipse cx="48" cy="41" rx="15" ry="6"/>',
  },
  'pendant-light': {
    thumbnail: '<path d="M44 9 22 44m30-35 22 35M48 9v26"/><rect x="40" y="4" width="16" height="6" rx="3"/><path d="M16 43v5c0 14 64 14 64 0v-5"/><path fill="#e2e8ee" fill-rule="evenodd" d="M16 43a32 11 0 1 0 64 0 32 11 0 1 0-64 0M24 43a24 6 0 1 0 48 0 24 6 0 1 0-48 0"/>',
  },
  'light-strip': {
    thumbnail: '<g transform="rotate(-15 48 32)"><rect x="18" y="21" width="60" height="7" rx="3" fill="#d5dfe7"/><rect x="9" y="25" width="78" height="14" rx="7" fill="#e2e8ee"/><rect x="7" y="30" width="82" height="11" rx="5.5"/></g>',
  },
  'loop-light-strip': {
    thumbnail: '<rect x="14" y="12" width="68" height="40" rx="6" fill="none" stroke="#d5dfe7" stroke-width="10"/><rect x="14" y="12" width="68" height="40" rx="6" fill="none" stroke="#e2e8ee" stroke-width="7"/><rect x="14" y="12" width="68" height="40" rx="6" fill="none" stroke="#f8fafc" stroke-width="4"/>',
  },
  'table-lamp': {
    thumbnail: '<ellipse cx="48" cy="56" rx="18" ry="4" fill="#c3d0dc"/><path d="M36 53a12 3 0 0 1 24 0v2H36z"/><rect x="46" y="27" width="4" height="26" rx="2"/><path d="M32 28 39 10h18l7 18z" fill="#e2e8ee"/><ellipse cx="48" cy="28" rx="16" ry="3.4" fill="#f8fafc"/><path d="M32 28a16 3.4 0 0 0 32 0" fill="none"/>',
    art: `
      <ellipse cx="150" cy="184" rx="60" ry="12" fill="url(#@metal)"/>
      <ellipse cx="150" cy="178" rx="60" ry="12" fill="url(#@shell)"/>
      <rect x="144" y="82" width="12" height="98" rx="5" fill="url(#@shell)"/>
      <path d="M109 38Q150 24 191 38L220 109H80Z" fill="url(#@shell)"/>
      <ellipse cx="150" cy="109" rx="70" ry="13" fill="url(#@edge)"/>
      <ellipse cx="150" cy="110" rx="62" ry="9" fill="#fff1cf"/>
      <ellipse cx="150" cy="115" rx="88" ry="35" fill="url(#@bloom)" opacity="var(--lamp-glow)"/>`,
  },
};
