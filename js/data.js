// ============================================================
//  SwiftPOS — Data Layer (Supabase + Branch Support)
// ============================================================

const DB = {

  // ============================================================
  //  BRANCHES
  // ============================================================
  async getBranches() {
    const { data, error } = await _supabase.from('pos_branches').select('*').order('id');
    if (error) { console.error('getBranches:', error); return []; }
    return data;
  },

  async updateBranch(id, updates) {
    const { error } = await _supabase.from('pos_branches').update(updates).eq('id', id);
    if (error) { console.error('updateBranch:', error); }
  },

  // ============================================================
  //  USERS
  // ============================================================
  async getUsers() {
    const { data, error } = await _supabase.from('pos_users').select('*').order('id');
    if (error) { console.error('getUsers:', error); return []; }
    return data;
  },

  async addUser(user) {
    const { data, error } = await _supabase.from('pos_users').insert([user]).select().single();
    if (error) { console.error('addUser:', error); return null; }
    return data;
  },

  async updateUser(id, updates) {
    const { error } = await _supabase.from('pos_users').update(updates).eq('id', id);
    if (error) { console.error('updateUser:', error); }
  },

  // ============================================================
  //  ITEMS  (branch-aware)
  // ============================================================
  async getItems(branchId = null) {
    let query = _supabase.from('pos_items').select('*').order('id');
    if (branchId !== null && branchId !== undefined) {
      // Return items belonging to this branch OR items with no branch assigned (shared)
      query = query.or(`branch_id.eq.${branchId},branch_id.is.null`);
    }
    const { data, error } = await query;
    if (error) { console.error('getItems:', error); return []; }
    return data;
  },

  // Returns ONLY items strictly assigned to a specific branch (excludes shared/null items)
  // Used for per-branch inventory counts in the branches overview
  async getItemsStrict(branchId) {
    if (branchId === null || branchId === undefined) return [];
    const { data, error } = await _supabase
      .from('pos_items')
      .select('*')
      .eq('branch_id', branchId)
      .order('id');
    if (error) { console.error('getItemsStrict:', error); return []; }
    return data;
  },

  async getItem(id) {
    const { data, error } = await _supabase.from('pos_items').select('*').eq('id', id).maybeSingle();
    if (error) { console.error('getItem:', error); return null; }
    return data;
  },

  async addItem(item) {
    const { data, error } = await _supabase.from('pos_items').insert([item]).select().single();
    if (error) { console.error('addItem:', error); return null; }
    return data;
  },

  async updateItem(id, updates) {
    const { error } = await _supabase.from('pos_items').update(updates).eq('id', id);
    if (error) { console.error('updateItem:', error); }
  },

  async deleteItem(id) {
    const { error } = await _supabase.from('pos_items').delete().eq('id', id);
    if (error) { console.error('deleteItem:', error); }
  },

  async deductStock(cartItems) {
    for (const c of cartItems) {
      const item = await this.getItem(c.id);
      if (item) await this.updateItem(c.id, { stock: item.stock - c.qty });
    }
  },

  // ============================================================
  //  SALES  (branch-aware)
  // ============================================================
  async getSales(branchId = null) {
    let query = _supabase.from('pos_sales').select('*').order('datetime', { ascending: true });
    if (branchId !== null && branchId !== undefined) query = query.eq('branch_id', branchId);
    const { data, error } = await query;
    if (error) { console.error('getSales:', error); return []; }
    return data.map(normalizeSale);
  },

  async addSale(sale) {
    const row = {
      id:            sale.id,
      datetime:      sale.datetime,
      cashier:       sale.cashier,
      cashier_name:  sale.cashierName,
      items:         sale.items,
      subtotal:      sale.subtotal,
      tax:           sale.tax,
      discount_type: sale.discount_type || null,
      discount_amt:  sale.discount_amt  || 0,
      total:         sale.total,
      cash:          sale.cash,
      change:        sale.change,
      status:        sale.status || 'completed',
      branch_id:     sale.branchId || null
    };
    const { error } = await _supabase.from('pos_sales').insert([row]);
    if (error) { console.error('addSale:', error); }
  },

  // ============================================================
  //  STOCK REQUESTS  (branch-aware)
  // ============================================================
  async getRequests(branchId = null) {
    let query = _supabase.from('pos_requests').select('*').order('datetime', { ascending: false });
    if (branchId !== null && branchId !== undefined) query = query.eq('branch_id', branchId);
    const { data, error } = await query;
    if (error) { console.error('getRequests:', error); return []; }
    return data.map(normalizeRequest);
  },

  async addRequest(req) {
    const row = {
      item_id:           req.itemId || null,
      item_name:         req.itemName,
      stock:             req.stock,
      type:              req.type,
      requested_by:      req.requestedBy,
      requested_by_name: req.requestedByName,
      note:              req.note,
      status:            req.status || 'pending',
      datetime:          req.datetime || new Date().toISOString(),
      branch_id:         req.branchId || null
    };
    const { data, error } = await _supabase.from('pos_requests').insert([row]).select().single();
    if (error) { console.error('addRequest:', error); return null; }
    return normalizeRequest(data);
  },

  async updateRequest(id, updates) {
    const row = {};
    if (updates.status)   row.status    = updates.status;
    if (updates.itemName) row.item_name = updates.itemName;
    const { error } = await _supabase.from('pos_requests').update(row).eq('id', id);
    if (error) { console.error('updateRequest:', error); }
  },

  async getPendingRequestCount(branchId = null) {
    let query = _supabase
      .from('pos_requests')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'pending');
    if (branchId !== null && branchId !== undefined) query = query.eq('branch_id', branchId);
    const { count, error } = await query;
    if (error) { console.error('getPendingRequestCount:', error); return 0; }
    return count || 0;
  }
};

