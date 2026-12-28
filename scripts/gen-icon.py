#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
程序化生成「星轨 · 秘境星仪」应用图标（不依赖任何外部图片）。

设计：深空底色 #050508 + 中央金属质感球体 + 金色/青色环绕光环。
输出：
  - electron/icon.ico  含 16/24/32/48/64/128/256 多尺寸
  - build/icon.png     256x256 母版（electron-builder 使用）
"""
import math
import random
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parent.parent
S = 1024  # 超采样母版尺寸
ICO_SIZES = [16, 24, 32, 48, 64, 128, 256]


def radial_alpha(size, center, radius, max_alpha=255, falloff=1.0):
    """生成径向渐变 L 蒙版：中心 max_alpha，半径 radius 处衰减到 0。"""
    canvas = Image.new("L", (size, size), 0)
    d = int(round(radius * 2))
    if d < 2:
        return canvas
    g = ImageOps.invert(Image.radial_gradient("L"))  # 白心 -> 黑边
    g = g.resize((d, d), Image.LANCZOS)
    if falloff != 1.0:
        g = g.point(lambda v: int(255 * ((v / 255.0) ** falloff)))
    if max_alpha != 255:
        g = g.point(lambda v: int(v * max_alpha / 255))
    canvas.paste(g, (int(round(center[0] - radius)), int(round(center[1] - radius))))
    return canvas


def color_layer(size, color, alpha_mask):
    """用颜色 + 蒙版生成 RGBA 图层。"""
    layer = Image.new("RGBA", (size, size), color + (0,))
    layer.putalpha(alpha_mask)
    return layer


def soft_glow(size, center, radius, color, max_alpha, blur=0.0):
    m = radial_alpha(size, center, radius, max_alpha)
    if blur > 0:
        m = m.filter(ImageFilter.GaussianBlur(blur))
    return color_layer(size, color, m)


def rounded_mask(size, radius):
    m = Image.new("L", (size, size), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, size - 1, size - 1], radius=radius, fill=255)
    return m


def circle_mask(size, cx, cy, r):
    m = Image.new("L", (size, size), 0)
    ImageDraw.Draw(m).ellipse([cx - r, cy - r, cx + r, cy + r], fill=255)
    return m


def build_ring_layer(size, cx, cy, rx, ry, thickness, angle, main_color, hi_color):
    """绘制一个倾斜的椭圆光环（含高光细线），返回旋转后的 SxS RGBA 图层。"""
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    thickness = int(round(thickness))

    # 主环
    bbox = [cx - rx, cy - ry, cx + rx, cy + ry]
    d.ellipse(bbox, outline=main_color, width=thickness)

    # 高光细环（略微内缩，制造金属反光）
    inset = thickness * 0.30
    bbox_hi = [cx - rx + inset, cy - ry + inset, cx + rx - inset, cy + ry - inset]
    d.ellipse(bbox_hi, outline=hi_color, width=max(2, int(thickness * 0.32)))

    return layer.rotate(angle, resample=Image.BICUBIC, center=(cx, cy))


def split_half(layer, cy):
    """按水平线把光环拆成上半（远端，球体后方）与下半（近端，球体前方）。"""
    w, h = layer.size
    yy = int(round(cy))
    top = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    bottom = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    top.paste(layer.crop((0, 0, w, yy)), (0, 0))
    bottom.paste(layer.crop((0, yy, w, h)), (0, yy))
    return top, bottom


def draw_sphere(size, cx, cy, r):
    """绘制带金属高光、边缘轮廓光与环形反光的球体，返回 RGBA 图层。"""
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    disc = circle_mask(size, cx, cy, r)

    # 基础明暗：主光源位于左上方
    hl_x, hl_y = cx - 0.40 * r, cy - 0.42 * r
    grad_d = int(2.9 * r)
    g = ImageOps.invert(Image.radial_gradient("L")).resize((grad_d, grad_d), Image.LANCZOS)
    shade = Image.new("L", (size, size), 0)
    shade.paste(g, (int(hl_x - grad_d / 2), int(hl_y - grad_d / 2)))
    shade = ImageChops.multiply(shade, disc)

    body = ImageOps.colorize(shade, black=(5, 10, 24), white=(150, 222, 255)).convert("RGBA")
    body.putalpha(disc)
    layer.alpha_composite(body)

    # 底部环境反光（青蓝 + 一点暖金）
    layer.alpha_composite(
        Image.composite(
            soft_glow(size, (cx, cy + 0.55 * r), 0.95 * r, (40, 140, 200), 150, blur=0.05 * r),
            Image.new("RGBA", (size, size), (0, 0, 0, 0)),
            Image.new("L", (size, size), 255),
        )
    )
    layer.alpha_composite(
        soft_glow(size, (cx - 0.25 * r, cy + 0.72 * r), 0.55 * r, (255, 176, 80), 70, blur=0.05 * r)
    )

    # 右下边缘轮廓光（rim light）
    ring_outer = disc
    ring_inner = circle_mask(size, cx - 0.075 * r, cy - 0.075 * r, 0.955 * r)
    rim = ImageChops.subtract(ring_outer, ring_inner).filter(ImageFilter.GaussianBlur(0.018 * r))
    rim = ImageChops.multiply(rim, disc)
    layer.alpha_composite(color_layer(size, (110, 224, 255), rim.point(lambda v: int(v * 0.85))))

    # 左上镜面高光
    spec = radial_alpha(size, (cx - 0.40 * r, cy - 0.42 * r), 0.38 * r, 235, falloff=1.8)
    spec = ImageChops.multiply(spec.filter(ImageFilter.GaussianBlur(0.02 * r)), disc)
    layer.alpha_composite(color_layer(size, (235, 250, 255), spec))

    # 细小的第二高光点
    spec2 = radial_alpha(size, (cx - 0.18 * r, cy - 0.58 * r), 0.12 * r, 180, falloff=2.0)
    spec2 = ImageChops.multiply(spec2.filter(ImageFilter.GaussianBlur(0.012 * r)), disc)
    layer.alpha_composite(color_layer(size, (255, 255, 255), spec2))

    # 整体裁切回圆形，保证没有任何溢出
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(layer, (0, 0), disc)
    return out


def main():
    random.seed(20261228)
    cx, cy = S / 2, S / 2
    r = 0.205 * S

    canvas = Image.new("RGBA", (S, S), (5, 5, 8, 255))

    # 1) 深空星云（靛蓝 + 青色 + 微弱暖光）
    canvas.alpha_composite(soft_glow(S, (0.50 * S, 0.52 * S), 0.78 * S, (34, 32, 92), 150))
    canvas.alpha_composite(soft_glow(S, (0.72 * S, 0.28 * S), 0.46 * S, (14, 70, 104), 95))
    canvas.alpha_composite(soft_glow(S, (0.24 * S, 0.78 * S), 0.42 * S, (94, 58, 20), 55))

    # 2) 星点
    stars = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    sd = ImageDraw.Draw(stars)
    star_palette = [(255, 255, 255), (190, 225, 255), (255, 232, 190), (160, 240, 255)]
    placed = 0
    while placed < 70:
        x = random.uniform(0.05 * S, 0.95 * S)
        y = random.uniform(0.05 * S, 0.95 * S)
        if math.hypot(x - cx, y - cy) < 1.42 * r:
            continue
        rad = random.choice([1.4, 1.8, 2.2, 2.8, 3.6]) * (S / 1024)
        alpha = random.randint(70, 215)
        col = random.choice(star_palette)
        sd.ellipse([x - rad, y - rad, x + rad, y + rad], fill=col + (alpha,))
        if rad > 2.6:  # 大星带一点光晕
            sd.ellipse([x - rad * 2.4, y - rad * 2.4, x + rad * 2.4, y + rad * 2.4], fill=col + (28,))
        placed += 1
    stars = stars.filter(ImageFilter.GaussianBlur(0.8))
    canvas.alpha_composite(stars)

    # 3) 球体背后的大气光晕
    canvas.alpha_composite(soft_glow(S, (cx, cy), 2.25 * r, (64, 170, 235), 120))
    canvas.alpha_composite(soft_glow(S, (cx, cy), 1.45 * r, (150, 225, 255), 85))

    # 4) 两条光环（远端在球后，近端在球前）
    gold_ring = build_ring_layer(
        S, cx, cy, rx=0.405 * S, ry=0.150 * S, thickness=0.0165 * S, angle=26,
        main_color=(255, 194, 88, 255), hi_color=(255, 240, 190, 235),
    )
    cyan_ring = build_ring_layer(
        S, cx, cy, rx=0.365 * S, ry=0.118 * S, thickness=0.0125 * S, angle=-44,
        main_color=(78, 214, 255, 250), hi_color=(200, 246, 255, 225),
    )

    # 光环辉光（放在球体后面，整体先铺一层）
    for ring, glow_col, blur in (
        (gold_ring, (255, 176, 64), 0.014 * S),
        (cyan_ring, (64, 200, 255), 0.012 * S),
    ):
        glow = ring.filter(ImageFilter.GaussianBlur(blur))
        glow_alpha = glow.getchannel("A").point(lambda v: int(v * 0.9))
        glow = color_layer(S, glow_col, glow_alpha)
        canvas.alpha_composite(glow)

    gold_back, gold_front = split_half(gold_ring, cy)
    cyan_back, cyan_front = split_half(cyan_ring, cy)
    canvas.alpha_composite(cyan_back)
    canvas.alpha_composite(gold_back)

    # 5) 中央球体
    sphere = draw_sphere(S, cx, cy, r)
    # 球体自身柔和外发光
    canvas.alpha_composite(soft_glow(S, (cx, cy), 1.32 * r, (120, 215, 255), 70))
    canvas.alpha_composite(sphere)

    # 6) 光环近端（覆盖在球体前方）
    canvas.alpha_composite(gold_front)
    canvas.alpha_composite(cyan_front)

    # 7) 圆角方形裁切
    mask = rounded_mask(S, radius=int(0.22 * S))
    final = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    final.paste(canvas, (0, 0), mask)

    # 8) 输出 256 PNG 与多尺寸 ICO
    icon_256 = final.resize((256, 256), Image.LANCZOS)
    frames = [final.resize((s, s), Image.LANCZOS) for s in ICO_SIZES]

    build_dir = ROOT / "build"
    electron_dir = ROOT / "electron"
    build_dir.mkdir(parents=True, exist_ok=True)
    electron_dir.mkdir(parents=True, exist_ok=True)

    png_path = build_dir / "icon.png"
    ico_path = electron_dir / "icon.ico"

    icon_256.save(png_path, format="PNG", optimize=True)
    frames[-1].save(
        ico_path,
        format="ICO",
        sizes=[(s, s) for s in ICO_SIZES],
        append_images=frames[:-1],
    )

    print(f"generated: {png_path} ({png_path.stat().st_size} bytes)")
    print(f"generated: {ico_path} ({ico_path.stat().st_size} bytes)")
    with Image.open(ico_path) as im:
        print("ico sizes:", sorted(im.info.get("sizes", im.ico.sizes())))


if __name__ == "__main__":
    main()
