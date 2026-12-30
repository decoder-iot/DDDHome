export const views = {
  'temperature-sensor': {
    thumbnail: '<rect x="17" y="12" width="62" height="41" rx="12"/><rect x="23" y="18" width="45" height="29" rx="8" fill="#e2e8ee"/><path d="M34 26v10M42 32h8m4 0h8m10-5h2m-2 5h2m-2 5h2"/><circle cx="34" cy="38" r="3"/>',
  },
  'motion-sensor': {
    thumbnail: '<circle cx="48" cy="32" r="24"/><circle cx="48" cy="32" r="16" fill="#c5d2dd"/><circle cx="48" cy="32" r="13" fill="#e2e8ee"/><path fill="none" stroke="#fff" d="M40 30q1-5 6-6"/>',
  },
  'contact-sensor': {
    thumbnail: '<rect x="28" y="8" width="23" height="48" rx="11"/><rect x="56" y="14" width="13" height="36" rx="6"/><path d="M41 32h7m11 0h5"/>',
  },
  'smoke-sensor': {
    thumbnail: '<ellipse cx="48" cy="21" rx="26" ry="10" fill="#d5dfe7"/><rect x="24" y="24" width="48" height="20" rx="8" fill="#adbdcb"/><path stroke="#f8fafc" d="M29 27v11m8-11v11m11-11v11m11-11v11m8-11v11"/><ellipse cx="48" cy="24" rx="29" ry="9"/><ellipse cx="48" cy="42" rx="26" ry="10"/><ellipse cx="48" cy="42" rx="8" ry="3" fill="#d5dfe7"/>',
  },
  'electricity-meter': {
    thumbnail: '<rect x="17" y="14" width="62" height="37" rx="5" fill="#e2e8ee"/><rect x="12" y="17" width="68" height="31" rx="4"/><rect x="19" y="21" width="38" height="13" rx="2" fill="#8e9fb1"/><path d="M36 22l-5 8h4l-1 5 5-7h-4z" fill="#f8fafc"/><circle cx="65" cy="24" r="2" fill="#f8fafc"/><circle cx="65" cy="31" r="2" fill="#f8fafc"/><rect x="20" y="38" width="52" height="8" rx="2" fill="#c3d0dc"/><path d="M24 42h32" stroke="#8e9fb1"/>',
    art: `
      <rect x="34" y="24" width="232" height="140" rx="16" fill="url(#@metal)"/>
      <rect x="34" y="16" width="232" height="138" rx="15" fill="url(#@shell)" stroke="#d6e5fa"/>
      <rect x="46" y="28" width="208" height="102" rx="9" fill="url(#@dark)" stroke="url(#@edge)" stroke-width="2"/>
      <rect x="58" y="40" width="128" height="44" rx="5" fill="#0b1c2e"/>
      <path d="M96 44l-18 26h13l-4 18 21-28H95Z" fill="url(#@tint)"/>
      <path d="M96 44l-18 26h13l-4 18 21-28H95Z" fill="currentColor" fill-opacity=".85"/>
      <path d="M198 44h42M198 56h30M198 68h36" stroke="#9db4cc" stroke-width="4" stroke-linecap="round"/>
      <path d="M58 100h60M58 114h96" stroke="#7e97b3" stroke-width="7" stroke-linecap="round"/>
      <circle cx="228" cy="108" r="9" fill="#12233a" stroke="#5d7690" stroke-width="2"/>
      <path class="lamp-radiance" d="M228 101v14m-6-11 4 8m8-8-4 8" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>
      <rect x="66" y="138" width="168" height="8" rx="4" fill="url(#@metal)"/>
      <path d="M150 164c0 22-38 22-38 0s38-22 38 0Z" fill="url(#@bloom)" opacity=".5"/>`,
  },
  'gas-meter': {
    thumbnail: '<rect x="18" y="13" width="60" height="38" rx="5" fill="#e2e8ee"/><rect x="13" y="16" width="66" height="32" rx="4"/><rect x="27" y="21" width="34" height="11" rx="2" fill="#8e9fb1"/><path d="M42 21.5c2 2.2 4 3.4 4 5.4a4 4 0 0 1-8 0c0-1 .6-1.9 1.4-2.9.3 1 .9 1.6 1.7 1.7-.5-1.5-.2-3.4.9-4.2Z" fill="#f8fafc"/><rect x="22" y="36" width="44" height="7" rx="2" fill="#c3d0dc"/><rect x="9" y="27" width="7" height="10" rx="2"/><rect x="74" y="27" width="7" height="10" rx="2"/>',
    art: `
      <rect x="40" y="22" width="220" height="142" rx="16" fill="url(#@metal)"/>
      <rect x="40" y="14" width="220" height="140" rx="15" fill="url(#@shell)" stroke="#d6e5fa"/>
      <rect x="52" y="26" width="196" height="100" rx="9" fill="url(#@dark)" stroke="url(#@edge)" stroke-width="2"/>
      <rect x="64" y="38" width="120" height="40" rx="5" fill="#0b1c2e"/>
      <path d="M108 42c7 8 15 13 15 21a15 15 0 0 1-30 0c0-4 2-8 5-12 1 4 3 6 6 7-2-6-1-13 4-16Z" fill="currentColor" fill-opacity=".9"/>
      <path d="M196 42h40M196 54h28M196 66h34" stroke="#9db4cc" stroke-width="4" stroke-linecap="round"/>
      <path d="M64 96h56M64 110h88" stroke="#7e97b3" stroke-width="7" stroke-linecap="round"/>
      <rect x="58" y="134" width="54" height="12" rx="5" fill="url(#@metal)"/>
      <rect x="188" y="134" width="54" height="12" rx="5" fill="url(#@metal)"/>
      <path class="lamp-radiance" d="M150 168c0 18-32 18-32 0s32-18 32 0Z" fill="url(#@bloom)" opacity=".55"/>`,
  },
  'air-quality-monitor': {
    thumbnail: '<rect x="27" y="12" width="42" height="42" rx="9" fill="#e2e8ee"/><rect x="22" y="15" width="44" height="36" rx="8"/><rect x="29" y="21" width="30" height="17" rx="3" fill="#8e9fb1"/><path d="M33 30h7m1-3h5m1 4h4m1-6h3" stroke="#f8fafc" stroke-width="1.6" stroke-linecap="round"/><path d="M31 41h26M31 45h18" stroke="#c3d0dc" stroke-width="2.4" stroke-linecap="round"/>',
    art: `
      <rect x="70" y="10" width="160" height="166" rx="34" fill="url(#@metal)"/>
      <rect x="70" y="2" width="160" height="164" rx="33" fill="url(#@shell)" stroke="#d6e5fa"/>
      <rect x="84" y="16" width="132" height="136" rx="24" fill="url(#@dark)" stroke="url(#@edge)" stroke-width="2"/>
      <g transform="translate(150 76)"><g class="fan-rotor">
        <circle r="44" fill="none" stroke="currentColor" stroke-opacity=".28" stroke-width="2" stroke-dasharray="3 6"/>
        <circle r="30" fill="none" stroke="currentColor" stroke-opacity=".5" stroke-width="2.4" stroke-dasharray="2 7"/>
        <circle r="7" fill="currentColor" fill-opacity=".85"/>
        <path d="M0-7C-6-26 18-34 22-16 10-16 4-12 0-7Z" fill="currentColor" fill-opacity=".65"/>
        <path d="M7 0C26-6 34 18 16 22 16 10 12 4 7 0Z" fill="currentColor" fill-opacity=".65"/>
        <path d="M0 7C6 26-18 34-22 16-10 16-4 12 0 7Z" fill="currentColor" fill-opacity=".65"/>
        <path d="M-7 0C-26 6-34-18-16-22c0 12 4 18 9 22Z" fill="currentColor" fill-opacity=".65"/>
      </g></g>
      <path d="M104 132h92M104 146h64" stroke="#7e97b3" stroke-width="6" stroke-linecap="round"/>
      <circle cx="196" cy="139" r="5" fill="currentColor" fill-opacity=".8"/>`,
  },
  'gas-safety-sensor': {
    thumbnail: '<rect x="27" y="12" width="42" height="42" rx="8" fill="#e2e8ee"/><rect x="22" y="15" width="44" height="36" rx="7"/><path d="M30 24h36M30 31h36M30 38h36M30 45h36" stroke="#c3d0dc" stroke-width="3" stroke-linecap="round"/><path d="M48 20c3 3.4 6 5.4 6 8.6a6 6 0 0 1-12 0c0-1.9.9-3.6 2.2-5.2.4 1.7 1.3 2.7 2.8 2.9-.6-1.7-.2-4.1 1-6.3Z" fill="#f8fafc"/><circle cx="60" cy="21" r="2" fill="#f8fafc"/>',
    art: `
      <rect x="64" y="20" width="172" height="148" rx="26" fill="url(#@metal)"/>
      <rect x="64" y="12" width="172" height="146" rx="25" fill="url(#@shell)" stroke="#d6e5fa"/>
      <circle cx="150" cy="85" r="58" fill="url(#@dark)" stroke="url(#@edge)" stroke-width="3"/>
      ${Array.from({ length: 7 }, (_, i) => `<path d="M112 ${55 + i * 9}h76" stroke="#7e97b3" stroke-width="4" stroke-linecap="round" opacity="${0.9 - i * 0.08}"/>`).join('')}
      <path d="M150 52c9 10 18 16 18 26a18 18 0 0 1-36 0c0-6 3-11 7-16 1 5 4 8 8 9-2-5-1-12 3-19Z" fill="currentColor" fill-opacity=".9"/>
      <circle cx="204" cy="52" r="6" fill="#132538" stroke="#5d7690" stroke-width="2"/>
      <circle class="lamp-radiance" cx="204" cy="52" r="5" fill="currentColor"/>
      <path d="M118 152h64" stroke="#7e97b3" stroke-width="6" stroke-linecap="round"/>`,
  },
  'water-leak-sensor': {
    thumbnail: '<ellipse cx="48" cy="44" rx="26" ry="6" fill="#c3d0dc"/><path d="M25 42a23 12 0 0 1 46 0v-8a23 12 0 0 0-46 0Z" fill="#8e9fb1"/><ellipse cx="48" cy="34" rx="23" ry="12"/><ellipse cx="48" cy="32" rx="17" ry="8" fill="#e2e8ee"/><circle cx="48" cy="32" r="3" fill="#8e9fb1"/><path d="M70 30q4 2 0 4" stroke="#c3d0dc" stroke-width="2" fill="none"/>',
    art: `
      <ellipse cx="150" cy="176" rx="96" ry="14" fill="url(#@shadow)"/>
      <path d="M226 168a76 20 0 0 0-152 0" stroke="url(#@edge)" stroke-width="3" fill="none"/>
      <path d="M74 168v-34a76 34 0 0 1 152 0v34Z" fill="url(#@shell)" stroke="url(#@edge)" stroke-width="3"/>
      <ellipse cx="150" cy="134" rx="76" ry="34" fill="url(#@shell)"/>
      <ellipse cx="150" cy="130" rx="56" ry="24" fill="url(#@dark)" stroke="url(#@edge)" stroke-width="2"/>
      <path d="M96 128q18-16 40-14M164 140q26 2 40-10" stroke="#9db4cc" stroke-width="3" stroke-linecap="round" opacity=".7"/>
      <path d="M150 92c5 6 11 10 11 16a11 11 0 0 1-22 0c0-4 2-7 4-10 1 3 2 4 5 5-1-3-1-7 2-11Z" fill="currentColor" fill-opacity=".9"/>
      <g class="presence"><circle cx="118" cy="130" r="14" fill="url(#@bloom)" opacity=".55"/><circle cx="118" cy="130" r="4" fill="#fff"/></g>
      <path d="M64 176q10 6 20 0t20 0q10 6 20 0" stroke="currentColor" stroke-width="3" fill="none" stroke-linecap="round" opacity=".6"/>`,
  },
  'climate-sensor': {
    thumbnail: '<rect x="26" y="16" width="44" height="32" rx="6" fill="#e2e8ee"/><rect x="21" y="19" width="46" height="26" rx="5"/><rect x="28" y="25" width="12" height="14" rx="2" fill="#8e9fb1"/><rect x="46" y="25" width="12" height="14" rx="2" fill="#8e9fb1"/><path d="M33 28v8m2-7v6m6-6 3 8m0-8-3 8" stroke="#f8fafc" stroke-width="1.5" stroke-linecap="round"/>',
    art: `
      <rect x="80" y="20" width="140" height="150" rx="24" fill="url(#@metal)"/>
      <rect x="80" y="12" width="140" height="148" rx="23" fill="url(#@shell)" stroke="#d6e5fa"/>
      <path d="M118 138V64a16 16 0 0 1 32 0v74a26 26 0 1 1-32 0Z" fill="url(#@dark)" stroke="url(#@edge)" stroke-width="2.5"/>
      <path d="M134 74v70" stroke="currentColor" stroke-width="11" stroke-linecap="round"/>
      <circle cx="134" cy="148" r="15" fill="currentColor"/>
      <path d="M125 145q3-8 11-9" stroke="#fffbf0" stroke-width="3.4" stroke-linecap="round" opacity=".85"/>
      <path d="M170 44a30 30 0 0 1 30 30c0 12-9 19-14 24-4 4-6 8-6 14h-20c0-11 3-17 9-23 6-7 11-10 11-15a10 10 0 0 0-20 0Z" fill="url(#@tint)" fill-opacity=".3" stroke="currentColor" stroke-width="3"/>
      <path d="M168 132h24M172 144h16" stroke="#7e97b3" stroke-width="5" stroke-linecap="round"/>`,
  },
};
