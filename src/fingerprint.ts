// TypeScript (Node.js ESM) — Deterministic Anti-Detect Fingerprint Generator & MV3 Stealth Extension Builder

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export type OsType = 'windows' | 'macos' | 'linux' | 'android' | 'ios';

export type FingerprintConfig = {
  seed: number;
  os: OsType;
  userAgent: string;
  chromeMajor: string;
  platform: string;
  vendor: string;
  isMobile: boolean;
  screenWidth: number;
  screenHeight: number;
  deviceScaleFactor: number;
  hardwareConcurrency: number;
  deviceMemory: number;
  maxTouchPoints: number;
  timezone: string;
  timezoneOffsetMinutes: number;
  locale: string;
  languages: string[];
  webglVendor: string;
  webglRenderer: string;
  canvasNoise: boolean;
  audioNoise: boolean;
  clientRectsNoise: boolean;
  webrtcMode: 'disable_non_proxied_udp' | 'real';
  geolocation?: { latitude: number; longitude: number; accuracy?: number } | null;
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(arr: readonly T[], rnd: () => number): T {
  return arr[Math.floor(rnd() * arr.length)];
}

const CHROME_VERSIONS = ['141.0.7390.125', '141.0.7390.108', '141.0.7390.90'] as const;

const WINDOWS_GPUS = [
  { vendor: 'Google Inc. (NVIDIA)', renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)' },
  { vendor: 'Google Inc. (NVIDIA)', renderer: 'ANGLE (NVIDIA, NVIDIA GeForce GTX 1660 SUPER Direct3D11 vs_5_0 ps_5_0, D3D11)' },
  { vendor: 'Google Inc. (NVIDIA)', renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Direct3D11 vs_5_0 ps_5_0, D3D11)' },
  { vendor: 'Google Inc. (Intel)', renderer: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)' },
  { vendor: 'Google Inc. (Intel)', renderer: 'ANGLE (Intel, Intel(R) UHD Graphics 770 Direct3D11 vs_5_0 ps_5_0, D3D11)' },
  { vendor: 'Google Inc. (AMD)', renderer: 'ANGLE (AMD, AMD Radeon RX 6600 Direct3D11 vs_5_0 ps_5_0, D3D11)' },
] as const;

const MAC_GPUS = [
  { vendor: 'Google Inc. (Apple)', renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)' },
  { vendor: 'Google Inc. (Apple)', renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)' },
  { vendor: 'Google Inc. (Apple)', renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M3, Unspecified Version)' },
  { vendor: 'Google Inc. (Intel Inc.)', renderer: 'ANGLE (Intel Inc., Intel(R) Iris(TM) Plus Graphics OpenGL Engine, OpenGL 4.1)' },
] as const;

const LINUX_GPUS = [
  { vendor: 'Google Inc. (Mesa)', renderer: 'ANGLE (Intel, Mesa Intel(R) UHD Graphics 630 (CFL GT2), OpenGL 4.6)' },
  { vendor: 'Google Inc. (NVIDIA Corporation)', renderer: 'ANGLE (NVIDIA Corporation, NVIDIA GeForce RTX 3060/PCIe/SSE2, OpenGL 4.5)' },
] as const;

const ANDROID_DEVICES = [
  { model: 'SM-S928B', w: 412, h: 915, dpr: 3, gpu: 'Adreno (TM) 750', vendor: 'Qualcomm' },
  { model: 'SM-S911B', w: 360, h: 780, dpr: 3, gpu: 'Adreno (TM) 740', vendor: 'Qualcomm' },
  { model: 'Pixel 8 Pro', w: 412, h: 892, dpr: 2.625, gpu: 'Mali-G715', vendor: 'ARM' },
  { model: '2311DRK48G', w: 393, h: 873, dpr: 2.75, gpu: 'Adreno (TM) 735', vendor: 'Qualcomm' },
] as const;

const DESKTOP_SCREENS = [
  { w: 1920, h: 1080 },
  { w: 1536, h: 864 },
  { w: 1440, h: 900 },
  { w: 1366, h: 768 },
  { w: 1680, h: 1050 },
  { w: 2560, h: 1440 },
] as const;

export function generateFingerprint(os: OsType = 'windows', overrides?: Partial<FingerprintConfig>): FingerprintConfig {
  const seed = overrides?.seed ?? Math.floor(100_000 + Math.random() * 899_999_999);
  const rnd = mulberry32(seed);
  const overrideMajor = overrides?.chromeMajor ? String(overrides.chromeMajor).replace(/[^0-9]/g, '') : '';
  const chromeFull = overrideMajor ? `${overrideMajor}.0.0.0` : pick(CHROME_VERSIONS, rnd);
  const chromeMajor = overrideMajor || chromeFull.split('.')[0];

  let userAgent = '';
  let platform = 'Win32';
  let vendor = 'Google Inc.';
  let isMobile = false;
  let screenWidth = 1920;
  let screenHeight = 1080;
  let deviceScaleFactor = 1;
  let maxTouchPoints = 0;
  let gpu: { vendor: string; renderer: string } = pick(WINDOWS_GPUS, rnd);
  let hardwareConcurrency: number = pick([4, 6, 8, 12, 16] as const, rnd);
  let deviceMemory: number = pick([8, 16] as const, rnd);

  if (os === 'windows') {
    const scr = pick(DESKTOP_SCREENS, rnd);
    screenWidth = scr.w;
    screenHeight = scr.h;
    platform = 'Win32';
    userAgent = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeFull} Safari/537.36`;
    gpu = pick(WINDOWS_GPUS, rnd);
  } else if (os === 'macos') {
    const scr = pick([{ w: 1440, h: 900 }, { w: 1512, h: 982 }, { w: 1728, h: 1117 }, { w: 1920, h: 1080 }] as const, rnd);
    screenWidth = scr.w;
    screenHeight = scr.h;
    deviceScaleFactor = 2;
    platform = 'MacIntel';
    userAgent = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeFull} Safari/537.36`;
    gpu = pick(MAC_GPUS, rnd);
    hardwareConcurrency = pick([8, 10, 12] as const, rnd);
    deviceMemory = pick([8, 16] as const, rnd);
  } else if (os === 'linux') {
    const scr = pick(DESKTOP_SCREENS, rnd);
    screenWidth = scr.w;
    screenHeight = scr.h;
    platform = 'Linux x86_64';
    userAgent = `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeFull} Safari/537.36`;
    gpu = pick(LINUX_GPUS, rnd);
  } else if (os === 'android') {
    const dev = pick(ANDROID_DEVICES, rnd);
    isMobile = true;
    screenWidth = dev.w;
    screenHeight = dev.h;
    deviceScaleFactor = dev.dpr;
    platform = 'Linux armv8l';
    maxTouchPoints = 5;
    hardwareConcurrency = 8;
    deviceMemory = 8;
    userAgent = `Mozilla/5.0 (Linux; Android 14; ${dev.model}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeFull} Mobile Safari/537.36`;
    gpu = { vendor: dev.vendor, renderer: dev.gpu };
  } else {
    isMobile = true;
    screenWidth = 393;
    screenHeight = 852;
    deviceScaleFactor = 3;
    platform = 'iPhone';
    vendor = 'Apple Computer, Inc.';
    maxTouchPoints = 5;
    hardwareConcurrency = 6;
    deviceMemory = 4;
    userAgent = `Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1`;
    gpu = { vendor: 'Apple Inc.', renderer: 'Apple GPU' };
  }

  const base: FingerprintConfig = {
    seed,
    os,
    userAgent,
    chromeMajor,
    platform,
    vendor,
    isMobile,
    screenWidth,
    screenHeight,
    deviceScaleFactor,
    hardwareConcurrency,
    deviceMemory,
    maxTouchPoints,
    timezone: 'Asia/Ho_Chi_Minh',
    timezoneOffsetMinutes: -420,
    locale: 'vi-VN',
    languages: ['vi-VN', 'vi', 'en-US', 'en'],
    webglVendor: gpu.vendor,
    webglRenderer: gpu.renderer,
    canvasNoise: true,
    audioNoise: true,
    clientRectsNoise: true,
    webrtcMode: 'disable_non_proxied_udp',
    geolocation: null,
  };

  return { ...base, ...overrides };
}

