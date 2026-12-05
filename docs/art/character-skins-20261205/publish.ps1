param([string]$KeyPath="$env:USERPROFILE\.ssh\gpt_site_deploy_20261203")
$ErrorActionPreference='Stop'
$pkg=Get-Content "$PSScriptRoot/upload.json" -Raw | ConvertFrom-Json
$stamp=(Get-Date -Format 'yyyyMMdd-HHmmss')+'-'+[Guid]::NewGuid().ToString('N')
$target='site-deploy@110.40.142.247'
$expected='7bc7aafb4750c5db7d6ab20068ac76430f1592f01552f7d725dd3e1926031dd8'
if((Get-FileHash -LiteralPath $pkg.bundle).Hash.ToLowerInvariant() -ne $pkg.bundleSha256){throw 'Bundle SHA mismatch'}
$allowed=@('school_m.png','school_f.png','hanfu_m.png','hanfu_f.png','season_m.png','season_f.png','graduate_m.png','graduate_f.png')
if($pkg.files.Count -ne 8 -or (Compare-Object ($allowed | ForEach-Object {"characters/$_"}) $pkg.files.path)){throw 'Image whitelist mismatch'}
if($pkg.receipt -notmatch '^releases/character-skins-20261205-[0-9a-f]{7}\.json$'){throw 'Receipt path mismatch'}
$archiveHashes=@{}
foreach($file in $pkg.files){if($file.sha256 -notmatch '^[0-9a-f]{64}$'){throw 'Invalid SHA'};$archiveHashes[$file.path]=$file.sha256}
$archiveHashes[$pkg.receipt]=$pkg.receiptSha256
$archiveHashes['_checksums.txt']=$pkg.checksumsSha256
$expectedJson=$archiveHashes | ConvertTo-Json -Compress
scp -i $KeyPath -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes $pkg.bundle "${target}:skins-$stamp.tgz"
if($LASTEXITCODE){throw 'Upload failed'}
$names=@('school_m.png','school_f.png','hanfu_m.png','hanfu_f.png','season_m.png','season_f.png','graduate_m.png','graduate_f.png') -join ' '
$remote=@"
set -eu
web=/var/www/hw-platform/pet-garden
test "`$(readlink -f "`$web")" = /var/www/hw-platform/pet-garden
mkdir ~/pg-web-release.lock
trap 'rmdir ~/pg-web-release.lock' EXIT
echo '$expected  /var/www/hw-platform/pet-garden/index.html' | sha256sum -c -
for name in $names; do test ! -e "`$web/characters/`$name"; test ! -L "`$web/characters/`$name"; done
test ! -e "`$web/$($pkg.receipt)"
test ! -L "`$web/$($pkg.receipt)"
echo '$($pkg.bundleSha256)  skins-$stamp.tgz' | sha256sum -c -
python3 - <<'PY'
import tarfile, hashlib, json, pathlib
expected = json.loads(r'''$expectedJson''')
seen = set()
entries = set()
with tarfile.open(pathlib.Path.home() / 'skins-$stamp.tgz', 'r:gz') as archive:
    for member in archive:
        name = member.name.removeprefix('./')
        entry = name.rstrip('/')
        if entry == '.':
            entry = ''
        assert entry not in entries, name
        entries.add(entry)
        if member.isdir():
            assert name.rstrip('/') in ('', '.', 'characters', 'releases'), name
            continue
        assert member.isfile() and name in expected and name not in seen, name
        assert hashlib.sha256(archive.extractfile(member).read()).hexdigest() == expected[name], name
        seen.add(name)
assert seen == set(expected)
print('PASS remote exact archive whitelist / all payload SHA / regular files only')
PY
mkdir -p ~/backups
tar -czf ~/backups/character-skins-$stamp.tgz -C "`$web" characters index.html
tar -tzf ~/backups/character-skins-$stamp.tgz >/dev/null
mkdir ~/pg-skins-$stamp
tar -xzf ~/skins-$stamp.tgz -C ~/pg-skins-$stamp
cd ~/pg-skins-$stamp
echo '$($pkg.checksumsSha256)  _checksums.txt' | sha256sum -c -
sha256sum -c _checksums.txt
echo '$expected  /var/www/hw-platform/pet-garden/index.html' | sha256sum -c -
cp -rn characters/. "`$web/characters/"
cp -n '$($pkg.receipt)' "`$web/$($pkg.receipt)"
cd "`$web"
sha256sum -c ~/pg-skins-$stamp/_checksums.txt
echo '$expected  /var/www/hw-platform/pet-garden/index.html' | sha256sum -c -
echo BACKUP=~/backups/character-skins-$stamp.tgz
"@
$remoteFile=Join-Path $env:TEMP "publish-skins-$stamp.sh"
[IO.File]::WriteAllText($remoteFile,$remote.Replace("`r`n","`n"),(New-Object Text.UTF8Encoding($false)))
scp -i $KeyPath -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes $remoteFile "${target}:publish-skins-$stamp.sh"
if($LASTEXITCODE){throw 'Script upload failed'}
ssh -i $KeyPath -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes $target "bash ~/publish-skins-$stamp.sh"
if($LASTEXITCODE){throw 'Asset release failed'}
