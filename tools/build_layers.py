# -*- coding: utf-8 -*-
"""
DAYDREAM 素材拆分脚本

从主视觉原图 assets/src/master.png 生成：
  assets/layers/base.jpg   带柔焦延展边缘的底图
  assets/layers/*.webp     各个可独立响应的图层（带透明通道与羽化边）
  assets/layers.js         图层位置 / 深度 / 点击区域数据，供网页使用
  assets/photos/*.webp     相册占位图（从原图裁切）
  assets/polaroid.webp     茶桌上拍立得的照片

用法：  python tools/build_layers.py
可选：  python tools/build_layers.py <预览输出目录>   额外输出拆分效果预览图
"""
import json
import math
import os
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps, ImageStat

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "assets", "src", "master.png")
OUT = os.path.join(ROOT, "assets", "layers")
PHOTOS = os.path.join(ROOT, "assets", "photos")
BASE_NAME = "base.jpg"

PAD = 320        # 底图四周延展的像素（柔焦延展边），保证镜头移动时不露底
BORDER = 40      # 图层碰到原图边缘时的淡出宽度
PREVIEW_DIR = sys.argv[1] if len(sys.argv) > 1 else None

im = Image.open(SRC).convert("RGB")
W, H = im.size


# ---------------------------------------------------------------- 基础工具
def clamp01(v):
    return 0.0 if v < 0 else 1.0 if v > 1 else v


def smooth_step(t):
    return t * t * (3 - 2 * t)


def spline(pts, n=6):
    """闭合 Catmull-Rom：把手标的折点变成顺滑的轮廓线。"""
    out = []
    count = len(pts)
    for i in range(count):
        p0, p1, p2, p3 = pts[i - 1], pts[i], pts[(i + 1) % count], pts[(i + 2) % count]
        for k in range(n):
            t = k / n
            t2 = t * t
            t3 = t2 * t
            out.append(tuple(
                0.5 * (2 * p1[a] + (-p0[a] + p2[a]) * t
                       + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2
                       + (-p0[a] + 3 * p1[a] - 3 * p2[a] + p3[a]) * t3)
                for a in (0, 1)))
    return out


def ramp(length, start, total, b):
    """一维淡出曲线：靠近 total 两端 b 像素内从 0 过渡到 1。"""
    vals = bytearray(length)
    for i in range(length):
        g = start + i
        d = min(g + 0.5, total - 0.5 - g)
        vals[i] = round(255 * smooth_step(clamp01(d / b)))
    return bytes(vals)


def border_mask(box, b=BORDER):
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    if x0 > b and y0 > b and x1 < W - b and y1 < H - b:
        return None
    hx = Image.frombytes("L", (w, 1), ramp(w, x0, W, b)).resize((w, h))
    vy = Image.frombytes("L", (1, h), ramp(h, y0, H, b)).resize((w, h))
    return ImageChops.multiply(hx, vy)


def poly_mask(pts, box, feather, expand=0):
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    pad = int(feather * 3) + 6
    m = Image.new("L", (w + 2 * pad, h + 2 * pad), 0)
    d = ImageDraw.Draw(m)
    p = [(x - x0 + pad, y - y0 + pad) for x, y in pts]
    d.polygon(p, fill=255)
    if feather > 0:
        sigma = feather * 0.6
        # 描边补偿模糊，让 50% 等值线仍然落在轮廓上
        d.line(p + [p[0]], fill=255, width=max(1, int(sigma + 2 * expand)))
        m = m.filter(ImageFilter.GaussianBlur(sigma))
    return m.crop((pad, pad, pad + w, pad + h))


def key_alpha(box):
    """亮度抠像：暖白的天空变透明，柳条保留。"""
    b = im.crop(box).getchannel("B")
    lut = [round(255 * clamp01((196 - v) / 68.0)) for v in range(256)]
    return b.point(lut).filter(ImageFilter.GaussianBlur(0.8))


