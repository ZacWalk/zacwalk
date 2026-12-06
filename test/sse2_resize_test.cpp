#include "..\web\static\code\sse2-bilinear-v1.cpp"
#include <cstdio>
#include <cstdlib>
#include <vector>

static unsigned int checks = 0;

static void check(bool passed, const char* message)
{
    ++checks;
    if (!passed)
    {
        std::fprintf(stderr, "FAIL: %s (check %u)\n", message, checks);
        std::exit(1);
    }
}

static Pixel scalar_blend(Pixel left, Pixel right, unsigned int weight)
{
    Pixel result = 0;
    for (unsigned int shift = 0; shift < 32; shift += 8)
    {
        const unsigned int a = (left >> shift) & 255;
        const unsigned int b = (right >> shift) & 255;
        result |= ((a * (256 - weight) + b * weight + 128) / 256) << shift;
    }
    return result;
}

static Pixel scalar_sample(
    const Pixel* source, int width, int height, int stride,
    int x, int y, int target_width, int target_height)
{
    double fx = (x + 0.5) * width / target_width - 0.5;
    double fy = (y + 0.5) * height / target_height - 0.5;
    if (fx < 0) fx = 0;
    if (fy < 0) fy = 0;
    if (fx > width - 1) fx = width - 1;
    if (fy > height - 1) fy = height - 1;
    const int x0 = static_cast<int>(fx);
    const int y0 = static_cast<int>(fy);
    const int x1 = x0 + (x0 + 1 < width ? 1 : 0);
    const int y1 = y0 + (y0 + 1 < height ? 1 : 0);
    const unsigned int wx = static_cast<unsigned int>((fx - x0) * 256 + 0.5);
    const unsigned int wy = static_cast<unsigned int>((fy - y0) * 256 + 0.5);
    return scalar_blend(
        scalar_blend(source[y0 * stride + x0], source[y0 * stride + x1], wx),
        scalar_blend(source[y1 * stride + x0], source[y1 * stride + x1], wx),
        wy);
}

int main()
{
    check(IsProcessorFeaturePresent(PF_XMMI64_INSTRUCTIONS_AVAILABLE) != 0,
          "The test machine must support SSE2");
    Pixel random = 0x12345678;
    for (unsigned int trial = 0; trial < 1000; ++trial)
    {
        random = random * 1664525u + 1013904223u;
        const Pixel left = trial == 0 ? 0xffffffffu : random;
        random = random * 1664525u + 1013904223u;
        const Pixel right = trial == 0 ? 0xffffffffu : random;
        for (unsigned int weight = 0; weight <= 256; ++weight)
            check(blend_bgra_sse2(left, right, weight) ==
                      scalar_blend(left, right, weight),
                  "SSE2 interpolation must match scalar arithmetic");
    }

    const Pixel corners[] = {0xff000000, 0xff404040, 0xff808080, 0xffc0c0c0};
    Pixel enlarged[9];
    check(resize_bgra_sse2(corners, 2, 2, 2, enlarged, 3, 3, 3) != FALSE,
          "The corner test resize must succeed");
    check(enlarged[0] == corners[0] && enlarged[2] == corners[1] &&
              enlarged[6] == corners[2] && enlarged[8] == corners[3],
          "Zooming must clamp edges to the corner pixels");
    check(enlarged[4] == 0xff606060, "The centre must average four corners");

    for (int height = 1; height <= 7; ++height)
        for (int width = 1; width <= 7; ++width)
            for (int target_height = 1; target_height <= 9; target_height += 2)
                for (int target_width = 1; target_width <= 9; target_width += 2)
                {
                    const int stride = width + 3;
                    const int target_stride = target_width + 3;
                    std::vector<Pixel> input(stride * height + 1, 0xdeadbeef);
                    std::vector<Pixel> output(target_stride * target_height + 1,
                                              0xdeadbeef);
                    Pixel* source = &input[1];
                    Pixel* target = &output[1];
                    for (int y = 0; y < height; ++y)
                        for (int x = 0; x < width; ++x)
                        {
                            random = random * 1664525u + 1013904223u;
                            source[y * stride + x] = random;
                        }
                    check(resize_bgra_sse2(source, width, height, stride,
                                          target, target_width, target_height,
                                          target_stride) != FALSE,
                          "Valid image dimensions must succeed");
                    check(output[0] == 0xdeadbeef, "The leading guard must survive");
                    for (int y = 0; y < target_height; ++y)
                        for (int x = 0; x < target_stride; ++x)
                            check(target[y * target_stride + x] ==
                                      (x < target_width
                                           ? scalar_sample(source, width, height,
                                                           stride, x, y,
                                                           target_width, target_height)
                                           : 0xdeadbeef),
                                  "Resize must match the reference and preserve padding");
                }

    check(!resize_bgra_sse2(corners, 2, 2, 1, enlarged, 3, 3, 3) &&
              GetLastError() == ERROR_INVALID_PARAMETER,
          "Invalid strides must be reported");
    std::printf("PASS: %u checks, including 257000 SSE2 blends and 1225 resizes\n",
                checks);
}
