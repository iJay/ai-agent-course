import 'dotenv/config';
import { RunnableLambda, RunnableSequence } from "@langchain/core/runnables";

// RunnableLambda的from方法可以让我们将一个函数转换为一个RunnableLambda实例
const addOne = RunnableLambda.from((input) => {
  console.log('✅ 输入:', input);
  return input + 1;
});

const multiplyByTwo = RunnableLambda.from((input) => {
  console.log('✅ 输入:', input);
  return input * 2;
});

// RunnableSequence： A sequence of runnables, where the output of each is the input of the next.
const chain = RunnableSequence.from([
  addOne,
  multiplyByTwo,
  addOne
])

const result = await chain.invoke(5);
console.log('✅ 最终结果:', result);