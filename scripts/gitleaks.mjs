// Runs GitLeaks, which looks for passwords, keys and tokens, with the arguments it is given:
//   node scripts/gitleaks.mjs git --staged
//
// GitLeaks has no official npm package, so the first run downloads its release from GitHub into
// node_modules/.cache. Only an archive with the checksum below is unpacked. To update, change the
// version and copy the checksums from the release's checksums.txt.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';

const version = '8.30.1';
const archives = {
  'darwin-arm64': ['tar.gz', 'b40ab0ae55c505963e365f271a8d3846efbc170aa17f2607f13df610a9aeb6a5'],
  'darwin-x64': ['tar.gz', 'dfe101a4db2255fc85120ac7f3d25e4342c3c20cf749f2c20a18081af1952709'],
  'linux-arm64': ['tar.gz', 'e4a487ee7ccd7d3a7f7ec08657610aa3606637dab924210b3aee62570fb4b080'],
  'linux-x64': ['tar.gz', '551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb'],
  'win32-arm64': ['zip', 'b95f5e4f5c425cedca7ee203d9afd29597e692c4924a12ed42f970537c72cc0f'],
  'win32-x64': ['zip', 'd29144deff3a68aa93ced33dddf84b7fdc26070add4aa0f4513094c8332afc4e'],
};

const root = fileURLToPath(new URL('..', import.meta.url));
const cache = join(root, 'node_modules/.cache/gitleaks', version);
const name = process.platform === 'win32' ? 'gitleaks.exe' : 'gitleaks';
const program = join(cache, name);

/** Downloads, checks and unpacks the program. */
function install() {
  const platform = `${process.platform}-${process.arch}`;
  const [type, checksum] = archives[platform] ?? [];
  if (!type) throw new Error(`GitLeaks has no release for ${platform}`);
  fs.mkdirSync(cache, { recursive: true });
  // A folder of its own, so two commits at once can't use each other's half-written file.
  const folder = fs.mkdtempSync(join(cache, 'download-'));
  try {
    const file = `gitleaks_${version}_${platform.replace('win32', 'windows').replace('-', '_')}.${type}`;
    const archive = join(folder, file);
    const url = `https://github.com/gitleaks/gitleaks/releases/download/v${version}/${file}`;
    // curl rather than fetch, because it uses the machine's proxy settings.
    execFileSync('curl', ['-fsSL', '--retry', '2', '-o', archive, url], { stdio: 'inherit' });
    const data = fs.readFileSync(archive);
    if (createHash('sha256').update(data).digest('hex') !== checksum)
      throw new Error(`${file} doesn't have the expected checksum`);
    if (type === 'zip') fs.writeFileSync(join(folder, name), unzipSync(data)[name]);
    else execFileSync('tar', ['-xzf', file, name], { cwd: folder });
    fs.renameSync(join(folder, name), program);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

if (!fs.existsSync(program)) install();
// --redact keeps what it finds out of the terminal and out of CI's public log.
const args = [...process.argv.slice(2), '--redact', '--no-banner', '--verbose'];
const { status, error } = spawnSync(program, args, { cwd: root, stdio: 'inherit' });
if (error) throw error;
process.exit(status ?? 1);
