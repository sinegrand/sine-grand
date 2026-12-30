#!/bin/bash
# Install the packed test build for this user of a Mac and run every check that needs no DAW: Steinberg's validator, Apple's auval, and our own two hosts.
# usage: tools/check_mac.sh <SineGrand-...-macos-test.zip> <folder with validator, host, au, vst3window and render> <folder for the reports>
# It replaces a Sine Grand that is already in ~/Library/Audio/Plug-Ins.
set -u
zip=$1; tools=$(cd "$2" && pwd); mkdir -p "$3"; reports=$(cd "$3" && pwd); bad=0
plugs=~/Library/Audio/Plug-Ins; new=$(mktemp -d)
ditto -x -k "$zip" "$new" && mkdir -p $plugs/Components $plugs/VST3 || exit 1
rm -rf $plugs/Components/SineGrand.component $plugs/VST3/SineGrand.vst3
ditto "$new"/*/SineGrand.component $plugs/Components/SineGrand.component && ditto "$new"/*/SineGrand.vst3 $plugs/VST3/SineGrand.vst3 || exit 1
killall -9 AudioComponentRegistrar 2>/dev/null; sleep 2                    # so that macOS looks for new Audio Units now
echo "macOS $(sw_vers -productVersion), $(uname -m), $(sysctl -n machdep.cpu.brand_string)"

try() {                                                     # try <name> <command ...>: run it, keep all it says, show the end
  local name=$1; shift; echo; echo "=== $name"; perl -e 'alarm shift; exec @ARGV' 300 "$@" > "$reports/$name.txt" 2>&1; local code=$?
  tail -n "${LINES_SHOWN:-12}" "$reports/$name.txt"; [ $code = 0 ] && echo "=== $name: passed" || { echo "=== $name: FAILED ($code)"; bad=$((bad + 1)); }
}
version=$(sed -n 's/^#define PLUG_VERSION_STR "\(.*\)"/\1/p' "$(dirname "$0")/../plugin/config.h")
same_version() { for f in $plugs/Components/SineGrand.component $plugs/VST3/SineGrand.vst3; do v=$(/usr/libexec/PlistBuddy -c "Print :CFBundleShortVersionString" $f/Contents/Info.plist); echo "$f $v, $(lipo -archs $f/Contents/MacOS/SineGrand)"; [ "$v" = "$version" ] || { echo "config.h says $version"; return 1; }; done; }
echo; same_version || bad=$((bad + 1))
try kernels "$tools/render" --kernels
try validator "$tools/validator" $plugs/VST3/SineGrand.vst3
LINES_SHOWN=40 try vst3 "$tools/host" $plugs/VST3/SineGrand.vst3
LINES_SHOWN=40 try auval auval -v aumu SnGd SiGr
LINES_SHOWN=100 try au "$tools/au" "$reports/au.png"
LINES_SHOWN=100 try vst3window "$tools/vst3window" $plugs/VST3/SineGrand.vst3 "$reports/vst3.png"
echo; echo "failed: $bad"; exit $((bad > 0))
