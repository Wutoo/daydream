# -*- coding: utf-8 -*-
"""
从「古韵新筑」PPT 模板里取出风景照片，裁成小书各页需要的比例，存到 assets/book/。

用法：  python tools/build_book_images.py <模板.pptx>
"""
import io
import os
import re
import sys
import zipfile

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "book")

# (输出名, 模板里的图片, 目标宽高比, 裁切时水平偏重 0~1, 垂直偏重 0~1, 先裁掉底部多少像素)
SHOTS = [
    ("cover",     "image2.png",  1.17, 0.45, 0.50, 0),     # 封面：暮色里的水乡
    ("circle",    "image3.jpeg", 1.00, 0.50, 0.50, 0),     # 目录：圆形照片（照着模板第 2 页）
    ("about",     "image15.jpeg", 1.44, 0.50, 0.50, 0),     # 关于我：绿水白墙
    ("section",   "image5.jpeg",  0.72, 0.50, 0.50, 0),    # 贰 · 章节页：整页
    ("wedding",   "image7.jpeg",  1.25, 0.50, 0.50, 0),    # 婚礼跟拍实习：落日
    ("volunteer", "image13.jpeg", 1.25, 0.50, 0.50, 0),    # 卫星志愿者：圆桥
    ("contest",   "image11.jpeg", 1.50, 0.50, 0.50, 48),   # 攻防比赛：裁掉底部的图库水印
    ("life",      "image6.jpeg",  2.00, 0.50, 0.62, 0),    # 生活里的我：摇橹船
    ("likes",     "image12.jpeg", 0.49, 0.50, 0.50, 0),    # 喜欢的：黄昏小河（竖图）
    ("now",       "image14.jpeg", 1.89, 0.50, 0.50, 0),    # 正在做：灯笼街
    ("thanks",    "image1.png",   0.72, 0.50, 0.50, 0),    # 谢谢：整页
    ("tobe",      "image16.jpeg", 0.72, 0.62, 0.50, 0),    # 未完待续：小镇与远山（整页）
]


def crop_to(im, ratio, bx, by):
    w, h = im.size
    if w / h > ratio:
        nw = int(round(h * ratio))
        x0 = int(round((w - nw) * bx))
        box = (x0, 0, x0 + nw, h)
    else:
        nh = int(round(w / ratio))
        y0 = int(round((h - nh) * by))
        box = (0, y0, w, y0 + nh)
    return im.crop(box)


def main():
    if len(sys.argv) < 2:
        sys.exit("用法: python tools/build_book_images.py <模板.pptx>")
    z = zipfile.ZipFile(sys.argv[1])
    names = set(z.namelist())
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):
        if f.endswith(".webp"):
            os.remove(os.path.join(OUT, f))
    for name, src, ratio, bx, by, cut in SHOTS:
        member = "ppt/media/" + src
        if member not in names:
            sys.exit("模板里找不到图片: " + src)
        im = Image.open(io.BytesIO(z.read(member))).convert("RGB")
        if cut and cut < im.height:
            im = im.crop((0, 0, im.width, im.height - cut))
        im = crop_to(im, ratio, bx, by)
        long_edge = 1500 if max(im.size) > 1500 else max(im.size)
        scale = long_edge / float(max(im.size))
        if scale < 1:
            im = im.resize((int(im.width * scale), int(im.height * scale)), Image.LANCZOS)
        path = os.path.join(OUT, re.sub(r"\W+", "", name) + ".webp")
        im.save(path, "WEBP", quality=82, method=6)
        print("%-10s %-13s -> %4dx%-4d %6.1f KB" % (name, src, im.width, im.height, os.path.getsize(path) / 1024.0))


if __name__ == "__main__":
    main()
