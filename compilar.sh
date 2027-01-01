#!/bin/sh
# Genera los ejecutables de todos los sistemas en dist/
set -e
cd "$(dirname "$0")"; mkdir -p dist
b() { CGO_ENABLED=0 GOOS=$1 GOARCH=$2 go build -trimpath -ldflags "-s -w" -o "dist/$3" . ; }
b windows amd64 UltimaRonda-Windows.exe &
b darwin arm64 UltimaRonda-Mac-M &
b darwin amd64 UltimaRonda-Mac-Intel &
b linux amd64 UltimaRonda-Linux &
wait
cp LEEME.txt web/CREDITOS.txt dist/; mkdir -p entrega; rm -f entrega/UltimaRonda-*.zip; cd dist
zip -9q ../entrega/UltimaRonda-Windows.zip UltimaRonda-Windows.exe LEEME.txt CREDITOS.txt &
zip -9q ../entrega/UltimaRonda-Mac.zip UltimaRonda-Mac-M UltimaRonda-Mac-Intel LEEME.txt CREDITOS.txt &
zip -9q ../entrega/UltimaRonda-Linux.zip UltimaRonda-Linux LEEME.txt CREDITOS.txt &
wait; ls -la ../entrega
