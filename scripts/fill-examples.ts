/**
 * Script to fill missing example sentences for PublicWord entries using LLM.
 * Run: npx tsx scripts/fill-examples.ts
 * 
 * This script finds PublicWord entries with missing example/exampleTranslation,
 * batches them, and uses the LLM pool to generate examples.
 * 
 * Works with MySQL via Prisma.
 */
import { PrismaClient } from '@prisma/client';
import OpenAI from 'openai';

const prisma = new PrismaClient();

const BATCH_SIZE = 20;
const EXAMPLE_PROMPT = `你是一个英语教学专家。为以下单词生成例句。

要求：
1. 每个单词生成一个自然、地道的英语例句
2. 例句要包含该单词的常见用法
3. 同时提供例句的中文翻译
4. 返回JSON格式，每个对象包含 word, example, exampleTranslation 三个字段
5. 返回一个JSON数组，不要包含任何其他文本

示例输出：
[{"word":"abandon","example":"They had to abandon the sinking ship.","exampleTranslation":"他们不得不放弃正在下沉的船。"}]`;

async function getLlmConfig() {
  // Try LLM pool first
  const provider = await prisma.llmApiProvider.findFirst({
    where: { isActive: true },
    orderBy: { priority: 'asc' },
  });

  if (provider) {
    return { apiKey: provider.apiKey, baseUrl: provider.baseUrl, model: provider.model };
  }

  // Fallback to legacy config
  const config = await prisma.apiConfig.findUnique({ where: { id: 'global' } });
  if (config) {
    return { apiKey: config.apiKey, baseUrl: config.baseUrl, model: config.model };
  }

  return null;
}

function normalizeBaseUrl(url: string): string {
  const trimmed = url.replace(/\/+$/, '');
  if (trimmed.endsWith('/chat/completions')) {
    return trimmed.replace(/\/chat\/completions$/, '');
  }
  return trimmed;
}

async function generateExamples(words: Array<{ word: string; translation: string }>) {
  const config = await getLlmConfig();
  if (!config) {
    console.error('No LLM API configuration found. Cannot generate examples.');
    return [];
  }

  const baseURL = normalizeBaseUrl(config.baseUrl);
  const client = new OpenAI({ apiKey: config.apiKey, baseURL });

  const wordList = words.map(w => `${w.word} (${w.translation})`).join('\n');

  const completion = await client.chat.completions.create({
    model: config.model || 'gpt-4o-mini',
    temperature: 0.7,
    messages: [
      { role: 'system', content: EXAMPLE_PROMPT },
      { role: 'user', content: `请为以下单词生成例句：\n${wordList}` },
    ],
  });

  const content = completion.choices?.[0]?.message?.content?.trim() || '';
  
  // Try to parse JSON from the response
  const jsonMatch = content.match(/\[[\s\S]*\]/);
  if (!jsonMatch) {
    console.error('Failed to parse LLM response as JSON:', content.substring(0, 200));
    return [];
  }

  try {
    return JSON.parse(jsonMatch[0]);
  } catch {
    console.error('Failed to parse JSON:', jsonMatch[0].substring(0, 200));
    return [];
  }
}

async function main() {
  const missingExamples = await prisma.publicWord.findMany({
    where: {
      OR: [
        { example: null },
        { example: '' },
        { exampleTranslation: null },
        { exampleTranslation: '' },
      ],
    },
    select: { word: true, translation: true },
  });

  if (missingExamples.length === 0) {
    console.log('All PublicWord entries have example sentences. Nothing to do.');
    return;
  }

  console.log(`Found ${missingExamples.length} words without examples.`);

  let processed = 0;
  for (let i = 0; i < missingExamples.length; i += BATCH_SIZE) {
    const batch = missingExamples.slice(i, i + BATCH_SIZE);
    console.log(`Processing batch ${Math.floor(i / BATCH_SIZE) + 1} (${batch.length} words)...`);

    try {
      const results = await generateExamples(batch);
      
      for (const result of results) {
        if (result.word && result.example && result.exampleTranslation) {
          await prisma.publicWord.updateMany({
            where: { word: result.word },
            data: {
              example: result.example,
              exampleTranslation: result.exampleTranslation,
            },
          });
          processed++;
        }
      }

      console.log(`  Updated ${results.length} words.`);
    } catch (error) {
      console.error(`  Batch failed:`, error);
    }

    // Rate limit delay
    await new Promise(resolve => setTimeout(resolve, 2000));
  }

  console.log(`\nDone! Updated ${processed} words with example sentences.`);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
