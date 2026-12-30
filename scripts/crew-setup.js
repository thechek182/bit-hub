// Sets up the BiT Hub Crew service on Cloudflare. Run through "Set up Crew.bat".
// Safe to run again: it keeps the existing passes and just redeploys.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');

const root = path.join(__dirname, '..');
const crewDir = path.join(root, 'crew');
const passFile = path.join(root, 'crew-passes.json');
const PEOPLE = ['trevor', 'brandon', 'amanda'];

function stop(msg) { console.error('\nSTOPPED: ' + msg + '\n'); process.exit(1); }
function run(cmd, capture) {
  return execSync(cmd, { cwd: crewDir, encoding: 'utf8', stdio: capture ? ['inherit', 'pipe', 'inherit'] : 'inherit' });
}

// 1. Passes: one per person, made here, kept only in crew-passes.json on this PC.
let passes;
if (fs.existsSync(passFile)) {
  try { passes = JSON.parse(fs.readFileSync(passFile, 'utf8')); } catch (e) { stop('crew-passes.json is damaged. Delete it and run this again to make new passes.'); }
  console.log('Using the passes already in crew-passes.json.');
} else {
  passes = {};
  for (const p of PEOPLE) passes[p] = crypto.randomBytes(18).toString('base64url');
  fs.writeFileSync(passFile, JSON.stringify(passes, null, 2));
  console.log('Made three new passes and saved them in crew-passes.json.');
}
for (const p of PEOPLE) if (!passes[p] || passes[p].length < 16) stop('crew-passes.json is missing a pass for ' + p + '. Delete it and run this again.');

// 2. Sign in to Cloudflare if needed (opens the browser).
let who = '';
try { who = run('npx wrangler whoami', true); } catch (e) { who = 'not authenticated'; }
if (/not authenticated/i.test(who)) {
  console.log('\nA browser window will open. Log in to Cloudflare and click Allow.\n');
  try { run('npx wrangler login'); } catch (e) { stop('Cloudflare sign-in did not finish.'); }
}

// 3. Put the service on Cloudflare.
console.log('\nDeploying the crew service...\n');
let out = '';
try { out = run('npx wrangler deploy', true); } catch (e) { console.log(e.stdout || ''); stop('The deploy failed. Copy the text above and send it to Claude.'); }
console.log(out);
const m = out.match(/https:\/\/[a-z0-9.-]+\.workers\.dev/i);
if (!m) stop('Deployed, but could not find the service address in the text above. Send that text to Claude.');
const url = m[0];

// 4. Give the service the three passes. They go straight to Cloudflare as secrets.
const tmp = path.join(os.tmpdir(), 'bithub-crew-' + crypto.randomBytes(6).toString('hex') + '.json');
try {
  const secrets = {};
  for (const p of PEOPLE) secrets['PASS_' + p.toUpperCase()] = passes[p];
  fs.writeFileSync(tmp, JSON.stringify(secrets));
  run('npx wrangler secret bulk "' + tmp + '"');
} catch (e) {
  stop('The service is deployed but the passes could not be set, so nobody can connect yet. Copy the text above and send it to Claude.');
} finally {
  try { fs.unlinkSync(tmp); } catch (e) { /* already gone */ }
}

// 5. Tell the hub where the service is. This address is not a secret.
fs.writeFileSync(path.join(root, 'app', 'crew-config.json'), JSON.stringify({ url }, null, 2) + '\n');

console.log('\nCrew service is live at ' + url);
console.log('\nNext:');
console.log('  1. Open crew-passes.json. Paste YOUR pass into the Crew tab in BiT Hub.');
console.log('  2. Send Brandon and Amanda their own pass, privately. One each.');
console.log('  3. Tell Claude it worked, then publish the new version.\n');
