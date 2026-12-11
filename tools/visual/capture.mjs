// Captures the plugin's Parallax screenshots (tests/visual) in the Playwright
// container pinned by digest to the installed @playwright/test version, so the
// browser build and fonts come from the image, not the machine:
//
//   node tools/visual/capture.mjs [playwright arguments, such as --grep connect]
//   node tools/visual/capture.mjs --print-image   # version=, image=, php= and screenshots= lines
//
// It starts the sandbox (tools/local-craft/sandbox.sh up, on PHP VISUAL_PHP),
// runs the suite against it, logged in as the sandbox's administrator, and
// removes the sandbox again unless LEAVE_RUNNING=1. The container gets the
// tracked source as a tarball, the host's Node and one output directory
// (MONOLYTICS_VISUAL_OUTPUT, or tmp/visual/<id> under the checkout); no
// workstation configuration, credentials or caches enter it. Screenshots land
// in <output>/parallax-out for `parallax upload`.
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SCREENS, VIEWPORTS } from '../../tests/visual/screens.mjs';

// The Playwright image, by the digest of its multi-arch index: a tag can be
// pushed again, a digest cannot. Its version is the @playwright/test version
// of package-lock.json; raising one raises the other in the same change, with
// the digest read from the registry:
//
//   docker buildx imagetools inspect mcr.microsoft.com/playwright:v<version>-noble
const PLAYWRIGHT_IMAGE = {
  version: '1.65.1',
  digest:
    'sha256:1507cbfc550a63a6b7396791ca4f00df17beb56342d2447b3f106c306f525579',
};

const SANDBOX = fileURLToPath(
  new URL('../local-craft/sandbox.sh', import.meta.url),
);
// The one PHP the screens are captured on; sandbox.sh pins the Craft release.
// Raising either is a visual change of its own.
const VISUAL_PHP = '8.2';
const RUNTIME = fileURLToPath(new URL('./runtime.sh', import.meta.url));

/** The pinned image reference: its tag for people, its digest for Docker. */
const imageRef = ({ version, digest }) =>
  `mcr.microsoft.com/playwright:v${version}-noble@${digest}`;

/** The exact installed version: the container image must match it. */
function playwrightVersion(lock) {
  const version = lock.packages?.['node_modules/@playwright/test']?.version;
  if (!/^\d+\.\d+\.\d+$/u.test(version ?? '')) {
    throw new Error(
      'package-lock.json pins no exact @playwright/test version.',
    );
  }
  return version;
}

/** The pinned image, refused unless it is the installed version's. */
function pinnedImage(lock, image = PLAYWRIGHT_IMAGE) {
  const version = playwrightVersion(lock);
  if (image.version !== version) {
    throw new Error(
      `@playwright/test is ${version}, but PLAYWRIGHT_IMAGE pins ${image.version}: raise the image and its digest with it.`,
    );
  }
  if (!/^sha256:[0-9a-f]{64}$/u.test(image.digest)) {
    throw new Error('PLAYWRIGHT_IMAGE pins no sha256 digest.');
  }
  return imageRef(image);
}

/** Tracked and untracked-unignored files, without secrets. */
function sourcePaths(listed) {
  return [...new Set(listed.split('\0').filter(Boolean))].filter(
    (path) => !/(^|\/)\.env(?:\.|$)/u.test(path),
  );
}

/** The `docker run` arguments of one capture. */
function dockerArgs({
  id,
  user,
  siteUrl,
  source,
  nodeDir,
  work,
  out,
  image,
  extra = [],
}) {
  return [
    'run',
    '--rm',
    // The host network reaches the sandbox, which listens on 127.0.0.1 only.
    '--network',
    'host',
    '--name',
    id,
    '--user',
    user,
    '--cap-drop=ALL',
    '--security-opt=no-new-privileges',
    '--pids-limit=2048',
    // Fixed for every run, so no capture differs from another in resources.
    // Change them only when captures before and after the change give
    // byte-identical screenshots, or name each changed one in the PR.
    '--memory=4g',
    '--memory-swap=4g',
    '--cpus=2',
    '--shm-size=2g',
    '--env',
    `SANDBOX_URL=${siteUrl}`,
    ...(process.env.CI ? ['--env', 'CI=true'] : []),
    '--mount',
    `type=bind,src=${source},dst=/source.tar,readonly`,
    '--mount',
    `type=bind,src=${RUNTIME},dst=/runtime.sh,readonly`,
    ...(nodeDir
      ? ['--mount', `type=bind,src=${nodeDir},dst=/opt/node,readonly`]
      : []),
    '--mount',
    `type=bind,src=${work},dst=/work`,
    '--mount',
    `type=bind,src=${out},dst=/artifacts`,
    '--workdir',
    '/work',
    image,
    'bash',
    '/runtime.sh',
    ...extra,
  ];
}

