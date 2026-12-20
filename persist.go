package main

import (
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"unicode"

	"github.com/IagoMonte/K500GUI/internal/hardware"
	"github.com/IagoMonte/K500GUI/internal/keyboard"
	"github.com/IagoMonte/K500GUI/internal/pack"
	"github.com/IagoMonte/K500GUI/internal/profile"
)

// Persistência local (~/.config/k500gui). O teclado não deixa ler o que está gravado, então estes
// arquivos são a única memória do app:
//   state.json            sessão: o que está na tela, inclusive o que não foi salvo
//   Profiles/<nome>/      perfil salvo (profile.json + os .hex)
//   LiveModeGallery/      animações salvas (.k5live)

//go:embed examples/*.k5live
var examples embed.FS

const (
	stateVersion = 1
	liveExt      = ".k5live"
)

// Session é a foto da tela que a UI manda a cada mudança.
type Session struct {
	Size     string           `json:"size"`
	Tab      string           `json:"tab"`   // perfil aberto
	Order    []string         `json:"order"` // ordem das abas
	Macros   []profile.Macro  `json:"macros"`
	Draft    *profile.Profile `json:"draft"` // o único perfil com mudanças não salvas (nil = nenhum)
	LiveText string           `json:"liveText"`
	LiveFile string           `json:"liveFile"` // animação da galeria aberta no campo ("" = nenhuma)
	LiveName string           `json:"liveName"` // o "name" dela quando foi aberta
}

type stateFile struct {
	Version int     `json:"version"`
	Session Session `json:"session"`
}

// Boot é o que a UI precisa para abrir como foi fechada.
type Boot struct {
	Size     string            `json:"size"`
	Tab      string            `json:"tab"`
	Profiles []profile.Profile `json:"profiles"` // como estão salvos
	Macros   []profile.Macro   `json:"macros"`
	Draft    *profile.Profile  `json:"draft"`
	LiveText string            `json:"liveText"`
	LiveFile string            `json:"liveFile"`
	LiveName string            `json:"liveName"`
	Warning  string            `json:"warning"` // o que não deu para carregar ("" = tudo certo)
}

func (a *App) profilesDir() string { return filepath.Join(a.dataDir, "Profiles") }
func (a *App) statePath() string   { return filepath.Join(a.dataDir, "state.json") }

// safeFileName deixa letras (com acento), números, espaço, - e _ : o nome nunca vira caminho.
func safeFileName(name string) string {
	out := strings.Map(func(r rune) rune {
		if unicode.IsLetter(r) || unicode.IsDigit(r) || r == ' ' || r == '-' || r == '_' {
			return r
		}
		return '_'
	}, name)
	out = strings.Trim(out, "_ ")
	if r := []rune(out); len(r) > 60 {
		out = string(r[:60])
	}
	return out
}

// writeAtomic grava por rename: quem lê nunca vê um arquivo pela metade.
func writeAtomic(path string, data []byte) error {
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, "*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	if _, err := tmp.Write(data); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), path)
}

// checkProfile recusa valores fora da faixa. O layout é global e pode ter mudado entre um remap e outro,
// então cada tecla remapeada só precisa existir em algum formato.
func checkProfile(p profile.Profile, macros []profile.Macro) error {
	remaps := p.KeyMap
	p.KeyMap = nil
	check := func(size string) error {
		return (profile.State{Size: size, Profiles: []profile.Profile{p}, Macros: macros}).Validate()
	}
	if err := check(keyboard.Sizes[0]); err != nil {
		return err
	}
	for key, id := range remaps {
		p.KeyMap = map[string]string{key: id}
		var err error
		for _, size := range keyboard.Sizes {
			if err = check(size); err == nil {
				break
			}
		}
		if err != nil {
			return err
		}
	}
	return nil
}

// fillMaps troca mapas nulos por vazios: na UI um null quebra o clique na tecla.
func fillMaps(p *profile.Profile) {
	if p.LED.Keys == nil {
		p.LED.Keys = map[string]string{}
	}
	if p.Binds == nil {
		p.Binds = map[string]int{}
	}
	if p.KeyMap == nil {
		p.KeyMap = map[string]string{}
	}
}

