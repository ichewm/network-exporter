"""Build the unpackable release ZIP from the extension runtime only."""
import argparse
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'extension'
DEST = ROOT / 'dist' / 'network-exporter.zip'


def runtime_files():
    files = ['manifest.json', 'panel.html', 'devtools.html', 'panel.css']
    files += [p.name for p in SOURCE.glob('*.js')]
    for pattern in ('icons/icon-*.png', '_locales/*/messages.json'):
        files.extend(p.relative_to(SOURCE).as_posix() for p in SOURCE.glob(pattern))
    return sorted(files)


def check():
    with ZipFile(DEST) as archive:
        if archive.namelist() != runtime_files():
            raise SystemExit('Unexpected ZIP contents. Run python3 scripts/package.py')
        for name in runtime_files():
            if archive.read(name) != (SOURCE / name).read_bytes():
                raise SystemExit(f'Stale {name}. Run python3 scripts/package.py')
        version = json.loads(archive.read('manifest.json'))['version']
        print(f'{DEST.name} v{version} | verified {len(archive.namelist())} files')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='Verify the checked-in build without writing')
    if not parser.parse_args().check:
        DEST.parent.mkdir(exist_ok=True)
        with ZipFile(DEST, 'w') as output:
            for name in runtime_files():
                info = ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
                info.create_system = 3
                info.external_attr = 0o100644 << 16
                output.writestr(info, (SOURCE / name).read_bytes(), compress_type=ZIP_DEFLATED)
    check()
