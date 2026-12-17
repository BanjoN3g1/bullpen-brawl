import sys
from PIL import Image, ImageDraw
d, out, names = sys.argv[1], sys.argv[2], sys.argv[3].split(',')
w=h=150
im = Image.new('RGB',(w*8, h*len(names)))
dr = ImageDraw.Draw(im)
for r,n in enumerate(names):
    for k in range(8):
        try: im.paste(Image.open(f'{d}/{n}-{k}.jpg').resize((w,h)), (k*w, r*h))
        except Exception as e: pass
    dr.text((4, r*h+2), n, fill=(255,255,0))
im.save(out, quality=80)
