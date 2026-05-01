/**
 * 从 txt 文件批量导入词汇到 MySQL
 * 格式：单词\t词性 词义
 * 
 * 用法：node scripts/import-vocab-to-mysql.js
 */

const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('crypto');

// MySQL connection - use mysql2
const mysql = require('mysql2/promise');

const DB_HOST = process.env.DB_HOST || 'sh-cynosdbmysql-grp-cb8ax5ps.sql.tencentcdb.com';
const DB_PORT = parseInt(process.env.DB_PORT || '25953');
const DB_USER = process.env.DB_USER || 'eztor_app';
const DB_PASSWORD = process.env.DB_PASSWORD || 'Eztor2026Secure!@#';
const DB_NAME = process.env.DB_NAME || 'ai-native-d0gjn1krn34e8f051';

const SYSTEM_USER_ID = '06fd4595-3a74-11f1-b45c-b8cef6c33b9e';

const GROUPS = {
  cet4: { id: '27d8ace4-3b8f-11f1-b635-b8cef6c33b9e', name: '四级核心词汇', code: 'CET4-K7N', description: '大学英语四级核心词汇', sortOrder: 1 },
  cet6: { id: '2810e7fd-3b8f-11f1-b635-b8cef6c33b9e', name: '六级核心词汇', code: 'CET6-M3P', description: '大学英语六级核心词汇', sortOrder: 2 },
  kaoyan: { id: '281843d8-3b8f-11f1-b635-b8cef6c33b9e', name: '考研核心词汇', code: 'KAOY-R5T', description: '硕士研究生入学考试核心词汇', sortOrder: 3 },
};

function parseLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return null;
  
  const tabIdx = trimmed.indexOf('\t');
  if (tabIdx === -1) return null;
  
  const word = trimmed.substring(0, tabIdx).trim().toLowerCase();
  const rest = trimmed.substring(tabIdx + 1).trim();
  
  if (!word || !rest) return null;
  
  // Try to split pos and translation
  // Pattern: "v. 获取 n. 接近" or "adj. 令人失望的"
  let pos = '';
  let translation = rest;
  
  // Match common POS patterns at the beginning
  const posMatch = rest.match(/^((?:[a-z]+\.(?:\/[a-z]+\.)*\s*)+)\s*(.*)/);
  if (posMatch) {
    pos = posMatch[1].trim();
    translation = posMatch[2] || rest;
  }
  
  return { word, pos, translation };
}

async function importVocab(connection, filePath, groupKey) {
  const group = GROUPS[groupKey];
  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split('\n');
  
  console.log(`\n📚 Importing ${group.name} from ${path.basename(filePath)}...`);
  console.log(`   Total lines: ${lines.length}`);
  
  let imported = 0;
  let skipped = 0;
  const batchSize = 100;
  let batchWords = [];     // new words to insert
  let batchGroupWords = []; // group-word associations
  
  for (const line of lines) {
    const parsed = parseLine(line);
    if (!parsed) { skipped++; continue; }
    
    // Check if word already exists
    const [existing] = await connection.execute(
      `SELECT id FROM Word WHERE word = ? AND userId = ?`,
      [parsed.word, SYSTEM_USER_ID]
    );
    
    if (existing.length > 0) {
      // Word exists - just create group association
      const wordId = existing[0].id;
      batchGroupWords.push([generateUUID(), group.id, wordId]);
    } else {
      // New word - insert both word and association
      const wordId = generateUUID();
      batchWords.push([wordId, parsed.word, null, parsed.pos, parsed.translation, null, null, SYSTEM_USER_ID]);
      batchGroupWords.push([generateUUID(), group.id, wordId]);
    }
    
    imported++;
    
    if (batchWords.length + batchGroupWords.length >= batchSize) {
      await flushBatch(connection, batchWords, batchGroupWords);
      console.log(`   Progress: ${imported} words processed...`);
      batchWords = [];
      batchGroupWords = [];
    }
  }
  
  // Flush remaining
  if (batchWords.length > 0 || batchGroupWords.length > 0) {
    await flushBatch(connection, batchWords, batchGroupWords);
  }
  
  console.log(`   ✅ ${group.name}: ${imported} processed, ${skipped} skipped`);
  return imported;
}

function generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

