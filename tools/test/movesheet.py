import sys
from PIL import Image, ImageDraw
d, out, names = sys.argv[1], sys.argv[2], sys.argv[3].split(',')
w=200; h=188; cols=2
rows=(len(names)+cols-1)//cols
im = Image.new('RGB',(w*6*cols, h*rows)); dr = ImageDraw.Draw(im)
for i,n in enumerate(names):
    r,c=i//cols,i%cols
    for k in range(6):
        try: im.paste(Image.open(f'{d}/{n}-{k}.jpg').resize((w,h)), (c*w*6+k*w, r*h))
        except Exception as e: pass
    dr.text((c*w*6+4, r*h+2), n, fill=(255,255,0))
im.save(out, quality=80)
