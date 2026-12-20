/* Bandeja do k500live: StatusNotifierItem + dbusmenu mínimo, direto no sd-bus (sem GTK/Qt). Funciona em qualquer host de SNI:
 * Quickshell, waybar, KDE, GNOME com a extensão AppIndicator. Clique = tocar/parar; clique do meio = abrir o app; o menu
 * (botão direito) tem Tocar/Parar, Abrir e Sair. Sem barramento de sessão o serviço segue sem ícone (tray_start devolve 1). */
#define _GNU_SOURCE
#include <errno.h>
#include <math.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>
#include <unistd.h>
#include <systemd/sd-bus.h>
#include "k500live.h"

#define SNI "org.kde.StatusNotifierItem"
#define MENU "com.canonical.dbusmenu"
#define ICON 22

static sd_bus *bus;
static char busname[96];
static char *app_cmd;
static char errmsg[160] = "";
static char note[200] = "";     /* aviso passageiro do último clique (ex.: nada carregado) */
static int last_state = -1;
static unsigned menu_rev = 1;
enum { ID_TOGGLE = 1, ID_OPEN = 2, ID_QUIT = 3 };

const char *tray_error(void) { return errmsg; }
int tray_fd(void) { return bus ? sd_bus_get_fd(bus) : -1; }
short tray_events(void) { return bus ? (short)sd_bus_get_events(bus) : 0; }
long long tray_wake_ns(void) {
    uint64_t usec;
    if (!bus || sd_bus_get_timeout(bus, &usec) <= 0) return -1;
    return usec == UINT64_MAX ? -1 : (long long)usec * 1000;
}

/* ---- ícone: bolinha 22x22 colorida pelo estado (cinza parado, verde tocando, vermelho erro) ---- */
static void icon_pixels(uint8_t *px) {
    static const uint8_t col[3][3] = {{0x8e, 0x8e, 0x93}, {0x34, 0xc7, 0x59}, {0xff, 0x45, 0x3a}};
    const uint8_t *c = col[live_state()];
    for (int y = 0; y < ICON; y++) for (int x = 0; x < ICON; x++) {
        double d = hypot(x + 0.5 - ICON / 2.0, y + 0.5 - ICON / 2.0), a = 9.5 - d;
        a = a < 0 ? 0 : a > 1 ? 1 : a;
        uint8_t *p = px + 4 * (y * ICON + x);
        p[0] = (uint8_t)(a * 255); p[1] = c[0]; p[2] = c[1]; p[3] = c[2]; /* ARGB, ordem de rede */
    }
}

static void describe(char *out, size_t sz) {
    int st = live_state();
    if (note[0]) snprintf(out, sz, "%s", note);
    else if (st == 1) snprintf(out, sz, "Tocando (%u quadros)", live_frames());
    else if (st == 2) snprintf(out, sz, "Erro: %s", live_error());
    else snprintf(out, sz, live_frames() ? "Parado (%u quadros carregados)" : "Parado (nada carregado)", live_frames());
}

static int prop_get(sd_bus *b, const char *path, const char *iface, const char *prop, sd_bus_message *r, void *ud, sd_bus_error *e) {
    (void)b; (void)path; (void)iface; (void)ud; (void)e;
    if (!strcmp(prop, "Category")) return sd_bus_message_append(r, "s", "ApplicationStatus");
    if (!strcmp(prop, "Id")) return sd_bus_message_append(r, "s", "k500live");
    if (!strcmp(prop, "Title")) return sd_bus_message_append(r, "s", "K500 Live");
    if (!strcmp(prop, "Status")) return sd_bus_message_append(r, "s", "Active");
    if (!strcmp(prop, "WindowId")) return sd_bus_message_append(r, "u", 0);
    if (!strcmp(prop, "ItemIsMenu")) return sd_bus_message_append(r, "b", 0);
    if (!strcmp(prop, "Menu")) return sd_bus_message_append(r, "o", "/MenuBar");
    if (!strcmp(prop, "IconName") || !strcmp(prop, "OverlayIconName") || !strcmp(prop, "AttentionIconName")) return sd_bus_message_append(r, "s", "");
    if (!strcmp(prop, "IconPixmap") || !strcmp(prop, "OverlayIconPixmap") || !strcmp(prop, "AttentionIconPixmap")) {
        int rc = sd_bus_message_open_container(r, 'a', "(iiay)");
        if (rc >= 0 && !strcmp(prop, "IconPixmap")) {
            uint8_t px[ICON * ICON * 4]; icon_pixels(px);
            sd_bus_message_open_container(r, 'r', "iiay");
            sd_bus_message_append(r, "ii", ICON, ICON);
            sd_bus_message_append_array(r, 'y', px, sizeof px);
            sd_bus_message_close_container(r);
        }
        return sd_bus_message_close_container(r);
    }
    if (!strcmp(prop, "ToolTip")) {
        char d[200]; describe(d, sizeof d);
        sd_bus_message_open_container(r, 'r', "sa(iiay)ss");
        sd_bus_message_append(r, "s", "");
        sd_bus_message_open_container(r, 'a', "(iiay)"); sd_bus_message_close_container(r);
        sd_bus_message_append(r, "ss", "K500 Live", d);
        return sd_bus_message_close_container(r);
    }
    return -ENOENT;
}

