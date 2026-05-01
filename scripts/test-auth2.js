const mysql = require('mysql2/promise');
const crypto = require('crypto');

const SECRET_KEY = 'eztor-prod-2026-a1b2c3d4e5f6g7h8i9j0';

(async () => {
  // Step 1: Get captcha
  console.log('=== Step 1: Get captcha ===');
  const captchaRes = await fetch('https://eztor.dogeggcode.cyou/api/captcha');
  const captchaData = await captchaRes.json();
  console.log('Captcha response keys:', Object.keys(captchaData));
  const captchaImage = captchaData.image || captchaData.data?.image;
  const captchaHash = captchaData.hash || captchaData.data?.hash;
  const captchaTimestamp = captchaData.timestamp || captchaData.data?.timestamp;
  console.log('Got captcha hash:', captchaHash ? captchaHash.substring(0,20)+'...' : 'NONE');
  console.log('Got captcha timestamp:', captchaTimestamp);
  
  // Get CSRF cookies
  const csrfCookies = captchaRes.headers.get('set-cookie');
  console.log('Captcha Set-Cookie:', csrfCookies ? csrfCookies.substring(0,100)+'...' : 'none');

  // Step 2: Get CSRF token
  console.log('\n=== Step 2: Get CSRF ===');
  const csrfRes = await fetch('https://eztor.dogeggcode.cyou/api/auth/csrf');
  const csrfData = await csrfRes.json();
  const csrfToken = csrfData.csrfToken;
  console.log('CSRF token:', csrfToken ? csrfToken.substring(0,20)+'...' : 'NONE');
  
  const csrfSetCookie = csrfRes.headers.get('set-cookie');
  console.log('CSRF Set-Cookie:', csrfSetCookie ? csrfSetCookie.substring(0,100)+'...' : 'none');

  // Step 3: Login with dummy captcha (we know the hash but not the text)
  // Since we can't read the captcha, let's just try without it and see the error
  console.log('\n=== Step 3: Login attempt (without captcha) ===');
  const loginRes = await fetch('https://eztor.dogeggcode.cyou/api/auth/signin/credentials', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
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
  const loginBody = await loginRes.text();
  console.log('Login response:', loginBody.substring(0, 300));
  
  const loginCookies = loginRes.headers.get('set-cookie');
  console.log('Login Set-Cookie:', loginCookies || 'NONE');

  // Step 4: Try with captcha fields but wrong captcha text
  console.log('\n=== Step 4: Login with captcha fields (wrong text) ===');
  const loginRes2 = await fetch('https://eztor.dogeggcode.cyou/api/auth/signin/credentials', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      username: 'creator',
      password: 'creator987',
      csrfToken: csrfToken,
      captchaInput: 'test',
      captchaHash: captchaHash,
      captchaTimestamp: String(captchaTimestamp),
      callbackUrl: 'https://eztor.dogeggcode.cyou',
      json: 'true',
    }).toString(),
    redirect: 'manual',
  });
  
  console.log('Login status:', loginRes2.status);
  const loginBody2 = await loginRes2.text();
  console.log('Login response:', loginBody2.substring(0, 300));
})().catch(e => { console.error(e); process.exit(1); });
