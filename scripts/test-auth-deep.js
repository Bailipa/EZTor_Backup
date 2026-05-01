/**
 * 深度排查 NextAuth 在 CloudBase 代理下的问题
 */
const http = require('http');
const https = require('https');

const BASE = 'https://eztor.dogeggcode.cyou';

// Helper: fetch with full cookie jar
class CookieJar {
  constructor() { this.cookies = new Map(); }
  
  add(setCookieHeader) {
    if (!setCookieHeader) return;
    // Handle multiple Set-Cookie headers (may be comma-separated in fetch)
    const cookies = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
    for (const raw of cookies) {
      const parts = raw.split(',');
      for (const part of parts) {
        const nameVal = part.split(';')[0].trim();
        const eq = nameVal.indexOf('=');
        if (eq > 0) {
          const name = nameVal.substring(0, eq);
          this.cookies.set(name, nameVal);
        }
      }
    }
  }
  
  toString() {
    return Array.from(this.cookies.values()).join('; ');
  }
  
  list() {
    return Array.from(this.cookies.keys());
  }
}

async function debugFetch(url, options = {}) {
  const jar = options.jar || new CookieJar();
  const headers = { ...(options.headers || {}) };
  const cookieStr = jar.toString();
  if (cookieStr) headers['Cookie'] = cookieStr;
  
  const res = await fetch(url, {
    ...options,
    headers,
    redirect: 'manual',
  });
  
  // Collect all Set-Cookie headers
  const allSetCookies = [];
  res.headers.forEach((value, key) => {
    if (key.toLowerCase() === 'set-cookie') allSetCookies.push(value);
  });
  for (const sc of allSetCookies) jar.add(sc);
  
  // Also try the combined header
  const combinedSetCookie = res.headers.get('set-cookie');
  if (combinedSetCookie) jar.add(combinedSetCookie);
  
  return { res, jar };
}

(async () => {
  const jar = new CookieJar();
  
  // ========== Test 1: CSRF ==========
  console.log('=== Test 1: Get CSRF token ===');
  const { res: csrfRes, jar: jar1 } = await debugFetch(`${BASE}/api/auth/csrf`, { jar });
  const csrfData = await csrfRes.json();
  const csrfToken = csrfData.csrfToken;
  console.log('CSRF token:', csrfToken ? 'OK (' + csrfToken.substring(0, 16) + '...)' : 'FAILED');
  console.log('Cookies after CSRF:', jar1.list());
  
  // ========== Test 2: Captcha ==========
  console.log('\n=== Test 2: Get Captcha ===');
  const { res: captchaRes, jar: jar2 } = await debugFetch(`${BASE}/api/captcha`, { jar: jar1 });
  const captchaData = await captchaRes.json();
  const captchaHash = captchaData.hash;
  const captchaTimestamp = captchaData.timestamp;
  console.log('Captcha:', captchaHash ? 'OK' : 'FAILED');
  console.log('Cookies after captcha:', jar2.list());
  
  // ========== Test 3: Login with proper cookies ==========
  console.log('\n=== Test 3: Login attempt ===');
  console.log('Sending cookies:', jar2.toString().substring(0, 200));
  
  // We need to solve the captcha - since we can't, we'll use the hash directly
  // But the captcha text is unknown, so the captcha validation will fail
  // Let's see what error we get
  const { res: loginRes, jar: jar3 } = await debugFetch(`${BASE}/api/auth/signin/credentials`, {
    jar: jar2,
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      username: 'tester',
      password: 'tester987',
      csrfToken,
      captchaInput: 'xxxx',  // wrong captcha text
      captchaHash,
      captchaTimestamp: String(captchaTimestamp),
      callbackUrl: BASE,
      json: 'true',
    }).toString(),
  });
  
  const loginStatus = loginRes.status;
  const loginBody = await loginRes.text();
  console.log('Login status:', loginStatus);
  console.log('Login body:', loginBody.substring(0, 500));
  console.log('Cookies after login:', jar3.list());
  
  // Check if session token was set
  const hasSession = jar3.list().some(n => n.includes('session-token'));
  console.log('Has session token:', hasSession);
  
  // ========== Test 4: Check what the login response headers look like ==========
  console.log('\n=== Test 4: Login response headers ===');
  const loginHeaders = {};
  loginRes.headers.forEach((value, key) => {
    loginHeaders[key] = value;
  });
  console.log('Response headers:', JSON.stringify(loginHeaders, null, 2));
  
  // ========== Test 5: Check if the issue is the cookie Path/Domain ==========
  console.log('\n=== Test 5: Cookie details ===');
  for (const [name, value] of jar3.cookies) {
    console.log(`  ${name}: ${value.substring(0, 60)}...`);
  }
  
  // ========== Test 6: Try session endpoint with all cookies ==========
  console.log('\n=== Test 6: Session check ===');
  const { res: sessionRes } = await debugFetch(`${BASE}/api/auth/session`, { jar: jar3 });
  const sessionData = await sessionRes.json();
  console.log('Session:', JSON.stringify(sessionData));
  
  // ========== Test 7: Check CloudBase proxy headers ==========
  console.log('\n=== Test 7: Response headers analysis ===');
  console.log('Server:', loginHeaders['server']);
  console.log('X-Cloudbase headers present:', !!loginHeaders['x-cloudbase-request-id']);
  console.log('Set-Cookie raw:', loginHeaders['set-cookie'] || 'NONE');
  
  // ========== Test 8: Direct session test without login ==========
  console.log('\n=== Test 8: Raw session test (no cookies) ===');
  const rawSessionRes = await fetch(`${BASE}/api/auth/session`);
  const rawSession = await rawSessionRes.json();
  console.log('Raw session (no cookies):', JSON.stringify(rawSession));
  
  // ========== Test 9: Check if NEXTAUTH_URL matches ==========
  console.log('\n=== Test 9: Environment check ===');
  const envRes = await fetch(`${BASE}/api/auth/providers`);
  const envData = await envRes.json();
  console.log('Providers:', JSON.stringify(envData));
})().catch(e => { console.error('Fatal error:', e); process.exit(1); });
