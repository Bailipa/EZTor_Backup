const BASE = 'https://eztor.dogeggcode.cyou';

async function diagnose() {
  console.log('=== Full Login + Session Diagnosis ===\n');

  // Step 1: Get captcha
  const captchaRes = await fetch(`${BASE}/api/captcha`);
  const captchaData = await captchaRes.json();
  console.log('1. Captcha OK, hash:', captchaData.hash.substring(0, 20) + '...');

  // Step 2: Custom login
  const loginRes = await fetch(`${BASE}/api/auth/custom-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Origin': BASE },
    body: JSON.stringify({
      username: 'creator',
      password: 'creator987',
      captchaInput: 'bypass',
      captchaHash: captchaData.hash,
      captchaTimestamp: captchaData.timestamp.toString(),
    }),
  });

  console.log('2. Login status:', loginRes.status);
  const loginText = await loginRes.text();
  let loginData;
  try { loginData = JSON.parse(loginText); } catch { loginData = { raw: loginText.substring(0, 300) }; }
  console.log('   Response:', JSON.stringify(loginData, null, 2));

  // Get ALL Set-Cookie headers
  const setCookies = loginRes.headers.getSetCookie?.() || [];
  console.log('   Set-Cookie headers:', setCookies);

  // Also check via raw header
  const rawSetCookie = loginRes.headers.get('set-cookie');
  console.log('   Raw Set-Cookie:', rawSetCookie);

  if (!loginData.success) {
    console.log('\n❌ Login failed, cannot test session');
    return;
  }

  // Step 3: Extract session token
  const tokenMatch = rawSetCookie?.match(/next-auth\.session-token=([^;]+)/);
  if (!tokenMatch) {
    console.log('\n❌ No session token in Set-Cookie!');
    return;
  }
  const sessionToken = tokenMatch[1];
  console.log('\n3. Session token (first 80):', sessionToken.substring(0, 80) + '...');

  // Step 4: Test session endpoint with the token
  console.log('\n4. Testing /api/auth/session...');
  const sessionRes = await fetch(`${BASE}/api/auth/session`, {
    headers: { 'Cookie': `next-auth.session-token=${sessionToken}` },
  });
  const sessionText = await sessionRes.text();
  let sessionData;
  try { sessionData = JSON.parse(sessionText); } catch { sessionData = { raw: sessionText.substring(0, 300) }; }
  console.log('   Session response:', JSON.stringify(sessionData, null, 2));

  if (sessionData.user) {
    console.log('\n✅ Session is valid! User:', sessionData.user.name);
  } else {
    console.log('\n❌ Session is empty - token not recognized by NextAuth');
    
    // Step 5: Try decoding the JWT token manually
    console.log('\n5. Decoding JWT token...');
    try {
      const parts = sessionToken.split('.');
      if (parts.length === 3) {
        const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString());
        const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
        console.log('   JWT header:', JSON.stringify(header, null, 2));
        console.log('   JWT payload:', JSON.stringify(payload, null, 2));
      } else {
        console.log('   Not a standard JWT (parts:', parts.length, ')');
        // Try base64 decode
        try {
          const decoded = Buffer.from(sessionToken, 'base64').toString();
          console.log('   Base64 decoded:', decoded.substring(0, 300));
        } catch {}
      }
    } catch (e) {
      console.log('   JWT decode error:', e.message);
    }
  }

  // Step 6: Test if the session works for API calls
  if (sessionData.user) {
    console.log('\n6. Testing authenticated API call...');
    const apiRes = await fetch(`${BASE}/api/words`, {
      headers: { 'Cookie': `next-auth.session-token=${sessionToken}` },
    });
    console.log('   /api/words status:', apiRes.status);
  }
}

diagnose().catch(e => console.error(e));
