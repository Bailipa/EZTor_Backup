const BASE = 'https://eztor.dogeggcode.cyou';

// Simple cookie jar
const cookieJar = {};

function saveCookies(setCookieHeader) {
  if (!setCookieHeader) return;
  // May be an array or single string
  const headers = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
  for (const h of headers) {
    const parts = h.split(';')[0]; // get name=value part
    const [name, ...valParts] = parts.split('=');
    cookieJar[name.trim()] = valParts.join('=').trim();
  }
}

function getCookieString() {
  return Object.entries(cookieJar).map(([k, v]) => `${k}=${v}`).join('; ');
}

async function testFullLogin() {
  console.log('=== Full Login Flow Test (with Cookie Jar) ===\n');

  // Step 1: Get CSRF token (this sets the csrf cookie)
  console.log('Step 1: Getting CSRF token...');
  const csrfRes = await fetch(`${BASE}/api/auth/csrf`);
  const csrfData = await csrfRes.json();
  const csrfToken = csrfData.csrfToken;
  console.log('CSRF token:', csrfToken);
  
  const rawSetCookie = csrfRes.headers.get('set-cookie');
  console.log('Raw Set-Cookie:', rawSetCookie);
  saveCookies(rawSetCookie);
  console.log('Cookie jar after CSRF:', JSON.stringify(cookieJar, null, 2));

  // Step 2: Get captcha
  console.log('\nStep 2: Getting captcha...');
  const captchaRes = await fetch(`${BASE}/api/captcha`);
  const captchaData = await captchaRes.json();
  console.log('Captcha hash:', captchaData.hash);

  // Step 3: Login - send cookies back!
  console.log('\nStep 3: Attempting login (with cookies)...');
  const cookieStr = getCookieString();
  console.log('Sending cookies:', cookieStr);
  
  const loginBody = new URLSearchParams({
    username: 'creator',
    password: 'creator987',
    csrfToken: csrfToken,
    captchaInput: 'bypass',
    captchaHash: captchaData.hash,
    captchaTimestamp: captchaData.timestamp,
  });

  const loginRes = await fetch(`${BASE}/api/auth/signin`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Cookie': cookieStr,
    },
    body: loginBody.toString(),
    redirect: 'manual',
  });

  console.log('Login response status:', loginRes.status);
  
  const loginSetCookie = loginRes.headers.get('set-cookie');
  console.log('Set-Cookie:', loginSetCookie);
  saveCookies(loginSetCookie);

  const location = loginRes.headers.get('location');
  console.log('Location:', location);

  const loginText = await loginRes.text();
  console.log('Response body (first 300):', loginText.substring(0, 300));

  // Step 4: Check session with all cookies
  console.log('\nStep 4: Checking session...');
  const sessionCookieStr = getCookieString();
  console.log('Session request cookies:', sessionCookieStr);
  
  const sessionRes = await fetch(`${BASE}/api/auth/session`, {
    headers: {
      'Cookie': sessionCookieStr,
    },
  });
  const sessionData = await sessionRes.json();
  console.log('Session data:', JSON.stringify(sessionData, null, 2));

  if (sessionData.user) {
    console.log('\n✅ LOGIN SUCCESSFUL! User:', sessionData.user);
  } else {
    console.log('\n❌ Login failed - no session user');
    console.log('\nDiagnosing: Login redirected to', location);
    if (location && location.includes('csrf=true')) {
      console.log('CSRF validation is still failing. The %7C fix may not be active yet.');
      console.log('The deployed version might still be the old code. Checking...');
    }
  }
}

testFullLogin().catch(err => console.error('Test error:', err));
