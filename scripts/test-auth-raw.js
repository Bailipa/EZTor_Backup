/**
 * 使用 Node.js 原始 HTTP 请求测试，绕过 fetch API 限制
 */
const https = require('https');

function rawRequest(url, options = {}) {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url);
    const req = https.request({
      hostname: urlObj.hostname,
      path: urlObj.pathname + urlObj.search,
      method: options.method || 'GET',
      headers: options.headers || {},
    }, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        // Collect ALL set-cookie headers (node http returns them as array)
        const setCookies = res.headers['set-cookie'] || [];
        resolve({
          status: res.statusCode,
          headers: res.headers,
          setCookies,
          body,
        });
      });
    });
    req.on('error', reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

(async () => {
  const BASE = 'eztor.dogeggcode.cyou';
  
  // Step 1: Get CSRF
  console.log('=== Step 1: CSRF ===');
  const csrfRes = await rawRequest(`https://${BASE}/api/auth/csrf`);
  const csrfData = JSON.parse(csrfRes.body);
  const csrfToken = csrfData.csrfToken;
  const csrfCookies = csrfRes.setCookies;
  console.log('CSRF token:', csrfToken ? 'OK' : 'FAILED');
  console.log('Set-Cookie count:', csrfCookies.length);
  csrfCookies.forEach((c, i) => console.log(`  Cookie ${i}:`, c.substring(0, 100) + '...'));
  
  // Build cookie string from response
  const cookieStr1 = csrfCookies.map(c => c.split(';')[0].trim()).join('; ');
  console.log('Cookie string:', cookieStr1.substring(0, 150) + '...');
  
  // Step 2: Get captcha
  console.log('\n=== Step 2: Captcha ===');
  const captchaRes = await rawRequest(`https://${BASE}/api/captcha`, {
    headers: { 'Cookie': cookieStr1 },
  });
  const captchaData = JSON.parse(captchaRes.body);
  const captchaHash = captchaData.hash;
  const captchaTimestamp = captchaData.timestamp;
  console.log('Captcha:', captchaHash ? 'OK' : 'FAILED');
  
  // Step 3: Login
  console.log('\n=== Step 3: Login ===');
  const loginBody = new URLSearchParams({
    username: 'tester',
    password: 'tester987',
    csrfToken,
    captchaInput: 'xxxx',
    captchaHash,
    captchaTimestamp: String(captchaTimestamp),
    callbackUrl: `https://${BASE}`,
    json: 'true',
  }).toString();
  
  const loginRes = await rawRequest(`https://${BASE}/api/auth/signin/credentials`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Cookie': cookieStr1,
      'Content-Length': String(loginBody.length),
    },
    body: loginBody,
  });
  
  console.log('Login status:', loginRes.status);
  console.log('Login body:', loginRes.body.substring(0, 300));
  console.log('Login Set-Cookie count:', loginRes.setCookies.length);
  loginRes.setCookies.forEach((c, i) => {
    console.log(`  Cookie ${i}:`, c.substring(0, 150));
  });
  
  // Step 4: If no session cookie, try with correct captcha
  // We can't solve captcha, so let's check if the authorize function was even called
  // by checking the CloudRun logs
  
  // Step 5: Check what CloudBase does with cookies
  console.log('\n=== Step 5: Check CloudBase cookie handling ===');
  // Test if CloudBase strips cookies from the request
  // Send a request with cookies and see if the backend receives them
  const testRes = await rawRequest(`https://${BASE}/api/auth/session`, {
    headers: { 'Cookie': 'test-cookie=123' },
  });
  console.log('Session test status:', testRes.status);
  console.log('Session body:', testRes.body.substring(0, 200));
  
  // Step 6: The real question - does NextAuth even see the CSRF cookie?
  // Let's check by looking at the response when we DON'T send any cookie
  console.log('\n=== Step 6: Login WITHOUT any cookie ===');
  const loginRes2 = await rawRequest(`https://${BASE}/api/auth/signin/credentials`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Content-Length': String(loginBody.length),
    },
    body: loginBody,
  });
  console.log('Login (no cookie) status:', loginRes2.status);
  console.log('Login (no cookie) body:', loginRes2.body.substring(0, 300));
  console.log('Login (no cookie) Set-Cookie count:', loginRes2.setCookies.length);
  loginRes2.setCookies.forEach((c, i) => {
    console.log(`  Cookie ${i}:`, c.substring(0, 150));
  });
})().catch(e => { console.error('Fatal:', e); process.exit(1); });
