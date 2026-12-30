#!/bin/bash
# Install the packed test build for this user of a Linux computer and run every check that needs no DAW: Steinberg's validator and our own host, with its window on a pretend screen.
# usage: tools/check_linux.sh <SineGrand-...-linux-x86_64-test.tar.gz> <folder with validator, host and render> <folder for the reports>
# It replaces a Sine Grand that is already in ~/.vst3. Needs: what INSTALL.txt says, xvfb, libxtst6, and "locale-gen de_DE.UTF-8" for one of the checks
set -u
pack=$1; tools=$(cd "$2" && pwd); mkdir -p "$3"; reports=$(cd "$3" && pwd); bad=0; plug=~/.vst3/SineGrand.vst3
new=$(mktemp -d) && tar -xzf "$pack" -C "$new" && mkdir -p ~/.vst3 && rm -rf $plug && cp -r "$new"/*/SineGrand.vst3 ~/.vst3/ || exit 1
echo "$(. /etc/os-release; echo "$PRETTY_NAME"), $(uname -m), $(getconf GNU_LIBC_VERSION), $(sed -n 's/^model name.*: //p' /proc/cpuinfo | head -1)"

try() {                                                     # try <name> <command ...>: run it, keep all it says, show the end
  local name=$1; shift; echo; echo "=== $name"; timeout 300 "$@" > "$reports/$name.txt" 2>&1; local code=$?
  grep -v -e "idle dispatch" -e "^$" "$reports/$name.txt" | tail -n "${LINES_SHOWN:-12}"; [ $code = 0 ] && echo "=== $name: passed" || { echo "=== $name: FAILED ($code)"; bad=$((bad + 1)); }
}
try libraries bash -c '! ldd -r $1/Contents/x86_64-linux/SineGrand.so 2>&1 | grep -E "not found|undefined"' - $plug
try kernels "$tools/render" --kernels
try validator "$tools/validator" $plug
LINES_SHOWN=40 try vst3 "$tools/host" $plug
LINES_SHOWN=50 try window xvfb-run -a -s "-screen 0 1400x900x24" "$tools/host" $plug window "$reports/window.png"
LINES_SHOWN=50 try window-200-percent env GDK_SCALE=2 xvfb-run -a -s "-screen 0 2600x1500x24" "$tools/host" $plug window "$reports/window-200-percent.png"
echo; echo "failed: $bad"; exit $((bad > 0))
