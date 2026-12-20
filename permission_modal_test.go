package main

import (
	"testing"
	"time"
)

func promptForTest() permissionPrompt {
	return permissionPrompt{Title: "t", Message: "m", Rule: "r", Buttons: []string{choicePermanent, choiceTemporary, choiceCancel}}
}

// O modal é do frontend: o Go emite o evento com o prompt e espera a resposta do botão.
func TestAskModalEmiteEEsperaARespostaDaUI(t *testing.T) {
	a := testApp(t)
	got := make(chan permissionPrompt, 1)
	a.emit = func(ev string, data any) {
		if ev == "permission:ask" {
			got <- data.(permissionPrompt)
		}
	}
	res := make(chan string, 1)
	go func() { c, _ := a.askModal(promptForTest()); res <- c }()
	p := <-got
	if len(p.Buttons) != 3 || p.Rule != "r" {
		t.Fatalf("payload: %+v", p)
	}
	a.AnswerPermission(choiceTemporary)
	select {
	case c := <-res:
		if c != choiceTemporary {
			t.Fatalf("queria %q, veio %q", choiceTemporary, c)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("askModal não destravou com a resposta")
	}
}

// O que vem do JS não é confiável: uma "escolha" que não é botão do modal não pode instalar nada.
func TestAnswerPermissionForaDosBotoesViraCancelar(t *testing.T) {
	a := testApp(t)
	ready := make(chan struct{}, 1)
	a.emit = func(string, any) { ready <- struct{}{} }
	res := make(chan string, 1)
	go func() { c, _ := a.askModal(promptForTest()); res <- c }()
	<-ready
	a.AnswerPermission("rm -rf /")
	if c := <-res; c != choiceCancel {
		t.Fatalf("queria Cancelar, veio %q", c)
	}
}

func TestAnswerPermissionSemPerguntaNaoFazNada(t *testing.T) {
	testApp(t).AnswerPermission(choicePermanent) // não pode travar nem entrar em pânico
}
