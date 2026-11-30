#!/usr/bin/env node
/**
 * Instagram reel (1080 × 1920, 30 fps, MP4/H.264) prezentující web cubodesign.
 *
 * Bez ffmpeg: Chrome (puppeteer-core) nasnímá web snímek po snímku a stejný Chrome video
 * zakóduje přes WebCodecs a zapíše do MP4 (mp4-muxer). Animace webu se neřídí reálným
 * časem, ale nastavením currentTime (Web Animations API) – výsledek je plynulý a opakovatelný.
 *
 *   npm run reel                       (výstup marketing/reel-web.mp4)
 *   node tools/reel/make-reel.mjs --url http://localhost:4321 --out marketing/test.mp4
 *   node tools/reel/sheet.mjs marketing/reel-web.mp4 sheet.jpg 1 3 5 …   (kontrolní arch)
 *
 * Scény: úvodní animace přes celou obrazovku → web se oddálí do telefonu → průchod sekcemi
 *        s popisky nad telefonem → desktop v okně prohlížeče + telefon → přepnutí světlý/tmavý
 *        → závěrečná karta s logem a adresou. Popisky nikdy nepřekrývají web.
 * Bezpečné zóny Instagramu: nahoře 0–220 px a dole od 1500 px nic důležitého.
 * Hudba se nevkládá (licence) – přidává se až v aplikaci Instagram.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import puppeteer from 'puppeteer-core';

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : def;
};
const URL_BASE = arg('url', 'https://bycubodesign.github.io');
const OUT = arg('out', 'marketing/reel-web.mp4');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const W = 1080, H = 1920, FPS = 30;
const sec = (s) => Math.round(s * FPS);

/** Popisky – krátké, v duchu webu (bez sloganů). Sekce = selektor na mobilní stránce. */
const TEXT = {
  hero: 'Maps, GIS and design',
  sections: [
    { selector: '#products', text: 'Map posters from real elevation data' },
    { selector: '[data-profile]', text: 'Elevation profiles between sections', offset: -0.25 },
    { selector: '#map', text: 'Every poster belongs to a real place' },
    { selector: '[data-city-strip]', text: 'City maps from OpenStreetMap', offset: -0.3 },
    { selector: '#about', text: 'Made in Olomouc', offset: 0.05 },
  ],
  desktop: 'Desktop and mobile',
  theme: 'Light and dark',
  endUrl: 'bycubodesign.github.io',
  endHandle: '@bycubodesign',
};

