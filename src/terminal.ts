import QRCode from 'qrcode';
import popomoLogo from './assets/popomo-logo.png';
import shellIphone16Pro from './assets/shell-iphone-16-pro.png';
import shellIphone17Pro from './assets/shell-iphone-17-pro.png';
import shellIphone17 from './assets/shell-iphone-17.png';
import officialStarBefore from './assets/official-star-before.png';
import officialStarCollage from './assets/official-star-collage.png';
import officialCatBefore from './assets/official-cat-before.png';
import officialCatAfter from './assets/official-cat-after.png';
import officialCouplesBefore from './assets/official-couples-before.png';
import officialCouplesAfter from './assets/official-couples-after.png';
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
  deviceDebug?: string;
  brandUrl?: string;
  checkout?: Pick<CheckoutWindow,'open'>;
}

type KioskView = 'home' | 'printing' | 'orders';

type ShellModelKey = '17-pro' | '16-pro' | '17' | 'generic';

interface ShellSpec {
  key: ShellModelKey;
  img: string | null;
  top: number;
  bottom: number;
  left: number;
  width: number;
  height: number;
  gantryStart: number;
  gantryEnd: number;
}

const SHELL_SPECS: Record<ShellModelKey, ShellSpec> = {
  '17-pro': {
    key: '17-pro',
    img: shellIphone17Pro,
    top: 28.18,
    bottom: 97.68,
    left: 5.81,
    width: 88.65,
    height: 69.5,
    gantryStart: 29.5,
    gantryEnd: 95.0,
  },
  '16-pro': {
    key: '16-pro',
    img: shellIphone16Pro,
    top: 2.12,
    bottom: 97.94,
    left: 5.76,
    width: 88.62,
    height: 95.82,
    gantryStart: 5.0,
    gantryEnd: 95.0,
  },
  '17': {
    key: '17',
    img: shellIphone17,
    top: 2.65,
    bottom: 97.61,
    left: 5.9,
    width: 87.8,
    height: 94.96,
    gantryStart: 5.5,
    gantryEnd: 95.0,
  },
  generic: {
    key: 'generic',
    img: null,
    top: 2.0,
    bottom: 98.0,
    left: 3.8,
    width: 92.4,
    height: 96.0,
    gantryStart: 4.5,
    gantryEnd: 95.5,
  },
};

function resolveShellSpec(model?: string | null): ShellSpec {
  const m = (model ?? '').trim().toLowerCase();
  if (!m) return SHELL_SPECS.generic;
  if (/(?:galaxy|samsung|pixel|huawei|honor|xiaomi|redmi|oppo|vivo|oneplus|realme|motorola|nokia)/.test(m)) {
    return SHELL_SPECS.generic;
  }
  if (/(?:^|[^0-9a-z]|iphone\s*)(?:17|18)\s*pro(?:\b|[^a-z]|$)/.test(m)) {
    return SHELL_SPECS['17-pro'];
  }
  if (/(?:^|[^0-9a-z]|iphone\s*)(?:12|13|14|15|16)\s*pro(?:\b|[^a-z]|$)/.test(m)) {
    return SHELL_SPECS['16-pro'];
  }
  if (/(?:^|[^0-9a-z]|iphone\s*)1[67](?:$|[^0-9a-z])/.test(m) && !/16\s*e/.test(m) && !/\bpro\b/.test(m)) {
    return SHELL_SPECS['17'];
  }
  return SHELL_SPECS.generic;
}

const CASE_PAIRS = [
  {
    shellModel: '16-pro' as ShellModelKey,
    shellImg: shellIphone16Pro,
    caseImg: officialStarCollage,
    beforeImg: officialStarBefore,
    objPos: 'center 22%',
    enCap: 'Your Photo',
    zhCap: '你的实拍原图',
  },
  {
    shellModel: '16-pro' as ShellModelKey,
    shellImg: shellIphone16Pro,
    caseImg: officialCatAfter,
    beforeImg: officialCatBefore,
    objPos: 'center 58%',
    enCap: 'Your Pet',
    zhCap: '你的萌宠原图',
  },
  {
    shellModel: '16-pro' as ShellModelKey,
    shellImg: shellIphone16Pro,
    caseImg: officialCouplesAfter,
    beforeImg: officialCouplesBefore,
    objPos: '5% center',
    enCap: 'Your Moment',
    zhCap: '你的旅行原图',
  },
] as const;

