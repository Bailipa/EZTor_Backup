// Full login flow test with cookie handling
(async () => {
  const BASE = 'https://eztor.dogeggcode.cyou';
  
  // Step 1: Get CSRF token (collect cookies)
  console.log('=== Step 1: CSRF ===');
  const csrfRes = await fetch(`${BASE}/api/auth/csrf`);
  const csrfData = await csrfRes.json();
  const csrfToken = csrfData.csrfToken;
  const csrfCookies = csrfRes.headers.get('set-cookie');
  console.log('CSRF token OK:', !!csrfToken);
  console.log('CSRF cookies:', csrfCookies ? csrfCookies.substring(0, 150) + '...' : 'none');

  // Step 2: Get captcha
  console.log('\n=== Step 2: Captcha ===');
  const captchaRes = await fetch(`${BASE}/api/captcha`);
  const captchaJson = await captchaRes.json();
  const captchaHash = captchaJson.hash;
  const captchaTimestamp = captchaJson.timestamp;
  console.log('Captcha OK:', !!captchaHash);

  // We can't solve the captcha from script, so we need to bypass it
  // Let's try login with the captcha hash but a dummy text - it will fail
  // But this tells us if the flow works up to the captcha check
  
  // Step 3: Try login WITHOUT captcha (to see the error)
  console.log('\n=== Step 3: Login without captcha ===');
  const cookieStr = csrfCookies ? csrfCookies.split(',').map(c => c.split(';')[0].trim()).join('; ') : '';
  console.log('Sending cookies:', cookieStr.substring(0, 150));
  
  const loginRes = await fetch(`${BASE}/api/auth/signin/credentials`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Cookie': cookieStr,
    },
    body: new URLSearchParams({
      username: 'tester',
      password: 'tester987',
      csrfToken,
      captchaInput: 'bypass',
      captchaHash,
      captchaTimestamp: String(captchaTimestamp),
      callbackUrl: BASE,
      json: 'true',
    }).toString(),
    redirect: 'manual',
  });
  
  console.log('Login status:', loginRes.status);
  const loginCookies = loginRes.headers.get('set-cookie');
  console.log('Login Set-Cookie:', loginCookies || 'NONE');
  
  const loginBody = await loginRes.text();
  console.log('Login body:', loginBody.substring(0, 300));

  // Step 4: If we got session token, test session
  if (loginCookies && loginCookies.includes('session-token')) {
    console.log('\n=== Step 4: Check session ===');
    const allCookies = [cookieStr, loginCookies].join('; ')
      .split(',').map(c => c.split(';')[0].trim()).join('; ');
    
    const sessionRes = await fetch(`${BASE}/api/auth/session`, {
      headers: { 'Cookie': allCookies },
    });
    const sessionData = await sessionRes.json();
    console.log('Session:', JSON.stringify(sessionData));
  } else {
    console.log('\nNo session token received - login may have failed');
  }
})().catch(e => { console.error(e); process.exit(1); });
