/**
 * The workstation scene on the login page. Decoration only — it holds no
 * real figures, because nobody is signed in when it is on screen.
 *
 * Drawn as flat SVG so it stays sharp at any size and needs no image file.
 */
export function LoginArt({ className = '' }) {
  return (
    <svg
      viewBox="0 0 480 320"
      className={className}
      role="img"
      aria-label="A manager seen from behind at a desk, with a sales chart on screen and small chart cards floating around"
    >
      <path d="M0 234c70-26 120 10 196-12 70-20 128 22 284-6v104H0z" fill="#ffffff" opacity="0.06" />
      <ellipse cx="240" cy="306" rx="210" ry="12" fill="#241f52" opacity="0.5" />

      <rect x="34" y="112" width="68" height="88" rx="9" fill="#5a4fd0" />
      <rect x="45" y="124" width="34" height="6" rx="3" fill="#b4abf6" />
      <rect x="45" y="138" width="46" height="6" rx="3" fill="#8d83ef" />
      <rect x="45" y="154" width="46" height="34" rx="5" fill="#6f64e0" />
      <rect x="378" y="112" width="68" height="88" rx="9" fill="#5a4fd0" />
      <rect x="389" y="124" width="40" height="6" rx="3" fill="#b4abf6" />
      <rect x="389" y="138" width="28" height="6" rx="3" fill="#8d83ef" />
      <rect x="389" y="154" width="46" height="34" rx="5" fill="#6f64e0" />

      <rect x="150" y="76" width="180" height="108" rx="11" fill="#2f2a63" />
      <rect x="159" y="85" width="162" height="90" rx="6" fill="#6f64e0" />
      <rect x="171" y="96" width="58" height="7" rx="3.5" fill="#d7d1fb" />
      <rect x="171" y="108" width="34" height="5" rx="2.5" fill="#a79efb" opacity="0.8" />
      <rect x="173" y="136" width="17" height="24" rx="4" fill="#b4abf6" />
      <rect x="198" y="124" width="17" height="36" rx="4" fill="#b4abf6" />
      <rect x="223" y="114" width="17" height="46" rx="4" fill="#b4abf6" />
      <rect x="248" y="130" width="17" height="30" rx="4" fill="#b4abf6" />
      <rect x="273" y="104" width="17" height="56" rx="4" fill="#f2b35d" />
      <rect x="171" y="163" width="126" height="3" rx="1.5" fill="#cfc9fb" opacity="0.55" />
      <rect x="228" y="184" width="14" height="16" fill="#2f2a63" />

      <rect x="62" y="212" width="356" height="14" rx="7" fill="#a39bf2" />
      <rect x="62" y="226" width="356" height="6" rx="3" fill="#8077e0" />
      <rect x="86" y="232" width="13" height="62" rx="6" fill="#8e85ec" />
      <rect x="381" y="232" width="13" height="62" rx="6" fill="#8e85ec" />
      <rect x="178" y="201" width="124" height="10" rx="5" fill="#cfc9fb" />
      <rect x="312" y="196" width="17" height="15" rx="3" fill="#f2b35d" />
      <path d="M440 296c-4-24-6-41-6-51h28c0 10-2 27-6 51z" fill="#3b3486" />
      <path d="M448 245c0-24 9-41 26-48-4 24-12 39-26 48z" fill="#4bb894" />
      <path d="M448 245c0-20-9-35-23-42 4 20 11 34 23 42z" fill="#3fa283" />

      <rect x="232" y="158" width="20" height="24" rx="9" fill="#f0b89a" />
      <rect x="202" y="176" width="80" height="104" rx="28" fill="#f4c14e" />
      <circle cx="242" cy="148" r="27" fill="#2b2440" />
      <circle cx="242" cy="125" r="13" fill="#241f3a" />
      <path
        d="M217 152c0-16 11-27 25-27s25 11 25 27c0 6-2 11-4 14 2-18-7-27-21-27s-23 9-21 27c-2-3-4-8-4-14z"
        fill="#241f3a"
      />

      <rect x="186" y="226" width="112" height="92" rx="24" fill="#3b31a0" />
      <rect x="196" y="236" width="92" height="62" rx="18" fill="#453ab0" />
      <rect x="236" y="300" width="13" height="14" rx="6" fill="#2b2470" />
      <ellipse cx="242" cy="314" rx="44" ry="9" fill="#2b2470" />

      <g>
        <rect x="60" y="40" width="64" height="50" rx="11" fill="#ffffff" />
        <circle cx="80" cy="65" r="11" fill="none" stroke="#ded9fa" strokeWidth="6" />
        <circle
          cx="80"
          cy="65"
          r="11"
          fill="none"
          stroke="#f2b35d"
          strokeWidth="6"
          strokeDasharray="26 43"
          transform="rotate(-90 80 65)"
        />
        <rect x="98" y="56" width="18" height="5" rx="2.5" fill="#cfc9fb" />
        <rect x="98" y="66" width="12" height="5" rx="2.5" fill="#e6e2fb" />
      </g>
      <g>
        <rect x="156" y="14" width="68" height="48" rx="11" fill="#ffffff" />
        <rect x="166" y="24" width="30" height="5" rx="2.5" fill="#cfc9fb" />
        <rect x="166" y="42" width="9" height="10" rx="2.5" fill="#b4abf6" />
        <rect x="180" y="35" width="9" height="17" rx="2.5" fill="#5546e0" />
        <rect x="194" y="39" width="9" height="13" rx="2.5" fill="#b4abf6" />
        <rect x="208" y="31" width="9" height="21" rx="2.5" fill="#f2b35d" />
      </g>
      <g>
        <rect x="286" y="10" width="72" height="50" rx="11" fill="#ffffff" />
        <polyline
          points="296,46 312,32 326,40 348,20"
          fill="none"
          stroke="#f2b35d"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="312" cy="32" r="3.5" fill="#5546e0" />
        <circle cx="348" cy="20" r="3.5" fill="#5546e0" />
      </g>
      <g>
        <circle cx="398" cy="58" r="22" fill="#4bb894" />
        <path
          d="M389 58l6 6 12-13"
          fill="none"
          stroke="#ffffff"
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
      <circle cx="140" cy="94" r="5" fill="#ffffff" opacity="0.3" />
      <circle cx="256" cy="52" r="4" fill="#ffffff" opacity="0.28" />
      <circle cx="366" cy="86" r="3.5" fill="#ffffff" opacity="0.3" />
    </svg>
  );
}

export default LoginArt;