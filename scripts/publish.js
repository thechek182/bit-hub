// Builds the BiT Hub installer and uploads it to Cloudflare so every installed copy updates.
// Run through "Publish BiT Hub.bat". Needs publish-keys.json (never committed, never shared).
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = pkg.version;
const publicUrl = pkg.build.publish[0].url.replace(/\/$/, '');

function stop(msg) { console.error('\nSTOPPED: ' + msg + '\n'); process.exit(1); }
function newer(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); }
  return false;
}

(async () => {
  // Keys come from publish-keys.json on Trevor's PC, or from GitHub's secret store when GitHub publishes.
  const auto = !!process.env.R2_ACCESS_KEY_ID;
  let keys;
  if (auto) {
    keys = { accountId: process.env.R2_ACCOUNT_ID, accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY, bucket: process.env.R2_BUCKET || 'bit-hub-updates' };
  } else {
    const keyFile = path.join(root, 'publish-keys.json');
    if (!fs.existsSync(keyFile)) stop('publish-keys.json is missing. Copy publish-keys.example.json to publish-keys.json and fill it in.');
    try { keys = JSON.parse(fs.readFileSync(keyFile, 'utf8')); } catch (e) { stop('publish-keys.json is not valid. Check the quotes and commas.'); }
  }
  for (const k of ['accountId', 'accessKeyId', 'secretAccessKey', 'bucket']) {
    if (!keys[k] || /paste/i.test(keys[k])) stop('publish-keys.json still needs a value for "' + k + '".');
  }

  // Refuse to publish a version that is not newer than what is already out.
  try {
    const res = await fetch(publicUrl + '/latest.yml', { cache: 'no-store' });
    if (res.ok) {
      const m = (await res.text()).match(/^version:\s*(\S+)/m);
      if (m && !newer(version, m[1]) && auto) { console.log('Version ' + m[1] + ' is already published. Nothing to do.'); return; }
      if (m && !newer(version, m[1])) stop('Version ' + m[1] + ' is already published. This copy is ' + version + '. The version number has to go up first.');
      if (m) console.log('Published now: ' + m[1] + '  ->  publishing: ' + version);
    } else if (res.status === 404) {
      console.log('Nothing published yet. This will be the first: ' + version);
    } else stop('Could not read the public address (status ' + res.status + '). Check the bucket\'s public URL is enabled.');
  } catch (e) { stop('Could not reach ' + publicUrl + '. Check the internet connection.'); }

  console.log('\nBuilding the installer. This takes a few minutes...\n');
  fs.rmSync(path.join(root, 'dist'), { recursive: true, force: true });
  execSync('npx electron-builder --win nsis --publish never', { cwd: root, stdio: 'inherit' });

  const dist = path.join(root, 'dist');
  const exe = 'BiT-Hub-Setup-' + version + '.exe';
  for (const f of [exe, exe + '.blockmap', 'latest.yml']) {
    if (!fs.existsSync(path.join(dist, f))) stop('The build did not produce ' + f + '.');
  }

  const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
  const s3 = new S3Client({
    region: 'auto',
    endpoint: 'https://' + keys.accountId + '.r2.cloudflarestorage.com',
    credentials: { accessKeyId: keys.accessKeyId, secretAccessKey: keys.secretAccessKey }
  });
  async function put(file, key, type) {
    const body = fs.readFileSync(path.join(dist, file));
    process.stdout.write('Uploading ' + key + ' (' + (body.length / 1048576).toFixed(1) + ' MB)... ');
    await s3.send(new PutObjectCommand({ Bucket: keys.bucket, Key: key, Body: body, ContentType: type, CacheControl: 'no-cache' }));
    console.log('done');
  }
  try {
    await put(exe, exe, 'application/octet-stream');
    await put(exe + '.blockmap', exe + '.blockmap', 'application/octet-stream');
    await put(exe, 'BiT-Hub-Setup.exe', 'application/octet-stream'); // the link to share
    await put('latest.yml', 'latest.yml', 'text/yaml');             // last: this is what tells copies to update
  } catch (e) {
    stop('Upload failed: ' + (e && e.message ? e.message : e) + '\nCheck the three values in publish-keys.json and that the key can write to "' + keys.bucket + '".');
  }

  console.log('\nPublished BiT Hub ' + version + '.');
  console.log('Installed copies will pick it up the next time they open.');
  console.log('Link to share for a first install:\n  ' + publicUrl + '/BiT-Hub-Setup.exe\n');
})();
