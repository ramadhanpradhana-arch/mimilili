'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../pos-core');

const comboFixture = {
  id: 'C01',
  name: 'Chicken Rice Combo',
  price: 30000,
  category: 'Combo',
  groups: [
    {
      id: 'main', name: 'Makanan', type: 'required', min: 1, max: 1,
      options: [{ id: 'M01', name: 'Chicken Rice Karaage', qty: 1 }]
    },
    {
      id: 'drink', name: 'Pilih minuman', type: 'choice', min: 1, max: 1,
      options: [
        { id: 'M07', name: 'Peach tea jelly', qty: 1 },
        { id: 'M08', name: 'Strawberry tea jelly', qty: 1 },
        { id: 'M18', name: 'Milk Chocolate', qty: 1 }
      ]
    }
  ]
};

test('combo selection requires exactly one valid drink', () => {
  assert.equal(core.validateComboSelections(comboFixture, {}).valid, false);
  assert.equal(core.validateComboSelections(comboFixture, { drink: ['M08'] }).valid, true);
  assert.equal(core.validateComboSelections(comboFixture, { drink: ['M08', 'M18'] }).valid, false);
  assert.equal(core.validateComboSelections(comboFixture, { drink: ['M99'] }).valid, false);
});

test('combo cart key is stable across group and option order', () => {
  assert.equal(
    core.comboCartKey('C01', { sauce: ['M02', 'M01'], drink: ['M08'] }),
    core.comboCartKey('C01', { drink: ['M08'], sauce: ['M01', 'M02'] })
  );
  assert.equal(core.comboCartKey('C01', { drink: ['M08'] }), 'combo:C01:drink=M08');
});

test('cart merges identical lines but keeps different combo choices separate', () => {
  const original = [];
  const withMenu = core.addCartLine(original, { type: 'standalone', id: 'M07', qty: 1 });
  const withTwoMenus = core.addCartLine(withMenu, { type: 'standalone', id: 'M07', qty: 1 });
  const withStrawberry = core.addCartLine(withTwoMenus, {
    type: 'combo', comboId: 'C01', qty: 1, selections: { drink: ['M08'] }
  });
  const complete = core.addCartLine(withStrawberry, {
    type: 'combo', comboId: 'C01', qty: 1, selections: { drink: ['M18'] }
  });

  assert.deepEqual(original, []);
  assert.deepEqual(complete, [
    { key: 'menu:M07', type: 'standalone', id: 'M07', qty: 2 },
    {
      key: 'combo:C01:drink=M08', type: 'combo', comboId: 'C01', qty: 1,
      selections: { drink: ['M08'] }
    },
    {
      key: 'combo:C01:drink=M18', type: 'combo', comboId: 'C01', qty: 1,
      selections: { drink: ['M18'] }
    }
  ]);
});

test('cart quantity updates immutably and removes zero-quantity lines', () => {
  const cart = [
    { key: 'menu:M07', type: 'standalone', id: 'M07', qty: 2 },
    {
      key: 'combo:C01:drink=M08', type: 'combo', comboId: 'C01', qty: 1,
      selections: { drink: ['M08'] }
    }
  ];

  const reduced = core.changeCartLineQty(cart, 'menu:M07', -1);
  const removed = core.changeCartLineQty(reduced, 'combo:C01:drink=M08', -1);

  assert.equal(cart[0].qty, 2);
  assert.deepEqual(removed, [
    { key: 'menu:M07', type: 'standalone', id: 'M07', qty: 1 }
  ]);
});

test('resolved cart details expose required and selected combo components', () => {
  const menu = [
    { id: 'M01', name: 'Chicken Rice Karaage', price: 22000, category: 'Makanan' },
    { id: 'M07', name: 'Peach tea jelly', price: 10000, category: 'Minuman' },
    { id: 'M08', name: 'Strawberry tea jelly', price: 10000, category: 'Minuman' },
    { id: 'M18', name: 'Milk Chocolate', price: 10000, category: 'Minuman' }
  ];
  const cart = [
    { key: 'menu:M07', type: 'standalone', id: 'M07', qty: 2 },
    {
      key: 'combo:C01:drink=M08', type: 'combo', comboId: 'C01', qty: 1,
      selections: { drink: ['M08'] }
    }
  ];

  assert.deepEqual(core.resolveCartDetails(cart, menu, [comboFixture]), [
    {
      key: 'menu:M07', type: 'standalone', id: 'M07', name: 'Peach tea jelly',
      price: 10000, category: 'Minuman', qty: 2, subtotal: 20000
    },
    {
      key: 'combo:C01:drink=M08', type: 'combo', comboId: 'C01',
      name: 'Chicken Rice Combo', price: 30000, category: 'Combo', qty: 1,
      subtotal: 30000, selections: { drink: ['M08'] },
      components: [
        { id: 'M01', name: 'Chicken Rice Karaage', qty: 1 },
        { id: 'M08', name: 'Strawberry tea jelly', qty: 1 }
      ]
    }
  ]);
});

