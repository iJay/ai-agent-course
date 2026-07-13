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
  
}