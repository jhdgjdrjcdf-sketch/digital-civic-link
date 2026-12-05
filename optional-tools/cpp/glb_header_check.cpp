// Offline developer utility: checks the GLB 2.0 header only.
#include <array>
#include <cstdint>
#include <fstream>
#include <iostream>
#include <string>

static std::uint32_t u32le(const unsigned char* p) {
  return std::uint32_t(p[0]) | (std::uint32_t(p[1]) << 8) |
         (std::uint32_t(p[2]) << 16) | (std::uint32_t(p[3]) << 24);
}
int main(int argc, char** argv) {
  if (argc != 2) { std::cerr << "Usage: glb_header_check <file.glb>\n"; return 2; }
  std::ifstream file(argv[1], std::ios::binary);
  std::array<unsigned char, 12> header{};
  if (!file.read(reinterpret_cast<char*>(header.data()), header.size())) {
    std::cerr << "Could not read a complete GLB header.\n"; return 1;
  }
  const auto version = u32le(header.data() + 4);
  const auto length = u32le(header.data() + 8);
  if (std::string(reinterpret_cast<char*>(header.data()), 4) != "glTF" || version != 2 || length < 20) {
    std::cerr << "Invalid GLB 2.0 header.\n"; return 1;
  }
  std::cout << "GLB header OK: version=" << version << ", declared_length=" << length << " bytes\n";
  return 0;
}
