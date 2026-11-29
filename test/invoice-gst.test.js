var test = require('node:test');
var assert = require('node:assert/strict');

var pricing = require('../lib/pricing');
var invoice = require('../lib/invoice');
var reports = require('../lib/reports');

function orderFrom(items, coupon) {
  var totals = pricing.computeTotals(items, coupon || '');
  return {
    id: 1001,
    date: '2026-01-01',
    customer: 'Test Customer',
    items: items,
    coupon: coupon || '',
    subtotal: totals.subtotal,
    discount: totals.discount,
    tax: totals.tax,
    total: totals.total
  };
}

test('pricing uses the HSN slab and applies GST after the cart discount', function () {
  var items = [{
    id: 1,
    name: 'Rice',
    hsn: '1006',
    price: 600,
    qty: 1
  }];

  assert.deepEqual(pricing.computeTotals(items, 'WELCOME'), {
    subtotal: 600,
    discount: 30,
    taxable: 570,
    tax: 28.5,
    cgst: 14.25,
    sgst: 14.25,
    total: 598.5,
    lines: [{
      id: 1,
      name: 'Rice',
      hsn: '1006',
      gstPercent: 5,
      gross: 600,
      discount: 30,
      taxable: 570,
      tax: 28.5,
      net: 598.5
    }]
  });
});

test('invoice uses the HSN slab stored on the order line', function () {
  var order = orderFrom([{
    id: 1,
    name: 'Rice',
    hsn: '1006',
    price: 100,
    qty: 2
  }]);

  assert.deepEqual(invoice.computeInvoiceFigures(order), {
    subtotal: 200,
    discount: 0,
    tax: 10,
    cgst: 5,
    sgst: 5,
    total: 210,
    rows: [{
      name: 'Rice',
      sku: '-',
      hsn: '1006',
      qty: 2,
      price: 100,
      gstPercent: 5,
      line: 200,
      lineTax: 10
    }]
  });
});

test('invoice applies the same pre-tax coupon discount as the order ledger', function () {
  var order = orderFrom([{
    id: 2,
    name: 'Tea',
    hsn: '0902',
    price: 600,
    qty: 1
  }], 'WELCOME');

  var figures = invoice.computeInvoiceFigures(order);

  assert.equal(figures.discount, 30);
  assert.equal(figures.tax, 102.6);
  assert.equal(figures.total, 672.6);
});

test('reconciliation marks matching invoice and ledger figures as matched', function () {
  var order = orderFrom([{
    id: 2,
    name: 'Tea',
    hsn: '0902',
    price: 600,
    qty: 1
  }], 'WELCOME');

  var result = reports.getGstReconciliation({ orders: [order] });

  assert.equal(result.totalChecked, 1);
  assert.equal(result.mismatchCount, 0);
  assert.equal(result.totalDelta, 0);
  assert.deepEqual(result.rows[0], {
    orderId: 1001,
    date: '2026-01-01',
    customer: 'Test Customer',
    coupon: 'WELCOME',
    ledgerSubtotal: 600,
    ledgerDiscount: 30,
    ledgerTax: 102.6,
    ledgerTotal: 672.6,
    invoiceDiscount: 30,
    invoiceTax: 102.6,
    invoiceTotal: 672.6,
    delta: 0,
    matched: true
  });
});

test('rendered invoice shows the same HSN GST and total charged by the ledger', function () {
  var order = orderFrom([{
    id: 1,
    name: 'Rice',
    hsn: '1006',
    price: 100,
    qty: 2
  }]);

  var html = invoice.render(order);

  assert.match(html, /5%<\/td>/);
  assert.match(html, /₹10\.00<\/td>/);
  assert.match(html, /Invoice Total<\/td><td class="r">₹210\.00<\/td>/);
  assert.doesNotMatch(html, /Accountant Reconciliation Notice/);
});
