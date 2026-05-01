const bcrypt = require('bcryptjs');
const mysql = require('mysql2/promise');

(async () => {
  const c = await mysql.createConnection({
    host: 'sh-cynosdbmysql-grp-cb8ax5ps.sql.tencentcdb.com',
    port: 25953,
    user: 'eztor_app',
    password: 'Eztor2026Secure!@#',
    database: 'ai-native-d0gjn1krn34e8f051'
  });
  
  const [r] = await c.execute('SELECT id, username, password FROM User WHERE username="creator"');
  console.log('User found:', r.length > 0);
  
  if (r[0]) {
    const valid = await bcrypt.compare('creator987', r[0].password);
    console.log('Password match:', valid);
  }
  
  await c.end();
})().catch(e => { console.error(e); process.exit(1); });