const FALLBACK_CASE_THUMBS = [
  officialStarCollage,
  officialCatAfter,
  officialCouplesAfter,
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
  <symbol id="popomo-ic-eye" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>
  </symbol>
  <symbol id="popomo-ic-eye-off" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-6.2 0-10-7-10-7a21.8 21.8 0 0 1 5.06-5.94"/><path d="M9.9 4.24A10.94 10.94 0 0 1 12 5c6.2 0 10 7 10 7a21.8 21.8 0 0 1-3.17 4.49"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><line x1="2" y1="2" x2="22" y2="22"/>
  </symbol>
  <symbol id="popomo-ic-alert" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
    <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
  </symbol>
  <symbol id="popomo-ic-lock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
    <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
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
  const debugEnabled = options.deviceDebug === '1';
  let showDebug = false;

  // Camera stream management
  let cameraStream: MediaStream | null = null;
  let cameraRequestId = 0;
  let cameraLive = false;
  let hasPhysicalCamera = false;
  let lastFocusedBeforeModal: HTMLElement | null = null;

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
    if (!order) return '';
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

  function reasonMessage(reason: string, data: Snapshot | null = null): string {
    if (reason === 'paused') {
      if (data?.locked) return say('This station is locked. Please contact store staff.', '当前设备已锁定，请联系工作人员。');
      if (data && !data.showEntry) return say('Mobile entry is currently disabled on this station.', '后台已关闭该设备的手机扫码入口。');
    }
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
              ${CASE_PAIRS.map(
                (p, i) => `<div class="case-slot" data-case-slot="${i}">
                  <div class="real-case-mockup" data-shell-model="${p.shellModel}">
                    <div class="real-case-back">
                      <img class="real-case-art" src="${esc(p.caseImg)}" style="object-position:${esc(p.objPos)}" alt="POPOMO Case ${i + 1}" draggable="false" />
                    </div>
                    <img class="real-case-frame" src="${esc(p.shellImg)}" alt="" aria-hidden="true" draggable="false" />
                  </div>
                </div>`,
              ).join('')}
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

        <div class="print-idle-card" data-el="printIdleCard">
          <div class="print-idle-badge" data-el="printIdleBadge">STATION IDLE</div>
          <h2 class="print-idle-title" data-el="printIdleTitle">No active print job</h2>
          <p class="print-idle-desc" data-el="printIdleDesc">Scan the QR code below to design your case and print right away.</p>
          <div class="print-idle-actions">
            <button type="button" class="idle-action-btn primary" data-action="go-home" data-el="printIdleHomeBtn">Browse Styles</button>
            <button type="button" class="idle-action-btn" data-action="go-orders" data-el="printIdleOrdersBtn">View Queue</button>
          </div>
        </div>

        <div class="print-stage" data-el="printStage">
          <div class="bg-giant-type" aria-hidden="true">
            <div class="bg-word solid" style="font-size:224px;">PRINTING</div>
            <div class="bg-word outline" style="font-size:224px;">UV LIVE</div>
          </div>
          <div class="hero-disc" style="width:540px;height:540px;"></div>

          <div class="telemetry-card" data-el="telemetryCard">
            <div class="tel-badge" data-el="telBadge"><span class="tel-dot"></span><span data-el="telLiveUv">LIVE UV INK</span></div>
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
            <span class="st-num progress-number" data-el="progNum">--</span>
            <span class="st-eta" data-el="progEta">Syncing…</span>
          </div>

          <!-- Simulated UV Printhead Mode -->
          <div class="uv-case-wrap" data-el="simPrintWrap">
            <div data-el="uvCaseVisual"></div>
            <div class="uv-privacy-overlay" data-el="uvPrivacyOverlay">
              <span class="uv-privacy-chip"><svg width="18" height="18" aria-hidden="true"><use href="#popomo-ic-lock"/></svg><span data-el="privacyChip">Privacy Blur ON</span></span>
            </div>
            <div class="uv-failed-overlay" data-el="uvFailedOverlay">
              <div class="uv-failed-card">
                <svg width="42" height="42" aria-hidden="true"><use href="#popomo-ic-alert"/></svg>
                <strong data-el="uvFailedTitle">Print Paused</strong>
                <span data-el="uvFailedDesc">Please contact store staff for assistance.</span>
              </div>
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
            <div class="cam-privacy-overlay" data-el="camPrivacyOverlay">
              <span class="uv-privacy-chip"><svg width="18" height="18" aria-hidden="true"><use href="#popomo-ic-lock"/></svg><span data-el="camPrivacyChip">Privacy Blur ON</span></span>
            </div>
            <div class="cam-hud-top">
              <span class="cam-rec-pill"><span class="cam-rec-dot" data-el="camRecDot"></span><span data-el="camLiveHud">PRINTER BED VIEW</span></span>
              <span class="cam-hud-meta" data-el="camHudMeta">0%</span>
            </div>
            <span class="cam-reticle tl"></span>
            <span class="cam-reticle tr"></span>
            <span class="cam-reticle bl"></span>
            <span class="cam-reticle br"></span>
          </div>
        </div>

        <div class="print-controls-row" data-el="printControlsRow">
          <button type="button" class="cam-toggle-btn" data-action="toggle-camera" data-el="camToggleBtn">
            <svg width="22" height="22" aria-hidden="true"><use href="#popomo-ic-cam"/></svg>
            <span data-el="camToggleText">Switch to Live Camera</span>
          </button>
          <button type="button" class="privacy-btn" data-action="toggle-privacy" data-el="privacyBtn">
            <svg width="22" height="22" aria-hidden="true"><use data-el="privacyIconUse" href="#popomo-ic-eye-off"/></svg>
            <span data-el="privacyText">Hide Photo</span>
          </button>
        </div>

        <div class="stepper-panel" data-el="stepperPanel">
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
            <div class="queue-fade-bottom" data-el="queueFadeBottom"></div>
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
    <section class="qr-dock" data-el="qrDock">
      <div class="qr-panel">
        <div class="qr-frame" data-el="qrFrame"></div>
        <div class="qr-copy">
          <h2 class="qr-heading" data-el="qrHeading">Scan with Camera</h2>
          <div class="vi-pink-bar" data-el="flowStrip"></div>
          <div class="h5-note" data-el="h5Note">Instant web preview · Sign in for free AI credits</div>
          <div class="trust-row" data-el="trustRow">
            <span class="trust-chip"><svg width="18" height="18"><use href="#popomo-ic-spark"/></svg><span data-el="trustNoApp">No App Needed</span></span>
            <span class="trust-chip"><svg width="18" height="18"><use href="#popomo-ic-phone"/></svg><span>iPhone &amp; Galaxy</span></span>
          </div>
        </div>
      </div>
    </section>

    <!-- ================= OPTION C: BRAND PINK #E44592 FOOTER ================= -->
    <footer class="thin-footer">
      <button type="button" class="foot-left" data-action="toggle-status" data-status-toggle aria-expanded="false" aria-controls="device-status-popover">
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
    <div class="modal-mask" data-el="modalMask" data-action="close-help" aria-labelledby="helpModalTitle" aria-hidden="true">
      <div class="modal-card" data-modal-card>
        <div class="modal-head">
          <h3 class="modal-title" id="helpModalTitle" data-el="modalTitle">Help &amp; Support</h3>
          <button type="button" class="modal-close" data-action="close-help" data-el="modalCloseBtn" aria-label="Close">×</button>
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

  const printingPanel = root.querySelector<HTMLDivElement>('[data-view-panel="printing"]')!;
  const printHeadline = q<HTMLHeadingElement>('printHeadline');
  const printIdleCard = q<HTMLDivElement>('printIdleCard');
  const printIdleBadge = q<HTMLDivElement>('printIdleBadge');
  const printIdleTitle = q<HTMLHeadingElement>('printIdleTitle');
  const printIdleDesc = q<HTMLParagraphElement>('printIdleDesc');
  const printIdleHomeBtn = q<HTMLButtonElement>('printIdleHomeBtn');
  const printIdleOrdersBtn = q<HTMLButtonElement>('printIdleOrdersBtn');
  const printStage = q<HTMLDivElement>('printStage');
  const printControlsRow = q<HTMLDivElement>('printControlsRow');
  const stepperPanel = q<HTMLDivElement>('stepperPanel');
  const telemetryCard = q<HTMLDivElement>('telemetryCard');
  const telBadge = q<HTMLDivElement>('telBadge');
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
  const uvPrivacyOverlay = q<HTMLDivElement>('uvPrivacyOverlay');
  const privacyChip = q<HTMLSpanElement>('privacyChip');
  const uvFailedOverlay = q<HTMLDivElement>('uvFailedOverlay');
  const uvFailedTitle = q<HTMLElement>('uvFailedTitle');
  const uvFailedDesc = q<HTMLSpanElement>('uvFailedDesc');
  const uvUnprintedVeil = q<HTMLDivElement>('uvUnprintedVeil');
  const uvGantry = q<HTMLDivElement>('uvGantry');
  const liveCameraCard = q<HTMLDivElement>('liveCameraCard');
  const camLiveVideo = q<HTMLVideoElement>('camLiveVideo');
  const camBedVisual = q<HTMLDivElement>('camBedVisual');
  const camPrivacyOverlay = q<HTMLDivElement>('camPrivacyOverlay');
  const camPrivacyChip = q<HTMLSpanElement>('camPrivacyChip');
  const camRecDot = q<HTMLSpanElement>('camRecDot');
  const camLiveHud = q<HTMLSpanElement>('camLiveHud');
  const camHudMeta = q<HTMLSpanElement>('camHudMeta');
  const camToggleBtn = q<HTMLButtonElement>('camToggleBtn');
  const camToggleText = q<HTMLSpanElement>('camToggleText');
  const privacyBtn = q<HTMLButtonElement>('privacyBtn');
  const privacyIconUse = root.querySelector<SVGUseElement>('[data-el="privacyIconUse"]')!;
  const privacyText = q<HTMLSpanElement>('privacyText');
  const stepsRow = q<HTMLDivElement>('stepsRow');
  const stepperBarFill = q<HTMLDivElement>('stepperBarFill');

  const ordersTitle = q<HTMLHeadingElement>('ordersTitle');
  const activeCountBadge = q<HTMLSpanElement>('activeCountBadge');
  const ordersTopFixed = q<HTMLDivElement>('ordersTopFixed');
  const secNextLabel = q<HTMLDivElement>('secNextLabel');
  const scrollHintPill = q<HTMLSpanElement>('scrollHintPill');
  const queueScrollViewport = q<HTMLDivElement>('queueScrollViewport');
  const queueFadeBottom = q<HTMLDivElement>('queueFadeBottom');
  const upnextGridHost = q<HTMLDivElement>('upnextGridHost');
  const recentStrip = q<HTMLDivElement>('recentStrip');

  const ribbonTrack = q<HTMLDivElement>('ribbonTrack');
  const qrDock = q<HTMLElement>('qrDock');
  const qrFrame = q<HTMLDivElement>('qrFrame');
  const qrHeading = q<HTMLHeadingElement>('qrHeading');
  const flowStrip = q<HTMLDivElement>('flowStrip');
  const h5Note = q<HTMLDivElement>('h5Note');
  const trustRow = q<HTMLDivElement>('trustRow');
  const trustNoApp = q<HTMLSpanElement>('trustNoApp');
  const statusDot = q<HTMLSpanElement>('statusDot');
  const statusText = q<HTMLSpanElement>('statusText');
  const footPrintingBtn = q<HTMLButtonElement>('footPrintingBtn');
  const footOrdersBtn = q<HTMLButtonElement>('footOrdersBtn');
  const footHelpBtn = q<HTMLButtonElement>('footHelpBtn');
  const statusPopoverSlot = q<HTMLDivElement>('statusPopoverSlot');
  const modalMask = q<HTMLDivElement>('modalMask');
  const modalTitle = q<HTMLHeadingElement>('modalTitle');
  const modalCloseBtn = q<HTMLButtonElement>('modalCloseBtn');
  const modalBody = q<HTMLDivElement>('modalBody');

  // Cached HTML strings to prevent unnecessary DOM churn during polling
  let lastQrFrameHtml = '';
  let lastUvVisualKey = '';
  let lastOrdersTopHtml = '';
  let lastUpnextHtml = '';
  let lastRecentHtml = '';
  let lastStatusPopoverHtml = '';
  let lastHelpBodyHtml = '';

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
    const fallback = img.dataset.fallbackSrc || officialStarCollage;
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

  function updateQueueOverflowUi() {
    const hasOverflow =
      currentView === 'orders' &&
      queueScrollViewport.scrollHeight > queueScrollViewport.clientHeight + 8;
    scrollHintPill.style.display = hasOverflow ? 'inline-flex' : 'none';
    queueFadeBottom.classList.toggle('is-hidden', !hasOverflow);
  }

  // ================= LIVE CAMERA LAYER (<CameraLayer> WebRTC / MediaDevices) =================
  function stopLiveCameraStream() {
    cameraRequestId++;
    cameraLive = false;
    if (cameraStream) {
      for (const track of cameraStream.getTracks()) track.stop();
      cameraStream = null;
    }
    camLiveVideo.srcObject = null;
    camLiveVideo.classList.remove('is-streaming');
  }

  const hasCameraProbe =
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    typeof navigator.mediaDevices?.enumerateDevices === 'function';

  async function probePhysicalCamera() {
    if (!hasCameraProbe) {
      hasPhysicalCamera = false;
      showLivePreview = false;
      stopLiveCameraStream();
      render();
      return;
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      if (disposed) return;
      hasPhysicalCamera = devices.some(d => d.kind === 'videoinput');
    } catch {
      if (disposed) return;
      hasPhysicalCamera = false;
    }
    if (!hasPhysicalCamera && (showLivePreview || cameraLive)) {
      showLivePreview = false;
      stopLiveCameraStream();
    }
    render();
  }

  function onMediaDeviceChange() {
    if (!disposed) void probePhysicalCamera();
  }

  async function startLiveCameraStream() {
    const reqId = ++cameraRequestId;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      hasPhysicalCamera = false;
      showLivePreview = false;
      stopLiveCameraStream();
      render();
      return;
    }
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
      cameraLive = true;
      hasPhysicalCamera = true;
      camLiveVideo.srcObject = stream;
      camLiveVideo.classList.add('is-streaming');
      void camLiveVideo.play().catch(() => {});
      render();
    } catch {
      // No physical camera attached or permission denied — keep UV print preview cleanly visible.
      if (disposed) return;
      hasPhysicalCamera = false;
      showLivePreview = false;
      stopLiveCameraStream();
      render();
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
    render();
    if (next === 'printing' && showLivePreview) {
      void startLiveCameraStream();
    }
    if (next === 'orders') {
      if (prev !== 'orders') queueScrollViewport.scrollTop = 0;
      startQueueAutoScroll();
    } else {
      stopQueueAutoScroll();
    }
  }

  function buildCaseArtworkMarkup(previewUrl: string | null, alt: string, model?: string): string {
    const shell = resolveShellSpec(model);
    const frameMarkup = shell.img
      ? `\n      <img class="real-case-frame" src="${esc(shell.img)}" alt="" aria-hidden="true" draggable="false" />`
      : '';
    if (!previewUrl) {
      return `<div class="uv-real-case-shell uv-blank-case-shell" data-shell-model="${shell.key}" role="img" aria-label="${esc(alt)}">
      <div class="uv-real-case-back uv-blank-case-back">
        <div class="uv-blank-case-surface" aria-hidden="true"></div>
      </div>${frameMarkup}
    </div>`;
    }
    return `<div class="uv-real-case-shell" data-shell-model="${shell.key}">
      <div class="uv-real-case-back">
        <div class="uv-blank-case-surface" aria-hidden="true"></div>
        <img class="uv-real-case-art" data-order-preview="1" data-fallback-blank="1" src="${esc(previewUrl)}" alt="${esc(alt)}" referrerpolicy="no-referrer" decoding="async" draggable="false" />
      </div>${frameMarkup}
    </div>`;
  }

  function orderThumbHtml(order: QueueOrder, fallbackIdx: number, blurred = false): string {
    const fallback = FALLBACK_CASE_THUMBS[fallbackIdx % FALLBACK_CASE_THUMBS.length];
    const src = resolveOrderPreviewUrl(order);
    const cls = blurred ? ' class="order-thumb-blurred"' : '';
    if (!src) return `<img${cls} src="${esc(fallback)}" alt="${esc(shortOrderCode(order))}" />`;
    return `<img${cls} data-order-preview="1" data-fallback-src="${esc(fallback)}" src="${esc(src)}" alt="${esc(shortOrderCode(order))}" referrerpolicy="no-referrer" decoding="async" draggable="false" />`;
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
      ['netproxy', 'Network', '网络连接'],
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

    const debugSection = debugEnabled
      ? `${`<div class="device-status-orders">${esc(
          data?.ordersAvailable
            ? `${say('Returned', '接口返回')} ${data.ordersTotal} · ${say('Readable', '可显示')} ${data.orders.length} · ${say('Invalid', '异常')} ${data.ordersRejected}`
            : say('Order count unavailable', '订单数暂不可读'),
        )}</div>`}
        <label class="debug-toggle"><input type="checkbox" data-debug-toggle ${showDebug ? 'checked' : ''}>${say('Show debug logs', '显示调试日志')}</label>
        ${
          showDebug
            ? `<div class="debug-panel">
                <div>QR: ${esc(reason || 'OK')} ${url ? `<code>${esc(url)}</code>` : ''}</div>
                ${Object.entries(view.diagnostics?.commands || {}).map(([name, entry]) => `<div><strong>${esc(name)}</strong> (${entry.status}, ${entry.elapsedMs}ms)<pre>${esc(JSON.stringify(entry.value, null, 2) ?? 'undefined')}</pre></div>`).join('')}
              </div>`
            : ''
        }`
      : '';

    return `<aside class="status-popover" id="device-status-popover" data-status-popover role="dialog" aria-label="${esc(say('Device Status', '设备状态'))}">
      <div class="status-popover-head">
        <h3>${say('Device Status', '设备状态')} · ${esc(formatStationId(data))}</h3>
        <button type="button" class="status-popover-close" data-action="close-status" aria-label="${esc(say('Close', '关闭'))}">×</button>
      </div>
      <div class="device-status-grid">${cards}</div>
      ${notices.length ? `<div class="device-status-notice">${esc(notices.join(' · '))}</div>` : ''}
      ${debugSection}
    </aside>`;
  }

  function buildHelpModalBody(data: Snapshot | null, stationId: string): string {
    const steps: Array<{title: string; desc: string}> = [
      {
        title: say('Scan QR & design on phone', '手机扫码定制'),
        desc: say(
          'No app needed — pick your model, upload a photo, and pay on your phone.',
          '浏览器直接选机型、传图设计并下单（免下载 App）。',
        ),
      },
      {
        title: say('Confirm arrival & print (~3 min)', '到场确认开印（约 3 分钟）'),
        desc: say(
          'Paid orders confirm arrival on your phone without paying again; printing starts automatically in ~3 min.',
          '已付款无需重复支付，在手机点确认到场即自动开印。',
        ),
      },
      {
        title: say('Collect from slot below', '下方取货口取壳'),
        desc: say(
          'Track progress in Orders below and collect your finished case from the lit slot under the screen.',
          '可在底栏「订单队列」看进度，出货后在屏幕下方取货口取走成品。',
        ),
      },
    ];

    const stepsHtml = steps
      .map(
        (step, idx) => `<div class="help-step">
          <span class="help-step-num" aria-hidden="true">${idx + 1}</span>
          <div class="help-step-body">
            <strong>${esc(step.title)}</strong>
            <span>${esc(step.desc)}</span>
          </div>
        </div>`,
      )
      .join('');

    let stockSummary: string;
    let stockNoteHtml = '';
    if (!data) {
      stockSummary = say('Unavailable', '暂未连接');
    } else if (!data.stockAvailable) {
      stockSummary = say('Inventory unavailable · Check phone', '库存暂不可读 · 以手机端为准');
    } else if (data.stockCount === 0) {
      stockSummary = say('0 cases in stock', '暂无可用底壳');
    } else {
      stockSummary =
        language === 'zh-CN'
          ? `机内 ${data.modelCount} 种机型 · ${data.stockCount} 个底壳`
          : `${data.modelCount} models · ${data.stockCount} cases`;
      stockNoteHtml = `<span class="help-stat-note">${esc(say('Subject to mobile storefront availability', '具体可买机型以手机端为准'))}</span>`;
    }

    const stationGridHtml = `<div class="help-station-grid">
      <div class="help-stat">
        <span class="help-stat-label">${esc(say('Station ID', '设备编号'))}</span>
        <strong class="help-stat-val">${esc(stationId)}</strong>
      </div>
      <div class="help-stat">
        <span class="help-stat-label">${esc(say('Case Inventory', '机内库存'))}</span>
        <strong class="help-stat-val">${esc(stockSummary)}</strong>
        ${stockNoteHtml}
      </div>
    </div>`;

    const faqs: Array<{q: string; a: string}> = [
      {
        q: say('Already paid on your phone?', '已在手机付过款？'),
        a: say(
          'Scan the QR code to open your mobile order page and tap to confirm arrival—no need to pay again or operate this screen.',
          '扫码进入手机订单页确认到场即可排队打印，无需重复付款。',
        ),
      },
      {
        q: say('Can I order or print directly on this screen?', '可以在大屏上直接下单或打印吗？'),
        a: say(
          'This screen is display-only. Model selection, photo editing, payment, and support all happen on your phone.',
          '本屏幕仅用于展示进度与队列，挑款、传图、支付与售后均在手机端完成。',
        ),
      },
    ];

    const faqHtml = `<div class="help-faq">${faqs
      .map(
        item => `<div class="help-faq-item">
          <div class="help-faq-q">${esc(item.q)}</div>
          <div class="help-faq-a">${esc(item.a)}</div>
        </div>`,
      )
      .join('')}</div>`;

    const guidanceHtml = language === 'zh-CN'
      ? `如遇异常、未出货或退款问题，请在手机订单页联系客服并报设备号 <strong>${esc(stationId)}</strong>。`
      : `Need help with a stuck print or refund? Contact support in your mobile order page and share <strong>${esc(stationId)}</strong>.`;

    const contactPillHtml = data?.contact
      ? `<div class="help-contact-pill">${esc(say('Store Contact: ', '门店联系：'))}<strong>${esc(data.contact)}</strong></div>`
      : '';

    const supportHtml = `<div class="help-support-box">
      <p class="help-support-text">${guidanceHtml}</p>
      ${contactPillHtml}
    </div>`;

    return `<div class="help-steps">${stepsHtml}</div>${stationGridHtml}${faqHtml}${supportHtml}`;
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
    const readyOrder = data?.currentOrder && queueState(data.currentOrder) === 'delivered' ? data.currentOrder : null;
    const attentionOrders = groups.attention.filter(
      o => o.tradeNo !== activePrintOrder?.tradeNo && o.tradeNo !== readyOrder?.tradeNo,
    );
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
    const activeCount =
      (readyOrder ? 1 : 0) +
      (activePrintOrder && activePrintOrder.tradeNo !== readyOrder?.tradeNo ? 1 : 0) +
      queuedOrders.length +
      attentionOrders.length;
    const displayOrdersCount = data?.ordersAvailable ? Math.max(activeCount, data.ordersTotal) : activeCount;

    // 1. Top bar
    backPill.classList.toggle('visible', currentView !== 'home');
    backPill.textContent = say('← Back', '← 返回首页');
    btnEn.classList.toggle('active', language === 'en-US');
    btnEn.setAttribute('aria-pressed', String(language === 'en-US'));
    btnZh.classList.toggle('active', language === 'zh-CN');
    btnZh.setAttribute('aria-pressed', String(language === 'zh-CN'));

    // Non-intrusive warning strip (explicit hardware warnings + offline + empty stock)
    const hasDisconnectedDevice = Boolean(
      data && Object.values(data.devices).some(s => s === 'disconnected'),
    );
    const warnParts: string[] = [];
    let warnKind: '' | 'offline' | 'empty' | 'error' = '';
    if (view.warning === 'shipping_full') {
      warnParts.push(say('Output tray full · Please collect finished cases below', '出货仓已满 · 请先取走下方已出货手机壳'));
      warnKind = 'error';
    } else if (view.warning === 'printer_offline') {
      warnParts.push(say('Printer reconnecting · You can still scan & design', '打印机连接恢复中 · 仍可扫码定制'));
      warnKind = 'offline';
    } else if (view.warning === 'gripper_offline') {
      warnParts.push(say('Hardware reconnecting · Staff assistance may be needed', '机械臂连接异常 · 请联系工作人员'));
      warnKind = 'offline';
    } else if (view.warning) {
      warnParts.push(say('Device warning · Staff assistance may be needed', '设备告警 · 请联系工作人员'));
      warnKind = 'error';
    }
    if (
      hasDisconnectedDevice &&
      view.warning !== 'printer_offline' &&
      view.warning !== 'gripper_offline'
    ) {
      warnParts.push(say('Station offline · Reconnecting, please wait', '设备连接断开 · 正在恢复连接，请稍候'));
      if (!warnKind) warnKind = 'offline';
    }
    if (data && data.stockAvailable && data.stockCount === 0) {
      warnParts.push(say('Out of stock · No phone cases available right now', '当前暂无可用手机壳库存'));
      if (!warnKind) warnKind = 'empty';
    }
    warningSlot.innerHTML = warnParts.length
      ? `<div class="station-warning-bar${warnKind ? ` is-${warnKind}` : ''}" role="status"><span class="warn-dot"></span><span>${esc(warnParts.join(' · '))}</span></div>`
      : '';

    // 2. View panels visibility
    (['home', 'printing', 'orders'] as const).forEach(v => {
      root.querySelector<HTMLElement>(`[data-view-panel="${v}"]`)?.classList.toggle('active', v === currentView);
    });

    // 3. VIEW 1: Home Poster copy
    posterHeadline.innerHTML = language === 'zh-CN'
      ? '印出你的<span class="line2"><em class="zh-em">专属手机壳</em><span class="min-tag">3分钟取</span></span>'
      : 'MAKE IT<span class="line2"><em class="en-em">yours.</em><span class="min-tag">IN 3 MIN</span></span>';
    polaroidBadge.textContent = '✦ AI →';
    polaroidCap.textContent = language === 'zh-CN' ? CASE_PAIRS[activeIdx].zhCap : CASE_PAIRS[activeIdx].enCap;

    // 4. VIEW 2: Live Printing
    const hasActivePrintJob = Boolean(activePrintOrder || readyOrder || processStage !== null);
    const printOrder = activePrintOrder || readyOrder || null;
    const printCode = printOrder ? shortOrderCode(printOrder) : '';
    const printModel = printOrder ? modelName(printOrder) : '';
    const pStatus = hasActivePrintJob
      ? (data?.printStatus || (activePrintOrder ? activePrintOrder.printStatus : readyOrder ? 'deliver_success' : 'idle'))
      : 'idle';
    const isFailed = hasActivePrintJob && pStatus.endsWith('_failed');

    const grabPct: number | null =
      pStatus === 'grabbing' || pStatus === 'grab_failed'
        ? (data?.stageProgress.grabbing ?? data?.progress ?? null)
        : ['grab_success', 'printing', 'print_success', 'print_failed', 'delivering', 'deliver_success', 'deliver_failed'].includes(pStatus)
        ? 100
        : 0;
    const uvPct: number | null =
      pStatus === 'printing' || pStatus === 'print_failed'
        ? (data?.stageProgress.printing ?? data?.progress ?? null)
        : ['print_success', 'delivering', 'deliver_success', 'deliver_failed'].includes(pStatus)
        ? 100
        : 0;
    const dispensePct: number | null =
      pStatus === 'delivering' || pStatus === 'deliver_failed'
        ? (data?.stageProgress.delivering ?? data?.progress ?? null)
        : pStatus === 'deliver_success'
        ? 100
        : 0;

    const knownProgress: number | null =
      data?.progress !== null && data?.progress !== undefined
        ? data.progress
        : pStatus === 'deliver_success'
        ? 100
        : null;

    printIdleCard.classList.toggle('is-hidden', hasActivePrintJob);
    printStage.classList.toggle('is-hidden', !hasActivePrintJob);
    printControlsRow.classList.toggle('is-hidden', !hasActivePrintJob);
    stepperPanel.classList.toggle('is-hidden', !hasActivePrintJob);
    printingPanel.classList.toggle('printing-failed', isFailed);
    printStage.classList.toggle('printing-failed', isFailed);

    if (!hasActivePrintJob) {
      if (showLivePreview) stopLiveCameraStream();
      printHeadline.innerHTML = language === 'zh-CN'
        ? '打印<em class="zh-em">现场实况</em>'
        : 'PRINT <em class="en-em">station.</em>';
      printIdleBadge.textContent = queuedOrders.length > 0
        ? (language === 'zh-CN' ? `排队中 ${queuedOrders.length} 单` : `${queuedOrders.length} IN QUEUE`)
        : say('STATION IDLE', '设备空闲中');
      printIdleTitle.textContent = say('No active print job', '当前暂无打印任务');
      printIdleDesc.textContent = queuedOrders.length > 0
        ? say('Orders are waiting in queue. Confirm arrival on your phone or view the queue.', '当前有订单正在排队，请在手机端确认到场或查看订单队列。')
        : say('Scan the QR code below to design your case and print right away.', '扫描下方二维码即可定制专属手机壳，现场 3 分钟打印。');
      printIdleHomeBtn.textContent = say('Browse Styles', '浏览案例样式');
      printIdleOrdersBtn.textContent = language === 'zh-CN'
        ? `查看订单队列 (${queuedOrders.length})`
        : `View Queue (${queuedOrders.length})`;
    } else {
      const line2Html = printCode || printModel
        ? `<span class="line2">${printCode ? `<em class="en-em">${esc(printCode)}</em>` : ''}${printModel ? `<span class="model-tag">${esc(printModel)}</span>` : ''}</span>`
        : '';
      if (isFailed) {
        printHeadline.innerHTML = language === 'zh-CN'
          ? `<em class="zh-em">打印暂停</em>${line2Html}`
          : `PRINT PAUSED${line2Html}`;
      } else if (pStatus === 'deliver_success') {
        printHeadline.innerHTML = language === 'zh-CN'
          ? `打印<em class="zh-em">已完成</em>${line2Html}`
          : `CASE <em class="en-em">ready!</em>${line2Html}`;
      } else {
        printHeadline.innerHTML = language === 'zh-CN'
          ? `正在<em class="zh-em">现场打印</em>${line2Html}`
          : `NOW PRINTING${line2Html}`;
      }
    }

    telBadge.classList.toggle('is-failed', isFailed);
    progressSticker.classList.toggle('is-failed', isFailed);
    telLiveUv.textContent = isFailed
      ? say('NEEDS ASSIST', '需要协助')
      : pStatus === 'deliver_success'
      ? say('DISPENSED', '已出货')
      : say('LIVE UV INK', 'UV 高清喷印');
    telFinishLbl.textContent = say('Finish', '工艺材质');
    telFinishVal.textContent = say('Matte HD UV', '磨砂防刮 UV');
    telQueueLbl.textContent = say('Up Next', '排队状态');
    telQueueVal.textContent = language === 'zh-CN'
      ? `后方 ${queuedOrders.length} 单等待`
      : `${queuedOrders.length} in Queue`;

    progTop.textContent = isFailed ? say('PAUSED', '已暂停') : say('PROGRESS', '打印进度');
    progNum.textContent = knownProgress !== null ? `${knownProgress}%` : '--';
    progEta.textContent = pStatus === 'deliver_success'
      ? say('Ready below ↓', '已出货请取件 ↓')
      : isFailed
      ? say('Contact staff', '请联系工作人员')
      : knownProgress === null
      ? say('Syncing…', '进度同步中…')
      : formatEta(knownProgress);

    // Artwork in printing stage + camera bed fallback (only rebuild when source or model changes)
    const printShell = resolveShellSpec(printModel);
    const printPreviewUrl = resolveOrderPreviewUrl(printOrder);
    const uvVisualKey = `${printOrder?.tradeNo || 'default'}|${printShell.key}|${printPreviewUrl || ''}`;
    if (uvVisualKey !== lastUvVisualKey) {
      lastUvVisualKey = uvVisualKey;
      uvCaseVisual.innerHTML = buildCaseArtworkMarkup(printPreviewUrl, `Printing Case ${printCode || ''}`.trim(), printModel);
      camBedVisual.innerHTML = buildCaseArtworkMarkup(printPreviewUrl, `Live Printer Bed ${printCode || ''}`.trim(), printModel);
    }

    // Dynamic unprinted veil & gantry sweep (never show 100% finished preview when failed or unknown)
    const revealPct =
      pStatus === 'deliver_success' || pStatus === 'print_success' || pStatus === 'delivering' || pStatus === 'deliver_failed'
        ? 100
        : pStatus === 'printing' || pStatus === 'print_failed'
        ? (uvPct ?? 0)
        : 0;
    const veilTop = printShell.top + (printShell.height * revealPct) / 100;
    const veilHeight = Math.max(0, (printShell.height * (100 - revealPct)) / 100);
    const gantryStart = pStatus === 'printing'
      ? Math.max(printShell.top + 1.2, veilTop - 3.0)
      : printShell.gantryStart;
    const gantryEnd = pStatus === 'printing'
      ? Math.min(printShell.bottom - 1.5, veilTop + 3.0)
      : printShell.gantryEnd;
    simPrintWrap.dataset.shellModel = printShell.key;
    simPrintWrap.style.setProperty('--print-top', `${printShell.top}%`);
    simPrintWrap.style.setProperty('--print-bottom', `${(100 - printShell.bottom).toFixed(2)}%`);
    simPrintWrap.style.setProperty('--gantry-start', `${gantryStart.toFixed(2)}%`);
    simPrintWrap.style.setProperty('--gantry-end', `${gantryEnd.toFixed(2)}%`);
    uvUnprintedVeil.style.setProperty('--veil-top', `${veilTop.toFixed(2)}%`);
    uvUnprintedVeil.style.setProperty('--veil-height', `${veilHeight.toFixed(2)}%`);
    uvUnprintedVeil.style.setProperty('--veil-left', `${printShell.left}%`);
    uvUnprintedVeil.style.setProperty('--veil-width', `${printShell.width}%`);
    uvUnprintedVeil.style.display = revealPct >= 99 ? 'none' : 'block';
    uvGantry.classList.toggle('is-paused', isFailed || pStatus !== 'printing');

    uvFailedOverlay.classList.toggle('active', isFailed);
    uvFailedTitle.textContent = say('Print Paused', '打印暂停');
    uvFailedDesc.textContent = pStatus === 'grab_failed'
      ? say('Case pickup paused · Please contact store staff', '取壳暂停 · 请联系工作人员协助')
      : pStatus === 'deliver_failed'
      ? say('Dispense paused · Please contact store staff', '出货暂停 · 请联系工作人员协助')
      : say('Please contact store staff for assistance.', '请联系现场工作人员协助处理。');

    // Mode visibility (Live Camera vs Simulated UV Print)
    const showRealCamera = hasPhysicalCamera && showLivePreview && cameraLive;
    simPrintWrap.classList.toggle('is-hidden', showRealCamera);
    telemetryCard.classList.toggle('is-hidden', showRealCamera);
    progressSticker.classList.toggle('is-hidden', showRealCamera);
    liveCameraCard.classList.toggle('active', showRealCamera);

    const camPctLabel = knownProgress !== null ? `${knownProgress}%` : '--';
    const camEtaLabel = pStatus === 'deliver_success'
      ? say('Ready below', '已出货')
      : isFailed
      ? say('Paused', '已暂停')
      : knownProgress === null
      ? say('Syncing…', '进度同步中…')
      : formatEta(knownProgress);
    camLiveHud.textContent = cameraLive
      ? say('LIVE CAMERA · PRINTER BED', '实时摄像头 · 打印仓画面')
      : say('PRINTER BED VIEW', '打印仓模拟视图');
    camHudMeta.textContent = `${cameraLive ? 'CAM-01' : say('SIM VIEW', '模拟视图')} · ${camPctLabel} · ${camEtaLabel}`;
    camToggleBtn.classList.toggle('is-hidden', !hasPhysicalCamera);
    camToggleBtn.classList.toggle('live-active', showRealCamera);
    camToggleText.textContent = showRealCamera
      ? say('Switch to Print Preview', '切换模拟打印动画')
      : say('Switch to Live Camera', '切换摄像头实时画面');

    const hidePhotoBlur = !showEffect;
    privacyBtn.classList.toggle('hidden-on', hidePhotoBlur);
    privacyIconUse.setAttribute('href', hidePhotoBlur ? '#popomo-ic-eye' : '#popomo-ic-eye-off');
    privacyText.textContent = hidePhotoBlur ? say('Show Photo', '显示图案') : say('Hide Photo', '隐藏图案');
    privacyChip.textContent = say('Privacy Blur ON', '已开启隐私模糊');
    camPrivacyChip.textContent = say('Privacy Blur ON', '已开启隐私模糊');
    uvPrivacyOverlay.classList.toggle('active', hidePhotoBlur);
    camPrivacyOverlay.classList.toggle('active', hidePhotoBlur);

    // 3-Stage Stepper Pills
    const step1Class = (grabPct ?? 0) >= 100 ? 'done' : pStatus === 'grab_failed' ? 'failed' : pStatus === 'grabbing' ? 'active' : 'pending';
    const step2Class = (uvPct ?? 0) >= 100 ? 'done' : pStatus === 'print_failed' ? 'failed' : (pStatus === 'printing' || pStatus === 'grab_success') ? 'active' : 'pending';
    const step3Class = (dispensePct ?? 0) >= 100 ? 'done' : pStatus === 'deliver_failed' ? 'failed' : (pStatus === 'delivering' || pStatus === 'print_success') ? 'active' : 'pending';

    const pillPrefix = (cls: string) => (cls === 'done' ? '✓ ' : cls === 'active' ? '● ' : cls === 'failed' ? '! ' : '');
    const fmtStepPct = (pct: number | null) => (pct !== null ? ` · ${pct}%` : ' · --');
    stepsRow.innerHTML = language === 'zh-CN'
      ? `<div class="st-pill ${step1Class}">${pillPrefix(step1Class)}1. 抓取${fmtStepPct(grabPct)}</div>
         <span class="st-arrow">→</span>
         <div class="st-pill ${step2Class}">${pillPrefix(step2Class)}2. 喷印${fmtStepPct(uvPct)}</div>
         <span class="st-arrow">→</span>
         <div class="st-pill ${step3Class}">${pillPrefix(step3Class)}3. 出货${fmtStepPct(dispensePct)}</div>`
      : `<div class="st-pill ${step1Class}">${pillPrefix(step1Class)}1. Grabbed${fmtStepPct(grabPct)}</div>
         <span class="st-arrow">→</span>
         <div class="st-pill ${step2Class}">${pillPrefix(step2Class)}2. UV Print${fmtStepPct(uvPct)}</div>
         <span class="st-arrow">→</span>
         <div class="st-pill ${step3Class}">${pillPrefix(step3Class)}3. Dispense${fmtStepPct(dispensePct)}</div>`;
    stepperBarFill.style.width = `${knownProgress ?? 0}%`;

    // 5. VIEW 3: Live Orders Queue
    ordersTitle.innerHTML = language === 'zh-CN'
      ? '本机<em class="zh-em">实时订单</em>'
      : 'LIVE <em class="en-em">orders.</em>';
    activeCountBadge.textContent = language === 'zh-CN'
      ? `${activeCount} 笔进行中 · 自动刷新`
      : `${activeCount} ACTIVE · AUTO REFRESH`;

    let nextOrdersTopHtml = '';
    if (readyOrder) {
      nextOrdersTopHtml += `
        <div class="section-tag">${say('✦ DELIVERED · READY BELOW', '✦ 已出货 · 请下方取件')}</div>
        <div class="order-card-ready">
          <div class="case-thumb-box">${orderThumbHtml(readyOrder, 3, hidePhotoBlur)}</div>
          <div class="order-meta">
            <div class="order-id-row">
              <span class="order-num">${esc(shortOrderCode(readyOrder))}</span>
              <span class="order-device">${esc(modelName(readyOrder))}</span>
            </div>
            <div class="order-sub">${say('Printed & dispensed · Collect from slot below', '已完成打印并出货 · 请在机器下方取货口取走')}</div>
          </div>
          <div class="status-col">
            <div class="pill-ready">${say('✓ COLLECT BELOW ↓', '✓ 下方取货 ↓')}</div>
            <span class="eta-note teal">${say('Ready for pickup', '请尽快取件')}</span>
          </div>
        </div>`;
    }
    if (activePrintOrder) {
      const activeIsFailed = activePrintOrder.printStatus.endsWith('_failed') || isFailed;
      const stageNum = processStage === 'grabbing' ? '1/3' : processStage === 'delivering' ? '3/3' : '2/3';
      const activeSub = activeIsFailed
        ? say('Print paused · Please contact store staff', '打印暂停 · 请联系现场工作人员协助')
        : language === 'zh-CN'
        ? `第 ${stageNum} 阶段 · UV 高清防刮喷印中`
        : `Stage ${stageNum} · High-definition UV ink printing`;
      const activePill = activeIsFailed
        ? say('! PAUSED', '! 打印暂停')
        : knownProgress !== null
        ? (language === 'zh-CN' ? `● 打印中 ${knownProgress}%` : `● PRINTING ${knownProgress}%`)
        : say('● PRINTING', '● 打印中');
      const activeEta = activeIsFailed
        ? say('Needs assistance', '请联系工作人员')
        : knownProgress === null
        ? say('Syncing…', '进度同步中…')
        : formatEta(knownProgress);
      nextOrdersTopHtml += `
        <div class="section-tag">${activeIsFailed ? say('✦ PRINT PAUSED · NEEDS ASSIST', '✦ 打印暂停 · 需要协助') : say('✦ PRINTING RIGHT NOW', '✦ 正在现场打印')}</div>
        <div class="order-card-printing${activeIsFailed ? ' order-card-attention' : ''}" data-action="go-printing" role="button" tabindex="0">
          <div class="case-thumb-box">${orderThumbHtml(activePrintOrder, 2, hidePhotoBlur)}</div>
          <div class="order-meta">
            <div class="order-id-row">
              <span class="order-num">${esc(shortOrderCode(activePrintOrder))}</span>
              <span class="order-device">${esc(modelName(activePrintOrder))}</span>
            </div>
            <div class="order-sub">${esc(activeSub)}</div>
            <div class="mini-progress-track"><div class="mini-progress-fill${activeIsFailed ? ' is-failed' : ''}" style="width:${knownProgress ?? 0}%"></div></div>
          </div>
          <div class="status-col">
            <div class="pill-printing${activeIsFailed ? ' is-failed' : ''}">${esc(activePill)}</div>
            <span class="eta-note${activeIsFailed ? ' is-failed' : ''}">${esc(activeEta)}</span>
          </div>
        </div>`;
    } else if (isFailed) {
      nextOrdersTopHtml += `
        <div class="section-tag">${say('✦ PRINT PAUSED · NEEDS ASSIST', '✦ 打印暂停 · 需要协助')}</div>
        <div class="order-card-printing order-card-attention" data-action="go-printing" role="button" tabindex="0">
          <div class="case-thumb-box"><svg width="42" height="42" aria-hidden="true"><use href="#popomo-ic-alert"/></svg></div>
          <div class="order-meta">
            <div class="order-id-row">
              <span class="order-num">${esc(stationId)}</span>
            </div>
            <div class="order-sub">${say('Print paused · Please contact store staff', '打印暂停 · 请联系现场工作人员协助')}</div>
          </div>
          <div class="status-col">
            <div class="pill-printing is-failed">${say('! PAUSED', '! 打印暂停')}</div>
            <span class="eta-note is-failed">${say('Needs assistance', '请联系工作人员')}</span>
          </div>
        </div>`;
    }
    if (attentionOrders.length > 0) {
      nextOrdersTopHtml += `<div class="section-tag">${say('✦ NEEDS ASSIST', '✦ 异常订单')}</div>`;
      for (let i = 0; i < attentionOrders.length; i++) {
        const item = attentionOrders[i];
        const failed = queueState(item) === 'failed';
        nextOrdersTopHtml += `
          <div class="order-card-attention">
            <div class="case-thumb-box">${orderThumbHtml(item, i, hidePhotoBlur)}</div>
            <div class="order-meta">
              <div class="order-id-row">
                <span class="order-num">${esc(shortOrderCode(item))}</span>
                <span class="order-device">${esc(modelName(item))}</span>
              </div>
              <div class="order-sub">${failed ? say('Order issue · Please contact store staff', '订单异常 · 请联系工作人员协助处理') : say('Status pending · Check in mobile order page', '状态待核实 · 请在手机订单页查看')}</div>
            </div>
            <div class="status-col">
              <div class="pill-attention">${say('! NEEDS ASSIST', '! 异常需协助')}</div>
              <span class="eta-note attention">${say('Contact staff', '请联系工作人员')}</span>
            </div>
          </div>`;
      }
    }
    if (nextOrdersTopHtml !== lastOrdersTopHtml) {
      ordersTopFixed.innerHTML = nextOrdersTopHtml;
      lastOrdersTopHtml = nextOrdersTopHtml;
    }

    const ordersUnavailable = data !== null && !data.ordersAvailable;
    secNextLabel.textContent = ordersUnavailable
      ? say('✦ ORDER QUEUE UNAVAILABLE', '✦ 订单队列暂不可读')
      : groups.confirmation.length > 0
      ? (language === 'zh-CN'
        ? `✦ 排队 (${groups.waiting.length}) · 待确认 (${groups.confirmation.length})`
        : `✦ QUEUE (${groups.waiting.length}) · AWAIT CONFIRM (${groups.confirmation.length})`)
      : (language === 'zh-CN'
        ? `✦ 排队等待中 (${groups.waiting.length})`
        : `✦ UP NEXT IN QUEUE (${groups.waiting.length})`);
    scrollHintPill.textContent = say('↕ Auto-scroll · Swipe to browse', '↕ 自动慢滚 · 可上下滑动');

    const renderQueueCard = (item: QueueOrder, idx: number, kind: 'waiting' | 'confirmation') => {
      const isFirstWaiting = kind === 'waiting' && idx === 0;
      const badgeCls = kind === 'confirmation'
        ? 'upnext-badge confirm'
        : isFirstWaiting
        ? 'upnext-badge next-one'
        : 'upnext-badge';
      const badgeText = kind === 'confirmation'
        ? say('AWAIT CONFIRM', '待手机确认到场')
        : isFirstWaiting
        ? say('NEXT #1', '下一单')
        : language === 'zh-CN'
        ? `排队 #${idx + 1}`
        : `QUEUE #${idx + 1}`;
      const subText = kind === 'confirmation'
        ? say('Confirm arrival on phone to enter queue', '请在手机端确认到场后开始排队')
        : isFirstWaiting
        ? say('Paid · Up next to print', '已确认 · 下一单即将开印')
        : say('Paid · Waiting in print queue', '已确认 · 排队等待打印');
      return `<div class="upnext-card">
        <div class="mini-thumb">${orderThumbHtml(item, idx, hidePhotoBlur)}</div>
        <div class="upnext-info">
          <div class="upnext-top">
            <span class="upnext-num">${esc(shortOrderCode(item))}</span>
            <span class="${badgeCls}">${esc(badgeText)}</span>
          </div>
          <div class="upnext-model">${esc(modelName(item))}</div>
          <div class="upnext-eta">${esc(subText)}</div>
        </div>
      </div>`;
    };

    const nextUpnextHtml = ordersUnavailable
      ? `<div class="queue-empty-box is-unavailable" style="grid-column:1 / -1;">${say('Order list temporarily unavailable · Check your order on your phone', '订单列表暂不可读 · 请在手机订单页查看')}</div>`
      : queuedOrders.length
      ? [
          ...groups.waiting.map((item, idx) => renderQueueCard(item, idx, 'waiting')),
          ...groups.confirmation.map((item, idx) => renderQueueCard(item, idx, 'confirmation')),
        ].join('')
      : `<div class="queue-empty-box" style="grid-column:1 / -1;">${say('No waiting orders · Scan below to print right away!', '当前无人排队 · 扫码下单立即开印！')}</div>`;

    if (nextUpnextHtml !== lastUpnextHtml) {
      upnextGridHost.innerHTML = nextUpnextHtml;
      lastUpnextHtml = nextUpnextHtml;
    }

    if (recentOrders.length === 0) {
      recentStrip.classList.add('is-hidden');
      recentStrip.hidden = true;
      if (lastRecentHtml !== '') {
        recentStrip.innerHTML = '';
        lastRecentHtml = '';
      }
    } else {
      recentStrip.classList.remove('is-hidden');
      recentStrip.hidden = false;
      const recentChipsHtml = recentOrders.map(o => `<span class="recent-chip">${esc(shortOrderCode(o))} ✓</span>`).join('');
      const nextRecentHtml = `
        <div class="recent-left">
          <span class="recent-lbl">${say('RECENTLY DELIVERED', '近期已出货')}</span>
          ${recentChipsHtml}
        </div>
        <div class="pickup-tip">${language === 'zh-CN' ? '<span>↓</span> 出货后下方取货口亮灯提示' : '<span>↓</span> Slot lights up when ready'}</div>`;
      if (nextRecentHtml !== lastRecentHtml) {
        recentStrip.innerHTML = nextRecentHtml;
        lastRecentHtml = nextRecentHtml;
      }
    }

    updateQueueOverflowUi();
    if (currentView === 'orders') {
      requestAnimationFrame(() => {
        if (!disposed) updateQueueOverflowUi();
      });
    }

    // 6. Shared Bottom Dock (Cream Ribbon + Teal QR Dock + Pink Footer)
    const printingRibbonEn = !hasActivePrintJob
      ? '<span>✦ STATION IDLE · READY TO PRINT</span><span>✦ PRINTED IN 3 MIN</span><span>✦ FREE AI CREDITS</span><span>✦ NO APP NEEDED</span>'
      : isFailed
      ? `<span>✦ PRINT PAUSED ${esc(printCode)}</span><span>✦ STAFF ASSISTING</span><span>✦ THANK YOU FOR WAITING</span><span>✦ POPOMO STATION</span>`
      : `<span>✦ NOW PRINTING ${esc(printCode)}</span><span>✦ WANT YOURS NEXT?</span><span>✦ FREE AI CREDITS</span><span>✦ 3 MIN PRINT</span>`;
    const printingRibbonZh = !hasActivePrintJob
      ? '<span>✦ 设备空闲 · 扫码即印</span><span>✦ 现场 3 分钟打印</span><span>✦ 登录领免费 AI</span><span>✦ 免下载 App</span>'
      : isFailed
      ? `<span>✦ 打印暂停 ${esc(printCode)}</span><span>✦ 工作人员处理中</span><span>✦ 感谢您的耐心等待</span><span>✦ POPOMO 定制站</span>`
      : `<span>✦ 正在打印 ${esc(printCode)}</span><span>✦ 下一单扫码直印</span><span>✦ 登录领免费 AI</span><span>✦ 3分钟出壳</span>`;
    const ribbonMap: Record<KioskView, string> = language === 'zh-CN'
      ? {
          home: '<span>✦ 磨砂防刮 UV 喷印</span><span>✦ 原图直传或 AI 创作</span><span>✦ 赠同款壁纸</span><span>✦ 适配多款主流机型</span>',
          printing: printingRibbonZh,
          orders: '<span>✦ 本机实时队列</span><span>✦ 磨砂防刮 UV 喷印</span><span>✦ 赠同款壁纸</span><span>✦ 出货下方取货口亮灯</span>',
        }
      : {
          home: '<span>✦ MATTE HD UV PRINT</span><span>✦ PHOTO OR AI STUDIO</span><span>✦ FREE WALLPAPER</span><span>✦ MULTI-MODEL SUPPORT</span>',
          printing: printingRibbonEn,
          orders: '<span>✦ LIVE STATION QUEUE</span><span>✦ MATTE HD UV PRINT</span><span>✦ FREE WALLPAPER</span><span>✦ LIT PICKUP SLOT BELOW</span>',
        };
    ribbonTrack.innerHTML = ribbonMap[currentView];

    const qrUnavailable = Boolean(reason);
    qrDock.classList.toggle('is-unavailable', qrUnavailable);

    const qrPlaceholderIcon = reason === 'paused'
      ? '<svg width="44" height="44" aria-hidden="true"><use href="#popomo-ic-lock"/></svg>'
      : reason === 'loading' || reason === 'host-missing'
      ? SCAN_PLACEHOLDER_ICON
      : '<svg width="44" height="44" aria-hidden="true"><use href="#popomo-ic-alert"/></svg>';
    const qrPlaceholderLabel = reason === 'loading'
      ? say('Loading…', '加载中…')
      : reason === 'paused' && data?.locked
      ? say('Locked', '已锁定')
      : reason === 'paused'
      ? say('Entry Disabled', '入口关闭')
      : reason === 'invalid-url'
      ? say('Unconfigured', '未配置')
      : reason === 'host-missing'
      ? say('Connecting', '等待连接')
      : say('Unavailable', '暂不可用');

    const nextQrFrameHtml = !reason && qrSvg
      ? `<div class="qr">${qrSvg}</div>`
      : `<div class="qr-placeholder">${qrPlaceholderIcon}<span>${esc(qrPlaceholderLabel)}</span></div>`;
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
    if (reason) {
      qrHeading.textContent = reason === 'loading'
        ? say('Preparing Station…', '正在准备设备…')
        : reason === 'paused' && data?.locked
        ? say('Station Locked', '设备已锁定')
        : reason === 'paused'
        ? say('Mobile Entry Disabled', '手机入口已关闭')
        : reason === 'invalid-url'
        ? say('Link Not Configured', '入口尚未配置')
        : reason === 'host-missing'
        ? say('Waiting for Terminal', '等待终端连接')
        : say('Station Unavailable', '设备暂不可用');
      flowStrip.classList.add('is-hidden');
      flowStrip.hidden = true;
      flowStrip.innerHTML = '';
      h5Note.textContent = reasonMessage(reason, data);
      trustRow.hidden = true;
    } else {
      qrHeading.textContent = copy.heading;
      flowStrip.classList.remove('is-hidden');
      flowStrip.hidden = false;
      flowStrip.innerHTML = copy.flow;
      h5Note.textContent = copy.note;
      trustRow.hidden = false;
    }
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

    const statusPrefix = view.error
      ? say('Error', '连接异常')
      : !data
      ? (view.loading ? say('Connecting', '连接中') : say('Error', '未连接'))
      : data.locked
      ? say('Locked', '已锁定')
      : !data.showEntry
      ? say('Entry Disabled', '入口已关闭')
      : data.printStatus?.endsWith('_failed')
      ? say('Print Paused', '打印暂停')
      : hasDisconnectedDevice
      ? say('Offline', '设备离线')
      : data.stockAvailable && data.stockCount === 0
      ? say('Empty', '库存为空')
      : activePrintOrder
      ? (language === 'zh-CN' ? `打印中 ${printCode}` : `Printing ${printCode}`)
      : say('Ready', '设备在线');
    statusText.textContent = `${statusPrefix} · ${stationId}`;

    footPrintingBtn.textContent = say('Printing', '打印进度');
    footPrintingBtn.classList.toggle('active-tab', currentView === 'printing');
    footPrintingBtn.classList.toggle('has-live-job', Boolean(activePrintOrder || processStage !== null));
    footOrdersBtn.textContent = language === 'zh-CN' ? `订单队列 (${displayOrdersCount})` : `Orders (${displayOrdersCount})`;
    footOrdersBtn.classList.toggle('active-tab', currentView === 'orders');
    footOrdersBtn.classList.toggle('has-orders', displayOrdersCount > 0);
    footHelpBtn.textContent = say('Help', '帮助');

    const statusToggleBtn = root.querySelector<HTMLButtonElement>('[data-status-toggle]');
    statusToggleBtn?.classList.toggle('is-attention', attention);
    statusToggleBtn?.setAttribute('aria-expanded', String(statusOpen));

    // Device status popover
    const nextStatusPopoverHtml = buildDeviceStatusPopover(data, reason, qrUrl);
    if (nextStatusPopoverHtml !== lastStatusPopoverHtml) {
      statusPopoverSlot.innerHTML = nextStatusPopoverHtml;
      lastStatusPopoverHtml = nextStatusPopoverHtml;
    }

    // Help Modal
    modalMask.classList.toggle('open', helpOpen);
    modalMask.setAttribute('aria-hidden', String(!helpOpen));
    if (helpOpen) {
      modalMask.setAttribute('role', 'dialog');
      modalMask.setAttribute('aria-modal', 'true');
      modalTitle.textContent = say('Help & Support', '使用帮助');
      const nextHelpBodyHtml = buildHelpModalBody(data, stationId);
      if (nextHelpBodyHtml !== lastHelpBodyHtml) {
        modalBody.innerHTML = nextHelpBodyHtml;
        lastHelpBodyHtml = nextHelpBodyHtml;
      }
    } else {
      modalMask.removeAttribute('role');
      modalMask.removeAttribute('aria-modal');
    }
  }

  function openHelpModal() {
    if (!helpOpen) {
      lastFocusedBeforeModal = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    helpOpen = true;
    statusOpen = false;
    render();
    modalCloseBtn.focus();
  }

  function closeHelpModal() {
    if (!helpOpen) return;
    helpOpen = false;
    render();
    const restoreEl = lastFocusedBeforeModal;
    lastFocusedBeforeModal = null;
    restoreEl?.focus();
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
      if (!hasPhysicalCamera) return;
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
      openHelpModal();
      return;
    }
    if (action === 'close-help') {
      closeHelpModal();
      return;
    }
    if (action === 'close-status') {
      statusOpen = false;
      render();
      root.querySelector<HTMLButtonElement>('[data-status-toggle]')?.focus();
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
    if (debugEnabled && input.matches('[data-debug-toggle]')) {
      showDebug = input.checked;
      controller?.setDebug(showDebug);
      render();
    }
  }

  function onKeyDown(event: KeyboardEvent) {
    if (helpOpen && event.key === 'Tab') {
      const focusables = Array.from(
        modalMask.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter(el => el.offsetParent !== null || el === document.activeElement);
      if (focusables.length === 0) {
        event.preventDefault();
        modalCloseBtn.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || !modalMask.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !modalMask.contains(active)) {
        event.preventDefault();
        first.focus();
      }
      return;
    }

    if (event.key === 'Escape') {
      if (helpOpen) {
        closeHelpModal();
      } else if (statusOpen) {
        statusOpen = false;
        render();
        root.querySelector<HTMLButtonElement>('[data-status-toggle]')?.focus();
      }
      return;
    }

    if (!helpOpen && (event.key === 'Enter' || event.key === ' ')) {
      const target = event.target as Element | null;
      const card = target?.closest<HTMLElement>('[data-action="go-printing"]');
      if (card && card.tagName !== 'BUTTON' && card.tagName !== 'A') {
        event.preventDefault();
        setKioskView('printing', true);
      }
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
      debugEnabled && showDebug,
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
    if (currentView === 'orders') updateQueueOverflowUi();
  }
  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fitViewport) : null;
  resizeObserver?.observe(kioskViewport);
  window.addEventListener('resize', fitViewport);
  fitViewport();

  if (hasCameraProbe) {
    navigator.mediaDevices.addEventListener?.('devicechange', onMediaDeviceChange);
    void probePhysicalCamera();
  }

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
      if (hasCameraProbe) {
        navigator.mediaDevices?.removeEventListener?.('devicechange', onMediaDeviceChange);
      }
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
