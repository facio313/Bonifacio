import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const brotli = promisify(brotliCompress);
const compressGzip = promisify(gzip);
export const representationDirectory = '.representations';
export const manifestName = 'manifest.json';

// The image carries a finite index of build artifacts. Request paths never
// populate a cache, and serving a file performs no hashing or compression.
export async function prepareLandingAssets(root) {
  const manifest = {};
  const output = join(root, representationDirectory);
  await mkdir(output, { recursive: true });

  async function visit(relative) {
    for (const item of await readdir(join(root, relative), { withFileTypes: true })) {
      const name = join(relative, item.name);
      if (name === representationDirectory) continue;
      if (item.isDirectory()) {
        await visit(name);
        continue;
      }
      if (!item.isFile()) continue;

      const source = await readFile(join(root, name));
      const entry = {
        etag: `W/"${createHash('sha256').update(source).digest('base64url')}"`,
        identity: source.length,
      };
      manifest['/' + name] = entry;
      if (!/\.(css|html|js|json|svg)$/i.test(name) || source.length < 256) continue;

      const dir = join(output, dirname(name));
      await mkdir(dir, { recursive: true });
      const variants = {
        br: await brotli(source, { params: { [constants.BROTLI_PARAM_QUALITY]: 7 } }),
        gzip: await compressGzip(source, { level: 9 }),
      };
      for (const [coding, buffer] of Object.entries(variants)) {
        if (buffer.length >= source.length) continue;
        await writeFile(join(output, name + '.' + coding), buffer);
        entry[coding] = buffer.length;
      }
    }
  }
  await visit('');
  if (!manifest['/index.html']) throw new Error('Landing build is missing index.html');
  await writeFile(join(output, manifestName), JSON.stringify(manifest));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await prepareLandingAssets(resolve('dist'));
}
