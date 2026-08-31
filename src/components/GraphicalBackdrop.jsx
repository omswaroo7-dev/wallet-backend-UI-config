import { memo, useMemo } from 'react';
import { useLocation } from 'react-router-dom';

const ROUTE_SCENES = [
  ['/dashboard', 'home'],
  ['/activity', 'activity'],
  ['/transfer', 'transfer'],
  ['/savings', 'vaults'],
  ['/wallet-ai', 'budget'],
  ['/guardian', 'ai'],
  ['/wallet', 'wallet'],
  ['/settings', 'settings'],
];

const resolveScene = (pathname) => ROUTE_SCENES.find(([prefix]) => pathname.startsWith(prefix))?.[1] || 'home';

function CircuitField() {
  return (
    <svg className="graphical-circuit-field" viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="circuitGold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--accent-primary)" stopOpacity="0" />
          <stop offset="0.46" stopColor="var(--accent-hover)" stopOpacity="0.74" />
          <stop offset="1" stopColor="var(--accent-primary)" stopOpacity="0" />
        </linearGradient>
        <filter id="softGlow" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="4" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <g className="circuit-lines" fill="none" stroke="url(#circuitGold)" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M-40 620 H140 L208 552 H328 L392 488 H542" />
        <path d="M-20 694 H188 L244 638 H410 L466 582 H648" />
        <path d="M28 760 H238 L294 704 H512 L578 638 H760" />
        <path d="M808 44 H980 L1038 102 H1240" />
        <path d="M734 104 H924 L996 176 H1218" />
        <path d="M866 234 H1048 L1112 298 H1248" />
      </g>
      <g className="circuit-nodes" fill="var(--bg-primary)" stroke="var(--accent-hover)" strokeWidth="2" filter="url(#softGlow)">
        <circle cx="208" cy="552" r="5" />
        <circle cx="392" cy="488" r="5" />
        <circle cx="244" cy="638" r="5" />
        <circle cx="466" cy="582" r="5" />
        <circle cx="294" cy="704" r="5" />
        <circle cx="578" cy="638" r="5" />
        <circle cx="996" cy="176" r="5" />
        <circle cx="1112" cy="298" r="5" />
      </g>
    </svg>
  );
}

const GraphicalBackdrop = memo(function GraphicalBackdrop() {
  const { pathname } = useLocation();
  const scene = useMemo(() => resolveScene(pathname), [pathname]);

  return (
    <div className="graphical-backdrop" data-scene={scene} aria-hidden="true">
      <div className="graphical-noise" />
      <div className="graphical-grid" />
      <div className="graphical-orb graphical-orb-a" />
      <div className="graphical-orb graphical-orb-b" />
      <div className="graphical-orb graphical-orb-c" />
      <CircuitField />
      <div className="graphical-vignette" />
    </div>
  );
});

export default GraphicalBackdrop;