// SaveProfile grava Profiles/<nome>/. isNew recusa nome já usado. O aviso devolvido diz por que o
// perfil ficou salvo sem .hex (ex.: tem macro).
func (a *App) SaveProfile(size string, p profile.Profile, macros []profile.Macro, isNew bool) (string, error) {
	folder := safeFileName(p.Name)
	if folder == "" {
		return "", fmt.Errorf("nome de perfil inválido %q", p.Name)
	}
	if err := checkProfile(p, macros); err != nil {
		return "", err
	}
	dir := filepath.Join(a.profilesDir(), folder)
	if isNew {
		if _, err := os.Stat(dir); err == nil {
			return "", fmt.Errorf("já existe um perfil salvo como %q", folder)
		}
	}
	data, err := json.MarshalIndent(p, "", "  ")
	if err != nil {
		return "", err
	}
	if err := writeAtomic(filepath.Join(dir, "profile.json"), data); err != nil {
		return "", err
	}
	// .hex antigo não pode sobrar: seria de outra versão do perfil.
	for _, f := range []string{"MACROS.hex", "KEY_MAP.hex", "RGB_COLOR.hex", "RGB_EFFECT.hex"} {
		if err := os.Remove(filepath.Join(dir, f)); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return "", err
		}
	}
	pk, err := pack.Build(profile.State{Size: size, Profiles: []profile.Profile{p}, Macros: macros}, 0)
	if err != nil {
		return "sem .hex: " + err.Error(), nil
	}
	_, err = hardware.ExportProfileWithMacros(dir, pk.Macro, pk.KeyMap, pk.Color, pk.Effect)
	return "", err
}

// RenameProfile muda o nome de um perfil salvo e a pasta dele.
func (a *App) RenameProfile(oldName, newName string) error {
	from, to := safeFileName(oldName), safeFileName(newName)
	if from == "" || to == "" {
		return fmt.Errorf("nome de perfil inválido %q", newName)
	}
	fromDir, toDir := filepath.Join(a.profilesDir(), from), filepath.Join(a.profilesDir(), to)
	data, err := os.ReadFile(filepath.Join(fromDir, "profile.json"))
	if err != nil {
		return err
	}
	var p profile.Profile
	if err := json.Unmarshal(data, &p); err != nil {
		return err
	}
	p.Name = newName
	if data, err = json.MarshalIndent(p, "", "  "); err != nil {
		return err
	}
	if from != to {
		if _, err := os.Stat(toDir); err == nil {
			return fmt.Errorf("já existe um perfil salvo como %q", to)
		}
		if err := os.Rename(fromDir, toDir); err != nil {
			return err
		}
	}
	return writeAtomic(filepath.Join(toDir, "profile.json"), data)
}

// DeleteProfile apaga a pasta de um perfil salvo. Confere o nome dentro dela: nomes diferentes podem
// cair na mesma pasta, e apagar não tem volta.
func (a *App) DeleteProfile(name string) error {
	folder := safeFileName(name)
	if folder == "" {
		return fmt.Errorf("nome de perfil inválido %q", name)
	}
	dir := filepath.Join(a.profilesDir(), folder)
	data, err := os.ReadFile(filepath.Join(dir, "profile.json"))
	if err != nil {
		return err
	}
	var p profile.Profile
	if err := json.Unmarshal(data, &p); err != nil {
		return err
	}
	if p.Name != name {
		return fmt.Errorf("a pasta %q é do perfil %q", folder, p.Name)
	}
	return os.RemoveAll(dir)
}

// SaveSession grava a foto da tela. seq cresce a cada chamada da UI: as chamadas podem chegar fora de
// ordem e uma foto antiga não pode apagar a nova.
func (a *App) SaveSession(seq int64, s Session) error {
	a.sessionMu.Lock()
	defer a.sessionMu.Unlock()
	if seq <= a.sessionSeq {
		return nil
	}
	data, err := json.MarshalIndent(stateFile{Version: stateVersion, Session: s}, "", "  ")
	if err != nil {
		return err
	}
	if err := writeAtomic(a.statePath(), data); err != nil {
		return err
	}
	a.sessionSeq = seq
	return nil
}

// keepCopyPath devolve um nome .invalido ainda não usado.
func keepCopyPath(path string) string {
	kept := path + ".invalido"
	for n := 2; ; n++ {
		if _, err := os.Stat(kept); errors.Is(err, fs.ErrNotExist) {
			return kept
		}
		kept = fmt.Sprintf("%s.invalido%d", path, n)
	}
}

// readSession lê o state.json. O que não serve é guardado numa cópia .invalido (a próxima gravação não pode
// apagá-lo) e o motivo volta como aviso. Só o rascunho estragado não leva o resto da sessão junto.
func (a *App) readSession() (Session, string) {
	data, err := os.ReadFile(a.statePath())
	if errors.Is(err, fs.ErrNotExist) {
		return Session{}, ""
	}
	var f stateFile
	if err == nil {
		err = json.Unmarshal(data, &f)
	}
	if err == nil && f.Version != stateVersion {
		err = fmt.Errorf("versão %d desconhecida", f.Version)
	}
	if err != nil {
		f.Session = Session{}
	} else {
		if f.Session.Draft != nil {
			macros := f.Session.Macros
			if macros == nil {
				macros = profile.Initial().Macros // o mesmo padrão do LoadSession
			}
			if err = checkProfile(*f.Session.Draft, macros); err != nil {
				f.Session.Draft = nil
			}
		}
		if err == nil {
			return f.Session, ""
		}
	}
	kept := keepCopyPath(a.statePath())
	if os.Rename(a.statePath(), kept) != nil {
		kept = a.statePath()
	}
	return f.Session, fmt.Sprintf("Não consegui carregar toda a última sessão (%v). O arquivo ficou em %s", err, kept)
}

