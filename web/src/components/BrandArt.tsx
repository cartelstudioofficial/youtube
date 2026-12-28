interface ArtProps {
  className?: string;
}

/** Stylized gamer mascot: original geometric character with headset + controller. */
export function GamerMascot({ className = '' }: ArtProps) {
  return (
    <svg viewBox="0 0 720 900" fill="none" className={className} aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="gm-bg" x1="80" y1="40" x2="620" y2="860" gradientUnits="userSpaceOnUse">
          <stop stopColor="#3A3446" />
          <stop offset="0.55" stopColor="#211E28" />
          <stop offset="1" stopColor="#141318" />
        </linearGradient>
        <linearGradient id="gm-skin" x1="290" y1="250" x2="430" y2="470" gradientUnits="userSpaceOnUse">
          <stop stopColor="#E8D7C4" />
          <stop offset="1" stopColor="#C9AE96" />
        </linearGradient>
        <linearGradient id="gm-hoodie" x1="180" y1="460" x2="560" y2="860" gradientUnits="userSpaceOnUse">
          <stop stopColor="#4B445D" />
          <stop offset="1" stopColor="#2A2733" />
        </linearGradient>
        <linearGradient id="gm-hoodie2" x1="220" y1="520" x2="500" y2="800" gradientUnits="userSpaceOnUse">
          <stop stopColor="#6A5C86" />
          <stop offset="1" stopColor="#3A334A" />
        </linearGradient>
        <linearGradient id="gm-accent" x1="220" y1="180" x2="500" y2="620" gradientUnits="userSpaceOnUse">
          <stop stopColor="#DCCFAE" />
          <stop offset="1" stopColor="#9C89C8" />
        </linearGradient>
        <linearGradient id="gm-screen" x1="300" y1="620" x2="430" y2="760" gradientUnits="userSpaceOnUse">
          <stop stopColor="#BDA9E6" />
          <stop offset="1" stopColor="#7C67AE" />
        </linearGradient>
        <radialGradient id="gm-glow" cx="0" cy="0" r="1" gradientTransform="translate(360 360) rotate(90) scale(320 280)">
          <stop stopColor="#A08BCB" stopOpacity="0.55" />
          <stop offset="1" stopColor="#A08BCB" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="gm-glow2" cx="0" cy="0" r="1" gradientTransform="translate(360 700) rotate(90) scale(140 180)">
          <stop stopColor="#DCCFAE" stopOpacity="0.20" />
          <stop offset="1" stopColor="#DCCFAE" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="720" height="900" fill="url(#gm-bg)" />
      <ellipse cx="360" cy="360" rx="320" ry="320" fill="url(#gm-glow)" />
      <ellipse cx="360" cy="700" rx="220" ry="140" fill="url(#gm-glow2)" />

      {/* background geometry */}
      <circle cx="360" cy="340" r="250" stroke="#DCCFAE" strokeOpacity="0.14" strokeWidth="1.5" />
      <circle cx="360" cy="340" r="300" stroke="#B7A6D8" strokeOpacity="0.10" strokeWidth="1" />
      <path d="M90 700L630 560" stroke="#DCCFAE" strokeOpacity="0.10" strokeWidth="1" />
      <path d="M90 760L630 620" stroke="#DCCFAE" strokeOpacity="0.07" strokeWidth="1" />
      <path d="M70 120H150M70 120V200" stroke="#DCCFAE" strokeOpacity="0.35" strokeWidth="1.5" />
      <path d="M650 780H570M650 780V700" stroke="#DCCFAE" strokeOpacity="0.35" strokeWidth="1.5" />
      <text x="78" y="170" fill="#DCCFAE" fillOpacity="0.42" fontSize="13" fontFamily="ui-monospace, SFMono-Regular, monospace" letterSpacing="6">CARTEL PLAY</text>
      <text x="78" y="192" fill="#B7A6D8" fillOpacity="0.45" fontSize="11" fontFamily="ui-monospace, SFMono-Regular, monospace" letterSpacing="5">PLAYER ONE</text>

      {/* desk glow */}
      <ellipse cx="360" cy="760" rx="240" ry="48" fill="#000" fillOpacity="0.25" />

      {/* hoodie/body */}
      <path d="M165 900C165 740 225 610 300 560L360 595L420 560C495 610 555 740 555 900H165Z" fill="url(#gm-hoodie)" />
      <path d="M165 900C165 740 225 610 300 560L360 595L420 560C495 610 555 740 555 900" stroke="#DCCFAE" strokeOpacity="0.18" strokeWidth="1.5" />
      <path d="M300 560L360 660L420 560" fill="url(#gm-hoodie2)" fillOpacity="0.55" />
      <path d="M300 560L360 660L420 560" stroke="#B7A6D8" strokeOpacity="0.35" strokeWidth="1.5" />
      <path d="M360 660V900" stroke="#DCCFAE" strokeOpacity="0.08" strokeWidth="1" />
      <path d="M262 640C292 610 324 598 360 598C396 598 428 610 458 640" stroke="#DCCFAE" strokeOpacity="0.16" strokeWidth="1.2" />
      {/* hoodie logo */}
      <path d="M360 690L382 712L360 734L338 712Z" stroke="#DCCFAE" strokeOpacity="0.55" strokeWidth="1.5" />
      <path d="M353 712H367" stroke="#DCCFAE" strokeOpacity="0.65" strokeWidth="1.5" strokeLinecap="round" />

      {/* neck */}
      <path d="M325 470H395V575L360 592L325 575V470Z" fill="#D2B8A3" />

      {/* ears */}
      <ellipse cx="276" cy="345" rx="18" ry="24" fill="#D8C2AE" />
      <ellipse cx="444" cy="345" rx="18" ry="24" fill="#D8C2AE" />

      {/* head */}
      <path d="M282 330C282 248 314 198 360 198C406 198 438 248 438 330C438 418 412 476 360 492C308 476 282 418 282 330Z" fill="url(#gm-skin)" />
      <path d="M286 300C286 250 312 210 360 205C408 210 434 250 434 300C434 314 430 330 420 340C404 320 386 314 360 314C334 314 316 320 300 340C290 330 286 314 286 300Z" fill="#2E2A35" />
      {/* hair fringe */}
      <path d="M300 320C322 298 340 292 360 292C380 292 398 298 420 320" stroke="#3A3542" strokeWidth="10" strokeLinecap="round" />

      {/* eyebrows */}
      <path d="M318 338C332 330 346 328 356 332" stroke="#5A4D45" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M402 338C388 330 374 328 364 332" stroke="#5A4D45" strokeWidth="2.4" strokeLinecap="round" />
      {/* eyes */}
      <path d="M322 360C334 352 348 352 360 358C348 366 334 366 322 360Z" fill="#F3EEE7" />
      <path d="M398 360C386 352 372 352 360 358C372 366 386 366 398 360Z" fill="#F3EEE7" />
      <circle cx="342" cy="359" r="5.5" fill="#3A2F2A" />
      <circle cx="378" cy="359" r="5.5" fill="#3A2F2A" />
      <circle cx="344" cy="357" r="1.8" fill="#F3EEE7" />
      <circle cx="380" cy="357" r="1.8" fill="#F3EEE7" />
      {/* nose */}
      <path d="M360 352V398C352 404 352 412 360 416C368 412 368 404 360 398" stroke="#A88978" strokeWidth="2.2" strokeLinecap="round" />
      {/* mouth */}
      <path d="M342 438C352 446 368 446 378 438" stroke="#8F6F62" strokeWidth="2.4" strokeLinecap="round" />
      {/* cheek warmth */}
      <ellipse cx="322" cy="398" rx="14" ry="8" fill="#D89E93" fillOpacity="0.18" />
      <ellipse cx="398" cy="398" rx="14" ry="8" fill="#D89E93" fillOpacity="0.18" />

      {/* headset */}
      <path d="M272 350C272 245 305 185 360 185C415 185 448 245 448 350" stroke="url(#gm-accent)" strokeWidth="10" strokeLinecap="round" />
      <path d="M272 350C272 245 305 185 360 185C415 185 448 245 448 350" stroke="#F3EEE7" strokeOpacity="0.18" strokeWidth="1.5" strokeLinecap="round" />
      <rect x="246" y="312" width="44" height="92" rx="18" fill="#24222B" stroke="#B7A6D8" strokeWidth="2" />
      <rect x="430" y="312" width="44" height="92" rx="18" fill="#24222B" stroke="#B7A6D8" strokeWidth="2" />
      <rect x="254" y="326" width="28" height="64" rx="12" fill="#8A74C4" fillOpacity="0.28" />
      <rect x="438" y="326" width="28" height="64" rx="12" fill="#8A74C4" fillOpacity="0.28" />
      <path d="M474 372C505 388 518 420 510 458" stroke="#B7A6D8" strokeWidth="3" strokeLinecap="round" />
      <rect x="496" y="454" width="34" height="16" rx="7" fill="#24222B" stroke="#DCCFAE" strokeWidth="1.2" />

      {/* controller */}
      <path d="M238 650C238 622 258 602 286 602H434C462 602 482 622 482 650L496 718C500 744 484 764 458 764C440 764 426 754 416 736L398 706H322L304 736C294 754 280 764 262 764C236 764 220 744 224 718L238 650Z" fill="#201F27" stroke="#B7A6D8" strokeOpacity="0.7" strokeWidth="2" />
      <path d="M286 640H336M311 615V665" stroke="#E7E1D7" strokeOpacity="0.85" strokeWidth="4" strokeLinecap="round" />
      <circle cx="414" cy="632" r="9" fill="#B7A6D8" />
      <circle cx="442" cy="652" r="9" fill="#DCCFAE" />
      <circle cx="414" cy="672" r="9" fill="#8A74C4" />
      <circle cx="386" cy="652" r="9" fill="#9A948B" />
      <rect x="344" y="644" width="32" height="14" rx="7" fill="#121116" stroke="#B7A6D8" strokeOpacity="0.4" />
      <path d="M360 682C392 682 414 696 430 726" stroke="#DCCFAE" strokeOpacity="0.18" strokeWidth="2" />

      {/* hands/arms */}
      <path d="M228 660C196 652 170 668 164 700C158 732 176 754 206 760" stroke="#D2B8A3" strokeWidth="18" strokeLinecap="round" />
      <path d="M492 660C524 652 550 668 556 700C562 732 544 754 514 760" stroke="#D2B8A3" strokeWidth="18" strokeLinecap="round" />
      <path d="M206 760C224 768 240 764 252 748" stroke="#D2B8A3" strokeWidth="18" strokeLinecap="round" />
      <path d="M514 760C496 768 480 764 468 748" stroke="#D2B8A3" strokeWidth="18" strokeLinecap="round" />

      {/* shoulder light */}
      <path d="M214 760C250 736 296 724 360 724C424 724 470 736 506 760" stroke="#DCCFAE" strokeOpacity="0.10" strokeWidth="1.2" />
    </svg>
  );
}