test('checkout payload contains only server-verifiable cart identifiers', () => {
  const items = [
    {
      key: 'menu:M07', type: 'standalone', id: 'M07', name: 'Peach tea jelly',
      price: 10000, category: 'Minuman', qty: 2, subtotal: 20000
    },
    {
      key: 'combo:C01:drink=M08', type: 'combo', comboId: 'C01',
      name: 'Chicken Rice Combo', price: 30000, category: 'Combo', qty: 1,
      subtotal: 30000, selections: { drink: ['M08'] }, components: []
    }
  ];

  assert.deepEqual(core.buildOrderPayload(items, 'QRIS', '', 50000), {
    payment: 'QRIS',
    debtNote: '',
    items: [
      { type: 'standalone', id: 'M07', qty: 2 },
      { type: 'combo', comboId: 'C01', qty: 1, selections: { drink: ['M08'] } }
    ]
  });
});

test('Hutang rejects a whitespace-only debt note', () => {
  assert.deepEqual(core.validateCheckout([{ id: 'M01', qty: 1 }], 'Hutang', '   '), {
    valid: false,
    message: 'Catatan hutang wajib diisi.'
  });
});

test('a non-empty cart with Cash is valid when received money covers the total', () => {
  assert.deepEqual(core.validateCheckout([{ id: 'M01', qty: 1 }], 'Cash', '', 24000, 24000), {
    valid: true,
    message: ''
  });
});

test('cash payment details cover empty, short, exact, and change amounts', () => {
  assert.deepEqual(core.cashPaymentDetails(24000, ''), {
    status: 'empty', received: 0, difference: 0, valid: false,
    message: 'Masukkan uang diterima.'
  });
  assert.deepEqual(core.cashPaymentDetails(24000, 20000), {
    status: 'short', received: 20000, difference: 4000, valid: false,
    message: 'Masih kurang Rp4.000'
  });
  assert.deepEqual(core.cashPaymentDetails(24000, 24000), {
    status: 'exact', received: 24000, difference: 0, valid: true,
    message: 'Uang pas'
  });
  assert.deepEqual(core.cashPaymentDetails(24000, 30000), {
    status: 'change', received: 30000, difference: 6000, valid: true,
    message: 'Kembalian Rp6.000'
  });
});

test('cash payment rejects zero, negative, fractional, and non-numeric values', () => {
  for (const value of [0, -1000, 24000.5, 'abc']) {
    assert.equal(core.cashPaymentDetails(24000, value).valid, false);
  }
});

test('Cash checkout requires sufficient received money', () => {
  const items = [{ id: 'M01', qty: 1 }];
  assert.equal(core.validateCheckout(items, 'Cash', '', 24000, '').valid, false);
  assert.equal(core.validateCheckout(items, 'Cash', '', 24000, 20000).valid, false);
  assert.equal(core.validateCheckout(items, 'Cash', '', 24000, 24000).valid, true);
  assert.equal(core.validateCheckout(items, 'Cash', '', 24000, 30000).valid, true);
});

test('non-Cash checkout ignores received money', () => {
  const items = [{ id: 'M01', qty: 1 }];
  assert.equal(core.validateCheckout(items, 'QRIS', '', 24000, '').valid, true);
  assert.equal(core.validateCheckout(items, 'Pintro', '', 24000, '').valid, true);
});

test('Hutang payload contains a trimmed debt note', () => {
  assert.deepEqual(core.buildOrderPayload([{ id: 'M01', qty: 2 }], 'Hutang', '  Budi - 7A  '), {
    payment: 'Hutang',
    debtNote: 'Budi - 7A',
    items: [{ type: 'standalone', id: 'M01', qty: 2 }]
  });
});