/** Telefon: obrazovka 600 × 1067 px, uprostřed, pod popisky. */
const PHONE = { cx: 540, top: 470, width: 600 };
const CAPTION_Y = 300;

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const lerp = (a, b, t) => a + (b - a) * t;
const nextFrame = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Kreslení v enkodéru (běží v prohlížeči). */
function composeInPage(layers, FPS) {
  return (async () => {
    const ctx = window.__ctx;
    const cache = (window.__imgCache ||= new Map());
    const load = async (src) => {
      if (cache.has(src)) return cache.get(src);
      const img = new Image();
      img.src = src;
      await img.decode();
      if (cache.size > 6) cache.clear();
      cache.set(src, img);
      return img;
    };
    const paper = '#f6f6f3', ink = '#141414', accent = '#d52b1e', muted = '#5c5c58';
    const rr = (x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };

    ctx.globalAlpha = 1;
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, 1080, 1920);

    for (const l of layers) {
      ctx.save();
      ctx.globalAlpha = l.alpha ?? 1;
      if (l.type === 'image') {
        const img = await load(l.src);
        ctx.drawImage(img, 0, 0, 1080, 1920);
      } else if (l.type === 'phone') {
        // telefon: tmavý rám, zaoblená obrazovka, jemné červené podsvícení pod ním
        const img = await load(l.src);
        const sw = l.width, sh = sw * 1920 / 1080, sx = l.cx - sw / 2, sy = l.top;
        const bezel = 16 * (sw / 600), r = 58 * (sw / 600);
        const frame = l.frame ?? 1;
        if (frame > 0) {
          ctx.save();
          ctx.globalAlpha *= frame;
          ctx.shadowColor = 'rgba(213,43,30,0.32)';
          ctx.shadowBlur = 110 * (sw / 600);
          ctx.shadowOffsetY = 50 * (sw / 600);
          rr(sx - bezel, sy - bezel, sw + bezel * 2, sh + bezel * 2, r + bezel);
          ctx.fillStyle = ink;
          ctx.fill();
          ctx.restore();
        }
        ctx.save();
        rr(sx, sy, sw, sh, r * frame);
        ctx.clip();
        ctx.drawImage(img, sx, sy, sw, sh);
        ctx.restore();
      } else if (l.type === 'zoom') {
        // přechod: obrázek přes celou obrazovku se zmenší do obrazovky telefonu
        const img = await load(l.src);
        const t = l.t, sw = 1080 + (l.width - 1080) * t, sh = sw * 1920 / 1080;
        const sx = l.cx - sw / 2, sy = 0 + (l.top - 0) * t;
        const bezel = 16 * (sw / 600) * t, r = 58 * (sw / 600) * t;
        ctx.save();
        ctx.globalAlpha = t;
        ctx.shadowColor = 'rgba(213,43,30,0.32)';
        ctx.shadowBlur = 110 * t;
        ctx.shadowOffsetY = 50 * t;
        rr(sx - bezel, sy - bezel, sw + bezel * 2, sh + bezel * 2, r + bezel);
        ctx.fillStyle = ink;
        ctx.fill();
        ctx.restore();
        ctx.save();
        rr(sx, sy, sw, sh, r);
        ctx.clip();
        ctx.drawImage(img, sx, sy, sw, sh);
        ctx.restore();
      } else if (l.type === 'browser') {
        // okno prohlížeče: horní lišta s adresou, zaoblené rohy, červené podsvícení
        const img = await load(l.src);
        const x = l.x, w = l.w, barH = 46, h = Math.round(w * img.height / img.width), y = l.y;
        ctx.save();
        ctx.shadowColor = 'rgba(213,43,30,0.3)';
        ctx.shadowBlur = 100;
        ctx.shadowOffsetY = 44;
        rr(x, y, w, h + barH, 22);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.restore();
        ctx.save();
        rr(x, y, w, h + barH, 22);
        ctx.clip();
        ctx.fillStyle = '#e9e9e4';
        ctx.fillRect(x, y, w, barH);
        for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(x + 28 + i * 22, y + barH / 2, 6, 0, Math.PI * 2); ctx.fillStyle = '#cfcfc8'; ctx.fill(); }
        ctx.fillStyle = '#ffffff';
        rr(x + 120, y + 11, w - 240, barH - 22, 8);
        ctx.fill();
        ctx.fillStyle = muted;
        ctx.font = '500 17px "Schibsted Grotesk Variable"';
        ctx.textAlign = 'center';
        ctx.fillText('bycubodesign.github.io', x + w / 2, y + barH / 2 + 6);
        ctx.drawImage(img, x, y + barH, w, h);
        ctx.restore();
      } else if (l.type === 'caption') {
        // popisek na papíře nad telefonem: červený bod + text, nejvýš 2 řádky, zarovnaný vlevo
        ctx.font = '800 60px "Schibsted Grotesk Variable"';
        const words = l.text.split(' ');
        const lines = [];
        let line = '';
        for (const w of words) {
          const test = line ? `${line} ${w}` : w;
          if (ctx.measureText(test).width > 880 && line) { lines.push(line); line = w; } else line = test;
        }
        lines.push(line);
        const lift = (1 - (l.alpha ?? 1)) * 18;
        const y0 = l.y + (lines.length === 1 ? 34 : 0) + lift;
        ctx.fillStyle = accent;
        ctx.beginPath(); ctx.arc(84, y0 - 20, 12, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = l.dark ? paper : ink;
        ctx.textAlign = 'left';
        lines.forEach((ln, i) => ctx.fillText(ln, 116, y0 + i * 68));
      } else if (l.type === 'fill') {
        ctx.fillStyle = l.color;
        ctx.fillRect(0, 0, 1080, 1920);
      } else if (l.type === 'end') {
        // závěrečná karta: hora se zvedne, slunce vyjde zpoza vrcholu, název, adresa, účet
        const p = l.progress;
        const e = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
        const glow = ctx.createRadialGradient(540, 820, 0, 540, 820, 560);
        glow.addColorStop(0, `rgba(213,43,30,${0.22 * e(p * 2)})`);
        glow.addColorStop(1, 'rgba(213,43,30,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, 1080, 1920);
        const s = 15, ox = 540 - 12 * s, oy = 640 + (1 - e(p * 2.2)) * 40;
        ctx.save();
        ctx.globalAlpha = e(p * 2.2);
        const sunUp = e((p - 0.2) * 2.5);
        ctx.fillStyle = accent;
        ctx.beginPath(); ctx.arc(ox + 8.5 * s, oy + (3.4 + (1 - sunUp) * 7) * s, 2.1 * s, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = ink;
        ctx.strokeStyle = ink;
        ctx.lineWidth = s;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        [[1, 21], [8.5, 7], [12.5, 13.5], [15.5, 9.5], [23, 21]].forEach(([px, py], i) => (i ? ctx.lineTo(ox + px * s, oy + py * s) : ctx.moveTo(ox + px * s, oy + py * s)));
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
        ctx.textAlign = 'center';
        ctx.globalAlpha = e((p - 0.25) * 2.5);
        ctx.fillStyle = ink;
        ctx.font = '800 150px "Schibsted Grotesk Variable"';
        ctx.fillText('cubodesign', 540, 1180 + (1 - ctx.globalAlpha) * 20);
        ctx.globalAlpha = e((p - 0.45) * 2.5);
        ctx.font = '600 50px "Schibsted Grotesk Variable"';
        ctx.fillText(l.url, 540, 1295);
        ctx.fillStyle = muted;
        ctx.font = '500 40px "Schibsted Grotesk Variable"';
        ctx.fillText(l.handle, 540, 1365);
      }
      ctx.restore();
    }
    const frame = new VideoFrame(window.__canvas, { timestamp: Math.round((window.__frame * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
    window.__encoder.encode(frame, { keyFrame: window.__frame % (FPS * 2) === 0 });
    frame.close();
    window.__frame++;
    if (window.__encoder.encodeQueueSize > 8) await new Promise((r) => window.__encoder.addEventListener('dequeue', r, { once: true }));
  })();
}

async function main() {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--hide-scrollbars'] });
  try {
    // ---------- Enkodér: stránka na doméně webu (kvůli písmu), plátno 1080 × 1920 ----------
    const enc = await browser.newPage();
    await enc.goto(`${URL_BASE}/404/`, { waitUntil: 'networkidle0' });
    await enc.addScriptTag({ path: new URL('../../node_modules/mp4-muxer/build/mp4-muxer.js', import.meta.url).pathname });
    await enc.evaluate(async (W, H, FPS) => {
      document.body.innerHTML = '';
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      document.body.appendChild(c);
      window.__ctx = c.getContext('2d');
      window.__canvas = c;
      for (const f of ['800 60px', '600 50px', '500 40px', '500 17px']) await document.fonts.load(`${f} "Schibsted Grotesk Variable"`);
      const { Muxer, ArrayBufferTarget } = window.Mp4Muxer;
      window.__muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width: W, height: H }, fastStart: 'in-memory' });
      window.__encoder = new VideoEncoder({
        output: (chunk, meta) => window.__muxer.addVideoChunk(chunk, meta),
        error: (e) => { window.__encError = String(e); },
      });
      window.__encoder.configure({ codec: 'avc1.640032', width: W, height: H, bitrate: 14_000_000, framerate: FPS });
      window.__frame = 0;
    }, W, H, FPS);

    let frameNo = 0;
    const emit = async (layers) => {
      for (const l of layers) {
        if (l.jpeg) { l.src = `data:image/jpeg;base64,${l.jpeg.toString('base64')}`; delete l.jpeg; }
      }
      await enc.evaluate(composeInPage, layers, FPS);
      frameNo++;
      if (frameNo % 30 === 0) process.stdout.write(`  ${frameNo} snímků\r`);
    };
    const shot = (page) => page.screenshot({ type: 'jpeg', quality: 90 });

    // ---------- Mobilní stránka ----------
    const ctxMobile = await browser.createBrowserContext();
    const mob = await ctxMobile.newPage();
    await mob.setViewport({ width: 360, height: 640, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    await mob.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
    // úvodní animaci řídíme sami: časovače jejího ukončení (≥ 2 s) se nespustí
    await mob.evaluateOnNewDocument(() => {
      const orig = window.setTimeout;
      window.setTimeout = (fn, ms, ...rest) => (ms >= 2000 ? 0 : orig(fn, ms, ...rest));
    });
    await mob.goto(`${URL_BASE}/`, { waitUntil: 'networkidle0' });
    await mob.addStyleTag({ content: '[data-to-top]{display:none!important}' });
    await mob.evaluate(() => document.fonts.ready);
    const setIntroTime = (t) => mob.evaluate((t) => {
      document.getAnimations().forEach((a) => {
        if ((a.animationName || '').startsWith('intro')) { a.pause(); a.currentTime = t; }
      });
    }, t);

    // S1: úvodní animace přes celou obrazovku (1,9 s)
    for (let f = 0; f < sec(1.9); f++) {
      await setIntroTime((f / FPS) * 1000);
      await nextFrame(mob);
      await emit([{ type: 'image', jpeg: await shot(mob) }]);
    }
    await mob.evaluate(() => {
      document.getAnimations().forEach((a) => { if ((a.animationName || '').startsWith('intro')) a.finish(); });
      document.querySelector('.intro-logo')?.remove();
      const m = document.querySelector('.brand__mark'); if (m) m.style.visibility = 'visible';
      document.documentElement.classList.remove('intro');
    });

    // Předehřátí: mapa projektů a městský pás se načítají až při zobrazení
    const stops = await mob.evaluate((sections) => sections.map((s) => {
      const el = document.querySelector(s.selector);
      return el ? Math.max(0, Math.round(el.getBoundingClientRect().top + scrollY + (s.offset ?? 0) * innerHeight - 70)) : null;
    }), TEXT.sections);
    for (const y of stops.filter((v) => v != null)) {
      await mob.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), y);
      await sleep(1200);
    }
    await mob.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await sleep(1200);
    const heroShot = await shot(mob);

    // S2: web se oddálí do telefonu (0,8 s), objeví se první popisek
    const NZ = sec(0.8);
    for (let f = 0; f < NZ; f++) {
      const t = ease(f / (NZ - 1));
      await emit([
        { type: 'zoom', jpeg: heroShot, t, ...PHONE },
        { type: 'caption', text: TEXT.hero, y: CAPTION_Y, alpha: clamp01((f - NZ * 0.5) / (NZ * 0.5)) },
      ]);
    }
    for (let f = 0; f < sec(0.7); f++) {
      await emit([{ type: 'phone', jpeg: heroShot, ...PHONE }, { type: 'caption', text: TEXT.hero, y: CAPTION_Y }]);
    }

    // S3: průchod sekcemi – přejezd 0,9 s, zastavení 0,9 s; popisek podle sekce
    let from = 0;
    for (const [i, s] of TEXT.sections.entries()) {
      const to = stops[i];
      if (to == null) continue;
      const NT = sec(0.9), NH = sec(0.9);
      for (let f = 0; f < NT + NH; f++) {
        const t = f < NT ? ease(f / (NT - 1)) : 1;
        await mob.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), Math.round(lerp(from, to, t)));
        await nextFrame(mob);
        const img = await shot(mob);
        // popisek: předchozí odchází v první třetině přejezdu, nový přijíždí ve druhé polovině
        const prev = i === 0 ? TEXT.hero : TEXT.sections[i - 1].text;
        const out = clamp01(1 - f / (NT * 0.35));
        const inn = clamp01((f - NT * 0.5) / (NT * 0.5));
        await emit([
          { type: 'phone', jpeg: img, ...PHONE },
          ...(out > 0 ? [{ type: 'caption', text: prev, y: CAPTION_Y, alpha: out }] : []),
          ...(inn > 0 ? [{ type: 'caption', text: s.text, y: CAPTION_Y, alpha: inn }] : []),
        ]);
      }
      from = to;
    }
    const lastMobile = await shot(mob);

    // ---------- S4: desktop v okně prohlížeče + telefon (3,6 s) ----------
    const ctxDesk = await browser.createBrowserContext();
    const desk = await ctxDesk.newPage();
    await desk.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
    await desk.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
    await desk.evaluateOnNewDocument(() => { try { sessionStorage.setItem('intro-played', '1'); } catch {} });
    await desk.goto(`${URL_BASE}/`, { waitUntil: 'networkidle0' });
    await desk.addStyleTag({ content: '[data-to-top]{display:none!important}' });
    const deskTarget = await desk.evaluate(() => document.getElementById('products').offsetTop - 40);
    await desk.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), deskTarget);
    await sleep(1500);
    await desk.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await sleep(1500);
    // malý telefon vpravo dole, zakrývá jen spodní okraj okna prohlížeče (ne nadpis)
    const SMALL = { cx: 880, top: 1090, width: 250 };
    const N4 = sec(3.6);
    for (let f = 0; f < N4; f++) {
      const t = f / (N4 - 1);
      await desk.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), Math.round(ease(clamp01((t - 0.3) / 0.6)) * deskTarget));
      await nextFrame(desk);
      const k = ease(clamp01(f / 14)); // telefon se zmenší a posune, okno prohlížeče se objeví
      const phone = { cx: lerp(PHONE.cx, SMALL.cx, k), top: lerp(PHONE.top, SMALL.top, k), width: lerp(PHONE.width, SMALL.width, k) };
      await emit([
        { type: 'browser', jpeg: await desk.screenshot({ type: 'jpeg', quality: 90 }), x: 40, y: lerp(620, 520, k), w: 1000, alpha: k },
        { type: 'phone', jpeg: k < 0.5 ? lastMobile : heroShot, ...phone },
        ...(f < 8 ? [{ type: 'caption', text: TEXT.sections.at(-1).text, y: CAPTION_Y, alpha: 1 - f / 8 }] : []),
        { type: 'caption', text: TEXT.desktop, y: CAPTION_Y, alpha: clamp01((f - 8) / 10) },
      ]);
    }
    const lastDesk = await desk.screenshot({ type: 'jpeg', quality: 90 });

    // ---------- S5: přepnutí světlý → tmavý v telefonu (2,4 s) ----------
    await mob.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await sleep(800);
    const lightShot = await shot(mob);
    await mob.click('[data-theme-toggle]');
    await sleep(60);
    const vtCount = await mob.evaluate(() => {
      const list = document.getAnimations().filter((a) => a.animationName === 'theme-reveal');
      list.forEach((a) => a.pause());
      return list.length;
    });
    console.log(`\nPřechod motivu: animací ${vtCount}`);
    const N5 = sec(2.4);
    for (let f = 0; f < N5; f++) {
      const t = f / (N5 - 1);
      const p = clamp01((t - 0.3) / 0.5);
      let img;
      if (vtCount) {
        await mob.evaluate((ms) => document.getAnimations().forEach((a) => { if (a.animationName === 'theme-reveal') a.currentTime = ms; }), p * 650);
        await nextFrame(mob);
        img = await shot(mob);
      } else img = p < 1 ? lightShot : await shot(mob);
      const k = ease(clamp01(f / 12)); // telefon se vrátí doprostřed, prohlížeč zmizí
      const phone = { cx: lerp(SMALL.cx, PHONE.cx, k), top: lerp(SMALL.top, PHONE.top, k), width: lerp(SMALL.width, PHONE.width, k) };
      await emit([
        ...(k < 1 ? [{ type: 'browser', jpeg: lastDesk, x: 40, y: 520, w: 1000, alpha: 1 - k }] : []),
        { type: 'phone', jpeg: f < 12 ? lightShot : img, ...phone },
        ...(f < 8 ? [{ type: 'caption', text: TEXT.desktop, y: CAPTION_Y, alpha: 1 - f / 8 }] : []),
        { type: 'caption', text: TEXT.theme, y: CAPTION_Y, alpha: clamp01((f - 8) / 10) },
      ]);
    }
    if (vtCount) await mob.evaluate(() => document.getAnimations().forEach((a) => { if (a.animationName === 'theme-reveal') a.finish(); }));
    const darkShot = await shot(mob);

    // ---------- S6: závěrečná karta (3 s) ----------
    const N6 = sec(3);
    for (let f = 0; f < N6; f++) {
      const fade = clamp01(1 - f / 10);
      await emit([
        { type: 'end', progress: f / (N6 - 1), url: TEXT.endUrl, handle: TEXT.endHandle },
        ...(fade > 0 ? [{ type: 'phone', jpeg: darkShot, ...PHONE, alpha: fade }, { type: 'caption', text: TEXT.theme, y: CAPTION_Y, alpha: fade }] : []),
      ]);
    }

    // ---------- Dokončení MP4 ----------
    const res = await enc.evaluate(async () => {
      await window.__encoder.flush();
      window.__muxer.finalize();
      const buf = new Uint8Array(window.__muxer.target.buffer);
      let s = '';
      for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return { data: btoa(s), error: window.__encError || null };
    });
    if (res.error) throw new Error(`Enkodér: ${res.error}`);
    const outUrl = new URL(`../../${OUT}`, import.meta.url);
    await mkdir(new URL('.', outUrl), { recursive: true });
    await writeFile(outUrl, Buffer.from(res.data, 'base64'));
    console.log(`Hotovo: ${OUT} (${frameNo} snímků, ${(frameNo / FPS).toFixed(1)} s)`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