/** Compact emblem used in loading screens. */
export function LoadingCrest({ className = '' }: ArtProps) {
  return (
    <svg viewBox="0 0 120 120" fill="none" className={className} aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="lc-g" x1="20" y1="16" x2="100" y2="104" gradientUnits="userSpaceOnUse">
          <stop stopColor="#EFE6D6" />
          <stop offset="0.5" stopColor="#B9A4ED" />
          <stop offset="1" stopColor="#6E58A8" />
        </linearGradient>
      </defs>
      <path d="M60 10L98 28V60C98 82 84 98 60 108C36 98 22 82 22 60V28L60 10Z" stroke="url(#lc-g)" strokeWidth="2.2" />
      <path d="M60 24L86 36V60C86 76 75.5 88 60 95C44.5 88 34 76 34 60V36L60 24Z" stroke="url(#lc-g)" strokeOpacity="0.35" strokeWidth="1.2" />
      <path d="M72 47C69 43.5 64.8 41.5 60.1 41.5C51.2 41.5 44.5 49 44.5 59.5C44.5 70 51.2 77.5 60.1 77.5C65 77.5 69.3 75.3 72.3 71.5" stroke="url(#lc-g)" strokeWidth="3" strokeLinecap="round" />
      <path d="M60 51L67 59.5L60 68L53 59.5L60 51Z" fill="#D8CCB8" />
    </svg>
  );
}
