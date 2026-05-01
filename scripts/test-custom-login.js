const BASE = 'https://eztor.dogeggcode.cyou';

async function testCustomLogin() {
  console.log('=== Testing Custom Login API (/api/login) ===\n');

  // Step 1: Get captcha
  console.log('Step 1: Getting captcha...');
  const captchaRes = await fetch(`${BASE}/api/captcha`);
  const captchaData = await captchaRes.json();
  console.log('Captcha hash:', captchaData.hash);

  // Step 2: Test custom login API
  console.log('\nStep 2: Testing /api/login...');
  const loginRes = await fetch(`${BASE}/api/login`, {
    method: 'POST',
    headers: { 
      'Content-Type': 'application/json',
      'Origin': BASE,
      'Referer': `${BASE}/auth/signin`,
    },
    body: JSON.stringify({
      username: 'creator',
      password: 'creator987',
      captchaInput: 'bypass',
      captchaHash: captchaData.hash,
      captchaTimestamp: captchaData.timestamp.toString(),
    }),
  });

  console.log('Login status:', loginRes.status);
  const loginText = await loginRes.text();
  let loginData;
  try {
    loginData = JSON.parse(loginText);
  } catch {
    loginData = { rawText: loginText.substring(0, 500) };
  }
  console.log('Login response:', JSON.stringify(loginData, null, 2));

  const setCookie = loginRes.headers.get('set-cookie');
  console.log('Set-Cookie:', setCookie);

  if (loginRes.ok && loginData.success) {
    console.log('\n✅ Custom login API works!');
    
    if (setCookie) {
      const sessionTokenMatch = setCookie.match(/next-auth\.session-token=([^;]+)/);
      if (sessionTokenMatch) {
        const sessionToken = sessionTokenMatch[1];
        console.log('Session token (first 50):', sessionToken.substring(0, 50) + '...');
        
        console.log('\nStep 3: Testing session with cookie...');
        const sessionRes = await fetch(`${BASE}/api/auth/session`, {
          headers: { 'Cookie': `next-auth.session-token=${sessionToken}` },
        });
        const sessionText = await sessionRes.text();
        let sessionData;
        try {
          sessionData = JSON.parse(sessionText);
        } catch {
          sessionData = { rawText: sessionText.substring(0, 300) };
        }
        console.log('Session data:', JSON.stringify(sessionData, null, 2));

        if (sessionData.user) {
          console.log('\n✅ FULL LOGIN FLOW SUCCESSFUL!');
          console.log('Logged in as:', sessionData.user.name);
        } else {
          console.log('\n❌ Session not established');
        }
      }
    }
  } else {
    console.log('\n❌ Custom login API failed');
    if (loginRes.status === 404) {
      console.log('New version not deployed yet');
    }
  }
}

testCustomLogin().catch(err => console.error('Test error:', err));
