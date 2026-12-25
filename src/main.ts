import {mountTerminal} from './terminal';
import {nativeBridge} from './bridge';
import {createCheckoutWindow} from './checkout-window';
import type {Scenario} from './preview';
import './style.css';

const deviceBridge=nativeBridge();
let bridge=deviceBridge,preview=false;
let sampleBridge:ReturnType<typeof import('./preview')['previewBridge']>|null=null;
let currentScenario:Scenario='ready';

// Only the standalone development page can opt into sample data (enabled by default in dev browser unless preview=0).
if(import.meta.env.DEV&&!bridge&&new URLSearchParams(location.search).get('preview')!=='0'){
  const {previewBridge}=await import('./preview');const sample=previewBridge();bridge=sample;preview=true;sampleBridge=sample;
  const scenario=new URLSearchParams(location.search).get('scenario')||'ready';
  if(['ready','queue','grabbing','printing','delivering','print_failed','offline','empty','locked','delivered','error'].includes(scenario)){
    currentScenario=scenario as Scenario;
    sample.setScenario(currentScenario);
  }
}

const appRoot=document.querySelector<HTMLDivElement>('#app')!;
const checkout=deviceBridge?createCheckoutWindow(()=>terminal.refresh()):undefined;
let terminal=mountTerminal(appRoot,{bridge:bridge??undefined,preview,deviceDebug:import.meta.env.VITE_DEVICE_DEBUG,checkout});

if(import.meta.env.DEV&&preview&&sampleBridge&&new URLSearchParams(location.search).get('dock')!=='0'){
  const scenarios:Array<[Scenario,string]>=[
    ['ready','待机 ready'],
    ['grabbing','备料 grabbing'],
    ['printing','打印中 printing'],
    ['delivering','出货中 delivering'],
    ['delivered','已出货 delivered'],
    ['print_failed','打印异常'],
    ['queue','排队 queue'],
    ['offline','离线 offline'],
    ['empty','缺货 empty'],
    ['locked','锁定 locked'],
    ['error','异常 error'],
  ];
  const dock=document.createElement('aside');
  dock.setAttribute('aria-label','Mock 场景切换');
  dock.style.cssText='position:fixed;left:14px;bottom:90px;z-index:9999;font:12px/1.4 "POPOMO DM Sans","PingFang SC",sans-serif;color:#16393F;';
  let expanded=true,demoTimer:ReturnType<typeof setInterval>|undefined,demoPct=10;
  const stopDemo=()=>{if(demoTimer){clearInterval(demoTimer);demoTimer=undefined;}};
  const currentLang=()=>new URLSearchParams(location.search).get('lang')==='zh-CN'?'zh-CN':'en-US';
  const renderDock=()=>{
    const lang=currentLang();
    dock.innerHTML=`<div style="background:rgba(255,255,255,0.94);backdrop-filter:blur(12px);border:1px solid rgba(48,183,185,0.35);border-radius:14px;box-shadow:0 12px 32px rgba(22,57,63,0.14);padding:${expanded?'10px 12px':'6px 10px'};max-width:300px;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
        <strong style="font-size:12px;color:#E44592;">MOCK 调试 · ${currentScenario}</strong>
        <button type="button" data-mock-toggle style="min-height:26px;padding:2px 8px;border:1px solid rgba(22,57,63,0.16);border-radius:6px;background:#FDF4E8;color:#16393F;font-size:11px;cursor:pointer;">${expanded?'收起':'展开'}</button>
      </div>
      ${expanded?`<div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:8px;">
        ${scenarios.map(([id,label])=>`<button type="button" data-mock-scenario="${id}" style="min-height:28px;padding:4px 8px;border-radius:6px;border:1px solid ${id===currentScenario?'#E44592':'rgba(22,57,63,0.16)'};background:${id===currentScenario?'#E44592':'#fff'};color:${id===currentScenario?'#fff':'#16393F'};font-size:11px;font-weight:600;cursor:pointer;">${label}</button>`).join('')}
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;padding-top:8px;border-top:1px solid rgba(22,57,63,0.10);">
        <button type="button" data-mock-lang style="flex:1;min-height:28px;padding:4px 8px;border:1px solid rgba(22,57,63,0.16);border-radius:6px;background:#FDF4E8;color:#16393F;font-size:11px;font-weight:600;cursor:pointer;">语言: ${lang==='zh-CN'?'中文 → EN':'EN → 中文'}</button>
        <button type="button" data-mock-add style="min-height:28px;padding:4px 8px;border:1px solid rgba(22,57,63,0.16);border-radius:6px;background:#FDF4E8;color:#16393F;font-size:11px;font-weight:600;cursor:pointer;">+ 新订单</button>
        <button type="button" data-mock-progress style="width:100%;min-height:28px;padding:4px 8px;border:1px solid ${demoTimer?'#E44592':'rgba(22,57,63,0.16)'};border-radius:6px;background:${demoTimer?'#FFEEF8':'#FDF4E8'};color:#E44592;font-size:11px;font-weight:600;cursor:pointer;">${demoTimer?'■ 停止进度演示':'▶ 演示打印进度 (0→100%)'}</button>
      </div>`:''}
    </div>`;
  };
  dock.addEventListener('click',event=>{
    const target=event.target as Element;
    if(target.closest('[data-mock-toggle]')){expanded=!expanded;renderDock();return;}
    const btn=target.closest<HTMLElement>('[data-mock-scenario]');
    if(btn){
      stopDemo();
      currentScenario=btn.dataset.mockScenario as Scenario;
      sampleBridge!.setScenario(currentScenario);
      const url=new URL(location.href);url.searchParams.set('scenario',currentScenario);history.replaceState(null,'',url);
      renderDock();
      return;
    }
    if(target.closest('[data-mock-lang]')){
      const nextLang=currentLang()==='zh-CN'?'en-US':'zh-CN';
      const url=new URL(location.href);url.searchParams.set('lang',nextLang);url.searchParams.set('scenario',currentScenario);
      history.replaceState(null,'',url);
      terminal.dispose();
      terminal=mountTerminal(appRoot,{bridge:bridge??undefined,preview,deviceDebug:import.meta.env.VITE_DEVICE_DEBUG});
      renderDock();
      return;
    }
    if(target.closest('[data-mock-add]')){sampleBridge!.addOrder();return;}
    if(target.closest('[data-mock-progress]')){
      if(demoTimer){stopDemo();renderDock();return;}
      if(currentScenario!=='printing'){
        currentScenario='printing';
        sampleBridge!.setScenario('printing');
        const url=new URL(location.href);url.searchParams.set('scenario','printing');history.replaceState(null,'',url);
      }
      demoPct=10;
      sampleBridge!.setPrintProgress(demoPct);
      demoTimer=setInterval(()=>{demoPct=demoPct>=100?10:demoPct+10;sampleBridge!.setPrintProgress(demoPct);},700);
      renderDock();
      return;
    }
  });
  renderDock();
  document.body.append(dock);
  if(import.meta.hot)import.meta.hot.dispose(()=>{stopDemo();dock.remove();});
}

window.addEventListener('pagehide',event=>{if(!event.persisted)checkout?.dispose();});
if(import.meta.hot)import.meta.hot.dispose(()=>{checkout?.dispose();terminal.dispose();});
