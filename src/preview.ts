import type {Bridge,Command} from './domain';
export type Scenario='ready'|'queue'|'grabbing'|'printing'|'delivering'|'print_failed'|'offline'|'empty'|'locked'|'delivered'|'error';
export function fixture(scenario:Scenario='ready'):Record<string,unknown>{
  const activePrint=['grabbing','printing','delivering','print_failed','delivered'].includes(scenario);
  const printStatus=scenario==='delivered'?'deliver_success':scenario==='grabbing'?'grabbing':scenario==='printing'?'printing':scenario==='delivering'?'delivering':scenario==='print_failed'?'print_failed':'idle';
  const printProgress=scenario==='grabbing'?{progress:12,grabbing:36}:scenario==='printing'?{progress:46,printing:46}:scenario==='delivering'?{progress:86,delivering:48}:null;
  return {
  get_machine_info:{device_id:'401',shop_id:'146',h5_base_url:'https://aicase.chunpat.cc/',contact_person:'',contact_tel:'',is_show_contact_tel:false},
  get_setting_options:{device_id:'401',device_num:'WM-SJK-00179',device_name:'POPOMO',is_lock:scenario==='locked'},
  get_setting_option_config:{show_h5_entry:true},
  get_device_info:Object.fromEntries(['printer','gripper','netproxy'].map(dtype=>[dtype,{dtype,state:scenario==='offline'?'disconnected':'online'}])),
  get_stock_list:[{slot:1,count:scenario==='empty'?0:5,disabled:false,model_id:'iPhone 17'},{slot:2,count:scenario==='empty'?0:4,disabled:false,model_id:'iPhone 16'}],
  get_print_order:activePrint?{trade_no:'DEMO-ORDER-0001',business_number:'1793680000000100001',goods_id:82,model_id:'iPhone 17',effect_image:'/preview-images/ocean.webp',pay_status:'success',status:scenario==='delivered'?'success':'polling',print_status:printStatus}:null,
  get_print_progress:printProgress,
  get_order_list:['queue','grabbing','printing','delivering','print_failed','delivered'].includes(scenario)?[
    {trade_no:'DEMO-ORDER-0001',business_number:'1793680000000100001',goods_id:82,model_id:'iPhone 17',effect_image:'/preview-images/ocean.webp',pay_status:'success',print_status:activePrint?printStatus:'idle',status:scenario==='delivered'?'success':'polling'},
    {trade_no:'DEMO-ORDER-0002',business_number:'1793680000000100002',goods_id:83,model_id:'iPhone 16',effect_image:'/preview-images/cosmos.webp',pay_status:'idle',print_status:'idle',status:'none'},
    {trade_no:'DEMO-ORDER-0003',business_number:'1793680000000100003',goods_id:82,model_id:'iPhone 17',effect_image:'/preview-images/ocean.webp',pay_status:'success',print_status:'idle',status:'polling'},
    {trade_no:'DEMO-ORDER-0004',business_number:'1793680000000100004',goods_id:83,model_id:'iPhone 16 Pro',effect_image:'/preview-images/cosmos.webp',pay_status:'success',print_status:'idle',status:'polling'},
    {trade_no:'DEMO-ORDER-0005',business_number:'1793680000000100005',goods_id:82,model_id:'iPhone 17 Pro',effect_image:'/preview-images/cosmos.webp',pay_status:'success',print_status:'idle',status:'polling'},
    {trade_no:'DEMO-ORDER-0098',business_number:'1793680000000100098',goods_id:83,model_id:'iPhone 16',effect_image:'/preview-images/cosmos.webp',pay_status:'success',print_status:'deliver_success',status:'success'},
    ...(scenario==='queue'?[6,7,8].map(n=>({trade_no:`DEMO-ORDER-000${n}`,business_number:`179368000000010000${n}`,goods_id:82,model_id:'iPhone 17',effect_image:'/preview-images/ocean.webp',pay_status:'success',print_status:'idle',status:'polling'})):[])
  ]:[],
  ui_inited:null
};}
export function previewBridge():Bridge&{setScenario(value:Scenario):void;addOrder():void;confirmArrival(tradeNo:string):boolean;setPrintProgress(pct:number):void}{
  let scenario:Scenario='ready',counter=100,customProgress:number|null=null;const handlers=new Map<string,Set<(payload?:unknown)=>void>>();
  const pushDevices=()=>handlers.get('device_state_changed')?.forEach(fn=>fn(fixture(scenario).get_device_info));
  let extra:Array<Record<string,unknown>>=[];const confirmed=new Set<string>();
  const changed=()=>handlers.get('order_info_changed')?.forEach(fn=>fn());
  const rows=()=>[...fixture(scenario).get_order_list as Array<Record<string,unknown>>,...extra].map(row=>confirmed.has(String(row.trade_no))?{...row,pay_status:'success',status:'polling'}:row);
  return {
    async invoke(command:Command){
      if(scenario==='error')throw Error('preview-error');
      if(command==='ui_inited')pushDevices();
      if(command==='get_order_list')return rows();
      if(command==='get_print_progress'&&scenario==='printing'&&customProgress!==null)return {progress:customProgress,printing:customProgress};
      return fixture(scenario)[command];
    },
    async listen(event,callback){const listeners=handlers.get(event)||new Set();handlers.set(event,listeners);listeners.add(callback);return ()=>{listeners.delete(callback);};},
    setScenario(value){scenario=value;customProgress=null;extra=[];confirmed.clear();handlers.get('machine_info_changed')?.forEach(fn=>fn());pushDevices();},
    addOrder(){counter++;extra.push({trade_no:`DEMO-ORDER-${counter}`,business_number:`17936800000001${counter}`,goods_id:82,model_id:'iPhone 17',effect_image:'/preview-images/ocean.webp',pay_status:'idle',print_status:'idle',status:'none'});changed();},
    confirmArrival(tradeNo){const row=rows().find(row=>row.trade_no===tradeNo);if(!row||row.pay_status!=='idle'||row.print_status!=='idle'||!['none','polling'].includes(String(row.status)))return false;confirmed.add(tradeNo);changed();return true;},
    setPrintProgress(pct){customProgress=Math.max(0,Math.min(100,Math.round(pct)));handlers.get('order_print_progress')?.forEach(fn=>fn());}
  };
}
