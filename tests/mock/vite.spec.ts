import {test,expect} from '@playwright/test';

test('device logs require an explicit opt-in even in Vite development',async({page})=>{
  await page.goto('/?lang=en-US');
  await page.locator('[data-status-toggle]').click();
  await expect(page.locator('[data-device="printer"]')).toBeVisible();
  const toggle=page.locator('[data-debug-toggle]');
  const panel=page.locator('.debug-panel');
  await expect(panel).toHaveCount(0);
  if(process.env.VITE_DEVICE_DEBUG!=='1'){
    await expect(toggle).toHaveCount(0);
    await expect(page.locator('.device-status-orders')).toHaveCount(0);
    return;
  }
  await expect(toggle).not.toBeChecked();
  await toggle.check();
  await expect(panel).toContainText('get_machine_info');
  await toggle.uncheck();
  await expect(panel).toHaveCount(0);
});

test('Vite mock boots without injected host, supports scenarios and administration',async({page})=>{
  const errors:string[]=[];
  const remote:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(/VueRenderError|PromiseReject|Mock command not implemented/.test(message.text()))errors.push(message.text());});
  page.on('request',request=>{if(/^https?:/.test(request.url())&&!request.url().startsWith('http://127.0.0.1:4183/'))remote.push(request.url());});
  await page.goto('/?lang=en-US');
  await expect(page.locator('.popomo-terminal .qr')).toBeVisible();
  await page.locator('[data-mock-panel] summary').click();
  const originalQR=await page.locator('.qr').innerHTML();
  await page.getByLabel('扫码目标 device_id').fill('invalid');
  await page.getByRole('button',{name:'保存扫码目标'}).click();
  await expect(page.locator('[data-mock-status]')).toContainText('必须是');
  await page.getByLabel('扫码目标 device_id').fill('401');
  await page.getByLabel('扫码目标 shop_id').fill('146');
  await page.getByRole('button',{name:'保存扫码目标'}).click();
  await expect(page.locator('[data-mock-status]')).toContainText('扫码目标已保存');
  await expect(page.locator('.qr')).toBeVisible();
  await expect.poll(()=>page.locator('.qr').innerHTML()).not.toBe(originalQR);
  expect(await page.evaluate(async()=>(window as any).__TAURI_INTERNALS__.invoke('get_setting_options'))).toMatchObject({device_id:'401'});
  await page.getByLabel('Mock scenario').selectOption('printing');
  await expect(page.locator('.progress-number')).toContainText('46');
  await expect.poll(()=>page.locator('.order-preview-image').first().evaluate((image:HTMLImageElement)=>image.naturalWidth)).toBeGreaterThan(0);
  await page.getByLabel('Mock scenario').selectOption('offline');
  await expect(page.locator('.qr')).toBeVisible();
  await page.locator('[data-status-toggle]').click();
  for(const device of ['printer','gripper','netproxy'])await expect(page.locator(`[data-device="${device}"]`)).toContainText('Disconnected');
  await page.getByLabel('Mock scenario').selectOption('ready');
  await expect(page.locator('.qr')).toBeVisible();
  await page.getByRole('button',{name:'模拟新订单'}).click();
  await expect(page.locator('.arrival-notice')).toBeVisible();
  await page.locator('[data-mock-panel] summary').click();
  await page.keyboard.press('F8');
  for(const digit of '168168')await page.locator(`[data-skbtn="${digit}"]`).click();
  await page.locator('[data-skbtn="{confirm}"]').click();
  await expect(page.locator('.admin-shell')).toBeVisible();
  for(const tab of ['Payment Settings','Print Settings','Inventory','System']) {
    await page.locator('.admin-nav').getByText(tab,{exact:true}).click();
    await expect(page.locator('.admin-content')).toBeVisible();
    if(tab==='Payment Settings'||tab==='Print Settings') {
      await page.locator('.admin-content').getByRole('button',{name:'Save',exact:true}).first().click();
      await expect(page.locator('[data-mock-status]')).toContainText('模拟设置已保存');
    }
  }
  // Use the real account form, virtual keyboard and Save button.
  const account=page.locator('.system-module-card').filter({has:page.locator('.account-form')});
  await account.getByPlaceholder('Select or enter H5 URL').click();
  await page.locator('.keyboard-input').fill('https://example.invalid/changed');
  await page.locator('.keyboard-input').press('Enter');
  await account.getByRole('button',{name:'Save',exact:true}).click();
  await expect(page.locator('[data-mock-status]')).toContainText('已保存到当前浏览器');
  expect(await page.evaluate(async()=>(window as any).__TAURI_INTERNALS__.invoke('get_machine_info'))).toMatchObject({h5_base_url:'https://example.invalid/changed'});
  await page.evaluate(async()=>(window as any).__TAURI_INTERNALS__.invoke('update_slot_count_all',{count:3}));
  await page.locator('.admin-header button').click();
  await expect(page.locator('.qr')).toBeVisible();
  await page.keyboard.press('F8');
  for(const digit of '168168')await page.locator(`[data-skbtn="${digit}"]`).click();
  await page.locator('[data-skbtn="{confirm}"]').click();
  await expect(account.getByPlaceholder('Select or enter H5 URL')).toHaveValue('https://example.invalid/changed');
  await page.reload();
  await expect(page.locator('.qr')).toBeVisible();
  expect(await page.evaluate(async()=>(window as any).__TAURI_INTERNALS__.invoke('get_machine_info'))).toMatchObject({h5_base_url:'https://example.invalid/changed'});
  expect(await page.evaluate(async()=>(window as any).__TAURI_INTERNALS__.invoke('get_stock_list'))).toEqual(expect.arrayContaining([expect.objectContaining({count:3})]));
  const another=await page.context().newPage();
  await another.goto('/?lang=en-US');
  await expect(another.locator('.qr')).toBeVisible();
  expect(await another.evaluate(async()=>(window as any).__TAURI_INTERNALS__.invoke('get_machine_info'))).toMatchObject({device_id:'401',shop_id:'146',h5_base_url:'https://example.invalid/changed'});
  await another.close();
  // Reset removes only mock state, preserving unrelated browser settings.
  await page.evaluate(()=>localStorage.setItem('unrelated-setting','keep'));
  await page.locator('[data-mock-panel] summary').click();
  await page.getByRole('button',{name:'恢复默认模拟设置'}).click();
  await expect.poll(()=>page.evaluate(async()=>(window as any).__TAURI_INTERNALS__?.invoke('get_machine_info'))).toMatchObject({device_id:'789',shop_id:'351',h5_base_url:'https://example.invalid/mock'});
  expect(await page.evaluate(()=>localStorage.getItem('unrelated-setting'))).toBe('keep');
  expect(errors).toEqual([]);
  expect(remote).toEqual([]);
});

