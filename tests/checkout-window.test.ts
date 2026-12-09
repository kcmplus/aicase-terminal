import test from 'node:test';
import assert from 'node:assert/strict';
import { kioskShopUrl } from '../src/checkout-window';

test('checkout starts model selection or account orders using the station URL', () => {
  const station='https://shop.example/?device_id=401&shop_id=146&lang=zh-CN#home';
  const design=new URL(kioskShopUrl(station,'design'));
  assert.equal(design.searchParams.get('device_id'),'401');
  assert.equal(design.searchParams.get('shop_id'),'146');
  assert.equal(design.searchParams.get('lang'),'zh-CN');
  assert.equal(design.searchParams.get('screen'),'kiosk');
  assert.equal(design.hash,'#choose?step=model&source=photo');
  assert.equal(new URL(kioskShopUrl(station,'orders')).hash,'#orders');
  for (const address of ['http://shop.example/','https://u:p@shop.example/','file:///tmp/shop.html']) {
    assert.throws(()=>kioskShopUrl(address,'design'));
  }
});
