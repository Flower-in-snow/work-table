import '@fontsource/source-serif-4/latin-400.css';
import '@fontsource/source-serif-4/latin-500.css';
import '@fontsource/inter/latin-400.css';
import './splash.css';
import {
  FALLBACK_SPLASH_ANCHORS,
  type SplashAnchors,
  type SplashInitPayload,
  type ThemeMode,
} from '@workingtable/shared';

const EASE_GENTLE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const EASE_STROKE = 'cubic-bezier(0.65, 0, 0.35, 1)';

const T_MIN_MS = 2700;
const REDUCED_MIN_MS = 800;
const WAIT_HINT_MS = 10_000;
const FONT_TIMEOUT_MS = 600;
const HANDOFF_DURATION_MS = 800;
const PREVIEW_LOOP_HOLD_MS = 1000;

const ACCENT_BY_THEME: Record<ThemeMode, string> = {
  light: '#d97757',
  dark: '#e08a6c',
};

const CREAM = '#FBF5EC';
const CREAM_TRANSPARENT = 'rgba(251, 245, 236, 0)';
const CLAY = '#D97757';

interface DoodleSpec {
  id: string;
  kind: 'stroke' | 'dot';
  dx: number;
  dy: number;
  width: number;
  height: number;
  viewBox: string;
  color: string;
  opacityLight: number;
  opacityDark: number;
  paths?: string[];
  dotRadius?: number;
}

/**
 * 8 product-themed hand-drawn doodles arranged clockwise around Logo center (r = 214..293px),
 * strictly avoiding the Wordmark + Tagline safe rect (x in [-168, 168], y in [60, 195]).
 * Four-point sparkles are 4-point concave diamonds (✦), never multi-petal starbursts.
 */
const DOODLES: DoodleSpec[] = [
  {
    id: 'dot-top',
    kind: 'dot',
    dx: 64,
    dy: -204,
    width: 10,
    height: 10,
    viewBox: '0 0 10 10',
    color: '#D97757',
    opacityLight: 0.62,
    opacityDark: 0.74,
    dotRadius: 3.6,
  },
  {
    id: 'check',
    kind: 'stroke',
    dx: 198,
    dy: -158,
    width: 28,
    height: 28,
    viewBox: '0 0 28 28',
    color: '#7D9A78',
    opacityLight: 0.68,
    opacityDark: 0.78,
    paths: ['M5 14.5 C8.2 17.8 10.1 20.2 11.4 21.3 C15.2 15.6 19.6 10.4 24.5 6.2'],
  },
  {
    id: 'bookmark',
    kind: 'stroke',
    dx: 292,
    dy: -28,
    width: 28,
    height: 32,
    viewBox: '0 0 28 32',
    color: '#D97757',
    opacityLight: 0.6,
    opacityDark: 0.72,
    paths: [
      'M7.5 4.2 C12.5 3.6 16.8 3.9 21.2 4.5 C21.6 12.2 21.1 20.4 20.8 27.6 L14.1 22.2 L7.2 27.9 C7.0 20.1 7.1 12.0 7.5 4.2 Z',
    ],
  },
  {
    id: 'sparkle-right',
    kind: 'stroke',
    dx: 234,
    dy: 120,
    width: 24,
    height: 24,
    viewBox: '0 0 24 24',
    color: '#C8913A',
    opacityLight: 0.66,
    opacityDark: 0.78,
    paths: [
      'M12 2.5 Q12.8 10.6 21.5 12 Q12.8 13.4 12 21.5 Q11.2 13.4 2.5 12 Q11.2 10.6 12 2.5 Z',
    ],
  },
  {
    id: 'dot-bottom-left',
    kind: 'dot',
    dx: -206,
    dy: 168,
    width: 12,
    height: 12,
    viewBox: '0 0 12 12',
    color: '#6B8CA6',
    opacityLight: 0.58,
    opacityDark: 0.72,
    dotRadius: 4.2,
  },
  {
    id: 'arc-left',
    kind: 'stroke',
    dx: -278,
    dy: 42,
    width: 34,
    height: 24,
    viewBox: '0 0 34 24',
    color: '#8E82A8',
    opacityLight: 0.62,
    opacityDark: 0.76,
    paths: ['M4 17.5 C10.5 6.8 22.5 5.2 30.2 13.2'],
  },
  {
    id: 'clock-left',
    kind: 'stroke',
    dx: -232,
    dy: -112,
    width: 32,
    height: 32,
    viewBox: '0 0 32 32',
    color: '#6B8CA6',
    opacityLight: 0.64,
    opacityDark: 0.76,
    paths: [
      'M16.4 4.2 C23.1 4.0 28.0 9.1 27.7 16.1 C27.4 23.0 22.3 27.9 15.6 27.7 C8.9 27.5 4.1 22.5 4.4 15.7 C4.7 9.0 9.8 4.4 16.4 4.2',
      'M16 9.5 L16 16.2 L21.2 18.6',
    ],
  },
  {
    id: 'sparkle-top-left',
    kind: 'stroke',
    dx: -84,
    dy: -202,
    width: 20,
    height: 20,
    viewBox: '0 0 20 20',
    color: '#C8913A',
    opacityLight: 0.56,
    opacityDark: 0.7,
    paths: [
      'M10 2 Q10.7 8.8 18 10 Q10.7 11.2 10 18 Q9.3 11.2 2 10 Q9.3 8.8 10 2 Z',
    ],
  },
];

