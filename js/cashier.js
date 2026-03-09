// ============================================================
//  SwiftPOS — Cashier (Branch-Aware + Mobile Responsive)
// ============================================================

let _cashierBranchId = null;

document.addEventListener('DOMContentLoaded', async () => {
  const user = await requireAuthAsync('cashier');
  if (!user) return;
  document.getElementById('cashier-name').textContent = user.fullname;
  const avatarEl = document.getElementById('cashier-avatar-letter');
  if (avatarEl) avatarEl.textContent = (user.fullname || 'C').charAt(0).toUpperCase();

  // Get this cashier's branch
  const users      = await DB.getUsers();
  const me         = users.find(u => u.id === user.id);
  _cashierBranchId = me?.branch_id || null;

  // Show branch name in topbar
  const branches = await DB.getBranches();
  const branch   = branches.find(b => b.id === _cashierBranchId);
  const roleEl = document.querySelector('.topbar-user-role');
  if (roleEl) roleEl.textContent = branch ? `Cashier — ${branch.name}` : 'Cashier';

  await getStockThreshold();
  await checkLowStock(_cashierBranchId);
  renderCatPills();
  renderPOSItems();
  renderCashierStats();
  renderRecentTransactions();
  renderNotifPanel();
  populateRequestItems();

  setInterval(async () => {
    await checkLowStock(_cashierBranchId);
    renderNotifPanel();
  }, 30000);
});

// ── STATS ─────────────────────────────────────────────────────
async function renderCashierStats() {
  const user    = getCurrentUser();
  const sales   = await DB.getSales(_cashierBranchId);
  const today   = todayStr();
  const mySales = sales.filter(s => s.datetime.slice(0,10) === today && s.cashier === user?.username);

  const totalItems = mySales.reduce((s, x) => s + x.items.reduce((a, b) => a + b.qty, 0), 0);
  const cashCollected = mySales.reduce((s, x) => s + x.cash, 0);

  document.getElementById('cashier-orders').textContent     = mySales.length;
  document.getElementById('cashier-sales').textContent      = formatCurrency(mySales.reduce((s,x) => s+x.total, 0));
  document.getElementById('cashier-items-sold').textContent = totalItems;
  document.getElementById('cashier-cash').textContent       = formatCurrency(cashCollected);
}

// ── RECENT TRANSACTIONS ───────────────────────────────────────
async function renderRecentTransactions() {
  const tbody = document.getElementById('recent-txn-body');
  if (!tbody) return;
  const user  = getCurrentUser();
  const sales = await DB.getSales(_cashierBranchId);
  const today = todayStr();
  const mine  = sales
    .filter(s => s.datetime.slice(0,10) === today && s.cashier === user?.username)
    .reverse()
    .slice(0, 10);

  if (!mine.length) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:20px;">No transactions yet today.</td></tr>`;
    return;
  }

  tbody.innerHTML = mine.map(s => {
    const disc = s.discount_type ? `<span class="discount-pill">${s.discount_type === 'senior' ? '👴 Senior' : '♿ PWD'}</span>` : '';
    return `
      <tr>
        <td class="txn-id-cell">${s.id.slice(0, 16)}…</td>
        <td style="white-space:nowrap;">${new Date(s.datetime).toLocaleTimeString('en-PH',{hour:'2-digit',minute:'2-digit',hour12:true})}</td>
        <td>${s.items.reduce((a,b)=>a+b.qty,0)} item(s)</td>
        <td>${disc || '—'}</td>
        <td class="txn-amount">${formatCurrency(s.total)}</td>
        <td style="display:flex;gap:5px;flex-wrap:wrap;">
          <button class="btn-xs" onclick='showReceipt(${JSON.stringify(s).replace(/'/g,"&#39;")})'>🖨 Reprint</button>
          <button class="btn-xs" onclick='showReceipt(${JSON.stringify(s).replace(/'/g,"&#39;")})'>👁 View</button>
        </td>
      </tr>
    `;
  }).join('');
}

