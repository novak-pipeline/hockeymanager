import os
from PIL import Image, ImageFilter
LAB = os.environ.get('OFFICE_LAB', 'K:/office-lab').replace(chr(92), '/')
im = Image.open(f'{LAB}/gen/arena_matte.png').convert('RGB')
im = im.filter(ImageFilter.GaussianBlur(1.3))
haze = Image.new('RGB', im.size, (52, 56, 66))
im = Image.blend(im, haze, 0.07)
im.save(f'{LAB}/gen/arena_matte_soft.jpg', quality=92)
print('soft ok')
