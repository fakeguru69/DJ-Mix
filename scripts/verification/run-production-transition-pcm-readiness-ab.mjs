#!/usr/bin/env node
/** Paired readiness experiment: five fresh Chromium contexts per arm condition. */
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join } from 'node:path';

const runner = 'scripts/verification/run-production-transition-pcm-browser.mjs';
const modulePath = process.env.PLAYWRIGHT_MODULE_PATH;
assert.ok(modulePath, 'PLAYWRIGHT_MODULE_PATH must point to installed Playwright');
const artifactRoot = 'artifacts/dj-pcm-readiness-ab';
const order = ['immediate','gated','gated','immediate','gated','immediate','immediate','gated','immediate','gated'];
await mkdir(artifactRoot,{recursive:true});
function execute(condition,rep,port) {
  return new Promise((resolve,reject)=>{
    const artifactDir=join(artifactRoot,condition+'-'+rep);
    const child=spawn(process.execPath,[runner],{stdio:['ignore','pipe','pipe'],env:{
      ...process.env,PLAYWRIGHT_MODULE_PATH:modulePath,DJ_TRANSITION_PCM_TEST_PORT:String(port),
      DJ_TRANSITION_PCM_READINESS_GATED:condition==='gated'?'1':'0',DJ_PCM_ARTIFACT_DIR:artifactDir,
    }});
    let stdout='',stderr='';
    child.stdout.on('data',x=>stdout+=String(x));child.stderr.on('data',x=>stderr+=String(x));
    child.on('error',reject);
    child.on('close',code=>{
      const line=stdout.split(/\r?\n/).find(x=>x.startsWith('METRICS: '));
      let metrics=null;try{if(line)metrics=JSON.parse(line.slice(9));}catch{}
      resolve({condition,rep,port,exitCode:code,metrics,stdout:stdout.slice(-7000),stderr:stderr.slice(-3000),artifactDir});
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
  return {trials:rows.length,metricsReturned:complete.length,capturePasses:complete.filter(x=>x.metrics.contiguous===true&&x.metrics.droppedFrames===0&&x.metrics.limitExceeded!==true).length,
    totalDroppedFrames:complete.reduce((n,x)=>n+(Number(x.metrics.droppedFrames)||0),0),
    maxDroppedFrames:Math.max(0,...complete.map(x=>Number(x.metrics.droppedFrames)||0)),
    readinessFrames:complete.map(x=>x.metrics.readyFrame??null),armFrames:complete.map(x=>x.metrics.armFrame??null)};
};
const report={schemaVersion:1,scope:'test-only production phrase_fade PCM capture readiness A/B; not physical output continuity or full DJ-technique acceptance',order,summary:{immediate:summarize('immediate'),gated:summarize('gated')},results};
await writeFile(join(artifactRoot,'readiness-ab-summary.json'),JSON.stringify(report,null,2)+'\n');
console.log('READINESS_AB_SUMMARY: '+JSON.stringify(report.summary));
if(results.length!==10||results.some(x=>!x.metrics))process.exitCode=1;
