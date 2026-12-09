import hashlib
import json
from pathlib import Path
import shutil
import sys
import tempfile
import unittest
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from publish_supplier_release import publish
from verify_existing_release import select_artifact

COMMIT = 'a' * 40
TAG = 'v0.1.10'


class FakeGitHub:
    repository = 'owner/repo'

    def __init__(self, target=COMMIT, existing=True, draft=False):
        self.target = target
        self.item = dict(id=1, tag_name=TAG, draft=draft, immutable=False, body='User notes') if existing else None
        self.uploaded = []
        self.calls = []
        self.fail_upload = False
        self.fail_auth = False
        self.annotated = False
        self.download_source = None

    def api(self, endpoint, missing_ok=False):
        if self.fail_auth:
            raise RuntimeError('HTTP 403 permission denied')
        if endpoint.startswith('git/ref/'):
            if self.target is None:
                return None
            return {'object': {'type': 'tag' if self.annotated else 'commit', 'sha': self.target}}
        if endpoint.startswith('git/tags/'):
            return {'object': {'type': 'commit', 'sha': self.target}}
        if endpoint.startswith('releases/tags/'):
            return self.item
        raise AssertionError(endpoint)

    def assets(self, release_id):
        return self.uploaded

    def release(self, *args):
        self.calls.append(args)
        action = args[0]
        if action == 'create':
            assert '--draft' in args
            target = args[args.index('--target') + 1]
            self.item = dict(id=1, tag_name=args[1], draft=True, immutable=False, body='Generated notes', target_commitish=target)
        elif action == 'upload':
            assert '--clobber' not in args
            if self.fail_upload:
                raise RuntimeError('upload interrupted')
            path = Path(args[2])
            self.uploaded.append(dict(name=path.name, state='uploaded', size=path.stat().st_size,
                                      digest='sha256:' + hashlib.sha256(path.read_bytes()).hexdigest()))
        elif action == 'edit':
            assert args[2:] == ('--draft=false',)
            self.item['draft'] = False
            if self.target is None:
                self.target = self.item['target_commitish']
        elif action == 'download':
            shutil.copyfile(self.download_source, Path(args[args.index('--dir') + 1]) / self.download_source.name)
        else:
            raise AssertionError(args)


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / f'aicase-terminal-supplier-display-only-0.1.10-{COMMIT[:12]}.zip'
        with zipfile.ZipFile(self.path, 'w') as archive:
            archive.writestr('phonecase-diy-gy/BUILD_INFO.json', json.dumps(dict(
                version='0.1.10', commit=COMMIT, local_changes=False, kind='integrated-ui-and-supplier-host-entry')))
        self.digest = hashlib.sha256(self.path.read_bytes()).hexdigest()
        self.notes = Path(self.temp.name) / 'notes.md'
        self.notes.write_text('Release notes')

    def publish(self, github, **kwargs):
        return publish(github, self.path, self.digest, COMMIT, TAG, self.notes, **kwargs)

    def test_existing_public_release_gets_zip_without_recreation_or_note_changes(self):
        github = FakeGitHub()
        self.publish(github)
        self.assertEqual([c[0] for c in github.calls], ['upload'])
        self.assertEqual(github.item['body'], 'User notes')
        self.assertFalse(github.item['draft'])
        self.publish(github)
        self.assertEqual(len(github.calls), 1, 'Retry must not upload or recreate again')

    def test_new_release_is_published_only_after_verified_upload(self):
        github = FakeGitHub(existing=False)
        self.publish(github)
        self.assertEqual([c[0] for c in github.calls], ['create', 'upload', 'edit'])
        self.assertIn('--verify-tag', github.calls[0])
        self.assertFalse(github.item['draft'])

    def test_interrupted_draft_upload_can_resume(self):
        github = FakeGitHub(existing=False)
        github.fail_upload = True
        with self.assertRaisesRegex(RuntimeError, 'interrupted'):
            self.publish(github)
        self.assertTrue(github.item['draft'])
        github.fail_upload = False
        self.publish(github)
        self.assertFalse(github.item['draft'])
        self.assertEqual(sum(c[0] == 'create' for c in github.calls), 1)

    def test_missing_tag_requires_explicit_new_tag_mode(self):
        github = FakeGitHub(target=None, existing=False)
        with self.assertRaisesRegex(ValueError, 'missing'):
            self.publish(github)
        self.assertFalse(github.calls)
        self.publish(github, allow_new_tag=True)
        self.assertEqual(github.target, COMMIT)

    def test_annotated_tag_resolves_to_source_commit(self):
        github = FakeGitHub()
        github.annotated = True
        self.publish(github)
        self.assertEqual(github.calls[0][0], 'upload')

    def test_existing_tag_cannot_be_moved_to_other_source(self):
        github = FakeGitHub(target='b' * 40)
        with self.assertRaisesRegex(ValueError, 'another commit'):
            self.publish(github)
        self.assertFalse(github.calls)

    def test_conflicting_asset_or_different_package_never_overwrites(self):
        for same_name in [True, False]:
            github = FakeGitHub()
            github.uploaded = [dict(name=self.path.name if same_name else 'aicase-terminal-supplier-display-only-other.zip',
                                    state='uploaded', size=self.path.stat().st_size, digest='sha256:' + 'b' * 64)]
            with self.assertRaisesRegex(ValueError, 'not be overwritten'):
                self.publish(github)
            self.assertFalse(github.calls)

    def test_legacy_asset_without_digest_is_downloaded_and_hashed(self):
        github = FakeGitHub()
        self.publish(github)
        github.uploaded[0].pop('digest')
        github.download_source = self.path
        self.publish(github)
        self.assertEqual([c[0] for c in github.calls], ['upload', 'download'])

    def test_immutable_release_and_permission_errors_do_not_create_duplicates(self):
        github = FakeGitHub()
        github.item['immutable'] = True
        with self.assertRaisesRegex(ValueError, 'immutable'):
            self.publish(github)
        self.assertFalse(github.calls)
        github.fail_auth = True
        with self.assertRaisesRegex(RuntimeError, '403'):
            self.publish(github)
        self.assertFalse(github.calls)

    def test_changed_local_zip_stops_before_remote_writes(self):
        github = FakeGitHub()
        self.path.write_bytes(self.path.read_bytes() + b'changed')
        with self.assertRaisesRegex(ValueError, 'SHA256'):
            self.publish(github)
        self.assertFalse(github.calls)


