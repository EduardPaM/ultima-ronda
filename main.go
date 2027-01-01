// Última Ronda: servidor LAN en un solo archivo.
// Sirve la página, y corre el motor (web/engine.js) con un intérprete de JavaScript incrustado.
package main

import (
	"bytes"
	"compress/gzip"
	"embed"
	"encoding/json"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path"
	"runtime"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/dop251/goja"
	"github.com/gorilla/websocket"
	qrcode "github.com/skip2/go-qrcode"
)

//go:embed web
var webFS embed.FS

type client struct {
	key  string
	out  chan []byte // capacidad 1: siempre lleva el estado más reciente
	conn *websocket.Conn
}

type hub struct {
	mu      sync.Mutex
	vm      *goja.Runtime
	b       *goja.Object
	clients map[*client]bool
}

func newHub() *hub {
	h := &hub{vm: goja.New(), clients: map[*client]bool{}}
	for _, f := range []string{"web/content.js", "web/engine.js"} {
		src, err := webFS.ReadFile(f)
		if err != nil {
			log.Fatal(err)
		}
		if _, err := h.vm.RunScript(f, string(src)); err != nil {
			log.Fatal(err)
		}
	}
	v, err := h.vm.RunString("Engine.bridge()")
	if err != nil {
		log.Fatal(err)
	}
	h.b = v.ToObject(h.vm)
	return h
}

// call ejecuta una función del motor. Hay que tener h.mu tomado.
func (h *hub) call(name string, args ...any) goja.Value {
	fn, _ := goja.AssertFunction(h.b.Get(name))
	vals := make([]goja.Value, len(args))
	for i, a := range args {
		vals[i] = h.vm.ToValue(a)
	}
	v, err := fn(h.b, vals...)
	if err != nil {
		log.Println("motor:", name, err)
		return goja.Undefined()
	}
	return v
}

func ms() int64 { return time.Now().UnixMilli() }

func (h *hub) send(c *client) {
	v := h.call("view", c.key, ms())
	if goja.IsUndefined(v) {
		return
	}
	select {
	case <-c.out:
	default:
	}
	c.out <- []byte(v.String())
}

// step avanza el reloj y reparte el estado si algo cambió. Hay que tener h.mu tomado.
func (h *hub) step() {
	if h.call("tick", ms()).ToBoolean() {
		for c := range h.clients {
			h.send(c)
		}
	}
}

func (h *hub) loop() {
	for range time.Tick(100 * time.Millisecond) {
		h.mu.Lock()
		h.step()
		h.mu.Unlock()
	}
}

var upgrader = websocket.Upgrader{ReadBufferSize: 2048, WriteBufferSize: 8192, EnableCompression: true}

func (h *hub) ws(w http.ResponseWriter, r *http.Request) {
	key := r.URL.Query().Get("k")
	if key == "" || len(key) > 64 {
		http.Error(w, "falta la clave", 400)
		return
	}
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	c := &client{key: key, out: make(chan []byte, 1), conn: conn}
	conn.SetReadLimit(4096)
	alive := func(string) error { return conn.SetReadDeadline(time.Now().Add(20 * time.Second)) }
	alive("")
	conn.SetPongHandler(alive)
	done := make(chan struct{})

	go func() {
		ping := time.NewTicker(6 * time.Second)
		defer ping.Stop()
		defer conn.Close()
		for {
			var err error
			conn.SetWriteDeadline(time.Now().Add(8 * time.Second))
			select {
			case <-done:
				return
			case m := <-c.out:
				err = conn.WriteMessage(websocket.TextMessage, m)
			case <-ping.C:
				err = conn.WriteMessage(websocket.PingMessage, nil)
			}
			if err != nil {
				return
			}
			conn.SetWriteDeadline(time.Now().Add(8 * time.Second))
		}
	}()

	h.mu.Lock()
	h.clients[c] = true
	h.send(c)
	h.mu.Unlock()

	for {
		_, data, err := conn.ReadMessage()
		if err != nil {
			break
		}
		alive("")
		var m struct {
			T string `json:"t"`
			D struct {
				Name string `json:"name"`
				Alc  bool   `json:"alc"`
			} `json:"d"`
		}
		json.Unmarshal(data, &m) // otros mensajes no tienen estos campos
		h.mu.Lock()
		if m.T == "join" {
			if key != "tv" {
				h.call("join", key, m.D.Name, m.D.Alc)
			}
			h.send(c)
		} else {
			h.call("msg", key, string(data), ms())
		}
		h.step()
		h.mu.Unlock()
	}
	close(done)
	h.mu.Lock()
	delete(h.clients, c)
	other := false
	for o := range h.clients {
		other = other || o.key == key
	}
	if !other {
		h.call("leave", key)
	}
	h.step()
	h.mu.Unlock()
}

// lanIPs devuelve las IP privadas; primero la que usa la salida a la red.
func lanIPs() []string {
	var out []string
	add := func(ip net.IP) {
		if ip = ip.To4(); ip == nil || ip.IsLoopback() || ip.IsLinkLocalUnicast() {
			return
		}
		for _, o := range out {
			if o == ip.String() {
				return
			}
		}
		out = append(out, ip.String())
	}
	// "Conectar" UDP no envía nada: solo pregunta al sistema qué interfaz usaría.
	for _, d := range []string{"8.8.8.8:80", "192.168.1.1:80", "10.0.0.1:80"} {
		if c, err := net.Dial("udp4", d); err == nil {
			add(c.LocalAddr().(*net.UDPAddr).IP)
			c.Close()
		}
	}
	var rest []net.IP
	if ifs, err := net.Interfaces(); err == nil {
		for _, i := range ifs {
			if i.Flags&net.FlagUp == 0 {
				continue
			}
			as, _ := i.Addrs()
			for _, a := range as {
				if n, ok := a.(*net.IPNet); ok && n.IP.IsPrivate() {
					rest = append(rest, n.IP)
				}
			}
		}
	}
	sort.SliceStable(rest, func(a, b int) bool {
		return strings.HasPrefix(rest[a].String(), "192.168.") && !strings.HasPrefix(rest[b].String(), "192.168.")
	})
	for _, ip := range rest {
		add(ip)
	}
	return out
}

