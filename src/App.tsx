import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchAndBuildBust } from './lib/modelLoader';
import { startStageEngine } from './lib/stageEngine';

const RING_DOT_COUNT = 96;
const RING_RADIUS = 92;

interface RingDot {
  cx: number;
  cy: number;
  frac: number;
}

export default function App() {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [phase, setPhase] = useState<'loading' | 'ready'>('loading');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(false);

  const ringDots = useMemo<RingDot[]>(() => {
    const dots: RingDot[] = [];
    for (let i = 0; i < RING_DOT_COUNT; i++) {
      const angle = (i / RING_DOT_COUNT) * Math.PI * 2 - Math.PI / 2;
      dots.push({
        cx: Number((RING_RADIUS * Math.cos(angle)).toFixed(2)),
        cy: Number((RING_RADIUS * Math.sin(angle)).toFixed(2)),
        frac: i / RING_DOT_COUNT,
      });
    }
    return dots;
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let holdTimer = 0;
    let stopEngine: (() => void) | null = null;
    let cancelled = false;

    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;

    fetchAndBuildBust((p) => {
      if (!cancelled) {
        setProgress(p);
      }
    }, controller.signal)
      .then((bustData) => {
        if (cancelled) return;
        setProgress(1);

        const beginStage = () => {
          if (cancelled || !stageRef.current) return;
          stopEngine = startStageEngine({
            container: stageRef.current,
            bustData,
            reducedMotion,
            onReady: () => {
              if (!cancelled) {
                setPhase('ready');
              }
            },
          });
        };

        if (reducedMotion) {
          beginStage();
        } else {
          holdTimer = window.setTimeout(beginStage, 380);
        }
      })
      .catch((err) => {
        if (cancelled || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        setError(true);
      });

    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(holdTimer);
      stopEngine?.();
    };
  }, []);

  const pctValue = Math.round(progress * 100);
  const counterText = error
    ? 'Could not load'
    : String(pctValue).padStart(3, '0');

  return (
    <main className="page" data-phase={phase}>
      <div
        className="stage"
        aria-hidden="true"
        ref={stageRef}
        data-testid="webgl-stage"
      />
      <div
        className="loader"
        role="progressbar"
        aria-label="Loading the particles"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pctValue}
      >
        <svg className="ring" viewBox="-110 -110 220 220" aria-hidden="true">
          {ringDots.map((dot, idx) => (
            <circle
              key={idx}
              cx={dot.cx}
              cy={dot.cy}
              r={dot.frac < progress ? 2.2 : 1.6}
              data-on={dot.frac < progress ? '' : undefined}
            />
          ))}
        </svg>
        <span className="counter" data-error={error ? 'true' : undefined}>
          {counterText}
        </span>
        <span className="label">
          {error ? 'Refresh to try again' : '66,000 particles'}
        </span>
      </div>
      <a className="logo" href="./">
        Ghost.
      </a>
      <h1 className="name">GHOST.exe</h1>
      <p className="tagline">Beyond the firewall.</p>
      <p className="hint">Move the light</p>
      <a className="pill" href="#how-this-page-was-made">
        How this page was made →
      </a>
    </main>
  );
}
