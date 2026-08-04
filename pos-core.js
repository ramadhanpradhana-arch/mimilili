'use strict';

(function attachCore(root, factory) {
  const core = factory();
  if (typeof module === 'object' && module.exports) module.exports = core;
  else root.MimililiCore = core;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createCore() {
  const CANCELLATION_REASONS = ['Salah input', 'Pesanan tidak jadi', 'Lainnya'];
  const CANCELLABLE_STATUSES = ['waiting', 'processing', 'done'];

  function normalizeDebtNote(payment, debtNote) {
    return payment === 'Hutang' ? String(debtNote || '').trim().slice(0, 250) : '';
  }

  function formatRupiahNumber(value) {
    return `Rp${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(value)}`;
  }

  function cashPaymentDetails(total, received) {
    const normalizedTotal = Number(total);
    const raw = String(received == null ? '' : received).trim();
    const amount = Number(raw);
    if (!raw || !Number.isFinite(amount) || !Number.isInteger(amount) || amount <= 0 || !Number.isFinite(normalizedTotal) || normalizedTotal < 0) {
      return { status: 'empty', received: 0, difference: 0, valid: false, message: 'Masukkan uang diterima.' };
    }
    const delta = amount - normalizedTotal;
    if (delta < 0) {
      const shortage = Math.abs(delta);
      return { status: 'short', received: amount, difference: shortage, valid: false, message: `Masih kurang ${formatRupiahNumber(shortage)}` };
    }
    if (delta === 0) {
      return { status: 'exact', received: amount, difference: 0, valid: true, message: 'Uang pas' };
    }
    return { status: 'change', received: amount, difference: delta, valid: true, message: `Kembalian ${formatRupiahNumber(delta)}` };
  }

  function validateCheckout(items, payment, debtNote, total, cashReceived) {
    if (!Array.isArray(items) || !items.length) {
      return { valid: false, message: 'Pesanan masih kosong.' };
    }
    if (payment === 'Hutang' && !normalizeDebtNote(payment, debtNote)) {
      return { valid: false, message: 'Catatan hutang wajib diisi.' };
    }
    if (payment === 'Cash') {
      const cash = cashPaymentDetails(total, cashReceived);
      if (!cash.valid) return { valid: false, message: cash.message };
    }
    return { valid: true, message: '' };
  }

  function buildOrderPayload(items, payment, debtNote, total, cashReceived) {
    const validation = validateCheckout(items, payment, debtNote, total, cashReceived);
    if (!validation.valid) throw new Error(validation.message);
    return {
      payment,
      debtNote: normalizeDebtNote(payment, debtNote),
      items: items.map((item) => ({ id: item.id, qty: item.qty }))
    };
  }

  function checkoutDisabled(items, payment, debtNote, checkoutInProgress, total, cashReceived) {
    return Boolean(checkoutInProgress) || !validateCheckout(items, payment, debtNote, total, cashReceived).valid;
  }

  function debtDetails(order) {
    const isDebt = Boolean(order && order.payment === 'Hutang' && order.status !== 'cancelled');
    const isPaid = Boolean(isDebt && order.debtStatus === 'paid');
    const isUnpaid = Boolean(isDebt && !isPaid);
    return {
      isDebt,
      isUnpaid,
      isPaid,
      paymentLabel: isPaid ? 'Hutang · Lunas' : isUnpaid ? 'Hutang · Belum lunas' : String((order && order.payment) || ''),
      statusLabel: isPaid ? 'Lunas' : isUnpaid ? 'Belum lunas' : '',
      note: isDebt ? String(order.debtNote || '') : '',
      settledAt: isPaid ? String(order.debtSettledAt || '') : ''
    };
  }

  function canSettleDebt(order) {
    return debtDetails(order).isUnpaid;
  }

  function buildDebtSettlementPayload(id) {
    const normalizedId = String(id || '').trim();
    if (!normalizedId) throw new Error('ID transaksi tidak valid.');
    return { id: normalizedId };
  }

  function calculateReportMetrics(orders) {
    const activeOrders = (Array.isArray(orders) ? orders : []).filter((order) => order.status !== 'cancelled');
    const revenue = activeOrders.reduce((sum, order) => sum + Number(order.total || 0), 0);
    const itemCount = activeOrders.reduce((sum, order) => {
      const items = Array.isArray(order.items) ? order.items : [];
      return sum + items.reduce((inner, item) => inner + Number(item.qty || 0), 0);
    }, 0);
    const debtTotal = activeOrders
      .filter((order) => debtDetails(order).isUnpaid)
      .reduce((sum, order) => sum + Number(order.total || 0), 0);
    return {
      revenue,
      orderCount: activeOrders.length,
      itemCount,
      average: activeOrders.length ? revenue / activeOrders.length : 0,
      debtTotal
    };
  }

  function calculatePaymentMethodSummary(orders) {
    const summary = {
      Cash: { transactionCount: 0, totalAmount: 0 },
      QRIS: { transactionCount: 0, totalAmount: 0 },
      Pintro: { transactionCount: 0, totalAmount: 0 }
    };

    (Array.isArray(orders) ? orders : [])
      .filter((order) => order && order.status !== 'cancelled' && Object.hasOwn(summary, order.payment))
      .forEach((order) => {
        const method = summary[order.payment];
        const total = Number(order.total);
        method.transactionCount += 1;
        method.totalAmount += Number.isFinite(total) ? total : 0;
      });

    return summary;
  }

  function rankBestSellers(orders) {
    const products = new Map();
    (Array.isArray(orders) ? orders : [])
      .filter((order) => order.status !== 'cancelled')
      .forEach((order) => (Array.isArray(order.items) ? order.items : []).forEach((item) => {
        const id = String(item.id || item.name || '');
        if (!products.has(id)) {
          products.set(id, { id, name: String(item.name || ''), qty: 0, revenue: 0 });
        }
        const product = products.get(id);
        product.qty += Number(item.qty || 0);
        product.revenue += Number(item.subtotal || 0);
      }));
    return [...products.values()]
      .filter((product) => product.qty > 0)
      .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue || a.name.localeCompare(b.name, 'id'));
  }

  function bestSellerView(products, expanded, limit = 5) {
    const ranked = Array.isArray(products) ? products : [];
    return {
      items: expanded ? ranked : ranked.slice(0, limit),
      total: ranked.length,
      canToggle: ranked.length > limit
    };
  }

  function buildCsvRows(orders, formatDate, statusLabel) {
    const rows = [[
      'ID Transaksi', 'Nomor Antrean', 'Tanggal', 'Metode Bayar', 'Status Hutang',
      'Catatan Hutang', 'Status Pesanan', 'Menu', 'Jumlah Item', 'Total',
      'Alasan Pembatalan', 'Detail Pembatalan', 'Waktu Pembatalan', 'Waktu Pelunasan'
    ]];
    (Array.isArray(orders) ? orders : []).forEach((order) => {
      const debt = debtDetails(order);
      const cancellation = cancellationDetails(order);
      const items = Array.isArray(order.items) ? order.items : [];
      rows.push([
        order.id,
        order.queue,
        formatDate(order.createdAt),
        order.payment,
        debt.statusLabel,
        debt.note,
        statusLabel(order.status),
        items.map((item) => `${item.qty}x ${item.name}`).join(' | '),
        items.reduce((sum, item) => sum + Number(item.qty || 0), 0),
        order.total,
        cancellation.reason,
        cancellation.detail,
        cancellation.cancelledAt,
        debt.settledAt
      ]);
    });
    return rows;
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  function safeCsvCell(value) {
    const text = String(value == null ? '' : value);
    return /^\s*[=+\-@]/.test(text) ? `'${text}` : text;
  }

  function validateCancellation(reason, detail) {
    const normalizedReason = String(reason || '').trim();
    const normalizedDetail = String(detail || '').trim().slice(0, 250);
    if (!CANCELLATION_REASONS.includes(normalizedReason)) {
      return { valid: false, message: 'Pilih alasan pembatalan.' };
    }
    if (normalizedReason === 'Lainnya' && !normalizedDetail) {
      return { valid: false, message: 'Detail alasan pembatalan wajib diisi.' };
    }
    return { valid: true, message: '' };
  }

  function buildCancellationPayload(id, reason, detail) {
    const normalizedId = String(id || '').trim();
    const normalizedReason = String(reason || '').trim();
    const validation = validateCancellation(normalizedReason, detail);
    if (!normalizedId) throw new Error('ID transaksi tidak valid.');
    if (!validation.valid) throw new Error(validation.message);
    return {
      id: normalizedId,
      cancelReason: normalizedReason,
      cancelDetail: normalizedReason === 'Lainnya' ? String(detail || '').trim().slice(0, 250) : ''
    };
  }

  function cancellationDetails(order) {
    const isCancelled = Boolean(order && order.status === 'cancelled');
    return {
      isCancelled,
      reason: isCancelled ? String(order.cancelReason || '') : '',
      detail: isCancelled ? String(order.cancelDetail || '') : '',
      cancelledAt: isCancelled ? String(order.cancelledAt || '') : ''
    };
  }

  function canCancelOrder(order) {
    return Boolean(order && CANCELLABLE_STATUSES.includes(order.status));
  }

  return {
    cashPaymentDetails,
    validateCheckout,
    buildOrderPayload,
    checkoutDisabled,
    debtDetails,
    canSettleDebt,
    buildDebtSettlementPayload,
    calculateReportMetrics,
    calculatePaymentMethodSummary,
    rankBestSellers,
    bestSellerView,
    buildCsvRows,
    escapeHtml,
    safeCsvCell,
    validateCancellation,
    buildCancellationPayload,
    cancellationDetails,
    canCancelOrder
  };
});