var (
	gzMu    sync.Mutex
	gzCache = map[string][]byte{}
)

// serveGzip comprime una sola vez cada modelo o script: baja casi a la mitad la descarga de cada celular.
func serveGzip(w http.ResponseWriter, r *http.Request, root fs.FS) bool {
	types := map[string]string{".glb": "model/gltf-binary", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".hdr": "application/octet-stream"}
	typ, ok := types[path.Ext(r.URL.Path)]
	if !ok || !strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
		return false
	}
	name := strings.TrimPrefix(path.Clean(r.URL.Path), "/")
	gzMu.Lock()
	b, ok := gzCache[name]
	if !ok {
		raw, err := fs.ReadFile(root, name)
		if err != nil {
			gzMu.Unlock()
			return false
		}
		var buf bytes.Buffer
		z := gzip.NewWriter(&buf)
		z.Write(raw)
		z.Close()
		b = buf.Bytes()
		gzCache[name] = b
	}
	gzMu.Unlock()
	w.Header().Set("Content-Type", typ)
	w.Header().Set("Content-Encoding", "gzip")
	w.Header().Set("Content-Length", fmt.Sprint(len(b)))
	w.Write(b)
	return true
}

func openBrowser(u string) {
	switch runtime.GOOS {
	case "windows":
		exec.Command("rundll32", "url.dll,FileProtocolHandler", u).Start()
	case "darwin":
		exec.Command("open", u).Start()
	case "android":
		exec.Command("termux-open-url", u).Start()
	default:
		exec.Command("xdg-open", u).Start()
	}
}

func main() {
	port := flag.Int("puerto", 8080, "puerto donde escuchar")
	quiet := flag.Bool("sin-navegador", false, "no abrir la pantalla de la mesa")
	flag.Parse()

	var ln net.Listener
	var err error
	p := *port
	for ; p < *port+20; p++ {
		if ln, err = net.Listen("tcp", fmt.Sprintf(":%d", p)); err == nil {
			break
		}
	}
	if err != nil {
		fmt.Println("No pude abrir ningún puerto:", err)
		time.Sleep(20 * time.Second)
		os.Exit(1)
	}

	urls := func() []string {
		var u []string
		for _, ip := range lanIPs() {
			u = append(u, fmt.Sprintf("http://%s:%d", ip, p))
		}
		return u
	}

	h := newHub()
	go h.loop()

	static, _ := fs.Sub(webFS, "web")
	index, _ := webFS.ReadFile("web/index.html")
	page := []byte(strings.Replace(string(index), `data-net="local"`, `data-net="lan"`, 1))
	files := http.FileServer(http.FS(static))
	mux := http.NewServeMux()
	mux.HandleFunc("/ws", h.ws)
	mux.HandleFunc("/info", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]any{"urls": urls()})
	})
	mux.HandleFunc("/qr.png", func(w http.ResponseWriter, r *http.Request) {
		// solo codifica direcciones propias
		u, i := urls(), 0
		fmt.Sscan(r.URL.Query().Get("i"), &i)
		if i < 0 || i >= len(u) {
			http.NotFound(w, r)
			return
		}
		q, err := qrcode.New(u[i], qrcode.Medium)
		if err != nil {
			http.Error(w, "qr", 500)
			return
		}
		q.DisableBorder = true
		png, _ := q.PNG(-12)
		w.Header().Set("Content-Type", "image/png")
		w.Header().Set("Cache-Control", "no-store")
		w.Write(png)
	})
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-cache")
		if r.URL.Path == "/" || r.URL.Path == "/tv" || r.URL.Path == "/index.html" {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Write(page)
			return
		}
		for _, d := range []string{"/models/", "/tex/", "/audio/", "/lib/", "/fonts/"} {
			if strings.HasPrefix(r.URL.Path, d) { // material pesado que no cambia durante la fiesta
				w.Header().Set("Cache-Control", "max-age=43200")
			}
		}
		if serveGzip(w, r, static) {
			return
		}
		files.ServeHTTP(w, r)
	})

	fmt.Print("\n  ÚLTIMA RONDA\n\n")
	u := urls()
	if len(u) == 0 {
		fmt.Println("  No encuentro red. Conecta esta máquina al wifi (o prende un hotspot) y vuelve a abrir.")
	} else {
		if q, err := qrcode.New(u[0], qrcode.Low); err == nil {
			fmt.Println(q.ToSmallString(false))
		}
		fmt.Println("  Celulares en el mismo wifi, entren a:", u[0])
		for _, o := range u[1:] {
			fmt.Println("  Si esa no abre, prueben:            ", o)
		}
	}
	tv := fmt.Sprintf("http://localhost:%d/tv", p)
	fmt.Println("  Pantalla de la mesa (esta máquina):  ", tv)
	fmt.Print("\n  Deja esta ventana abierta mientras juegan. Ciérrala para terminar.\n\n")
	if !*quiet {
		go func() { time.Sleep(400 * time.Millisecond); openBrowser(tv) }()
	}
	log.Fatal((&http.Server{Handler: mux, ReadHeaderTimeout: 10 * time.Second}).Serve(ln))
}
