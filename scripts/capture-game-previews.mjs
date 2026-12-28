import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const root=path.resolve('tmp/game-previews');
const output=path.resolve('web/public/game-previews');
fs.mkdirSync(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
const slugs=['arena-clash','astro-drift','blockfall','desk-racer','memory-grid','neon-runner','paddle-duel','pixel-breakout','snake-circuit','sparrow-sim'];
for (const slug of slugs) {
  const context=await browser.newContext({viewport:{width:960,height:540}});
  const page=await context.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(path.join(root,slug,'index.html')).href,{waitUntil:'load'});
  await page.waitForTimeout(400);
  const canRecord=await page.evaluate(()=>{const c=document.querySelector('canvas');if(!c)return false;const stream=c.captureStream(24);const chunks=[];const rec=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'});rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};window.__cpRecording={rec,chunks};rec.start(200);return true;});
  if(!canRecord){console.log(`${slug}: no canvas; skipped`);await context.close();continue;}
  for(const key of ['Space','ArrowUp','ArrowRight','Space','ArrowDown','ArrowLeft','Space','ArrowUp']) {await page.keyboard.press(key).catch(()=>{});await page.waitForTimeout(400);}
  const base64=await page.evaluate(()=>new Promise(resolve=>{const r=window.__cpRecording.rec;r.onstop=async()=>{const blob=new Blob(window.__cpRecording.chunks,{type:'video/webm'});const bytes=new Uint8Array(await blob.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));resolve(btoa(binary));};r.stop();}));
  const target=path.join(output,`${slug}.webm`);fs.writeFileSync(target,Buffer.from(base64,'base64'));
  console.log(`${slug}: ${fs.statSync(target).size} bytes; ${errors.length?errors.slice(0,1).join(''): 'ok'}`);
  await context.close();
}
await browser.close();
