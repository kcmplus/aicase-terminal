import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const scripts=fileURLToPath(new URL('../scripts/',import.meta.url));
function resolve(tag='',source='0.1.2',lockVersion=source,rootVersion=source){
  return spawnSync('python3',['-c',
    'import sys,json; sys.path.insert(0,sys.argv[1]); from supplier_version import resolve_versions; print(json.dumps(resolve_versions(**json.load(sys.stdin))))',scripts],{
    input:JSON.stringify({package:{version:source},lock:{version:lockVersion,packages:{'':{version:rootVersion}}},release_tag:tag}),
    encoding:'utf8',timeout:10000,
  });
}
test('tag v0.1.9 builds a 0.1.9 delivery from 0.1.2 source without changing source versions',()=>{
  const result=resolve('v0.1.9');assert.equal(result.status,0,result.stderr);
  assert.deepEqual(JSON.parse(result.stdout),{version:'0.1.9',source_version:'0.1.2',release_tag:'v0.1.9'});
});
test('main builds and matching manual releases retain their source version',()=>{
  for(const tag of ['', 'v0.1.2']){
    const result=resolve(tag);assert.equal(result.status,0,result.stderr);
    assert.equal(JSON.parse(result.stdout).version,'0.1.2');
  }
  const prerelease=resolve('v0.1.10-beta.1');assert.equal(prerelease.status,0,prerelease.stderr);
  assert.equal(JSON.parse(prerelease.stdout).version,'0.1.10-beta.1');
});
test('invalid tags cannot bypass release validation or become package paths',()=>{
  for(const tag of ['0.1.9','v01.1.9','v0.1','v0.1.9/other','v0.1.9\ninjected','v0.1.9-beta.01','v0.1.9-']){
    const result=resolve(tag);assert.notEqual(result.status,0,tag);assert.match(result.stderr,/Release tag/);
  }
});
test('tag overrides still reject invalid or inconsistent source and lockfile versions',()=>{
  assert.notEqual(resolve('v0.1.9','bad').status,0);
  for(const [top,root] of [['0.1.1','0.1.2'],['0.1.2','0.1.1']]){
    const result=resolve('v0.1.9','0.1.2',top,root);assert.notEqual(result.status,0);assert.match(result.stderr,/must match/);
  }
});