interface RenderedDoodle {
  spec: DoodleSpec;
  wrapEl: HTMLDivElement;
  pathEls: SVGPathElement[];
  outX: number;
  outY: number;
}

function getEl<T extends Element>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing splash element #${id}`);
  return el as unknown as T;
}

function getAccent(theme: ThemeMode): string {
  return ACCENT_BY_THEME[theme];
}

function parseQueryConfig(): {
  preview: boolean;
  theme: ThemeMode;
  readyMs: number;
  reducedOverride: boolean | null;
  maximized: boolean;
} {
  const params = new URLSearchParams(window.location.search);
  const preview = params.get('preview') === '1';
  const themeParam = params.get('theme');
  const systemDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  const theme: ThemeMode =
    themeParam === 'dark' || themeParam === 'light'
      ? themeParam
      : systemDark
        ? 'dark'
        : 'light';

  const readyRaw = params.get('ready');
  let readyMs = 1500;
  if (readyRaw !== null) {
    const parsed = Number(readyRaw);
    if (Number.isFinite(parsed)) {
      readyMs = parsed;
    }
  }

  const reducedRaw = params.get('reduced');
  const reducedOverride =
    reducedRaw === '1' ? true : reducedRaw === '0' ? false : null;

  const maximized = params.get('maximized') === '1';

  return { preview, theme, readyMs, reducedOverride, maximized };
}

async function waitForSplashFonts(): Promise<void> {
  if (!('fonts' in document)) return;
  const loadPromise = Promise.all([
    document.fonts.load('500 44px "Source Serif 4"'),
    document.fonts.load('400 18px "Source Serif 4"'),
    document.fonts.load('400 12px "Inter"'),
    document.fonts.ready,
  ]).then(() => undefined);

  const timeoutPromise = new Promise<void>((resolve) => {
    setTimeout(resolve, FONT_TIMEOUT_MS);
  });

  await Promise.race([loadPromise, timeoutPromise]).catch(() => undefined);
}

class SplashPlayer {
  private readonly rootEl = getEl<HTMLDivElement>('splash-root');
  private readonly backdropEl = getEl<HTMLDivElement>('splash-backdrop');
  private readonly atmosphereEl = getEl<HTMLDivElement>('splash-atmosphere');
  private readonly blobAEl = document.querySelector<HTMLDivElement>('.splash-blob-a')!;
  private readonly blobBEl = document.querySelector<HTMLDivElement>('.splash-blob-b')!;
  private readonly doodlesContainer = getEl<HTMLDivElement>('splash-doodles');
  private readonly logoBoxEl = getEl<HTMLDivElement>('splash-logo-box');
  private readonly logoShadowEl = getEl<HTMLDivElement>('splash-logo-shadow');
  private readonly logoBgEl = getEl<SVGRectElement>('logo-bg');
  private readonly pageLEl = getEl<SVGPathElement>('logo-page-l');
  private readonly pageREl = getEl<SVGPathElement>('logo-page-r');
  private readonly line1El = getEl<SVGPathElement>('logo-line-1');
  private readonly line2El = getEl<SVGPathElement>('logo-line-2');
  private readonly squiggleEl = getEl<SVGPathElement>('logo-squiggle');
  private readonly penGroupEl = getEl<SVGGElement>('logo-pen');
  private readonly penOuterEl = getEl<SVGPathElement>('logo-pen-outer');
  private readonly penInnerEl = getEl<SVGPathElement>('logo-pen-inner');
  private readonly penNibEl = getEl<SVGPathElement>('logo-pen-nib');
  private readonly wordmarkEl = getEl<HTMLSpanElement>('splash-wordmark');
  private readonly taglineEl = getEl<HTMLParagraphElement>('splash-tagline');
  private readonly taglineSegs = Array.from(
    document.querySelectorAll<HTMLSpanElement>('.tagline-seg')
  );
  private readonly waitHintEl = getEl<HTMLDivElement>('splash-wait-hint');
  private readonly previewWireframeEl = getEl<HTMLDivElement>('preview-wireframe');
  private readonly previewTargetLogoEl = getEl<HTMLDivElement>('preview-target-logo');
  private readonly previewTargetWordmarkEl = getEl<HTMLDivElement>('preview-target-wordmark');
  private readonly previewHudEl = getEl<HTMLDivElement>('preview-hud');
  private readonly previewStatusEl = getEl<HTMLSpanElement>('preview-status');

