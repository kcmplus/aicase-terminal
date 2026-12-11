import QRCode from 'qrcode';
import popomoLogo from './assets/popomo-logo.png';
import heroCaseHeart from './assets/hero-case-heart.png';
import beforeHeart from './assets/before-heart.png';
import heroCaseDog from './assets/hero-case-dog.png';
import beforeDog from './assets/before-dog.png';
import heroCasePopgirl from './assets/hero-case-popgirl.png';
import beforePopgirl from './assets/before-popgirl.png';
import {convertFileSrc,isTauri} from '@tauri-apps/api/core';
import {registerTerminalFonts} from './fonts';
import {previewSource} from './order-preview';
import {printProcessStage} from './print-process';
import {nativeBridge} from './bridge';
import {TerminalController,type View} from './controller';
import {designUrl,unavailable,type Language,type Bridge,type Snapshot} from './domain';
import {queueState,queueGroups,OrderArrivals,type QueueOrder} from './queue';
import type {CheckoutWindow} from './checkout-window';

export interface TerminalOptions {
  bridge?: Bridge;
  preview?: boolean;
  assetBase?: string;
  onView?: (view: View) => void;
  debug?: boolean;
  brandUrl?: string;
  checkout?: Pick<CheckoutWindow,'open'>;
}

type KioskView = 'home' | 'printing' | 'orders';

const CASE_PAIRS = [
  {
    caseImg: heroCaseHeart,
    beforeImg: beforeHeart,
    objPos: 'center 50%',
    enCap: 'Your Photo',
    zhCap: '你的灵感原图',
  },
  {
    caseImg: heroCaseDog,
    beforeImg: beforeDog,
    objPos: 'center 38%',
    enCap: 'Your Photo',
    zhCap: '你的萌宠原图',
  },
  {
    caseImg: heroCasePopgirl,
    beforeImg: beforePopgirl,
    objPos: 'center 25%',
    enCap: 'Your Photo',
    zhCap: '你的人像原图',
  },
] as const;

const FALLBACK_CASE_THUMBS = [
  heroCaseHeart,
  heroCaseDog,
  heroCasePopgirl,
];

const SVG_ICONS = `<svg style="display:none" aria-hidden="true">
  <symbol id="popomo-ic-cam" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>
  </symbol>
  <symbol id="popomo-ic-spark" viewBox="0 0 24 24" fill="currentColor">
    <path d="M12 2L14.6 9.4L22 12L14.6 14.6L12 22L9.4 14.6L2 12L9.4 9.4L12 2Z"/>
  </symbol>
  <symbol id="popomo-ic-phone" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
    <rect x="5" y="2" width="14" height="20" rx="3"/><line x1="12" y1="18" x2="12.01" y2="18"/>
  </symbol>
</svg>`;

const SCAN_PLACEHOLDER_ICON = `<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M3 12h18"/></svg>`;

