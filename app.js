'use strict';

const CACHE_KEY = 'mimilili-cloud-cache-v3';
let MENU = [];
let state = loadCache();
let cart = {};
let selectedCategory = 'Semua';
let selectedPayment = 'Cash';
let reportPeriod = 'day';
let selectedPaymentReport = 'Cash';
let bestSellersExpanded = false;
let lastOrder = null;
let debtNoteTouched = false;
let cashReceived = '';
let checkoutInProgress = false;
let cancellationOrderId = '';
let cancellationInProgress = false;
let settlementOrderId = '';
let settlementInProgress = false;

const {
  cashPaymentDetails,
  validateCheckout,
  buildOrderPayload,
  checkoutDisabled,
  debtDetails,
  calculateReportMetrics,
  calculatePaymentMethodSummary,
  rankBestSellers,
  bestSellerView,
  buildCsvRows,
  escapeHtml,
  safeCsvCell,
  canSettleDebt,
  buildDebtSettlementPayload,
  validateCancellation,
  buildCancellationPayload,
  cancellationDetails,
  canCancelOrder
} = window.MimililiCore;

const $ = (id) => document.getElementById(id);
const rupiah = (value) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(value) || 0);
const dateKey = (date = new Date()) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

function loadCache() {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY));
    return cached && Array.isArray(cached.orders) ? cached : { orders: [], menu: [] };
  } catch {
    return { orders: [], menu: [] };
  }
}

function saveCache() {
  state.menu = MENU;
  localStorage.setItem(CACHE_KEY, JSON.stringify(state));
}

