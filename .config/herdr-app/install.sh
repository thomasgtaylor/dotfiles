#!/usr/bin/env bash
set -euo pipefail

source_dir=$(cd -- "$(dirname -- "$0")" && pwd)
app_home=${HERDR_APP_HOME:-"$HOME/.config/herdr-app"}
case "$app_home" in
  /*) ;;
  *) app_home="$PWD/$app_home" ;;
esac

case "$(uname -s)-$(uname -m)" in
  Darwin-arm64) gitview_target=aarch64-apple-darwin; automations_target=darwin_arm64 ;;
  Darwin-x86_64) gitview_target=x86_64-apple-darwin; automations_target=darwin_amd64 ;;
  *) printf '%s\n' "This Herdr App setup is for macOS." >&2; exit 1 ;;
esac

export PATH="$PATH:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin"
for tool in herdr-app hc git curl jq rsync shasum; do
  if ! command -v "$tool" >/dev/null; then
    printf 'Missing %s. Install it before restoring Herdr App.\n' "$tool" >&2
    exit 1
  fi
done

powertools_rev=c2f56b4b7f3f50f8c847cc31ec705238d22fda75
gitview_version=v0.6.0
automations_version=v0.14.0
work_dir=$(mktemp -d)
trap 'rm -rf "$work_dir"' EXIT
stage="$work_dir/app"
mkdir -p "$stage/mods" "$stage/layouts" "$stage/automations/bin"

download() {
  curl -fsSL --retry 2 "$1" -o "$work_dir/$2"
}

printf '%s\n' "Preparing Power Tools and local changes…"
download "https://codeload.github.com/stefanoginella/herdr-powertools/tar.gz/$powertools_rev" powertools.tar.gz
mkdir "$work_dir/powertools"
tar -xzf "$work_dir/powertools.tar.gz" --strip-components 1 -C "$work_dir/powertools"
git -C "$work_dir/powertools" apply "$source_dir/powertools.patch"
for package in "$work_dir"/powertools/packages/*/mods; do
  case "$package" in */spotify-mini/mods) continue ;; esac
  cp -R "$package"/. "$stage/mods/"
done
cp "$source_dir/mods/spaces-sidebar/pr-status.js" "$stage/mods/spaces-sidebar/"
cp "$source_dir"/layouts/herdr-powertools.json "$stage/layouts/"
cp "$source_dir"/{keys,settings,external-apps}.json "$stage/"

printf '%s\n' "Preparing GitView ${gitview_version}…"
gitview_bundle="herdr-gitview-app-$gitview_target"
gitview_url="https://github.com/ChmaraX/herdr-gitview/releases/download/$gitview_version"
download "$gitview_url/$gitview_bundle.tar.gz" "$gitview_bundle.tar.gz"
download "$gitview_url/$gitview_bundle.tar.gz.sha256" "$gitview_bundle.tar.gz.sha256"
(cd "$work_dir" && shasum -a 256 -c "$gitview_bundle.tar.gz.sha256")
tar -xzf "$work_dir/$gitview_bundle.tar.gz" -C "$work_dir"
cp -R "$work_dir/$gitview_bundle/herdr-app/mods/." "$stage/mods/"
mkdir -p "$stage/mods/gitview/bin"
install -m 0755 "$work_dir/$gitview_bundle/bin/herdr-gitview" "$stage/mods/gitview/bin/herdr-gitview"
jq -n --arg bin "$app_home/mods/gitview/bin/herdr-gitview" \
  --arg herdr_app "$(command -v herdr-app)" --arg hc "$(command -v hc)" \
  '{bin: $bin, herdr_app: $herdr_app, hc: $hc}' > "$stage/mods/gitview/config.json"

printf '%s\n' "Preparing Herdr Automations ${automations_version}…"
automation_bin="herdr-automations_$automations_target"
automation_url="https://github.com/DnzzL/herdr-automations/releases/download/$automations_version"
download "$automation_url/$automation_bin" "$automation_bin"
download "$automation_url/checksums.txt" checksums.txt
(cd "$work_dir" && awk -v name="$automation_bin" '($2 == name || $2 == "*" name)' checksums.txt | shasum -a 256 -c -)
cp -R "$source_dir/mods/automations" "$stage/mods/"
install -m 0755 "$work_dir/$automation_bin" "$stage/automations/bin/herdr-automations"
install -m 0755 "$source_dir/automations/cli" "$stage/automations/cli"
install -m 0755 "$source_dir/automations/bin/herdr" "$stage/automations/bin/herdr"

mkdir -p "$app_home"
rsync -a "$stage/" "$app_home/"
printf 'Installed Herdr App configuration in %s\n' "$app_home"