export function mountTerminal(root: HTMLDivElement, options: TerminalOptions = {}) {
  registerTerminalFonts(root.ownerDocument);
  let disposed = false;

  let language: Language = import.meta.env.VITE_DEFAULT_LANGUAGE === 'zh-CN' ? 'zh-CN' : 'en-US';
  const initialLanguage = new URLSearchParams(location.search).get('lang');
  if (initialLanguage === 'zh-CN' || initialLanguage === 'en-US') language = initialLanguage;

  let view: View = {data: null, loading: true, error: null, updatedAt: null};
  let controller: TerminalController | undefined;
  const bridge: Bridge | null = options.bridge ?? nativeBridge();
  const preview = options.preview ?? false;

  let currentView: KioskView = 'home';
  const initialViewParam = new URLSearchParams(location.search).get('view');
  if (initialViewParam === 'home' || initialViewParam === 'printing' || initialViewParam === 'orders') {
    currentView = initialViewParam;
  }
  let userSelectedView = initialViewParam !== null;
  let lastAutoStage: string | null = null;

  let activeIdx = 0;
  let autoTimer: ReturnType<typeof setInterval> | undefined;
  let resumeTimer: ReturnType<typeof setTimeout> | undefined;
  let polaroidSwapTimer: ReturnType<typeof setTimeout> | undefined;
  let qrPulseTimer: ReturnType<typeof setTimeout> | undefined;

  let showLivePreview = false;
  let showEffect = true; // true = show artwork, false = privacy blur ON
  let helpOpen = false;
  let statusOpen = false;
  let showDebug = false;

  // Camera stream management
  let cameraStream: MediaStream | null = null;
  let cameraRequestId = 0;

  // Bounded Multi-Order Queue Auto-Scroll State
  let queueRafId: number | null = null;
  let queueResumeTimer: ReturnType<typeof setTimeout> | undefined;
  let queuePauseUntil = 0;
  let queueDirection = 1;
  let queueLastTs = 0;
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const say = (en: string, zh: string) => (language === 'zh-CN' ? zh : en);
  const esc = (value: unknown) =>
    String(value ?? '').replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]!));

  let cachedQrUrl = '';
  let cachedQrMarkup = '';
  function buildQrSvg(url: string): string {
    if (url === cachedQrUrl && cachedQrMarkup) return cachedQrMarkup;
    const modules = QRCode.create(url, {errorCorrectionLevel: 'M'}).modules;
    let path = '';
    for (let y = 0; y < modules.size; y++) {
      for (let x = 0; x < modules.size; x++) {
        if (modules.data[y * modules.size + x]) path += `M${x + 4} ${y + 4}h1v1h-1z`;
      }
    }
    cachedQrUrl = url;
    cachedQrMarkup = `<svg viewBox="0 0 ${modules.size + 8} ${modules.size + 8}" shape-rendering="crispEdges" role="img" aria-label="${esc(say('Scan to design on your phone', '扫码进入手机设计页'))}"><rect width="100%" height="100%" fill="#FFFFFF"/><path d="${path}" fill="#16393F"/></svg>`;
    return cachedQrMarkup;
  }

  function formatStationId(data: Snapshot | null): string {
    const raw = (data?.number || data?.deviceId || '').trim();
    if (!raw) return 'STATION #----';
    const digits = raw.match(/(\d+)$/)?.[1];
    if (digits) return `STATION #${digits.slice(-4).padStart(4, '0')}`;
    return `STATION #${raw}`;
  }

  function shortOrderCode(order: QueueOrder | null | undefined): string {
    if (!order?.tradeNo) return '#----';
    const raw = order.tradeNo.trim();
    const cleaned = (raw.length > 4 ? raw.slice(-4) : raw).replace(/^-+/, '');
    return '#' + (cleaned || raw);
  }

  function modelName(order: QueueOrder | null | undefined): string {
    if (!order) return 'iPhone 17 Pro';
    return order.model || (order.goodsId ? `${say('Case', '机型')} #${order.goodsId}` : say('Custom Case', '定制手机壳'));
  }

  function formatEta(progressPct: number): string {
    const remainingSec = Math.max(8, Math.round(((100 - Math.min(100, Math.max(0, progressPct))) / 100) * 180));
    const mins = Math.floor(remainingSec / 60);
    const secs = remainingSec % 60;
    if (language === 'zh-CN') {
      return mins > 0 ? `剩余约 ${mins}分${secs > 0 ? `${secs}秒` : ''}` : `剩余约 ${secs}秒`;
    }
    return mins > 0 ? `~${mins}m ${secs}s left` : `~${secs}s left`;
  }

  function reasonMessage(reason: string): string {
    const messages: Record<string, [string, string]> = {
      'host-missing': ['Waiting for the terminal app', '等待终端连接'],
      'connection-failed': ['Reconnecting to this station…', '暂时无法读取设备，正在自动重连…'],
      'invalid-url': ['The mobile website has not been configured.', '手机端入口尚未配置，请联系工作人员。'],
      paused: ['This station is temporarily unavailable.', '这台设备暂未开放，请联系工作人员。'],
      offline: ['This station is reconnecting. Please wait.', '设备正在恢复连接，请稍候。'],
      empty: ['No cases available at this station right now.', '当前设备暂无可用手机壳。'],
      'print-failed': ['This station needs assistance.', '设备需要工作人员处理。'],
      loading: ['Getting your QR code ready…', '正在准备二维码…'],
    };
    return say(...(messages[reason] || messages['connection-failed']));
  }

  const failedPreviews = new Map<string, number>();
  function resolveOrderPreviewUrl(order: QueueOrder | null | undefined): string | null {
    if (!order?.previewImage) return null;
    const src = previewSource(order.previewImage, {
      convertLocal: isTauri() ? convertFileSrc : undefined,
      demoBase: preview ? location.href : undefined,
    });
    if (!src) return null;
    const failedAt = failedPreviews.get(src);
    if (failedAt && Date.now() - failedAt < 60000) return null;
    return src;
  }

  const arrivals = new OrderArrivals();

  // Build persistent DOM skeleton matching popomo-kiosk-v6-vi.html 1:1
  root.innerHTML = `${SVG_ICONS}
  <div class="kiosk-viewport" data-el="kioskViewport">
  <div class="kiosk-screen" id="kioskScreen" data-el="kioskScreen">
    <section class="poster-hero">
      <div class="poster-top">
        <img class="company-logo" data-action="go-home" src="${esc(options.brandUrl || popomoLogo)}" alt="POPOMO" />
        <div class="top-right">
          <button type="button" class="back-pill" data-action="go-home" data-el="backPill">← Back</button>
          <div class="lang-pill" role="group" aria-label="Language">
            <button type="button" class="lang-btn" data-language="en-US" data-el="btnEn" aria-pressed="true">EN</button>
            <button type="button" class="lang-btn" data-language="zh-CN" data-el="btnZh" aria-pressed="false">中文</button>
          </div>
        </div>
      </div>

      <div data-el="warningSlot"></div>

      <!-- ==================== VIEW 1: HOME POSTER ==================== -->
      <div class="view-panel active" data-view-panel="home">
        <div class="editorial-head">
          <h1 class="poster-headline" data-el="posterHeadline"></h1>
        </div>

        <div class="poster-stage">
          <div class="bg-giant-type" aria-hidden="true">
            <div class="bg-word solid">CUSTOM</div>
            <div class="bg-word outline">AI CASE</div>
          </div>
          <div class="hero-disc"></div>

          <div class="polaroid-card" data-el="polaroidCard">
            <img data-el="polaroidImg" src="${esc(CASE_PAIRS[0].beforeImg)}" alt="Your Photo" />
            <div class="p-cap" data-el="polaroidCap">Your Photo</div>
            <div class="polaroid-badge" data-el="polaroidBadge">✦ AI →</div>
          </div>

          <div class="case-stage">
            <button type="button" class="stage-arrow prev" data-action="prev-case" aria-label="Previous">‹</button>
            <div class="case-slots-host" data-el="caseSlotsHost">
              ${CASE_PAIRS.map((p, i) => `<div class="case-slot" data-case-slot="${i}"><img src="${esc(p.caseImg)}" alt="POPOMO Case ${i + 1}" /></div>`).join('')}
            </div>
            <button type="button" class="stage-arrow next" data-action="next-case" aria-label="Next">›</button>
            <div class="carousel-dots" data-el="carouselDots">
              ${CASE_PAIRS.map((_, i) => `<button type="button" class="c-dot" data-case-dot="${i}" aria-label="Slide ${i + 1}"></button>`).join('')}
            </div>
          </div>
        </div>
      </div>

      <!-- ==================== VIEW 2: LIVE PRINTING ==================== -->
      <div class="view-panel" data-view-panel="printing">
        <div class="editorial-head">
          <h1 class="print-headline" data-el="printHeadline"></h1>
        </div>

        <div class="print-stage">
          <div class="bg-giant-type" aria-hidden="true">
            <div class="bg-word solid" style="font-size:224px;">PRINTING</div>
            <div class="bg-word outline" style="font-size:224px;">UV LIVE</div>
          </div>
          <div class="hero-disc" style="width:540px;height:540px;"></div>

          <div class="telemetry-card" data-el="telemetryCard">
            <div class="tel-badge"><span class="tel-dot"></span><span data-el="telLiveUv">LIVE UV INK</span></div>
            <div>
              <div class="tel-label" data-el="telFinishLbl">Finish</div>
              <div class="tel-val" data-el="telFinishVal">Matte HD UV</div>
            </div>
            <div>
              <div class="tel-label" data-el="telQueueLbl">Up Next</div>
              <div class="tel-val" data-el="telQueueVal">0 in Queue</div>
            </div>
          </div>

          <div class="progress-sticker" data-el="progressSticker">
            <span class="st-top" data-el="progTop">PROGRESS</span>
            <span class="st-num progress-number" data-el="progNum">0%</span>
            <span class="st-eta" data-el="progEta">~3m left</span>
          </div>

          <!-- Simulated UV Printhead Mode -->
          <div class="uv-case-wrap" data-el="simPrintWrap">
            <div data-el="uvCaseVisual"></div>
            <div class="uv-privacy-blur" data-el="uvPrivacyBlur">
              <span class="uv-privacy-chip" data-el="privacyChip">🔒 Privacy Blur ON</span>
            </div>
            <div class="uv-unprinted-veil" data-el="uvUnprintedVeil"></div>
            <div class="uv-gantry" data-el="uvGantry">
              <div class="uv-gantry-rail">
                <div class="uv-nozzle-head">✦</div>
              </div>
            </div>
          </div>

          <!-- Live Camera Layer Slot -->
          <div class="camera-stage-card" data-el="liveCameraCard">
            <video class="cam-live-video" data-el="camLiveVideo" autoplay playsinline muted></video>
            <div class="cam-bed-sim" data-el="camBedSim">
              <div data-el="camBedVisual"></div>
              <div class="cam-gantry-arm"></div>
            </div>
            <div class="cam-hud-top">
              <span class="cam-rec-pill"><span class="cam-rec-dot"></span><span data-el="camLiveHud">LIVE CAMERA · PRINTER BED</span></span>
              <span class="cam-hud-meta" data-el="camHudMeta">CAM-01 · 0%</span>
            </div>
            <span class="cam-reticle tl"></span>
            <span class="cam-reticle tr"></span>
            <span class="cam-reticle bl"></span>
            <span class="cam-reticle br"></span>
          </div>
        </div>

        <div class="print-controls-row">
          <button type="button" class="cam-toggle-btn" data-action="toggle-camera" data-el="camToggleBtn">
            <svg width="22" height="22"><use href="#popomo-ic-cam"/></svg>
            <span data-el="camToggleText">Switch to Live Camera</span>
          </button>
          <button type="button" class="privacy-btn" data-action="toggle-privacy" data-el="privacyBtn">
            <span data-el="privacyIcon">👁️</span>
            <span data-el="privacyText">Hide Photo</span>
          </button>
        </div>

        <div class="stepper-panel">
          <div class="steps-row" data-el="stepsRow"></div>
          <div class="bar-track"><div class="bar-fill" data-el="stepperBarFill" style="width:0%"></div></div>
        </div>
      </div>

      <!-- ==================== VIEW 3: LIVE ORDERS QUEUE ==================== -->
      <div class="view-panel" data-view-panel="orders">
        <div class="orders-header">
          <h1 class="orders-title" data-el="ordersTitle"></h1>
          <div class="active-count-badge">
            <span class="pulse-dot"></span>
            <span data-el="activeCountBadge">0 ACTIVE · AUTO REFRESH</span>
          </div>
        </div>

        <div class="queue-stack">
          <div data-el="ordersTopFixed" style="display:flex;flex-direction:column;gap:18px;flex-shrink:0;"></div>

          <div class="section-tag-row">
            <div class="section-tag" data-el="secNextLabel">✦ UP NEXT IN QUEUE (0)</div>
            <span class="scroll-hint-pill" data-el="scrollHintPill">↕ Auto-scroll · Swipe to browse</span>
          </div>

          <div class="queue-scroll-wrap">
            <div class="queue-scroll-viewport" data-el="queueScrollViewport">
              <div class="upnext-grid" data-el="upnextGridHost"></div>
            </div>
            <div class="queue-fade-bottom"></div>
          </div>

          <div class="recent-strip" data-el="recentStrip"></div>
        </div>
      </div>
    </section>

    <!-- ================= OPTION C: CREAM HORIZONTAL RIBBON ================= -->
    <div class="ribbon-divider" aria-hidden="true">
      <div class="ribbon-track" data-el="ribbonTrack"></div>
    </div>

    <!-- ================= OPTION C: BRAND TEAL #30B7B9 QR DOCK ================= -->
    <section class="qr-dock">
      <div class="qr-panel">
        <div class="qr-frame" data-el="qrFrame"></div>
        <div class="qr-copy">
          <h2 class="qr-heading" data-el="qrHeading">Scan with Camera</h2>
          <div class="vi-pink-bar" data-el="flowStrip"></div>
          <div class="h5-note" data-el="h5Note">Instant web preview · Sign in for free AI credits</div>
          <div class="trust-row">
            <span class="trust-chip"><svg width="18" height="18"><use href="#popomo-ic-spark"/></svg><span data-el="trustNoApp">No App Needed</span></span>
            <span class="trust-chip"><svg width="18" height="18"><use href="#popomo-ic-phone"/></svg><span>iPhone &amp; Galaxy</span></span>
          </div>
        </div>
      </div>
    </section>

    <!-- ================= OPTION C: BRAND PINK #E44592 FOOTER ================= -->
    <footer class="thin-footer">
      <button type="button" class="foot-left" data-action="toggle-status" data-status-toggle aria-expanded="false">
        <span class="status-dot" data-el="statusDot"></span>
        <span data-el="statusText">Ready · STATION #----</span>
      </button>
      <div class="foot-right">
        <button type="button" class="foot-btn" data-action="go-printing" data-el="footPrintingBtn">Printing</button>
        <button type="button" class="foot-btn" data-action="go-orders" data-el="footOrdersBtn">Orders (0)</button>
        <button type="button" class="foot-btn" data-action="open-help" data-el="footHelpBtn">Help</button>
      </div>
    </footer>

    <!-- Device Status Popover -->
    <div data-el="statusPopoverSlot"></div>

    <!-- Help Modal -->
    <div class="modal-mask" data-el="modalMask" data-action="close-help">
      <div class="modal-card" data-modal-card>
        <div class="modal-head">
          <h3 class="modal-title" data-el="modalTitle">Help &amp; Support</h3>
          <button type="button" class="modal-close" data-action="close-help" aria-label="Close">×</button>
        </div>
        <div class="modal-body" data-el="modalBody"></div>
      </div>
    </div>
  </div>
  </div>`;

  const q = <T extends HTMLElement>(sel: string) => root.querySelector<T>(`[data-el="${sel}"]`)!;
  const kioskViewport = q<HTMLDivElement>('kioskViewport');
  const kioskScreen = q<HTMLDivElement>('kioskScreen');
  const backPill = q<HTMLButtonElement>('backPill');
  const btnEn = q<HTMLButtonElement>('btnEn');
  const btnZh = q<HTMLButtonElement>('btnZh');
  const warningSlot = q<HTMLDivElement>('warningSlot');

  const posterHeadline = q<HTMLHeadingElement>('posterHeadline');
  const polaroidCard = q<HTMLDivElement>('polaroidCard');
  const polaroidImg = q<HTMLImageElement>('polaroidImg');
  const polaroidCap = q<HTMLDivElement>('polaroidCap');
  const polaroidBadge = q<HTMLDivElement>('polaroidBadge');

  const printHeadline = q<HTMLHeadingElement>('printHeadline');
  const telemetryCard = q<HTMLDivElement>('telemetryCard');
  const telLiveUv = q<HTMLSpanElement>('telLiveUv');
  const telFinishLbl = q<HTMLDivElement>('telFinishLbl');
  const telFinishVal = q<HTMLDivElement>('telFinishVal');
  const telQueueLbl = q<HTMLDivElement>('telQueueLbl');
  const telQueueVal = q<HTMLDivElement>('telQueueVal');
  const progressSticker = q<HTMLDivElement>('progressSticker');
  const progTop = q<HTMLSpanElement>('progTop');
  const progNum = q<HTMLSpanElement>('progNum');
  const progEta = q<HTMLSpanElement>('progEta');
  const simPrintWrap = q<HTMLDivElement>('simPrintWrap');
  const uvCaseVisual = q<HTMLDivElement>('uvCaseVisual');
  const uvPrivacyBlur = q<HTMLDivElement>('uvPrivacyBlur');
  const privacyChip = q<HTMLSpanElement>('privacyChip');
  const uvUnprintedVeil = q<HTMLDivElement>('uvUnprintedVeil');
  const uvGantry = q<HTMLDivElement>('uvGantry');
  const liveCameraCard = q<HTMLDivElement>('liveCameraCard');
  const camLiveVideo = q<HTMLVideoElement>('camLiveVideo');
  const camBedVisual = q<HTMLDivElement>('camBedVisual');
  const camLiveHud = q<HTMLSpanElement>('camLiveHud');
  const camHudMeta = q<HTMLSpanElement>('camHudMeta');
  const camToggleBtn = q<HTMLButtonElement>('camToggleBtn');
  const camToggleText = q<HTMLSpanElement>('camToggleText');
  const privacyBtn = q<HTMLButtonElement>('privacyBtn');
  const privacyIcon = q<HTMLSpanElement>('privacyIcon');
  const privacyText = q<HTMLSpanElement>('privacyText');
  const stepsRow = q<HTMLDivElement>('stepsRow');
  const stepperBarFill = q<HTMLDivElement>('stepperBarFill');

  const ordersTitle = q<HTMLHeadingElement>('ordersTitle');
  const activeCountBadge = q<HTMLSpanElement>('activeCountBadge');
  const ordersTopFixed = q<HTMLDivElement>('ordersTopFixed');
  const secNextLabel = q<HTMLDivElement>('secNextLabel');
  const scrollHintPill = q<HTMLSpanElement>('scrollHintPill');
  const queueScrollViewport = q<HTMLDivElement>('queueScrollViewport');
  const upnextGridHost = q<HTMLDivElement>('upnextGridHost');
  const recentStrip = q<HTMLDivElement>('recentStrip');

  const ribbonTrack = q<HTMLDivElement>('ribbonTrack');
  const qrFrame = q<HTMLDivElement>('qrFrame');
  const qrHeading = q<HTMLHeadingElement>('qrHeading');
  const flowStrip = q<HTMLDivElement>('flowStrip');
  const h5Note = q<HTMLDivElement>('h5Note');
  const trustNoApp = q<HTMLSpanElement>('trustNoApp');
  const statusDot = q<HTMLSpanElement>('statusDot');
  const statusText = q<HTMLSpanElement>('statusText');
  const footPrintingBtn = q<HTMLButtonElement>('footPrintingBtn');
  const footOrdersBtn = q<HTMLButtonElement>('footOrdersBtn');
  const footHelpBtn = q<HTMLButtonElement>('footHelpBtn');
  const statusPopoverSlot = q<HTMLDivElement>('statusPopoverSlot');
  const modalMask = q<HTMLDivElement>('modalMask');
  const modalTitle = q<HTMLHeadingElement>('modalTitle');
  const modalBody = q<HTMLDivElement>('modalBody');

  // Cached HTML strings to prevent unnecessary DOM churn during polling
  let lastQrFrameHtml = '';
  let lastUvVisualKey = '';
  let lastOrdersTopHtml = '';
  let lastUpnextHtml = '';
  let lastRecentHtml = '';
  let lastStatusPopoverHtml = '';

  // Image error handler for real order preview images
  function onImageError(event: Event) {
    const img = event.target;
    if (!(img instanceof HTMLImageElement) || !img.dataset.orderPreview) return;
    if (failedPreviews.size > 200) failedPreviews.clear();
    failedPreviews.set(img.src, Date.now());
    if (img.dataset.fallbackBlank === '1') {
      img.removeAttribute('data-order-preview');
      const back = img.closest('.uv-real-case-back');
      back?.classList.add('uv-blank-case-back');
      img.remove();
      return;
    }
    const fallback = img.dataset.fallbackSrc || heroCaseHeart;
    if (img.src !== fallback) {
      img.removeAttribute('data-order-preview');
      img.src = fallback;
    }
  }
  root.addEventListener('error', onImageError, true);

  // ================= CAROUSEL LOGIC (4.5s auto, 15s touch pause) =================
  function renderStage(animatePolaroid = false) {
    const n = CASE_PAIRS.length;
    CASE_PAIRS.forEach((_, i) => {
      const slot = root.querySelector<HTMLElement>(`[data-case-slot="${i}"]`);
      const dot = root.querySelector<HTMLElement>(`[data-case-dot="${i}"]`);
      let d = (i - activeIdx + n) % n;
      if (d > n / 2) d -= n;
      if (slot) {
        slot.className = 'case-slot';
        if (d === 0) slot.classList.add('center');
        else if (d === -1) slot.classList.add('left');
        else if (d === 1) slot.classList.add('right');
        else slot.classList.add('hidden');
      }
      dot?.classList.toggle('active', i === activeIdx);
    });

    const pair = CASE_PAIRS[activeIdx];
    const applyPair = () => {
      polaroidImg.src = pair.beforeImg;
      polaroidImg.style.objectPosition = pair.objPos;
      polaroidCap.textContent = language === 'zh-CN' ? pair.zhCap : pair.enCap;
    };

    clearTimeout(polaroidSwapTimer);
    if (animatePolaroid) {
      polaroidCard.classList.add('swapping');
      polaroidSwapTimer = setTimeout(() => {
        if (disposed) return;
        applyPair();
        polaroidCard.classList.remove('swapping');
      }, 160);
    } else {
      polaroidCard.classList.remove('swapping');
      applyPair();
    }
  }

  function stopAutoCarousel() {
    if (autoTimer) { clearInterval(autoTimer); autoTimer = undefined; }
    if (resumeTimer) { clearTimeout(resumeTimer); resumeTimer = undefined; }
  }

  function startAutoCarousel() {
    stopAutoCarousel();
    if (disposed) return;
    autoTimer = setInterval(() => {
      if (!disposed && currentView === 'home') {
        activeIdx = (activeIdx + 1) % CASE_PAIRS.length;
        renderStage(true);
      }
    }, 4500);
  }

  function pauseAutoCarouselForTouch() {
    stopAutoCarousel();
    resumeTimer = setTimeout(() => {
      if (!disposed) startAutoCarousel();
    }, 15000);
  }

  function selectCase(idx: number, userTriggered = false) {
    activeIdx = ((idx % CASE_PAIRS.length) + CASE_PAIRS.length) % CASE_PAIRS.length;
    renderStage(true);
    clearTimeout(qrPulseTimer);
    qrFrame.classList.add('pulse');
    qrPulseTimer = setTimeout(() => qrFrame.classList.remove('pulse'), 320);
    if (userTriggered) pauseAutoCarouselForTouch();
  }

  // ================= QUEUE AUTO-SCROLL (34px/s down, 2.5s bottom pause, 12s touch pause) =================
  function stopQueueAutoScroll() {
    if (queueRafId !== null) { cancelAnimationFrame(queueRafId); queueRafId = null; }
    if (queueResumeTimer) { clearTimeout(queueResumeTimer); queueResumeTimer = undefined; }
    queueLastTs = 0;
  }

  function startQueueAutoScroll() {
    stopQueueAutoScroll();
    if (disposed || prefersReducedMotion || currentView !== 'orders') return;
    queueDirection = 1;
    queuePauseUntil = performance.now() + 2600;
    queueLastTs = 0;

    const tick = (ts: number) => {
      if (disposed || currentView !== 'orders') { stopQueueAutoScroll(); return; }
      const maxScroll = queueScrollViewport.scrollHeight - queueScrollViewport.clientHeight;
      if (maxScroll > 8) {
        if (!queueLastTs) queueLastTs = ts;
        const dt = Math.min((ts - queueLastTs) / 1000, 0.08);
        queueLastTs = ts;
        if (ts >= queuePauseUntil) {
          if (queueDirection === 1) {
            queueScrollViewport.scrollTop += 34 * dt;
            if (queueScrollViewport.scrollTop >= maxScroll - 1) {
              queueScrollViewport.scrollTop = maxScroll;
              queueDirection = -1;
              queuePauseUntil = ts + 2500;
            }
          } else {
            queueScrollViewport.scrollTop -= 240 * dt;
            if (queueScrollViewport.scrollTop <= 1) {
              queueScrollViewport.scrollTop = 0;
              queueDirection = 1;
              queuePauseUntil = ts + 2600;
            }
          }
        }
      }
      queueRafId = requestAnimationFrame(tick);
    };
    queueRafId = requestAnimationFrame(tick);
  }

  function pauseQueueAutoScrollForTouch() {
    stopQueueAutoScroll();
    if (!disposed && currentView === 'orders' && !prefersReducedMotion) {
      queueResumeTimer = setTimeout(() => {
        if (!disposed && currentView === 'orders') startQueueAutoScroll();
      }, 12000);
    }
  }

  const queueScrollEvents = ['wheel', 'touchstart', 'pointerdown'] as const;
  for (const evt of queueScrollEvents) {
    queueScrollViewport.addEventListener(evt, pauseQueueAutoScrollForTouch, {passive: true});
  }

  // ================= LIVE CAMERA LAYER (<CameraLayer> WebRTC / MediaDevices) =================
  function stopLiveCameraStream() {
    cameraRequestId++;
    if (cameraStream) {
      for (const track of cameraStream.getTracks()) track.stop();
      cameraStream = null;
    }
    camLiveVideo.srcObject = null;
    camLiveVideo.classList.remove('is-streaming');
  }

  async function startLiveCameraStream() {
    const reqId = ++cameraRequestId;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {facingMode: 'environment', width: {ideal: 1280}, height: {ideal: 720}},
        audio: false,
      });
      if (disposed || !showLivePreview || currentView !== 'printing' || reqId !== cameraRequestId) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      cameraStream = stream;
      camLiveVideo.srcObject = stream;
      camLiveVideo.classList.add('is-streaming');
      void camLiveVideo.play().catch(() => {});
    } catch {
      // No physical camera attached or permission denied — keep dark printer-bed fallback cleanly visible.
      camLiveVideo.classList.remove('is-streaming');
    }
  }

  function setKioskView(next: KioskView, manual = false) {
    const prev = currentView;
    currentView = next;
    if (manual) userSelectedView = true;
    statusOpen = false;
    if (prev === 'printing' && next !== 'printing') {
      stopLiveCameraStream();
    }
    if (next === 'printing' && showLivePreview) {
      void startLiveCameraStream();
    }
    render();
    if (next === 'orders') {
      if (prev !== 'orders') queueScrollViewport.scrollTop = 0;
      startQueueAutoScroll();
    } else {
      stopQueueAutoScroll();
    }
  }

  function buildCaseArtworkMarkup(previewUrl: string | null, alt: string): string {
    if (!previewUrl) {
      return `<div class="uv-real-case-shell uv-blank-case-shell" role="img" aria-label="${esc(alt)}">
      <div class="uv-real-case-back uv-blank-case-back">
        <div class="uv-blank-case-surface" aria-hidden="true"></div>
        <div class="uv-real-case-island" aria-hidden="true"></div>
      </div>
    </div>`;
    }
    return `<div class="uv-real-case-shell">
      <div class="uv-real-case-back">
        <div class="uv-blank-case-surface" aria-hidden="true"></div>
        <img class="uv-real-case-art" data-order-preview="1" data-fallback-blank="1" src="${esc(previewUrl)}" alt="${esc(alt)}" referrerpolicy="no-referrer" decoding="async" draggable="false" />
        <div class="uv-real-case-island" aria-hidden="true"></div>
      </div>
    </div>`;
  }

  function orderThumbHtml(order: QueueOrder, fallbackIdx: number): string {
    const fallback = FALLBACK_CASE_THUMBS[fallbackIdx % FALLBACK_CASE_THUMBS.length];
    const src = resolveOrderPreviewUrl(order);
    if (!src) return `<img src="${esc(fallback)}" alt="${esc(shortOrderCode(order))}" />`;
    return `<img data-order-preview="1" data-fallback-src="${esc(fallback)}" src="${esc(src)}" alt="${esc(shortOrderCode(order))}" referrerpolicy="no-referrer" decoding="async" draggable="false" />`;
  }

  function buildDeviceStatusPopover(data: Snapshot | null, reason: string | null, url: string): string {
    if (!statusOpen) return '';
    const states: Record<string, [string, string]> = {
      disconnected: ['Disconnected', '离线'],
      connecting: ['Connecting', '连接中'],
      connected: ['Connected', '已连接'],
      online: ['Online', '在线'],
    };
    const labels = [
      ['printer', 'Printer', '打印机'],
      ['gripper', 'Gripper', '机械臂'],
      ['netproxy', 'Network', '网络 / WS'],
    ] as const;
    const cards = labels.map(([key, en, zh]) => {
      const state = data?.devices[key];
      const known = state && state !== 'unknown';
      const tone = !known ? 'unknown' : state === 'online' || state === 'connected' ? 'online' : 'attention';
      return `<div class="device-status-item status-${tone}" data-device="${key}"><span>${say(en, zh)}</span><strong>${known ? say(...states[state]) : say('Awaiting', '等待通知')}</strong></div>`;
    }).join('');

    const notices: string[] = [];
    if (view.warning) {
      const warnings: Record<string, [string, string]> = {
        printer_offline: ['Printer offline', '打印机离线'],
        gripper_offline: ['Gripper offline', '机械臂离线'],
        shipping_full: ['Output tray full', '出货仓已满'],
      };
      notices.push(warnings[view.warning] ? say(...warnings[view.warning]) : say('Device warning', '设备告警'));
    }
    if (data) {
      if (!data.stockAvailable) notices.push(say('Inventory unavailable.', '库存暂不可读。'));
      else if (data.stockCount === 0) notices.push(say('No cases in stock.', '当前暂无库存。'));
      if (data.locked) notices.push(say('Station locked.', '设备已锁定。'));
      if (!data.showEntry) notices.push(say('Mobile entry disabled.', '后台已关闭手机入口。'));
      if (data.printStatus?.endsWith('_failed')) notices.push(say('Print needs assistance.', '打印异常需协助。'));
    }
    const countsText = data?.ordersAvailable
      ? `${say('Returned', '接口返回')} ${data.ordersTotal} · ${say('Readable', '可显示')} ${data.orders.length} · ${say('Invalid', '异常')} ${data.ordersRejected}`
      : say('Order count unavailable', '订单数暂不可读');

    const diag = view.diagnostics;
    const debugHtml = options.debug && showDebug
      ? `<div class="debug-panel">
          <div>QR: ${esc(reason || 'OK')} ${url ? `<code>${esc(url)}</code>` : ''}</div>
          ${Object.entries(diag?.commands || {}).map(([name, entry]) => `<div><strong>${esc(name)}</strong> (${entry.status}, ${entry.elapsedMs}ms)<pre>${esc(JSON.stringify(entry.value, null, 2) ?? 'undefined')}</pre></div>`).join('')}
        </div>`
      : '';

    return `<aside class="status-popover" id="device-status-popover" data-status-popover>
      <h3>${say('Device Status', '设备状态')} · ${esc(formatStationId(data))}</h3>
      <div class="device-status-grid">${cards}</div>
      <div class="device-status-orders">${esc(countsText)}</div>
      ${notices.length ? `<div class="device-status-notice">${esc(notices.join(' · '))}</div>` : ''}
      ${options.debug ? `<label class="debug-toggle"><input type="checkbox" data-debug-toggle ${showDebug ? 'checked' : ''}>${say('Show debug logs', '显示调试日志')}</label>` : ''}
      ${debugHtml}
    </aside>`;
  }

  function render() {
    if (disposed) return;
    root.lang = language;
    root.dir = 'ltr';

    const data = view.data;
    const processStage = data?.printAvailable && !view.error ? printProcessStage(data.printStatus) : null;
    if (data) arrivals.update(`${data.shopId}/${data.deviceId}`, data.orders, data.ordersAvailable);

    const groups = queueGroups(data?.orders || [], data?.currentOrder || null);
    const activePrintOrder = groups.active[0] || (processStage ? data?.currentOrder : null) || null;
    const readyOrder = groups.delivered[0] || (data?.currentOrder && queueState(data.currentOrder) === 'delivered' ? data.currentOrder : null) || null;
    const queuedOrders = [...groups.waiting, ...groups.confirmation];
    const recentOrders = groups.all.filter(o => {
      const st = queueState(o);
      if (readyOrder && o.tradeNo === readyOrder.tradeNo) return false;
      return st === 'completed' || st === 'delivered';
    }).slice(0, 4);

    // Auto-switch to printing view when a new print stage starts unless the user explicitly navigated
    const activeStageKey = processStage ? `${data?.currentOrder?.tradeNo || ''}:${processStage}` : null;
    if (activeStageKey !== lastAutoStage) {
      if (activeStageKey && !userSelectedView) {
        currentView = 'printing';
      }
      lastAutoStage = activeStageKey;
    }

    // QR Code computation (100% original dynamic URL & QRCode.create)
    let reason: string | null = view.error || (view.loading && !data ? 'loading' : data ? unavailable(data) : 'host-missing');
    let qrUrl = '';
    let qrSvg = '';
    if (!reason && data) {
      try {
        qrUrl = designUrl(data, language);
        qrSvg = buildQrSvg(qrUrl);
      } catch {
        reason = 'invalid-url';
      }
    }

    const stationId = formatStationId(data);
    const activeCount = (readyOrder ? 1 : 0) + (activePrintOrder ? 1 : 0) + queuedOrders.length;
    const displayOrdersCount = data?.ordersAvailable ? Math.max(activeCount, data.ordersTotal) : activeCount;

    // 1. Top bar
    backPill.classList.toggle('visible', currentView !== 'home');
    backPill.textContent = say('← Back', '← 返回首页');
    btnEn.classList.toggle('active', language === 'en-US');
    btnEn.setAttribute('aria-pressed', String(language === 'en-US'));
    btnZh.classList.toggle('active', language === 'zh-CN');
    btnZh.setAttribute('aria-pressed', String(language === 'zh-CN'));

    // Non-intrusive warning strip (only when explicit hardware warning exists)
    const warnText = view.warning === 'shipping_full'
      ? say('Output tray full · Please collect finished cases below', '出货仓已满 · 请先取走下方已出货手机壳')
      : view.warning === 'printer_offline'
      ? say('Printer reconnecting · You can still scan & design', '打印机连接恢复中 · 仍可扫码定制')
      : view.warning === 'gripper_offline'
      ? say('Hardware reconnecting · Staff assistance may be needed', '机械臂连接异常 · 请联系工作人员')
      : '';
    warningSlot.innerHTML = warnText
      ? `<div class="station-warning-bar" role="status"><span class="warn-dot"></span><span>${esc(warnText)}</span></div>`
      : '';

    // 2. View panels visibility
    (['home', 'printing', 'orders'] as const).forEach(v => {
      root.querySelector<HTMLElement>(`[data-view-panel="${v}"]`)?.classList.toggle('active', v === currentView);
    });

    // 3. VIEW 1: Home Poster copy
    posterHeadline.innerHTML = language === 'zh-CN'
      ? '印出<em class="zh-em">独一无二</em><span class="line2">的专属壳<span class="min-tag">3分钟取</span></span>'
      : 'MAKE IT<span class="line2"><em class="en-em">yours.</em><span class="min-tag">IN 3 MIN</span></span>';
    polaroidBadge.textContent = '✦ AI →';
    polaroidCap.textContent = language === 'zh-CN' ? CASE_PAIRS[activeIdx].zhCap : CASE_PAIRS[activeIdx].enCap;

    // 4. VIEW 2: Live Printing
    const printOrder = activePrintOrder || readyOrder || queuedOrders[0] || null;
    const printCode = printOrder ? shortOrderCode(printOrder) : '#----';
    const printModel = modelName(printOrder);
    const pStatus = data?.printStatus || (activePrintOrder ? activePrintOrder.printStatus : 'idle');
    const isFailed = pStatus.endsWith('_failed');

    const grabPct =
      pStatus === 'grabbing' || pStatus === 'grab_failed'
        ? (data?.stageProgress.grabbing ?? data?.progress ?? 0)
        : ['grab_success', 'printing', 'print_success', 'print_failed', 'delivering', 'deliver_success', 'deliver_failed'].includes(pStatus)
        ? 100
        : 0;
    const uvPct =
      pStatus === 'printing' || pStatus === 'print_failed'
        ? (data?.stageProgress.printing ?? data?.progress ?? 0)
        : ['print_success', 'delivering', 'deliver_success', 'deliver_failed'].includes(pStatus)
        ? 100
        : 0;
    const dispensePct =
      pStatus === 'delivering' || pStatus === 'deliver_failed'
        ? (data?.stageProgress.delivering ?? data?.progress ?? 0)
        : pStatus === 'deliver_success'
        ? 100
        : 0;

    const overallPct =
      data?.progress !== null && data?.progress !== undefined
        ? data.progress
        : pStatus === 'deliver_success'
        ? 100
        : Math.round(grabPct * 0.15 + uvPct * 0.7 + dispensePct * 0.15);

    printHeadline.innerHTML = language === 'zh-CN'
      ? `正在<em class="zh-em">现场打印</em><span class="line2"><em class="en-em">${esc(printCode)}</em><span class="model-tag">${esc(printModel)}</span></span>`
      : `NOW PRINTING<span class="line2"><em class="en-em">${esc(printCode)}</em><span class="model-tag">${esc(printModel)}</span></span>`;

    telLiveUv.textContent = isFailed
      ? say('NEEDS ASSIST', '需要协助')
      : say('LIVE UV INK', 'UV 高清喷印');
    telFinishLbl.textContent = say('Finish', '工艺材质');
    telFinishVal.textContent = say('Matte HD UV', '磨砂防刮 UV');
    telQueueLbl.textContent = say('Up Next', '排队状态');
    telQueueVal.textContent = language === 'zh-CN'
      ? `后方 ${queuedOrders.length} 单等待`
      : `${queuedOrders.length} in Queue`;

    progTop.textContent = say('PROGRESS', '打印进度');
    progNum.textContent = `${overallPct}%`;
    progEta.textContent = pStatus === 'deliver_success'
      ? say('Ready below ↓', '已出货请取件 ↓')
      : isFailed
      ? say('Contact staff', '请联系工作人员')
      : formatEta(overallPct);

    // Artwork in printing stage + camera bed fallback (only rebuild when source changes)
    const printPreviewUrl = resolveOrderPreviewUrl(printOrder);
    const uvVisualKey = `${printOrder?.tradeNo || 'default'}|${printPreviewUrl || ''}`;
    if (uvVisualKey !== lastUvVisualKey) {
      lastUvVisualKey = uvVisualKey;
      uvCaseVisual.innerHTML = buildCaseArtworkMarkup(printPreviewUrl, `Printing Case ${printCode}`);
      camBedVisual.innerHTML = buildCaseArtworkMarkup(printPreviewUrl, `Live Printer Bed ${printCode}`);
    }

    // Dynamic unprinted veil & gantry sweep
    const revealPct = pStatus === 'printing' ? uvPct : pStatus === 'grabbing' || pStatus === 'grab_success' ? 0 : 100;
    const veilTop = 31.6 + (64.9 * revealPct) / 100;
    const veilHeight = Math.max(0, (64.9 * (100 - revealPct)) / 100);
    uvUnprintedVeil.style.setProperty('--veil-top', `${veilTop.toFixed(1)}%`);
    uvUnprintedVeil.style.setProperty('--veil-height', `${veilHeight.toFixed(1)}%`);
    uvUnprintedVeil.style.display = revealPct >= 99 ? 'none' : 'block';
    uvGantry.classList.toggle('is-paused', pStatus !== 'printing' && pStatus !== 'grabbing' && pStatus !== 'grab_success');

    // Mode visibility (Live Camera vs Simulated UV Print)
    simPrintWrap.classList.toggle('is-hidden', showLivePreview);
    telemetryCard.classList.toggle('is-hidden', showLivePreview);
    progressSticker.classList.toggle('is-hidden', showLivePreview);
    liveCameraCard.classList.toggle('active', showLivePreview);

    camLiveHud.textContent = say('LIVE CAMERA · PRINTER BED', '实时摄像头 · 打印仓画面');
    camHudMeta.textContent = `CAM-01 · ${overallPct}%`;
    camToggleBtn.classList.toggle('live-active', showLivePreview);
    camToggleText.textContent = showLivePreview
      ? say('Switch to Print Preview', '切换模拟打印动画')
      : say('Switch to Live Camera', '切换摄像头实时画面');

    const hidePhotoBlur = !showEffect;
    privacyBtn.classList.toggle('is-gone', showLivePreview);
    privacyBtn.classList.toggle('hidden-on', hidePhotoBlur);
    privacyIcon.textContent = hidePhotoBlur ? '🙈' : '👁️';
    privacyText.textContent = hidePhotoBlur ? say('Show Photo', '显示图案') : say('Hide Photo', '隐藏图案');
    privacyChip.textContent = say('🔒 Privacy Blur ON', '🔒 已开启隐私模糊');
    uvPrivacyBlur.classList.toggle('active', hidePhotoBlur);

    // 3-Stage Stepper Pills
    const step1Class = grabPct >= 100 ? 'done' : pStatus === 'grab_failed' ? 'failed' : pStatus === 'grabbing' ? 'active' : 'pending';
    const step2Class = uvPct >= 100 ? 'done' : pStatus === 'print_failed' ? 'failed' : (pStatus === 'printing' || pStatus === 'grab_success') ? 'active' : 'pending';
    const step3Class = dispensePct >= 100 ? 'done' : pStatus === 'deliver_failed' ? 'failed' : (pStatus === 'delivering' || pStatus === 'print_success') ? 'active' : 'pending';

    const pillPrefix = (cls: string) => (cls === 'done' ? '✓ ' : cls === 'active' ? '● ' : cls === 'failed' ? '! ' : '');
    stepsRow.innerHTML = language === 'zh-CN'
      ? `<div class="st-pill ${step1Class}">${pillPrefix(step1Class)}1. 抓取 · ${grabPct}%</div>
         <span class="st-arrow">→</span>
         <div class="st-pill ${step2Class}">${pillPrefix(step2Class)}2. 喷印 · ${uvPct}%</div>
         <span class="st-arrow">→</span>
         <div class="st-pill ${step3Class}">${pillPrefix(step3Class)}3. 出货 · ${dispensePct}%</div>`
      : `<div class="st-pill ${step1Class}">${pillPrefix(step1Class)}1. Grabbed · ${grabPct}%</div>
         <span class="st-arrow">→</span>
         <div class="st-pill ${step2Class}">${pillPrefix(step2Class)}2. UV Print · ${uvPct}%</div>
         <span class="st-arrow">→</span>
         <div class="st-pill ${step3Class}">${pillPrefix(step3Class)}3. Dispense · ${dispensePct}%</div>`;
    stepperBarFill.style.width = `${overallPct}%`;

    // 5. VIEW 3: Live Orders Queue
    ordersTitle.innerHTML = language === 'zh-CN'
      ? '本机<em class="zh-em">实时订单</em>'
      : 'LIVE <em class="en-em">orders.</em>';
    activeCountBadge.textContent = language === 'zh-CN'
      ? `${displayOrdersCount} 笔进行中 · 自动刷新`
      : `${displayOrdersCount} ACTIVE · AUTO REFRESH`;

    let nextOrdersTopHtml = '';
    if (readyOrder) {
      nextOrdersTopHtml += `
        <div class="section-tag">${say('✦ READY FOR PICKUP', '✦ 已出货 · 请取件')}</div>
        <div class="order-card-ready">
          <div class="case-thumb-box">${orderThumbHtml(readyOrder, 3)}</div>
          <div class="order-meta">
            <div class="order-id-row">
              <span class="order-num">${esc(shortOrderCode(readyOrder))}</span>
              <span class="order-device">${esc(modelName(readyOrder))}</span>
            </div>
            <div class="order-sub">${say('Printed &amp; ready · Collect from slot below', '已完成打印并出货 · 请在机器下方取货口取走')}</div>
          </div>
          <div class="status-col">
            <div class="pill-ready">${say('✓ COLLECT BELOW ↓', '✓ 下方取货 ↓')}</div>
            <span class="eta-note teal">${say('Ready for pickup', '请尽快取件')}</span>
          </div>
        </div>`;
    }
    if (activePrintOrder) {
      const stageNum = processStage === 'grabbing' ? '1/3' : processStage === 'delivering' ? '3/3' : '2/3';
      nextOrdersTopHtml += `
        <div class="section-tag">${say('✦ PRINTING RIGHT NOW', '✦ 正在现场打印')}</div>
        <div class="order-card-printing" data-action="go-printing" role="button" tabindex="0">
          <div class="case-thumb-box">${orderThumbHtml(activePrintOrder, 2)}</div>
          <div class="order-meta">
            <div class="order-id-row">
              <span class="order-num">${esc(shortOrderCode(activePrintOrder))}</span>
              <span class="order-device">${esc(modelName(activePrintOrder))}</span>
            </div>
            <div class="order-sub">${language === 'zh-CN' ? `第 ${stageNum} 阶段 · UV 高清防刮喷印中` : `Stage ${stageNum} · High-definition UV ink printing`}</div>
            <div class="mini-progress-track"><div class="mini-progress-fill" style="width:${overallPct}%"></div></div>
          </div>
          <div class="status-col">
            <div class="pill-printing">${language === 'zh-CN' ? `● 打印中 ${overallPct}%` : `● PRINTING ${overallPct}%`}</div>
            <span class="eta-note">${esc(formatEta(overallPct))}</span>
          </div>
        </div>`;
    }
    if (nextOrdersTopHtml !== lastOrdersTopHtml) {
      ordersTopFixed.innerHTML = nextOrdersTopHtml;
      lastOrdersTopHtml = nextOrdersTopHtml;
    }

    secNextLabel.textContent = language === 'zh-CN'
      ? `✦ 排队等待中 (${queuedOrders.length})`
      : `✦ UP NEXT IN QUEUE (${queuedOrders.length})`;
    scrollHintPill.textContent = say('↕ Auto-scroll · Swipe to browse', '↕ 自动慢滚 · 可上下滑动');
    scrollHintPill.style.display = queuedOrders.length > 2 ? 'inline-flex' : 'none';

    const nextUpnextHtml = queuedOrders.length
      ? queuedOrders.map((item, idx) => {
          const isFirst = idx === 0;
          const badgeText = isFirst
            ? say('NEXT #1', '下一单')
            : language === 'zh-CN' ? `排第 ${idx + 1} 位` : `QUEUE #${idx + 1}`;
          const waitMin = idx * 3 + 4;
          const etaText = language === 'zh-CN' ? `预计等待约 ${waitMin} 分钟` : `Est. wait ~${waitMin} min`;
          return `<div class="upnext-card">
            <div class="mini-thumb">${orderThumbHtml(item, idx)}</div>
            <div class="upnext-info">
              <div class="upnext-top">
                <span class="upnext-num">${esc(shortOrderCode(item))}</span>
                <span class="upnext-badge${isFirst ? ' next-one' : ''}">${esc(badgeText)}</span>
              </div>
              <div class="upnext-model">${esc(modelName(item))}</div>
              <div class="upnext-eta">${esc(etaText)}</div>
            </div>
          </div>`;
        }).join('')
      : `<div class="queue-empty-box" style="grid-column:1 / -1;">${say('No waiting orders · Scan below to print right away!', '当前无人排队 · 扫码下单立即开印！')}</div>`;

    if (nextUpnextHtml !== lastUpnextHtml) {
      upnextGridHost.innerHTML = nextUpnextHtml;
      lastUpnextHtml = nextUpnextHtml;
    }

    const recentChipsHtml = recentOrders.length
      ? recentOrders.map(o => `<span class="recent-chip">${esc(shortOrderCode(o))} ✓</span>`).join('')
      : `<span class="recent-chip">${say('Ready', '空闲')}</span>`;
    const nextRecentHtml = `
      <div class="recent-left">
        <span class="recent-lbl">${say('RECENTLY COLLECTED', '近期已取件')}</span>
        ${recentChipsHtml}
      </div>
      <div class="pickup-tip">${language === 'zh-CN' ? '<span>↓</span> 出货后下方取货口亮灯提示' : '<span>↓</span> Slot lights up when ready'}</div>`;
    if (nextRecentHtml !== lastRecentHtml) {
      recentStrip.innerHTML = nextRecentHtml;
      lastRecentHtml = nextRecentHtml;
    }

    // 6. Shared Bottom Dock (Cream Ribbon + Teal QR Dock + Pink Footer)
    const ribbonMap: Record<KioskView, string> = language === 'zh-CN'
      ? {
          home: '<span>✦ 现场 3 分钟打印</span><span>✦ 登录领免费 AI</span><span>✦ 赠同款壁纸</span><span>✦ 免下载 App</span>',
          printing: `<span>✦ 正在打印 ${esc(printCode)}</span><span>✦ 下一单扫码直印</span><span>✦ 登录领免费 AI</span><span>✦ 3分钟出壳</span>`,
          orders: '<span>✦ 本机实时队列</span><span>✦ 每单仅需 3 分钟</span><span>✦ 赠同款壁纸</span><span>✦ 免下载 App</span>',
        }
      : {
          home: '<span>✦ PRINTED IN 3 MIN</span><span>✦ FREE AI CREDITS</span><span>✦ FREE WALLPAPER</span><span>✦ NO APP NEEDED</span>',
          printing: `<span>✦ NOW PRINTING ${esc(printCode)}</span><span>✦ WANT YOURS NEXT?</span><span>✦ FREE AI CREDITS</span><span>✦ 3 MIN PRINT</span>`,
          orders: '<span>✦ LIVE STATION QUEUE</span><span>✦ 3 MIN PER CASE</span><span>✦ FREE WALLPAPER</span><span>✦ NO APP NEEDED</span>',
        };
    ribbonTrack.innerHTML = ribbonMap[currentView];

    const nextQrFrameHtml = !reason && qrSvg
      ? `<div class="qr">${qrSvg}</div>`
      : `<div class="qr-placeholder">${SCAN_PLACEHOLDER_ICON}<span>${esc(reasonMessage(reason || 'loading'))}</span></div>`;
    if (nextQrFrameHtml !== lastQrFrameHtml) {
      qrFrame.innerHTML = nextQrFrameHtml;
      lastQrFrameHtml = nextQrFrameHtml;
    }

    const qrCopyMap: Record<KioskView, {heading: string; flow: string; note: string}> = language === 'zh-CN'
      ? {
          home: {
            heading: '手机扫码 · 马上做壳',
            flow: '<svg width="24" height="24"><use href="#popomo-ic-cam"/></svg><span>扫码体验</span><span class="sep">→</span><span>领免费 AI 次数</span><span class="sep">→</span><span>3分钟取壳</span>',
            note: '浏览器直接体验 · 一键登录即送免费 AI 次数',
          },
          printing: {
            heading: '也想做一款？马上扫码',
            flow: '<svg width="24" height="24"><use href="#popomo-ic-cam"/></svg><span>扫码体验</span><span class="sep">→</span><span>领免费 AI 次数</span><span class="sep">→</span><span>排队直印</span>',
            note: '浏览器直接体验 · 一键登录即送免费 AI 次数',
          },
          orders: {
            heading: '查订单或新建定制',
            flow: '<svg width="24" height="24"><use href="#popomo-ic-cam"/></svg><span>扫码查询</span><span class="sep">→</span><span>领免费 AI 次数</span><span class="sep">→</span><span>加入队列</span>',
            note: '浏览器直接查订单进度，或扫码定制专属手机壳',
          },
        }
      : {
          home: {
            heading: 'Scan with Camera',
            flow: '<svg width="24" height="24"><use href="#popomo-ic-cam"/></svg><span>Scan</span><span class="sep">→</span><span>Claim Free AI</span><span class="sep">→</span><span>Print in 3 Min</span>',
            note: 'Instant web preview · Sign in for free AI credits',
          },
          printing: {
            heading: 'Want yours Next?',
            flow: '<svg width="24" height="24"><use href="#popomo-ic-cam"/></svg><span>Scan</span><span class="sep">→</span><span>Claim Free AI</span><span class="sep">→</span><span>Print Next</span>',
            note: 'Instant web preview · Sign in for free AI credits',
          },
          orders: {
            heading: 'Track or Create New',
            flow: '<svg width="24" height="24"><use href="#popomo-ic-cam"/></svg><span>Scan</span><span class="sep">→</span><span>Claim Free AI</span><span class="sep">→</span><span>Join Queue</span>',
            note: 'Check your order receipt or start a custom case in browser',
          },
        };

    const copy = qrCopyMap[currentView];
    qrHeading.textContent = copy.heading;
    flowStrip.innerHTML = copy.flow;
    h5Note.textContent = reason ? reasonMessage(reason) : copy.note;
    trustNoApp.textContent = say('No App Needed', '免下载 App');

    // 7. Pink Footer
    const attention =
      !!view.error ||
      !!view.warning ||
      (!!data &&
        (data.locked ||
          !data.showEntry ||
          !data.stockAvailable ||
          data.stockCount === 0 ||
          !!data.printStatus?.endsWith('_failed') ||
          Object.values(data.devices).some(s => s === 'disconnected' || s === 'connecting')));
    statusDot.classList.toggle('attention', attention);

    const statusPrefix =
      currentView === 'printing' && activePrintOrder
        ? language === 'zh-CN' ? `打印中 ${printCode}` : `Printing ${printCode}`
        : currentView === 'orders'
        ? say('Online', '设备在线')
        : say('Ready', '设备在线');
    statusText.textContent = `${statusPrefix} · ${stationId}`;

    footPrintingBtn.textContent = say('Printing', '打印进度');
    footPrintingBtn.classList.toggle('active-tab', currentView === 'printing');
    footOrdersBtn.textContent = language === 'zh-CN' ? `订单队列 (${displayOrdersCount})` : `Orders (${displayOrdersCount})`;
    footOrdersBtn.classList.toggle('active-tab', currentView === 'orders');
    footHelpBtn.textContent = say('Help', '帮助');

    const statusToggleBtn = root.querySelector<HTMLButtonElement>('[data-status-toggle]');
    statusToggleBtn?.setAttribute('aria-expanded', String(statusOpen));

    // Device status popover
    const nextStatusPopoverHtml = buildDeviceStatusPopover(data, reason, qrUrl);
    if (nextStatusPopoverHtml !== lastStatusPopoverHtml) {
      statusPopoverSlot.innerHTML = nextStatusPopoverHtml;
      lastStatusPopoverHtml = nextStatusPopoverHtml;
    }

    // Help Modal
    modalMask.classList.toggle('open', helpOpen);
    if (helpOpen) {
      modalTitle.textContent = say('Help & Support', '使用帮助');
      const contactHtml = data?.contact
        ? `<p>${say('Station staff contact:', '工作人员联系：')} <strong>${esc(data.contact)}</strong></p>`
        : '';
      modalBody.innerHTML = language === 'zh-CN'
        ? `<p>手机扫码直接在浏览器打开（无需下载 App），可先体验挑款/传图，一键登录即送免费 AI 作图次数，现场 3 分钟打印取壳。</p><p>如遇异常请在订单页联系客服并报设备号 <strong>${esc(stationId)}</strong>。</p>${contactHtml}`
        : `<p>Scan the QR code with your phone camera to open the web studio (no app required). Browse templates right away, or sign in to claim your free AI credits. Printed here in 3 minutes.</p><p>Need help? Contact support in your order page with <strong>${esc(stationId)}</strong>.</p>${contactHtml}`;
    }
  }

  // ================= EVENT HANDLERS =================
  function onClick(event: Event) {
    const target = event.target as Element;

    const langBtn = target.closest<HTMLElement>('[data-language]');
    if (langBtn) {
      const nextLang = langBtn.dataset.language;
      if ((nextLang === 'en-US' || nextLang === 'zh-CN') && nextLang !== language) {
        language = nextLang;
        cachedQrMarkup = '';
        const url = new URL(location.href);
        url.searchParams.set('lang', language);
        history.replaceState(history.state, '', url);
        render();
        renderStage(false);
      }
      return;
    }

    const slotEl = target.closest<HTMLElement>('[data-case-slot]');
    if (slotEl) {
      selectCase(Number(slotEl.dataset.caseSlot), true);
      return;
    }
    const dotEl = target.closest<HTMLElement>('[data-case-dot]');
    if (dotEl) {
      selectCase(Number(dotEl.dataset.caseDot), true);
      return;
    }

    if (target.closest('[data-modal-card]') && !target.closest('[data-action="close-help"]')) {
      return;
    }

    const actionEl = target.closest<HTMLElement>('[data-action]');
    const action = actionEl?.dataset.action;
    if (action === 'go-home') { setKioskView('home', true); return; }
    if (action === 'go-printing') { setKioskView('printing', true); return; }
    if (action === 'go-orders') { setKioskView('orders', true); return; }
    if (action === 'prev-case') { selectCase(activeIdx - 1, true); return; }
    if (action === 'next-case') { selectCase(activeIdx + 1, true); return; }
    if (action === 'toggle-camera') {
      showLivePreview = !showLivePreview;
      if (showLivePreview) void startLiveCameraStream();
      else stopLiveCameraStream();
      render();
      return;
    }
    if (action === 'toggle-privacy') {
      showEffect = !showEffect;
      render();
      return;
    }
    if (action === 'open-help') {
      helpOpen = true;
      statusOpen = false;
      render();
      return;
    }
    if (action === 'close-help') {
      helpOpen = false;
      render();
      return;
    }
    if (action === 'toggle-status') {
      statusOpen = !statusOpen;
      render();
      return;
    }

    if (statusOpen && !target.closest('[data-status-popover]') && !target.closest('[data-status-toggle]')) {
      statusOpen = false;
      render();
    }
  }

  function onChange(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.matches('[data-debug-toggle]')) {
      showDebug = input.checked;
      controller?.setDebug(showDebug);
      render();
    }
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      if (helpOpen) { helpOpen = false; render(); }
      else if (statusOpen) { statusOpen = false; render(); }
    }
  }

  root.addEventListener('click', onClick);
  root.addEventListener('change', onChange);
  root.addEventListener('keydown', onKeyDown);

  function start() {
    controller?.dispose();
    if (!bridge) {
      view = {data: null, loading: false, error: 'host-missing', updatedAt: null};
      render();
      return;
    }
    view = {data: null, loading: true, error: null, updatedAt: null};
    render();
    controller = new TerminalController(
      bridge,
      next => {
        view = next;
        render();
        options.onView?.(next);
      },
      15000,
      10000,
      !!options.debug && showDebug,
    );
    void controller.start();
  }

  function visibilityChanged() { if (!document.hidden) void controller?.refresh(); }
  function suspend() { controller?.dispose(); stopLiveCameraStream(); }
  function pageShown(event: PageTransitionEvent) { if (event.persisted && !disposed) start(); }

  function fitViewport() {
    const vw = kioskViewport.clientWidth || window.innerWidth || 1080;
    const vh = kioskViewport.clientHeight || window.innerHeight || 1920;
    const scale = Math.min(vw / 1080, vh / 1920);
    kioskScreen.style.transform = Math.abs(scale - 1) < 0.001 ? '' : `scale(${scale})`;
  }
  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fitViewport) : null;
  resizeObserver?.observe(kioskViewport);
  window.addEventListener('resize', fitViewport);
  fitViewport();

  document.addEventListener('visibilitychange', visibilityChanged);
  window.addEventListener('pagehide', suspend);
  window.addEventListener('pageshow', pageShown);

  renderStage(false);
  start();
  startAutoCarousel();
  if (currentView === 'orders') startQueueAutoScroll();

  return {
    refresh() { if (!disposed) void controller?.retry(); },
    dispose() {
      if (disposed) return;
      disposed = true;
      suspend();
      stopAutoCarousel();
      stopQueueAutoScroll();
      resizeObserver?.disconnect();
      window.removeEventListener('resize', fitViewport);
      clearTimeout(polaroidSwapTimer);
      clearTimeout(qrPulseTimer);
      root.removeEventListener('error', onImageError, true);
      root.removeEventListener('click', onClick);
      root.removeEventListener('change', onChange);
      root.removeEventListener('keydown', onKeyDown);
      for (const evt of queueScrollEvents) {
        queueScrollViewport.removeEventListener(evt, pauseQueueAutoScrollForTouch);
      }
      document.removeEventListener('visibilitychange', visibilityChanged);
      window.removeEventListener('pagehide', suspend);
      window.removeEventListener('pageshow', pageShown);
      root.replaceChildren();
    },
  };
}
