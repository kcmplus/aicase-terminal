"""Publish a verified supplier ZIP, or safely resume an existing release."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
from verify_existing_release import verify_zip
from supplier_version import VERSION


class GitHub:
    def __init__(self, repository):
        self.repository = repository

    def run(self, *args):
        result = subprocess.run(['gh', *args], capture_output=True, text=True)
        if result.returncode:
            raise RuntimeError(result.stderr.strip() or result.stdout.strip())
        return result.stdout

    def api(self, endpoint, missing_ok=False):
        try:
            return json.loads(self.run('api', f'repos/{self.repository}/{endpoint}'))
        except RuntimeError as error:
            if missing_ok and '(HTTP 404)' in str(error):
                return None
            raise

    def release(self, *args):
        return self.run('release', *args, '--repo', self.repository)

    def assets(self, release_id):
        assets = []
        page = 1
        while True:
            batch = self.api(f'releases/{release_id}/assets?per_page=100&page={page}')
            assets.extend(batch)
            if len(batch) < 100:
                return assets
            page += 1


def tag_commit(github, tag):
    reference = github.api(f'git/ref/tags/{tag}', missing_ok=True)
    if reference is None:
        return None
    obj = reference['object']
    for _ in range(10):
        if obj['type'] == 'commit':
            return obj['sha']
        if obj['type'] != 'tag':
            break
        obj = github.api(f'git/tags/{obj["sha"]}')['object']
    raise ValueError('Release tag does not resolve to a commit.')


def verify_asset(github, tag, asset, path, digest):
    if asset.get('state') != 'uploaded' or asset.get('size') != path.stat().st_size:
        raise ValueError('Existing release asset is incomplete or has different bytes; it will not be overwritten.')
    remote_digest = asset.get('digest')
    if remote_digest:
        if remote_digest != 'sha256:' + digest:
            raise ValueError('Existing release asset SHA256 differs; it will not be overwritten.')
    else:
        with tempfile.TemporaryDirectory(prefix='supplier-release-verify-') as directory:
            github.release('download', tag, '--pattern', path.name, '--dir', directory)
            downloaded = Path(directory) / path.name
            if hashlib.sha256(downloaded.read_bytes()).hexdigest() != digest:
                raise ValueError('Downloaded release asset SHA256 differs; it will not be overwritten.')


def verify_target(github, release, tag, commit, allow_new_tag):
    target = tag_commit(github, tag)
    # GitHub can defer creating a new tag until its draft release is published.
    pending_tag = (target is None and allow_new_tag and release['draft']
                   and release.get('target_commitish') == commit)
    if release['tag_name'] != tag or not (target == commit or pending_tag):
        raise ValueError('Release tag changed while preparing publication.')


def publish(github, path, digest, commit, tag, notes, allow_new_tag=False):
    if not tag.startswith('v') or not VERSION.fullmatch(tag[1:]):
        raise ValueError('Invalid release tag.')
    if not re.fullmatch(r'[0-9a-f]{40}', commit) or not re.fullmatch(r'[0-9a-f]{64}', digest):
        raise ValueError('Invalid source commit or SHA256.')
    verify_zip(path, digest, commit)
    target = tag_commit(github, tag)
    if target is not None and target != commit:
        raise ValueError('Existing tag points to another commit; it will not be moved.')
    if target is None and not allow_new_tag:
        raise ValueError('Release tag is missing.')
    release = github.api(f'releases/tags/{tag}', missing_ok=True)
    if release is None:
        args = ['create', tag, '--target', commit, '--draft', '--title', f'POPOMO Terminal {tag}', '--notes-file', str(notes)]
        if target is not None:
            args.append('--verify-tag')
        if '-' in tag:
            args.append('--prerelease')
        try:
            github.release(*args)
        except RuntimeError:
            # Another publisher may have created it after our initial read.
            if github.api(f'releases/tags/{tag}', missing_ok=True) is None:
                raise
        release = github.api(f'releases/tags/{tag}')
    verify_target(github, release, tag, commit, allow_new_tag)
    assets = github.assets(release['id'])
    conflicts = [a['name'] for a in assets if a['name'].startswith('aicase-terminal-supplier-') and a['name'].endswith('.zip') and a['name'] != path.name]
    if conflicts:
        raise ValueError('Release already contains another supplier package; it will not be overwritten.')
    matching = [a for a in assets if a['name'] == path.name]
    if not matching:
        if release.get('immutable'):
            raise ValueError('Release is immutable and has no supplier ZIP; use a new version.')
        try:
            github.release('upload', tag, str(path))  # Never --clobber.
        except RuntimeError:
            # A concurrent upload can be accepted only after its bytes are verified.
            matching = [a for a in github.assets(release['id']) if a['name'] == path.name]
            if not matching:
                raise
        else:
            matching = [a for a in github.assets(release['id']) if a['name'] == path.name]
    if len(matching) != 1:
        raise ValueError('Expected exactly one uploaded supplier ZIP.')
    verify_asset(github, tag, matching[0], path, digest)
    verify_target(github, release, tag, commit, allow_new_tag)
    if release['draft']:
        github.release('edit', tag, '--draft=false')
        published = github.api(f'releases/tags/{tag}')
        if published['draft'] or tag_commit(github, tag) != commit:
            raise ValueError('Could not verify publication at the expected source commit.')
    # Keep existing titles/notes and unrelated attachments intact.
    return f'https://github.com/{github.repository}/releases/tag/{tag}'


def main():
    env = os.environ
    url = publish(GitHub(env['GH_REPO']), Path('release') / env['ARTIFACT_NAME'],
                  env['EXPECTED_SHA256'], env['RELEASE_COMMIT'], env['RELEASE_TAG'],
                  Path(env['RELEASE_NOTES_FILE']), env.get('ALLOW_NEW_RELEASE_TAG') == '1')
    print(f'Verified supplier ZIP published: {url}')
    if env.get('GITHUB_STEP_SUMMARY'):
        with open(env['GITHUB_STEP_SUMMARY'], 'a') as stream:
            stream.write(f'\nRelease: {url}\n\nSHA256: `{env["EXPECTED_SHA256"]}`\n')


if __name__ == '__main__':
    main()
