"""手动刷新「关于项目」随安装包发布的 GitHub 头像。"""

import argparse
import json
import re
import sys
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import Request, urlopen

try:
    from PIL import Image, ImageOps
except ModuleNotFoundError:
    sys.exit('请先安装 Pillow：python -m pip install "Pillow>=9.1"')

ROOT = Path(__file__).resolve().parents[1]
PARTNERS = ROOT / "src/routes/main/app-settings/project-partners.json"
OUTPUT = ROOT / "static/images/partners"
SIZE = 128


def download_avatar(username: str) -> bytes:
    # 按登录名查询，避免将 18870 这样的用户名当作 GitHub 用户 ID。
    request = Request(
        f"https://api.github.com/users/{username}",
        headers={"User-Agent": "resonance-logs-cn"},
    )
    with urlopen(request, timeout=10) as response:
        url = json.load(response)["avatar_url"]
    if not url.startswith("https://avatars.githubusercontent.com/"):
        raise ValueError("GitHub 返回了意外的头像地址")
    separator = "&" if "?" in url else "?"
    with urlopen(f"{url}{separator}s={SIZE}", timeout=10) as response:
        return response.read()


def encode_webp(data: bytes) -> bytes:
    with Image.open(BytesIO(data)) as source:
        image = ImageOps.fit(source.convert("RGBA"), (SIZE, SIZE), Image.Resampling.LANCZOS)
    buffer = BytesIO()
    image.save(buffer, "WEBP", quality=88, method=6)
    return buffer.getvalue()


def replace_avatar(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=path.parent) as directory:
        temp = Path(directory) / path.name
        temp.write_bytes(data)
        temp.replace(path)


def refresh_avatars(partners: list[str], output_dir: Path, *, dry_run: bool = False) -> int:
    failures = 0
    for username in partners:
        try:
            if not isinstance(username, str) or not re.fullmatch(r"[a-zA-Z0-9-]+", username):
                raise ValueError("请用字符串填写 GitHub 用户名")
            path = output_dir / f"{username}.webp"
            data = encode_webp(download_avatar(username))
            if path.exists() and path.read_bytes() == data:
                print(f"{username} 无变化")
            elif dry_run:
                print(f"{username} 待更新")
            else:
                replace_avatar(path, data)
                print(f"{username} 已更新")
        except Exception as error:
            failures += 1
            print(f"{username} 刷新失败：{error}", file=sys.stderr)
    return failures


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="仅比较头像，不写入文件")
    args = parser.parse_args()
    partners = json.loads(PARTNERS.read_text(encoding="utf-8"))
    if not isinstance(partners, list):
        parser.error(f"{PARTNERS} 应为 GitHub 用户名数组")
    failures = refresh_avatars(partners, OUTPUT, dry_run=args.dry_run)
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