test('mock inputs, scenario and added orders survive refresh without a save click',async({page})=>{
  await page.goto('/?lang=en-US');
  await expect(page.locator('.qr')).toBeVisible();
  await page.locator('[data-mock-panel] summary').click();
  await page.getByLabel('扫码目标 device_id').fill('401');
  await page.getByLabel('扫码目标 shop_id').fill('146');
  await page.getByLabel('Mock scenario').selectOption('printing');
  await page.getByRole('button',{name:'模拟新订单'}).click();
  await page.reload();
  await expect(page.locator('.progress-number')).toContainText('46');
  await page.locator('[data-mock-panel] summary').click();
  await expect(page.getByLabel('扫码目标 device_id')).toHaveValue('401');
  await expect(page.getByLabel('扫码目标 shop_id')).toHaveValue('146');
  await expect(page.getByLabel('Mock scenario')).toHaveValue('printing');
  expect(await page.evaluate(async()=>(window as any).__TAURI_INTERNALS__.invoke('get_order_list'))).toEqual(expect.arrayContaining([expect.objectContaining({trade_no:'MOCK-ORDER-11'})]));
  await page.getByRole('button',{name:'模拟新订单'}).click();
  const another=await page.context().newPage();
  await another.goto('/?lang=en-US');
  await expect(another.locator('.progress-number')).toContainText('46');
  expect(await another.evaluate(async()=>(window as any).__TAURI_INTERNALS__.invoke('get_order_list'))).toEqual(expect.arrayContaining([expect.objectContaining({trade_no:'MOCK-ORDER-11'}),expect.objectContaining({trade_no:'MOCK-ORDER-12'})]));
  await another.close();
  await page.getByRole('button',{name:'恢复默认模拟设置'}).click();
  await expect(page.locator('.qr')).toBeVisible();
  await expect(page.locator('.progress-number')).toHaveCount(0);
  expect(await page.evaluate(async()=>(window as any).__TAURI_INTERNALS__.invoke('get_order_list'))).toHaveLength(2);
});

test('local mock defaults to real log orders and persists timeline while retaining admin settings',async({page})=>{
  await page.goto('/?lang=zh-CN');await expect(page.locator('.qr')).toBeVisible();
  await expect(page.locator('.order-counts')).toContainText('接口返回 2');
  expect(await page.evaluate(async()=>(window as any).__TAURI_INTERNALS__.invoke('get_order_list'))).toEqual(expect.arrayContaining([expect.objectContaining({trade_no:'WM2611071000245410',status:'success'}),expect.objectContaining({trade_no:'WM2611071024144428',status:'success'})]));
  await page.locator('[data-mock-panel] summary').click();await expect(page.getByLabel('Mock scenario')).toHaveValue('log');
  await page.getByLabel('日志时间节点').selectOption('0');await expect(page.locator('.order-counts')).toContainText('接口返回 0');
  await page.locator('[data-status-toggle]').click();
  await expect(page.locator('[data-device="netproxy"]')).toContainText('等待状态通知');
  await page.getByLabel('日志时间节点').selectOption('24');await expect(page.locator('.order-counts')).toContainText('接口返回 2');
  await page.locator('[data-status-toggle]').click();
  await expect(page.locator('[data-device="netproxy"]')).toContainText('已连接');
  await expect(page.locator('[data-device="printer"]')).toContainText('等待状态通知');
  await page.reload();await expect(page.locator('.order-counts')).toContainText('接口返回 2');
  await page.locator('[data-mock-panel] summary').click();await expect(page.getByLabel('日志时间节点')).toHaveValue('24');
  await page.getByLabel('Mock scenario').selectOption('offline');await page.locator('[data-status-toggle]').click();await expect(page.locator('[data-device="printer"]')).toContainText('离线');
  await page.getByLabel('Mock scenario').selectOption('log');await page.locator('[data-status-toggle]').click();await expect(page.locator('[data-device="printer"]')).toContainText('等待状态通知');
});

