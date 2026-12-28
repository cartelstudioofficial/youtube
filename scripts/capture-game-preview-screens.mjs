import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const root=path.resolve('tmp/game-previews');
const output=path.resolve('web/public/game-previews');
const browser=await chromium.launch({channel:'chrome',headless:true});
for(const slug of ['desk-racer','memory-grid','sparrow-sim']){
  const context=await browser.newContext({viewport:{width:960,height:540}});
  const page=await context.newPage();
  await page.goto(pathToFileURL(path.join(root,slug,'index.html')).href,{waitUntil:'load'});
  await page.waitForTimeout(400);
  await page.evaluate(()=>{const c=document.createElement('canvas');c.width=960;c.height=540;c.style.cssText='position:fixed;left:-2000px;top:0;pointer-events:none';document.body.appendChild(c);const chunks=[];const rec=new MediaRecorder(c.captureStream(24),{mimeType:'video/webm;codecs=vp8'});rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};window.__screenRecorder={canvas:c,ctx:c.getContext('2d'),rec,chunks};rec.start(250);});
  for(let i=0;i<55;i++){
    const shot=await page.screenshot({type:'jpeg',quality:68});
    await page.evaluate(src=>new Promise(resolve=>{const image=new Image();image.onload=()=>{const r=window.__screenRecorder;r.ctx.drawImage(image,0,0,960,540);resolve();};image.src=src;}),`data:image/jpeg;base64,${shot.toString('base64')}`);
    if(i%8===0){for(const key of ['Space','ArrowUp','ArrowRight','Enter'][i/8%4|0]) await page.keyboard.press(key).catch(()=>{});}
    await page.waitForTimeout(100);
  }
  const base64=await page.evaluate(()=>new Promise(resolve=>{const r=window.__screenRecorder.rec;r.onstop=async()=>{const blob=new Blob(window.__screenRecorder.chunks,{type:'video/webm'});const bytes=new Uint8Array(await blob.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));resolve(btoa(binary));};r.stop();}));
  const target=path.join(output,`${slug}.webm`);fs.writeFileSync(target,Buffer.from(base64,'base64'));
  console.log(`${slug}: ${fs.statSync(target).size} bytes`);
  await context.close();
}
await browser.close();
