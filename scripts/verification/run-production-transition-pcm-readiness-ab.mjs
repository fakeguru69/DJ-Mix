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
// Twenty fresh Chromium contexts run serially. Bound each trial so a hung
// browser cannot consume the entire CI job's 20-minute budget.
const trialTimeoutMs = 30000;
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
    let stdout='',stderr='',timedOut=false,killTimer=null;
    const timeout=setTimeout(()=>{
      timedOut=true;
      child.kill('SIGTERM');
      killTimer=setTimeout(()=>child.kill('SIGKILL'),2000);
    },trialTimeoutMs);
    child.stdout.on('data',x=>stdout+=String(x));child.stderr.on('data',x=>stderr+=String(x));
    child.on('error',error=>{clearTimeout(timeout);if(killTimer)clearTimeout(killTimer);reject(error);});
    child.on('close',async code=>{
      clearTimeout(timeout);if(killTimer)clearTimeout(killTimer);
      const line=stdout.split(/\r?\n/).find(x=>x.startsWith('METRICS: '));
      let metrics=null;try{if(line)metrics=JSON.parse(line.slice(9));}catch{}
      let startupGapFrames=0,startupGapCount=0,armedGapFrames=0,armedGapCount=0,preArmOverlapCount=0,armedOverlapCount=0,traceAvailable=false;
      let transitionWindowIntegrity=false,transitionWindowGapFrames=0,transitionWindowGapRanges=0,transitionWindowFrames=0,transitionWindowDurationSec=0;
      try {
        const trace=JSON.parse(await readFile(join(artifactDir,'production-phrase-fade-trace.json'),'utf8'));
        const records=trace.callbackTelemetry?.records??[],armCallbackIndex=trace.callbackTelemetry?.armCallbackIndex??-1;
        traceAvailable=Array.isArray(records)&&records.length>0&&Number.isInteger(armCallbackIndex)&&armCallbackIndex>=0;
        for(let i=0;i+5<records.length;i+=6){
          const frameDelta=records[i+4],callbackIndex=records[i];
          if(frameDelta>0){if(callbackIndex<armCallbackIndex){startupGapFrames+=frameDelta;startupGapCount+=1;}else{armedGapFrames+=frameDelta;armedGapCount+=1;}}
          else if(frameDelta<0){if(callbackIndex<armCallbackIndex)preArmOverlapCount+=1;else armedOverlapCount+=1;}
        }
        const window=trace.transitionWindow??{};
        const windowGaps=Array.isArray(window.gapRanges)?window.gapRanges:[];
        transitionWindowGapRanges=windowGaps.length;
        transitionWindowGapFrames=windowGaps.reduce((sum,gap)=>sum+Math.max(0,(gap.endFrame??0)-(gap.startFrame??0)),0);
        transitionWindowFrames=window.metrics?.frames??0;
        transitionWindowDurationSec=window.metrics?.durationSec??0;
        transitionWindowIntegrity=trace.captureIntegrity?.transitionWindowContiguous===true&&window.contiguous===true&&windowGaps.length===0&&transitionWindowFrames>0;
      } catch {}
      resolve({condition,rep,port,exitCode:timedOut?124:code,timedOut,metrics,startupGapFrames,startupGapCount,armedGapFrames,armedGapCount,preArmOverlapCount,armedOverlapCount,traceAvailable,
        transitionWindowIntegrity,transitionWindowGapFrames,transitionWindowGapRanges,transitionWindowFrames,transitionWindowDurationSec,
        stdout:stdout.slice(-7000),stderr:stderr.slice(-3000),artifactDir});
    });
  });
}
const results=[];
for(let i=0;i<order.length;i++){
  const condition=order[i],rep=results.filter(x=>x.condition===condition).length+1;
  console.log('READINESS_AB_TRIAL_START: '+JSON.stringify({condition,rep,index:i+1,total:order.length,timeoutMs:trialTimeoutMs}));
  const result=await execute(condition,rep,4200+i);
  results.push(result);
  console.log('READINESS_AB_TRIAL: '+JSON.stringify({condition,rep,exitCode:result.exitCode,timedOut:result.timedOut,metrics:result.metrics}));
}
const summarize=(condition)=>{
  const rows=results.filter(x=>x.condition===condition),complete=rows.filter(x=>x.metrics);
  const armedWindowPasses=complete.filter(x=>x.metrics.contiguous===true&&x.metrics.droppedFrames===0&&x.metrics.limitExceeded!==true).length;
  const preArmContinuousPasses=complete.filter(x=>x.traceAvailable&&x.startupGapFrames===0&&x.preArmOverlapCount===0).length;
  const armedWindowIntegrityPasses=complete.filter(x=>x.metrics.contiguous===true&&x.metrics.droppedFrames===0&&x.metrics.limitExceeded!==true&&x.armedGapFrames===0&&x.armedOverlapCount===0).length;
  const transitionWindowIntegrityPasses=complete.filter(x=>x.traceAvailable&&x.transitionWindowIntegrity).length;
  return {trials:rows.length,metricsReturned:complete.length,
    fullArmedCapturePasses:armedWindowPasses,fullArmedCaptureIntegrityPasses:armedWindowIntegrityPasses,
    transitionWindowIntegrityPasses,transitionWindowGapFrames:complete.reduce((n,x)=>n+x.transitionWindowGapFrames,0),
    transitionWindowGapRanges:complete.reduce((n,x)=>n+x.transitionWindowGapRanges,0),
    transitionWindowFrames:complete.map(x=>x.transitionWindowFrames),transitionWindowDurationSec:complete.map(x=>x.transitionWindowDurationSec),
    armedWindowPasses,armedWindowIntegrityPasses,preArmContinuousPasses,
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
const report={schemaVersion:1,scope:'test-only production phrase_fade PCM capture A/B: immediate, stronger 1s/128-callback readiness-gated, and 3-second pre-attach warm-up; full armed-capture continuity and scheduled transition-window continuity are reported separately; only transition-window integrity gates A/B success; not physical output continuity or full DJ-technique acceptance',order,summary:{immediate:summarize('immediate'),gated:summarize('gated'),delayed:summarize('delayed')},results};
await writeFile(join(artifactRoot,'readiness-ab-summary.json'),JSON.stringify(report,null,2)+'\n');
console.log('READINESS_AB_SUMMARY: '+JSON.stringify(report.summary));
if(results.length!==order.length||results.some(x=>x.timedOut||!x.metrics||!x.traceAvailable||!x.transitionWindowIntegrity))process.exitCode=1;
