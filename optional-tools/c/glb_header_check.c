/* Offline developer utility: checks the GLB container header only. */
#include <stdio.h>
#include <stdint.h>
#include <string.h>

static uint32_t read_u32_le(const unsigned char *p) {
  return (uint32_t)p[0] | ((uint32_t)p[1] << 8) | ((uint32_t)p[2] << 16) | ((uint32_t)p[3] << 24);
}
int main(int argc, char **argv) {
  if (argc != 2) { fprintf(stderr, "Usage: glb_header_check <file.glb>\n"); return 2; }
  FILE *f = fopen(argv[1], "rb");
  if (!f) { perror("open"); return 2; }
  unsigned char h[12];
  if (fread(h, 1, sizeof h, f) != sizeof h) { fprintf(stderr, "File is too short.\n"); fclose(f); return 1; }
  fclose(f);
  uint32_t version = read_u32_le(h + 4), length = read_u32_le(h + 8);
  if (memcmp(h, "glTF", 4) != 0 || version != 2 || length < 20) {
    fprintf(stderr, "Invalid GLB 2.0 header.\n"); return 1;
  }
  printf("GLB header OK: version=%u, declared_length=%u bytes\n", version, length);
  return 0;
}
