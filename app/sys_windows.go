package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"unsafe"
)

func box(text string, flags uintptr) int {
	t, _ := syscall.UTF16PtrFromString(text)
	c, _ := syscall.UTF16PtrFromString("Sintaxis Studio")
	r, _, _ := syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(t)), uintptr(unsafe.Pointer(c)), flags)
	return int(r)
}

func message(text string) { box(text, 0x30) }

func uninstall() {
	if box("¿Desinstalar Sintaxis Studio? Tus datos en Supabase no se borran. Cierra antes la app.", 0x24) != 6 {
		return
	}
	exe, err := os.Executable()
	if err != nil {
		message("No se ha podido desinstalar: " + err.Error())
		return
	}
	dir := filepath.Dir(exe)
	data := filepath.Join(os.Getenv("LOCALAPPDATA"), "SintaxisStudio")
	ps := exec.Command("powershell", "-NoProfile", "-NonInteractive", "-Command",
		`Remove-Item -LiteralPath (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Sintaxis Studio.lnk') -ErrorAction SilentlyContinue; `+
			`Remove-Item -LiteralPath (Join-Path ([Environment]::GetFolderPath('Programs')) 'Sintaxis Studio.lnk') -ErrorAction SilentlyContinue; `+
			`Remove-Item -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\SintaxisStudio' -ErrorAction SilentlyContinue; `+
			`Start-Sleep -Seconds 3; Remove-Item -LiteralPath $env:SX_DATA -Recurse -Force -ErrorAction SilentlyContinue; `+
			// Solo se borran los archivos propios; la carpeta se quita si queda vacía.
			`Remove-Item -LiteralPath (Join-Path $env:SX_DIR 'SintaxisStudio.exe'),(Join-Path $env:SX_DIR 'icono.ico') -Force -ErrorAction SilentlyContinue; `+
			`if (-not (Get-ChildItem -LiteralPath $env:SX_DIR -Force)) { Remove-Item -LiteralPath $env:SX_DIR -Force }`)
	ps.Env = append(os.Environ(), "SX_DIR="+dir, "SX_DATA="+data)
	ps.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	ps.Dir = os.TempDir()
	if err := ps.Start(); err != nil {
		message("No se ha podido desinstalar: " + err.Error())
		return
	}
	box("Sintaxis Studio se está desinstalando.", 0x40)
}
