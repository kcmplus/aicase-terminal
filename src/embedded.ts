import {mountTerminal} from './terminal';
import {isTauri} from '@tauri-apps/api/core';
import {createCheckoutWindow} from './checkout-window';
import css from './style.css?inline';

/** Embed the terminal in the supplier shell without sharing page-wide CSS. */
export function mountPopomo(host: HTMLElement,options:{debug?:boolean;mock?:boolean}={}) {
  const shadow=host.shadowRoot ?? host.attachShadow({mode:'open'});
  const style=document.createElement('style');
  style.textContent=':host{all:initial;display:block;line-height:normal;direction:ltr}'+css.replace('html,body{',':host{');
  const root=document.createElement('div');root.id='app';
  shadow.replaceChildren(style,root);
  const checkout=isTauri()&&!options.mock?createCheckoutWindow(()=>terminal.refresh()):undefined;
  const terminal=mountTerminal(root,{assetBase:import.meta.env.BASE_URL,debug:options.debug,checkout});
  return {dispose(){checkout?.dispose();terminal.dispose();shadow.replaceChildren();}};
}
