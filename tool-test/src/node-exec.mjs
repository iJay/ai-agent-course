import { spawn } from 'node:child_process';

// 这里的两个nn是在运行后面命令的时候不安装依赖 不实用rollup构建
// 因为｜是管道符 这就意味着因为 |（pipe）表示的是："前一个命令的输出（stdout）作为后一个命令的输入（stdin）
// 这里就是 echo -e "n\nn" 的输出会作为 npm create vite react-todo-app --template react-ts 的输入
const command = `echo -e "n\nn" | npm create vite react-todo-app --template react-ts`;// 'ls -la';
const cwd = process.cwd(); // 你在哪个目录执行 node，这个目录就是 cwd

// 解析命令和参数
const [cmd, ...args] = command.split(' ');
// console.log(cmd, args);
const child = spawn(cmd, args, {
  cwd, // 子进程的当前工作目录
  stdio: 'inherit', // 子进程的stdout也输出到父进程的stdout,实时输出到控制台
  shell: true, // 使用shell执行命令
});
console.log(child)
let errorMsg = '';

child.on('error', (error) => {
  errorMsg = error.message;
})

child.on('close', (code) => {
  if (code === 0) {
    process.exit(0);
  } else {
    if (errorMsg) {
      console.error(`错误：${errorMsg}`);
    }
    process.exit(code || 1)
  }
});