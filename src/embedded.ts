import {mountTerminal} from './terminal';
import {isTauri} from '@tauri-apps/api/core';
import {createCheckoutWindow} from './checkout-window';
import css from './style.css?inline';

// Older hosts send debug: true for every dev session. Only accept the explicit Vite flag.
export function mountPopomo(host: HTMLElement,options:{deviceDebug?:string;mock?:boolean}={}) {
  const shadow=host.shadowRoot ?? host.attachShadow({mode:'open'});
  const style=document.createElement('style');
  style.textContent=':host{all:initial;display:block;line-height:normal;direction:ltr}'+css;
  const root=document.createElement('div');root.id='app';
  shadow.replaceChildren(style,root);
  const checkout=isTauri()&&!options.mock?createCheckoutWindow(()=>terminal.refresh()):undefined;
  const terminal=mountTerminal(root,{assetBase:import.meta.env.BASE_URL,deviceDebug:options.deviceDebug,checkout});
  return {dispose(){checkout?.dispose();terminal.dispose();shadow.replaceChildren();}};
}
