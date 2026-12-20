/* k500live: serviço de live mode do K500-B61. Guarda na RAM os quadros de um .k5frames (pacotes de 382 bytes já prontos,
 * gerados pelo app: livemode.md › Exportação) e toca em loop pelo Feature report ID 8 (wValue 0x0308, wIndex 1).
 * Não lê JSON, não executa fórmula, não traduz cor: só toca. É o único dono do USB para o live; o app manda `stop` antes de
 * gravar um perfil. Comandos (uma linha por conexão no socket Unix, resposta de uma linha "ok ..." ou "err ..."):
 *   load CAMINHO | play | stop | status | quit
 * Uso: k500live [--socket CAMINHO] [--dry-run ARQUIVO] [--app COMANDO]   |   k500live ctl COMANDO...
 */
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/un.h>
#include <poll.h>
#include <time.h>
#include <unistd.h>
#include <libusb.h>
#include "k500live.h"

#define PKT 382
#define HDR 12
#define MAXFR 18000
#define MAXFPS 240
#define KEEPALIVE_NS 1000000000LL /* o firmware zera o live em ~4,1 s sem quadro */
#define VID 0x258a
#define PID 0x0049

static uint8_t *pk;       /* n pacotes seguidos */
static uint32_t n;
static uint32_t fps;
static int playing;
static char err[160];     /* último erro de reprodução (vazio = nenhum) */
static int64_t t0, last_send;
static uint8_t last_pkt[PKT];
static int have_last;
static uint64_t sent;
static FILE *dry;
static libusb_context *uctx;
static libusb_device_handle *dev;
static volatile sig_atomic_t quit_flag;

static int64_t now_ns(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return (int64_t)t.tv_sec * 1000000000LL + t.tv_nsec; }

/* ---- USB ---- */
static void usb_close(void) {
    if (dev) { libusb_release_interface(dev, 1); libusb_close(dev); dev = NULL; }
    if (uctx) { libusb_exit(uctx); uctx = NULL; }
}
static int usb_open(void) {
    if (dry) return 0;
    int r = libusb_init(&uctx);
    if (r) { snprintf(err, sizeof err, "libusb: %s", libusb_error_name(r)); return -1; }
    libusb_device **list; ssize_t cnt = libusb_get_device_list(uctx, &list);
    int found = 0, oerr = 0;
    for (ssize_t i = 0; i < cnt && !dev; i++) {
        struct libusb_device_descriptor d;
        if (libusb_get_device_descriptor(list[i], &d) || d.idVendor != VID || d.idProduct != PID) continue;
        found = 1; oerr = libusb_open(list[i], &dev);
        if (oerr) dev = NULL;
    }
    if (cnt >= 0) libusb_free_device_list(list, 1);
    if (!dev) {
        /* O app procura estas duas frases para decidir se oferece a regra udev: não mudar sem mudar lá (internal/livesvc). */
        if (found && oerr == LIBUSB_ERROR_ACCESS) snprintf(err, sizeof err, "sem permissão para o teclado (regra udev)");
        else if (found) snprintf(err, sizeof err, "não abriu o teclado: %s", libusb_error_name(oerr));
        else snprintf(err, sizeof err, "teclado 258a:0049 não encontrado");
        usb_close(); return -1;
    }
    libusb_set_auto_detach_kernel_driver(dev, 1);
    r = libusb_claim_interface(dev, 1);
    if (r == LIBUSB_ERROR_BUSY) snprintf(err, sizeof err, "interface 1 ocupada por outro processo (LIBUSB_ERROR_BUSY): outro programa está com o teclado aberto");
    else if (r) snprintf(err, sizeof err, "interface 1: %s", libusb_error_name(r));
    if (r) { usb_close(); return -1; }
    return 0;
}
static int usb_send(const uint8_t *p) {
    if (dry) { if (fwrite(p, 1, PKT, dry) != PKT || fflush(dry)) { snprintf(err, sizeof err, "dry-run: %s", strerror(errno)); return -1; } return 0; }
    uint8_t buf[PKT]; memcpy(buf, p, PKT);
    int r = libusb_control_transfer(dev, 0x21, 0x09, 0x0308, 1, buf, PKT, 1000);
    if (r != PKT) { snprintf(err, sizeof err, "envio USB: %s", r < 0 ? libusb_error_name(r) : "curto"); return -1; }
    return 0;
}

