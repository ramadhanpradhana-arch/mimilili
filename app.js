const MENU = [
  { id: 'M01', name: 'Chicken Rice Original', price: 21000, category: 'Makanan' },
  { id: 'M02', name: 'Chicken Rice Mentai', price: 23000, category: 'Makanan' },
  { id: 'M03', name: 'Chicken Rice Cheese', price: 24000, category: 'Makanan' },
  { id: 'M04', name: 'Chicken Rice Nanban', price: 24000, category: 'Makanan' },
  { id: 'M05', name: 'Chicken Ramen Standard', price: 22000, category: 'Makanan' },
  { id: 'M06', name: 'Chicken Ramen Spesial', price: 24000, category: 'Makanan' },
  { id: 'M07', name: 'Tteokpokki', price: 18000, category: 'Snack' },
  { id: 'M08', name: 'Rapokki', price: 20000, category: 'Snack' },
  { id: 'M09', name: 'Gyoza', price: 20000, category: 'Snack' },
  { id: 'M10', name: 'Peach Tea', price: 10000, category: 'Minuman' },
  { id: 'M11', name: 'Strawberry Tea', price: 10000, category: 'Minuman' },
  { id: 'M12', name: 'Milk Tea', price: 10000, category: 'Minuman' },
  { id: 'M13', name: 'Mini Scoopable Cookie', price: 10000, category: 'Minuman' },
  { id: 'M14', name: 'Fudgy Brownie', price: 10000, category: 'Minuman' },
];

const STORAGE_KEY = 'mimilili-pos-v1';
const state = loadState();
let cart = {};
let selectedCategory = 'Semua';
let selectedPayment = 'Cash';
let reportPeriod = 'day';
let lastOrder = null;

const $ = (id) => document.getElementById(id);
const rupiah = (value) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(value);
const dateKey = (date = new Date()) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