// seed preenche pastas que ainda não existem: perfis de exemplo e a galeria com os examples/.
func (a *App) seed() error {
	if _, err := os.Stat(a.profilesDir()); errors.Is(err, fs.ErrNotExist) {
		s := profile.Initial()
		for _, p := range s.Profiles {
			if _, err := a.SaveProfile(s.Size, p, s.Macros, true); err != nil {
				return err
			}
		}
	}
	if _, err := os.Stat(a.galleryDir); errors.Is(err, fs.ErrNotExist) {
		files, err := examples.ReadDir("examples")
		if err != nil {
			return err
		}
		for _, f := range files {
			data, err := examples.ReadFile("examples/" + f.Name())
			if err != nil {
				return err
			}
			if err := writeAtomic(filepath.Join(a.galleryDir, f.Name()), data); err != nil {
				return err
			}
		}
	}
	return nil
}

// freeName devolve o próprio nome, ou "nome 2", "nome 3"… cuja pasta ainda não existe.
func (a *App) freeName(name string) string {
	base := safeFileName(name)
	if base == "" {
		base = "Perfil"
	}
	if r := []rune(base); len(r) > 50 {
		base = string(r[:50])
	}
	out := base
	for n := 2; ; n++ {
		if _, err := os.Stat(filepath.Join(a.profilesDir(), out)); errors.Is(err, fs.ErrNotExist) {
			return out
		}
		out = fmt.Sprintf("%s %d", base, n)
	}
}

// adopt acerta uma pasta copiada ou renomeada à mão: o nome do perfil passa a ser o da pasta, para que
// salvar, renomear e apagar ajam nela e não em outra.
func (a *App) adopt(folder string, p *profile.Profile) error {
	name := folder
	if safeFileName(folder) != folder {
		name = a.freeName(folder)
		if err := os.Rename(filepath.Join(a.profilesDir(), folder), filepath.Join(a.profilesDir(), name)); err != nil {
			return err
		}
	}
	p.Name = name
	data, err := json.MarshalIndent(p, "", "  ")
	if err != nil {
		return err
	}
	return writeAtomic(filepath.Join(a.profilesDir(), name, "profile.json"), data)
}

