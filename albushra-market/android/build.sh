#!/usr/bin/env bash
# Builds the AlBushra Market Android app → android/dist/AlBushraStore-<version>.apk
# Uses only the Android SDK command-line tools (aapt2, d8, zipalign, apksigner): no Gradle.
#   ANDROID_HOME=/path/to/sdk  KEYSTORE=/path/store.jks  KEY_PASS=…  bash android/build.sh
# The signing key must never change, or phones will refuse the next update.
set -euo pipefail

VERSION_CODE=1
VERSION_NAME=1.0.0
PKG=app.albushra.store
ALIAS=albushra-store

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/opt/android-sdk}}"
BT="${BUILD_TOOLS:-$(ls -d "$SDK"/build-tools/* | sort -V | tail -1)}"
PLATFORM="${ANDROID_JAR:-$(ls -d "$SDK"/platforms/android-* | sort -V | tail -1)/android.jar}"
KEYSTORE="${KEYSTORE:-$HERE/keys/albushra-store.jks}"
KEY_PASS="${KEY_PASS:-}"
OUT="$HERE/build"; DIST="$HERE/dist"
[ -f "$PLATFORM" ] || { echo "android.jar not found under $SDK/platforms" >&2; exit 1; }
[ -x "$BT/aapt2" ] || { echo "build-tools not found under $SDK/build-tools" >&2; exit 1; }
echo "SDK $SDK • build-tools $(basename "$BT") • $(basename "$(dirname "$PLATFORM")")"

rm -rf "$OUT"; mkdir -p "$OUT/gen/app/albushra/store" "$OUT/classes" "$DIST"
cat > "$OUT/gen/app/albushra/store/BuildInfo.java" <<EOF
package app.albushra.store;
final class BuildInfo { static final String VERSION_NAME = "$VERSION_NAME"; static final int VERSION_CODE = $VERSION_CODE; private BuildInfo() {} }
EOF

echo "① resources"
"$BT/aapt2" compile --dir "$HERE/res" -o "$OUT/res.zip"
"$BT/aapt2" link -o "$OUT/base.apk" -I "$PLATFORM" --manifest "$HERE/AndroidManifest.xml" "$OUT/res.zip" \
  --java "$OUT/gen" --min-sdk-version 24 --target-sdk-version 34 \
  --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" --replace-version

echo "② java → dex"
javac -nowarn -Xlint:-options -source 8 -target 8 -encoding UTF-8 -bootclasspath "$PLATFORM:$BT/core-lambda-stubs.jar" -classpath "$PLATFORM:$BT/core-lambda-stubs.jar" -d "$OUT/classes" \
  $(find "$HERE/java" "$OUT/gen" -name '*.java')
"$BT/d8" --release --min-api 24 --lib "$PLATFORM" --output "$OUT" $(find "$OUT/classes" -name '*.class')
( cd "$OUT" && zip -q -X base.apk classes.dex )

echo "③ align + sign"
if [ ! -f "$KEYSTORE" ]; then
  if [ "${ALLOW_NEW_KEY:-0}" != "1" ]; then echo "signing key missing: $KEYSTORE (set KEYSTORE/KEY_PASS, or ALLOW_NEW_KEY=1 for a brand-new app)" >&2; exit 1; fi
  [ -n "$KEY_PASS" ] || { echo "KEY_PASS is required to create a key" >&2; exit 1; }
  mkdir -p "$(dirname "$KEYSTORE")"
  keytool -genkeypair -keystore "$KEYSTORE" -storetype PKCS12 -storepass "$KEY_PASS" -keypass "$KEY_PASS" -alias "$ALIAS" \
    -keyalg RSA -keysize 3072 -validity 12000 -dname "CN=AlBushra Market, O=Al-Bushra Technology, C=SD" >/dev/null 2>&1
  echo "   new signing key created: $KEYSTORE — back it up!"
fi
"$BT/zipalign" -f -p 4 "$OUT/base.apk" "$OUT/aligned.apk"
APK="$DIST/AlBushraStore-$VERSION_NAME.apk"
"$BT/apksigner" sign --ks "$KEYSTORE" --ks-pass "pass:$KEY_PASS" --ks-key-alias "$ALIAS" --key-pass "pass:$KEY_PASS" \
  --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true --out "$APK" "$OUT/aligned.apk"
"$BT/apksigner" verify --print-certs "$APK" | grep -E "SHA-256" | head -1
ls -l "$APK"
