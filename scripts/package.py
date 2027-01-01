"""Build an unpackable ZIP, or verify a temporary build without publishing."""
import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'extension'
VERSION = json.loads((SOURCE / 'manifest.json').read_text(encoding='utf-8'))['version']
ASSET = f'network-exporter-{VERSION}.zip'


def runtime_files():
    files = ['manifest.json', 'panel.html', 'devtools.html', 'panel.css']
    files += [p.name for p in SOURCE.glob('*.js')]
    for pattern in ('icons/icon-*.png', '_locales/*/messages.json'):
        files.extend(p.relative_to(SOURCE).as_posix() for p in SOURCE.glob(pattern))
    return sorted(files)


def build(directory):
    directory.mkdir(parents=True, exist_ok=True)
    dest = directory / ASSET
    files = runtime_files()
    with ZipFile(dest, 'w') as output:
        for name in files:
            info = ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            output.writestr(info, (SOURCE / name).read_bytes(), compress_type=ZIP_DEFLATED)
    with ZipFile(dest) as archive:
        if archive.namelist() != files:
            raise SystemExit('Unexpected ZIP contents')
        for name in files:
            if archive.read(name) != (SOURCE / name).read_bytes():
                raise SystemExit(f'Content mismatch in {name}')
    print(f'{ASSET} | verified {len(files)} files')
    return dest


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--check', action='store_true', help='Build and check in a temporary directory')
    mode.add_argument('--output-dir', type=Path, default=ROOT / 'work' / 'build')
    args = parser.parse_args()
    if args.check:
        with TemporaryDirectory() as temp:
            build(Path(temp))
    else:
        print(build(args.output_dir))