async function flushBatch(connection, wordBatch, groupWordBatch) {
  const now = new Date().toISOString().slice(0, 23).replace('T', ' ');
  
  // Insert new Words (if any)
  if (wordBatch.length > 0) {
    const wordValues = wordBatch.map(w => 
      `('${w[0]}', '${escapeSql(w[1])}', ${w[2] ? `'${escapeSql(w[2])}'` : 'NULL'}, ${w[3] ? `'${escapeSql(w[3])}'` : 'NULL'}, '${escapeSql(w[4])}', ${w[5] ? `'${escapeSql(w[5])}'` : 'NULL'}, ${w[6] ? `'${escapeSql(w[6])}'` : 'NULL'}, '${w[7]}', '${now}', '${now}')`
    ).join(',');
    
    await connection.execute(
      `INSERT IGNORE INTO Word (id, word, phonetic, pos, translation, example, exampleTranslation, userId, createdAt, updatedAt) VALUES ${wordValues}`
    );
  }
  
  // Insert ReviewGroupWord (always)
  if (groupWordBatch.length > 0) {
    const rgwValues = groupWordBatch.map(g =>
      `('${g[0]}', '${g[1]}', '${g[2]}')`
    ).join(',');
    
    await connection.execute(
      `INSERT IGNORE INTO ReviewGroupWord (id, reviewGroupId, wordId) VALUES ${rgwValues}`
    );
  }
}

function escapeSql(str) {
  if (!str) return '';
  return str.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '\\"');
}

async function createSharedAndDefault(connection) {
  const now = new Date().toISOString().slice(0, 23).replace('T', ' ');
  
  // Delete existing records first (they may have wrong wordCount)
  await connection.execute(`DELETE FROM DefaultVocabulary`);
  await connection.execute(`DELETE FROM SharedVocabulary`);
  
  for (const [key, group] of Object.entries(GROUPS)) {
    // Count words in this group
    const [rows] = await connection.execute(
      `SELECT COUNT(*) as cnt FROM ReviewGroupWord WHERE reviewGroupId = ?`,
      [group.id]
    );
    const wordCount = rows[0].cnt;
    
    // Create SharedVocabulary
    const svId = generateUUID();
    await connection.execute(
      `INSERT INTO SharedVocabulary (id, code, name, description, userId, shareType, reviewGroupId, maxUses, usedCount, expiresAt, isActive, importedCount, viewCount, wordCount, version, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, 'REVIEW_GROUP', ?, NULL, 0, NULL, 1, 0, 0, ?, 1, ?, ?)`,
      [svId, group.code, group.name, group.description, SYSTEM_USER_ID, group.id, wordCount, now, now]
    );
    console.log(`   ✅ SharedVocabulary: ${group.name} (${wordCount} words, code: ${group.code})`);
    
    // Create DefaultVocabulary
    const dvId = generateUUID();
    await connection.execute(
      `INSERT INTO DefaultVocabulary (id, name, code, description, groupId, wordCount, isActive, sortOrder, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
      [dvId, group.name, group.code, group.description, group.id, wordCount, group.sortOrder, now, now]
    );
    console.log(`   ✅ DefaultVocabulary: ${group.name} (sortOrder: ${group.sortOrder})`);
  }
}

async function main() {
  console.log('🔗 Connecting to MySQL...');
  const connection = await mysql.createConnection({
    host: DB_HOST,
    port: DB_PORT,
    user: DB_USER,
    password: DB_PASSWORD,
    database: DB_NAME,
    // No SSL - public MySQL doesn't support it
  });
  console.log('✅ Connected!');
  
  try {
    // Import CET4
    const cet4Count = await importVocab(
      connection,
      path.join(__dirname, '..', 'temp-vocab', 'cet4.txt'),
      'cet4'
    );
    
    // Import CET6
    const cet6Count = await importVocab(
      connection,
      path.join(__dirname, '..', 'temp-vocab', 'cet6.txt'),
      'cet6'
    );
    
    // Import KAOYAN
    const kaoyanCount = await importVocab(
      connection,
      path.join(__dirname, '..', 'temp-vocab', 'kaoyan.txt'),
      'kaoyan'
    );
    
    console.log('\n📊 Creating SharedVocabulary & DefaultVocabulary...');
    await createSharedAndDefault(connection);
    
    console.log(`\n🎉 Import complete!`);
    console.log(`   CET4: ${cet4Count} words`);
    console.log(`   CET6: ${cet6Count} words`);
    console.log(`   考研: ${kaoyanCount} words`);
    console.log(`   Total: ${cet4Count + cet6Count + kaoyanCount} words`);
    
  } finally {
    await connection.end();
  }
}

main().catch(err => {
  console.error('❌ Import failed:', err);
  process.exit(1);
});
