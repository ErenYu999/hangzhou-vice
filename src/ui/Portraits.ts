/**
 * Rockstar Vice-City / GTA-VI comic-style inline SVG character portraits
 * for "杭城风云 VI：西湖霓虹" (Hangzhou Vice).
 *
 * All portraits are 64×64 rounded-square vector illustrations with sunset-gold
 * and West Lake jade rim lighting, inked comic outlines, and unique <defs> IDs
 * so multiple portraits can coexist safely in the DOM.
 */

type PortraitKey =
  | 'chen_xiao'
  | 'old_zhou'
  | 'a_lin'
  | 'brother_k'
  | 'patrol_dispatch'
  | 'hangzhou_default';

const PORTRAIT_SVGS: Record<PortraitKey, string> = {
  /**
   * 陈霄 / Chen Xiao — Protagonist
   * Emerald dragon-embroidered mandarin collar jacket, swept dark hair, golden aviator shades.
   */
  chen_xiao: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" role="img" aria-label="Chen Xiao">
  <defs>
    <clipPath id="hzp-cx-clip"><rect x="2" y="2" width="60" height="60" rx="12"/></clipPath>
    <linearGradient id="hzp-cx-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ff6b4a"/>
      <stop offset="48%" stop-color="#f5b942"/>
      <stop offset="100%" stop-color="#0d4a4c"/>
    </linearGradient>
    <linearGradient id="hzp-cx-skin" x1="0.2" y1="0" x2="0.85" y2="1">
      <stop offset="0%" stop-color="#f9cca4"/>
      <stop offset="65%" stop-color="#e39f72"/>
      <stop offset="100%" stop-color="#b8714f"/>
    </linearGradient>
    <linearGradient id="hzp-cx-jade" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#2ef5d0"/>
      <stop offset="55%" stop-color="#0fa88a"/>
      <stop offset="100%" stop-color="#074d44"/>
    </linearGradient>
    <linearGradient id="hzp-cx-lens" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#17243a"/>
      <stop offset="50%" stop-color="#0b101c"/>
      <stop offset="100%" stop-color="#1ee3cf"/>
    </linearGradient>
  </defs>
  <g clip-path="url(#hzp-cx-clip)">
    <rect x="2" y="2" width="60" height="60" fill="url(#hzp-cx-bg)"/>
    <!-- Vice sunset diagonal rays & comic glow -->
    <polygon points="2,2 30,2 14,62 2,62" fill="#ffd97d" opacity="0.22"/>
    <polygon points="44,2 62,2 62,38 36,62" fill="#1ee3cf" opacity="0.18"/>
    <circle cx="52" cy="14" r="14" fill="#ffe18c" opacity="0.28"/>

    <!-- Obsidian street jacket + emerald dragon collar -->
    <path d="M8,63 C9,50 16,44 24,42 L40,42 C48,44 55,50 56,63 Z" fill="#111827" stroke="#090c14" stroke-width="1.8"/>
    <!-- Emerald dragon high mandarin collar -->
    <path d="M20,44 L24,39 L32,46 L40,39 L44,44 L41,54 L32,57 L23,54 Z" fill="url(#hzp-cx-jade)" stroke="#090c14" stroke-width="1.6" stroke-linejoin="round"/>
    <!-- Gold dragon scale embroidery strokes on collar -->
    <path d="M23,46 Q26,44 29,48 M41,46 Q38,44 35,48" fill="none" stroke="#ffd166" stroke-width="1.2" stroke-linecap="round"/>
    <path d="M26,51 L32,53.5 L38,51" fill="none" stroke="#ffd166" stroke-width="1.1" stroke-linecap="round"/>
    <!-- Jacket lapel sheen & jade trim -->
    <path d="M16,62 L22,45 M48,62 L42,45" stroke="#1ee3cf" stroke-width="1.4" stroke-linecap="round" opacity="0.85"/>

    <!-- Neck -->
    <path d="M27,36 L37,36 L36,45 L28,45 Z" fill="#c9825a" stroke="#090c14" stroke-width="1.4"/>
    <path d="M27,38 Q32,42 37,38 L37,42 Q32,45 27,42 Z" fill="#8f4f38" opacity="0.55"/>

    <!-- Head / chiseled jaw -->
    <path d="M21,23 C21,14 43,14 43,23 L42.5,31 C42,37 36.5,41 32,41 C27.5,41 22,37 21.5,31 Z" fill="url(#hzp-cx-skin)" stroke="#090c14" stroke-width="1.7"/>
    <!-- Ears -->
    <path d="M21,26 C18.5,26 18.5,32 21.3,32.5" fill="#e39f72" stroke="#090c14" stroke-width="1.4"/>
    <path d="M43,26 C45.5,26 45.5,32 42.7,32.5" fill="#c78159" stroke="#090c14" stroke-width="1.4"/>
    <!-- Sunset left rim highlight & jade right rim -->
    <path d="M22.8,24 L23.2,32.5 C24,36 27,38.5 30,39.4" fill="none" stroke="#ffe5b4" stroke-width="1.3" stroke-linecap="round" opacity="0.8"/>
    <path d="M41.3,25 L40.8,33 C40,36 37.5,38.2 35,39.2" fill="none" stroke="#2ef5d0" stroke-width="1.1" stroke-linecap="round" opacity="0.65"/>

    <!-- Swept-back spiky comic hair -->
    <path d="M19.5,26 C18,17 22,10 31,9.5 C36,9 41,10.5 44.5,14 C46,17.5 45.5,22 44,26 C43.5,21 41,17.5 37,16.5 C33,15.5 27.5,16.5 24,19 C22,20.5 20.5,23 19.5,26 Z" fill="#101522" stroke="#090c14" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M23,14 C27,11.5 34,11 39.5,13" fill="none" stroke="#2ef5d0" stroke-width="1.2" stroke-linecap="round" opacity="0.7"/>
    <path d="M26,11.5 L31,14.2 M34,10.8 L38.5,14.5" stroke="#ff9f43" stroke-width="1" stroke-linecap="round" opacity="0.55"/>

    <!-- Angular Vice aviator shades -->
    <path d="M21,25.5 L30.5,25.5 L29.5,31.2 C28.6,32.2 23.2,32.2 22,30.5 Z" fill="url(#hzp-cx-lens)" stroke="#ffd166" stroke-width="1.35" stroke-linejoin="round"/>
    <path d="M33.5,25.5 L43,25.5 L42,30.5 C40.8,32.2 35.4,32.2 34.5,31.2 Z" fill="url(#hzp-cx-lens)" stroke="#ffd166" stroke-width="1.35" stroke-linejoin="round"/>
    <line x1="30.4" y1="26.8" x2="33.6" y2="26.8" stroke="#ffd166" stroke-width="1.4"/>
    <!-- Crisp diagonal comic reflections on shades -->
    <path d="M23,29.8 L26.5,26.3 M25.5,30.6 L28.4,27.7" stroke="#ffffff" stroke-width="1.15" stroke-linecap="round" opacity="0.88"/>
    <path d="M35.5,29.8 L39,26.3 M38,30.6 L40.9,27.7" stroke="#2ef5d0" stroke-width="1.1" stroke-linecap="round" opacity="0.85"/>

    <!-- Nose & confident smirk -->
    <path d="M32,30.5 L31.2,33.8 L32.8,34.2" fill="none" stroke="#8a4b32" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M28.5,36.8 Q32.5,38.4 36,36.2" fill="none" stroke="#59281a" stroke-width="1.35" stroke-linecap="round"/>
  </g>
  <rect x="2" y="2" width="60" height="60" rx="12" fill="none" stroke="#2ef5d0" stroke-width="2"/>
</svg>`,

  /**
   * 老周 / Old Zhou — Wise Hefang Tea Master
   * Traditional Song-dynasty mandarin frog-button collar, warm glowing Hefang lantern rim, brass spectacles.
   */
  old_zhou: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" role="img" aria-label="Old Zhou">
  <defs>
    <clipPath id="hzp-oz-clip"><rect x="2" y="2" width="60" height="60" rx="12"/></clipPath>
    <linearGradient id="hzp-oz-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#3a1219"/>
      <stop offset="55%" stop-color="#8b2b1d"/>
      <stop offset="100%" stop-color="#f2a63a"/>
    </linearGradient>
    <radialGradient id="hzp-oz-lantern" cx="0.72" cy="0.28" r="0.55">
      <stop offset="0%" stop-color="#ffe58f" stop-opacity="0.9"/>
      <stop offset="55%" stop-color="#ff8c3a" stop-opacity="0.35"/>
      <stop offset="100%" stop-color="#ff6b35" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="hzp-oz-skin" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#e2a577"/>
      <stop offset="60%" stop-color="#f5c69c"/>
      <stop offset="100%" stop-color="#c98456"/>
    </linearGradient>
    <linearGradient id="hzp-oz-robe" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#2c1d18"/>
      <stop offset="55%" stop-color="#4d2c1e"/>
      <stop offset="100%" stop-color="#1b1210"/>
    </linearGradient>
  </defs>
  <g clip-path="url(#hzp-oz-clip)">
    <rect x="2" y="2" width="60" height="60" fill="url(#hzp-oz-bg)"/>
    <rect x="2" y="2" width="60" height="60" fill="url(#hzp-oz-lantern)"/>
    <!-- Glowing Hefang paper lantern silhouette in upper right -->
    <ellipse cx="52" cy="14" rx="7.5" ry="9" fill="#ff9f38" stroke="#ffd873" stroke-width="1.2" opacity="0.85"/>
    <line x1="52" y1="2" x2="52" y2="5" stroke="#ffd873" stroke-width="1.4"/>
    <line x1="52" y1="23" x2="52" y2="28" stroke="#ff5c38" stroke-width="1.3"/>

    <!-- Traditional Tang/Song tea master robe & mandarin collar -->
    <path d="M7,63 C8,49 16,44 25,42 L39,42 C48,44 56,49 57,63 Z" fill="url(#hzp-oz-robe)" stroke="#0d0908" stroke-width="1.8"/>
    <!-- Standing silk collar -->
    <path d="M24,41 L40,41 L39,48 L25,48 Z" fill="#6b341c" stroke="#ffd166" stroke-width="1.2"/>
    <!-- Gold traditional frog clasps (盘扣) -->
    <line x1="32" y1="44" x2="32" y2="62" stroke="#d99a38" stroke-width="1.3"/>
    <path d="M27,51 L37,51 M27,56.5 L37,56.5" stroke="#ffd166" stroke-width="1.4" stroke-linecap="round"/>
    <circle cx="32" cy="51" r="1.4" fill="#ffe58f"/>
    <circle cx="32" cy="56.5" r="1.4" fill="#ffe58f"/>

    <!-- Neck -->
    <path d="M27.5,36 L36.5,36 L36,43 L28,43 Z" fill="#c7855a" stroke="#0d0908" stroke-width="1.3"/>

    <!-- Wise oval face with warm lantern rim -->
    <path d="M21.5,22 C21.5,13.5 42.5,13.5 42.5,22 L42,31 C41.5,37 36.8,41 32,41 C27.2,41 22.5,37 22,31 Z" fill="url(#hzp-oz-skin)" stroke="#0d0908" stroke-width="1.7"/>
    <!-- Lantern rim highlight on right cheek -->
    <path d="M40.8,22.5 L40.5,31.5 C40,35.5 37,38.5 34,39.5" fill="none" stroke="#ffe599" stroke-width="1.6" stroke-linecap="round" opacity="0.9"/>

    <!-- Silver-streaked swept hair -->
    <path d="M20.5,24 C19.5,15.5 24,10 32,10 C40,10 44.5,15.5 43.5,24 C42.5,19 39,16.5 32,16.5 C25,16.5 21.5,19 20.5,24 Z" fill="#2b2d36" stroke="#0d0908" stroke-width="1.5"/>
    <path d="M23,16 C26.5,13 33,12.5 39,14.5 M25,18 C29,16 35,16 40,17.5" fill="none" stroke="#cbd5e1" stroke-width="1.3" stroke-linecap="round"/>

    <!-- Wise eyebrows & warm eyes -->
    <path d="M24.2,23.5 Q27,22.2 29.8,23.6 M34.2,23.6 Q37,22.2 39.8,23.5" fill="none" stroke="#9ca3af" stroke-width="1.3" stroke-linecap="round"/>
    <circle cx="27.2" cy="26.8" r="1.3" fill="#181210"/>
    <circle cx="36.8" cy="26.8" r="1.3" fill="#181210"/>

    <!-- Round brass tea-master spectacles -->
    <circle cx="27.2" cy="26.8" r="3.6" fill="#ffe58f" fill-opacity="0.16" stroke="#f5b942" stroke-width="1.3"/>
    <circle cx="36.8" cy="26.8" r="3.6" fill="#ffe58f" fill-opacity="0.16" stroke="#f5b942" stroke-width="1.3"/>
    <line x1="30.8" y1="26.8" x2="33.2" y2="26.8" stroke="#f5b942" stroke-width="1.25"/>
    <path d="M25.4,25.2 L26.8,24.4 M35,25.2 L36.4,24.4" stroke="#ffffff" stroke-width="0.9" stroke-linecap="round" opacity="0.8"/>

    <!-- Nose, silver mustache & neat goatee -->
    <path d="M32,27.5 L31.4,31.2 L32.8,31.6" fill="none" stroke="#8f5434" stroke-width="1.1" stroke-linecap="round"/>
    <path d="M26.8,34.5 Q32,32.4 37.2,34.5 Q34.5,35.6 32,34.8 Q29.5,35.6 26.8,34.5 Z" fill="#cbd5e1" stroke="#1f232c" stroke-width="0.9"/>
    <path d="M29,37.8 Q32,42.5 35,37.8 Q32,39.2 29,37.8 Z" fill="#cbd5e1" stroke="#1f232c" stroke-width="0.9"/>
    <path d="M29.8,36 Q32,37.3 34.2,36" fill="none" stroke="#6b341e" stroke-width="1.1" stroke-linecap="round"/>
  </g>
  <rect x="2" y="2" width="60" height="60" rx="12" fill="none" stroke="#f5b942" stroke-width="2"/>
</svg>`,

  /**
   * 阿琳 / A-Lin (also matches 林溪 / Lin Xi) — Qianjiang Cyberpunk Hacker
   * Asymmetrical midnight-cyan bob, glowing holographic visor, high-collar techwear jacket.
   */
  a_lin: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" role="img" aria-label="A-Lin">
  <defs>
    <clipPath id="hzp-al-clip"><rect x="2" y="2" width="60" height="60" rx="12"/></clipPath>
    <linearGradient id="hzp-al-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#130f33"/>
      <stop offset="52%" stop-color="#3b165e"/>
      <stop offset="100%" stop-color="#0b6b7a"/>
    </linearGradient>
    <linearGradient id="hzp-al-visor" x1="0" y1="0" x2="1" y2="0.4">
      <stop offset="0%" stop-color="#ff4d8d"/>
      <stop offset="48%" stop-color="#00f0ff"/>
      <stop offset="100%" stop-color="#38ffd9"/>
    </linearGradient>
    <linearGradient id="hzp-al-skin" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ffe1cc"/>
      <stop offset="70%" stop-color="#f0b695"/>
      <stop offset="100%" stop-color="#c98874"/>
    </linearGradient>
  </defs>
  <g clip-path="url(#hzp-al-clip)">
    <rect x="2" y="2" width="60" height="60" fill="url(#hzp-al-bg)"/>
    <!-- Qianjiang cyber scanlines & circuit accents -->
    <path d="M4,14 H60 M4,24 H60 M4,34 H60 M4,44 H60" stroke="#00f0ff" stroke-width="0.6" opacity="0.18"/>
    <path d="M8,10 L18,10 L22,14 M56,18 L48,18 L44,14" fill="none" stroke="#ff4d8d" stroke-width="1.2" opacity="0.65"/>
    <circle cx="12" cy="18" r="10" fill="#ff4d8d" opacity="0.22"/>
    <circle cx="52" cy="48" r="14" fill="#00f0ff" opacity="0.2"/>

    <!-- Back hair volume -->
    <path d="M16,26 C15,36 18,45 22,47 L42,47 C46,45 49,35 47,25 Z" fill="#0e1428" stroke="#070a14" stroke-width="1.5"/>

    <!-- Sleek cyberpunk high-collar techwear jacket -->
    <path d="M10,63 C12,50 18,44 25,43 L39,43 C46,44 52,50 54,63 Z" fill="#171d2e" stroke="#070a14" stroke-width="1.8"/>
    <path d="M21,42 L25,53 L39,53 L43,42 L46,48 L41,58 L23,58 L18,48 Z" fill="#1f2940" stroke="#070a14" stroke-width="1.4" stroke-linejoin="round"/>
    <!-- Glowing neon cyan collar piping -->
    <path d="M21.5,43.5 L25.5,52.5 L38.5,52.5 L42.5,43.5" fill="none" stroke="#00f0ff" stroke-width="1.5" stroke-linecap="round"/>
    <line x1="32" y1="53" x2="32" y2="62" stroke="#ff4d8d" stroke-width="1.3"/>

    <!-- Neck -->
    <path d="M28,37 L36,37 L35.5,45 L28.5,45 Z" fill="#dda082" stroke="#070a14" stroke-width="1.3"/>
    <!-- Cyber choker -->
    <rect x="27.5" y="40.5" width="9" height="2.4" rx="1" fill="#0b1120" stroke="#00f0ff" stroke-width="0.9"/>

    <!-- Face -->
    <path d="M22,23 C22,14.5 42,14.5 42,23 L41,32 C40,37 36,40 32,40 C28,40 24,37 23,32 Z" fill="url(#hzp-al-skin)" stroke="#070a14" stroke-width="1.6"/>

    <!-- Asymmetrical sleek cyberpunk bob hair -->
    <path d="M17.5,27 C17,15 24,9.5 33,10 C42,10.5 47,16.5 46,29 C45,35 43,39 41.5,41 C42,35 42.5,29 41,23 C39,18 33,17 28,19.5 C24.5,21.5 22,26 21,34 C19.5,33 18,30.5 17.5,27 Z" fill="#111830" stroke="#070a14" stroke-width="1.6" stroke-linejoin="round"/>
    <!-- Neon cyan & magenta hair streaks -->
    <path d="M20,21 C22,14.5 29,12 37,13.5" fill="none" stroke="#00f0ff" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M43,23 C43.5,29 43,34 41.8,38.5" fill="none" stroke="#ff4d8d" stroke-width="1.4" stroke-linecap="round"/>

    <!-- Wrap-around holographic neon AR visor -->
    <path d="M20,24.5 C24,22.8 40,22.8 44,24.5 L43,30.2 C38,31.5 26,31.5 21,30.2 Z" fill="url(#hzp-al-visor)" stroke="#070a14" stroke-width="1.5" stroke-linejoin="round"/>
    <!-- Visor HUD reticle & gloss -->
    <path d="M22.5,26.2 L34,26.2 M37,26.2 L41.5,26.2" stroke="#ffffff" stroke-width="1.2" stroke-linecap="round" opacity="0.9"/>
    <circle cx="36.5" cy="27.8" r="1.4" fill="none" stroke="#ffffff" stroke-width="0.9" opacity="0.85"/>

    <!-- Nose & sharp confident smile -->
    <path d="M32,31.5 L31.6,33.5" stroke="#a66853" stroke-width="1" stroke-linecap="round"/>
    <path d="M29,36 Q32,37.8 35.2,35.6" fill="none" stroke="#d93b6b" stroke-width="1.4" stroke-linecap="round"/>
  </g>
  <rect x="2" y="2" width="60" height="60" rx="12" fill="none" stroke="#00f0ff" stroke-width="2"/>
</svg>`,

  /**
   * K哥 / Brother K (also matches King K) — Binjiang Street Racing King
   * Gold chain, racing headphones, sunset-coral bomber jacket, tinted shades & pompadour.
   */
  brother_k: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" role="img" aria-label="Brother K">
  <defs>
    <clipPath id="hzp-bk-clip"><rect x="2" y="2" width="60" height="60" rx="12"/></clipPath>
    <linearGradient id="hzp-bk-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ff5e3a"/>
      <stop offset="50%" stop-color="#c92a6d"/>
      <stop offset="100%" stop-color="#22123c"/>
    </linearGradient>
    <linearGradient id="hzp-bk-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#fff3a8"/>
      <stop offset="50%" stop-color="#f5b942"/>
      <stop offset="100%" stop-color="#b56c10"/>
    </linearGradient>
    <linearGradient id="hzp-bk-skin" x1="0.1" y1="0" x2="0.9" y2="1">
      <stop offset="0%" stop-color="#f5be92"/>
      <stop offset="65%" stop-color="#d68f60"/>
      <stop offset="100%" stop-color="#a8623d"/>
    </linearGradient>
  </defs>
  <g clip-path="url(#hzp-bk-clip)">
    <rect x="2" y="2" width="60" height="60" fill="url(#hzp-bk-bg)"/>
    <!-- Binjiang speed stripes -->
    <polygon points="2,42 62,10 62,20 2,52" fill="#ffd166" opacity="0.22"/>
    <polygon points="2,54 62,22 62,28 2,60" fill="#ff9f43" opacity="0.18"/>

    <!-- Motorsport bomber jacket -->
    <path d="M6,63 C8,49 16,43 24,42 L40,42 C48,43 56,49 58,63 Z" fill="#181726" stroke="#08080f" stroke-width="1.8"/>
    <!-- Crimson racing shoulder stripes & open tee -->
    <path d="M12,62 L18,45 L24,44 L20,62 Z" fill="#e63946"/>
    <path d="M52,62 L46,45 L40,44 L44,62 Z" fill="#e63946"/>
    <path d="M24,42 L40,42 L38,62 L26,62 Z" fill="#11131c"/>

    <!-- Neck -->
    <path d="M27,36 L37,36 L36.5,45 L27.5,45 Z" fill="#c27c51" stroke="#08080f" stroke-width="1.3"/>

    <!-- Thick 24K gold chain & K medallion -->
    <path d="M23.5,43.5 Q32,56.5 40.5,43.5" fill="none" stroke="url(#hzp-bk-gold)" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M24.8,44 Q32,55.2 39.2,44" fill="none" stroke="#854a06" stroke-width="0.9" stroke-dasharray="2,2"/>
    <polygon points="32,51 35.8,54.8 32,58.6 28.2,54.8" fill="url(#hzp-bk-gold)" stroke="#08080f" stroke-width="1.1"/>
    <circle cx="32" cy="54.8" r="1.1" fill="#fff8d6"/>

    <!-- Street racing headphone band (over top) -->
    <path d="M17.5,27 C17.5,12 46.5,12 46.5,27" fill="none" stroke="#1b2030" stroke-width="3.8" stroke-linecap="round"/>
    <path d="M18.5,26 C18.5,13.5 45.5,13.5 45.5,26" fill="none" stroke="url(#hzp-bk-gold)" stroke-width="1.4" stroke-linecap="round"/>

    <!-- Face -->
    <path d="M21.5,23 C21.5,14.5 42.5,14.5 42.5,23 L42,32 C41.2,37.5 36.8,41 32,41 C27.2,41 22.8,37.5 22,32 Z" fill="url(#hzp-bk-skin)" stroke="#08080f" stroke-width="1.7"/>

    <!-- Styled pompadour hair -->
    <path d="M21,23 C20,16 24,11 33,10.5 C39,10.2 43.5,13 43,19.5 C40,16.5 33,16 27,18 C24,19 22,21 21,23 Z" fill="#14141f" stroke="#08080f" stroke-width="1.5"/>
    <path d="M25,14 C30,12 36,12 40.5,14.5" fill="none" stroke="#ff9f43" stroke-width="1.2" stroke-linecap="round" opacity="0.8"/>

    <!-- Chunky gold & obsidian headphone earcups -->
    <rect x="15.5" y="23.5" width="5.5" height="10.5" rx="2.6" fill="#181c29" stroke="url(#hzp-bk-gold)" stroke-width="1.5"/>
    <rect x="43" y="23.5" width="5.5" height="10.5" rx="2.6" fill="#181c29" stroke="url(#hzp-bk-gold)" stroke-width="1.5"/>
    <line x1="18.2" y1="26" x2="18.2" y2="31.5" stroke="#ff6b4a" stroke-width="1.3" stroke-linecap="round"/>
    <line x1="45.8" y1="26" x2="45.8" y2="31.5" stroke="#ff6b4a" stroke-width="1.3" stroke-linecap="round"/>

    <!-- Sporty sunset-tinted racing shades -->
    <path d="M22,25.2 L42,25.2 L41,30.2 C38,31.2 34.5,30.8 33.2,28.8 L30.8,28.8 C29.5,30.8 26,31.2 23,30.2 Z" fill="#2b0d24" stroke="url(#hzp-bk-gold)" stroke-width="1.35" stroke-linejoin="round"/>
    <path d="M24,29.2 L28,26 M35.5,29.2 L39.5,26" stroke="#ff9f43" stroke-width="1.25" stroke-linecap="round" opacity="0.9"/>

    <!-- Confident grin -->
    <path d="M28,35.6 Q32,38.4 36.4,35.2" fill="#ffffff" stroke="#08080f" stroke-width="1.2" stroke-linecap="round"/>
  </g>
  <rect x="2" y="2" width="60" height="60" rx="12" fill="none" stroke="#ffd166" stroke-width="2"/>
</svg>`,

  /**
   * 铁骑指挥 / Patrol Dispatch — Hangzhou Interceptor HQ
   * Sleek white-and-navy Hangzhou Interceptor helmet, glossy visor reflecting sirens, red/blue badge.
   */
  patrol_dispatch: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" role="img" aria-label="Patrol Dispatch">
  <defs>
    <clipPath id="hzp-pd-clip"><rect x="2" y="2" width="60" height="60" rx="12"/></clipPath>
    <linearGradient id="hzp-pd-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#09152b"/>
      <stop offset="50%" stop-color="#10254a"/>
      <stop offset="100%" stop-color="#081122"/>
    </linearGradient>
    <radialGradient id="hzp-pd-red" cx="0.16" cy="0.22" r="0.48">
      <stop offset="0%" stop-color="#ff2e4c" stop-opacity="0.85"/>
      <stop offset="100%" stop-color="#ff2e4c" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="hzp-pd-blue" cx="0.84" cy="0.22" r="0.48">
      <stop offset="0%" stop-color="#1ea7ff" stop-opacity="0.85"/>
      <stop offset="100%" stop-color="#1ea7ff" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="hzp-pd-shell" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#f8fbff"/>
      <stop offset="55%" stop-color="#dbe6f5"/>
      <stop offset="100%" stop-color="#8da2bf"/>
    </linearGradient>
    <linearGradient id="hzp-pd-visor" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#ff3352"/>
      <stop offset="35%" stop-color="#0c182c"/>
      <stop offset="65%" stop-color="#0c182c"/>
      <stop offset="100%" stop-color="#1ea7ff"/>
    </linearGradient>
  </defs>
  <g clip-path="url(#hzp-pd-clip)">
    <rect x="2" y="2" width="60" height="60" fill="url(#hzp-pd-bg)"/>
    <rect x="2" y="2" width="60" height="60" fill="url(#hzp-pd-red)"/>
    <rect x="2" y="2" width="60" height="60" fill="url(#hzp-pd-blue)"/>
    <!-- Tactical radar rings -->
    <circle cx="32" cy="30" r="22" fill="none" stroke="#38bdf8" stroke-width="0.7" opacity="0.25" stroke-dasharray="3,3"/>
    <circle cx="32" cy="30" r="15" fill="none" stroke="#38bdf8" stroke-width="0.7" opacity="0.2"/>

    <!-- Armored Patrol Interceptor shoulders & uniform -->
    <path d="M6,63 C8,49 16,44 25,42 L39,42 C48,44 56,49 58,63 Z" fill="#0d2140" stroke="#050b16" stroke-width="1.8"/>
    <!-- Tactical silver/gold shoulder epaulettes -->
    <path d="M12,48 L21,45 L22,49 L13,52 Z" fill="#1e3a66" stroke="#f5b942" stroke-width="1.1"/>
    <path d="M52,48 L43,45 L42,49 L51,52 Z" fill="#1e3a66" stroke="#f5b942" stroke-width="1.1"/>

    <!-- Red/Blue Patrol Shield Badge on chest -->
    <path d="M27,48 L37,48 L37,55 C37,58.5 32,60.5 32,60.5 C32,60.5 27,58.5 27,55 Z" fill="#09152b" stroke="#ffd166" stroke-width="1.3"/>
    <path d="M28.2,49.2 L32,49.2 L32,59 C30,58.2 28.2,56.6 28.2,54.8 Z" fill="#ff2e4c"/>
    <path d="M32,49.2 L35.8,49.2 L35.8,54.8 C35.8,56.6 34,58.2 32,59 Z" fill="#1ea7ff"/>
    <polygon points="32,51.2 33,53.4 35.2,53.6 33.5,55 34,57.2 32,56 30,57.2 30.5,55 28.8,53.6 31,53.4" fill="#ffe58f"/>

    <!-- Hangzhou Interceptor Helmet -->
    <path d="M17.5,28 C17.5,14.5 24,9.5 32,9.5 C40,9.5 46.5,14.5 46.5,28 C46.5,35.5 42,42 36.5,43.5 L27.5,43.5 C22,42 17.5,35.5 17.5,28 Z" fill="url(#hzp-pd-shell)" stroke="#050b16" stroke-width="1.8"/>
    <!-- Navy racing stripe & crest on helmet crown -->
    <path d="M29,10 L35,10 L34,20 L30,20 Z" fill="#0d2140"/>
    <rect x="30.8" y="12.5" width="2.4" height="5" rx="1" fill="#f5b942"/>
    <!-- Side helmet red/blue strobe pods -->
    <rect x="15.5" y="24" width="3" height="7" rx="1.2" fill="#ff2e4c" stroke="#050b16" stroke-width="1"/>
    <rect x="45.5" y="24" width="3" height="7" rx="1.2" fill="#1ea7ff" stroke="#050b16" stroke-width="1"/>

    <!-- Glossy dark tactical visor with dual siren reflections -->
    <path d="M20.5,23 C25,20.5 39,20.5 43.5,23 L42.5,32.5 C38,34.5 26,34.5 21.5,32.5 Z" fill="url(#hzp-pd-visor)" stroke="#050b16" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M23,24.8 C27,23.2 33,23 38,24.2" fill="none" stroke="#ffffff" stroke-width="1.35" stroke-linecap="round" opacity="0.82"/>
    <!-- Chin guard & comms boom -->
    <path d="M24,37.5 L40,37.5 L37.5,42.5 L26.5,42.5 Z" fill="#13294b" stroke="#050b16" stroke-width="1.2"/>
    <path d="M45,32 Q42,38 35,39.5" fill="none" stroke="#cbd5e1" stroke-width="1.3" stroke-linecap="round"/>
    <circle cx="34.5" cy="39.5" r="1.4" fill="#00f0ff"/>
  </g>
  <rect x="2" y="2" width="60" height="60" rx="12" fill="none" stroke="#1ea7ff" stroke-width="2"/>
</svg>`,

  /**
   * 地标人文 / Default Hangzhou Emblem
   * Golden InterContinental Golden Globe + Leifeng Pagoda silhouette + West Lake jade ripples.
   */
  hangzhou_default: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" role="img" aria-label="Hangzhou Emblem">
  <defs>
    <clipPath id="hzp-hz-clip"><rect x="2" y="2" width="60" height="60" rx="12"/></clipPath>
    <linearGradient id="hzp-hz-bg" x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0%" stop-color="#131c38"/>
      <stop offset="48%" stop-color="#5c2444"/>
      <stop offset="76%" stop-color="#ff7a45"/>
      <stop offset="100%" stop-color="#0b4f54"/>
    </linearGradient>
    <radialGradient id="hzp-hz-globe" cx="0.38" cy="0.32" r="0.65">
      <stop offset="0%" stop-color="#fff6bf"/>
      <stop offset="45%" stop-color="#f5b942"/>
      <stop offset="100%" stop-color="#b85c14"/>
    </radialGradient>
    <linearGradient id="hzp-hz-water" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#1ee3cf"/>
      <stop offset="100%" stop-color="#072c38"/>
    </linearGradient>
  </defs>
  <g clip-path="url(#hzp-hz-clip)">
    <rect x="2" y="2" width="60" height="60" fill="url(#hzp-hz-bg)"/>
    <!-- Golden Globe (大金球) rising like a neon Vice sun -->
    <circle cx="32" cy="27" r="16.5" fill="url(#hzp-hz-globe)" stroke="#ffe599" stroke-width="1.3"/>
    <!-- Architectural latitude/longitude grid on Golden Globe -->
    <ellipse cx="32" cy="27" rx="16.5" ry="6" fill="none" stroke="#8f4508" stroke-width="0.9" opacity="0.65"/>
    <ellipse cx="32" cy="27" rx="16.5" ry="11.5" fill="none" stroke="#8f4508" stroke-width="0.8" opacity="0.5"/>
    <ellipse cx="32" cy="27" rx="7.5" ry="16.5" fill="none" stroke="#8f4508" stroke-width="0.9" opacity="0.55"/>

    <!-- Tiered Leifeng Pagoda (雷峰塔) silhouette foreground -->
    <g fill="#121828" stroke="#ffd166" stroke-width="0.9" stroke-linejoin="round">
      <!-- Spire -->
      <line x1="32" y1="11" x2="32" y2="16.5" stroke="#ffe599" stroke-width="1.4" stroke-linecap="round"/>
      <!-- Tier 1 -->
      <polygon points="27,20 32,16 37,20"/>
      <rect x="29" y="20" width="6" height="3.2"/>
      <!-- Tier 2 -->
      <polygon points="24.5,26.2 32,22.2 39.5,26.2"/>
      <rect x="27.2" y="26.2" width="9.6" height="3.6"/>
      <!-- Tier 3 -->
      <polygon points="22,33 32,28.8 42,33"/>
      <rect x="25.2" y="33" width="13.6" height="4.2"/>
      <!-- Base -->
      <polygon points="19.5,40.5 32,36.2 44.5,40.5"/>
      <rect x="23" y="40.5" width="18" height="4.5"/>
    </g>
    <!-- Glowing warm lantern windows on pagoda -->
    <rect x="31" y="20.8" width="2" height="1.8" fill="#ffe58f"/>
    <rect x="30.8" y="27.1" width="2.4" height="2" fill="#ffe58f"/>
    <rect x="30.6" y="34" width="2.8" height="2.4" fill="#ffe58f"/>

    <!-- West Lake water horizon & Broken Bridge arch -->
    <rect x="2" y="44" width="60" height="20" fill="url(#hzp-hz-water)"/>
    <path d="M4,45 Q32,38 60,45" fill="none" stroke="#101828" stroke-width="2.6"/>
    <path d="M8,45 Q32,39.5 56,45" fill="none" stroke="#2ef5d0" stroke-width="1" opacity="0.8"/>
    <!-- Neon golden & jade reflections on water -->
    <line x1="20" y1="49" x2="44" y2="49" stroke="#ffd166" stroke-width="1.6" stroke-linecap="round" opacity="0.9"/>
    <line x1="24" y1="53" x2="40" y2="53" stroke="#ff9f43" stroke-width="1.4" stroke-linecap="round" opacity="0.8"/>
    <line x1="28" y1="57" x2="36" y2="57" stroke="#ffffff" stroke-width="1.1" stroke-linecap="round" opacity="0.75"/>

    <!-- Corner sparkle stars -->
    <path d="M12,12 L13,14.5 L15.5,15.5 L13,16.5 L12,19 L11,16.5 L8.5,15.5 L11,14.5 Z" fill="#ffe599" opacity="0.85"/>
    <circle cx="52" cy="14" r="1.4" fill="#2ef5d0" opacity="0.9"/>
  </g>
  <rect x="2" y="2" width="60" height="60" rx="12" fill="none" stroke="#f5b942" stroke-width="2"/>
</svg>`,
};

