import sys, glob
from PIL import Image
d, out = sys.argv[1], sys.argv[2]; start=int(sys.argv[3]) if len(sys.argv)>3 else 0; n=int(sys.argv[4]) if len(sys.argv)>4 else 12; cols=3
fs = sorted(glob.glob(d+'/f*.jpg'))[start:start+n]
w,h = 422,195
im = Image.new('RGB',(w*cols, h*((len(fs)+cols-1)//cols)))
for i,f in enumerate(fs):
    im.paste(Image.open(f).resize((w,h)), ((i%cols)*w, (i//cols)*h))
im.save(out, quality=80)