function loadState() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return parsed && Array.isArray(parsed.orders) ? parsed : { orders: [] };
  } catch {
    return { orders: [] };
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function showToast(message) {
  const toast = $('toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove('show'), 2100);
}

function menuEmoji(category, name) {
  if (name.toLowerCase().includes('tea')) return '🧋';
  if (name.toLowerCase().includes('brownie') || name.toLowerCase().includes('cookie')) return '🍪';
  return { Makanan: '🍚', Snack: '🥟', Minuman: '🥤' }[category] || '🍽️';
}

function renderCategories() {
  const categories = ['Semua', ...new Set(MENU.map(item => item.category))];
  $('category-tabs').innerHTML = categories.map(category => `
    <button class="${category === selectedCategory ? 'active' : ''}" data-category="${category}">${category}</button>
  `).join('');
  document.querySelectorAll('[data-category]').forEach(button => {
    button.addEventListener('click', () => {
      selectedCategory = button.dataset.category;
      renderCategories();
      renderMenu();
    });
  });
}

function renderMenu() {
  const products = selectedCategory === 'Semua' ? MENU : MENU.filter(item => item.category === selectedCategory);
  $('menu-grid').innerHTML = products.map(item => {
    const qty = cart[item.id] || 0;
    return `
      <button class="menu-card ${qty ? 'in-cart' : ''}" data-add="${item.id}">
        ${qty ? `<span class="qty-badge">${qty}</span>` : ''}
        <div>
          <div class="menu-emoji">${menuEmoji(item.category, item.name)}</div>
          <h3>${item.name}</h3>
          <span class="category">${item.category}</span>
        </div>
        <span class="price">${rupiah(item.price)}</span>
      </button>
    `;
  }).join('');
  document.querySelectorAll('[data-add]').forEach(button => {
    button.addEventListener('click', () => addToCart(button.dataset.add));
  });
}

function addToCart(id) {
  cart[id] = (cart[id] || 0) + 1;
  renderMenu();
  renderCart();
  if (navigator.vibrate) navigator.vibrate(25);
}

function changeQty(id, delta) {
  cart[id] = Math.max(0, (cart[id] || 0) + delta);
  if (!cart[id]) delete cart[id];
  renderMenu();
  renderCart();
}

function cartDetails() {
  return MENU.filter(item => cart[item.id]).map(item => ({ ...item, qty: cart[item.id], subtotal: item.price * cart[item.id] }));
}

function renderCart() {
  const items = cartDetails();
  const count = items.reduce((sum, item) => sum + item.qty, 0);
  const total = items.reduce((sum, item) => sum + item.subtotal, 0);
  $('cart-items').innerHTML = items.map(item => `
    <div class="cart-item">
      <div>
        <div class="cart-item-name">${item.name}</div>
        <div class="cart-item-price">${rupiah(item.price)} · ${rupiah(item.subtotal)}</div>
      </div>
      <div class="qty-controls">
        <button data-qty="${item.id}" data-delta="-1">−</button>
        <strong>${item.qty}</strong>
        <button data-qty="${item.id}" data-delta="1">+</button>
      </div>
    </div>
  `).join('');
  $('cart-items').style.display = items.length ? 'grid' : 'none';
  $('cart-empty').style.display = items.length ? 'none' : 'grid';
  $('cart-count').textContent = count;
  $('floating-cart-count').textContent = count;
  $('cart-total').textContent = rupiah(total);
  $('checkout-btn').disabled = !items.length;
  document.querySelectorAll('[data-qty]').forEach(button => button.addEventListener('click', () => changeQty(button.dataset.qty, Number(button.dataset.delta))));
}

function openCart() {
  $('cart-drawer').classList.add('open');
  $('scrim').classList.add('show');
}

function closeCart() {
  $('cart-drawer').classList.remove('open');
  $('scrim').classList.remove('show');
}

function nextQueueNumber() {
  const today = dateKey();
  const countToday = state.orders.filter(order => order.dateKey === today).length + 1;
  return `A${String(countToday).padStart(3, '0')}`;
}

function checkout() {
  const items = cartDetails();
  if (!items.length) return;
  const total = items.reduce((sum, item) => sum + item.subtotal, 0);
  const now = new Date();
  const order = {
    id: `TRX-${now.getTime()}`,
    queue: nextQueueNumber(),
    createdAt: now.toISOString(),
    dateKey: dateKey(now),
    payment: selectedPayment,
    status: 'waiting',
    total,
    items: items.map(({ id, name, price, qty, subtotal }) => ({ id, name, price, qty, subtotal })),
  };
  state.orders.unshift(order);
  saveState();
  lastOrder = order;
  cart = {};
  renderMenu();
  renderCart();
  renderOrders();
  renderReports();
  closeCart();
  $('success-queue').textContent = order.queue;
  $('success-total').textContent = `${rupiah(order.total)} · ${order.payment}`;
  $('success-dialog').showModal();
}

function statusLabel(status) {
  return { waiting: 'Menunggu', processing: 'Diproses', done: 'Selesai' }[status];
}

function renderOrders() {
  const todayOrders = state.orders.filter(order => order.dateKey === dateKey());
  if (!todayOrders.length) {
    $('orders-board').innerHTML = `<div class="empty-state"><div class="empty-illustration">🛎️</div><strong>Belum ada antrean hari ini</strong><p>Pesanan yang sudah dibayar akan muncul di sini.</p></div>`;
    return;
  }
  $('orders-board').innerHTML = todayOrders.map(order => `
    <article class="order-card ${order.status === 'done' ? 'completed' : ''}">
      <div class="order-queue">${order.queue}</div>
      <div>
        <div class="order-meta">
          <span>${new Date(order.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} · ${order.payment}</span>
          <span class="status-pill ${order.status}">${statusLabel(order.status)}</span>
        </div>
        <strong>${rupiah(order.total)}</strong>
        <div class="order-items">${order.items.map(item => `<span>${item.qty}× ${item.name}</span>`).join('')}</div>
        <div class="order-actions">
          ${order.status === 'waiting' ? `<button class="status-button" data-status-id="${order.id}" data-next-status="processing">Mulai diproses</button>` : ''}
          ${order.status === 'processing' ? `<button class="status-button complete" data-status-id="${order.id}" data-next-status="done">Tandai selesai</button>` : ''}
          ${order.status === 'done' ? `<button class="status-button" data-status-id="${order.id}" data-next-status="waiting">Buka kembali</button>` : ''}
        </div>
      </div>
    </article>
  `).join('');
  document.querySelectorAll('[data-status-id]').forEach(button => button.addEventListener('click', () => {
    const order = state.orders.find(item => item.id === button.dataset.statusId);
    if (order) {
      order.status = button.dataset.nextStatus;
      saveState();
      renderOrders();
    }
  }));
}

function getPeriodRange(period) {
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  let start;
  if (period === 'day') start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (period === 'week') {
    const mondayOffset = (now.getDay() + 6) % 7;
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - mondayOffset);
  }
  if (period === 'month') start = new Date(now.getFullYear(), now.getMonth(), 1);
  return { start, end };
}

function ordersForPeriod(period) {
  const { start, end } = getPeriodRange(period);
  return state.orders.filter(order => {
    const date = new Date(order.createdAt);
    return date >= start && date <= end;
  });
}

function renderReports() {
  const orders = ordersForPeriod(reportPeriod);
  const revenue = orders.reduce((sum, order) => sum + order.total, 0);
  const itemCount = orders.reduce((sum, order) => sum + order.items.reduce((s, item) => s + item.qty, 0), 0);
  $('metric-revenue').textContent = rupiah(revenue);
  $('metric-orders').textContent = orders.length;
  $('metric-items').textContent = itemCount;
  $('metric-average').textContent = rupiah(orders.length ? revenue / orders.length : 0);

  const productMap = {};
  orders.forEach(order => order.items.forEach(item => {
    productMap[item.id] ||= { name: item.name, qty: 0, revenue: 0 };
    productMap[item.id].qty += item.qty;
    productMap[item.id].revenue += item.subtotal;
  }));
  const products = Object.values(productMap).sort((a, b) => b.qty - a.qty);
  const max = products[0]?.qty || 1;
  $('best-sellers').innerHTML = products.length ? products.slice(0, 8).map(product => `
    <div class="best-row">
      <div><strong>${product.name}</strong><span>${product.qty} item · ${rupiah(product.revenue)}</span></div>
      <strong>${product.qty}</strong>
      <div class="bar-track"><div class="bar-fill" style="width:${Math.max(4, (product.qty / max) * 100)}%"></div></div>
    </div>
  `).join('') : `<div class="empty-state">Belum ada data penjualan pada periode ini.</div>`;

  $('transactions-list').innerHTML = orders.length ? orders.map(order => `
    <div class="transaction-row">
      <div><strong>${order.queue} · ${order.payment}</strong><div class="time">${new Date(order.createdAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</div></div>
      <div class="amount">${rupiah(order.total)}</div>
      <div class="detail">${order.items.map(item => `${item.qty}× ${item.name}`).join(', ')}</div>
    </div>
  `).join('') : `<div class="empty-state">Belum ada transaksi pada periode ini.</div>`;
}

function renderSettings() {
  $('menu-settings').innerHTML = MENU.map(item => `
    <div class="menu-setting-row">
      <div><strong>${item.name}</strong><span>${item.id} · ${item.category}</span></div>
      <strong>${rupiah(item.price)}</strong>
    </div>
  `).join('');
}

function exportCsv() {
  const orders = ordersForPeriod(reportPeriod);
  if (!orders.length) return showToast('Belum ada transaksi untuk diexport.');
  const rows = [['ID Transaksi', 'Nomor Antrean', 'Tanggal', 'Waktu', 'Metode Bayar', 'Status', 'Menu', 'Jumlah Item', 'Total']];
  orders.forEach(order => rows.push([
    order.id,
    order.queue,
    new Date(order.createdAt).toLocaleDateString('id-ID'),
    new Date(order.createdAt).toLocaleTimeString('id-ID'),
    order.payment,
    statusLabel(order.status),
    order.items.map(item => `${item.qty}x ${item.name}`).join(' | '),
    order.items.reduce((sum, item) => sum + item.qty, 0),
    order.total,
  ]));
  const csv = rows.map(row => row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\n');
  const blob = new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `mimilili-${reportPeriod}-${dateKey()}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

function clearCompleted() {
  const before = state.orders.length;
  state.orders = state.orders.filter(order => !(order.dateKey === dateKey() && order.status === 'done'));
  saveState();
  renderOrders();
  renderReports();
  showToast(before === state.orders.length ? 'Belum ada pesanan selesai.' : 'Pesanan selesai dibersihkan.');
}

function initNavigation() {
  document.querySelectorAll('.bottom-nav button').forEach(button => button.addEventListener('click', () => {
    document.querySelectorAll('.bottom-nav button').forEach(item => item.classList.remove('active'));
    document.querySelectorAll('.view').forEach(view => view.classList.remove('active'));
    button.classList.add('active');
    $(button.dataset.view).classList.add('active');
    $('page-title').textContent = button.dataset.title;
    $('floating-cart').style.display = button.dataset.view === 'cashier-view' ? 'grid' : 'none';
    if (button.dataset.view === 'reports-view') renderReports();
    if (button.dataset.view === 'orders-view') renderOrders();
  }));
}

function init() {
  $('today-chip').textContent = new Date().toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' });
  renderCategories();
  renderMenu();
  renderCart();
  renderOrders();
  renderReports();
  renderSettings();
  initNavigation();

  $('floating-cart').addEventListener('click', openCart);
  $('close-cart-btn').addEventListener('click', closeCart);
  $('scrim').addEventListener('click', closeCart);
  $('checkout-btn').addEventListener('click', checkout);
  $('clear-completed-btn').addEventListener('click', clearCompleted);
  $('export-btn').addEventListener('click', exportCsv);
  $('new-order-btn').addEventListener('click', () => $('success-dialog').close());
  $('print-ticket-btn').addEventListener('click', () => window.print());

  document.querySelectorAll('.payment-option').forEach(button => button.addEventListener('click', () => {
    document.querySelectorAll('.payment-option').forEach(item => item.classList.remove('active'));
    button.classList.add('active');
    selectedPayment = button.dataset.payment;
  }));

  document.querySelectorAll('#period-tabs button').forEach(button => button.addEventListener('click', () => {
    document.querySelectorAll('#period-tabs button').forEach(item => item.classList.remove('active'));
    button.classList.add('active');
    reportPeriod = button.dataset.period;
    renderReports();
  }));

  $('reset-demo-btn').addEventListener('click', () => {
    const confirmed = window.confirm('Hapus semua transaksi dan nomor antrean? Tindakan ini tidak dapat dibatalkan.');
    if (!confirmed) return;
    state.orders = [];
    saveState();
    renderOrders();
    renderReports();
    showToast('Semua transaksi sudah dihapus.');
  });

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./service-worker.js').catch(() => {});
  }
}

init();
