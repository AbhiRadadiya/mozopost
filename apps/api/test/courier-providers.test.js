const assert = require('node:assert/strict');
const test = require('node:test');

const { CourierFactory } = require('../dist/couriers/core/CourierFactory');
const { CourierAdapter } = require('../dist/couriers/adapter');
const { isCourierLive } = require('../dist/config/env');

test('Ekart and Xpressbees providers are registered', () => {
  assert.equal(CourierFactory.getProvider('ekart').providerCode, 'EKART');
  assert.equal(CourierFactory.getProvider('xpressbees').providerCode, 'XPRESSBEES');
});

test('base URLs alone do not enable live courier mode', () => {
  assert.equal(isCourierLive('ekart'), false);
  assert.equal(isCourierLive('xpressbees'), false);
  assert.equal(isCourierLive('delhivery'), false);
});

test('courier adapter retains mock booking without credentials', async () => {
  const booking = await new CourierAdapter('xpressbees').book({
    orderId: '00000000-0000-0000-0000-000000000001',
    mozopostOrderId: 'MZP-TEST-1',
    customer: { name: 'Test Customer', phone: '9876543210' },
    shipping_address: {
      address_line_1: '190 ABC Road',
      city: 'Mumbai',
      state: 'Maharashtra',
      postal_code: '400001',
    },
    originPincode: '122001',
    package: { weight: 0.5 },
    payment_mode: 'prepaid',
    cod_amount: 0,
    declared_value: 499,
  });

  assert.equal(booking.success, true);
  assert.equal(booking.mock, true);
  assert.match(booking.awbNumber, /^XPR\d{9}$/);
});
