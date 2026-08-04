import { OpenAIEmbeddings } from "@langchain/openai";
import { MilvusClient, MetricType  } from "@zilliz/milvus2-sdk-node";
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

async function getEmbedding(text) {
  const result = await emmbeddings.embedQuery(text);
  return result;
}

async function main () {
  try {
    console.log('Connecting to Milvus...');
    await client.connectPromise;
    console.log('✓ Connected\n');

    // 向量搜索
    console.log('Searching for similar diary entries...');
    const query = '我做饭学习的日记'; // '我想看看关于户外活动日记';
    console.log(`Query: "${query}"\n`);

    // 是把 query 向量化，做余弦相似度的检索
    const queryVector = await getEmbedding(query);
    const searchResult = await client.search({
      collection_name: COLLECTION_NAME,
      vector: queryVector, // 查询的向量 是把query向量化，做余弦相似度的检索
      limit: 2, // 返回结果的数量
      metric_type: MetricType.COSINE, // 相似度计算方式
      output_fields: ['id', 'content', 'date', 'mood', 'tags'] // 返回结果的列名
    })
    console.log(`Found ${searchResult.results.length} results:\n`);
    searchResult.results.forEach((item, index) => {
      console.log(`${index + 1}. [Score: ${item.score.toFixed(4)}]`);
      console.log(`   ID: ${item.id}`);
      console.log(`   Date: ${item.date}`);
      console.log(`   Mood: ${item.mood}`);
      console.log(`   Tags: ${item.tags?.join(', ')}`);
      console.log(`   Content: ${item.content}\n`);
    })
  } catch (error) {
    console.error('Error:', error.message);
  }
}
main()