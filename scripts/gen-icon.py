#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
程序化生成「秘境星仪」应用图标（不依赖任何外部图片）。

设计：契合壁纸主题的黑金配色——深邃暗棕底 + 暖金星云，中央金色发光星核，
外围金色浑天仪刻度环，两条倾斜金环交错环绕（远端在后、近端在前）。
输出：
  - electron/icon.ico  含 16/24/32/48/64/128/256 多尺寸
  - build/icon.png     512x512 母版（electron-builder 使用）
"""
import math
import random
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parent.parent
S = 1024  # 超采样母版尺寸
ICO_SIZES = [16, 24, 32, 48, 64, 128, 256]


def radial_mask(size, center, radius, max_alpha=255, falloff=1.0):
    """径向渐变 L 蒙版：中心 max_alpha，半径 radius 处衰减到 0。"""
    canvas = Image.new("L", (size, size), 0)
    d = int(round(radius * 2))
    if d < 2:
        return canvas
    g = ImageOps.invert(Image.radial_gradient("L"))
    g = g.resize((d, d), Image.LANCZOS)
    if falloff != 1.0:
        g = g.point(lambda v: min(255, int(255 * ((v / 255.0) ** falloff))))
    if max_alpha != 255:
        g = g.point(lambda v: int(v * max_alpha / 255))
    canvas.paste(g, (int(round(center[0] - radius)), int(round(center[1] - radius))))
    return canvas


def color_layer(size, color, alpha_mask):
    layer = Image.new("RGBA", (size, size), color + (0,))
    layer.putalpha(alpha_mask)
    return layer


def soft_glow(size, center, radius, color, max_alpha, falloff=1.0, blur=0.0):
    m = radial_mask(size, center, radius, max_alpha, falloff)
    if blur > 0:
        m = m.filter(ImageFilter.GaussianBlur(blur))
    return color_layer(size, color, m)


def circle_mask(size, cx, cy, r):
    m = Image.new("L", (size, size), 0)
    ImageDraw.Draw(m).ellipse([cx - r, cy - r, cx + r, cy + r], fill=255)
    return m


def rounded_mask(size, radius):
    m = Image.new("L", (size, size), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, size - 1, size - 1], radius=radius, fill=255)
    return m


def build_background():
    """深色底 + 暖金星云 + 细碎星尘。"""
    cx = cy = S / 2
    canvas = Image.new("RGBA", (S, S), (9, 6, 4, 255))

    # 大范围暖金氛围光（中心偏下，模仿壁纸的暗金雾）
    canvas.alpha_composite(soft_glow(S, (cx, cy + 0.04 * S), 0.78 * S, (128, 70, 16), 170))
    canvas.alpha_composite(soft_glow(S, (0.74 * S, 0.24 * S), 0.42 * S, (92, 48, 10), 110))
    canvas.alpha_composite(soft_glow(S, (cx, cy), 0.44 * S, (255, 168, 64), 120))

    # 四角压暗
    vig = Image.new("L", (S, S), 0)
    ImageDraw.Draw(vig).rectangle([0, 0, S, S], fill=255)
    canvas.alpha_composite(soft_glow(S, (cx, cy), 0.86 * S, (2, 1, 0), 150, falloff=2.6))

    # 星尘
    stars = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    sd = ImageDraw.Draw(stars)
    palette = [(255, 240, 205), (255, 214, 140), (255, 250, 235), (240, 180, 90)]
    placed = 0
    while placed < 64:
        x = random.uniform(0.06 * S, 0.94 * S)
        y = random.uniform(0.06 * S, 0.94 * S)
        if math.hypot(x - cx, y - cy) < 0.36 * S:
            continue
        rad = random.choice([1.3, 1.7, 2.2, 2.8, 3.4]) * (S / 1024)
        alpha = random.randint(60, 190)
        col = random.choice(palette)
        sd.ellipse([x - rad, y - rad, x + rad, y + rad], fill=col + (alpha,))
        if rad > 2.6:
            sd.ellipse([x - rad * 2.6, y - rad * 2.6, x + rad * 2.6, y + rad * 2.6], fill=col + (26,))
        placed += 1
    stars = stars.filter(ImageFilter.GaussianBlur(0.7))
    canvas.alpha_composite(stars)
    return canvas


def draw_astrolabe(size, cx, cy, radius):
    """外围金色刻度环（浑天仪刻度）。"""
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)

    def ring(rad, width, color):
        w = max(1, int(round(width)))
        d.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], outline=color, width=w)

    # 双层外环
    ring(radius, 0.0145 * S, (232, 168, 76, 235))
    ring(radius - 0.030 * S, 0.0045 * S, (255, 214, 140, 150))

    # 刻度：每 6° 一格，每 30° 加长加亮
    ticks = 60
    for i in range(ticks):
        ang = math.radians(i * 360.0 / ticks - 90)
        major = (i % 5 == 0)
        r0 = radius - 0.030 * S - (0.002 * S)
        r1 = r0 - (0.036 * S if major else 0.017 * S)
        c, s = math.cos(ang), math.sin(ang)
        col = (255, 224, 160, 240) if major else (226, 160, 72, 170)
        d.line([cx + r0 * c, cy + r0 * s, cx + r1 * c, cy + r1 * s],
               fill=col, width=int((0.0068 if major else 0.004) * S))

    # 四个方位的菱形小星标
    for i in range(4):
        ang = math.radians(i * 90 - 90)
        p = radius - 0.085 * S
        x, y = cx + p * math.cos(ang), cy + p * math.sin(ang)
        r = 0.012 * S
        d.polygon([(x, y - r), (x + r, y), (x, y + r), (x - r, y)], fill=(255, 226, 168, 235))
    return layer


def ellipse_ring_layer(size, cx, cy, rx, ry, thickness, angle, main_color, hi_color, shadow_color):
    """绘制倾斜椭圆光环并拆分为（远端、近端）两层，返回 (back, front)。

    先在未旋转坐标系按长轴所在的水平线拆成上下两半（下半为朝向观察者的近端），
    再对两半做相同旋转以保持配准，避免球体前后遮挡关系出错。
    """
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    t = max(2, int(round(thickness)))

    # 暗色描边打底，增加立体感
    bbox_sh = [cx - rx - t * 0.35, cy - ry - t * 0.35, cx + rx + t * 0.35, cy + ry + t * 0.35]
    d.ellipse(bbox_sh, outline=shadow_color, width=max(2, int(t * 1.7)))

    # 主环
    d.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], outline=main_color, width=t)

    # 内缘高光细线
    inset = t * 0.30
    d.ellipse([cx - rx + inset, cy - ry + inset, cx + rx - inset, cy + ry - inset],
              outline=hi_color, width=max(2, int(t * 0.30)))

    # 外缘更亮的一道细线（模拟金属反光）
    d.ellipse([cx - rx - t * 0.34, cy - ry - t * 0.34, cx + rx + t * 0.34, cy + ry + t * 0.34],
              outline=tuple(list(main_color[:3]) + [150]), width=max(2, int(t * 0.16)))

    yy = int(round(cy))
    back = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    front = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    back.paste(layer.crop((0, 0, size, yy)), (0, 0))
    front.paste(layer.crop((0, yy, size, size)), (0, yy))

    back = back.rotate(angle, resample=Image.BICUBIC, center=(cx, cy))
    front = front.rotate(angle, resample=Image.BICUBIC, center=(cx, cy))
    return back, front


def draw_orb(size, cx, cy, r):
    """金色星核：暖白高光 → 金色主体 → 深铜边缘，含经纬环纹与边缘轮廓光。"""
    disc = circle_mask(size, cx, cy, r)
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))

    # 球体径向渐变：偏左上高光
    hx, hy = cx - 0.30 * r, cy - 0.34 * r
    d = int(2.7 * r)
    g = ImageOps.invert(Image.radial_gradient("L")).resize((d, d), Image.LANCZOS)
    shade = Image.new("L", (size, size), 0)
    shade.paste(g, (int(hx - d / 2), int(hy - d / 2)))
    shade = ImageChops.multiply(shade, disc)
    # 映射：暗部深铜 (58, 26, 6) → 中间金 (214, 134, 40) → 高光暖白 (255, 240, 200)
    stops = [
        (0.00, (36, 16, 4)),
        (0.28, (128, 66, 16)),
        (0.55, (226, 150, 48)),
        (0.80, (255, 208, 116)),
        (1.00, (255, 248, 224)),
    ]

    def ramp(v):
        t = v / 255.0
        for i in range(len(stops) - 1):
            a, ca = stops[i]
            b, cb = stops[i + 1]
            if t <= b:
                k = 0 if b == a else (t - a) / (b - a)
                return tuple(int(ca[j] + (cb[j] - ca[j]) * k) for j in range(3))
        return stops[-1][1]

    lut_r = [ramp(v)[0] for v in range(256)]
    lut_g = [ramp(v)[1] for v in range(256)]
    lut_b = [ramp(v)[2] for v in range(256)]
    body = Image.merge("RGB", (shade.point(lut_r), shade.point(lut_g), shade.point(lut_b))).convert("RGBA")
    body.putalpha(disc)
    layer.alpha_composite(body)

    # 球面上的经纬环纹（暗金细线，被球体裁切）
    lines = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ld = ImageDraw.Draw(lines)
    lw = max(2, int(0.016 * r))
    # 纬线：几条水平椭圆
    for k, yy in enumerate([-0.52, -0.18, 0.20, 0.56]):
        ry_e = r * (0.18 + 0.10 * abs(yy))
        rx_e = r * math.sqrt(max(0.0, 1 - yy * yy * 0.92))
        ld.ellipse([cx - rx_e, cy + yy * r - ry_e, cx + rx_e, cy + yy * r + ry_e],
                   outline=(96, 46, 10, 120 if k != 1 else 160), width=lw)
    # 经线：竖向椭圆
    for rx_e in [0.34, 0.72]:
        ld.ellipse([cx - r * rx_e, cy - r, cx + r * rx_e, cy + r],
                   outline=(112, 56, 14, 110), width=lw)
    lines.putalpha(ImageChops.multiply(lines.getchannel("A"), disc))
    layer.alpha_composite(lines)

    # 右下边缘轮廓光（暖金）
    rim_outer = disc
    rim_inner = circle_mask(size, cx - 0.075 * r, cy - 0.075 * r, 0.93 * r)
    rim = ImageChops.subtract(rim_outer, rim_inner).filter(ImageFilter.GaussianBlur(0.022 * r))
    rim = ImageChops.multiply(rim, disc)
    layer.alpha_composite(color_layer(size, (255, 206, 120), rim.point(lambda v: int(v * 0.9))))

    # 左上镜面高光
    spec = radial_mask(size, (hx, hy), 0.36 * r, 230, falloff=1.9)
    spec = ImageChops.multiply(spec.filter(ImageFilter.GaussianBlur(0.025 * r)), disc)
    layer.alpha_composite(color_layer(size, (255, 250, 232), spec))

    # 第二小高光点
    spec2 = radial_mask(size, (cx - 0.12 * r, cy - 0.54 * r), 0.11 * r, 180, falloff=2.0)
    spec2 = ImageChops.multiply(spec2.filter(ImageFilter.GaussianBlur(0.012 * r)), disc)
    layer.alpha_composite(color_layer(size, (255, 255, 248), spec2))

    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(layer, (0, 0), disc)
    return out


def draw_sparkle(size, x, y, r, color=(255, 240, 200)):
    """四芒星光。"""
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    k = 0.16 * r
    pts = [
        (x, y - r), (x + k, y - k), (x + r, y), (x + k, y + k),
        (x, y + r), (x - k, y + k), (x - r, y), (x - k, y - k),
    ]
    d.polygon(pts, fill=color + (255,))
    layer = Image.alpha_composite(layer, soft_glow(size, (x, y), r * 1.6, color, 140))
    return layer


def main():
    random.seed(20261229)
    cx = cy = S / 2
    r_orb = 0.145 * S

    canvas = build_background()

    # 1) 外围浑天仪刻度环（整体在轨道环之后）
    astro = draw_astrolabe(S, cx, cy, radius=0.425 * S)
    glow = astro.filter(ImageFilter.GaussianBlur(0.010 * S))
    canvas.alpha_composite(color_layer(S, (255, 176, 72), glow.getchannel("A").point(lambda v: int(v * 0.75))))
    canvas.alpha_composite(astro)

    # 2) 轨道金环
    ring_a = ellipse_ring_layer(
        S, cx, cy, rx=0.335 * S, ry=0.105 * S, thickness=0.0250 * S, angle=-24,
        main_color=(255, 200, 104, 255), hi_color=(255, 244, 204, 240),
        shadow_color=(96, 44, 8, 210),
    )
    ring_b = ellipse_ring_layer(
        S, cx, cy, rx=0.305 * S, ry=0.090 * S, thickness=0.0200 * S, angle=42,
        main_color=(246, 168, 62, 255), hi_color=(255, 232, 170, 235),
        shadow_color=(84, 38, 8, 200),
    )
    ring_c = ellipse_ring_layer(
        S, cx, cy, rx=0.255 * S, ry=0.070 * S, thickness=0.0115 * S, angle=86,
        main_color=(228, 146, 52, 235), hi_color=(255, 222, 156, 210),
        shadow_color=(72, 32, 8, 170),
    )

    # 光环辉光
    for ring, col, blur, k in (
        (ring_a, (255, 168, 60), 0.016 * S, 0.85),
        (ring_b, (255, 148, 44), 0.014 * S, 0.75),
        (ring_c, (255, 140, 40), 0.010 * S, 0.55),
    ):
        for half in ring:
            g = half.filter(ImageFilter.GaussianBlur(blur))
            canvas.alpha_composite(color_layer(S, col, g.getchannel("A").point(lambda v: int(v * k))))

    # 远端（球体后方）
    canvas.alpha_composite(ring_c[0])
    canvas.alpha_composite(ring_b[0])
    canvas.alpha_composite(ring_a[0])

    # 3) 星核
    canvas.alpha_composite(soft_glow(S, (cx, cy), 1.95 * r_orb, (255, 176, 70), 150))
    canvas.alpha_composite(soft_glow(S, (cx, cy), 1.28 * r_orb, (255, 224, 150), 120))
    orb = draw_orb(S, cx, cy, r_orb)
    canvas.alpha_composite(orb)

    # 4) 近端（覆盖在星核前方）
    canvas.alpha_composite(ring_a[1])
    canvas.alpha_composite(ring_b[1])
    canvas.alpha_composite(ring_c[1])

    # 5) 星芒点缀
    canvas.alpha_composite(draw_sparkle(S, 0.715 * S, 0.255 * S, 0.050 * S))
    canvas.alpha_composite(draw_sparkle(S, 0.265 * S, 0.715 * S, 0.030 * S, (255, 220, 160)))
    canvas.alpha_composite(draw_sparkle(S, 0.215 * S, 0.315 * S, 0.018 * S, (255, 236, 196)))

    # 6) 圆角方形裁切
    mask = rounded_mask(S, radius=int(0.225 * S))
    final = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    final.paste(canvas, (0, 0), mask)

    # 7) 输出
    png_size = 512
    icon_png = final.resize((png_size, png_size), Image.LANCZOS)
    frames = [final.resize((s, s), Image.LANCZOS) for s in ICO_SIZES]

    build_dir = ROOT / "build"
    electron_dir = ROOT / "electron"
    build_dir.mkdir(parents=True, exist_ok=True)
    electron_dir.mkdir(parents=True, exist_ok=True)

    png_path = build_dir / "icon.png"
    ico_path = electron_dir / "icon.ico"

    icon_png.save(png_path, format="PNG", optimize=True)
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