test('non-Hutang payload clears any stale debt note', () => {
  assert.deepEqual(core.buildOrderPayload([{ id: 'M01', qty: 1 }], 'Pintro', 'Budi - 7A'), {
    payment: 'Pintro',
    debtNote: '',
    items: [{ type: 'standalone', id: 'M01', qty: 1 }]
  });
});

test('QRIS remains valid without a debt note', () => {
  assert.deepEqual(core.buildOrderPayload([{ id: 'M01', qty: 1 }], 'QRIS', ''), {
    payment: 'QRIS',
    debtNote: '',
    items: [{ type: 'standalone', id: 'M01', qty: 1 }]
  });
});

test('checkout stays disabled for the whole in-flight request', () => {
  assert.equal(core.checkoutDisabled([{ id: 'M01', qty: 1 }], 'Hutang', 'Budi - 7A', true), true);
  assert.equal(core.checkoutDisabled([{ id: 'M01', qty: 1 }], 'Hutang', 'Budi - 7A', false), false);
});

test('Hutang is labeled unpaid and exposes its note', () => {
  assert.deepEqual(core.debtDetails({ payment: 'Hutang', debtNote: 'Budi <7A>' }), {
    isDebt: true,
    isUnpaid: true,
    isPaid: false,
    paymentLabel: 'Hutang · Belum lunas',
    statusLabel: 'Belum lunas',
    note: 'Budi <7A>',
    settledAt: ''
  });
});

test('legacy Hutang without debtStatus is treated as unpaid', () => {
  assert.deepEqual(core.debtDetails({
    payment: 'Hutang', debtNote: 'Budi - 7A', status: 'done'
  }), {
    isDebt: true,
    isUnpaid: true,
    isPaid: false,
    paymentLabel: 'Hutang · Belum lunas',
    statusLabel: 'Belum lunas',
    note: 'Budi - 7A',
    settledAt: ''
  });
});

test('paid Hutang exposes its settlement and cannot be settled again from UI', () => {
  const order = {
    payment: 'Hutang', debtNote: 'Budi - 7A', status: 'done', debtStatus: 'paid',
    debtSettledAt: '2026-08-04T10:15:00.000Z'
  };
  assert.deepEqual(core.debtDetails(order), {
    isDebt: true,
    isUnpaid: false,
    isPaid: true,
    paymentLabel: 'Hutang · Lunas',
    statusLabel: 'Lunas',
    note: 'Budi - 7A',
    settledAt: '2026-08-04T10:15:00.000Z'
  });
  assert.equal(core.canSettleDebt(order), false);
});

test('only active unpaid Hutang can enter settlement flow', () => {
  assert.equal(core.canSettleDebt({ payment: 'Hutang', status: 'waiting' }), true);
  assert.equal(core.canSettleDebt({ payment: 'Hutang', status: 'done', debtStatus: 'unpaid' }), true);
  assert.equal(core.canSettleDebt({ payment: 'Hutang', status: 'done', debtStatus: 'paid' }), false);
  assert.equal(core.canSettleDebt({ payment: 'Hutang', status: 'cancelled' }), false);
  assert.equal(core.canSettleDebt({ payment: 'Cash', status: 'done' }), false);
  assert.equal(core.canSettleDebt(null), false);
});

test('Cash has no debt label or note', () => {
  assert.deepEqual(core.debtDetails({ payment: 'Cash', debtNote: 'stale data' }), {
    isDebt: false,
    isUnpaid: false,
    isPaid: false,
    paymentLabel: 'Cash',
    statusLabel: '',
    note: '',
    settledAt: ''
  });
});

test('report metrics include Hutang in revenue and outstanding debt', () => {
  const orders = [
    { payment: 'Hutang', total: 20000, status: 'waiting', items: [{ qty: 2 }] },
    { payment: 'Cash', total: 10000, status: 'done', items: [{ qty: 1 }] },
    { payment: 'Hutang', total: 5000, status: 'cancelled', items: [{ qty: 1 }] }
  ];

  assert.deepEqual(core.calculateReportMetrics(orders), {
    revenue: 30000,
    orderCount: 2,
    itemCount: 3,
    average: 15000,
    debtTotal: 20000
  });
});