def shape_mask(pts, box, dilate):
    m = Image.new("L", (box[2] - box[0], box[3] - box[1]), 0)
    ImageDraw.Draw(m).polygon([(x - box[0], y - box[1]) for x, y in pts], fill=255)
    if dilate > 0:
        return m.filter(ImageFilter.MaxFilter(dilate * 2 + 1))
    return m.filter(ImageFilter.MinFilter(-dilate * 2 + 1)) if dilate else m


def fill_region(src, pts, erode, sharp, steps=34):
    """扩散填充：用物件四周的颜色把物件区域柔和地填平。erode 为向内收缩的像素。"""
    if not sharp:
        pts = spline(pts, 4)
    box = bbox_of(pts, 110)
    crop = src.crop(box)
    m = shape_mask(pts, box, -erode)
    ring = ImageChops.subtract(m.filter(ImageFilter.MaxFilter(31)), m)
    mean = ImageStat.Stat(crop, mask=ring).mean
    filled = crop.copy()
    filled.paste(tuple(int(round(v)) for v in mean), (0, 0), m)
    for _ in range(steps):
        filled.paste(filled.filter(ImageFilter.GaussianBlur(9)), (0, 0), m)
    out = src.copy()
    out.paste(filled, box[:2], m)
    return out


def bbox_of(pts, grow):
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    return (max(0, int(min(xs)) - grow), max(0, int(min(ys)) - grow),
            min(W, int(max(xs)) + grow + 1), min(H, int(max(ys)) + grow + 1))


# ---------------------------------------------------------------- 轮廓
SKY = [(255, 150), (320, 118), (390, 128), (450, 160), (520, 200), (600, 235), (680, 265),
       (720, 300), (700, 340), (620, 332), (520, 328), (430, 332), (350, 340), (290, 328),
       (256, 290), (248, 220)]

GARDEN = [(240, 330), (330, 318), (450, 312), (600, 316), (720, 326), (810, 340), (850, 380),
          (862, 450), (862, 530), (830, 585), (760, 610), (660, 616), (560, 605), (470, 590),
          (400, 592), (330, 585), (280, 560), (252, 500), (240, 420)]

HOUSE = [(836, 0), (1536, 0), (1536, 600), (1480, 600), (1400, 590), (1300, 586), (1200, 582),
         (1100, 576), (1000, 570), (900, 564), (852, 556), (840, 500), (838, 300), (832, 100)]

HYDRANGEA = [(0, 352), (70, 356), (140, 372), (210, 392), (270, 420), (320, 455), (350, 500),
             (360, 560), (340, 605), (270, 620), (190, 616), (110, 618), (40, 630), (0, 640)]

DOG = [(0, 700), (30, 662), (70, 638), (110, 630), (150, 627), (185, 624), (215, 620), (240, 608),
       (262, 593), (280, 574), (290, 555), (300, 542), (320, 538), (350, 539), (380, 549),
       (400, 561), (416, 576), (420, 594), (416, 612), (412, 632), (400, 640), (382, 644),
       (378, 656), (388, 672), (392, 692), (390, 715), (392, 745), (396, 778), (385, 786),
       (350, 786), (336, 762), (300, 754), (260, 758), (200, 758), (140, 758), (80, 755),
       (30, 750), (0, 742)]

DOG_HEAD = [
            (276, 600), (282, 580), (288, 568), (300, 556), (318, 546), (340, 540), (365, 539), (388, 546),
            (404, 552), (414, 564), (420, 580), (422, 594), (418, 610), (416, 628), (410, 638), (396, 642),
            (392, 662), (380, 668), (350, 662), (325, 652), (305, 640), (286, 622)]

CAT = [(8, 850), (12, 822), (22, 800), (38, 783), (60, 774), (90, 768), (120, 769), (150, 772),
       (175, 767), (192, 758), (197, 750), (206, 752), (212, 772), (225, 770), (240, 764),
       (262, 762), (278, 753), (287, 754), (287, 776), (284, 800), (282, 830), (284, 845),
       (290, 850), (288, 862), (270, 866), (240, 866), (210, 866), (190, 866), (165, 877),
       (125, 888), (75, 890), (30, 888), (12, 872)]

