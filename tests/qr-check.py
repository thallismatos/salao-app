import sys, json, cv2, io
import numpy as np
from PIL import Image
import subprocess
d = sys.argv[1]
textos = json.load(open(f'{d}/textos.json'))
det = cv2.QRCodeDetector()
ok = 0
for i, t in enumerate(textos):
    subprocess.run(['node','-e',f"require('/opt/npm-tools/node_modules/sharp')('{d}/{i}.svg').png().toFile('{d}/{i}.png').then(()=>0)"],check=True)
    img = cv2.imread(f'{d}/{i}.png')
    val, _, _ = det.detectAndDecode(img)
    good = (val == t)
    ok += good
    print(i, len(t.encode()), 'OK' if good else f'FALHOU: {val!r}')
print(f'{ok}/{len(textos)}')
sys.exit(0 if ok == len(textos) else 1)