test('report metrics exclude combo children from sold-item count', () => {
  assert.deepEqual(core.calculateReportMetrics([{
    payment: 'Cash', total: 30000, totalHpp: 14117, status: 'done',
    items: [
      { type: 'combo_parent', qty: 1 },
      { type: 'combo_child', qty: 1 },
      { type: 'combo_child', qty: 1 }
    ]
  }]), {
    revenue: 30000,
    orderCount: 1,
    itemCount: 1,
    average: 30000,
    debtTotal: 0
  });
});

test('paid Hutang remains revenue but leaves outstanding debt', () => {
  const metrics = core.calculateReportMetrics([
    { payment: 'Hutang', debtStatus: 'unpaid', total: 20000, status: 'done', items: [{ qty: 2 }] },
    { payment: 'Hutang', debtStatus: 'paid', total: 15000, status: 'done', items: [{ qty: 1 }] },
    { payment: 'Cash', total: 10000, status: 'done', items: [{ qty: 1 }] }
  ]);

  assert.deepEqual(metrics, {
    revenue: 45000,
    orderCount: 3,
    itemCount: 4,
    average: 15000,
    debtTotal: 20000
  });
});

test('payment method summary counts transactions and totals for supported methods', () => {
  const orders = [
    { payment: 'Cash', status: 'done', total: 12000 },
    { payment: 'Cash', status: 'waiting', total: 8000 },
    { payment: 'QRIS', status: 'processing', total: 15000 },
    { payment: 'Pintro', status: 'done', total: 9000 }
  ];

  assert.deepEqual(core.calculatePaymentMethodSummary(orders), {
    Cash: { transactionCount: 2, totalAmount: 20000 },
    QRIS: { transactionCount: 1, totalAmount: 15000 },
    Pintro: { transactionCount: 1, totalAmount: 9000 }
  });
});

test('payment method summary excludes cancelled and unsupported methods', () => {
  const orders = [
    { payment: 'Cash', status: 'cancelled', total: 50000 },
    { payment: 'Hutang', status: 'done', total: 18000 },
    { payment: 'Transfer', status: 'done', total: 22000 }
  ];

  assert.deepEqual(core.calculatePaymentMethodSummary(orders), {
    Cash: { transactionCount: 0, totalAmount: 0 },
    QRIS: { transactionCount: 0, totalAmount: 0 },
    Pintro: { transactionCount: 0, totalAmount: 0 }
  });
});

test('payment method summary handles empty input and invalid totals safely', () => {
  assert.deepEqual(core.calculatePaymentMethodSummary(null), {
    Cash: { transactionCount: 0, totalAmount: 0 },
    QRIS: { transactionCount: 0, totalAmount: 0 },
    Pintro: { transactionCount: 0, totalAmount: 0 }
  });

  assert.deepEqual(core.calculatePaymentMethodSummary([
    { payment: 'QRIS', status: 'done', total: 'tidak valid' }
  ]).QRIS, { transactionCount: 1, totalAmount: 0 });
});

test('settlement payload trims and validates the transaction ID', () => {
  assert.deepEqual(core.buildDebtSettlementPayload(' TRX-1 '), { id: 'TRX-1' });
  assert.throws(() => core.buildDebtSettlementPayload('   '), /ID transaksi tidak valid/);
});

test('CSV rows include unpaid status and debt note only for Hutang', () => {
  const rows = core.buildCsvRows([
    {
      id: 'TRX-1', queue: 'A001', createdAt: '2026-08-02T10:00:00.000Z', payment: 'Hutang',
      debtNote: 'Budi - 7A', status: 'waiting', total: 20000,
      items: [{ name: 'Peach Tea', qty: 2 }]
    },
    {
      id: 'TRX-2', queue: 'A002', createdAt: '2026-08-02T10:05:00.000Z', payment: 'Pintro',
      debtNote: 'stale', status: 'done', total: 15000,
      items: [{ name: 'Ramen', qty: 1 }]
    }
  ], (value) => value, (value) => ({ waiting: 'Menunggu', done: 'Selesai' }[value]));

  assert.deepEqual(rows, [
    ['ID Transaksi', 'Nomor Antrean', 'Tanggal', 'Metode Bayar', 'Status Hutang', 'Catatan Hutang', 'Status Pesanan', 'Menu', 'Jenis Penjualan', 'Komponen Combo', 'Jumlah Item', 'Total', 'Total HPP', 'Alasan Pembatalan', 'Detail Pembatalan', 'Waktu Pembatalan', 'Waktu Pelunasan'],
    ['TRX-1', 'A001', '2026-08-02T10:00:00.000Z', 'Hutang', 'Belum lunas', 'Budi - 7A', 'Menunggu', '2x Peach Tea', 'standalone', '', 2, 20000, 0, '', '', '', ''],
    ['TRX-2', 'A002', '2026-08-02T10:05:00.000Z', 'Pintro', '', '', 'Selesai', '1x Ramen', 'standalone', '', 1, 15000, 0, '', '', '', '']
  ]);
});

