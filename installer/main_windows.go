// Instalador por usuario (no necesita permisos de administrador).
package main

import (
	_ "embed"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"unsafe"
)

//go:embed payload/SintaxisStudio.exe
var app []byte

//go:embed payload/icono.ico
var icon []byte

func box(text string, flags uintptr) int {
	t, _ := syscall.UTF16PtrFromString(text)
	c, _ := syscall.UTF16PtrFromString("Instalador de Sintaxis Studio")
	r, _, _ := syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(t)), uintptr(unsafe.Pointer(c)), flags)
	return int(r)
}

const script = `$ErrorActionPreference='Stop'
$exe = Join-Path $env:SX_DIR 'SintaxisStudio.exe'
$ico = Join-Path $env:SX_DIR 'icono.ico'
$w = New-Object -ComObject WScript.Shell
foreach ($f in 'Desktop','Programs') {
  $l = $w.CreateShortcut((Join-Path ([Environment]::GetFolderPath($f)) 'Sintaxis Studio.lnk'))
  $l.TargetPath = $exe; $l.WorkingDirectory = $env:SX_DIR; $l.IconLocation = $ico; $l.Save()
}
$k = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\SintaxisStudio'
New-Item -Path $k -Force | Out-Null
$v = @{DisplayName='Sintaxis Studio';DisplayVersion='1.0.0';Publisher='Sintaxis Studio';DisplayIcon=$ico;InstallLocation=$env:SX_DIR;UninstallString=('"' + $exe + '" --uninstall')}
foreach ($n in $v.Keys) { New-ItemProperty -Path $k -Name $n -Value $v[$n] -Force | Out-Null }`

func install(dir string) error {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	if err := os.WriteFile(filepath.Join(dir, "SintaxisStudio.exe"), app, 0o755); err != nil {
		return err
	}
	if err := os.WriteFile(filepath.Join(dir, "icono.ico"), icon, 0o644); err != nil {
		return err
	}
	ps := exec.Command("powershell", "-NoProfile", "-NonInteractive", "-Command", script)
	ps.Env = append(os.Environ(), "SX_DIR="+dir)
	ps.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	return ps.Run()
}

func main() {
	local := os.Getenv("LOCALAPPDATA")
	if local == "" {
		box("No se encuentra la carpeta del usuario.", 0x10)
		return
	}
	if box("Se instalará Sintaxis Studio para tu usuario, con acceso directo en el escritorio y en el menú Inicio.\n\nSi estás actualizando, cierra antes la app. ¿Continuar?", 0x24) != 6 {
		return
	}
	dir := filepath.Join(local, "Programs", "SintaxisStudio")
	if err := install(dir); err != nil {
		box("No se ha podido completar la instalación:\n"+err.Error(), 0x10)
		return
	}
	if box("Instalación completada. ¿Abrir Sintaxis Studio ahora?", 0x44) == 6 {
		_ = exec.Command(filepath.Join(dir, "SintaxisStudio.exe")).Start()
	}
}
