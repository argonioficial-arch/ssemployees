// App de escritorio: sirve la interfaz en 127.0.0.1 y la abre en una ventana propia de Edge.
package main

import (
	"embed"
	"io/fs"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"sync/atomic"
	"time"
)

//go:embed ui
var ui embed.FS

const addr = "127.0.0.1:47831" // fijo para que la sesión se conserve entre arranques
const marker = "SintaxisStudio"

var lastSeen atomic.Int64

func findBrowser() string {
	for _, base := range []string{os.Getenv("ProgramFiles(x86)"), os.Getenv("ProgramFiles"), os.Getenv("LOCALAPPDATA")} {
		for _, rel := range []string{`Microsoft\Edge\Application\msedge.exe`, `Google\Chrome\Application\chrome.exe`} {
			p := filepath.Join(base, rel)
			if base != "" {
				if _, err := os.Stat(p); err == nil {
					return p
				}
			}
		}
	}
	return ""
}

func window(browser string) *exec.Cmd {
	profile := filepath.Join(os.Getenv("LOCALAPPDATA"), "SintaxisStudio", "perfil")
	return exec.Command(browser, "--app=http://"+addr+"/", "--user-data-dir="+profile,
		"--no-first-run", "--no-default-browser-check", "--disable-background-mode", "--window-size=1280,820")
}

func handler() http.Handler {
	sub, _ := fs.Sub(ui, "ui")
	files := http.FileServer(http.FS(sub))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Host != addr {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		lastSeen.Store(time.Now().Unix())
		w.Header().Set("X-App", marker)
		w.Header().Set("Cache-Control", "no-store")
		if r.URL.Path == "/__alive" {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		files.ServeHTTP(w, r)
	})
}

func main() {
	if len(os.Args) > 1 && os.Args[1] == "--uninstall" {
		uninstall()
		return
	}
	browser := findBrowser()
	if browser == "" {
		message("No se ha encontrado Microsoft Edge ni Google Chrome.")
		return
	}
	ln, err := net.Listen("tcp", addr)
	if err != nil {
		// Si ya está abierta, solo se abre otra ventana.
		c := http.Client{Timeout: 3 * time.Second}
		if res, e := c.Get("http://" + addr + "/__alive"); e == nil && res.Header.Get("X-App") == marker {
			_ = window(browser).Start()
			return
		}
		message("No se puede iniciar: el puerto local 47831 está ocupado por otro programa.")
		return
	}
	go func() { _ = http.Serve(ln, handler()) }()
	cmd := window(browser)
	start := time.Now()
	if err := cmd.Start(); err != nil {
		message("No se ha podido abrir la ventana: " + err.Error())
		return
	}
	_ = cmd.Wait()
	if time.Since(start) > 10*time.Second {
		return
	}
	// Edge delegó en otro proceso: se sigue activo mientras la ventana dé señales.
	lastSeen.Store(time.Now().Unix())
	for time.Now().Unix()-lastSeen.Load() < 300 {
		time.Sleep(15 * time.Second)
	}
}
