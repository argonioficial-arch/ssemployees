#!/bin/sh
set -e
mkdir -p installer/payload dist
python3 -c "from PIL import Image; Image.open('app/ui/icon.png').save('installer/payload/icono.ico', sizes=[(16,16),(32,32),(48,48),(64,64)])"
(cd app && gofmt -l . && GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go vet . && GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w -H windowsgui" -o ../installer/payload/SintaxisStudio.exe .)
(cd installer && GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w -H windowsgui" -o ../dist/Instalar-SintaxisStudio.exe .)
