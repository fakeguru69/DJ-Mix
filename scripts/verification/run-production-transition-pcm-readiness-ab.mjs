#!/usr/bin/env node
/** Paired readiness experiment: five immediate, ten stronger-readiness-gated, and five delayed-attach fresh Chromium contexts. */
import assert from 'node:assert/strict';
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join } from 'node:path';

const runner = 'scripts/verification/run-production-transition-pcm-browser.mjs';
const modulePath = process.env.PLAYWRIGHT_MODULE_PATH;
assert.ok(modulePath, 'PLAYWRIGHT_MODULE_PATH must point to installed Playwright');
const artifactRoot = 'artifacts/dj-pcm-readiness-ab';
const order = ['immediate','gated','delayed','gated','gated','immediate','delayed','gated','gated','delayed','immediate','gated','gated','delayed','gated','immediate','gated','delayed','immediate','gated'];
await mkdir(artifactRoot,{recursive:true});
function execute(condition,rep,port) {
  const startedAt=Date.now();
  console.log('READINESS_AB_TRIAL_START: '+JSON.stringify({condition,rep,port,timeoutMs:30000}));
  return new Promise((resolve,reject)=>{
    const artifactDir=join(artifactRoot,condition+'-'+rep);
    // A detached process group lets the parent terminate Chromium as well as
    // the Node runner. Otherwise inherited stdout/stderr pipes can keep the
    // child's `close` event pending after the runner itself is killed.
    const child=spawn(process.execPath,[runner],{detached:true,stdio:['ignore','pipe','pipe'],env:{
      ...process.env,PLAYWRIGHT_MODULE_PATH:modulePath,DJ_TRANSITION_PCM_TEST_PORT:String(port),
      DJ_TRANSITION_PCM_READINESS_GATED:condition==='gated'?'1':'0',
      DJ_TRANSITION_PCM_ATTACH_DELAY_MS:condition==='delayed'?'3000':'0',
      DJ_TRANSITION_PCM_READY_WARMUP_MS:condition==='gated'?'1000':'250',
      DJ_TRANSITION_PCM_READY_CALLBACKS:condition==='gated'?'128':'32',DJ_TRANSITION_PCM_READINESS_EXPERIMENT:'1',DJ_PCM_ARTIFACT_DIR:artifactDir,
    }});
    let stdout='',stderr='',timedOut=false,settled=false,killTimer=null,forceFinishTimer=null;
    const signalGroup=(signal)=>{
      if(!child.pid)return;
      try{process.kill(-child.pid,signal);}catch(error){
        if(error?.code!=='ESRCH'){try{child.kill(signal);}catch{}}
      }
    };
    const finish=async(code)=>{
      if(settled)return;settled=true;
      clearTimeout(trialTimeout);clearTimeout(killTimer);clearTimeout(forceFinishTimer);

      const line=stdout.split(/\r?\n/).find(x=>x.startsWith('METRICS: '));
      let metrics=null;try{if(line)metrics=JSON.parse(line.slice(9));}catch{}
      let startupGapFrames=0,startupGapCount=0,armedGapFrames=0,armedGapCount=0,preArmOverlapCount=0,armedOverlapCount=0,traceAvailable=false;
      let transitionWindowIntegrity=false,transitionWindowGapFrames=0,transitionWindowGapRanges=0,transitionWindowFrames=0,transitionWindowDurationSec=0;
      try {
        const trace=JSON.parse(await readFile(join(artifactDir,'production-phrase-fade-trace.json'),'utf8'));
        const records=trace.callbackTelemetry?.records??[],armCallbackIndex=trace.callbackTelemetry?.armCallbackIndex??-1;
        traceAvailable=Array.isArray(records)&&records.length>0&&Number.isInteger(armCallbackIndex)&&armCallbackIndex>=0;
        // Each telemetry delta describes the interval ending at its callback.
        // The arm callback's delta is therefore still pre-arm; the captured
        // interval begins with the following callback, matching PcmCaptureTap.
        for(let i=0;i+5<records.length;i+=6){
          const frameDelta=records[i+4],callbackIndex=records[i];
          const preArmInterval=callbackIndex<=armCallbackIndex;
          if(frameDelta>0){if(preArmInterval){startupGapFrames+=frameDelta;startupGapCount+=1;}else{armedGapFrames+=frameDelta;armedGapCount+=1;}}
          else if(frameDelta<0){if(preArmInterval)preArmOverlapCount+=1;else armedOverlapCount+=1;}
        }
        const window=trace.transitionWindow??{};
        const windowGaps=Array.isArray(window.gapRanges)?window.gapRanges:[];
        transitionWindowGapRanges=windowGaps.length;
        transitionWindowGapFrames=windowGaps.reduce((sum,gap)=>sum+Math.max(0,(gap.endFrame??0)-(gap.startFrame??0)),0);
        transitionWindowFrames=window.metrics?.frames??0;
        transitionWindowDurationSec=window.metrics?.durationSec??0;
        transitionWindowIntegrity=trace.captureIntegrity?.transitionWindowContiguous===true&&window.contiguous===true&&windowGaps.length===0&&transitionWindowFrames>0;
      } catch {}
      resolve({condition,rep,port,elapsedMs:Date.now()-startedAt,exitCode:code,timedOut,metrics,startupGapFrames,startupGapCount,armedGapFrames,armedGapCount,preArmOverlapCount,armedOverlapCount,traceAvailable,
        transitionWindowIntegrity,transitionWindowGapFrames,transitionWindowGapRanges,transitionWindowFrames,transitionWindowDurationSec,
        stdout:stdout.slice(-7000),stderr:stderr.slice(-3000),artifactDir});
    };
    const trialTimeout=setTimeout(()=>{
      timedOut=true;
      console.error('READINESS_AB_TRIAL_TIMEOUT: '+JSON.stringify({condition,rep,port,elapsedMs:Date.now()-startedAt}));
      signalGroup('SIGTERM');
      killTimer=setTimeout(()=>signalGroup('SIGKILL'),3000);
      // Never wait indefinitely for `close`: descendants may retain pipes.
      forceFinishTimer=setTimeout(()=>finish(null),6000);
    },30000);
    child.stdout.on('data',x=>stdout+=String(x));child.stderr.on('data',x=>stderr+=String(x));
    child.on('error',error=>{if(!settled){clearTimeout(trialTimeout);reject(error);}});
    child.on('close',code=>{void finish(code);});
  });
}
const results=[];
for(let i=0;i<order.length;i++){
  const condition=order[i],rep=results.filter(x=>x.condition===condition).length+1;
  const result=await execute(condition,rep,4200+i);
  results.push(result);
  const durableTrial={condition,rep,port:result.port,elapsedMs:result.elapsedMs,exitCode:result.exitCode,timedOut:result.timedOut,metrics:result.metrics,
    startupGapFrames:result.startupGapFrames,startupGapCount:result.startupGapCount,armedGapFrames:result.armedGapFrames,armedGapCount:result.armedGapCount,
    preArmOverlapCount:result.preArmOverlapCount,armedOverlapCount:result.armedOverlapCount,traceAvailable:result.traceAvailable,
    transitionWindowIntegrity:result.transitionWindowIntegrity,transitionWindowGapFrames:result.transitionWindowGapFrames,
    transitionWindowGapRanges:result.transitionWindowGapRanges,transitionWindowFrames:result.transitionWindowFrames,
    transitionWindowDurationSec:result.transitionWindowDurationSec,stdout:result.stdout,stderr:result.stderr,artifactDir:result.artifactDir};
  await appendFile(join(artifactRoot,'readiness-ab-progress.jsonl'),JSON.stringify(durableTrial)+'\n');
  console.log('READINESS_AB_TRIAL: '+JSON.stringify({condition,rep,port:result.port,elapsedMs:result.elapsedMs,exitCode:result.exitCode,timedOut:result.timedOut,metrics:result.metrics}));
}
const summarize=(condition)=>{
  const rows=results.filter(x=>x.condition===condition),complete=rows.filter(x=>x.metrics);
  const armedWindowPasses=complete.filter(x=>x.metrics.contiguous===true&&x.metrics.droppedFrames===0&&x.metrics.limitExceeded!==true).length;
  const preArmContinuousPasses=complete.filter(x=>x.traceAvailable&&x.startupGapFrames===0&&x.preArmOverlapCount===0).length;
  const armedWindowIntegrityPasses=complete.filter(x=>x.metrics.contiguous===true&&x.metrics.droppedFrames===0&&x.metrics.limitExceeded!==true&&x.armedGapFrames===0&&x.armedOverlapCount===0).length;
  const transitionWindowIntegrityPasses=complete.filter(x=>x.traceAvailable&&x.transitionWindowIntegrity).length;
  return {trials:rows.length,metricsReturned:complete.length,timedOutTrials:rows.filter(x=>x.timedOut).length,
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
const report={schemaVersion:2,captureBoundaryRule:'arm callback delta is pre-arm; only callback indices greater than armCallbackIndex belong to the armed capture interval',scope:'test-only production phrase_fade PCM capture A/B: immediate, stronger 1s/128-callback readiness-gated, and 3-second pre-attach warm-up; full armed-capture continuity and scheduled transition-window continuity are reported separately; only transition-window integrity gates A/B success; not physical output continuity or full DJ-technique acceptance',order,summary:{immediate:summarize('immediate'),gated:summarize('gated'),delayed:summarize('delayed')},results};
await writeFile(join(artifactRoot,'readiness-ab-summary.json'),JSON.stringify(report,null,2)+'\n');
console.log('READINESS_AB_SUMMARY: '+JSON.stringify(report.summary));
const gatedSummary=report.summary.gated;
console.log('GATED_FULL_CAPTURE_ACCEPTANCE: '+JSON.stringify({
  trials:gatedSummary.trials,
  fullArmedCaptureIntegrityPasses:gatedSummary.fullArmedCaptureIntegrityPasses,
  totalArmedGapFrames:gatedSummary.totalArmedGapFrames,
  totalArmedOverlapCallbacks:gatedSummary.totalArmedOverlapCallbacks,
}));
if(
  results.length!==order.length||
  results.some(x=>x.timedOut||!x.metrics||!x.traceAvailable||!x.transitionWindowIntegrity)||
  gatedSummary.trials!==10||
  gatedSummary.metricsReturned!==10||
  gatedSummary.fullArmedCaptureIntegrityPasses!==10||
  gatedSummary.totalArmedGapFrames!==0||
  gatedSummary.totalArmedOverlapCallbacks!==0
)process.exitCode=1;
