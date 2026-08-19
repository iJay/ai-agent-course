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

async function main () {
  try {
    console.log('Connecting to Milvus...');
    await client.connectPromise;
    console.log('✓ Connected\n');

    // 删除单条数据
    console.log('Deleting diary entry...');
    const deleteId = 'diary_005';

    const result = await client.delete({
      collection_name: COLLECTION_NAME,
      filter: `id == "${deleteId}"` //注意这里需要使用双引号包裹
    })
    console.log(`✓ Deleted ${result.delete_cnt} record(s)`);
    console.log(`  ID: ${deleteId}\n`);

    // 批量删除
    console.log('Batch deleting diary entries...');
    const deleteIds = ['diary_002', 'diary_003'];
    const idsStr = deleteIds.map(id => `'${id}'`).join(', ');
    const batchResult = await client.delete({
      collection_name: COLLECTION_NAME,
      filter: `id in [${idsStr}]`
    })

    console.log(`✓ Batch deleted ${batchResult.delete_cnt} record(s)`);
    console.log(`  IDs: ${deleteIds.join(', ')}\n`);

    // 条件删除
    console.log('Deleting by condition...');
    const collectionResult = await client.delete({
      collection_name: COLLECTION_NAME,
      filter: `mood == "sad"` // 这里的sad需要使用双引号包裹 道理同上
    })
    console.log(`✓ Deleted ${collectionResult.delete_cnt} record(s) with mood="sad"\n`);
  } catch (error) {
    console.error('Error:', error.message);
  }
}

main();