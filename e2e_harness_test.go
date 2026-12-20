//go:build e2e

// Harness dos testes E2E (scripts/e2e.sh): serve o frontend compilado ligado ao App de verdade, numa pasta
// temporária, com teclado e serviço de live FALSOS. Nada aqui toca USB, o k500live real ou ~/.config.
package main

import (
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/IagoMonte/K500GUI/internal/flashmap"
	"github.com/IagoMonte/K500GUI/internal/hardware"
	"github.com/IagoMonte/K500GUI/internal/livesvc"
	"github.com/IagoMonte/K500GUI/internal/pack"
)

type e2eCtl struct {
	USB     string            `json:"usb"`     // ok | permission | nodevice | partial
	USBms   int               `json:"usbMs"`   // demora de cada pacote
	Rule    bool              `json:"rule"`    // regra udev instalada
	Delay   map[string]int    `json:"delay"`   // método -> ms antes de responder
	Fail    map[string]string `json:"fail"`    // método -> erro devolvido
	Advance int               `json:"advance"` // avança o relógio (s), para o intervalo da flash
}

type e2eWorld struct {
	mu      sync.Mutex
	root    string
	app     *App
	ctl     e2eCtl
	offset  time.Duration
	writes  []int            // tamanho de cada pacote que o "teclado" recebeu
	data    []string         // os bytes de cada um deles, em hex
	log     []string         // ordem do que chegou: "write", "live-send", "live-stop"
	sends   []map[string]any // cada live enviado: fps, quadros e teclas acesas no 1º
	playing bool
	events  []map[string]any
}

func (w *e2eWorld) Control(t flashmap.Transfer) error {
	w.mu.Lock()
	mode, ms, n := w.ctl.USB, w.ctl.USBms, len(w.writes)
	w.mu.Unlock()
	time.Sleep(time.Duration(ms) * time.Millisecond)
	switch {
	case mode == "permission":
		return hardware.ErrPermission
	case mode == "nodevice":
		return hardware.ErrNoDevice
	case mode == "partial" && n%3 == 1:
		return errors.New("falha de USB no meio")
	}
	w.mu.Lock()
	w.writes = append(w.writes, len(t.Data))
	w.data = append(w.data, hex.EncodeToString(t.Data))
	w.log = append(w.log, "write")
	w.mu.Unlock()
	return nil
}
func (w *e2eWorld) Close() error { return nil }

