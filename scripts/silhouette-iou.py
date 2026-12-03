"""
计算相邻形态的剪影重合度（IoU），用于检验"形态进阶辨识度"。

用法：python scripts/silhouette-iou.py [--top 20]
输出：每个物种相邻形态对的 IoU（1.0 = 轮廓完全一致），并给出阈值统计。

验收建议：相邻形态 IoU <= 0.70；四象及以上 <= 0.65。
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SEEDS = ROOT / "docs/seeds/pets.json"
SIZE = 256
ALPHA_THRESHOLD = 24


def mask_of(path: Path) -> Image.Image | None:
    if not path.exists():
        return None
    im = Image.open(path).convert("RGBA").resize((SIZE, SIZE), Image.LANCZOS)
    return im.getchannel("A").point(lambda a: 255 if a > ALPHA_THRESHOLD else 0)


def iou(a: Image.Image, b: Image.Image) -> float:
    aa = list(a.getdata())
    bb = list(b.getdata())
    inter = sum(1 for x, y in zip(aa, bb) if x and y)
    union = sum(1 for x, y in zip(aa, bb) if x or y)
    return inter / union if union else 0.0


def main() -> None:
    top = 20
    if "--top" in sys.argv:
        top = int(sys.argv[sys.argv.index("--top") + 1])

    seeds = json.loads(SEEDS.read_text(encoding="utf-8"))
    rows = []
    for pet in seeds["pets"]:
        refs = pet.get("formImages") or {}
        if len(refs) < 2:
            continue
        masks = {}
        for form, ref in sorted(refs.items(), key=lambda kv: int(kv[0])):
            rel = ref.replace("/pet-garden/", "").split("?")[0]
            m = mask_of(ROOT / "public" / rel)
            if m is not None:
                masks[int(form)] = m
        forms = sorted(masks)
        for a, b in zip(forms, forms[1:]):
            rows.append((pet["id"], f"{a}-{b}", iou(masks[a], masks[b])))

    rows.sort(key=lambda r: -r[2])
    print(f"相邻形态剪影重合度（共 {len(rows)} 对，越高越像）")
    for pet, pair, v in rows[:top]:
        flag = "  << 过高" if v > 0.70 else ""
        print(f"  {v:.2f}  {pet:<16} form{pair}{flag}")

    vals = [r[2] for r in rows]
    if vals:
        vals.sort()
        print("--- 统计 ---")
        print(f"  中位 {vals[len(vals) // 2]:.2f} | 最高 {vals[-1]:.2f} | 最低 {vals[0]:.2f}")
        print(f"  超过 0.70 的: {sum(1 for v in vals if v > 0.70)} / {len(vals)}")


if __name__ == "__main__":
    main()