BLANKET = [(0, 826), (40, 830), (100, 840), (160, 850), (230, 845), (280, 830), (320, 832),
           (350, 842), (378, 862), (396, 890), (402, 925), (396, 952), (378, 972), (330, 982),
           (270, 985), (210, 990), (150, 992), (90, 1000), (40, 1010), (0, 1010)]

PERSON = [(1000, 262), (1030, 245), (1060, 250), (1085, 262), (1105, 285), (1122, 312), (1128, 340),
          (1130, 364), (1160, 356), (1200, 350), (1222, 352), (1230, 372), (1232, 420), (1228, 470),
          (1215, 505), (1206, 550), (1198, 600), (1192, 650), (1186, 700), (1180, 730), (1140, 730),
          (1120, 722), (1112, 700), (1000, 714), (930, 722), (915, 722), (906, 780), (896, 840),
          (880, 900), (866, 960), (852, 1024), (405, 1024), (392, 985), (375, 940), (360, 890),
          (350, 815), (358, 752), (372, 700), (390, 650), (415, 610), (470, 604), (530, 606),
          (565, 604), (610, 636), (640, 652), (654, 640), (672, 606), (698, 580), (720, 560),
          (750, 525), (780, 480), (820, 448), (870, 438), (900, 425), (912, 400), (913, 350),
          (930, 310), (960, 285)]

CUP = [
       (796, 580), (800, 575), (830, 573), (862, 573), (869, 577), (870, 600), (868, 620), (862, 632),
       (845, 638), (815, 638), (802, 632), (796, 618), (795, 598)]

TABLE = [(947, 826), (990, 800), (1050, 775), (1110, 755), (1160, 742),
         (1195, 738), (1205, 722), (1212, 700), (1210, 668), (1222, 656), (1250, 640), (1268, 631),
         (1298, 628), (1306, 620), (1316, 628), (1345, 632), (1366, 642), (1376, 660), (1380, 682),
         (1392, 682), (1403, 700), (1403, 718), (1393, 730), (1381, 732), (1380, 748), (1395, 752),
         (1415, 760), (1422, 735), (1428, 680), (1434, 640), (1405, 618), (1375, 592), (1352, 548),
         (1340, 500), (1348, 470), (1385, 455), (1440, 448), (1500, 442), (1536, 436), (1536, 940),
         (1480, 935), (1400, 928), (1300, 922), (1240, 918), (1150, 908), (1055, 912), (1005, 898),
         (962, 872), (948, 846)]

TEAPOT = [
          (1230, 662), (1250, 648), (1272, 640), (1296, 635), (1304, 632), (1318, 632), (1326, 638), (1348, 638),
          (1366, 642), (1376, 660), (1380, 682), (1392, 682), (1403, 700), (1403, 718), (1393, 730), (1381, 732),
          (1380, 748), (1395, 752), (1405, 748), (1406, 766), (1394, 778), (1360, 785), (1300, 787), (1246, 781),
          (1218, 772), (1206, 752), (1206, 740), (1228, 734), (1250, 728), (1262, 716), (1248, 698), (1236, 680),
          (1228, 668)]

BOOK = [
        (1176, 779), (1360, 797), (1361, 809), (1350, 835), (1335, 858), (1318, 878), (1304, 896), (1290, 897),
        (1250, 896), (1200, 894), (1150, 891), (1100, 887), (1087, 883), (1087, 862), (1092, 846), (1120, 822),
        (1148, 797)]

TRUNK = [(0, 236), (50, 204), (100, 168), (150, 132), (195, 100), (228, 74), (245, 50), (258, 20),
         (262, 0), (0, 0), (0, 480), (28, 470), (50, 446), (68, 404), (95, 364), (128, 316),
         (160, 264), (186, 222), (208, 184), (226, 150), (240, 144), (254, 150), (262, 120)]

