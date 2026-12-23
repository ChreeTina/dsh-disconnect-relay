#!/usr/bin/env bash
set -Eeuo pipefail
repo=ChreeTina/dsh-disconnect-relay
api=repos/$repo
sha=64f33d7c16840640bf2706eb216c74b982e23275
base=cf7a0dadb18e1e2b470ccb63b8015d081a6c6b67
tree=0d95086884ed2605daea069d060003ca26abe177
sum=a1ec582f1c7e4ac454fb866aca87482606e3ebe1d6e833164899017f6fba1ac2
tag=v0.3.11
f=dsh-disconnect-relay-0.3.11.tgz
here=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d); cd "$tmp"
for id in 51351149740 51351656089 51356642974; do
 expected=success; if [[ "$id" == 51351149740 ]]; then expected=failure; fi
 gh api "$api/actions/runs/$id" | jq -e --arg expected "$expected" '.status=="completed" and .conclusion==$expected' >/dev/null
 gh api "$api/actions/runs/$id/jobs?per_page=100" > "$id.json"
done
python3 "$here/gate.py" "$here/web.json" 51351149740.json 51351656089.json 51356642974.json
gh api "$api/actions/artifacts/17670335972" | jq -e '.workflow_run.id==51350678063 and (.expired|not)' >/dev/null
gh api "$api/actions/artifacts/17670335972/zip" > archive.zip
unzip -p archive.zip "$f" > "$f"
test "$(unzip -p archive.zip source-commit.txt)" = "$sha"
echo "$sum  $f" | sha256sum -c -
gh auth setup-git
url="https://github.com/$repo.git"
git init -q stage; git -C stage remote add origin "$url"
git -C stage fetch -q --depth=2 origin refs/heads/ci/relay-0.3.11-candidate-1223
test "$(git -C stage rev-parse FETCH_HEAD)" = "$sha"
test "$(git -C stage rev-parse "$sha^")" = "$base"
test "$(git -C stage rev-parse "$sha^{tree}")" = "$tree"
checkrefs() {
 git ls-remote "$url" refs/heads/main "refs/tags/$tag" > refs
 test "$(cat refs)" = "$(printf '%s\trefs/heads/main' "$base")"
}
checkrefs
gh api --paginate "$api/releases?per_page=100" --slurp | jq -e --arg tag "$tag" '[.[][]|select(.tag_name==$tag)]|length==0' >/dev/null
test "${PROMOTE_APPROVED:-no}" = yes
# A draft holds the tested attachment before the atomic branch/tag publication.
gh release create "$tag" "$f" --repo "$repo" --draft --target "$sha" --title 'DSH Disconnect Relay v0.3.11' --notes-file "$here/notes.md"
rid=$(gh api --paginate "$api/releases?per_page=100" --slurp | jq -er --arg tag "$tag" '[.[][]|select(.draft and .tag_name==$tag)]|select(length==1)|.[0].id')
gh api "$api/releases/$rid" > draft.json
aid=$(jq -er --arg tag "$tag" --arg f "$f" --arg sha "$sha" 'select(.draft and .tag_name==$tag and .target_commitish==$sha)|[.assets[]|select(.name==$f and .state=="uploaded")]|select(length==1)|.[0].id' draft.json)
gh api -H 'Accept: application/octet-stream' "$api/releases/assets/$aid" > staged.tgz
echo "$sum  staged.tgz" | sha256sum -c -
checkrefs
git -C stage push --atomic origin "$sha:refs/heads/main" "$sha:refs/tags/$tag"
gh api -X PATCH "$api/releases/$rid" -F draft=false -f make_latest=true --jq '.html_url'
asset="https://github.com/$repo/releases/download/$tag/$f"
curl --retry 8 --retry-all-errors --fail --silent --show-error --location --output public.tgz "$asset"
echo "$sum  public.tgz" | sha256sum -c -
git ls-remote "$url" refs/heads/main "refs/tags/$tag" | tee final-refs
test "$(awk -v s="$sha" '$1==s {n++} END {print n+0}' final-refs)" -eq 2
printf 'Verified public asset: %s\n' "$asset"
