/* ExampleCorp training lab — browser-only logic.
   Everything here runs client-side. Stages 1-3 and 5 are simulations in your
   own browser (no network calls, nothing transmitted). Stage 4 calls the real
   WebAuthn API so the passkey ceremony is genuine. */
'use strict';

/* ----------------------------------------------------------------- helpers */
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function randomBytes(n) {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return a;
}
function bytesToHex(a) {
  return Array.from(a).map((b) => b.toString(16).padStart(2, '0')).join('');
}
function b64urlFromBytes(bytes) {
  let s = '';
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function bytesFromB64url(str) {
  str = str.replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) str += '=';
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/* ------------------------------------------------------- lab session state */
const LS = {
  get creds() { try { return JSON.parse(sessionStorage.getItem('lab_creds') || 'null'); } catch (e) { return null; } },
  set creds(v) { try { sessionStorage.setItem('lab_creds', JSON.stringify(v)); } catch (e) {} },
  get token() { try { return sessionStorage.getItem('lab_token') || ''; } catch (e) { return ''; } },
  set token(v) { try { sessionStorage.setItem('lab_token', v); } catch (e) {} },
  get passkeyId() { try { return localStorage.getItem('lab_passkey') || ''; } catch (e) { return ''; } },
  set passkeyId(v) { try { localStorage.setItem('lab_passkey', v); } catch (e) {} },
};

/* ---------------------------------------------------------- RFC-6238 TOTP */
// A fixed demo secret for the fictional "victim" account. Lab-only.
const DEMO_TOTP_SECRET = 'JBSWY3DPEHPK3PXP';

function base32ToBytes(b32) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  b32 = b32.replace(/=+$/, '').toUpperCase();
  for (const c of b32) {
    const idx = alphabet.indexOf(c);
    if (idx < 0) continue;
    bits += idx.toString(2).padStart(5, '0');
  }
  const out = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.substr(i, 8), 2));
  return new Uint8Array(out);
}

async function totpAt(secretB32, when, step, digits) {
  step = step || 30; digits = digits || 6;
  const key = base32ToBytes(secretB32);
  const counter = Math.floor(when / 1000 / step);
  const buf = new ArrayBuffer(8);
  const dv = new DataView(buf);
  dv.setUint32(0, Math.floor(counter / 0x100000000));
  dv.setUint32(4, counter >>> 0);
  const ck = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', ck, buf));
  const off = sig[sig.length - 1] & 0x0f;
  const bin = ((sig[off] & 0x7f) << 24) | ((sig[off + 1] & 0xff) << 16) |
    ((sig[off + 2] & 0xff) << 8) | (sig[off + 3] & 0xff);
  return (bin % 10 ** digits).toString().padStart(digits, '0');
}

/* live authenticator readout on the TOTP stage */
let liveTimer = null;
async function tickLiveCode() {
  if (!(window.crypto && crypto.subtle)) {
    $('liveCode').textContent = 'unavailable';
    $('liveTtl').textContent = '(needs https or localhost)';
    return;
  }
  const now = Date.now();
  const code = await totpAt(DEMO_TOTP_SECRET, now, 30, 6);
  const remain = 30 - (Math.floor(now / 1000) % 30);
  $('liveCode').textContent = code.slice(0, 3) + ' ' + code.slice(3);
  $('liveTtl').textContent = 'refreshes in ' + remain + 's';
  $('liveBar').style.width = (remain / 30 * 100) + '%';
}
function startLiveCode() {
  if (liveTimer) return;
  tickLiveCode();
  liveTimer = setInterval(tickLiveCode, 1000);
}
function stopLiveCode() {
  if (liveTimer) { clearInterval(liveTimer); liveTimer = null; }
}

/* ------------------------------------------------------- Stage 1: portal */
function initPortal() {
  const form = $('portalForm');
  if (!form || form.dataset.wired) return;
  form.dataset.wired = '1';
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const user = $('pUser').value.trim();
    const pass = $('pPass').value;
    LS.creds = { user, pass, when: new Date().toISOString() };
    const pad = (s) => (s + '          ').slice(0, 10);
    $('portalLog').textContent =
      pad('username') + ': ' + user + '\n' +
      pad('password') + ': ' + pass + '\n' +
      pad('captured') + ': ' + new Date().toLocaleString() + '\n' +
      pad('sent to') + ': (nothing — the values stayed in your browser)';
    $('portalResult').style.display = 'block';
    $('portalResult').scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
}

