const mysql = require('mysql2/promise');

(async () => {
  // Test 1: Check if auth endpoint is reachable
  console.log('=== Test 1: Auth endpoint ===');
  try {
    const res = await fetch('https://eztor.dogeggcode.cyou/api/auth/session');
    const data = await res.json();
    console.log('Session response:', JSON.stringify(data));
  } catch (e) {
    console.error('Session fetch error:', e.message);
  }

  // Test 2: Check providers
  console.log('\n=== Test 2: Auth providers ===');
  try {
    const res = await fetch('https://eztor.dogeggcode.cyou/api/auth/providers');
    const data = await res.json();
    console.log('Providers:', JSON.stringify(data));
  } catch (e) {
    console.error('Providers fetch error:', e.message);
  }

  // Test 3: Check CSRF token
  console.log('\n=== Test 3: CSRF token ===');
  try {
    const res = await fetch('https://eztor.dogeggcode.cyou/api/auth/csrf');
    const data = await res.json();
    console.log('CSRF:', JSON.stringify(data));
  } catch (e) {
    console.error('CSRF fetch error:', e.message);
  }

  // Test 4: Try login
  console.log('\n=== Test 4: Login attempt ===');
  try {
    // First get CSRF token
    const csrfRes = await fetch('https://eztor.dogeggcode.cyou/api/auth/csrf');
    const csrfData = await csrfRes.json();
    const csrfToken = csrfData.csrfToken;
    console.log('Got CSRF token:', csrfToken ? 'yes' : 'no');
    
    // Get cookies from CSRF response
    const setCookieHeader = csrfRes.headers.get('set-cookie');
    console.log('Set-Cookie from CSRF:', setCookieHeader || 'none');
    
    const cookie = setCookieHeader ? setCookieHeader.split(';')[0] : '';
    
    // Now try login
    const loginRes = await fetch('https://eztor.dogeggcode.cyou/api/auth/signin/credentials', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Cookie': cookie,
      },
      body: new URLSearchParams({
        username: 'creator',
        password: 'creator987',
        csrfToken: csrfToken,
        callbackUrl: 'https://eztor.dogeggcode.cyou',
        json: 'true',
      }).toString(),
      redirect: 'manual',
    });
    
    console.log('Login status:', loginRes.status);
    console.log('Login headers:', JSON.stringify(Object.fromEntries(loginRes.headers.entries())));
    
    const loginCookies = loginRes.headers.get('set-cookie');
    console.log('Set-Cookie from login:', loginCookies || 'none');
    
    if (loginRes.status === 200) {
      try {
        const body = await loginRes.json();
        console.log('Login body:', JSON.stringify(body));
      } catch {
        const text = await loginRes.text();
        console.log('Login text:', text.substring(0, 500));
      }
    }
  } catch (e) {
    console.error('Login error:', e.message);
  }
})().catch(e => { console.error(e); process.exit(1); });
