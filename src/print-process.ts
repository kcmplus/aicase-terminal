import {printStages,type PrintStage,type Snapshot} from './domain';
import type {QueueOrder} from './queue';

export function printProcessStage(status:string|null):PrintStage|null {
  switch(status){
    case 'grabbing': case 'grab_failed': return 'grabbing';
    case 'grab_success': case 'printing': case 'print_failed': return 'printing';
    case 'print_success': case 'delivering': case 'deliver_failed': return 'delivering';
    default: return null;
  }
}

export function createPrintProcess(
  host:HTMLElement,
  say:(en:string,zh:string)=>string,
  label:(status:string)=>string,
  preview:(order:QueueOrder)=>string,
  modelLabel:(order:QueueOrder)=>string,
){
  host.innerHTML=`<section class="work-panel print-process" aria-labelledby="print-process-title" hidden>
    <div class="work-visual print-scene" aria-hidden="true">
      <div class="print-case-aura"></div>
      <div class="print-machine">
        <div class="print-case-bed">
          <div class="print-artwork"></div>
          <div class="print-reveal"></div>
          <span class="fan-camera print-case-camera" aria-hidden="true"><i></i><i></i><i></i><b></b></span>
        </div>
        <div class="print-gripper"></div>
        <div class="print-carriage"><i></i></div>
        <div class="print-outlet"></div>
      </div>
      <p class="work-order print-case-badge"></p>
    </div>
    <div class="work-copy print-glass-card">
      <div class="print-card-top">
        <div class="print-card-heading">
          <p class="work-status work-status-highlight"><i aria-hidden="true"></i><span data-print-status-label></span></p>
          <h2 id="print-process-title" class="work-title"><span role="status"></span></h2>
          <p class="work-description"></p>
        </div>
      </div>
      <div class="print-total"></div>
      <ol class="print-phases"></ol>
    </div>
  </section>`;
  const section=host.querySelector<HTMLElement>('.print-process')!;
  const title=section.querySelector('.work-title [role="status"]')!;
  const description=section.querySelector('.work-description')!;
  const statusBadge=section.querySelector('.work-status')!;
  const statusLabel=section.querySelector('[data-print-status-label]')!;
  const orderCaption=section.querySelector('.work-order')!;
  const scene=section.querySelector<HTMLElement>('.print-scene')!;
  const artwork=section.querySelector<HTMLElement>('.print-artwork')!;
  const carriage=section.querySelector<HTMLElement>('.print-carriage')!;
  const total=section.querySelector<HTMLElement>('.print-total')!;
  const phases=section.querySelector<HTMLOListElement>('.print-phases')!;
  const fallback='<span class="print-case-outline"></span>';
  let previousOrder:string|undefined;
  let artworkMarkup='';

  return {
    update(data:Snapshot,stage:PrintStage){
      const status=data.printStatus!;
      const failed=status.endsWith('_failed');
      const order=data.currentOrder;
      const currentIndex=printStages.indexOf(stage);
      if(previousOrder!==order?.tradeNo){
        for(const animation of carriage.getAnimations())animation.currentTime=0;
        previousOrder=order?.tradeNo;
      }
      section.hidden=false;
      section.classList.toggle('print-process-failed',failed);
      statusBadge.classList.toggle('work-status-warning',failed);
      statusLabel.textContent=failed?say('Needs assistance','需要协助'):say('In progress','制作中');
      description.textContent=failed?say('Contact staff for help with this order.','请联系现场工作人员处理这笔订单。'):say('Your case is being made. Please wait nearby.','手机壳制作中，请在设备旁等候。');
      const heading=label(status);
      if(title.textContent!==heading)title.textContent=heading;
const esc=(value:unknown)=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
      orderCaption.innerHTML=order
        ? `<span>${say('Order ending','订单尾号')} <strong>${esc(order.tradeNo.slice(-6))}</strong></span><span>${modelLabel(order)}</span>`
        : '';
      const nextArtwork=order?preview(order):fallback;
      if(artworkMarkup!==nextArtwork){
        artwork.innerHTML=nextArtwork;
        artworkMarkup=nextArtwork;
      }
      scene.dataset.stage=stage;
      scene.dataset.status=status;
      const printing=data.stageProgress.printing;
      scene.classList.toggle('has-print-progress',status==='printing'&&printing!==undefined);
      if(printing!==undefined)scene.style.setProperty('--print-reveal',`${printing}%`);
      else scene.style.removeProperty('--print-reveal');
      const progress=data.progress;
      const overallLabel=say('Overall progress','整体进度');
      const existingTrack=total.querySelector<HTMLElement>('.progress-fill');
      const existingBar=total.querySelector<HTMLProgressElement>('progress');
      const existingNum=total.querySelector<HTMLElement>('.progress-number');
      const existingLabel=total.querySelector<HTMLElement>('[data-progress-label]');
      if(progress===null){
        const indeterminate=total.querySelector<HTMLElement>('.progress-indeterminate');
        const syncing=total.querySelector<HTMLElement>('.progress-syncing');
        if(indeterminate&&existingLabel&&syncing){
          existingLabel.textContent=overallLabel;
          syncing.textContent=say('Syncing progress…','进度同步中…');
          indeterminate.setAttribute('aria-label',overallLabel);
        }else{
          total.innerHTML=`<div class="progress-heading"><span data-progress-label>${overallLabel}</span><span class="progress-syncing">${say('Syncing progress…','进度同步中…')}</span></div><div class="progress-indeterminate" role="progressbar" aria-label="${overallLabel}"><span class="progress-indeterminate-bar"></span></div>`;
        }
      }else if(existingBar&&existingNum&&existingTrack){
        if(existingLabel)existingLabel.textContent=overallLabel;
        existingBar.setAttribute('aria-label',overallLabel);
        existingBar.value=progress;
        existingTrack.style.width=`${progress}%`;
        existingNum.innerHTML=`${progress}<small>%</small>`;
      }else{
        total.innerHTML=`<div class="progress-heading"><span data-progress-label>${overallLabel}</span><strong class="progress-number">${progress}<small>%</small></strong></div><div class="progress-track" aria-hidden="true"><span class="progress-fill" style="width:${progress}%"></span></div><progress class="sr-only-progress" max="100" value="${progress}" aria-label="${overallLabel}"></progress>`;
      }
      const names=[say('Prepare case','准备手机壳'),say('Print design','打印图案'),say('Dispense','出货')];
      const nextPhases=printStages.map((step,index)=>{
        const active=index===currentIndex;
        const done=index<currentIndex;
        const percent=active?data.stageProgress[step]:undefined;
        return `<li class="${done?'phase-done':active?(failed?'phase-active phase-failed':'phase-active'):'phase-pending'}"${active?' aria-current="step"':''}><b aria-hidden="true">${done?'✓':index+1}</b><span class="phase-name">${names[index]}</span>${percent===undefined?'':`<small class="phase-pct">${percent}%</small>`}</li>`;
      }).join('');
      if(phases.innerHTML!==nextPhases)phases.innerHTML=nextPhases;
    },
    clear(){
      if(section.hidden)return;
      section.hidden=true;
      artwork.replaceChildren();
      artworkMarkup='';
      previousOrder=undefined;
    },
  };
}