// ── NOTIFICATION BELL ─────────────────────────────────────────
async function renderNotifPanel() {
  const list   = document.getElementById('notif-list');
  const badge  = document.getElementById('notif-badge');
  const label  = document.getElementById('notif-count-label');
  if (!list) return;

  const items  = await DB.getItems(_cashierBranchId);
  const low    = items.filter(i => i.stock > 0 && i.stock <= stockThreshold());
  const out    = items.filter(i => i.stock === 0);
  const total  = low.length + out.length;

  if (badge) {
    badge.textContent   = total;
    badge.style.display = total > 0 ? 'inline' : 'none';
  }
  if (label) label.textContent = total ? `${total} alert${total !== 1 ? 's' : ''}` : '';

  if (!total) {
    list.innerHTML = `<div class="notif-empty">No alerts right now ✅</div>`;
    return;
  }

  const outHTML = out.map(i => `
    <div class="notif-item">
      <span class="notif-icon">🚫</span>
      <div class="notif-text"><strong>${i.name}</strong>Out of stock — request a restock</div>
    </div>`).join('');

  const lowHTML = low.map(i => `
    <div class="notif-item">
      <span class="notif-icon">⚠️</span>
      <div class="notif-text"><strong>${i.name}</strong>Low stock — only ${i.stock} unit${i.stock !== 1 ? 's' : ''} left</div>
    </div>`).join('');

  list.innerHTML = outHTML + lowHTML;
}

function toggleNotifPanel(e) {
  e.stopPropagation();
  const panel = document.getElementById('notif-panel');
  if (!panel) return;
  panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
}

document.addEventListener('click', () => {
  const panel = document.getElementById('notif-panel');
  if (panel) panel.style.display = 'none';
});

// ── REQUEST RESTOCK ───────────────────────────────────────────
async function populateRequestItems() {
  const sel = document.getElementById('req-item');
  if (!sel) return;
  const items = await DB.getItems(_cashierBranchId);
  sel.innerHTML = '<option value="">— Select Item —</option>' +
    items.map(i => `<option value="${i.id}">${i.emoji || '🏷️'} ${i.name} (stock: ${i.stock})</option>`).join('');
}

function openRequestModal() {
  populateRequestItems();
  document.getElementById('request-modal').style.display = 'flex';
}

function closeRequestModal() {
  document.getElementById('request-modal').style.display = 'none';
}

async function submitRequest() {
  const itemId = parseInt(document.getElementById('req-item').value);
  const note   = document.getElementById('req-note').value.trim();
  const user   = getCurrentUser();

  if (!itemId) { showToast('Please select an item.', 'error'); return; }

  const item = await DB.getItem(itemId);
  await DB.addRequest({
    itemId,
    itemName:        item.name,
    stock:           item.stock,
    type:            'manual-request',
    requestedBy:     user?.username || 'cashier',
    requestedByName: user?.fullname || 'Cashier',
    note:            note || 'Restock needed.',
    status:          'pending',
    datetime:        new Date().toISOString(),
    branchId:        _cashierBranchId
  });

  await logAudit('REQUEST_RESTOCK', 'Inventory',
    `Requested restock for "${item.name}" (current stock: ${item.stock}). Note: ${note || 'N/A'}`,
    { item_id: itemId, item_name: item.name, stock: item.stock });

  showToast('Restock request sent!', 'success');
  closeRequestModal();
  document.getElementById('req-note').value = '';
  renderNotifPanel();
}

// ── THREE-DOTS MENU ───────────────────────────────────────────
function toggleUserMenu(e) {
  e.stopPropagation();
  const dd = document.getElementById('user-dropdown');
  if (!dd) return;
  const isOpen = dd.style.display !== 'none';
  dd.style.display = isOpen ? 'none' : 'block';
}

document.addEventListener('click', () => {
  const dd = document.getElementById('user-dropdown');
  if (dd) dd.style.display = 'none';
});

// ── LOGOUT CONFIRM MODAL ──────────────────────────────────────
function openLogoutModal() {
  const dd = document.getElementById('user-dropdown');
  if (dd) dd.style.display = 'none';
  document.getElementById('logout-modal').style.display = 'flex';
}

function closeLogoutModal() {
  document.getElementById('logout-modal').style.display = 'none';
}

// ── CLOCK & DATE ──────────────────────────────────────────────
function updateClock() {
  const now = new Date();
  const timeEl = document.getElementById('current-time');
  if (timeEl) timeEl.textContent = now.toLocaleTimeString('en-PH', { hour:'2-digit', minute:'2-digit', second:'2-digit', hour12:true });
  const dateEl = document.getElementById('current-date');
  if (dateEl) dateEl.textContent = now.toLocaleDateString('en-PH', { weekday:'long', year:'numeric', month:'long', day:'2-digit' });
}
updateClock();
setInterval(updateClock, 1000);