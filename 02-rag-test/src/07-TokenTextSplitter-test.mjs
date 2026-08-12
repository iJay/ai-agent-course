import "dotenv/config";
import "cheerio";
import {  TokenTextSplitter } from "@langchain/textsplitters";
import { Document } from "@langchain/core/documents";
import { getEncoding } from "js-tiktoken"; 

const logDocument = new Document({
    pageContent: `[2024-01-15 10:00:00] INFO: Application started
[2024-01-15 10:00:05] DEBUG: Loading configuration file
[2024-01-15 10:00:10] INFO: Database connection established
[2024-01-15 10:00:15] WARNING: Rate limit approaching
[2024-01-15 10:00:20] ERROR: Failed to process request
[2024-01-15 10:00:25] INFO: Retrying operation
[2024-01-15 10:00:30] SUCCESS: Operation completed`
});

const logTextSplitter = new TokenTextSplitter({
  chunkSize: 50, // 每个块最多 50 个 Token
  chunkOverlap: 10, // 块之间重叠 10 个 Token
  encodingName: 'cl100k_base' // OpenAI 使用的编码方式
})

const splitDocuments = await logTextSplitter.splitDocuments([logDocument])

console.log(splitDocuments)
console.log("===========================================================")

const enc = getEncoding("cl100k_base")
splitDocuments.forEach((document) => {
  console.log(document);
  console.log('charater length:',document.pageContent.length);
  console.log('token length:',enc.encode(document.pageContent).length);
})

// TokenTextSplitter也是严格按照50token的数量进行切割，但这种的虽然保证了token的数量也不靠谱，不一定在什么地方就断开了
// 所以不如借助RecursiveCharacterTextSplitter重写lengthFunction方法