test('print scene follows the device stages and keeps the carriage running during progress updates',async({page})=>{
  await page.goto('/?lang=zh-CN');
  await page.locator('[data-mock-panel] summary').click();
  const scenario=page.getByLabel('Mock scenario');
  const process=page.locator('.print-process');
  const current=process.locator('[aria-current="step"]');
  const qr=page.locator('.qr');
  await scenario.selectOption('ready');
  await expect(page.locator('.idle-job')).toBeVisible();
  await expect(qr).toBeVisible();

  await scenario.selectOption('grabbing');
  await expect(process.getByRole('heading')).toHaveText('正在准备手机壳');
  await expect(current).toContainText('36%');
  await expect(process.locator('.progress-number')).toHaveText('12%');
  await expect(page.locator('.qr')).toBeVisible();
  await expect(page.getByRole('button',{name:/本机订单/})).toBeVisible();

  await scenario.selectOption('printing');
  await expect(process.getByRole('heading')).toHaveText('正在打印');
  await expect(current).toContainText('46%');
  const qrPosition=await qr.boundingBox();
  expect(qrPosition).not.toBeNull();
  const carriage=process.locator('.print-carriage');
  const animation=await carriage.evaluateHandle(el=>el.getAnimations()[0]);
  expect(await animation.evaluate(value=>value?.playState)).toBe('running');
  await page.getByRole('slider',{name:/模拟打印进度/}).fill('72');
  await expect(current).toContainText('72%');
  await expect(process.locator('.print-scene')).toHaveCSS('--print-reveal','72%');
  expect(await qr.boundingBox()).toEqual(qrPosition);
  expect(await carriage.evaluate((el,value)=>el.getAnimations()[0]===value,animation)).toBe(true);
  await animation.dispose();

  await scenario.selectOption('delivering');
  await expect(process.getByRole('heading')).toHaveText('正在出货');
  await expect(current).toContainText('48%');
  await expect(carriage).toBeHidden();
  await scenario.selectOption('delivered');
  await expect(process).toBeHidden();
  await expect(page.getByRole('heading',{name:'制作完成，请取走手机壳'})).toBeVisible();
  await expect(qr).toBeInViewport();

  await scenario.selectOption('print_failed');
  await expect(process.getByRole('heading')).toHaveText('打印异常，请联系工作人员');
  await expect(current).toHaveClass(/phase-failed/);
  await expect(qr).toBeInViewport();
  await expect(process.locator('progress')).toHaveCount(0);
  await expect(carriage).toBeHidden();

  await scenario.selectOption('ready');
  await expect(process).toBeHidden();
  await expect(page.locator('.qr')).toBeVisible();
});


test('ready poster supports language, live QR guidance, and the station order list', async ({page}) => {
  await page.goto('/?lang=en-US');
  const mock = page.locator('[data-mock-panel] summary');
  await mock.click();
  await page.getByLabel('Mock scenario').selectOption('ready');
  await mock.click();

  const poster = page.locator('[data-idle-poster="1"]');
  const qr = poster.locator('.qr path');
  await expect(poster.getByRole('button', {name: 'Tap to create your case'})).toBeVisible();
  await expect(poster.locator('.poster-art img')).toHaveCount(4);
  await expect.poll(() => poster.locator('.poster-art img').evaluateAll(images =>
    images.every(image => image instanceof HTMLImageElement && image.naturalWidth > 0),
  )).toBe(true);

  const englishQr = await qr.getAttribute('d');
  const chinese = poster.getByRole('button', {name: '中文'});
  await chinese.click();
  await expect(chinese).toHaveAttribute('aria-pressed', 'true');
  await expect(chinese).toBeFocused();
  await expect(qr).not.toHaveAttribute('d', englishQr!);

  const create = poster.getByRole('button', {name: '点击定制手机壳'});
  const chineseQr = (await qr.getAttribute('d'))!;
  await create.click();
  const guide = page.getByRole('dialog', {name: '扫码开始创作说明'});
  await expect(guide).toBeVisible();
  await expect(guide.locator('.guide-qr path')).toHaveAttribute('d', chineseQr);
  await page.keyboard.press('Escape');
  await expect(guide).toBeHidden();
  await expect(create).toBeFocused();

  await poster.getByRole('button', {name: /本机订单/}).click();
  await expect(page.getByRole('dialog', {name: '本机订单列表'})).toBeVisible();
});