function showToast(message) {
  const toast = $('toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove('show'), 2400);
}

async function api(action, options = {}) {
  const method = options.method || 'GET';
  const url = new URL('/api/sheets', window.location.origin);
  url.searchParams.set('action', action);
  if (options.params) Object.entries(options.params).forEach(([key, value]) => url.searchParams.set(key, String(value)));
  const response = await fetch(url, {
    method,
    headers: method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
    body: method === 'POST' ? JSON.stringify({ action, ...(options.body || {}) }) : undefined,
    cache: 'no-store'
  });
  const payload = await response.json().catch(() => ({ ok: false, error: 'Respons server tidak valid.' }));
  if (!response.ok || !payload.ok) throw new Error(payload.error || 'Gagal terhubung ke Google Sheet.');
  return payload;
}

function setConnection(status, detail) {
  const banner = $('connection-banner');
  const dot = $('cloud-status-dot');
  banner.className = `connection-banner ${status === 'connected' ? 'connected' : status === 'error' ? 'error' : ''}`;
  banner.textContent = status === 'connected' ? 'Terhubung ke Google Sheet' : status === 'error' ? `Koneksi bermasalah: ${detail}` : 'Menghubungkan ke Google Sheet…';
  dot.className = `cloud-status-dot ${status === 'connected' ? 'connected' : status === 'error' ? 'error' : ''}`;
  $('cloud-status-title').textContent = status === 'connected' ? 'Google Sheet terhubung' : status === 'error' ? 'Koneksi gagal' : 'Memeriksa koneksi…';
  $('cloud-status-detail').textContent = detail || (status === 'connected' ? 'Menu dan transaksi tersinkron' : 'Mohon tunggu');
}

function menuEmoji(category, name) {
  if (/tea/i.test(name)) return '🧋';
  if (/brownie|cookie/i.test(name)) return '🍪';
  return { Makanan: '🍚', Snack: '🥟', Minuman: '🥤' }[category] || '🍽️';
}

function renderCategories() {
  const categories = ['Semua', ...new Set(MENU.map((item) => item.category))];
  $('category-tabs').innerHTML = categories.map((category) => `<button class="${category === selectedCategory ? 'active' : ''}" data-category="${category}">${category}</button>`).join('');
  document.querySelectorAll('[data-category]').forEach((button) => {
    button.onclick = () => { selectedCategory = button.dataset.category; renderCategories(); renderMenu(); };
  });
}

function renderMenu() {
  if (!MENU.length) {
    $('menu-grid').innerHTML = '<div class="empty-state"><strong>Menu belum tersedia</strong><p>Periksa koneksi Google Sheet.</p></div>';
    return;
  }
  const products = selectedCategory === 'Semua' ? MENU : MENU.filter((item) => item.category === selectedCategory);
  $('menu-grid').innerHTML = products.map((item) => {
    const qty = cart[item.id] || 0;
    return `<button class="menu-card ${qty ? 'in-cart' : ''}" data-add="${item.id}">
      ${qty ? `<span class="qty-badge">${qty}</span>` : ''}
      <div><div class="menu-emoji">${menuEmoji(item.category, item.name)}</div><h3>${item.name}</h3><span class="category">${item.category}</span></div>
      <span class="price">${rupiah(item.price)}</span></button>`;
  }).join('');
  document.querySelectorAll('[data-add]').forEach((button) => {
    button.onclick = () => { cart[button.dataset.add] = (cart[button.dataset.add] || 0) + 1; renderMenu(); renderCart(); if (navigator.vibrate) navigator.vibrate(25); };
  });
}

function cartDetails() {
  return MENU.filter((item) => cart[item.id]).map((item) => ({ ...item, qty: cart[item.id], subtotal: item.price * cart[item.id] }));
}

function changeQty(id, delta) {
  cart[id] = Math.max(0, (cart[id] || 0) + delta);
  if (!cart[id]) delete cart[id];
  renderMenu();
  renderCart();
}

function renderCart() {
  const items = cartDetails();
  const count = items.reduce((sum, item) => sum + item.qty, 0);
  const total = items.reduce((sum, item) => sum + item.subtotal, 0);
  const debtInput = $('debt-note');
  const isDebt = selectedPayment === 'Hutang';
  const isCash = selectedPayment === 'Cash';
  const cash = cashPaymentDetails(total, cashReceived);
  const debtInvalid = isDebt && !debtInput.value.trim();
  $('cart-items').innerHTML = items.map((item) => `<div class="cart-item"><div><div class="cart-item-name">${item.name}</div><div class="cart-item-price">${rupiah(item.price)} · ${rupiah(item.subtotal)}</div></div><div class="qty-controls"><button data-qty="${item.id}" data-delta="-1">−</button><strong>${item.qty}</strong><button data-qty="${item.id}" data-delta="1">+</button></div></div>`).join('');
  $('cart-items').style.display = items.length ? 'grid' : 'none';
  $('cart-empty').style.display = items.length ? 'none' : 'grid';
  $('cart-count').textContent = count;
  $('floating-cart-count').textContent = count;
  $('cart-total').textContent = rupiah(total);
  $('cash-payment-field').hidden = !isCash;
  $('cash-payment-result').textContent = cash.message;
  $('cash-payment-result').className = `cash-payment-result ${cash.status}`;
  $('debt-note-field').hidden = !isDebt;
  debtInput.required = isDebt;
  debtInput.setAttribute('aria-invalid', String(debtNoteTouched && debtInvalid));
  $('debt-note-error').hidden = !(debtNoteTouched && debtInvalid);
  $('debt-note-help').hidden = debtNoteTouched && debtInvalid;
  $('checkout-btn').disabled = checkoutDisabled(items, selectedPayment, debtInput.value, checkoutInProgress, total, cashReceived);
  document.querySelectorAll('[data-qty]').forEach((button) => { button.onclick = () => changeQty(button.dataset.qty, Number(button.dataset.delta)); });
}

function openCart() { $('cart-drawer').classList.add('open'); $('scrim').classList.add('show'); }
function closeCart() { $('cart-drawer').classList.remove('open'); $('scrim').classList.remove('show'); }

async function checkout() {
  if (checkoutInProgress) return;
  const items = cartDetails();
  const total = items.reduce((sum, item) => sum + item.subtotal, 0);
  const validation = validateCheckout(items, selectedPayment, $('debt-note').value, total, cashReceived);
  if (!validation.valid) {
    if (selectedPayment === 'Hutang') {
      debtNoteTouched = true;
      renderCart();
      $('debt-note').focus();
    }
    if (selectedPayment === 'Cash') {
      renderCart();
      $('cash-received').focus();
    }
    showToast(validation.message);
    return;
  }
  const orderPayload = buildOrderPayload(items, selectedPayment, $('debt-note').value, total, cashReceived);
  const cashSnapshot = cashPaymentDetails(total, cashReceived);
  const button = $('checkout-btn');
  checkoutInProgress = true;
  button.disabled = true;
  button.classList.add('loading');
  button.textContent = 'Menyimpan ke Google Sheet…';
  try {
    const result = await api('createOrder', { method: 'POST', body: orderPayload });
    const order = result.order;
    state.orders = [order, ...state.orders.filter((item) => item.id !== order.id)];
    saveCache();
    lastOrder = order;
    cart = {};
    $('debt-note').value = '';
    debtNoteTouched = false;
    const isCashOrder = order.payment === 'Cash';
    $('success-cash-details').hidden = !isCashOrder;
    if (isCashOrder) {
      $('success-cash-received').textContent = rupiah(cashSnapshot.received);
      $('success-cash-change').textContent = rupiah(cashSnapshot.difference);
    }
    cashReceived = '';
    $('cash-received').value = '';
    renderMenu(); renderCart(); renderOrders(); renderReports(); closeCart();
    $('success-queue').textContent = order.queue;
    $('success-total').textContent = `${rupiah(order.total)} · ${debtDetails(order).paymentLabel}`;
    $('success-dialog').showModal();
    setConnection('connected', 'Transaksi terakhir berhasil disimpan');
  } catch (error) {
    showToast(error.message);
    setConnection('error', error.message);
  } finally {
    checkoutInProgress = false;
    button.classList.remove('loading');
    button.textContent = 'Bayar & buat nomor antrean';
    renderCart();
  }
}

function statusLabel(status) {
  return { waiting: 'Menunggu', processing: 'Diproses', done: 'Selesai', cancelled: 'Dibatalkan' }[status] || status;
}

async function updateStatus(id, status) {
  try {
    await api('updateStatus', { method: 'POST', body: { id, status } });
    const order = state.orders.find((item) => item.id === id);
    if (order) order.status = status;
    saveCache(); renderOrders(); renderReports();
  } catch (error) { showToast(error.message); }
}

function selectedCancellationReason() {
  return document.querySelector('input[name="cancel-reason"]:checked')?.value || '';
}

function setCancellationError(message = '') {
  const error = $('cancel-error');
  error.textContent = message;
  error.hidden = !message;
}

function renderCancellationForm() {
  const reason = selectedCancellationReason();
  const isOther = reason === 'Lainnya';
  const detailField = $('cancel-detail-field');
  const detailInput = $('cancel-detail');
  detailField.hidden = !isOther;
  detailInput.disabled = !isOther;
  const validation = validateCancellation(reason, detailInput.value);
  detailInput.setAttribute('aria-invalid', String(isOther && !validation.valid));
  $('cancel-submit-btn').disabled = cancellationInProgress || !validation.valid;
}

function openCancelDialog(id) {
  const order = state.orders.find((item) => item.id === id);
  if (!canCancelOrder(order)) return;
  cancellationOrderId = order.id;
  document.querySelectorAll('input[name="cancel-reason"]').forEach((input) => { input.checked = false; });
  $('cancel-detail').value = '';
  setCancellationError();
  const itemCount = order.items.reduce((sum, item) => sum + Number(item.qty || 0), 0);
  $('cancel-order-summary').textContent = `${order.queue} · ${itemCount} item · ${rupiah(order.total)}`;
  renderCancellationForm();
  $('cancel-dialog').showModal();
}

function closeCancelDialog() {
  if (cancellationInProgress) return;
  cancellationOrderId = '';
  setCancellationError();
  $('cancel-dialog').close();
}

async function submitCancellation() {
  if (cancellationInProgress) return;
  let body;
  try {
    body = buildCancellationPayload(
      cancellationOrderId,
      selectedCancellationReason(),
      $('cancel-detail').value
    );
  } catch (error) {
    setCancellationError(error.message);
    renderCancellationForm();
    if (selectedCancellationReason() === 'Lainnya') $('cancel-detail').focus();
    return;
  }

  cancellationInProgress = true;
  const submitButton = $('cancel-submit-btn');
  submitButton.textContent = 'Membatalkan…';
  setCancellationError();
  renderCancellationForm();
  try {
    const result = await api('cancelOrder', { method: 'POST', body });
    if (!result.order || result.order.id !== cancellationOrderId || result.order.status !== 'cancelled') {
      throw new Error('Respons pembatalan dari server tidak valid.');
    }
    const orderIndex = state.orders.findIndex((item) => item.id === cancellationOrderId);
    if (orderIndex >= 0) state.orders[orderIndex] = result.order;
    saveCache();
    renderOrders();
    renderReports();
    cancellationOrderId = '';
    $('cancel-dialog').close();
    showToast('Transaksi berhasil dibatalkan.');
  } catch (error) {
    setCancellationError(error.message);
  } finally {
    cancellationInProgress = false;
    submitButton.textContent = 'Ya, batalkan transaksi';
    if ($('cancel-dialog').open) renderCancellationForm();
  }
}

function setSettlementError(message = '') {
  const error = $('settle-debt-error');
  error.textContent = message;
  error.hidden = !message;
}

function openSettlementDialog(id) {
  const order = state.orders.find((item) => item.id === id);
  if (!canSettleDebt(order)) return showToast('Hutang ini tidak dapat dilunasi.');
  settlementOrderId = order.id;
  setSettlementError();
  $('settle-debt-summary').textContent = `${order.queue} · ${order.debtNote || 'Tanpa catatan'} · ${rupiah(order.total)}`;
  $('settle-debt-dialog').showModal();
}

function closeSettlementDialog() {
  if (settlementInProgress) return;
  settlementOrderId = '';
  setSettlementError();
  $('settle-debt-dialog').close();
}

async function submitDebtSettlement() {
  if (settlementInProgress) return;
  let body;
  try {
    body = buildDebtSettlementPayload(settlementOrderId);
  } catch (error) {
    setSettlementError(error.message);
    return;
  }

  settlementInProgress = true;
  const submitButton = $('settle-debt-submit-btn');
  submitButton.disabled = true;
  submitButton.textContent = 'Menyimpan…';
  setSettlementError();
  try {
    const result = await api('settleDebt', { method: 'POST', body });
    if (!result.order || result.order.id !== settlementOrderId || result.order.debtStatus !== 'paid') {
      throw new Error('Respons pelunasan dari server tidak valid.');
    }
    const orderIndex = state.orders.findIndex((item) => item.id === settlementOrderId);
    if (orderIndex >= 0) state.orders[orderIndex] = result.order;
    else state.orders.unshift(result.order);
    saveCache();
    settlementOrderId = '';
    $('settle-debt-dialog').close();
    renderOrders();
    renderReports();
    showToast('Hutang berhasil ditandai lunas.');
  } catch (error) {
    setSettlementError(error.message);
  } finally {
    settlementInProgress = false;
    submitButton.disabled = false;
    submitButton.textContent = 'Ya, tandai lunas';
  }
}

function renderOrders() {
  const orders = state.orders.filter((order) => order.dateKey === dateKey() && order.status !== 'cancelled');
  $('orders-board').innerHTML = orders.length ? orders.map((order) => {
    const debt = debtDetails(order);
    const debtMarkup = debt.isDebt ? `<div class="debt-info ${debt.isPaid ? 'paid' : ''}"><span class="debt-badge ${debt.isPaid ? 'paid' : ''}">${escapeHtml(debt.statusLabel)}</span><p class="debt-note">${escapeHtml(debt.note)}</p>${debt.settledAt ? `<time class="debt-settled-at" datetime="${escapeHtml(debt.settledAt)}">Lunas ${new Date(debt.settledAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</time>` : ''}</div>` : '';
    return `<article class="order-card ${order.status === 'done' ? 'completed' : ''}">
      <div class="order-queue">${order.queue}</div><div><div class="order-meta"><span>${new Date(order.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} · ${debt.paymentLabel}</span><span class="status-pill ${order.status}">${statusLabel(order.status)}</span></div>
      <strong>${rupiah(order.total)}</strong>${debtMarkup}<div class="order-items">${order.items.map((item) => `<span>${item.qty}× ${item.name}</span>`).join('')}</div>
      <div class="order-actions">${order.status === 'waiting' ? `<button class="status-button" data-status-id="${order.id}" data-next-status="processing">Mulai diproses</button>` : ''}${order.status === 'processing' ? `<button class="status-button complete" data-status-id="${order.id}" data-next-status="done">Tandai selesai</button>` : ''}</div></div></article>`;
  }).join('') : '<div class="empty-state"><div class="empty-illustration">🛎️</div><strong>Belum ada antrean hari ini</strong><p>Pesanan yang dibayar akan muncul di sini.</p></div>';
  document.querySelectorAll('[data-status-id]').forEach((button) => { button.onclick = () => updateStatus(button.dataset.statusId, button.dataset.nextStatus); });
}

function getPeriodRange(period) {
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  let start;
  if (period === 'day') start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (period === 'week') { const offset = (now.getDay() + 6) % 7; start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset); }
  if (period === 'month') start = new Date(now.getFullYear(), now.getMonth(), 1);
  return { start, end };
}

function ordersForPeriod(period) {
  const { start, end } = getPeriodRange(period);
  return state.orders.filter((order) => { const time = new Date(order.createdAt); return time >= start && time <= end; });
}

function renderReports() {
  const orders = ordersForPeriod(reportPeriod);
  const metrics = calculateReportMetrics(orders);
  const paymentSummary = calculatePaymentMethodSummary(orders);
  const selectedSummary = paymentSummary[selectedPaymentReport];
  $('payment-report-count').textContent = `${selectedSummary.transactionCount} transaksi`;
  $('payment-report-total').textContent = rupiah(selectedSummary.totalAmount);
  document.querySelectorAll('[data-payment-report]').forEach((button) => {
    const isActive = button.dataset.paymentReport === selectedPaymentReport;
    button.classList.toggle('active', isActive);
    button.setAttribute('aria-selected', String(isActive));
  });
  $('metric-revenue').textContent = rupiah(metrics.revenue);
  $('metric-orders').textContent = metrics.orderCount;
  $('metric-items').textContent = metrics.itemCount;
  $('metric-average').textContent = rupiah(metrics.average);
  $('metric-debt').textContent = rupiah(metrics.debtTotal);
  const products = rankBestSellers(orders);
  const view = bestSellerView(products, bestSellersExpanded);
  const max = products[0]?.qty || 1;
  $('best-sellers').innerHTML = view.items.length ? view.items.map((product) => `<div class="best-row"><div><strong>${escapeHtml(product.name)}</strong><span>${product.qty} item · ${rupiah(product.revenue)}</span></div><strong>${product.qty}</strong><div class="bar-track"><div class="bar-fill" style="width:${product.qty / max * 100}%"></div></div></div>`).join('') : '<div class="empty-state">Belum ada data penjualan pada periode ini.</div>';
  const bestSellersToggle = $('best-sellers-toggle');
  bestSellersToggle.hidden = !view.canToggle;
  bestSellersToggle.setAttribute('aria-expanded', String(bestSellersExpanded));
  bestSellersToggle.textContent = bestSellersExpanded ? 'Tampilkan lebih sedikit' : `Lihat semua (${view.total} menu)`;
  $('transactions-list').innerHTML = orders.length ? orders.map((order) => {
    const debt = debtDetails(order);
    const cancellation = cancellationDetails(order);
    const debtMarkup = debt.isDebt ? `<div class="debt-info ${debt.isPaid ? 'paid' : ''}"><span class="debt-badge ${debt.isPaid ? 'paid' : ''}">${escapeHtml(debt.statusLabel)}</span><p class="debt-note">${escapeHtml(debt.note)}</p>${debt.settledAt ? `<time class="debt-settled-at" datetime="${escapeHtml(debt.settledAt)}">Lunas ${new Date(debt.settledAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</time>` : ''}</div>` : '';
    const cancellationMarkup = cancellation.isCancelled ? `<div class="cancellation-info"><strong>${escapeHtml(cancellation.reason || 'Dibatalkan')}</strong>${cancellation.detail ? `<span>${escapeHtml(cancellation.detail)}</span>` : ''}${cancellation.cancelledAt ? `<time datetime="${escapeHtml(cancellation.cancelledAt)}">Dibatalkan ${new Date(cancellation.cancelledAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</time>` : ''}</div>` : '';
    const settlementAction = canSettleDebt(order) ? `<button class="transaction-settle-button" data-settle-debt-id="${escapeHtml(order.id)}">Lunasi hutang</button>` : '';
    const cancellationAction = canCancelOrder(order) ? `<button class="transaction-cancel-button" data-cancel-id="${escapeHtml(order.id)}">Batalkan transaksi</button>` : '';
    const actionMarkup = settlementAction || cancellationAction ? `<div class="transaction-actions">${settlementAction}${cancellationAction}</div>` : '';
    return `<div class="transaction-row"><div><div class="transaction-heading"><strong>${escapeHtml(order.queue)} · ${escapeHtml(debt.paymentLabel)}</strong><span class="status-pill ${escapeHtml(order.status)}">${escapeHtml(statusLabel(order.status))}</span></div><div class="time">${new Date(order.createdAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</div></div><div class="amount">${rupiah(order.total)}</div><div class="detail">${order.items.map((item) => `${Number(item.qty) || 0}× ${escapeHtml(item.name)}`).join(', ')}</div>${debtMarkup}${cancellationMarkup}${actionMarkup}</div>`;
  }).join('') : '<div class="empty-state">Belum ada transaksi pada periode ini.</div>';
  document.querySelectorAll('[data-cancel-id]').forEach((button) => {
    button.onclick = () => openCancelDialog(button.dataset.cancelId);
  });
  document.querySelectorAll('[data-settle-debt-id]').forEach((button) => {
    button.onclick = () => openSettlementDialog(button.dataset.settleDebtId);
  });
}

function renderSettings() {
  $('menu-settings').innerHTML = MENU.map((item) => `<div class="menu-setting-row"><div><strong>${item.name}</strong><span>${item.id} · ${item.category}</span></div><strong>${rupiah(item.price)}</strong></div>`).join('');
}

function exportCsv() {
  const orders = ordersForPeriod(reportPeriod);
  if (!orders.length) return showToast('Belum ada transaksi untuk diexport.');
  const rows = buildCsvRows(orders, (createdAt) => new Date(createdAt).toLocaleString('id-ID'), statusLabel);
  const csv = rows.map((row) => row.map((value) => `"${safeCsvCell(value).replaceAll('"', '""')}"`).join(',')).join('\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' }));
  link.download = `mimilili-${reportPeriod}-${dateKey()}.csv`; link.click(); URL.revokeObjectURL(link.href);
}

async function syncAll(showMessage = true) {
  setConnection('loading', 'Mengambil data terbaru');
  try {
    const [menuResult, ordersResult] = await Promise.all([api('menu'), api('orders', { params: { limit: 2000 } })]);
    MENU = menuResult.menu || [];
    state.orders = ordersResult.orders || [];
    saveCache();
    renderCategories(); renderMenu(); renderOrders(); renderReports(); renderSettings();
    setConnection('connected', `Terakhir sinkron ${new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`);
    if (showMessage) showToast('Data tersinkron dari Google Sheet.');
  } catch (error) {
    MENU = state.menu || [];
    renderCategories(); renderMenu(); renderOrders(); renderReports(); renderSettings();
    setConnection('error', error.message);
    if (showMessage) showToast(error.message);
  }
}

function initNavigation() {
  document.querySelectorAll('.bottom-nav button').forEach((button) => {
    button.onclick = () => {
      document.querySelectorAll('.bottom-nav button').forEach((item) => item.classList.remove('active'));
      document.querySelectorAll('.view').forEach((view) => view.classList.remove('active'));
      button.classList.add('active'); $(button.dataset.view).classList.add('active'); $('page-title').textContent = button.dataset.title;
      $('floating-cart').style.display = button.dataset.view === 'cashier-view' ? 'grid' : 'none';
      if (button.dataset.view === 'reports-view') renderReports();
      if (button.dataset.view === 'orders-view') renderOrders();
    };
  });
}

function init() {
  MENU = state.menu || [];
  $('today-chip').textContent = new Date().toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' });
  renderCategories(); renderMenu(); renderCart(); renderOrders(); renderReports(); renderSettings(); initNavigation();
  $('floating-cart').onclick = openCart; $('close-cart-btn').onclick = closeCart; $('scrim').onclick = closeCart; $('checkout-btn').onclick = checkout;
  $('new-order-btn').onclick = () => $('success-dialog').close(); $('print-ticket-btn').onclick = () => window.print(); $('export-btn').onclick = exportCsv;
  $('best-sellers-toggle').onclick = () => { bestSellersExpanded = !bestSellersExpanded; renderReports(); };
  document.querySelectorAll('[data-payment-report]').forEach((button) => {
    button.onclick = () => {
      selectedPaymentReport = button.dataset.paymentReport;
      renderReports();
    };
  });
  $('sync-orders-btn').onclick = () => syncAll(); $('sync-all-btn').onclick = () => syncAll();
  $('cancel-close-btn').onclick = closeCancelDialog;
  $('cancel-dialog-back-btn').onclick = closeCancelDialog;
  $('cancel-submit-btn').onclick = submitCancellation;
  $('cancel-dialog').addEventListener('cancel', (event) => { event.preventDefault(); closeCancelDialog(); });
  $('settle-debt-close-btn').onclick = closeSettlementDialog;
  $('settle-debt-back-btn').onclick = closeSettlementDialog;
  $('settle-debt-submit-btn').onclick = submitDebtSettlement;
  $('settle-debt-dialog').addEventListener('cancel', (event) => { event.preventDefault(); closeSettlementDialog(); });
  document.querySelectorAll('input[name="cancel-reason"]').forEach((input) => {
    input.onchange = () => { setCancellationError(); renderCancellationForm(); };
  });
  $('cancel-detail').oninput = () => { setCancellationError(); renderCancellationForm(); };
  document.querySelectorAll('.payment-option').forEach((button) => { button.onclick = () => {
    selectedPayment = button.dataset.payment;
    debtNoteTouched = false;
    if (selectedPayment !== 'Cash') {
      cashReceived = '';
      $('cash-received').value = '';
    }
    document.querySelectorAll('.payment-option').forEach((item) => item.classList.toggle('active', item === button));
    renderCart();
    if (selectedPayment === 'Hutang') $('debt-note').focus();
    if (selectedPayment === 'Cash' && cartDetails().length) $('cash-received').focus();
  }; });
  $('cash-received').oninput = () => {
    cashReceived = $('cash-received').value;
    renderCart();
  };
  $('debt-note').oninput = () => { debtNoteTouched = true; renderCart(); };
  $('debt-note').onblur = () => { debtNoteTouched = true; renderCart(); };
  document.querySelectorAll('#period-tabs button').forEach((button) => { button.onclick = () => { reportPeriod = button.dataset.period; bestSellersExpanded = false; document.querySelectorAll('#period-tabs button').forEach((item) => item.classList.toggle('active', item === button)); renderReports(); }; });
  syncAll(false);
}

init();