CANOPY = [(0, 0), (870, 0), (880, 60), (870, 140), (885, 220), (870, 290), (840, 318), (800, 340),
          (760, 372), (735, 420), (700, 445), (665, 440), (640, 420), (625, 395), (600, 400),
          (580, 440), (560, 462), (530, 455), (505, 420), (480, 392), (455, 372), (420, 372),
          (392, 400), (372, 430), (352, 432), (330, 410), (312, 385), (295, 372), (270, 366),
          (250, 372), (232, 388), (210, 398), (190, 396), (165, 384), (140, 378), (110, 380),
          (80, 392), (60, 396), (40, 400), (0, 396)]

DOVE = [
        (1232, 30), (1246, 40), (1262, 52), (1272, 56), (1276, 50), (1280, 40), (1290, 24), (1302, 14),
        (1311, 12), (1312, 34), (1306, 52), (1300, 60), (1308, 66), (1312, 80), (1310, 92), (1312, 102),
        (1300, 102), (1296, 94), (1290, 99), (1284, 98), (1280, 94), (1272, 96), (1270, 90), (1276, 82),
        (1270, 70), (1262, 64), (1248, 50), (1236, 38)]
DOVE2 = [
         (1016, 120), (1020, 108), (1028, 102), (1040, 103), (1048, 104), (1058, 98), (1072, 98), (1070, 110),
         (1074, 124), (1070, 134), (1072, 140), (1058, 140), (1050, 146), (1030, 145), (1016, 147), (1010, 144),
         (1018, 138), (1020, 128)]
BIRD = [
        (1229, 326), (1233, 316), (1244, 311), (1256, 311), (1264, 316), (1272, 320), (1282, 330), (1290, 342),
        (1296, 356), (1296, 366), (1284, 368), (1270, 364), (1258, 371), (1246, 368), (1238, 356), (1232, 340)]

FG_BL = [(0, 962), (60, 952), (130, 960), (190, 946), (250, 952), (290, 962), (330, 940), (380, 930),
         (420, 940), (420, 1024), (0, 1024)]
FG_C = [(390, 890), (430, 880), (470, 900), (520, 900), (560, 930), (580, 1024), (385, 1024), (380, 940)]
FG_R = [(1265, 905), (1300, 870), (1330, 845), (1380, 850), (1420, 835), (1460, 850), (1500, 840),
        (1536, 850), (1536, 1024), (1240, 1024), (1245, 950)]

# id, 轮廓, 羽化, 叠放顺序(小在后), 视差深度(负远正近), 行为类型, 变换原点, 附加参数
DEFS = [
    ("sky",       SKY,       50, 2,  -0.60, "static",   None,       {}),
    ("garden",    GARDEN,    45, 3,  -0.35, "static",   None,       {}),
    ("house",     HOUSE,     40, 4,  -0.20, "static",   None,       {}),
    ("hydrangea", HYDRANGEA, 30, 5,   0.10, "sway",     (170, 640), {"amp": 0.25}),
    ("dog",       DOG,       10, 6,   0.15, "dog",      (200, 786), {}),
    ("doghead",   DOG_HEAD,   5, 7,   0.17, "doghead",  (300, 628), {}),
    ("table",     TABLE,     12, 8,   0.30, "static",   None,       {"hit": False}),
    ("book",      BOOK,       3, 9,   0.35, "book",     (1230, 838), {"sharp": True}),
    ("teapot",    TEAPOT,     5, 9,   0.33, "teapot",   (1300, 770), {"sharp": True}),
    ("person",    PERSON,    14, 10,  0.22, "person",   (850, 690), {"hit": False}),
    ("cup",       CUP,        3, 11,  0.26, "cup",      (836, 600), {"sharp": True}),
    ("blanket",   BLANKET,   16, 12,  0.40, "static",   None,       {"hit": False}),
    ("cat",       CAT,        4, 13,  0.45, "cat",      (150, 870), {}),
    ("trunk",     TRUNK,      8, 14,  0.55, "static",   None,       {"hit": False}),
    ("canopy",    CANOPY,    14, 15,  0.60, "canopy",   (440, 0),   {"key": True, "cut": TRUNK, "hit": False}),
    ("chime",     None,       3, 16,  0.60, "chime",    (254, 140), {"box": (218, 128, 288, 352), "sharp": True, "force": True}),
    ("dove",      DOVE,       3, 16,  0.02, "dove",     (1275, 70), {"float": 1, "sharp": True}),
    ("dove2",     DOVE2,      3, 16,  0.02, "dove",     (1045, 124), {"float": 2, "sharp": True}),
    ("bird",      BIRD,       3, 17,  0.26, "bird",     (1260, 366), {"sharp": True}),
    ("fg_bl",     FG_BL,     14, 18,  0.90, "sway",     (210, 1024), {"amp": 0.35}),
    ("fg_c",      FG_C,      12, 18,  0.90, "sway",     (480, 1024), {"amp": 0.45}),
    ("fg_r",      FG_R,      16, 18,  0.90, "sway",     (1390, 1024), {"amp": 0.30}),
]