function resolvePortraitKey(speakerName: string): PortraitKey {
  const raw = (speakerName || '').trim();
  if (!raw) return 'hangzhou_default';
  const lower = raw.toLowerCase();

  // 1. Direct protagonist match: 陈霄 / Chen Xiao
  if (raw.includes('陈霄') || lower.includes('chen xiao')) {
    return 'chen_xiao';
  }

  // 2. Patrol Dispatch: 铁骑指挥 / Patrol Dispatch / police interceptor comms
  if (
    raw.includes('铁骑') ||
    raw.includes('指挥') ||
    raw.includes('巡逻') ||
    raw.includes('警') ||
    lower.includes('patrol') ||
    lower.includes('dispatch') ||
    lower.includes('police') ||
    lower.includes('interceptor')
  ) {
    return 'patrol_dispatch';
  }

  // 3. Brother K: K哥 / King K / Binjiang Street Racing King
  if (
    raw.includes('K哥') ||
    raw.includes('K 哥') ||
    raw.includes('车会') ||
    raw.includes('约战') ||
    raw.includes('飙车') ||
    lower.includes('k哥') ||
    lower.includes('k 哥') ||
    lower.includes('brother k') ||
    lower.includes('king k') ||
    lower.includes('syndicate') ||
    lower.includes('street duel')
  ) {
    return 'brother_k';
  }

  // 4. A-Lin / Lin Xi: 阿琳 / A-Lin / Qianjiang Cyberpunk Hacker
  if (
    raw.includes('阿琳') ||
    raw.includes('林溪') ||
    raw.includes('黑客') ||
    raw.includes('数据车') ||
    lower.includes('a-lin') ||
    lower.includes('alin') ||
    lower.includes('lin xi') ||
    lower.includes('hacker') ||
    lower.includes('data van')
  ) {
    return 'a_lin';
  }

  // 5. Old Zhou / Hefang Tea Master (also fits tea boss & veteran harbor mentors)
  if (
    raw.includes('老周') ||
    raw.includes('沈老板') ||
    raw.includes('白船长') ||
    raw.includes('茶') ||
    raw.includes('葱包桧') ||
    lower.includes('old zhou') ||
    lower.includes('zhou') ||
    lower.includes('boss shen') ||
    lower.includes('captain bai') ||
    lower.includes('tea')
  ) {
    return 'old_zhou';
  }

  // 6. Allied fixer fallback to Chen Xiao style (e.g. 阿龙 / Ah Long)
  if (
    raw.includes('阿龙') ||
    raw.includes('联络人') ||
    lower.includes('ah long') ||
    lower.includes('fixer')
  ) {
    return 'chen_xiao';
  }

  // 7. Landmark / Culture / Default Hangzhou Golden Globe & Leifeng emblem
  return 'hangzhou_default';
}

/**
 * Returns a crisp 64×64 Rockstar Vice-styled inline SVG portrait for the given speaker name.
 */
export function getCharacterPortraitSvg(speakerName: string): string {
  const key = resolvePortraitKey(speakerName);
  return PORTRAIT_SVGS[key];
}
