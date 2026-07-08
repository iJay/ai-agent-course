const { spawn } = require("child_process");

// 启动一个新的子进程（Child Process）
// 这里等同于在终端执行 `python3 python-server.py`
const python = spawn("python3", ["python-server.py"]);

// 接收 Python stdout
python.stdout.on("data", (data) => {
    console.log("Node 收到：", data.toString());
});

// 接收 Python stderr
python.stderr.on("data", (data) => {
    console.log("Python Log：", data.toString());
});

// 往 Python stdin 写数据
const request = {
    method: "hello",
    name: "Summer"
};

python.stdin.write(JSON.stringify(request) + "\n");