// LoadSession devolve os perfis salvos e a sessão de quando o app foi fechado.
func (a *App) LoadSession() (Boot, error) {
	if err := a.seed(); err != nil {
		return Boot{}, err
	}
	s, warning := a.readSession()
	warnings := []string{}
	if warning != "" {
		warnings = append(warnings, warning)
	}
	initial := profile.Initial()
	b := Boot{Size: s.Size, Tab: s.Tab, Macros: s.Macros, Draft: s.Draft, LiveText: s.LiveText, LiveFile: s.LiveFile, LiveName: s.LiveName}
	if keyboard.For(b.Size) == nil {
		b.Size = initial.Size
	}
	if b.Macros == nil {
		b.Macros = initial.Macros
	}
	entries, err := os.ReadDir(a.profilesDir())
	if err != nil {
		return Boot{}, err
	}
	for _, e := range entries {
		if !e.IsDir() || strings.HasPrefix(e.Name(), ".") {
			continue
		}
		path := filepath.Join(a.profilesDir(), e.Name(), "profile.json")
		var p profile.Profile
		data, err := os.ReadFile(path)
		if err == nil {
			err = json.Unmarshal(data, &p)
		}
		if err == nil {
			// Vínculo para macro que não existe mais não pode sumir com o perfil inteiro.
			for key, m := range p.Binds {
				if m < 0 || m >= len(b.Macros) {
					delete(p.Binds, key)
					warnings = append(warnings, fmt.Sprintf("Perfil %q: a tecla %s apontava para uma macro que não existe", e.Name(), key))
				}
			}
			err = checkProfile(p, b.Macros)
		}
		if errors.Is(err, profile.ErrUnknownAction) {
			// Área não decifrada do KEY_MAP: decisão do usuário (2026-12-19), o perfil é recusado e a pasta apagada.
			if rmErr := os.RemoveAll(filepath.Join(a.profilesDir(), e.Name())); rmErr != nil {
				warnings = append(warnings, fmt.Sprintf("Perfil %q recusado (%v), mas a pasta não foi apagada: %v", e.Name(), err, rmErr))
			} else {
				warnings = append(warnings, fmt.Sprintf("Perfil %q recusado e apagado (%v)", e.Name(), err))
			}
			continue
		}
		if err != nil {
			warnings = append(warnings, fmt.Sprintf("Perfil %q não carregou (%v); o arquivo continua em %s", e.Name(), err, path))
			continue
		}
		fillMaps(&p)
		if safeFileName(p.Name) != e.Name() {
			old := p.Name
			if err := a.adopt(e.Name(), &p); err != nil {
				warnings = append(warnings, fmt.Sprintf("Perfil na pasta %q não carregou: %v", e.Name(), err))
				continue
			}
			warnings = append(warnings, fmt.Sprintf("A pasta %q dizia ser %q; agora é o perfil %q", e.Name(), old, p.Name))
		}
		b.Profiles = append(b.Profiles, p)
	}
	if b.Draft != nil {
		fillMaps(b.Draft)
		if !slices.ContainsFunc(b.Profiles, func(p profile.Profile) bool { return p.Name == b.Draft.Name }) {
			// A pasta sumiu ou está estragada: o rascunho vira um perfil novo, sem passar por cima de nada.
			old := b.Draft.Name
			b.Draft.Name = a.freeName(old)
			warnings = append(warnings, fmt.Sprintf("O rascunho de %q não tinha perfil salvo; ficou em %q", old, b.Draft.Name))
			if _, err := a.SaveProfile(b.Size, *b.Draft, b.Macros, true); err != nil {
				return Boot{}, err
			}
			b.Profiles = append(b.Profiles, *b.Draft)
			b.Draft = nil
		}
	}
	for n := 1; len(b.Profiles) == 0; n++ { // a UI precisa de ao menos um perfil, sem passar por cima de um estragado
		p := initial.Profiles[0]
		p.Name = fmt.Sprintf("Perfil %d", n)
		if _, err := os.Stat(filepath.Join(a.profilesDir(), p.Name)); err == nil {
			continue
		}
		if _, err := a.SaveProfile(b.Size, p, b.Macros, true); err != nil {
			return Boot{}, err
		}
		b.Profiles = append(b.Profiles, p)
	}
	// Ordem das abas da sessão; o que não está nela (pasta copiada à mão) vai para o fim.
	pos := func(p profile.Profile) int {
		if i := slices.Index(s.Order, p.Name); i >= 0 {
			return i
		}
		if i := slices.IndexFunc(initial.Profiles, func(q profile.Profile) bool { return q.Name == p.Name }); i >= 0 && s.Order == nil {
			return i
		}
		return len(s.Order) + len(initial.Profiles)
	}
	slices.SortStableFunc(b.Profiles, func(x, y profile.Profile) int { return pos(x) - pos(y) })
	b.Warning = strings.Join(warnings, " · ")
	return b, nil
}

// GalleryItem é uma animação salva: o nome do arquivo e o texto (a UI desenha a prévia com ele).
type GalleryItem struct {
	File string `json:"file"`
	Text string `json:"text"`
}

// Gallery devolve as animações salvas, em ordem alfabética.
func (a *App) Gallery() ([]GalleryItem, error) {
	entries, err := os.ReadDir(a.galleryDir)
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return nil, err
	}
	items := []GalleryItem{}
	for _, e := range entries {
		file, ok := strings.CutSuffix(e.Name(), liveExt)
		if !ok || e.IsDir() {
			continue
		}
		data, err := os.ReadFile(filepath.Join(a.galleryDir, e.Name()))
		if err != nil {
			return nil, err
		}
		items = append(items, GalleryItem{File: file, Text: string(data)})
	}
	return items, nil
}

// LiveSave grava a animação na galeria e devolve o nome do arquivo (sem extensão). file = o arquivo aberto
// que está sendo regravado; "" = o nome vem do campo "name", e um já usado (mesmo com outra caixa) só é
// substituído com overwrite.
func (a *App) LiveSave(text, file string, overwrite bool) (string, error) {
	var mode struct {
		Format string `json:"format"`
		Name   string `json:"name"`
	}
	if err := json.Unmarshal([]byte(text), &mode); err != nil || mode.Format != "k500gui-livemode" {
		return "", errors.New("o texto não é um arquivo .k5live")
	}
	if file != "" {
		if file != filepath.Base(file) || file == ".." {
			return "", fmt.Errorf("nome de arquivo inválido %q", file)
		}
	} else {
		if file = safeFileName(mode.Name); file == "" {
			return "", errors.New(`o campo "name" precisa de ao menos uma letra ou número para virar nome de arquivo`)
		}
		items, err := a.Gallery()
		if err != nil {
			return "", err
		}
		for _, it := range items {
			if strings.EqualFold(it.File, file) {
				if !overwrite {
					return "", fmt.Errorf("já existe uma animação salva como %q", it.File)
				}
				file = it.File
				break
			}
		}
	}
	return file, writeAtomic(filepath.Join(a.galleryDir, file+liveExt), []byte(text))
}