// ============================================================
//  NORMALIZERS
// ============================================================
function normalizeSale(row) {
  return {
    id:            row.id,
    datetime:      row.datetime,
    cashier:       row.cashier,
    cashierName:   row.cashier_name,
    items:         row.items,
    subtotal:      parseFloat(row.subtotal),
    tax:           parseFloat(row.tax),
    discount_type: row.discount_type || null,
    discount_amt:  parseFloat(row.discount_amt || 0),
    total:         parseFloat(row.total),
    cash:          parseFloat(row.cash),
    change:        parseFloat(row.change),
    status:        row.status,
    branchId:      row.branch_id
  };
}

function normalizeRequest(row) {
  return {
    id:              row.id,
    itemId:          row.item_id,
    itemName:        row.item_name,
    stock:           row.stock,
    type:            row.type,
    requestedBy:     row.requested_by,
    requestedByName: row.requested_by_name,
    note:            row.note,
    status:          row.status,
    datetime:        row.datetime,
    branchId:        row.branch_id
  };
}

// ============================================================
//  HELPERS
// ============================================================
function formatCurrency(n) {
  return '₱' + parseFloat(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function formatDate(d) {
  return new Date(d).toLocaleDateString('en-PH', { month: 'short', day: '2-digit', year: 'numeric' });
}
function formatDateTime(d) {
  return new Date(d).toLocaleString('en-PH', { month: 'short', day: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function todayStr() {
  return new Date().toISOString().slice(0, 10);
}
function showToast(msg, type = 'success') {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.className = `toast ${type}`;
  t.style.display = 'block';
  clearTimeout(t._timer);
  t._timer = setTimeout(() => { t.style.display = 'none'; }, 3200);
}

async function checkLowStock(branchId = null) {
  const items = await DB.getItems(branchId);
  const low   = items.filter(i => i.stock > 0 && i.stock <= stockThreshold());
  const reqs  = await DB.getRequests(branchId);
  for (const item of low) {
    const alreadyAlerted = reqs.some(
      r => r.itemId === item.id && r.type === 'auto-alert' && r.status === 'pending'
    );
    if (!alreadyAlerted) {
      await DB.addRequest({
        itemId: item.id, itemName: item.name, stock: item.stock,
        type: 'auto-alert', requestedBy: 'system', requestedByName: 'System Auto-Alert',
        note: `Stock critically low: only ${item.stock} remaining.`,
        status: 'pending', datetime: new Date().toISOString(),
        branchId: item.branch_id || null
      });
    }
  }
}

async function updateNotifBadge(branchId = null) {
  const pending    = await DB.getPendingRequestCount(branchId);
  const badge      = document.getElementById('req-badge');
  const notifCount = document.getElementById('notif-count');
  if (badge)      { badge.textContent = pending; badge.style.display = pending ? 'inline' : 'none'; }
  if (notifCount) { notifCount.textContent = pending; notifCount.style.display = pending ? 'inline' : 'none'; }
}

// ============================================================
//  SETTINGS
// ============================================================
DB.getSetting = async function(key) {
  const { data, error } = await _supabase.from('pos_settings').select('value').eq('key', key).maybeSingle();
  if (error || !data) return null;
  return data.value;
};
DB.setSetting = async function(key, value) {
  const { error } = await _supabase.from('pos_settings').upsert({ key, value: String(value) });
  if (error) console.error('setSetting:', error);
};

let _stockThreshold = 5;
async function getStockThreshold() {
  const val = await DB.getSetting('stock_threshold');
  _stockThreshold = val ? parseInt(val) : 5;
  return _stockThreshold;
}
function stockThreshold() { return _stockThreshold; }