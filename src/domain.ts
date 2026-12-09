import {orderQueue,readOrderQueue,type QueueOrder} from './queue';
export type Language='zh-CN'|'en-US';
export type ConnectionState='unknown'|'disconnected'|'connecting'|'connected'|'online';
export type DeviceStates=Record<'printer'|'gripper'|'netproxy',ConnectionState>;
export const emptyDeviceStates=():DeviceStates=>({printer:'unknown',gripper:'unknown',netproxy:'unknown'});
export const printStages=['grabbing','printing','delivering'] as const;
export type PrintStage=typeof printStages[number];
type StageProgress=Partial<Record<PrintStage,number>>;
const percentage=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=100;

export type Snapshot={
  deviceId:string;shopId:string;storefront:string;name:string;number:string;
  contact:string;locked:boolean;showEntry:boolean;
  devices:DeviceStates;
  modelCount:number;stockCount:number;stockAvailable:boolean;printStatus:string|null;progress:number|null;
  printAvailable:boolean;progressAvailable:boolean;stageProgress:StageProgress;
  orders:QueueOrder[];ordersAvailable:boolean;ordersTotal:number;ordersRejected:number;currentOrder:QueueOrder|null;
};
export type Command='get_machine_info'|'get_setting_options'|'get_setting_option_config'|'get_stock_list'|'get_print_order'|'get_print_progress'|'get_order_list'|'ui_inited';
export interface Bridge{invoke(command:Command):Promise<unknown>;listen(event:string,callback:(payload?:unknown)=>void):Promise<()=>void>;}
export const events=['loading_finished','machine_info_changed','device_state_changed','setting_options_changed','setting_configs_changed','setting_lock_changed','stock_info_changed','product_info_changed','order_created','order_info_changed','order_pay_failed','order_print_started','order_print_finished','order_print_status','order_print_progress','print_warning'] as const;
const states=new Set(['disconnected','connecting','connected','online']);
/** Accept a DeviceItem update or a map of DeviceItems; ignore unrelated/invalid fields. */
export function deviceStateUpdate(payload:unknown):Partial<DeviceStates>{
  const update:Partial<DeviceStates>={};
  if(!payload||typeof payload!=='object'||Array.isArray(payload))return update;
  const data=payload as Record<string,unknown>;
  for(const key of ['printer','gripper','netproxy'] as const){
    const value=data.dtype===key?data:data[key];
    if(!value||typeof value!=='object'||Array.isArray(value))continue;
    const item=value as Record<string,unknown>;
    if(item.dtype===key&&typeof item.state==='string'&&states.has(item.state))update[key]=item.state as ConnectionState;
  }
  return update;
}
const printStates=new Set(['idle','grabbing','grab_success','grab_failed','printing','print_success','print_failed','delivering','deliver_success','deliver_failed']);
function record(value:unknown):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))throw Error('invalid-data');return value as Record<string,unknown>;}
function text(value:unknown,max=160):string{if(typeof value!=='string'||value.length>max)throw Error('invalid-data');return value;}
function id(value:unknown):string{const s=text(value,40);if(!/^\d+$/.test(s))throw Error('invalid-identity');return s;}
function bool(value:unknown):boolean{if(typeof value!=='boolean')throw Error('invalid-data');return value;}
function count(value:unknown):number{if(typeof value!=='number'||!Number.isSafeInteger(value)||value<0)throw Error('invalid-data');return value;}
export function snapshot(raw:Record<string,unknown>):Snapshot{
  const machine=record(raw.machine),options=record(raw.options),features=record(raw.features);
  const deviceId=id(machine.device_id),shopId=id(machine.shop_id);
  if(id(options.device_id)!==deviceId)throw Error('identity-changed');
  const devices=emptyDeviceStates();
  let stockCount=0,stockAvailable=true;const models=new Set<string>(),slots=new Set<number>();
  try{
    if(!Array.isArray(raw.stock)||raw.stock.length>10000)throw Error('invalid-data');
    for(const value of raw.stock){const row=record(value),slot=count(row.slot),quantity=count(row.count),disabled=bool(row.disabled),model=text(row.model_id,100);if(slots.has(slot))throw Error('invalid-data');slots.add(slot);if(!disabled&&quantity>0){if(!model)throw Error('invalid-data');stockCount+=quantity;models.add(model);}}
  }catch{stockAvailable=false;stockCount=0;models.clear();}
  let printStatus:string|null=null,progress:number|null=null,currentOrder:QueueOrder|null=null;
  let printAvailable=true,progressAvailable=true;
  const stageProgress:StageProgress={};
  try{if(raw.order!==null){const order=record(raw.order);try{currentOrder=orderQueue([order])[0];}catch{/* Preserve usable print state without an order ID. */}const state=text(order.print_status);if(!printStates.has(state))throw Error('invalid-data');printStatus=state;}}
  catch{printAvailable=false;}
  try{
    if(raw.progress!==null){
      const data=record(raw.progress);
      if(printStatus!==null){
        for(const stage of printStages){
          const value=data[stage];
          if(percentage(value))stageProgress[stage]=Math.round(value);
        }
      }
      if(!percentage(data.progress))throw Error('invalid-data');
      if(printStatus!==null)progress=Math.round(data.progress);
    }
  }
  catch{progressAvailable=false;}
  // Discard setting passwords, payment amounts and print originals; retain effect previews only.
  const list=readOrderQueue(raw.orders);
  return {deviceId,shopId,storefront:text(machine.h5_base_url,2048),name:text(options.device_name),number:text(options.device_num),contact:bool(machine.is_show_contact_tel)?text(machine.contact_tel,80):'',locked:bool(options.is_lock),showEntry:bool(features.show_h5_entry),devices,modelCount:models.size,stockCount,stockAvailable,printStatus,progress,printAvailable,progressAvailable,stageProgress,orders:list.orders,ordersAvailable:list.available,ordersTotal:list.total,ordersRejected:list.rejected,currentOrder};
}
export function designUrl(data:Pick<Snapshot,'storefront'|'deviceId'|'shopId'>,language:Language):string{
  id(data.deviceId);id(data.shopId);
  let url:URL;try{url=new URL(data.storefront);}catch{throw Error('invalid-url');}
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.hostname==='localhost'||url.hostname.endsWith('.localhost')||url.hostname==='[::1]'||/^127\./.test(url.hostname)||url.hostname==='0.0.0.0')throw Error('invalid-url');
  url.search=new URLSearchParams({device_id:data.deviceId,shop_id:data.shopId,lang:language}).toString();url.hash='home';return url.href;
}
export function unavailable(data:Snapshot):string|null{
  if(data.locked||!data.showEntry)return 'paused';
  // Hardware readiness is shown separately. Scanning only opens the mobile site.
  return null;
}
