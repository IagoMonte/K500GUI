#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
#include <libusb-1.0/libusb.h>


#define PACKET_SIZE 1032  /* todos os perfis validos: 1032 bytes (2064 chars hex) */

static int hex_nibble(char c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}

int main(int argc, char **argv) {
    int status;
    if (argc != 8) {
        fprintf(stderr, "Uso: %s VID PID bmRT bRqst wValue wIndex arquivo.hex\n", argv[0]);
        return 2;
    }
    libusb_device_handle *device = NULL;

    int vid = (int)strtol(argv[1],NULL,16);
    int pid = (int)strtol(argv[2],NULL,16);
    unsigned char bmRT = (unsigned char)strtol(argv[3],NULL,16);
    unsigned char bRqst = (unsigned char)strtol(argv[4],NULL,16);
    int wValue = (int)strtol(argv[5],NULL,16);
    int wIndex = (int)strtol(argv[6],NULL,16);
    int timeoutV = 1000;
    const char *filename = argv[7];

    FILE *packagefile = fopen(filename, "r");
    if (!packagefile) {
        perror("Fail open package file");
        return 1;
    }

    fseek(packagefile, 0, SEEK_END);
    long packageSize = ftell(packagefile);
    rewind(packagefile);
    if (packageSize <= 0) {
        fprintf(stderr, "Error: arquivo vazio ou ilegivel: %s\n", filename);
        fclose(packagefile);
        return 1;
    }

    char *hexStr = malloc(packageSize + 1);
    if (!hexStr){
        perror("Memory aloc Fail (packagefile Read)");
        return 1;
    }

    if (fread(hexStr,1,packageSize,packagefile) != (size_t)packageSize) {
        fprintf(stderr, "Error: leitura incompleta de %s\n", filename);
        free(hexStr);
        fclose(packagefile);
        return 1;
    }
    hexStr[packageSize] = '\0';
    fclose(packagefile);

    int dataSize = 0;
    int hi = -1;
    unsigned char *data = malloc(PACKET_SIZE);
    if(!data){
        perror("Memory aloc Fail (data)");
        free(hexStr);
        return 1;
    }
    for (long i = 0; i < packageSize; i++) {
        char c = hexStr[i];
        if (c == '\n' || c == '\r' || c == ' ' || c == '\t') continue;
        int n = hex_nibble(c);
        if (n < 0) {
            fprintf(stderr, "Error: caractere invalido 0x%02x na posicao %ld de %s\n", (unsigned char)c, i, filename);
            free(hexStr); free(data);
            return 1;
        }
        if (hi < 0) { hi = n; continue; }
        if (dataSize >= PACKET_SIZE) {
            fprintf(stderr, "Error: %s excede %d bytes\n", filename, PACKET_SIZE);
            free(hexStr); free(data);
            return 1;
        }
        data[dataSize++] = (unsigned char)((hi << 4) | n);
        hi = -1;
    }
    free(hexStr);
    if (hi >= 0) {
        fprintf(stderr, "Error: numero impar de digitos hex em %s\n", filename);
        free(data);
        return 1;
    }
    if (dataSize != PACKET_SIZE) {
        fprintf(stderr, "Error: %s tem %d bytes, esperado %d\n", filename, dataSize, PACKET_SIZE);
        free(data);
        return 1;
    }

    status = libusb_init(NULL);
    if(status != 0){
        perror("Cannot init libusb");
        free(data);
        return -status;
    }

    device = libusb_open_device_with_vid_pid(NULL, vid, pid);
    if(device==NULL){
        printf("Device open Fail\n");
        libusb_exit(NULL);
        free(data);
        return -1;
    }

    if (libusb_kernel_driver_active(device,1)==1){
        libusb_detach_kernel_driver(device,1);
    }

    status = libusb_claim_interface(device,1);
    if (status < 0){
        fprintf(stderr, "Claim Interface Fail: %s\n", libusb_error_name(status));
        libusb_release_interface(device,1);
        libusb_close(device);
        libusb_exit(NULL);
        free(data);
        return -1;
    }

    status = libusb_control_transfer(device,
        bmRT,
        bRqst,
        wValue,
        wIndex,
        data,
        dataSize,
        timeoutV
    );
    if (status < 0){
        fprintf(stderr, "Transfer Fail: %s\n", libusb_error_name(status));
        libusb_release_interface(device,1);
        libusb_close(device);
        libusb_exit(NULL);
        free(data);
        return -1;
    } else if (status != dataSize) {
        fprintf(stderr, "Transfer parcial: %d de %d bytes\n", status, dataSize);
        libusb_release_interface(device,1);
        libusb_close(device);
        libusb_exit(NULL);
        free(data);
        return -1;
    } else {
        printf("Transfer Sucess (%d Transfer Size)\n", status);
    }

    libusb_release_interface(device,1);
    libusb_close(device);
    libusb_exit(NULL);
    free(data);
    return 0;
}