  private readonly query = parseQueryConfig();
  private theme: ThemeMode = this.query.theme;
  private reducedMotion = false;
  private renderedDoodles: RenderedDoodle[] = [];

  private animations: Animation[] = [];
  private breatheAnim: Animation | null = null;

  private started = false;
  private paused = false;
  private finished = false;
  private handoffStarted = false;
  private skipRequested = false;
  private waitHintShown = false;
  private mainReady = false;
  private targetAnchors: SplashAnchors = { ...FALLBACK_SPLASH_ANCHORS };

  private elapsedMs = 0;
  private lastTickMs = 0;
  private rafId = 0;
  private previewLoopTimer: number | null = null;
  private previewReadyFired = false;

  constructor() {
    this.reducedMotion =
      this.query.reducedOverride !== null
        ? this.query.reducedOverride
        : Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    this.applyThemeClass(this.theme, this.query.maximized);
    this.buildDoodles();
    this.bindInputEvents();
    this.bindElectronBridge();

    if (this.query.preview) {
      this.previewHudEl.hidden = false;
      this.previewWireframeEl.hidden = false;
      this.positionPreviewWireframe(FALLBACK_SPLASH_ANCHORS);
      this.updatePreviewStatus('Playing');
    }
  }

  private applyThemeClass(theme: ThemeMode, maximized?: boolean): void {
    this.theme = theme;
    document.documentElement.classList.toggle('dark', theme === 'dark');
    if (maximized !== undefined) {
      document.documentElement.classList.toggle('is-maximized', maximized);
    }
  }

  private positionPreviewWireframe(anchors: SplashAnchors): void {
    const applyRect = (el: HTMLDivElement, r: SplashAnchors['logoRect']) => {
      el.style.left = `${r.left}px`;
      el.style.top = `${r.top}px`;
      el.style.width = `${r.width}px`;
      el.style.height = `${r.height}px`;
    };
    applyRect(this.previewTargetLogoEl, anchors.logoRect);
    applyRect(this.previewTargetWordmarkEl, anchors.wordmarkRect);
  }

  private updatePreviewStatus(label: string): void {
    if (this.query.preview) {
      this.previewStatusEl.textContent = label;
    }
  }

  private buildDoodles(): void {
    const svgNS = 'http://www.w3.org/2000/svg';
    this.doodlesContainer.innerHTML = '';
    this.renderedDoodles = DOODLES.map((spec) => {
      const wrap = document.createElement('div');
      wrap.className = 'splash-doodle';
      wrap.dataset.doodle = spec.id;
      wrap.style.left = `${spec.dx - spec.width / 2}px`;
      wrap.style.top = `${spec.dy - spec.height / 2}px`;
      wrap.style.width = `${spec.width}px`;
      wrap.style.height = `${spec.height}px`;

      const svg = document.createElementNS(svgNS, 'svg');
      svg.setAttribute('width', String(spec.width));
      svg.setAttribute('height', String(spec.height));
      svg.setAttribute('viewBox', spec.viewBox);

      const pathEls: SVGPathElement[] = [];

      if (spec.kind === 'dot') {
        const circle = document.createElementNS(svgNS, 'circle');
        circle.setAttribute('cx', String(spec.width / 2));
        circle.setAttribute('cy', String(spec.height / 2));
        circle.setAttribute('r', String(spec.dotRadius ?? 3.8));
        circle.setAttribute('fill', spec.color);
        svg.appendChild(circle);
      } else {
        for (const d of spec.paths ?? []) {
          const p = document.createElementNS(svgNS, 'path');
          p.setAttribute('d', d);
          p.setAttribute('fill', 'none');
          p.setAttribute('stroke', spec.color);
          p.setAttribute('stroke-width', '2');
          p.setAttribute('stroke-linecap', 'round');
          p.setAttribute('stroke-linejoin', 'round');
          svg.appendChild(p);
          pathEls.push(p);
        }
      }

      wrap.appendChild(svg);
      this.doodlesContainer.appendChild(wrap);

      const dist = Math.hypot(spec.dx, spec.dy) || 1;
      return {
        spec,
        wrapEl: wrap,
        pathEls,
        outX: (spec.dx / dist) * 6,
        outY: (spec.dy / dist) * 6,
      };
    });
  }