class SourceBuildTests(unittest.TestCase):
    def setUp(self):
        self.run = dict(id=48239857616, repository={'full_name':'owner/repo'}, head_repository={'full_name':'owner/repo'},
                        path='.github/workflows/build-terminal.yml', event='push', head_branch=TAG,
                        status='completed', conclusion='failure', head_sha=COMMIT, run_attempt=1)
        self.jobs = {'jobs':[dict(name='build', run_id=48239857616, head_sha=COMMIT, run_attempt=1,
                                 status='completed', conclusion='success')]}
        self.artifacts = {'artifacts':[dict(id=123, name=f'aicase-terminal-supplier-display-only-0.1.10-{COMMIT[:12]}.zip',
                                           expired=False, digest='sha256:'+'c'*64, workflow_run={'id':48239857616, 'head_sha':COMMIT})]}

    def select(self):
        return select_artifact(self.run,self.artifacts,'owner/repo','48239857616',self.jobs,TAG)

    def test_failed_publish_with_successful_build_can_recover_same_tag(self):
        self.assertEqual(self.select()['artifact_id'], 123)

    def test_successful_main_build_still_supports_new_release(self):
        self.run.update(head_branch='main',conclusion='success')
        self.assertEqual(self.select()['commit'], COMMIT)

    def test_rerunning_only_failed_publish_retains_original_successful_build(self):
        self.run['run_attempt'] = 2
        self.assertEqual(self.select()['artifact_id'], 123)

    def test_failed_tests_wrong_tag_fork_and_future_attempt_are_rejected(self):
        changes = [lambda: self.jobs['jobs'][0].update(conclusion='failure'),
                   lambda: self.jobs['jobs'][0].update(run_attempt=2),
                   lambda: self.run.update(head_branch='v0.1.9'),
                   lambda: self.run.update(event='pull_request'),
                   lambda: self.run.update(head_repository={'full_name':'someone/fork'}),
                   lambda: self.artifacts['artifacts'][0].update(expired=True)]
        for change in changes:
            with self.subTest(change=change):
                self.setUp()
                change()
                with self.assertRaises(ValueError): self.select()


if __name__ == '__main__':
    unittest.main()
