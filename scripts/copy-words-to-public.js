/**
 * 从 Word 表（system用户）复制数据到 PublicWord 表
 */
const mysql = require('mysql2/promise');

const DB_HOST = process.env.DB_HOST || 'sh-cynosdbmysql-grp-cb8ax5ps.sql.tencentcdb.com';
const DB_PORT = parseInt(process.env.DB_PORT || '25953');
const DB_USER = process.env.DB_USER || 'eztor_app';
const DB_PASSWORD = process.env.DB_PASSWORD || 'Eztor2026Secure!@#';
const DB_NAME = process.env.DB_NAME || 'ai-native-d0gjn1krn34e8f051';
const SYSTEM_USER_ID = '06fd4595-3a74-11f1-b45c-b8cef6c33b9e';

function generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

function escapeSql(str) {
  if (!str) return '';
  return str.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '\\"');
}

async function main() {
  console.log('🔗 Connecting to MySQL...');
  const connection = await mysql.createConnection({
    host: DB_HOST, port: DB_PORT,
    user: DB_USER, password: DB_PASSWORD,
    database: DB_NAME,
  });
  console.log('✅ Connected!');

  const now = new Date().toISOString().slice(0, 23).replace('T', ' ');
  
  // Get all words from system user
  const [words] = await connection.execute(
    `SELECT id, word, phonetic, pos, translation, example, exampleTranslation FROM Word WHERE userId = ?`,
    [SYSTEM_USER_ID]
  );
  console.log(`📊 Found ${words.length} words from system user`);

  let imported = 0;
  let updated = 0;
  const batchSize = 100;
  
  for (let i = 0; i < words.length; i += batchSize) {
    const batch = words.slice(i, i + batchSize);
    const values = batch.map(w => {
      // Calculate quality score: has phonetic=20, has pos=20, has translation=20, has example=20, has exampleTranslation=20
      let score = 0;
      if (w.phonetic) score += 20;
      if (w.pos) score += 20;
      if (w.translation) score += 20;
      if (w.example) score += 20;
      if (w.exampleTranslation) score += 20;
      
      return `('${generateUUID()}', '${escapeSql(w.word)}', ${w.phonetic ? `'${escapeSql(w.phonetic)}'` : 'NULL'}, ${w.pos ? `'${escapeSql(w.pos)}'` : 'NULL'}, '${escapeSql(w.translation)}', ${w.example ? `'${escapeSql(w.example)}'` : 'NULL'}, ${w.exampleTranslation ? `'${escapeSql(w.exampleTranslation)}'` : 'NULL'}, ${score}, 1, '${now}', '${now}')`;
    }).join(',');
    
    await connection.execute(
      `INSERT IGNORE INTO PublicWord (id, word, phonetic, pos, translation, example, exampleTranslation, qualityScore, version, createdAt, updatedAt) VALUES ${values}`
    );
    
    imported += batch.length;
    if (imported % 1000 === 0 || imported === words.length) {
      console.log(`   Progress: ${imported}/${words.length}`);
    }
  }
  
  console.log(`\n🎉 Import complete! ${imported} words copied to PublicWord`);
  await connection.end();
}

main().catch(err => {
  console.error('❌ Failed:', err);
  process.exit(1);
});
