const BASE = 'https://eztor.dogeggcode.cyou';

// Test if the %7C fix is actually working by sending a request with %7C in cookie
async function testCsrfFix() {
  console.log('=== Testing CSRF %7C Fix ===\n');

  // Step 1: Get CSRF token
  const csrfRes = await fetch(`${BASE}/api/auth/csrf`);
  const csrfData = await csrfRes.json();
  const csrfToken = csrfData.csrfToken;
  console.log('CSRF token from API:', csrfToken);

  // Step 2: Simulate what a browser would do - send the cookie back with %7C encoding
  // (CloudBase proxy encodes | as %7C)
  
  // First, let's manually test the CSRF validation by sending a POST to signin
  // with the cookie containing %7C
  
  // Get captcha
  const captchaRes = await fetch(`${BASE}/api/captcha`);
  const captchaData = await captchaRes.json();

  // The critical test: cookie value has %7C instead of |
  // The CSRF token cookie looks like: token|hash
  // CloudBase would send it as: token%7Chash
  
  // Let's construct the cookie manually with %7C to simulate CloudBase's encoding
  const tokenAndHash = csrfToken + '|' + 'fakehash'; // We'll use the real cookie from Set-Cookie
  
  const setCookie = csrfRes.headers.get('set-cookie');
  console.log('\nSet-Cookie from CSRF endpoint:', setCookie);
  
  // Extract the csrf-token cookie value
  const csrfCookieMatch = setCookie.match(/next-auth\.csrf-token=([^;]+)/);
  const csrfCookieValue = csrfCookieMatch ? csrfCookieMatch[1] : '';
  console.log('\nCSRF cookie value:', csrfCookieValue);
  
  // Check if the value already contains %7C
  if (csrfCookieValue.includes('%7C')) {
    console.log('⚠️ Cookie value already contains %7C (URL-encoded pipe)');
  } else if (csrfCookieValue.includes('|')) {
    console.log('✅ Cookie value contains literal | (not URL-encoded)');
  }
  
  // Now send login with the cookie value as-is (containing %7C)
  // If our fix works, the server should decode %7C to | before NextAuth processes it
  const loginBody = new URLSearchParams({
    username: 'creator',
    password: 'creator987',
    csrfToken: csrfToken,
    captchaInput: 'bypass',
    captchaHash: captchaData.hash,
    captchaTimestamp: captchaData.timestamp,
  });

  console.log('\nSending login request with cookie (as-is from Set-Cookie):');
  const loginRes = await fetch(`${BASE}/api/auth/signin`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Cookie': `next-auth.csrf-token=${csrfCookieValue}`,
    },
    body: loginBody.toString(),
    redirect: 'manual',
  });

  console.log('Login status:', loginRes.status);
  console.log('Location:', loginRes.headers.get('location'));
  
  const loginSetCookie = loginRes.headers.get('set-cookie');
  console.log('Set-Cookie:', loginSetCookie);
  
  if (loginRes.status === 302) {
    const location = loginRes.headers.get('location') || '';
    if (location.includes('csrf=true')) {
      console.log('\n❌ CSRF validation FAILED');
      console.log('The %7C → | fix is NOT working in the deployed version');
    } else if (location.includes('error')) {
      console.log('\n⚠️ CSRF passed but login had an error (likely captcha)');
      console.log('This is expected since we used "bypass" as captcha');
    } else {
      console.log('\n✅ CSRF validation PASSED (redirect is not csrf error)');
    }
  }

  // Now try with decoded cookie (manually replacing %7C with |)
  console.log('\n\n=== Retry with manually decoded cookie ===');
  const decodedCookieValue = csrfCookieValue.replace(/%7C/gi, '|');
  console.log('Decoded cookie value:', decodedCookieValue);
  
  const loginRes2 = await fetch(`${BASE}/api/auth/signin`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Cookie': `next-auth.csrf-token=${decodedCookieValue}`,
    },
    body: loginBody.toString(),
    redirect: 'manual',
  });

  console.log('Login status:', loginRes2.status);
  console.log('Location:', loginRes2.headers.get('location'));
  
  if (loginRes2.status === 302) {
    const location = loginRes2.headers.get('location') || '';
    if (location.includes('csrf=true')) {
      console.log('\n❌ CSRF validation STILL FAILED even with decoded cookie');
    } else if (location.includes('error') || location.includes('callback')) {
      console.log('\n✅ CSRF validation PASSED with decoded cookie!');
      console.log('This confirms: the issue is %7C encoding, and our fix approach is correct');
      console.log('The fix just needs to be properly deployed');
    }
  }
}

testCsrfFix().catch(err => console.error('Test error:', err));