/* ---- reprodução ---- */
static void stop_play(void) { playing = 0; usb_close(); have_last = 0; }

static int64_t frame_at(int64_t now) { return (int64_t)((__int128)(now - t0) * fps / 1000000000LL); } /* índice absoluto */
static int64_t frame_time(int64_t k) { return t0 + (int64_t)((__int128)k * 1000000000LL / fps); }

/* Envia o quadro que deve estar na tela agora, se mudou ou se já passou o tempo de manter vivo. */
static void tick(int64_t now) {
    if (!playing) return;
    const uint8_t *p = pk + (size_t)(frame_at(now) % n) * PKT;
    if (have_last && !memcmp(p, last_pkt, PKT) && now - last_send < KEEPALIVE_NS) return;
    if (usb_send(p)) { stop_play(); return; } /* erro fica em err: aparece no status */
    memcpy(last_pkt, p, PKT); have_last = 1; last_send = now; sent++;
}

/* Quando acordar de novo: no próximo quadro diferente do atual ou no fim do prazo de manter vivo (o que vier antes). */
static int64_t next_wake(int64_t now) {
    int64_t k = frame_at(now), wake = last_send + KEEPALIVE_NS;
    const uint8_t *cur = pk + (size_t)(k % n) * PKT;
    for (uint32_t j = 1; j <= fps && j <= n; j++) {
        if (memcmp(pk + (size_t)((k + j) % n) * PKT, cur, PKT)) { int64_t w = frame_time(k + j); if (w < wake) wake = w; break; }
    }
    return wake;
}

static int load_file(const char *path, char *msg, size_t msz) {
    FILE *f = fopen(path, "rb");
    if (!f) { snprintf(msg, msz, "%.120s: %s", path, strerror(errno)); return -1; }
    fseek(f, 0, SEEK_END); long sz = ftell(f); fseek(f, 0, SEEK_SET);
    if (sz < HDR || sz > HDR + (long)MAXFR * PKT) { fclose(f); snprintf(msg, msz, "tamanho %ld inválido", sz); return -1; }
    uint8_t *buf = malloc((size_t)sz);
    if (!buf || fread(buf, 1, (size_t)sz, f) != (size_t)sz) { fclose(f); free(buf); snprintf(msg, msz, "falha ao ler"); return -1; }
    fclose(f);
    uint32_t nf = buf[8] | buf[9] << 8 | buf[10] << 16 | (uint32_t)buf[11] << 24, fp = buf[6] | buf[7] << 8;
    if (memcmp(buf, "K5FR", 4)) snprintf(msg, msz, "não é um .k5frames");
    else if (buf[4] != 1) snprintf(msg, msz, "versão %d não suportada", buf[4]);
    else if (fp < 1 || fp > MAXFPS || nf < 1 || nf > MAXFR) snprintf(msg, msz, "cabeçalho inválido (fps=%u quadros=%u)", fp, nf);
    else if ((size_t)sz != HDR + (size_t)nf * PKT) snprintf(msg, msz, "tamanho não bate com %u quadros", nf);
    else {
        for (uint32_t i = 0; i < nf; i++) if (buf[HDR + (size_t)i * PKT] != 8) { snprintf(msg, msz, "quadro %u sem o ID 8", i); free(buf); return -1; }
        free(pk); pk = malloc((size_t)nf * PKT);
        if (!pk) { n = 0; free(buf); snprintf(msg, msz, "sem memória"); return -1; }
        memcpy(pk, buf + HDR, (size_t)nf * PKT); free(buf);
        n = nf; fps = fp; have_last = 0; t0 = now_ns();
        return 0;
    }
    free(buf); return -1;
}