/* --------------------------------------------------------- Stage 2: TOTP */
function initTotp() {
  const form = $('totpForm');
  const creds = LS.creds;
  if (creds && creds.pass) $('tPass').value = creds.pass;

  if (form && !form.dataset.wired) {
    form.dataset.wired = '1';
    // "attacker: password only" path — always blocked
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      $('totpResult').innerHTML =
        '<div class="err"><strong>Blocked.</strong> The password was accepted, but ExampleCorp requires a 6-digit authenticator code. ' +
        'The attacker phished the password — not the authenticator — so the login stops here.</div>';
    });
  }
  const verify = $('tVerify');
  if (verify && !verify.dataset.wired) {
    verify.dataset.wired = '1';
    verify.addEventListener('click', async () => {
      const entered = ($('tCode').value || '').replace(/\s+/g, '');
      if (!/^\d{6}$/.test(entered)) {
        $('totpResult').innerHTML = '<div class="err">Enter the 6-digit code from the authenticator below.</div>';
        return;
      }
      const now = Date.now();
      // accept current step plus one before/after for clock skew
      const codes = await Promise.all([
        totpAt(DEMO_TOTP_SECRET, now, 30, 6),
        totpAt(DEMO_TOTP_SECRET, now - 30000, 30, 6),
        totpAt(DEMO_TOTP_SECRET, now + 30000, 30, 6),
      ]);
      if (codes.includes(entered)) {
        LS.token = bytesToHex(randomBytes(24));
        $('totpResult').innerHTML =
          '<div class="ok"><strong>Signed in.</strong> Password + a valid second factor — that’s a legitimate login. ' +
          'A server would now issue a session cookie. Head to Stage 03 to see why that cookie is the real prize.</div>';
      } else {
        $('totpResult').innerHTML =
          '<div class="err"><strong>Code rejected.</strong> That’s what an attacker without the authenticator sees — the password alone gets them nowhere.</div>';
      }
    });
  }
}

/* ------------------------------------------------------ Stage 3: session */
function initSession() {
  if (!LS.token) LS.token = bytesToHex(randomBytes(24));
  const token = LS.token;
  $('sessCookie').textContent = 'demo_session = ' + token;
  const ta = $('replayToken');
  if (ta && !ta.value) ta.value = token;

  const show = (html) => { const o = $('replayOut'); o.style.display = 'block'; o.innerHTML = html; };
  const DATA =
    '  account_holder : ExampleCorp demo user\n' +
    '  account_balance: $14,204.55\n' +
    '  ssn_last4      : 0097\n' +
    '  role           : finance-admin';

  const none = $('replayNone');
  if (none && !none.dataset.wired) {
    none.dataset.wired = '1';
    none.addEventListener('click', () => {
      show('$ GET /api/me   <span class="dim">(no cookie)</span>\n' +
        '&rarr; HTTP <span class="r">401 Unauthorized</span>\n' +
        '  { "error": "authentication required" }\n\n' +
        '<span class="dim">As expected: with no session, the server locks you out.</span>');
    });
  }
  const go = $('replayGo');
  if (go && !go.dataset.wired) {
    go.dataset.wired = '1';
    go.addEventListener('click', () => {
      const presented = ($('replayToken').value || '').trim();
      if (presented === token && token) {
        show('$ GET /api/me   <span class="dim">Cookie: demo_session=&lt;stolen&gt;</span>\n' +
          '&rarr; HTTP <span class="g">200 OK</span>\n' + esc(DATA) + '\n\n' +
          '<span class="g">Access granted on the strength of the token alone.</span>\n' +
          '<span class="dim">No password. No 2FA code. The second factor was never re-checked.</span>');
      } else {
        show('$ GET /api/me   <span class="dim">Cookie: demo_session=' + esc(presented.slice(0, 12)) + '…</span>\n' +
          '&rarr; HTTP <span class="r">401 Unauthorized</span>\n' +
          '  { "error": "invalid session" }\n\n' +
          '<span class="dim">That token isn’t valid. Paste the real demo_session value above to see the replay succeed.</span>');
      }
    });
  }
}

