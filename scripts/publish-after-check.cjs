/** Publish to main only once the Android app has opened on a virtual phone.
 *
 *  GitHub Pages puts the phone's web app (docs/) live on every push to main, before any workflow
 *  could stop it. So the commit goes to a throwaway check/<sha> branch first, which runs
 *  .github/workflows/android-check.yml; main is pushed only if that passes.
 *
 *  Usage, after committing (tests run separately):  node scripts/publish-after-check.cjs
 */
const { execFileSync } = require('node:child_process');

/** 'passed', 'failed' or 'waiting', from GitHub's list of runs for the commit. */
function verdict(runs, sha) {
  const mine = runs.filter((r) => r.head_sha === sha && r.name === 'Android check');
  if (!mine.length || mine.some((r) => r.status !== 'completed')) return 'waiting';
  return mine.every((r) => r.conclusion === 'success') ? 'passed' : 'failed';
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function main() {
  if (git('status', '--porcelain', '--untracked-files=no'))
    throw new Error('Commit your changes first.');
  git('fetch', '-q', 'origin', 'main');
  git('merge-base', '--is-ancestor', 'origin/main', 'HEAD'); // throws if main has moved on
  const sha = git('rev-parse', 'HEAD');
  const repo = /github\.com[:/](.+?)(?:\.git)?$/.exec(git('remote', 'get-url', 'origin'))?.[1];
  if (!repo) throw new Error('origin is not a GitHub repository.');
  const branch = `check/${sha.slice(0, 10)}`;
  git('push', '-q', 'origin', `${sha}:refs/heads/${branch}`);
  console.log(`Checking ${sha.slice(0, 10)} on GitHub before publishing…`);
  let result = 'waiting';
  try {
    // Up to 40 minutes. GitHub allows 60 unsigned requests an hour, so ask every 90 seconds.
    for (let i = 0; i < 27 && result === 'waiting'; i++) {
      await sleep(90_000);
      const r = await fetch(
        `https://api.github.com/repos/${repo}/actions/runs?head_sha=${sha}&per_page=20`,
        { headers: { 'user-agent': 'publish-check' } },
      ).catch(() => null);
      if (r?.ok) result = verdict((await r.json()).workflow_runs, sha);
    }
  } finally {
    git('push', '-q', 'origin', '--delete', branch);
  }
  if (result !== 'passed')
    throw new Error(
      result === 'failed'
        ? 'The Android check failed. Nothing was published.'
        : 'No answer from the Android check. Nothing was published.',
    );
  git('push', '-q', 'origin', `${sha}:refs/heads/main`);
  console.log('Check passed; published.');
}

module.exports = { verdict };
if (require.main === module)
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