/* ---- comandos ---- */
void live_status(char *out, size_t sz) {
    const char *st = playing ? "playing" : err[0] ? "error" : "stopped";
    int w = snprintf(out, sz, "state=%s frames=%u fps=%u sent=%llu", st, n, fps, (unsigned long long)sent);
    if (err[0] && !playing && w > 0 && (size_t)w < sz) snprintf(out + w, sz - w, " error=%s", err);
}
int live_state(void) { return playing ? 1 : err[0] ? 2 : 0; }
const char *live_error(void) { return err; }
unsigned live_frames(void) { return n; }

int live_play(char *msg, size_t sz) {
    if (!n) { snprintf(msg, sz, "nada carregado"); return -1; }
    err[0] = 0;
    if (playing) stop_play();
    if (usb_open()) { snprintf(msg, sz, "%s", err); return -1; }
    playing = 1; have_last = 0; t0 = now_ns(); tick(t0);
    if (!playing) { snprintf(msg, sz, "%s", err); return -1; }
    return 0;
}
void live_stop(void) { err[0] = 0; stop_play(); }
void live_quit(void) { quit_flag = 1; }

static void command(char *line, char *reply, size_t rsz) {
    char msg[200];
    line[strcspn(line, "\r\n")] = 0;
    if (!strncmp(line, "load ", 5)) {
        int was = playing;
        if (load_file(line + 5, msg, sizeof msg)) snprintf(reply, rsz, "err %s", msg);
        else { if (was) { t0 = now_ns(); have_last = 0; tick(t0); } snprintf(reply, rsz, "ok %u frames fps=%u", n, fps); }
    } else if (!strcmp(line, "play")) {
        if (live_play(msg, sizeof msg)) snprintf(reply, rsz, "err %s", msg); else snprintf(reply, rsz, "ok");
    } else if (!strcmp(line, "stop")) { live_stop(); snprintf(reply, rsz, "ok");
    } else if (!strcmp(line, "status")) { char s[200]; live_status(s, sizeof s); snprintf(reply, rsz, "ok %s", s);
    } else if (!strcmp(line, "quit")) { live_quit(); snprintf(reply, rsz, "ok");
    } else snprintf(reply, rsz, "err comando desconhecido");
}

static void serve_client(int lfd) {
    int c = accept4(lfd, NULL, NULL, SOCK_CLOEXEC);
    if (c < 0) return;
    struct timeval tv = {0, 500000};
    setsockopt(c, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof tv);
    char line[4200], reply[400];
    ssize_t r = read(c, line, sizeof line - 1);
    if (r > 0) { line[r] = 0; command(line, reply, sizeof reply - 1); strcat(reply, "\n"); if (write(c, reply, strlen(reply)) < 0) {} }
    close(c);
}

/* ---- socket ---- */
static int listen_sock(const char *path) {
    struct sockaddr_un a = {.sun_family = AF_UNIX};
    if (strlen(path) >= sizeof a.sun_path) { fprintf(stderr, "caminho do socket longo demais\n"); return -1; }
    strcpy(a.sun_path, path);
    int fd = socket(AF_UNIX, SOCK_STREAM | SOCK_CLOEXEC, 0);
    if (fd < 0) { perror("socket"); return -1; }
    if (connect(fd, (struct sockaddr *)&a, sizeof a) == 0) { fprintf(stderr, "k500live já está rodando em %s\n", path); close(fd); return -2; }
    close(fd); unlink(path); /* socket de uma execução que morreu */
    fd = socket(AF_UNIX, SOCK_STREAM | SOCK_CLOEXEC, 0);
    if (bind(fd, (struct sockaddr *)&a, sizeof a) || listen(fd, 8)) { perror(path); close(fd); return -1; }
    chmod(path, 0600);
    return fd;
}