/**
 * Generates self-contained JS stealth payload injected at document_start in MAIN world
 * (via BOTH MV3 stealth extension AND CDP Page.addScriptToEvaluateOnNewDocument).
 */
export function buildStealthInitScript(fp: FingerprintConfig): string {
  const cfgJson = JSON.stringify(fp);
  return `(function(){
  if (window.__DANNY_STEALTH_INSTALLED__) return;
  window.__DANNY_STEALTH_INSTALLED__ = true;
  const FP = ${cfgJson};

  // Seeded deterministic PRNG so Canvas/Audio/ClientRects noise stays identical per profile across reloads
  function makePrng(seed) {
    let a = seed >>> 0;
    return function() {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const defineGetter = (obj, prop, val) => {
    try {
      Object.defineProperty(obj, prop, { get: () => val, configurable: true });
    } catch {}
  };

  // 1. Core Navigator & Automation Stealth
  defineGetter(Navigator.prototype, 'webdriver', undefined);
  defineGetter(Navigator.prototype, 'platform', FP.platform);
  defineGetter(Navigator.prototype, 'vendor', FP.vendor);
  defineGetter(Navigator.prototype, 'hardwareConcurrency', FP.hardwareConcurrency);
  defineGetter(Navigator.prototype, 'deviceMemory', FP.deviceMemory);
  defineGetter(Navigator.prototype, 'maxTouchPoints', FP.maxTouchPoints);
  defineGetter(Navigator.prototype, 'language', FP.locale);
  defineGetter(Navigator.prototype, 'languages', Object.freeze([...FP.languages]));

  // 2. Client Hints (navigator.userAgentData)
  if (!FP.os.includes('ios')) {
    const major = String(FP.chromeMajor || '133');
    const osName = FP.os === 'macos' ? 'macOS' : FP.os === 'linux' ? 'Linux' : FP.os === 'android' ? 'Android' : 'Windows';
    const brands = [
      { brand: 'Chromium', version: major },
      { brand: 'Not(A:Brand', version: '24' },
      { brand: 'Google Chrome', version: major }
    ];
    const uaData = {
      brands,
      mobile: Boolean(FP.isMobile),
      platform: osName,
      getHighEntropyValues: async (hints) => {
        const res = {
          brands,
          mobile: Boolean(FP.isMobile),
          platform: osName,
          platformVersion: FP.os === 'windows' ? '15.0.0' : FP.os === 'macos' ? '14.6.0' : '14.0.0',
          architecture: FP.os === 'android' ? 'arm' : 'x86',
          bitness: '64',
          model: FP.isMobile ? 'Pixel 8' : '',
          uaFullVersion: major + '.0.0.0',
          fullVersionList: brands.map((b) => ({ brand: b.brand, version: b.version + '.0.0.0' }))
        };
        if (!Array.isArray(hints)) return res;
        const filtered = { brands, mobile: res.mobile, platform: res.platform };
        for (const h of hints) if (h in res) filtered[h] = res[h];
        return filtered;
      },
      toJSON: () => ({ brands, mobile: Boolean(FP.isMobile), platform: osName })
    };
    defineGetter(Navigator.prototype, 'userAgentData', uaData);
  }

  // 3. Screen metrics
  defineGetter(Screen.prototype, 'width', FP.screenWidth);
  defineGetter(Screen.prototype, 'height', FP.screenHeight);
  defineGetter(Screen.prototype, 'availWidth', FP.screenWidth);
  defineGetter(Screen.prototype, 'availHeight', Math.max(400, FP.screenHeight - (FP.isMobile ? 0 : 40)));
  defineGetter(Screen.prototype, 'colorDepth', 24);
  defineGetter(Screen.prototype, 'pixelDepth', 24);
  defineGetter(window, 'devicePixelRatio', FP.deviceScaleFactor);

  // 4. WebGL1 & WebGL2 Vendor / Renderer spoofing
  const patchWebgl = (proto) => {
    if (!proto || !proto.getParameter) return;
    const orig = proto.getParameter;
    proto.getParameter = function(param) {
      if (param === 37445) return FP.webglVendor;
      if (param === 37446) return FP.webglRenderer;
      return orig.apply(this, arguments);
    };
  };
  if (typeof WebGLRenderingContext !== 'undefined') patchWebgl(WebGLRenderingContext.prototype);
  if (typeof WebGL2RenderingContext !== 'undefined') patchWebgl(WebGL2RenderingContext.prototype);

  // 5. Canvas 2D deterministic noise
  if (FP.canvasNoise && typeof CanvasRenderingContext2D !== 'undefined') {
    const applyNoise = (canvas) => {
      try {
        const ctx = canvas.getContext('2d');
        if (!ctx || canvas.width === 0 || canvas.height === 0 || canvas.width > 1024 || canvas.height > 1024) return;
        const rnd = makePrng(FP.seed ^ (canvas.width * 31 + canvas.height));
        const img = ctx.getImageData(0, 0, Math.min(canvas.width, 64), Math.min(canvas.height, 64));
        for (let i = 0; i < img.data.length; i += 28) {
          const delta = rnd() > 0.5 ? 1 : -1;
          img.data[i] = Math.max(0, Math.min(255, img.data[i] + delta));
        }
        ctx.putImageData(img, 0, 0);
      } catch {}
    };
    const origToDataURL = HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL = function() {
      applyNoise(this);
      return origToDataURL.apply(this, arguments);
    };
    const origToBlob = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function() {
      applyNoise(this);
      return origToBlob.apply(this, arguments);
    };
  }

  // 6. AudioContext deterministic micro-noise
  if (FP.audioNoise && typeof AudioBuffer !== 'undefined') {
    const origGetChannelData = AudioBuffer.prototype.getChannelData;
    AudioBuffer.prototype.getChannelData = function() {
      const data = origGetChannelData.apply(this, arguments);
      if (data && !data.__dannyNoised) {
        const rnd = makePrng(FP.seed ^ 0x9e3779b9);
        for (let i = 0; i < data.length; i += 100) {
          data[i] = data[i] + (rnd() - 0.5) * 1e-7;
        }
        try { Object.defineProperty(data, '__dannyNoised', { value: true }); } catch {}
      }
      return data;
    };
  }

  // 7. ClientRects subtle deterministic jitter
  if (FP.clientRectsNoise && typeof Element !== 'undefined') {
    const rnd = makePrng(FP.seed ^ 0x517cc1b7);
    const dx = (rnd() - 0.5) * 0.0002;
    const dy = (rnd() - 0.5) * 0.0002;
    const origRect = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function() {
      const r = origRect.apply(this, arguments);
      if (!r || (r.width === 0 && r.height === 0)) return r;
      try {
        return new DOMRect(r.x + dx, r.y + dy, r.width, r.height);
      } catch {
        return r;
      }
    };
  }

  // 8. Permissions API stealth
  if (navigator.permissions && navigator.permissions.query) {
    const origQuery = navigator.permissions.query.bind(navigator.permissions);
    navigator.permissions.query = (params) => {
      if (params && params.name === 'notifications') {
        return Promise.resolve({ state: Notification.permission, onchange: null });
      }
      return origQuery(params);
    };
  }
})();`;
}

/**
 * Writes a per-profile MV3 stealth extension (world: MAIN, run_at: document_start)
 * so EVERY tab, popup, and manual browsing session automatically inherits the profile's fingerprint.
 */
export function writeProfileStealthExtension(profileDir: string, fp: FingerprintConfig): string {
  const extDir = join(profileDir, 'stealth-ext');
  mkdirSync(extDir, { recursive: true });

  const manifest = {
    manifest_version: 3,
    name: 'DannyBrowser Stealth Shield',
    version: '1.0.0',
    description: 'Isolated per-profile fingerprint protection engine',
    content_scripts: [
      {
        matches: ['<all_urls>'],
        js: ['inject.js'],
        run_at: 'document_start',
        all_frames: true,
        world: 'MAIN',
      },
    ],
  };

  writeFileSync(join(extDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  writeFileSync(join(extDir, 'inject.js'), buildStealthInitScript(fp), 'utf8');
  return extDir;
}
