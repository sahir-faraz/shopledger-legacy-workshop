var test = require('node:test');
var assert = require('node:assert/strict');
var pricing = require('../lib/pricing');
var invoice = require('../lib/invoice');
var reports = require('../lib/reports');

test('invoice matches the totals and GST used when billing the customer', function () {
  var items = [{ id: 1, name: 'Rice', hsn: '1006', price: 100, qty: 1 }];
  var billed = pricing.computeTotals(items, 'WELCOME');
  var invoiced = invoice.computeInvoiceFigures({ items: items, coupon: 'WELCOME' });

  assert.equal(invoiced.discount, billed.discount);
  assert.equal(invoiced.tax, billed.tax);
  assert.equal(invoiced.total, billed.total);
});

test('invoice uses billed flat coupon, GST, and total', function () {
  var items = [{ id: 1, name: 'Rice', hsn: '1006', price: 400, qty: 1 }];
  var billed = pricing.computeTotals(items, 'FLAT50');
  var invoiced = invoice.computeInvoiceFigures({ items: items, coupon: 'FLAT50' });

  assert.deepEqual(
    { subtotal: billed.subtotal, discount: billed.discount, tax: billed.tax, total: billed.total },
    { subtotal: 400, discount: 50, tax: 17.5, total: 367.5 }
  );
  assert.deepEqual(
    { subtotal: invoiced.subtotal, discount: invoiced.discount, tax: invoiced.tax, total: invoiced.total },
    { subtotal: billed.subtotal, discount: billed.discount, tax: billed.tax, total: billed.total }
  );
});

test('invoice resolves HSN GST slab when line has no explicit gstRate', function () {
  var item = { id: 1, name: 'Rice', hsn: '1006', price: 100, qty: 1 };

  assert.equal(pricing.computeTotals([item], '').tax, 5);
  assert.equal(invoice.computeInvoiceFigures({ items: [item] }).tax, 5);
  assert.equal(invoice.computeInvoiceFigures({ items: [item] }).rows[0].gstPercent, 5);
});

test('invoice follows billing rate interpretation for decimal gstRate values', function () {
  var item = { id: 1, name: 'Item', hsn: '1006', gstRate: 0.05, price: 100, qty: 1 };

  assert.equal(pricing.computeTotals([item], '').tax, 5);
  assert.equal(invoice.computeInvoiceFigures({ items: [item] }).tax, 5);
  assert.equal(invoice.computeInvoiceFigures({ items: [item] }).rows[0].gstPercent, 5);
});

test('invoice uses the same per-line tax rounding as billing', function () {
  var items = [
    { id: 1, name: 'A', hsn: '1006', gstRate: 5, price: 0.1, qty: 1 },
    { id: 2, name: 'B', hsn: '1006', gstRate: 5, price: 0.1, qty: 1 },
    { id: 3, name: 'C', hsn: '1006', gstRate: 5, price: 0.1, qty: 1 }
  ];

  assert.equal(pricing.computeTotals(items, '').tax, 0.03);
  assert.equal(invoice.computeInvoiceFigures({ items: items }).tax, 0.03);
});

test('invoice uses the same CGST and SGST rounding split as billing', function () {
  var result = invoice.computeInvoiceFigures({
    items: [{ name: 'Item', gstRate: 5, price: 0.1, qty: 1 }]
  });

  assert.deepEqual({ tax: result.tax, cgst: result.cgst, sgst: result.sgst }, {
    tax: 0.01,
    cgst: 0.01,
    sgst: 0
  });
});

test('invoice shows billed total and omits mismatch warning when ledger agrees', function () {
  var html = invoice.render({
    id: 42,
    date: '2026-01-02',
    customer: 'Test Customer',
    items: [{ name: 'Rice', hsn: '1006', price: 100, qty: 1 }],
    subtotal: 100,
    discount: 0,
    tax: 5,
    total: 105
  });

  assert.match(html, /Invoice Total<\/td><td class="r">₹105\.00/);
  assert.doesNotMatch(html, /Accountant Reconciliation Notice/);
});

test('GST reconciliation excludes cancelled orders and reports total deltas', function () {
  var db = {
    orders: [
      {
        id: 1, date: '2026-01-01', status: 'completed', subtotal: 100,
        discount: 0, tax: 7, total: 110, items: [{ name: 'Rice', hsn: '1006', price: 100, qty: 1 }]
      },
      {
        id: 2, date: '2026-01-02', status: 'cancelled', subtotal: 100,
        discount: 0, tax: 5, total: 105, items: [{ name: 'Rice', hsn: '1006', price: 100, qty: 1 }]
      }
    ]
  };
  var result = reports.getGstReconciliation(db);

  assert.equal(result.totalChecked, 1);
  assert.equal(result.mismatchCount, 1);
  assert.equal(result.totalDelta, 5);
  assert.equal(result.rows[0].delta, -5);
  assert.deepEqual(result.rows.map(function (row) { return row.orderId; }), [1]);
});
