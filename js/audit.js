// ============================================================
//  SwiftPOS — Audit Logger
//  Call logAudit() from anywhere to record an action.
// ============================================================

async function logAudit(action, category, description, meta = null) {
  const user = getCurrentUser();
  if (!user) return;

  const entry = {
    datetime:    new Date().toISOString(),
    username:    user.username,
    fullname:    user.fullname,
    role:        user.role,
    action,
    category,
    description,
    meta: meta ? meta : null
  };

  const { error } = await _supabase.from('pos_audit_log').insert([entry]);
  if (error) console.error('Audit log error:', error);
}

// ============================================================
//  FETCH AUDIT LOGS (admin only)
// ============================================================
async function getAuditLogs({ search = '', role = '', category = '', dateFrom = '', dateTo = '' } = {}) {
  let query = _supabase
    .from('pos_audit_log')
    .select('*')
    .order('datetime', { ascending: false })
    .limit(500);

  if (role)     query = query.eq('role', role);
  if (category) query = query.eq('category', category);
  if (dateFrom) query = query.gte('datetime', dateFrom);
  if (dateTo)   query = query.lte('datetime', dateTo + 'T23:59:59');

  const { data, error } = await query;
  if (error) { console.error('getAuditLogs:', error); return []; }

  let logs = data || [];
  if (search) {
    const s = search.toLowerCase();
    logs = logs.filter(l =>
      l.username.toLowerCase().includes(s) ||
      l.fullname.toLowerCase().includes(s) ||
      l.action.toLowerCase().includes(s) ||
      (l.description || '').toLowerCase().includes(s)
    );
  }
  return logs;
}

// ============================================================
//  RENDER AUDIT LOG TABLE (admin page)
// ============================================================
async function renderAuditLog() {
  const tbody    = document.getElementById('audit-body');
  if (!tbody) return;
  tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:20px;">Loading…</td></tr>`;

  const search   = document.getElementById('audit-search')?.value   || '';
  const role     = document.getElementById('audit-role')?.value     || '';
  const category = document.getElementById('audit-category')?.value || '';
  const dateFrom = document.getElementById('audit-from')?.value     || '';
  const dateTo   = document.getElementById('audit-to')?.value       || '';

  const logs = await getAuditLogs({ search, role, category, dateFrom, dateTo });

  if (!logs.length) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:30px;">No audit logs found.</td></tr>`;
    return;
  }

  tbody.innerHTML = logs.map(l => `
    <tr>
      <td style="font-size:0.78rem;white-space:nowrap;">${formatDateTime(l.datetime)}</td>
      <td>
        <div style="font-weight:600;">${l.fullname}</div>
        <div style="font-size:0.75rem;color:var(--text-muted);">@${l.username}</div>
      </td>
      <td><span class="status-pill ${l.role}">${l.role}</span></td>
      <td><span class="audit-category-badge cat-${l.category.toLowerCase()}">${l.category}</span></td>
      <td><span class="audit-action">${l.action}</span></td>
      <td style="font-size:0.82rem;color:var(--text-secondary);max-width:260px;">${l.description || '—'}</td>
    </tr>
  `).join('');
}

async function exportAuditLog() {
  const search   = document.getElementById('audit-search')?.value   || '';
  const role     = document.getElementById('audit-role')?.value     || '';
  const category = document.getElementById('audit-category')?.value || '';
  const dateFrom = document.getElementById('audit-from')?.value     || '';
  const dateTo   = document.getElementById('audit-to')?.value       || '';

  const logs = await getAuditLogs({ search, role, category, dateFrom, dateTo });

  const rows = [['Date & Time', 'Username', 'Full Name', 'Role', 'Category', 'Action', 'Description']];
  logs.forEach(l => {
    rows.push([l.datetime, l.username, l.fullname, l.role, l.category, l.action, l.description || '']);
  });

  const csv  = rows.map(r => r.map(v => `"${v}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const a    = document.createElement('a');
  a.href     = URL.createObjectURL(blob);
  a.download = `audit_log_${todayStr()}.csv`;
  a.click();
}