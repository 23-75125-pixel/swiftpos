// ============================================================
//  SwiftPOS — Auth (Direct DB, no Supabase Auth)
// ============================================================

function sanitize(str) {
  if (typeof str !== 'string') return '';
  return str.replace(/<[^>]*>/g, '').trim().slice(0, 200);
}

async function handleLogin() {
  const rawUsername = document.getElementById('username').value;
  const rawPassword = document.getElementById('password').value;
  const errEl       = document.getElementById('login-error');
  const btn         = document.querySelector('.btn-primary');

  const username = sanitize(rawUsername).toLowerCase();
  const password = sanitize(rawPassword);

  errEl.style.display = 'none';

  if (!username || !password) {
    errEl.textContent = 'Please enter your username and password.';
    errEl.style.display = 'block'; return;
  }

  btn.textContent = 'Signing in…';
  btn.disabled    = true;

  // Step 1: Fetch user record
  const { data: profile, error } = await _supabase
    .from('pos_users')
    .select('id, username, fullname, role, status, password, failed_attempts, locked_until')
    .eq('username', username)
    .maybeSingle();

  // ── DEBUG — open browser Console F12 to read these ──
  console.log('🔍 Username entered:', username);
  console.log('🔍 Password entered:', password);
  console.log('🔍 Supabase error:', error);
  console.log('🔍 Profile returned:', profile);
  if (profile) {
    console.log('🔍 Password in DB:', profile.password);
    console.log('🔍 Passwords match:', profile.password === password);
  }
  // ────────────────────────────────────────────────────

  if (error || !profile) {
    console.log('❌ No user found or RLS is blocking the query');
    errEl.textContent = 'Invalid username or password. (Check console F12)';
    errEl.style.display = 'block';
    btn.textContent = 'Sign In'; btn.disabled = false; return;
  }

  if (profile.status !== 'active') {
    errEl.textContent = '🚫 Account disabled. Contact your administrator.';
    errEl.style.display = 'block';
    btn.textContent = 'Sign In'; btn.disabled = false; return;
  }

  if (profile.locked_until && new Date(profile.locked_until) > new Date()) {
    const mins = Math.ceil((new Date(profile.locked_until) - new Date()) / 60000);
    errEl.textContent = `🔒 Account locked. Try again in ${mins} minute(s).`;
    errEl.style.display = 'block';
    btn.textContent = 'Sign In'; btn.disabled = false; return;
  }

  if (profile.password !== password) {
    console.log('❌ Password mismatch');
    const attempts = (profile.failed_attempts || 0) + 1;
    await _supabase.from('pos_users').update({
      failed_attempts: attempts,
      locked_until: attempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null
    }).eq('id', profile.id);

    errEl.textContent = 'Invalid username or password.';
    errEl.style.display = 'block';
    btn.textContent = 'Sign In'; btn.disabled = false; return;
  }

  // Success
  await _supabase.from('pos_users')
    .update({ failed_attempts: 0, locked_until: null })
    .eq('id', profile.id);

  sessionStorage.setItem('pos_current_user', JSON.stringify({
    id: profile.id, username: profile.username,
    fullname: profile.fullname, role: profile.role
  }));

  await _supabase.from('pos_audit_log').insert([{
    datetime: new Date().toISOString(), username: profile.username,
    fullname: profile.fullname, role: profile.role,
    action: 'LOGIN', category: 'Auth',
    description: `${profile.fullname} (${profile.role}) logged in`, meta: null
  }]);

  if      (profile.role === 'admin')   window.location.href = 'admin.html';
  else if (profile.role === 'staff')   window.location.href = 'staff.html';
  else if (profile.role === 'cashier') window.location.href = 'cashier.html';
  else {
    errEl.textContent = 'Unknown role. Contact your administrator.';
    errEl.style.display = 'block';
    btn.textContent = 'Sign In'; btn.disabled = false;
  }
}

async function logFailedLogin(username) {
  await _supabase.from('pos_audit_log').insert([{
    datetime: new Date().toISOString(), username, fullname: 'Unknown',
    role: 'unknown', action: 'LOGIN_FAILED', category: 'Auth',
    description: `Failed login for "${username}"`, meta: null
  }]);
}

function getCurrentUser() {
  const d = sessionStorage.getItem('pos_current_user');
  return d ? JSON.parse(d) : null;
}

function requireAuth(expectedRole) {
  const user = getCurrentUser();
  if (!user) { window.location.href = 'index.html'; return null; }
  if (expectedRole && user.role !== expectedRole) {
    window.location.href = 'index.html'; return null;
  }
  return user;
}

async function requireAuthAsync(expectedRole) {
  const user = getCurrentUser();
  if (!user) { window.location.href = 'index.html'; return null; }

  const { data: profile } = await _supabase
    .from('pos_users')
    .select('id, username, fullname, role, status')
    .eq('id', user.id)
    .eq('status', 'active')
    .maybeSingle();

  if (!profile) {
    sessionStorage.removeItem('pos_current_user');
    window.location.href = 'index.html'; return null;
  }

  if (expectedRole && profile.role !== expectedRole) {
    window.location.href = 'index.html'; return null;
  }

  sessionStorage.setItem('pos_current_user', JSON.stringify({
    id: profile.id, username: profile.username,
    fullname: profile.fullname, role: profile.role
  }));
  return profile;
}

async function logout() {
  const user = getCurrentUser();
  if (user) {
    await _supabase.from('pos_audit_log').insert([{
      datetime: new Date().toISOString(), username: user.username,
      fullname: user.fullname, role: user.role,
      action: 'LOGOUT', category: 'Auth',
      description: `${user.fullname} logged out`, meta: null
    }]);
  }
  sessionStorage.removeItem('pos_current_user');
  window.location.href = 'index.html';
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && document.getElementById('username')) handleLogin();
});

function updateClock() {
  const el = document.getElementById('current-time');
  if (el) el.textContent = new Date().toLocaleTimeString('en-PH', {
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  });
}
setInterval(updateClock, 1000);
updateClock();