/* ---- ações ---- */
static void open_app(void) {
    if (!app_cmd) { snprintf(note, sizeof note, "Abrir: o serviço não sabe onde está o app (--app)"); return; }
    pid_t p = fork();
    if (p == 0) {
        setsid();
        if (fork() == 0) { execl("/bin/sh", "sh", "-c", app_cmd, (char *)NULL); _exit(127); }
        _exit(0);
    }
    if (p > 0) waitpid(p, NULL, 0); /* o neto fica órfão: sem zumbi */
}
static void toggle(void) {
    note[0] = 0;
    if (live_state() == 1) live_stop();
    else { char m[160]; if (live_play(m, sizeof m)) snprintf(note, sizeof note, "%s", m); }
}
static void do_item(int id) {
    if (id == ID_TOGGLE) toggle();
    else if (id == ID_OPEN) open_app();
    else if (id == ID_QUIT) live_quit();
}
static int m_activate(sd_bus_message *m, void *ud, sd_bus_error *e) { (void)ud; (void)e; toggle(); return sd_bus_reply_method_return(m, NULL); }
static int m_second(sd_bus_message *m, void *ud, sd_bus_error *e) { (void)ud; (void)e; open_app(); return sd_bus_reply_method_return(m, NULL); }
static int m_noop(sd_bus_message *m, void *ud, sd_bus_error *e) { (void)ud; (void)e; return sd_bus_reply_method_return(m, NULL); }

static const sd_bus_vtable sni_vt[] = {
    SD_BUS_VTABLE_START(0),
    SD_BUS_PROPERTY("Category", "s", prop_get, 0, 0), SD_BUS_PROPERTY("Id", "s", prop_get, 0, 0),
    SD_BUS_PROPERTY("Title", "s", prop_get, 0, 0), SD_BUS_PROPERTY("Status", "s", prop_get, 0, 0),
    SD_BUS_PROPERTY("WindowId", "u", prop_get, 0, 0), SD_BUS_PROPERTY("ItemIsMenu", "b", prop_get, 0, 0),
    SD_BUS_PROPERTY("Menu", "o", prop_get, 0, 0), SD_BUS_PROPERTY("IconName", "s", prop_get, 0, 0),
    SD_BUS_PROPERTY("IconPixmap", "a(iiay)", prop_get, 0, 0), SD_BUS_PROPERTY("OverlayIconName", "s", prop_get, 0, 0),
    SD_BUS_PROPERTY("OverlayIconPixmap", "a(iiay)", prop_get, 0, 0), SD_BUS_PROPERTY("AttentionIconName", "s", prop_get, 0, 0),
    SD_BUS_PROPERTY("AttentionIconPixmap", "a(iiay)", prop_get, 0, 0), SD_BUS_PROPERTY("ToolTip", "(sa(iiay)ss)", prop_get, 0, 0),
    SD_BUS_METHOD("Activate", "ii", "", m_activate, SD_BUS_VTABLE_UNPRIVILEGED),
    SD_BUS_METHOD("SecondaryActivate", "ii", "", m_second, SD_BUS_VTABLE_UNPRIVILEGED),
    SD_BUS_METHOD("ContextMenu", "ii", "", m_noop, SD_BUS_VTABLE_UNPRIVILEGED),
    SD_BUS_METHOD("Scroll", "is", "", m_noop, SD_BUS_VTABLE_UNPRIVILEGED),
    SD_BUS_SIGNAL("NewIcon", "", 0), SD_BUS_SIGNAL("NewStatus", "s", 0), SD_BUS_SIGNAL("NewToolTip", "", 0),
    SD_BUS_VTABLE_END};

/* ---- dbusmenu ---- */
static const char *item_label(int id) {
    if (id == ID_TOGGLE) return live_state() == 1 ? "Parar" : "Tocar";
    if (id == ID_OPEN) return "Abrir K500GUI";
    return "Sair";
}
static int item_exists(int id) { return id >= 0 && id <= ID_QUIT && (id != ID_OPEN || app_cmd); }

