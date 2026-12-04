#include <cstdint>
#include <fstream>
#include <iostream>
#include <string>

// Offline sanity check only. This does not fully validate GLB chunks or VRM extensions.
int main(int argc, char** argv) {
    if (argc != 2) {
        std::cerr << "Usage: glb_check <file.glb>\n";
        return 2;
    }
    std::ifstream file(argv[1], std::ios::binary);
    if (!file) {
        std::cerr << "Cannot open file\n";
        return 2;
    }
    char magic[4]{};
    std::uint32_t version = 0, declaredLength = 0;
    file.read(magic, 4);
    file.read(reinterpret_cast<char*>(&version), sizeof(version));
    file.read(reinterpret_cast<char*>(&declaredLength), sizeof(declaredLength));
    if (!file || std::string(magic, 4) != "glTF" || version != 2) {
        std::cerr << "Invalid GLB header (expected glTF version 2)\n";
        return 1;
    }
    file.seekg(0, std::ios::end);
    const auto actualLength = static_cast<std::uint64_t>(file.tellg());
    if (actualLength != declaredLength) {
        std::cerr << "Declared GLB length does not match file size\n";
        return 1;
    }
    std::cout << "GLB header and file length look valid: " << actualLength << " bytes\n";
    return 0;
}
