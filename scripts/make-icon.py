from pathlib import Path
from PIL import Image, ImageDraw

# 透明底、双色负载条与探测镜；四倍采样保证小尺寸清晰。
s = 4
im = Image.new('RGBA', (256*s, 256*s))
d = ImageDraw.Draw(im)
def line(points, fill, width):
    d.line([(int(x*s), int(y*s)) for x,y in points], fill=fill, width=int(width*s), joint='curve')
def box(rect, fill, radius=5):
    d.rounded_rectangle(tuple(int(v*s) for v in rect), radius=radius*s, fill=fill)
blue = '#6687bd'
teal = '#65a998'
# 三层由满到轻的负载条。
box((42,62,178,80), blue)
box((42,111,142,129), blue)
box((42,160,106,178), teal)
# 透镜中心透明，保持深浅主题可辨。
d.ellipse((139*s,130*s,204*s,195*s), outline=teal, width=12*s)
line([(195,187),(222,214)], teal, 12)
im = im.resize((256,256), Image.Resampling.LANCZOS)
out = Path(__file__).resolve().parents[1] / 'docs/assets/icon.png'
out.parent.mkdir(parents=True, exist_ok=True)
im.save(out)
print(out)
