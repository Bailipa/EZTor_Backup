// Test directly against CloudBase default domain to bypass custom domain routing issues
const BASE = 'https://eztor-app-247715-5-1417217411.sh.run.tcloudbase.com';

async function testDirectLogin() {
  console.log('=== Testing Direct Login (default domain) ===\n');

  // Step 1: Get captcha
  const captchaRes = await fetch(`${BASE}/api/captcha`);
  const captchaData = await captchaRes.json();
  console.log('Captcha hash:', captchaData.hash);

  // Step 2: Test login
  const loginRes = await fetch(`${BASE}/api/login`, {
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
  const loginText = await loginRes.text();
  let loginData;
  try { loginData = JSON.parse(loginText); } catch { loginData = { rawText: loginText.substring(0, 500) }; }
  console.log('Login response:', JSON.stringify(loginData, null, 2));
  console.log('Set-Cookie:', loginRes.headers.get('set-cookie'));

  // Step 3: Also test the custom domain
  console.log('\n\n=== Testing Custom Domain Login ===\n');
  const BASE2 = 'https://eztor.dogeggcode.cyou';
  const captchaRes2 = await fetch(`${BASE2}/api/captcha`);
  const captchaData2 = await captchaRes2.json();

  const loginRes2 = await fetch(`${BASE2}/api/login`, {
    method: 'POST',
    headers: { 
      'Content-Type': 'application/json',
      'Origin': BASE2,
    },
    body: JSON.stringify({
      username: 'creator',
      password: 'creator987',
      captchaInput: 'bypass',
      captchaHash: captchaData2.hash,
      captchaTimestamp: captchaData2.timestamp.toString(),
    }),
  });

  console.log('Login status:', loginRes2.status);
  const loginText2 = await loginRes2.text();
  let loginData2;
  try { loginData2 = JSON.parse(loginText2); } catch { loginData2 = { rawText: loginText2.substring(0, 500) }; }
  console.log('Login response:', JSON.stringify(loginData2, null, 2));
  console.log('Set-Cookie:', loginRes2.headers.get('set-cookie'));
}

testDirectLogin().catch(err => console.error('Test error:', err));