test('combo reporting ranks parent revenue and exports selected child HPP', () => {
  const comboItem = {
    type: 'combo', id: 'C01', comboId: 'C01', name: 'Chicken Rice Combo',
    price: 30000, qty: 1, subtotal: 30000, hpp: 14117,
    components: [
      { type: 'combo_child', id: 'M01', name: 'Chicken Rice Karaage', qty: 1, subtotal: 0, hpp: 9558 },
      { type: 'combo_child', id: 'M08', name: 'Strawberry tea jelly', qty: 1, subtotal: 0, hpp: 4559 }
    ]
  };
  const orders = [{
    id: 'TRX-C1', queue: 'A010', createdAt: '2026-08-09T10:00:00.000Z',
    payment: 'Cash', status: 'done', total: 30000, totalHpp: 14117,
    items: [comboItem]
  }];

  assert.deepEqual(core.rankBestSellers(orders), [
    { id: 'C01', name: 'Chicken Rice Combo', qty: 1, revenue: 30000 }
  ]);
  const rows = core.buildCsvRows(orders, (value) => value, (value) => value);
  assert.equal(rows[1][7], '1x Chicken Rice Combo');
  assert.equal(rows[1][8], 'combo');
  assert.equal(rows[1][9], 'Chicken Rice Karaage + Strawberry tea jelly');
  assert.equal(rows[1][12], 14117);
});

test('CSV exports paid debt status and settlement time', () => {
  const rows = core.buildCsvRows([{
    id: 'TRX-1', queue: 'A001', createdAt: '2026-08-04T10:00:00.000Z',
    payment: 'Hutang', debtNote: 'Budi - 7A', debtStatus: 'paid',
    debtSettledAt: '2026-08-04T10:15:00.000Z', status: 'done', total: 20000,
    items: [{ name: 'Peach Tea', qty: 2 }]
  }], (value) => value, (value) => value);

  assert.equal(rows[0].at(-1), 'Waktu Pelunasan');
  assert.equal(rows[1][4], 'Lunas');
  assert.equal(rows[1].at(-1), '2026-08-04T10:15:00.000Z');
});

test('debt notes are escaped before HTML rendering', () => {
  assert.equal(core.escapeHtml('Budi <7A> & "teman"'), 'Budi &lt;7A&gt; &amp; &quot;teman&quot;');
});

test('formula-leading CSV values are neutralized without changing normal notes', () => {
  assert.equal(core.safeCsvCell('=HYPERLINK("https://example.com")'), '\'=HYPERLINK("https://example.com")');
  assert.equal(core.safeCsvCell('  +SUM(1,2)'), '\'  +SUM(1,2)');
  assert.equal(core.safeCsvCell('Budi - Kelas 7A'), 'Budi - Kelas 7A');
  assert.equal(core.safeCsvCell(20000), '20000');
});

test('predefined cancellation reasons are valid without detail', () => {
  assert.deepEqual(core.validateCancellation('Salah input', ''), { valid: true, message: '' });
  assert.deepEqual(core.validateCancellation('Pesanan tidak jadi', ''), { valid: true, message: '' });
});

test('Lainnya requires a non-whitespace cancellation detail', () => {
  assert.deepEqual(core.validateCancellation('Lainnya', '   '), {
    valid: false,
    message: 'Detail alasan pembatalan wajib diisi.'
  });
});

test('cancelled Hutang is no longer labeled as unpaid debt', () => {
  assert.deepEqual(core.debtDetails({
    payment: 'Hutang',
    debtNote: 'Budi - 7A',
    status: 'cancelled'
  }), {
    isDebt: false,
    isUnpaid: false,
    isPaid: false,
    paymentLabel: 'Hutang',
    statusLabel: '',
    note: '',
    settledAt: ''
  });
});

