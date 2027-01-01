#!/usr/bin/env node
/** Paired readiness experiment: five immediate, ten stronger-readiness-gated, and five delayed-attach fresh Chromium contexts. */
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join } from 'node:path';

const runner = 'scripts/verification/run-production-transition-pcm-browser.mjs';
const modulePath = process.env.PLAYWRIGHT_MODULE_PATH;
assert.ok(modulePath, 'PLAYWRIGHT_MODULE_PATH must point to installed Playwright');
const artifactRoot = 'artifacts/dj-pcm-readiness-ab';
const order = ['immediate','gated','delayed','gated','gated','immediate','delayed','gated','gated','delayed','immediate','gated','gated','delayed','gated','immediate','gated','delayed','immediate','gated'];
await mkdir(artifactRoot,{recursive:true});
function execute(condition,rep,port) {
  return new Promise((resolve,reject)=>{
    const artifactDir=join(artifactRoot,condition+'-'+rep);
    const child=spawn(process.execPath,[runner],{stdio:['ignore','pipe','pipe'],env:{
      ...process.env,PLAYWRIGHT_MODULE_PATH:modulePath,DJ_TRANSITION_PCM_TEST_PORT:String(port),
      DJ_TRANSITION_PCM_READINESS_GATED:condition==='gated'?'1':'0',
      DJ_TRANSITION_PCM_ATTACH_DELAY_MS:condition==='delayed'?'3000':'0',
      DJ_TRANSITION_PCM_READY_WARMUP_MS:condition==='gated'?'1000':'250',
      DJ_TRANSITION_PCM_READY_CALLBACKS:condition==='gated'?'128':'32',DJ_TRANSITION_PCM_READINESS_EXPERIMENT:'1',DJ_PCM_ARTIFACT_DIR:artifactDir,
    }});
    let stdout='',stderr='';
    child.stdout.on('data',x=>stdout+=String(x));child.stderr.on('data',x=>stderr+=String(x));
    child.on('error',reject);
    child.on('close',async code=>{
      const line=stdout.split(/\r?\n/).find(x=>x.startsWith('METRICS: '));
      let metrics=null;try{if(line)metrics=JSON.parse(line.slice(9));}catch{}
      let startupGapFrames=0,startupGapCount=0,armedGapFrames=0,armedGapCount=0,preArmOverlapCount=0,armedOverlapCount=0,traceAvailable=false;
      try {
        const trace=JSON.parse(await readFile(join(artifactDir,'production-phrase-fade-trace.json'),'utf8'));
        const records=trace.callbackTelemetry?.records??[],armCallbackIndex=trace.callbackTelemetry?.armCallbackIndex??-1;
        traceAvailable=Array.isArray(records)&&records.length>0&&Number.isInteger(armCallbackIndex)&&armCallbackIndex>=0;
        for(let i=0;i+5<records.length;i+=6){
          const frameDelta=records[i+4],callbackIndex=records[i];
          if(frameDelta>0){if(callbackIndex<armCallbackIndex){startupGapFrames+=frameDelta;startupGapCount+=1;}else{armedGapFrames+=frameDelta;armedGapCount+=1;}}
          else if(frameDelta<0){if(callbackIndex<armCallbackIndex)preArmOverlapCount+=1;else armedOverlapCount+=1;}
        }
      } catch {}
      resolve({condition,rep,port,exitCode:code,metrics,startupGapFrames,startupGapCount,armedGapFrames,armedGapCount,preArmOverlapCount,armedOverlapCount,traceAvailable,
        stdout:stdout.slice(-7000),stderr:stderr.slice(-3000),artifactDir});
    });
  });
}
const results=[];
for(let i=0;i<order.length;i++){
  const condition=order[i],rep=results.filter(x=>x.condition===condition).length+1;
  const result=await execute(condition,rep,4200+i);
  results.push(result);
  console.log('READINESS_AB_TRIAL: '+JSON.stringify({condition,rep,exitCode:result.exitCode,metrics:result.metrics}));
}
const summarize=(condition)=>{
  const rows=results.filter(x=>x.condition===condition),complete=rows.filter(x=>x.metrics);
  const armedWindowPasses=complete.filter(x=>x.metrics.contiguous===true&&x.metrics.droppedFrames===0&&x.metrics.limitExceeded!==true).length;
  const preArmContinuousPasses=complete.filter(x=>x.traceAvailable&&x.startupGapFrames===0&&x.preArmOverlapCount===0).length;
  const armedWindowIntegrityPasses=complete.filter(x=>x.metrics.contiguous===true&&x.metrics.droppedFrames===0&&x.metrics.limitExceeded!==true&&x.armedGapFrames===0&&x.armedOverlapCount===0).length;
  return {trials:rows.length,metricsReturned:complete.length,armedWindowPasses,armedWindowIntegrityPasses,preArmContinuousPasses,
    observedTimelinePasses:complete.filter(x=>x.traceAvailable&&x.startupGapFrames===0&&x.armedGapFrames===0&&x.preArmOverlapCount===0&&x.armedOverlapCount===0).length,
    callbackTracesReturned:complete.filter(x=>x.traceAvailable).length,
    totalStartupGapFrames:complete.reduce((n,x)=>n+x.startupGapFrames,0),
    totalArmedGapFrames:complete.reduce((n,x)=>n+x.armedGapFrames,0),
    totalStartupGapCallbacks:complete.reduce((n,x)=>n+x.startupGapCount,0),
    totalArmedGapCallbacks:complete.reduce((n,x)=>n+x.armedGapCount,0),
    totalPreArmOverlapCallbacks:complete.reduce((n,x)=>n+x.preArmOverlapCount,0),
    totalArmedOverlapCallbacks:complete.reduce((n,x)=>n+x.armedOverlapCount,0),
    readinessFrames:complete.map(x=>x.metrics.readyFrame??null),armFrames:complete.map(x=>x.metrics.armFrame??null)};
};
const report={schemaVersion:1,scope:'test-only production phrase_fade PCM capture A/B: immediate, stronger 1s/128-callback readiness-gated, and 3-second pre-attach warm-up; startup and armed-window continuity are separate; not physical output continuity or full DJ-technique acceptance',order,summary:{immediate:summarize('immediate'),gated:summarize('gated'),delayed:summarize('delayed')},results};
await writeFile(join(artifactRoot,'readiness-ab-summary.json'),JSON.stringify(report,null,2)+'\n');
console.log('READINESS_AB_SUMMARY: '+JSON.stringify(report.summary));
if(results.length!==order.length||results.some(x=>!x.metrics))process.exitCode=1;
