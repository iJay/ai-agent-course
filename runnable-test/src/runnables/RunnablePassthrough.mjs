import 'dotenv/config';
import { RunnablePassthrough, RunnableLambda, RunnableSequence, RunnableMap } from "@langchain/core/runnables";

// const chain = RunnableSequence.from([
//   RunnableLambda.from((input) => ({ concept: input })),
//   RunnableMap.from({
//     original: new RunnablePassthrough(),
//     processed: RunnableLambda.from((obj) => (
//       {
//         concept: obj.concept,
//         upper: obj.concept.toUpperCase(),
//         length: obj.concept.length,
//       }
//     ))
//   })
// ])

// 以上代码简写
// const chain = RunnableSequence.from(
//   [
//     (input) => ({ concept: input }),
//     {
//       original: new RunnablePassthrough(),
//       processed: (obj) => (
//         {
//           concept: obj.concept,
//           upper: obj.concept.toUpperCase(),
//           length: obj.concept.length,
//         }
//       )
//     }
//   ]
// )

// 如果需要做属性扩展
const chain = RunnableSequence.from([
  (input) => ({ concept: input }),
  RunnablePassthrough.assign({
    original: new RunnablePassthrough(),
    processed: (obj) => (
      {
        concept: obj.concept,
        upper: obj.concept.toUpperCase(),
        length: obj.concept.length,
      }
    )
  })
]) 

const input = "神说要有光"
const result = await chain.invoke(input)
console.log('✅ 最终结果:', result)