CHIME_SHAPE = [
               (238, 138), (260, 138), (266, 148), (276, 170), (278, 195), (270, 215), (266, 228), (265, 300),
               (263, 344), (236, 344), (233, 300), (232, 228), (226, 215), (220, 195), (222, 170), (232, 148)]

# 需要在底图里“挖掉再填平”的小物件：键是物件自己的图层 id
FILLERS = {"bird": BIRD, "dove": DOVE, "dove2": DOVE2, "chime": CHIME_SHAPE, "cup": CUP,
           "teapot": TEAPOT, "book": BOOK, "cat": CAT, "doghead": DOG_HEAD}


# ---------------------------------------------------------------- 生成
LAYERS = []
imx = None  # 小物件被填平后的整张图


def build_layer(name, pts, feather, z, depth, kind, origin, extra):
    keyed = extra.get("key", False)
    sharp = extra.get("sharp", False)
    if "box" in extra:
        box = extra["box"]
        pts = CHIME_SHAPE
    else:
        pts = pts if sharp else spline(pts, 6)
        box = bbox_of(pts, int(feather * 3) + BORDER + 4)

    alpha = poly_mask(pts, box, feather, 3 if name in FILLERS else 0)
    if extra.get("force"):
        alpha = ImageChops.lighter(alpha, poly_mask(pts, box, 2, 3))
    if "cut" in extra:
        cut_pts = spline(extra["cut"], 4)
        cut_mask = poly_mask(cut_pts, box, 8)
        alpha = ImageChops.multiply(alpha, ImageChops.invert(cut_mask))
    if keyed:
        alpha = ImageChops.multiply(alpha, key_alpha(box))
    bm = border_mask(box)
    if bm is not None:
        alpha = ImageChops.multiply(alpha, bm)

    src = imx
    if name in FILLERS:  # 物件自己的图层保留原像素，其它图层里这里是填平的
        own_pts = FILLERS[name] if sharp else spline(FILLERS[name], 6)
        own_box = bbox_of(own_pts, 12)
        src = imx.copy()
        src.paste(im.crop(own_box), own_box[:2], shape_mask(own_pts, own_box, 7))
    rgba = src.crop(box).convert("RGBA")
    rgba.putalpha(alpha)
    os.makedirs(OUT, exist_ok=True)
    fname = "%s.webp" % name
    rgba.save(os.path.join(OUT, fname), "WEBP", quality=92, method=6)

    x0, y0, x1, y1 = box
    interactive = kind in ("dog", "doghead", "book", "teapot", "cup", "cat", "chime", "dove", "bird")
    LAYERS.append({
        "id": name, "f": "assets/layers/" + fname,
        "x": x0, "y": y0, "w": x1 - x0, "h": y1 - y0,
        "z": z, "depth": depth, "kind": kind,
        "origin": list(origin) if origin else None,
        "amp": extra.get("amp", 0), "float": extra.get("float", 0),
        "hit": ([round(v, 1) for xy in pts for v in xy] if (interactive and extra.get("hit", True)) else None),
    })
    return rgba


