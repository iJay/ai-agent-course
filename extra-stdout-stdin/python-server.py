import sys
import json

print("Python Server Started", file=sys.stderr)

while True:
    line = sys.stdin.readline()

    if not line:
        break

    req = json.loads(line)

    print(f"收到请求: {req}", file=sys.stderr)

    if req["method"] == "hello":
        result = {
            "message": f"Hello {req['name']}!"
        }

        sys.stdout.write(json.dumps(result) + "\n")
        # 刷新缓冲区，因为stdout的时候不能立即输出，需要flush一下。相当于告诉系统：别攒了，现在立刻发送！
        sys.stdout.flush()