"""Resolve delivery versions without modifying source or supplier-native versions."""
import json
import os
from pathlib import Path
import re


NUMBER = r'(?:0|[1-9][0-9]*)'
IDENTIFIER = rf'(?:{NUMBER}|[0-9A-Za-z-]*[A-Za-z-][0-9A-Za-z-]*)'
VERSION = re.compile(rf'{NUMBER}\.{NUMBER}\.{NUMBER}(?:-{IDENTIFIER}(?:\.{IDENTIFIER})*)?')


def resolve_versions(package, lock, release_tag=''):
    source = package.get('version')
    if not isinstance(source, str) or not VERSION.fullmatch(source):
        raise ValueError('package.json must contain a valid release version.')
    if lock.get('version') != source or lock.get('packages', {}).get('', {}).get('version') != source:
        raise ValueError('package.json and both root package-lock.json versions must match.')
    version = source
    if release_tag:
        if not release_tag.startswith('v') or not VERSION.fullmatch(release_tag[1:]):
            raise ValueError('Release tag must be vMAJOR.MINOR.PATCH, optionally with a prerelease suffix.')
        version = release_tag[1:]
    return dict(version=version, source_version=source, release_tag=release_tag)


def read_versions(root):
    return resolve_versions(
        json.loads((root / 'package.json').read_text()),
        json.loads((root / 'package-lock.json').read_text()),
        os.environ.get('SUPPLIER_RELEASE_TAG', ''),
    )


if __name__ == '__main__':
    result = read_versions(Path(__file__).resolve().parents[1])
    print(f"Source version: {result['source_version']}")
    print(f"Supplier package version: {result['version']}")
    print(f"Release tag: {result['release_tag'] or '(build only)'}")
