declare module '@/popomo/terminal.js' {
  export function mountPopomo(host: HTMLElement, options?: {deviceDebug?:string;mock?:boolean}): {dispose():void};
}