/**
 * The repository's Node for the container: CI's setup-node build. Off Linux
 * the host's Node cannot run in the container, so the image's own Node runs
 * the suite.
 */
function nodeDirOf(platform) {
  // A distro Node in /usr links libraries the image lacks: the container then
  // uses its own Node.
  const dir = resolve(process.execPath, '../..');
  return platform === 'linux' && dir !== '/usr' ? dir : null;
}

function packSource(out) {
  const listed = spawnSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  if (listed.status !== 0) throw new Error('Cannot list the source files.');
  const paths = sourcePaths(listed.stdout).filter((path) => existsSync(path));
  for (const path of paths) {
    if (!lstatSync(path).isFile() && !lstatSync(path).isSymbolicLink()) {
      throw new Error(`Not a regular source file: ${path}`);
    }
  }
  const source = resolve(out, 'source.tar');
  const packed = spawnSync('tar', ['-cf', source, '--null', '-T', '-'], {
    input: `${paths.join('\0')}\0`,
    encoding: 'utf8',
  });
  if (packed.status !== 0) throw new Error(packed.stderr);
  return source;
}

function sandbox(command, env) {
  const result = spawnSync('bash', [SANDBOX, command], {
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'inherit'],
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(`sandbox.sh ${command} failed.`);
  }
  return result.stdout;
}

async function main(extra) {
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
  const image = pinnedImage(lock);
  if (extra[0] === '--print-image') {
    process.stdout.write(
      `version=${playwrightVersion(lock)}\nimage=${image}\nphp=${VISUAL_PHP}\n` +
        `screenshots=${SCREENS.length * VIEWPORTS.length}\n`,
    );
    return;
  }
  const port = process.env.SANDBOX_PORT ?? '8095';
  // A CI job names the sandbox, and the capture container after it, so its
  // cleanup step can remove both after a hard cancel.
  const name =
    process.env.SANDBOX_NAME ??
    `monolytics-craft-visual-${randomUUID().slice(0, 8)}`;
  const id = `${name}-capture`;
  const sandboxEnv = {
    PHP_VERSION: VISUAL_PHP,
    SANDBOX_NAME: name,
    SANDBOX_PORT: port,
  };
  const out = resolve(
    process.env.MONOLYTICS_VISUAL_OUTPUT ?? `tmp/visual/${id}`,
  );
  const nodeDir = nodeDirOf(process.platform);
  rmSync(resolve(out, 'parallax-out'), { recursive: true, force: true });
  const work = resolve(out, 'work');
  mkdirSync(work, { recursive: true });
  const source = packSource(out);

  const docker = process.env.DOCKER_BIN ?? 'docker';
  const cleanUp = () => {
    spawnSync(docker, ['rm', '-f', id], { stdio: 'ignore' });
    if (process.env.LEAVE_RUNNING !== '1') {
      spawnSync('bash', [SANDBOX, 'down'], {
        env: { ...process.env, ...sandboxEnv },
        stdio: 'inherit',
      });
    }
    rmSync(work, { recursive: true, force: true });
    rmSync(source, { force: true });
  };
  // Removing the container ends `docker run`, whose close handler below
  // then finishes the cleanup and sets the exit code. A signal before the
  // container starts stops the capture before it begins.
  let stopping = false;
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      stopping = true;
      spawnSync(docker, ['rm', '-f', id], { stdio: 'ignore' });
    });
  }

  try {
    process.stdout.write(sandbox('up', sandboxEnv));
    // Lets a signal that came during the blocking start run its handler.
    await new Promise((done) => {
      setImmediate(done);
    });
    if (stopping) {
      throw new Error('Stopped by a signal before the capture.');
    }
  } catch (error) {
    cleanUp();
    throw error;
  }
  const args = dockerArgs({
    id,
    user: `${process.getuid()}:${process.getgid()}`,
    siteUrl: `http://127.0.0.1:${port}`,
    source,
    nodeDir,
    work,
    out,
    image,
    extra,
  });
  process.stdout.write(`Visual capture ${id} in ${image}: ${out}\n`);
  if (!nodeDir) {
    process.stdout.write(
      'The host Node cannot run in the container: it uses its own Node.\n',
    );
  }
  const child = spawn(docker, args, { stdio: 'inherit' });
  child.on('error', (error) => {
    process.stderr.write(`::error::${docker}: ${error.message}\n`);
    cleanUp();
    process.exitCode = 1;
  });
  child.on('close', (status) => {
    cleanUp();
    process.exitCode = status ?? 1;
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`::error::${error.message}\n`);
    process.exitCode = 1;
  }
}