  private bindInputEvents(): void {
    window.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this.requestSkip();
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Shift' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta') {
        return;
      }
      if (this.query.preview) {
        if (e.key === 'r' || e.key === 'R') {
          e.preventDefault();
          this.restartPreview();
          return;
        }
        if (e.key === ' ') {
          e.preventDefault();
          this.togglePause();
          return;
        }
      }
      this.requestSkip();
    });
  }

  private bindElectronBridge(): void {
    const bridge = window.splashBridge;
    if (!bridge) return;

    bridge.onInit((payload: SplashInitPayload) => {
      this.applyThemeClass(payload.theme, payload.maximized);
      if (payload.reducedMotion !== undefined) {
        this.reducedMotion = payload.reducedMotion;
      }
      // If timeline hasn't started yet (waiting for fonts), it will pick up updated theme cleanly.
      if (!this.started) {
        this.resetVisualState();
      }
    });

    bridge.onMainReady((anchors: SplashAnchors) => {
      this.onMainReady(anchors);
    });

    bridge.onAbort(() => {
      this.handleAbort();
    });
  }

  private track(anim: Animation): Animation {
    this.animations.push(anim);
    if (this.paused) {
      anim.pause();
    }
    return anim;
  }

  private cancelAllAnimations(): void {
    for (const anim of this.animations) {
      try {
        anim.cancel();
      } catch {
        // Ignore already-finished animation cancellation errors
      }
    }
    this.animations = [];
    if (this.breatheAnim) {
      try {
        this.breatheAnim.cancel();
      } catch {
        // Ignore
      }
      this.breatheAnim = null;
    }
  }

  private getDoodleOpacity(spec: DoodleSpec): number {
    return this.theme === 'dark' ? spec.opacityDark : spec.opacityLight;
  }

  private resetVisualState(): void {
    this.cancelAllAnimations();
    const accent = getAccent(this.theme);

    this.rootEl.style.opacity = '1';
    this.backdropEl.style.opacity = '1';
    this.atmosphereEl.style.opacity = '0';
    this.blobAEl.style.transform = 'translate3d(0, 0, 0)';
    this.blobBEl.style.transform = 'translate3d(0, 0, 0)';
    this.previewWireframeEl.style.opacity = '0';

    this.logoBoxEl.style.opacity = '1';
    this.logoBoxEl.style.transform = 'none';
    this.logoBoxEl.style.transformOrigin = '0 0';
    this.logoShadowEl.style.opacity = '0';

    this.logoBgEl.style.opacity = '0';
    this.logoBgEl.style.transform = 'scale(0.6)';

    const bookPaths = [this.pageLEl, this.pageREl, this.line1El, this.line2El, this.squiggleEl];
    for (const p of bookPaths) {
      const len = p.getTotalLength();
      p.style.stroke = accent;
      p.style.strokeDasharray = `${len}`;
      p.style.strokeDashoffset = `${len}`;
    }

    this.penGroupEl.style.opacity = '0';
    this.penGroupEl.style.transform = 'translate(12.8px, -12.8px)';
    this.penOuterEl.style.fill = CREAM_TRANSPARENT;
    this.penOuterEl.style.stroke = accent;
    this.penInnerEl.style.fill = CREAM_TRANSPARENT;
    this.penNibEl.style.stroke = accent;

    this.wordmarkEl.style.opacity = '0';
    this.wordmarkEl.style.transform = 'translate3d(0, 12px, 0)';
    this.wordmarkEl.style.transformOrigin = '0 0';

    this.taglineEl.style.opacity = '1';
    for (const seg of this.taglineSegs) {
      seg.style.opacity = '0';
      seg.style.transform = 'translate3d(0, 8px, 0)';
    }

    this.waitHintEl.style.opacity = '0';

    for (const d of this.renderedDoodles) {
      d.wrapEl.style.transform = d.spec.kind === 'dot' ? 'scale(0)' : 'translate3d(0, 0, 0)';
      d.wrapEl.style.opacity = d.spec.kind === 'dot' ? '0' : String(this.getDoodleOpacity(d.spec));
      for (const p of d.pathEls) {
        const len = p.getTotalLength();
        p.style.strokeDasharray = `${len}`;
        p.style.strokeDashoffset = `${len}`;
      }
    }
  }

  /** Instantly sets every main-body element to its settled T_MIN (2.70s) state. */
  private snapToFinalFrame(): void {
    this.cancelAllAnimations();

    this.rootEl.style.opacity = '1';
    this.backdropEl.style.opacity = '1';
    this.atmosphereEl.style.opacity = '1';
    this.logoBoxEl.style.opacity = '1';
    this.logoBoxEl.style.transform = 'none';
    this.logoShadowEl.style.opacity = '1';

    this.logoBgEl.style.opacity = '1';
    this.logoBgEl.style.transform = 'scale(1)';

    const bookPaths = [this.pageLEl, this.pageREl, this.line1El, this.line2El, this.squiggleEl];
    for (const p of bookPaths) {
      p.style.stroke = CREAM;
      p.style.strokeDashoffset = '0';
    }

    this.penGroupEl.style.opacity = '1';
    this.penGroupEl.style.transform = 'translate(0px, 0px)';
    this.penOuterEl.style.fill = CREAM;
    this.penOuterEl.style.stroke = CLAY;
    this.penInnerEl.style.fill = CREAM;
    this.penNibEl.style.stroke = CLAY;

    this.wordmarkEl.style.opacity = '1';
    this.wordmarkEl.style.transform = 'translate3d(0, 0, 0)';

    this.taglineEl.style.opacity = '1';
    for (const seg of this.taglineSegs) {
      seg.style.opacity = '1';
      seg.style.transform = 'translate3d(0, 0, 0)';
    }

    for (const d of this.renderedDoodles) {
      d.wrapEl.style.opacity = String(this.getDoodleOpacity(d.spec));
      d.wrapEl.style.transform = d.spec.kind === 'dot' ? 'scale(1)' : 'translate3d(0, 0, 0)';
      for (const p of d.pathEls) {
        p.style.strokeDashoffset = '0';
      }
    }
  }

  private scheduleMainBodyAnimations(): void {
    const accent = getAccent(this.theme);

    // 0.00-0.25s: atmosphere opacity 0 -> 1 + gentle 12-14px blob drift
    this.track(
      this.atmosphereEl.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 250,
        easing: EASE_GENTLE,
        fill: 'forwards',
      })
    );
    this.track(
      this.blobAEl.animate(
        [{ transform: 'translate3d(0, 0, 0)' }, { transform: 'translate3d(-12px, 10px, 0)' }],
        { duration: 3600, easing: 'ease-in-out', fill: 'forwards' }
      )
    );
    this.track(
      this.blobBEl.animate(
        [{ transform: 'translate3d(0, 0, 0)' }, { transform: 'translate3d(14px, -10px, 0)' }],
        { duration: 3600, easing: 'ease-in-out', fill: 'forwards' }
      )
    );

    const drawStroke = (el: SVGPathElement, delay: number, duration: number) => {
      const len = el.getTotalLength();
      this.track(
        el.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], {
          delay,
          duration,
          easing: EASE_STROKE,
          fill: 'forwards',
        })
      );
    };

    // 0.25-0.85s: pageL
    drawStroke(this.pageLEl, 250, 600);
    // 0.45-1.05s: pageR
    drawStroke(this.pageREl, 450, 600);
    // 0.85-1.20s: pageLines (staggered by 0.08s)
    drawStroke(this.line1El, 850, 270);
    drawStroke(this.line2El, 930, 270);

    // 0.50-1.60s+: doodles x8 sequentially clockwise (0.45s each, 0.14s interval)
    this.renderedDoodles.forEach((d, idx) => {
      const delay = 500 + idx * 140;
      if (d.spec.kind === 'dot') {
        const targetOp = this.getDoodleOpacity(d.spec);
        this.track(
          d.wrapEl.animate(
            [
              { opacity: 0, transform: 'scale(0)' },
              { opacity: targetOp, transform: 'scale(1)' },
            ],
            { delay, duration: 450, easing: EASE_GENTLE, fill: 'forwards' }
          )
        );
      } else {
        d.pathEls.forEach((p, pIdx) => {
          const len = p.getTotalLength();
          const segDelay = delay + pIdx * 120;
          const segDur = d.pathEls.length > 1 ? 330 : 450;
          this.track(
            p.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], {
              delay: segDelay,
              duration: segDur,
              easing: EASE_STROKE,
              fill: 'forwards',
            })
          );
        });
      }
    });

    // 1.00-1.40s: pen slides in from (+24px, -24px) CSS px (= +12.8, -12.8 SVG units)
    this.track(
      this.penGroupEl.animate(
        [
          { opacity: 0, transform: 'translate(12.8px, -12.8px)' },
          { opacity: 1, transform: 'translate(0px, 0px)' },
        ],
        { delay: 1000, duration: 400, easing: EASE_GENTLE, fill: 'forwards' }
      )
    );

    // 1.30-1.55s: squiggle stroke draw synced with pen tip
    drawStroke(this.squiggleEl, 1300, 250);

    // 1.50-1.95s: bg tile blooms from center + shadow + stroke/fill color transition
    this.track(
      this.logoBgEl.animate(
        [
          { opacity: 0, transform: 'scale(0.6)' },
          { opacity: 1, transform: 'scale(1)' },
        ],
        { delay: 1500, duration: 450, easing: EASE_GENTLE, fill: 'forwards' }
      )
    );
    this.track(
      this.logoShadowEl.animate([{ opacity: 0 }, { opacity: 1 }], {
        delay: 1500,
        duration: 450,
        easing: EASE_GENTLE,
        fill: 'forwards',
      })
    );

    const bookPaths = [this.pageLEl, this.pageREl, this.line1El, this.line2El, this.squiggleEl];
    for (const p of bookPaths) {
      this.track(
        p.animate([{ stroke: accent }, { stroke: CREAM }], {
          delay: 1500,
          duration: 450,
          easing: EASE_GENTLE,
          fill: 'forwards',
        })
      );
    }
    this.track(
      this.penOuterEl.animate(
        [
          { fill: CREAM_TRANSPARENT, stroke: accent },
          { fill: CREAM, stroke: CLAY },
        ],
        { delay: 1500, duration: 450, easing: EASE_GENTLE, fill: 'forwards' }
      )
    );
    this.track(
      this.penInnerEl.animate([{ fill: CREAM_TRANSPARENT }, { fill: CREAM }], {
        delay: 1500,
        duration: 450,
        easing: EASE_GENTLE,
        fill: 'forwards',
      })
    );
    this.track(
      this.penNibEl.animate([{ stroke: accent }, { stroke: CLAY }], {
        delay: 1500,
        duration: 450,
        easing: EASE_GENTLE,
        fill: 'forwards',
      })
    );

    // 1.85-2.30s: Wordmark
    this.track(
      this.wordmarkEl.animate(
        [
          { opacity: 0, transform: 'translate3d(0, 12px, 0)' },
          { opacity: 1, transform: 'translate3d(0, 0, 0)' },
        ],
        { delay: 1850, duration: 450, easing: EASE_GENTLE, fill: 'forwards' }
      )
    );

    // 2.05 / 2.17 / 2.29s (0.40s each): Tagline 3 segments
    const segDelays = [2050, 2170, 2290];
    this.taglineSegs.forEach((seg, idx) => {
      this.track(
        seg.animate(
          [
            { opacity: 0, transform: 'translate3d(0, 8px, 0)' },
            { opacity: 1, transform: 'translate3d(0, 0, 0)' },
          ],
          { delay: segDelays[idx] ?? 2290, duration: 400, easing: EASE_GENTLE, fill: 'forwards' }
        )
      );
    });
  }

  private startBreathing(): void {
    if (this.reducedMotion || this.breatheAnim || this.handoffStarted) return;
    this.logoBoxEl.style.transformOrigin = 'center center';
    this.breatheAnim = this.logoBoxEl.animate(
      [
        { transform: 'scale(1)' },
        { transform: 'scale(1.015)' },
        { transform: 'scale(1)' },
      ],
      {
        duration: 2400,
        easing: 'ease-in-out',
        iterations: Infinity,
      }
    );
    if (this.paused) {
      this.breatheAnim.pause();
    }
    this.updatePreviewStatus('Waiting (breathing)');
  }

  private stopBreathing(): void {
    if (this.breatheAnim) {
      try {
        this.breatheAnim.cancel();
      } catch {
        // Ignore
      }
      this.breatheAnim = null;
    }
    this.logoBoxEl.style.transform = 'none';
    this.logoBoxEl.style.transformOrigin = '0 0';
  }

  private showWaitHint(): void {
    if (this.waitHintShown || this.handoffStarted) return;
    this.waitHintShown = true;
    this.track(
      this.waitHintEl.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 400,
        easing: EASE_GENTLE,
        fill: 'forwards',
      })
    );
  }

  private fadeOutAndComplete(durationMs: number): void {
    if (this.handoffStarted || this.finished) return;
    this.handoffStarted = true;
    this.stopBreathing();
    this.updatePreviewStatus('Fading out');

    const fade = this.track(
      this.rootEl.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: durationMs,
        easing: EASE_GENTLE,
        fill: 'forwards',
      })
    );

    fade.finished
      .then(() => {
        this.completeCycle();
      })
      .catch(() => {
        // Cancelled (e.g. preview restart)
      });
  }

  private startSharedElementHandoff(): void {
    if (this.handoffStarted || this.finished) return;
    this.handoffStarted = true;
    this.stopBreathing();
    this.updatePreviewStatus('Handoff');

    // Measure current positions cleanly before fly-in transforms begin
    this.logoBoxEl.style.transformOrigin = '0 0';
    this.wordmarkEl.style.transformOrigin = '0 0';
    const currentLogo = this.logoBoxEl.getBoundingClientRect();
    const currentWordmark = this.wordmarkEl.getBoundingClientRect();

    const targetLogo = this.targetAnchors.logoRect;
    const targetWordmark = this.targetAnchors.wordmarkRect;

    const logoTx = targetLogo.left - currentLogo.left;
    const logoTy = targetLogo.top - currentLogo.top;
    const logoSx = currentLogo.width > 0 ? targetLogo.width / currentLogo.width : 34 / 120;
    const logoSy = currentLogo.height > 0 ? targetLogo.height / currentLogo.height : 34 / 120;

    // Uniform scale on Wordmark preserves exact Source Serif 4 aspect ratio (44px -> 17px)
    const wmScale =
      currentWordmark.width > 0 ? targetWordmark.width / currentWordmark.width : 17 / 44;
    const wmTx = targetWordmark.left - currentWordmark.left;
    const wmTy =
      targetWordmark.top +
      targetWordmark.height / 2 -
      (currentWordmark.top + (currentWordmark.height * wmScale) / 2);

    // H+0.00..0.20s: tagline & wait hint fade out
    this.track(
      this.taglineEl.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 200,
        easing: EASE_GENTLE,
        fill: 'forwards',
      })
    );
    if (this.waitHintShown) {
      this.track(
        this.waitHintEl.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 200,
          easing: EASE_GENTLE,
          fill: 'forwards',
        })
      );
    }

    // H+0.00..0.25s: doodles fade out + drift 6px away from Logo center
    for (const d of this.renderedDoodles) {
      const startOp = this.getDoodleOpacity(d.spec);
      const startTransform = d.spec.kind === 'dot' ? 'scale(1)' : 'translate3d(0, 0, 0)';
      const endTransform = `translate3d(${d.outX.toFixed(2)}px, ${d.outY.toFixed(2)}px, 0)${
        d.spec.kind === 'dot' ? ' scale(1)' : ''
      }`;
      this.track(
        d.wrapEl.animate(
          [
            { opacity: startOp, transform: startTransform },
            { opacity: 0, transform: endTransform },
          ],
          { duration: 250, easing: EASE_GENTLE, fill: 'forwards' }
        )
      );
    }

    // H+0.10..0.70s: shared-element fly-in (Logo + Wordmark)
    this.track(
      this.logoBoxEl.animate(
        [
          { transform: 'translate3d(0, 0, 0) scale(1, 1)' },
          {
            transform: `translate3d(${logoTx.toFixed(2)}px, ${logoTy.toFixed(2)}px, 0) scale(${logoSx.toFixed(4)}, ${logoSy.toFixed(4)})`,
          },
        ],
        { delay: 100, duration: 600, easing: EASE_GENTLE, fill: 'forwards' }
      )
    );

    this.track(
      this.wordmarkEl.animate(
        [
          { transform: 'translate3d(0, 0, 0) scale(1)' },
          {
            transform: `translate3d(${wmTx.toFixed(2)}px, ${wmTy.toFixed(2)}px, 0) scale(${wmScale.toFixed(4)})`,
          },
        ],
        { delay: 100, duration: 600, easing: EASE_GENTLE, fill: 'forwards' }
      )
    );

    // H+0.15..0.55s: backdrop fades out in Electron; wireframe fades in during preview
    if (this.query.preview) {
      this.positionPreviewWireframe(this.targetAnchors);
      this.track(
        this.previewWireframeEl.animate([{ opacity: 0 }, { opacity: 1 }], {
          delay: 150,
          duration: 400,
          easing: EASE_GENTLE,
          fill: 'forwards',
        })
      );
    } else {
      this.track(
        this.backdropEl.animate([{ opacity: 1 }, { opacity: 0 }], {
          delay: 150,
          duration: 400,
          easing: EASE_GENTLE,
          fill: 'forwards',
        })
      );
    }

    // H+0.70..0.80s: Logo & Wordmark dissolve seamlessly into real Sidebar underneath
    if (!this.query.preview) {
      this.track(
        this.logoBoxEl.animate([{ opacity: 1 }, { opacity: 0 }], {
          delay: 700,
          duration: 100,
          easing: EASE_GENTLE,
          fill: 'forwards',
        })
      );
      this.track(
        this.wordmarkEl.animate([{ opacity: 1 }, { opacity: 0 }], {
          delay: 700,
          duration: 100,
          easing: EASE_GENTLE,
          fill: 'forwards',
        })
      );
    }

    // H+0.80s: signal completion using a silent WAAPI timer so Pause/Resume works seamlessly
    const completionTimer = this.track(
      this.rootEl.animate([{ opacity: 1 }, { opacity: 1 }], {
        duration: HANDOFF_DURATION_MS,
      })
    );
    completionTimer.finished
      .then(() => {
        this.completeCycle();
      })
      .catch(() => {
        // Cancelled (e.g. preview restart)
      });
  }

  private completeCycle(): void {
    if (this.finished) return;
    this.finished = true;
    cancelAnimationFrame(this.rafId);

    if (this.query.preview) {
      this.updatePreviewStatus('Done (looping)');
      this.previewLoopTimer = window.setTimeout(() => {
        this.restartPreview();
      }, PREVIEW_LOOP_HOLD_MS);
      return;
    }

    window.splashBridge?.notifyHandoffComplete();
  }

  private onMainReady(anchors: SplashAnchors): void {
    this.mainReady = true;
    this.targetAnchors = anchors;

    if (!this.started || this.handoffStarted || this.finished) {
      return;
    }

    if (this.skipRequested) {
      this.fadeOutAndComplete(250);
      return;
    }

    if (this.reducedMotion) {
      if (this.elapsedMs >= REDUCED_MIN_MS) {
        this.fadeOutAndComplete(300);
      }
      return;
    }

    if (this.elapsedMs >= T_MIN_MS) {
      this.startSharedElementHandoff();
    }
  }

  private requestSkip(): void {
    if (!this.started || this.handoffStarted || this.finished) return;
    if (this.skipRequested) return;
    this.skipRequested = true;

    if (this.mainReady) {
      this.fadeOutAndComplete(250);
      return;
    }

    // Main window not ready yet: snap immediately to final frame & breathe until ready
    this.snapToFinalFrame();
    this.startBreathing();
    this.updatePreviewStatus('Skipped (waiting)');
  }

  private handleAbort(): void {
    if (this.finished) return;
    this.fadeOutAndComplete(250);
  }

  private togglePause(): void {
    if (!this.query.preview || this.finished) return;
    this.paused = !this.paused;
    for (const anim of this.animations) {
      try {
        if (this.paused) anim.pause();
        else anim.play();
      } catch {
        // Ignore
      }
    }
    if (this.breatheAnim) {
      if (this.paused) this.breatheAnim.pause();
      else this.breatheAnim.play();
    }
    this.lastTickMs = performance.now();
    this.updatePreviewStatus(this.paused ? 'Paused' : 'Playing');
  }

  private tick = (now: number): void => {
    if (this.finished) return;
    if (!this.paused) {
      const dt = Math.max(0, now - this.lastTickMs);
      this.elapsedMs += dt;

      // Preview simulated mainReady
      if (
        this.query.preview &&
        !this.previewReadyFired &&
        this.query.readyMs >= 0 &&
        this.elapsedMs >= this.query.readyMs
      ) {
        this.previewReadyFired = true;
        this.onMainReady(FALLBACK_SPLASH_ANCHORS);
      }

      if (!this.handoffStarted) {
        if (this.reducedMotion) {
          if (this.elapsedMs >= REDUCED_MIN_MS && this.mainReady) {
            this.fadeOutAndComplete(300);
          }
        } else if (this.elapsedMs >= T_MIN_MS) {
          if (this.mainReady) {
            if (this.skipRequested) {
              this.fadeOutAndComplete(250);
            } else {
              this.startSharedElementHandoff();
            }
          } else {
            this.startBreathing();
          }
        }

        if (this.elapsedMs >= WAIT_HINT_MS && !this.mainReady && !this.handoffStarted) {
          this.showWaitHint();
        }
      }
    }

    this.lastTickMs = now;
    this.rafId = requestAnimationFrame(this.tick);
  };

  private restartPreview(): void {
    if (this.previewLoopTimer !== null) {
      clearTimeout(this.previewLoopTimer);
      this.previewLoopTimer = null;
    }
    cancelAnimationFrame(this.rafId);
    this.paused = false;
    this.finished = false;
    this.handoffStarted = false;
    this.skipRequested = false;
    this.waitHintShown = false;
    this.mainReady = false;
    this.previewReadyFired = false;
    this.elapsedMs = 0;
    this.updatePreviewStatus('Playing');
    this.beginTimeline();
  }

  private beginTimeline(): void {
    if (this.finished || this.handoffStarted) return;
    this.started = true;
    this.elapsedMs = 0;
    this.lastTickMs = performance.now();

    if (this.reducedMotion) {
      this.snapToFinalFrame();
      this.updatePreviewStatus('Reduced motion');
    } else {
      this.resetVisualState();
      this.scheduleMainBodyAnimations();
    }

    if (this.query.preview && this.query.readyMs === 0) {
      this.previewReadyFired = true;
      this.mainReady = true;
    }

    this.rafId = requestAnimationFrame(this.tick);
  }

  async start(): Promise<void> {
    this.resetVisualState();
    await waitForSplashFonts();
    this.beginTimeline();
  }
}

const player = new SplashPlayer();
void player.start();
