"""发布后的只读检查。核对用户正在打开的本机服务，不创建工程、不触发 AI。"""
import argparse
import json
from pathlib import Path
from urllib.error import URLError
from urllib.request import urlopen


def verify(port):
    root = Path(__file__).resolve().parents[1] / "程序"
    origin = f"http://127.0.0.1:{port}"

    def read(route):
        with urlopen(origin + route, timeout=5) as response:
            return response.read()

    info = json.loads(read("/api/info"))
    if info.get("app") != "stagecut" or info.get("outlineProgress", 0) < 2:
        raise ValueError("该端口运行的后台尚未支持拆镜进度和自动保存")
    if info.get("taskProgress", 0) < 2:
        raise ValueError("该端口运行的后台尚未支持排演批次、等待和小段重试进度")
    # 拆镜状态由页面、样式和编译后的脚本共同呈现，测试目录里的新版通过不代表用户打开的版本正确。
    for route, filename in [("/", "index.html"), ("/app.js", "app.js"), ("/style.css", "style.css")]:
        if read(route) != (root / filename).read_bytes():
            raise ValueError(f"运行中的 {filename} 与本次发布不一致")
    return f"{origin} 正在提供本版页面、脚本和样式，后台支持拆镜与排演进度。"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("port", type=int, help="用户实际打开的本机工作台端口")
    try:
        print(verify(parser.parse_args().port))
    except (OSError, ValueError, URLError) as error:
        raise SystemExit(f"运行版本核对失败：{error}") from None