static int ctl(const char *path, int argc, char **argv) {
    struct sockaddr_un a = {.sun_family = AF_UNIX};
    strncpy(a.sun_path, path, sizeof a.sun_path - 1);
    int fd = socket(AF_UNIX, SOCK_STREAM, 0);
    if (fd < 0 || connect(fd, (struct sockaddr *)&a, sizeof a)) { fprintf(stderr, "k500live não está rodando (%s)\n", path); return 2; }
    char line[4200] = ""; for (int i = 0; i < argc; i++) { if (i) strcat(line, " "); strncat(line, argv[i], sizeof line - strlen(line) - 2); }
    strcat(line, "\n");
    if (write(fd, line, strlen(line)) < 0) return 2;
    char r[512]; ssize_t k = read(fd, r, sizeof r - 1);
    if (k <= 0) return 2;
    r[k] = 0; fputs(r, stdout);
    return strncmp(r, "ok", 2) ? 1 : 0;
}

static void on_signal(int s) { (void)s; quit_flag = 1; }

static void default_sock(char *out, size_t sz) {
    const char *d = getenv("XDG_RUNTIME_DIR");
    snprintf(out, sz, "%s/k500live.sock", d && *d ? d : "/tmp");
}

int main(int argc, char **argv) {
    char sock[200]; default_sock(sock, sizeof sock);
    const char *dryp = NULL, *app = NULL;
    int i = 1;
    for (; i < argc; i++) {
        if (!strcmp(argv[i], "--socket") && i + 1 < argc) snprintf(sock, sizeof sock, "%s", argv[++i]);
        else if (!strcmp(argv[i], "--dry-run") && i + 1 < argc) dryp = argv[++i];
        else if (!strcmp(argv[i], "--app") && i + 1 < argc) app = argv[++i];
        else break;
    }
    if (i < argc && !strcmp(argv[i], "ctl")) return ctl(sock, argc - i - 1, argv + i + 1);
    if (i < argc) { fprintf(stderr, "uso: k500live [--socket CAMINHO] [--dry-run ARQUIVO] [--app COMANDO] | ctl COMANDO...\n"); return 64; }

    signal(SIGPIPE, SIG_IGN);
    struct sigaction sa = {.sa_handler = on_signal}; sigaction(SIGINT, &sa, NULL); sigaction(SIGTERM, &sa, NULL);
    int lfd = listen_sock(sock);
    if (lfd == -2) return 3;
    if (lfd < 0) return 1;
    if (dryp && !(dry = fopen(dryp, "wb"))) { perror(dryp); return 1; }
    if (tray_start(app)) fprintf(stderr, "aviso: sem ícone na bandeja (%s)\n", tray_error());

    while (!quit_flag) {
        int64_t now = now_ns(), wake = playing ? next_wake(now) : -1;
        struct pollfd fds[2] = {{.fd = lfd, .events = POLLIN}, {.fd = tray_fd(), .events = tray_events()}};
        int64_t tw = tray_wake_ns();
        if (tw >= 0 && (wake < 0 || tw < wake)) wake = tw;
        struct timespec ts, *tp = NULL;
        if (wake >= 0) { int64_t d = wake - now; if (d < 0) d = 0; ts.tv_sec = d / 1000000000LL; ts.tv_nsec = d % 1000000000LL; tp = &ts; }
        int r = ppoll(fds, fds[1].fd >= 0 ? 2 : 1, tp, NULL);
        if (r < 0 && errno != EINTR) { perror("ppoll"); break; }
        if (r > 0 && (fds[0].revents & POLLIN)) serve_client(lfd);
        tray_process();
        tick(now_ns());
        tray_refresh();
    }
    stop_play(); tray_stop(); close(lfd); unlink(sock);
    if (dry) fclose(dry);
    return 0;
}
