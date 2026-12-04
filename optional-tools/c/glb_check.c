#include <stdint.h>
#include <stdio.h>
#include <string.h>

/* Offline sanity check only. This does not fully validate GLB chunks or VRM extensions. */
int main(int argc, char **argv) {
    if (argc != 2) {
        fprintf(stderr, "Usage: glb_check <file.glb>\n");
        return 2;
    }
    FILE *file = fopen(argv[1], "rb");
    if (!file) {
        perror("Cannot open file");
        return 2;
    }
    char magic[4] = {0};
    uint32_t version = 0, declared_length = 0;
    if (fread(magic, 1, 4, file) != 4 ||
        fread(&version, sizeof(version), 1, file) != 1 ||
        fread(&declared_length, sizeof(declared_length), 1, file) != 1) {
        fclose(file);
        fprintf(stderr, "Incomplete GLB header\n");
        return 1;
    }
    if (memcmp(magic, "glTF", 4) != 0 || version != 2) {
        fclose(file);
        fprintf(stderr, "Invalid GLB header (expected glTF version 2)\n");
        return 1;
    }
    if (fseek(file, 0, SEEK_END) != 0) {
        fclose(file);
        return 1;
    }
    long actual_length = ftell(file);
    fclose(file);
    if (actual_length < 0 || (uint32_t)actual_length != declared_length) {
        fprintf(stderr, "Declared GLB length does not match file size\n");
        return 1;
    }
    printf("GLB header and file length look valid: %ld bytes\n", actual_length);
    return 0;
}