def build_patch(name, d):
    """补底图层：物件整个被填平后的背景。平时藏在本体下面，
    本体被点击 / 飞走时显示出来，避免底图里残留的边缘露出来。"""
    sharp = d[7].get("sharp", False)
    raw = FILLERS[name]
    pts = raw if sharp else spline(raw, 6)
    filled = fill_region(im, raw, -5, sharp)
    box = bbox_of(pts, 24)
    alpha = poly_mask(pts, box, 4, 4)
    bm = border_mask(box)
    if bm is not None:
        alpha = ImageChops.multiply(alpha, bm)
    rgba = filled.crop(box).convert("RGBA")
    rgba.putalpha(alpha)
    fname = name + "_patch.webp"
    rgba.save(os.path.join(OUT, fname), "WEBP", quality=92, method=6)
    x0, y0, x1, y1 = box
    entry = {
        "id": name + "_patch", "f": "assets/layers/" + fname,
        "x": x0, "y": y0, "w": x1 - x0, "h": y1 - y0,
        "z": d[3], "depth": d[4], "kind": "patch", "for": name,
        "origin": None, "amp": 0, "float": 0, "hit": None,
    }
    # 放在本体前面：叠放顺序相同时，后面的（本体）画在上面
    at = next(i for i, v in enumerate(LAYERS) if v["id"] == name)
    LAYERS.insert(at, entry)


