#ifndef K500LIVE_H
#define K500LIVE_H
#include <stddef.h>
/* Núcleo (k500live.c): usado pela bandeja. */
void live_status(char *out, size_t sz);
int live_state(void);           /* 0 parado, 1 tocando, 2 erro */
const char *live_error(void);
unsigned live_frames(void);
int live_play(char *msg, size_t sz); /* 0 ok */
void live_stop(void);
void live_quit(void);
/* Bandeja (tray.c): a do núcleo só chama estas. */
int tray_start(const char *app_cmd); /* 0 ok; senão tray_error() diz o porquê (o serviço segue sem ícone) */
const char *tray_error(void);
int tray_fd(void);                   /* -1 se não há ícone */
short tray_events(void);
long long tray_wake_ns(void);        /* instante absoluto (CLOCK_MONOTONIC) em que o ícone precisa rodar, ou -1 */
void tray_process(void);
void tray_refresh(void);             /* chamar após qualquer mudança de estado: atualiza ícone, dica e menu se mudou */
void tray_stop(void);
#endif
