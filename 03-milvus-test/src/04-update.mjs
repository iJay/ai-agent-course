import { OpenAIEmbeddings } from "@langchain/openai";
import { MilvusClient } from "@zilliz/milvus2-sdk-node";
import "dotenv/config";

const COLLECTION_NAME = 'ai_diary';
const VECTOR_DIM = 1024;

const emmbeddings = new OpenAIEmbeddings({
  model: process.env.EMBEDDINGS_MODEL_NAME,
  apiKey: process.env.OPENAI_API_KEY,
  configuration: {
    baseURL: process.env.OPENAI_BASE_URL,
  },
  dimensions: VECTOR_DIM,
});

const client = new MilvusClient({
  address: 'localhost:19530'
})

async function getEmbeddings (text) {
  const embeddings = await emmbeddings.embedQuery(text);
  return embeddings;
}

async function main () {
  try {
    console.log('Connecting to Milvus...');
    await client.connectPromise;
    console.log('✓ Connected\n');

    // 更新数据
    console.log('Updating diary entry...');
    const updateId = 'diary_001';
    const updatedContent = {
      id: updateId,
      content: '但是今天下了一整天的雨，心情很糟糕。工作上遇到了很多困难，感觉压力很大。一个人在家，感觉特别孤独。',
      date: '2026-09-15',
      mood: 'not bad',
      tags: ['生活', '散步', '朋友'],
    }

    console.log('Generating new embeddings...');
    const vector = await getEmbeddings(updatedContent.content);
    const contentData = {...updatedContent, vector };

    const result = await client.upsert({
      collection_name: COLLECTION_NAME,
      data: [contentData],
    })

    console.log(result);

    console.log(`✓ Updated diary entry: ${updateId}`);
    console.log(`  New content: ${updatedContent.content}`);
    console.log(`  New mood: ${updatedContent.mood}`);
    console.log(`  New tags: ${updatedContent.tags.join(', ')}\n`);
  } catch (error) {
    console.error('Error:', error.message);
  }
}

main();