func (w *e2eWorld) Ensure() error { return nil }
func (w *e2eWorld) Send(path string) error {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.ctl.USB == "permission" {
		return &livesvc.Rejected{Msg: "sem permissão para abrir o teclado"}
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	fps, packets, err := pack.DecodeLiveFrames(data)
	if err != nil {
		return err
	}
	lit := 0
	for i := 4; i+2 < len(packets[0]); i += 3 {
		if packets[0][i]|packets[0][i+1]|packets[0][i+2] != 0 {
			lit++
		}
	}
	w.sends = append(w.sends, map[string]any{"fps": fps, "frames": len(packets), "litFirst": lit})
	w.playing = true
	w.log = append(w.log, "live-send")
	return nil
}
func (w *e2eWorld) Stop() error {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.playing = false
	w.log = append(w.log, "live-stop")
	return nil
}
func (w *e2eWorld) Status() (livesvc.Status, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	s := livesvc.Status{Running: true, State: "stopped"}
	if w.playing {
		last := w.sends[len(w.sends)-1]
		s.State, s.Frames, s.FPS = "playing", last["frames"].(int), last["fps"].(int)
	}
	return s, nil
}

// open cria o App como o app real abriria sobre a pasta de dados atual.
func (w *e2eWorld) open() {
	a := newAppWithRoot(w.root)
	a.exportRoot = filepath.Join(w.root, "export")
	a.live = w
	a.emit = func(event string, data any) {
		w.mu.Lock()
		defer w.mu.Unlock()
		w.events = append(w.events, map[string]any{"name": event, "data": data})
	}
	a.usb = newUSBSession(usbDeps{
		newDirect: func() hardware.Transport { return w },
		ask:       a.askModal,
		installRule: func() error {
			w.mu.Lock()
			defer w.mu.Unlock()
			w.ctl.USB, w.ctl.Rule = "ok", true
			return nil
		},
		removeRule:    func() error { w.mu.Lock(); defer w.mu.Unlock(); w.ctl.Rule = false; return nil },
		ruleInstalled: func() bool { w.mu.Lock(); defer w.mu.Unlock(); return w.ctl.Rule },
		startHelper: func() (helperTransport, error) {
			w.mu.Lock()
			defer w.mu.Unlock()
			w.ctl.USB = "ok"
			return w, nil
		},
		wait: func(time.Duration) { time.Sleep(10 * time.Millisecond) },
		now:  func() time.Time { w.mu.Lock(); defer w.mu.Unlock(); return time.Now().Add(w.offset) },
	})
	w.mu.Lock()
	w.app = a
	w.mu.Unlock()
}

func (w *e2eWorld) reset() {
	os.RemoveAll(w.root)
	os.MkdirAll(w.root, 0o700)
	w.mu.Lock()
	w.ctl, w.offset, w.writes, w.sends, w.events, w.playing = e2eCtl{USB: "ok"}, 0, nil, nil, nil, false
	w.data, w.log = nil, nil
	w.mu.Unlock()
	w.open()
}

func (w *e2eWorld) stubJS() string {
	var names []string
	t := reflect.TypeOf(w.app)
	for i := 0; i < t.NumMethod(); i++ {
		names = append(names, t.Method(i).Name)
	}
	list, _ := json.Marshal(names)
	return `(function(){
const call=(m,a)=>fetch('/rpc/'+m,{method:'POST',body:JSON.stringify(a)}).then(r=>r.json()).then(j=>{if('e' in j)return Promise.reject(j.e);return j.r});
window.go={main:{App:{}}};for(const m of ` + string(list) + `)window.go.main.App[m]=(...a)=>call(m,a);
const on={};window.runtime={EventsOnMultiple:(n,cb)=>{on[n]=cb;return()=>{delete on[n]}}};
let seen=-1;const poll=async()=>{try{const ev=await (await fetch('/__events')).json()||[];if(seen<0)seen=ev.length;for(;seen<ev.length;seen++)on[ev[seen].name]?.(ev[seen].data)}catch{}setTimeout(poll,100)};poll();
})();`
}

func (w *e2eWorld) rpc(rw http.ResponseWriter, r *http.Request) {
	name := strings.TrimPrefix(r.URL.Path, "/rpc/")
	w.mu.Lock()
	app, delay, fail := w.app, w.ctl.Delay[name], w.ctl.Fail[name]
	w.mu.Unlock()
	reply := func(v map[string]any) { json.NewEncoder(rw).Encode(v) }
	var raw []json.RawMessage
	json.NewDecoder(r.Body).Decode(&raw)
	time.Sleep(time.Duration(delay) * time.Millisecond)
	if fail != "" {
		reply(map[string]any{"e": fail})
		return
	}
	m := reflect.ValueOf(app).MethodByName(name)
	if !m.IsValid() || len(raw) != m.Type().NumIn() {
		reply(map[string]any{"e": "método ou argumentos inválidos: " + name})
		return
	}
	args := make([]reflect.Value, len(raw))
	for i := range raw {
		v := reflect.New(m.Type().In(i))
		if err := json.Unmarshal(raw[i], v.Interface()); err != nil {
			reply(map[string]any{"e": err.Error()})
			return
		}
		args[i] = v.Elem()
	}
	var res any
	for _, o := range m.Call(args) {
		if o.Type() == reflect.TypeOf((*error)(nil)).Elem() {
			if !o.IsNil() {
				reply(map[string]any{"e": o.Interface().(error).Error()})
				return
			}
			continue
		}
		res = o.Interface()
	}
	reply(map[string]any{"r": res})
}

func TestE2EServer(t *testing.T) {
	port, root := os.Getenv("K500_E2E_PORT"), os.Getenv("K500_E2E_ROOT")
	if port == "" || !strings.HasPrefix(root, os.TempDir()) {
		t.Fatal("use scripts/e2e.sh (precisa de K500_E2E_PORT e K500_E2E_ROOT dentro da pasta temporária)")
	}
	w := &e2eWorld{root: root}
	w.reset()
	mux := http.NewServeMux()
	mux.HandleFunc("/rpc/", w.rpc)
	mux.HandleFunc("/__stub.js", func(rw http.ResponseWriter, _ *http.Request) {
		rw.Header().Set("Content-Type", "text/javascript")
		io.WriteString(rw, w.stubJS())
	})
	mux.HandleFunc("/__reset", func(http.ResponseWriter, *http.Request) { w.reset() })
	mux.HandleFunc("/__reopen", func(http.ResponseWriter, *http.Request) { w.open() })
	mux.HandleFunc("/__ctl", func(_ http.ResponseWriter, r *http.Request) {
		w.mu.Lock()
		defer w.mu.Unlock()
		c := w.ctl
		c.Advance = 0
		json.NewDecoder(r.Body).Decode(&c) // só muda o que veio
		w.offset += time.Duration(c.Advance) * time.Second
		w.ctl = c
	})
	mux.HandleFunc("/__world", func(rw http.ResponseWriter, _ *http.Request) {
		w.mu.Lock()
		defer w.mu.Unlock()
		json.NewEncoder(rw).Encode(map[string]any{"writes": append([]int{}, w.writes...), "sends": w.sends, "playing": w.playing, "data": w.data, "log": w.log})
	})
	mux.HandleFunc("/__events", func(rw http.ResponseWriter, _ *http.Request) {
		w.mu.Lock()
		defer w.mu.Unlock()
		json.NewEncoder(rw).Encode(w.events)
	})
	mux.HandleFunc("/__fs", func(rw http.ResponseWriter, r *http.Request) {
		p := filepath.Join(w.root, filepath.Join("/", r.URL.Query().Get("p"))) // nunca sai da pasta de teste
		switch r.Method {
		case http.MethodPut:
			b, _ := io.ReadAll(r.Body)
			os.MkdirAll(filepath.Dir(p), 0o700)
			os.WriteFile(p, b, 0o600)
		case http.MethodDelete:
			os.RemoveAll(p)
		default:
			if st, err := os.Stat(p); err == nil && st.IsDir() {
				names := []string{}
				es, _ := os.ReadDir(p)
				for _, e := range es {
					names = append(names, e.Name())
				}
				json.NewEncoder(rw).Encode(names)
				return
			}
			b, err := os.ReadFile(p)
			if err != nil {
				rw.WriteHeader(http.StatusNotFound)
			}
			rw.Write(b)
		}
	})
	files := http.FileServer(http.Dir("frontend/dist"))
	mux.HandleFunc("/", func(rw http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" {
			files.ServeHTTP(rw, r)
			return
		}
		html, err := os.ReadFile("frontend/dist/index.html")
		if err != nil {
			http.Error(rw, err.Error(), 500)
			return
		}
		rw.Header().Set("Content-Type", "text/html; charset=utf-8")
		io.WriteString(rw, strings.Replace(string(html), "<script", `<script src="/__stub.js"></script><script`, 1))
	})
	t.Fatal(http.ListenAndServe("127.0.0.1:"+port, mux))
}
