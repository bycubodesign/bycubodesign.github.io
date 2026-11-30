/** Kontrolní arch snímků z videa (bez ffmpeg): node tools/reel/sheet.mjs <video.mp4> <out.jpg> <čas1> <čas2> … */
import puppeteer from 'puppeteer-core';
import { readFile, writeFile } from 'node:fs/promises';
const [,, file, out, ...times] = process.argv;
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const p = await b.newPage();
const data = (await readFile(file)).toString('base64');
const res = await p.evaluate(async (data, times) => {
  const v = document.createElement('video'); v.muted = true; v.src = 'data:video/mp4;base64,' + data;
  await new Promise((r, j) => { v.onloadeddata = r; v.onerror = () => j('video error ' + (v.error && v.error.code)); });
  const cols = 6, tw = 270, th = 480, rows = Math.ceil(times.length / cols);
  const c = document.createElement('canvas'); c.width = cols * tw; c.height = rows * th; const ctx = c.getContext('2d');
  for (const [i, t] of times.entries()) {
    v.currentTime = +t; await new Promise(r => v.onseeked = r);
    ctx.drawImage(v, (i % cols) * tw, Math.floor(i / cols) * th, tw, th);
    ctx.fillStyle = '#d52b1e'; ctx.font = '700 22px sans-serif'; ctx.fillText(t + 's', (i % cols) * tw + 8, Math.floor(i / cols) * th + 26);
  }
  return { url: c.toDataURL('image/jpeg', 0.85), dur: v.duration, w: v.videoWidth, h: v.videoHeight };
}, data, times);
await writeFile(out, Buffer.from(res.url.split(',')[1], 'base64'));
console.log('duration', res.dur, res.w + 'x' + res.h);
await b.close();