def build_base():
    big = Image.new("RGB", (W + 2 * PAD, H + 2 * PAD))
    big.paste(im, (PAD, PAD))
    big.paste(ImageOps.mirror(im.crop((0, 0, PAD, H))), (0, PAD))
    big.paste(ImageOps.mirror(im.crop((W - PAD, 0, W, H))), (PAD + W, PAD))
    big.paste(ImageOps.flip(im.crop((0, 0, W, PAD))), (PAD, 0))
    big.paste(ImageOps.flip(im.crop((0, H - PAD, W, H))), (PAD, PAD + H))
    big.paste(ImageOps.flip(ImageOps.mirror(im.crop((0, 0, PAD, PAD)))), (0, 0))
    big.paste(ImageOps.flip(ImageOps.mirror(im.crop((W - PAD, 0, W, PAD)))), (PAD + W, 0))
    big.paste(ImageOps.flip(ImageOps.mirror(im.crop((0, H - PAD, PAD, H)))), (0, PAD + H))
    big.paste(ImageOps.flip(ImageOps.mirror(im.crop((W - PAD, H - PAD, W, H)))), (PAD + W, PAD + H))

    # 延展区：离原图越远越虚、越暗，读起来像镜头焦外
    bw, bh = big.size

    def dist(length, start):
        vals = bytearray(length)
        for i in range(length):
            g = start + i
            vals[i] = round(255 * smooth_step(clamp01(max(0.0, PAD - g, g - (PAD + W) + 1) / 70.0)))
        return vals
    hx = Image.frombytes("L", (bw, 1), bytes(dist(bw, 0))).resize((bw, bh))
    vy = Image.frombytes("L", (1, bh), bytes(dist(bh, 0))).resize((bw, bh))
    soft = ImageChops.lighter(hx, vy)
    blurred = big.filter(ImageFilter.GaussianBlur(30))
    base = Image.composite(blurred, big, soft)

    def dark(length):
        vals = bytearray(length)
        for i in range(length):
            g = i
            vals[i] = 255 - round(46 * smooth_step(clamp01(max(0.0, PAD - g, g - (PAD + W) + 1) / PAD)))
        return vals
    dx = Image.frombytes("L", (bw, 1), bytes(dark(bw))).resize((bw, bh))
    dy = Image.frombytes("L", (1, bh), bytes(dark(bh))).resize((bw, bh))
    dk = ImageChops.darker(dx, dy)
    base = ImageChops.multiply(base, Image.merge("RGB", (dk, dk, dk)))
    base.save(os.path.join(OUT, BASE_NAME), "JPEG", quality=88, optimize=True, progressive=True)

    left = base.crop((0, PAD, 60, PAD + H)).resize((1, 1)).getpixel((0, 0))
    right = base.crop((PAD + W - 60, PAD, PAD + W, PAD + H)).resize((1, 1)).getpixel((0, 0))
    bg = tuple((a + b) // 2 for a, b in zip(left, right))
    return "#%02x%02x%02x" % bg


def build_photos():
    os.makedirs(PHOTOS, exist_ok=True)
    shots = [
        ("cat", "打盹的猫", (20, 730, 420, 1030)),
        ("dog", "等你去散步", (0, 490, 400, 790)),
        ("tea", "还温着的茶", (1070, 590, 1470, 890)),
        ("hydrangea", "蓝绣球", (0, 330, 400, 630)),
        ("dove", "屋檐下的白鸽", (1136, 0, 1536, 300)),
        ("flowers", "窗边的花", (1136, 386, 1536, 686)),
    ]
    for key, _, (x0, y0, x1, y1) in shots:
        im.crop((x0, y0, x1, y1)).resize((640, 480), Image.LANCZOS).save(
            os.path.join(PHOTOS, key + ".webp"), "WEBP", quality=84, method=6)
    im.crop((20, 735, 310, 920)).resize((420, 268), Image.LANCZOS).save(
        os.path.join(ROOT, "assets", "polaroid.webp"), "WEBP", quality=86, method=6)


def preview(amp, name):
    canvas = Image.open(os.path.join(OUT, BASE_NAME)).convert("RGBA")
    files = {l["id"]: Image.open(os.path.join(ROOT, l["f"])) for l in LAYERS}
    for l in sorted(LAYERS, key=lambda v: v["z"]):
        dx = int(round(l["depth"] * amp))
        dy = int(round(l["depth"] * amp * 0.6))
        canvas.alpha_composite(files[l["id"]], (PAD + l["x"] + dx, PAD + l["y"] + dy))
    canvas = canvas.crop((PAD - 90, PAD - 60, PAD + W + 90, PAD + H + 60))
    path = os.path.join(PREVIEW_DIR, name)
    canvas.convert("RGB").save(path, "JPEG", quality=88)


def main():
    os.makedirs(OUT, exist_ok=True)
    for old in os.listdir(OUT):
        os.remove(os.path.join(OUT, old))
    global imx
    imx = im
    by_id = {d[0]: d for d in DEFS}
    for fid, filler in FILLERS.items():
        d = by_id[fid]
        imx = fill_region(imx, filler, d[2] + 6, d[7].get("sharp", False))
    for d in DEFS:
        build_layer(d[0], d[1], d[2], d[3], d[4], d[5], d[6], d[7])
    for fid in FILLERS:
        build_patch(fid, by_id[fid])
    bg = build_base()
    build_photos()

    data = {"w": W, "h": H, "pad": PAD, "bg": bg, "base": "assets/layers/" + BASE_NAME, "layers": LAYERS}
    with open(os.path.join(ROOT, "assets", "layers.js"), "w", encoding="utf-8") as fp:
        fp.write("/* 由 tools/build_layers.py 自动生成：图层位置、深度与点击区域。请勿手改。 */\n")
        fp.write("window.DAYDREAM_ASSETS = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n")

    if PREVIEW_DIR:
        os.makedirs(PREVIEW_DIR, exist_ok=True)
        preview(0, "preview_rest.jpg")
        preview(24, "preview_look.jpg")
        preview(110, "preview_exaggerated.jpg")

    total = 0
    for l in LAYERS:
        size = os.path.getsize(os.path.join(ROOT, l["f"]))
        total += size
        print("%-11s %4dx%-4d depth %5.2f  %6.1f KB" % (l["id"], l["w"], l["h"], l["depth"], size / 1024.0))
    bsize = os.path.getsize(os.path.join(OUT, BASE_NAME))
    print("%-11s %4dx%-4d           %6.1f KB" % ("base", W + 2 * PAD, H + 2 * PAD, bsize / 1024.0))
    print("layers total %.0f KB + base %.0f KB, bg %s" % ((total - bsize) / 1024.0, bsize / 1024.0, bg))


if __name__ == "__main__":
    main()