test('cancellation payload trims identifiers and free text', () => {
  assert.deepEqual(core.buildCancellationPayload(' TRX-1 ', 'Lainnya', '  Pembeli mengganti pesanan  '), {
    id: 'TRX-1',
    cancelReason: 'Lainnya',
    cancelDetail: 'Pembeli mengganti pesanan'
  });
});

test('cancellation details are exposed only for cancelled orders', () => {
  assert.deepEqual(core.cancellationDetails({
    status: 'cancelled',
    cancelReason: 'Salah input',
    cancelDetail: '',
    cancelledAt: '2026-08-03T10:02:00.000Z'
  }), {
    isCancelled: true,
    reason: 'Salah input',
    detail: '',
    cancelledAt: '2026-08-03T10:02:00.000Z'
  });
  assert.deepEqual(core.cancellationDetails({
    status: 'done',
    cancelReason: 'stale',
    cancelDetail: 'stale',
    cancelledAt: 'stale'
  }), {
    isCancelled: false,
    reason: '',
    detail: '',
    cancelledAt: ''
  });
});

test('CSV includes cancellation metadata without dropping cancelled rows', () => {
  const rows = core.buildCsvRows([{
    id: 'TRX-9',
    queue: 'A009',
    createdAt: '2026-08-03T10:00:00.000Z',
    payment: 'Cash',
    status: 'cancelled',
    total: 12000,
    items: [{ name: 'Ramen', qty: 1 }],
    cancelReason: 'Lainnya',
    cancelDetail: 'Pesanan duplikat',
    cancelledAt: '2026-08-03T10:02:00.000Z'
  }], (value) => value, (value) => value);

  assert.deepEqual(rows[0].slice(-4), [
    'Alasan Pembatalan', 'Detail Pembatalan', 'Waktu Pembatalan', 'Waktu Pelunasan'
  ]);
  assert.deepEqual(rows[1].slice(-4), [
    'Lainnya', 'Pesanan duplikat', '2026-08-03T10:02:00.000Z', ''
  ]);
});

test('only active POS statuses can enter the cancellation flow', () => {
  assert.equal(core.canCancelOrder({ status: 'waiting' }), true);
  assert.equal(core.canCancelOrder({ status: 'processing' }), true);
  assert.equal(core.canCancelOrder({ status: 'done' }), true);
  assert.equal(core.canCancelOrder({ status: 'cancelled' }), false);
  assert.equal(core.canCancelOrder({ status: 'archived' }), false);
  assert.equal(core.canCancelOrder(null), false);
});

test('best sellers include only sold items from active orders in stable rank order', () => {
  const orders = [
    {
      status: 'done',
      items: [
        { id: 'M02', name: 'Berry Tea', qty: 2, subtotal: 20000 },
        { id: 'M01', name: 'Apple Tea', qty: 2, subtotal: 22000 },
        { id: 'M03', name: 'Zero Tea', qty: 0, subtotal: 0 }
      ]
    },
    {
      status: 'cancelled',
      items: [{ id: 'M04', name: 'Cancelled Tea', qty: 9, subtotal: 90000 }]
    },
    {
      status: 'done',
      items: [{ id: 'M05', name: 'Archived Tea', qty: 1, subtotal: 10000 }]
    }
  ];

  assert.deepEqual(core.rankBestSellers(orders), [
    { id: 'M01', name: 'Apple Tea', qty: 2, revenue: 22000 },
    { id: 'M02', name: 'Berry Tea', qty: 2, revenue: 20000 },
    { id: 'M05', name: 'Archived Tea', qty: 1, revenue: 10000 }
  ]);
});

test('best seller view limits collapsed results and exposes all expanded results', () => {
  const products = Array.from({ length: 7 }, (_, index) => ({
    id: `M${index}`,
    name: `Menu ${index}`,
    qty: 7 - index,
    revenue: 1000
  }));

  assert.deepEqual(core.bestSellerView(products, false), {
    items: products.slice(0, 5),
    total: 7,
    canToggle: true
  });
  assert.deepEqual(core.bestSellerView(products, true), {
    items: products,
    total: 7,
    canToggle: true
  });
  assert.equal(core.bestSellerView(products.slice(0, 5), false).canToggle, false);
});