static int append_item(sd_bus_message *m, int id, int with_children) {
    sd_bus_message_open_container(m, 'r', "ia{sv}av");
    sd_bus_message_append(m, "i", id);
    sd_bus_message_open_container(m, 'a', "{sv}");
    if (id == 0) sd_bus_message_append(m, "{sv}", "children-display", "s", "submenu");
    else sd_bus_message_append(m, "{sv}", "label", "s", item_label(id));
    sd_bus_message_close_container(m);
    sd_bus_message_open_container(m, 'a', "v");
    if (id == 0 && with_children)
        for (int c = ID_TOGGLE; c <= ID_QUIT; c++) if (item_exists(c)) {
            sd_bus_message_open_container(m, 'v', "(ia{sv}av)");
            append_item(m, c, 0);
            sd_bus_message_close_container(m);
        }
    sd_bus_message_close_container(m);
    return sd_bus_message_close_container(m);
}
static int m_layout(sd_bus_message *m, void *ud, sd_bus_error *e) {
    (void)ud; int parent, depth; (void)depth;
    if (sd_bus_message_read(m, "ii", &parent, &depth) < 0 || !item_exists(parent)) return sd_bus_error_set(e, SD_BUS_ERROR_INVALID_ARGS, "item inexistente");
    sd_bus_message *r; sd_bus_message_new_method_return(m, &r);
    sd_bus_message_append(r, "u", menu_rev);
    append_item(r, parent, 1);
    int rc = sd_bus_send(NULL, r, NULL); sd_bus_message_unref(r);
    return rc;
}
static int m_group(sd_bus_message *m, void *ud, sd_bus_error *e) {
    (void)ud; (void)e;
    sd_bus_message *r; sd_bus_message_new_method_return(m, &r);
    sd_bus_message_open_container(r, 'a', "(ia{sv})");
    for (int id = ID_TOGGLE; id <= ID_QUIT; id++) if (item_exists(id)) {
        sd_bus_message_open_container(r, 'r', "ia{sv}");
        sd_bus_message_append(r, "i", id);
        sd_bus_message_open_container(r, 'a', "{sv}");
        sd_bus_message_append(r, "{sv}", "label", "s", item_label(id));
        sd_bus_message_close_container(r);
        sd_bus_message_close_container(r);
    }
    sd_bus_message_close_container(r);
    int rc = sd_bus_send(NULL, r, NULL); sd_bus_message_unref(r);
    return rc;
}
static int m_event(sd_bus_message *m, void *ud, sd_bus_error *e) {
    (void)ud; (void)e; int id; const char *type; uint32_t ts;
    if (sd_bus_message_read(m, "is", &id, &type) < 0 || sd_bus_message_skip(m, "v") < 0 || sd_bus_message_read(m, "u", &ts) < 0) return -EINVAL;
    if (!strcmp(type, "clicked") && item_exists(id)) do_item(id);
    return sd_bus_reply_method_return(m, NULL);
}
static int m_event_group(sd_bus_message *m, void *ud, sd_bus_error *e) {
    (void)ud; (void)e; int id; const char *type; uint32_t ts;
    sd_bus_message_enter_container(m, 'a', "(isvu)");
    while (sd_bus_message_enter_container(m, 'r', "isvu") > 0) {
        if (sd_bus_message_read(m, "is", &id, &type) < 0 || sd_bus_message_skip(m, "v") < 0 || sd_bus_message_read(m, "u", &ts) < 0) return -EINVAL;
        if (!strcmp(type, "clicked") && item_exists(id)) do_item(id);
        sd_bus_message_exit_container(m);
    }
    sd_bus_message_exit_container(m);
    return sd_bus_reply_method_return(m, "ai", 0);
}
static int m_about(sd_bus_message *m, void *ud, sd_bus_error *e) { (void)ud; (void)e; return sd_bus_reply_method_return(m, "b", 0); }
static int m_about_group(sd_bus_message *m, void *ud, sd_bus_error *e) { (void)ud; (void)e; return sd_bus_reply_method_return(m, "aiai", 0, 0); }
static int m_get_prop(sd_bus_message *m, void *ud, sd_bus_error *e) {
    (void)ud; int id; const char *name;
    if (sd_bus_message_read(m, "is", &id, &name) < 0 || !item_exists(id) || strcmp(name, "label")) return sd_bus_error_set(e, SD_BUS_ERROR_INVALID_ARGS, "propriedade desconhecida");
    return sd_bus_reply_method_return(m, "v", "s", item_label(id));
}
static int menu_prop(sd_bus *b, const char *path, const char *iface, const char *prop, sd_bus_message *r, void *ud, sd_bus_error *e) {
    (void)b; (void)path; (void)iface; (void)ud; (void)e;
    if (!strcmp(prop, "Version")) return sd_bus_message_append(r, "u", 3);
    if (!strcmp(prop, "TextDirection")) return sd_bus_message_append(r, "s", "ltr");
    if (!strcmp(prop, "Status")) return sd_bus_message_append(r, "s", "normal");
    return sd_bus_message_append(r, "as", 0);
}
static const sd_bus_vtable menu_vt[] = {
    SD_BUS_VTABLE_START(0),
    SD_BUS_PROPERTY("Version", "u", menu_prop, 0, 0), SD_BUS_PROPERTY("TextDirection", "s", menu_prop, 0, 0),
    SD_BUS_PROPERTY("Status", "s", menu_prop, 0, 0), SD_BUS_PROPERTY("IconThemePath", "as", menu_prop, 0, 0),
    SD_BUS_METHOD("GetLayout", "iias", "u(ia{sv}av)", m_layout, SD_BUS_VTABLE_UNPRIVILEGED),
    SD_BUS_METHOD("GetGroupProperties", "aias", "a(ia{sv})", m_group, SD_BUS_VTABLE_UNPRIVILEGED),
    SD_BUS_METHOD("GetProperty", "is", "v", m_get_prop, SD_BUS_VTABLE_UNPRIVILEGED),
    SD_BUS_METHOD("Event", "isvu", "", m_event, SD_BUS_VTABLE_UNPRIVILEGED),
    SD_BUS_METHOD("EventGroup", "a(isvu)", "ai", m_event_group, SD_BUS_VTABLE_UNPRIVILEGED),
    SD_BUS_METHOD("AboutToShow", "i", "b", m_about, SD_BUS_VTABLE_UNPRIVILEGED),
    SD_BUS_METHOD("AboutToShowGroup", "ai", "aiai", m_about_group, SD_BUS_VTABLE_UNPRIVILEGED),
    SD_BUS_SIGNAL("ItemsPropertiesUpdated", "a(ia{sv})a(ias)", 0), SD_BUS_SIGNAL("LayoutUpdated", "ui", 0),
    SD_BUS_SIGNAL("ItemActivationRequested", "iu", 0),
    SD_BUS_VTABLE_END};

