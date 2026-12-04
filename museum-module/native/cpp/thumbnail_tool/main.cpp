#include <opencv2/imgcodecs.hpp>
#include <opencv2/imgproc.hpp>
#include <filesystem>
#include <iostream>
#include <string>

int main(int argc, char** argv) {
    if (argc != 3) {
        std::cerr << "Usage: museum_thumbnail <input-image> <output.webp>\n";
        return 2;
    }
    const std::filesystem::path input(argv[1]), output(argv[2]);
    if (!std::filesystem::is_regular_file(input)) {
        std::cerr << "Input image does not exist\n";
        return 3;
    }
    cv::Mat image = cv::imread(input.string(), cv::IMREAD_COLOR);
    if (image.empty() || image.cols > 12000 || image.rows > 12000) {
        std::cerr << "Unsupported or oversized image\n";
        return 4;
    }
    constexpr int maxEdge = 1600;
    const double scale = std::min(1.0, static_cast<double>(maxEdge) / std::max(image.cols, image.rows));
    cv::Mat resized;
    cv::resize(image, resized, cv::Size(), scale, scale, scale < 1.0 ? cv::INTER_AREA : cv::INTER_LINEAR);
    if (!cv::imwrite(output.string(), resized, {cv::IMWRITE_WEBP_QUALITY, 82})) {
        std::cerr << "Could not write WebP output\n";
        return 5;
    }
    std::cout << resized.cols << "x" << resized.rows << "\n";
    return 0;
}
