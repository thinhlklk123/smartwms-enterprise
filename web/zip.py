"""Gói mã nguồn thành web/ma-nguon.zip để website cho tải về. Bỏ thư viện đã cài và bản đã đóng gói."""
import os, zipfile
ROOT, OUT = 'smartwms-enterprise', 'web/ma-nguon.zip'
SKIP = {'node_modules', 'dist', 'dist-single', 'web/out', OUT}
files = []
for d, ds, fs in os.walk('.'):
    rel = os.path.relpath(d, '.').replace(os.sep, '/')
    pre = '' if rel == '.' else rel + '/'
    ds[:] = sorted(x for x in ds if pre + x not in SKIP and not x.startswith('.'))
    files += [pre + f for f in fs if pre + f not in SKIP and not f.startswith('.env')]
with zipfile.ZipFile(OUT, 'w', zipfile.ZIP_DEFLATED) as z:
    for f in sorted(files):
        i = zipfile.ZipInfo(f'{ROOT}/{f}', (2026, 12, 25, 0, 0, 0)); i.compress_type = zipfile.ZIP_DEFLATED; i.external_attr = 0o644 << 16
        z.writestr(i, open(f, 'rb').read())
print(len(files), 'tệp', os.path.getsize(OUT) // 1024, 'KB')