/* ---- registro no host de SNI (Quickshell, waybar...) ---- */
static void register_item(void) {
    sd_bus_call_method_async(bus, NULL, "org.kde.StatusNotifierWatcher", "/StatusNotifierWatcher", "org.kde.StatusNotifierWatcher",
                             "RegisterStatusNotifierItem", NULL, NULL, "s", busname);
}
static int on_watcher(sd_bus_message *m, void *ud, sd_bus_error *e) { /* o host (re)apareceu: registra de novo */
    (void)ud; (void)e; const char *name, *old, *new_;
    if (sd_bus_message_read(m, "sss", &name, &old, &new_) >= 0 && new_ && *new_) register_item();
    return 0;
}

int tray_start(const char *cmd) {
    int r = sd_bus_open_user(&bus);
    if (r < 0) { snprintf(errmsg, sizeof errmsg, "sem barramento de sessão: %s", strerror(-r)); bus = NULL; return 1; }
    app_cmd = cmd ? strdup(cmd) : NULL;
    snprintf(busname, sizeof busname, SNI "-%d-1", (int)getpid());
    if ((r = sd_bus_add_object_vtable(bus, NULL, "/StatusNotifierItem", SNI, sni_vt, NULL)) < 0 ||
        (r = sd_bus_add_object_vtable(bus, NULL, "/MenuBar", MENU, menu_vt, NULL)) < 0 ||
        (r = sd_bus_request_name(bus, busname, 0)) < 0 ||
        (r = sd_bus_add_match(bus, NULL, "type='signal',sender='org.freedesktop.DBus',interface='org.freedesktop.DBus',member='NameOwnerChanged',arg0='org.kde.StatusNotifierWatcher'", on_watcher, NULL)) < 0) {
        snprintf(errmsg, sizeof errmsg, "sd-bus: %s", strerror(-r)); sd_bus_flush_close_unref(bus); bus = NULL; return 1;
    }
    register_item();
    last_state = live_state();
    return 0;
}

void tray_process(void) {
    if (!bus) return;
    int r;
    while ((r = sd_bus_process(bus, NULL)) > 0) {}
    if (r < 0) { snprintf(errmsg, sizeof errmsg, "barramento caiu: %s", strerror(-r)); sd_bus_flush_close_unref(bus); bus = NULL; }
}

void tray_refresh(void) {
    if (!bus) return;
    int st = live_state();
    if (st == last_state) return;
    last_state = st; note[0] = 0; menu_rev++;
    sd_bus_emit_signal(bus, "/StatusNotifierItem", SNI, "NewIcon", "");
    sd_bus_emit_signal(bus, "/StatusNotifierItem", SNI, "NewToolTip", "");
    sd_bus_emit_signal(bus, "/MenuBar", MENU, "LayoutUpdated", "ui", menu_rev, 0);
}

void tray_stop(void) { if (bus) { sd_bus_flush_close_unref(bus); bus = NULL; } free(app_cmd); app_cmd = NULL; }