/* ------------------------------------------------------ Stage 4: passkey */
function initPasskey() {
  const originEl = $('originName');
  if (originEl) originEl.textContent = location.origin;
  const reg = $('pkRegister');
  const auth = $('pkAuth');
  const out = $('pkResult');
  if (!reg || reg.dataset.wired) return;
  reg.dataset.wired = '1';

  const supported = !!(window.PublicKeyCredential && navigator.credentials && navigator.credentials.create);
  if (!supported) {
    out.innerHTML = '<div class="err">This browser or device doesn’t expose the WebAuthn API, so the passkey ceremony can’t run here. Try a current Chrome, Edge, Safari, or Firefox on a device with a screen lock or security key.</div>';
    reg.disabled = true;
    return;
  }
  if (LS.passkeyId) auth.disabled = false;

  reg.addEventListener('click', async () => {
    out.innerHTML = '<div class="note">Waiting for your device… approve the prompt (Windows Hello, Touch ID, screen lock, or security key).</div>';
    try {
      const cred = await navigator.credentials.create({
        publicKey: {
          challenge: randomBytes(32),
          rp: { name: 'ExampleCorp Training Lab' }, // id defaults to this exact domain
          user: {
            id: randomBytes(16),
            name: 'victim@examplecorp.test',
            displayName: 'ExampleCorp demo user',
          },
          pubKeyCredParams: [
            { type: 'public-key', alg: -7 },   // ES256
            { type: 'public-key', alg: -257 }, // RS256
          ],
          authenticatorSelection: { userVerification: 'preferred', residentKey: 'preferred' },
          timeout: 60000,
          attestation: 'none',
        },
      });
      LS.passkeyId = b64urlFromBytes(new Uint8Array(cred.rawId));
      auth.disabled = false;
      out.innerHTML = '<div class="ok"><strong>Passkey registered.</strong> A key pair was created on your device and bound to <code>' +
        esc(location.origin) + '</code>. The private key never left your device. Now try <strong>Sign in with passkey</strong>.</div>';
    } catch (e) {
      out.innerHTML = '<div class="err"><strong>Registration cancelled.</strong> (' + esc(e.name || 'error') +
        ') No key was created. That’s fine — the point is that the browser, not a web page, controls this ceremony.</div>';
    }
  });

  auth.addEventListener('click', async () => {
    out.innerHTML = '<div class="note">Waiting for your device… approve the prompt to sign the challenge.</div>';
    try {
      const allow = LS.passkeyId ? [{ type: 'public-key', id: bytesFromB64url(LS.passkeyId) }] : [];
      const assertion = await navigator.credentials.get({
        publicKey: {
          challenge: randomBytes(32),
          allowCredentials: allow,
          userVerification: 'preferred',
          timeout: 60000,
        },
      });
      void assertion;
      out.innerHTML = '<div class="ok"><strong>Signed in with the passkey.</strong> Your device signed a fresh challenge, and the signature is bound to <code>' +
        esc(location.origin) + '</code>. A look-alike page on any other domain could not have produced it — there is nothing here to phish.</div>';
    } catch (e) {
      out.innerHTML = '<div class="err"><strong>Sign-in cancelled.</strong> (' + esc(e.name || 'error') + ')</div>';
    }
  });
}

/* ----------------------------------------------------------- Stage 5: QR */
function initQR() {
  const box = $('qrbox');
  const target = location.origin + location.pathname + '#portal';
  $('qrTarget').textContent = target;
  if (box.dataset.done === target) return;
  try {
    const qr = qrcode(0, 'M');
    qr.addData(target);
    qr.make();
    box.innerHTML = qr.createSvgTag({ cellSize: 6, margin: 1, scalable: true });
    box.dataset.done = target;
  } catch (e) {
    box.innerHTML = '<span class="small muted">QR library didn’t load. The code would point to:<br>' + esc(target) + '</span>';
  }
}

/* -------------------------------------------------------------- router */
const VIEWS = ['hub', 'portal', 'totp', 'session', 'passkey', 'qr'];
function route() {
  let v = (location.hash || '').replace('#', '');
  if (!VIEWS.includes(v)) v = 'hub';
  VIEWS.forEach((x) => $('view-' + x).classList.toggle('active', x === v));
  document.querySelectorAll('#stagenav a').forEach((a) =>
    a.classList.toggle('active', a.dataset.v === v));
  window.scrollTo(0, 0);

  if (v === 'portal') initPortal();
  if (v === 'totp') { initTotp(); startLiveCode(); } else { stopLiveCode(); }
  if (v === 'session') initSession();
  if (v === 'passkey') initPasskey();
  if (v === 'qr') initQR();
}
window.addEventListener('hashchange', route);
route();
