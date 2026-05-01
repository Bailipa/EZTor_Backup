const BASE = 'https://eztor.dogeggcode.cyou';

async function test() {
  console.log('=== Testing /api/auth/custom-login ===\n');

  // Get captcha
  const captchaRes = await fetch(`${BASE}/api/captcha`);
  const captchaData = await captchaRes.json();
  console.log('Captcha OK, hash:', captchaData.hash.substring(0, 20) + '...');

  // Test custom-login
  const loginRes = await fetch(`${BASE}/api/auth/custom-login`, {
    method: 'POST',
    headers: { 
      'Content-Type': 'application/json',
      'Origin': BASE,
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
  const text = await loginRes.text();
  let data;
  try { data = JSON.parse(text); } catch { data = { raw: text.substring(0, 300) }; }
  console.log('Response:', JSON.stringify(data, null, 2));
  
  const setCookie = loginRes.headers.get('set-cookie');
  console.log('Set-Cookie:', setCookie);

  if (data.success) {
    // Test session
    const tokenMatch = setCookie?.match(/next-auth\.session-token=([^;]+)/);
    if (tokenMatch) {
      const sessionRes = await fetch(`${BASE}/api/auth/session`, {
        headers: { 'Cookie': `next-auth.session-token=${tokenMatch[1]}` },
      });
      const sessionData = await sessionRes.json();
      console.log('\nSession:', JSON.stringify(sessionData, null, 2));
      console.log(sessionData.user ? '\n✅ LOGIN WORKS!' : '\n❌ Session not valid');
    }
  }
}

test().catch(e => console.error(e));
