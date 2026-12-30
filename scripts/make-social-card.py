#!/usr/bin/env python3
"""生成分享卡片 docs/social-card.png（1200×630，用于 og:image）。

依赖：Pillow（python3 -m pip install pillow）。构建时 build.mjs 会把这张图复制到 dist/。
使用不依赖当日最低价、模型数或站点数的文案，避免转发截图误导。
"""
import os
from PIL import Image, ImageDraw, ImageFont

W, H = 1200, 630
BG = (15, 23, 42)
INK = (241, 245, 249)
MUTED = (148, 163, 184)
ACCENT = (56, 189, 248)
WARM = (251, 146, 60)

FONT_CANDIDATES = [
    "/System/Library/Fonts/Hiragino Sans GB.ttc",
    "/System/Library/Fonts/Songti.ttc",
    "/System/Library/Fonts/STHeiti Medium.ttc",
]


def font(size, bold=False):
    for path in FONT_CANDIDATES:
        if os.path.exists(path):
            for idx in ([1, 0] if bold else [0, 1]):
                try:
                    return ImageFont.truetype(path, size, index=idx)
                except OSError:
                    continue
    raise SystemExit("找不到中文字体，改 FONT_CANDIDATES 里的路径")


def text(d, xy, s, f, fill=INK, anchor="la"):
    d.text(xy, s, font=f, fill=fill, anchor=anchor)


img = Image.new("RGB", (W, H), BG)
d = ImageDraw.Draw(img)

# 顶部渐变细线
for i in range(6):
    d.line([(0, i), (W, i)], fill=(30, 58, 95 + i * 12))

# 品牌与定位
text(d, (72, 52), "Token 雷达", font(44, bold=True), ACCENT)
text(d, (72, 124), "按模型比 API 价格", font(77, bold=True))
text(d, (76, 237), "选模型、填用量，对比官方与中转报价", font(34), MUTED)
text(d, (76, 296), "统一人民币 / 百万 token · 估算不等于账单", font(27), MUTED)

# 强调使用体验而不是承诺折扣
d.rounded_rectangle((74, 375, 1126, 505), radius=22, fill=(30, 41, 59))
cols = [("按量 / 订阅", "分开比较"), ("报价条件", "逐条核对"), ("未实测", "明确标记")]
for i, (big, small) in enumerate(cols):
    x = 108 + i * 345
    text(d, (x, 396), big, font(34, bold=True), ACCENT)
    text(d, (x, 452), small, font(24), MUTED)
    if i < 2:
        d.line([(x + 306, 403), (x + 306, 478)], fill=(51, 65, 85), width=2)

text(d, (76, 563), "wunankun.github.io/token-radar", font(24), INK)
text(d, (W - 74, 563), "免费开放 · GitHub 开源", font(24), MUTED, anchor="ra")

out = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "docs", "social-card.png")
img.save(out, optimize=True)
print(f"✅ {out}")
