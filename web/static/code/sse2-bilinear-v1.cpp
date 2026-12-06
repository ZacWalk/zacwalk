#if !defined(_MSC_VER) || !defined(_M_IX86)
#error Build this example with the 32-bit MSVC compiler.
#endif

#include <windows.h>
#include <stdlib.h>

typedef unsigned int Pixel;

// Each pixel is four bytes in memory: B, G, R, A.
// weight is the contribution of right, in the range 0..256.
static Pixel blend_bgra_sse2(Pixel left, Pixel right, unsigned int weight)
{
    const unsigned int inverse = 256 - weight;
    Pixel result;

    __asm
    {
        pxor      xmm7, xmm7
        movd      xmm0, left
        movd      xmm1, right
        punpcklbw xmm0, xmm7
        punpcklbw xmm1, xmm7

        movd      xmm2, weight
        movd      xmm3, inverse
        pshuflw   xmm2, xmm2, 0
        pshuflw   xmm3, xmm3, 0
        pmullw    xmm0, xmm3
        pmullw    xmm1, xmm2
        paddw     xmm0, xmm1

        pcmpeqw   xmm4, xmm4
        psrlw     xmm4, 15
        psllw     xmm4, 7
        paddw     xmm0, xmm4
        psrlw     xmm0, 8
        packuswb  xmm0, xmm7
        movd      result, xmm0
    }

    return result;
}

struct AxisSample
{
    int first;
    int second;
    unsigned int weight;
};

static void make_axis(AxisSample* samples, int source_size, int target_size)
{
    for (int i = 0; i < target_size; ++i)
    {
        double position =
            ((double)i + 0.5) * source_size / target_size - 0.5;
        if (position < 0.0)
            position = 0.0;
        if (position > source_size - 1)
            position = source_size - 1;

        AxisSample& sample = samples[i];
        sample.first = (int)position;
        sample.second = sample.first + 1;
        if (sample.second >= source_size)
            sample.second = sample.first;
        sample.weight = (unsigned int)((position - sample.first) * 256.0 + 0.5);
    }
}

// Top-down images, positive strides in PIXELS, not bytes.
// Source and destination buffers must not overlap.
BOOL resize_bgra_sse2(
    const Pixel* source, int source_width, int source_height, int source_stride,
    Pixel* target, int target_width, int target_height, int target_stride)
{
    if (!source || !target ||
        source_width <= 0 || source_height <= 0 ||
        target_width <= 0 || target_height <= 0 ||
        source_stride < source_width || target_stride < target_width ||
        (size_t)target_width > (size_t)-1 / sizeof(AxisSample) ||
        (size_t)target_height > (size_t)-1 / sizeof(AxisSample))
    {
        SetLastError(ERROR_INVALID_PARAMETER);
        return FALSE;
    }
    if (!IsProcessorFeaturePresent(PF_XMMI64_INSTRUCTIONS_AVAILABLE))
    {
        SetLastError(ERROR_NOT_SUPPORTED);
        return FALSE;
    }

    AxisSample* xs = (AxisSample*)malloc((size_t)target_width * sizeof(AxisSample));
    AxisSample* ys = (AxisSample*)malloc((size_t)target_height * sizeof(AxisSample));
    if (!xs || !ys)
    {
        free(xs);
        free(ys);
        SetLastError(ERROR_NOT_ENOUGH_MEMORY);
        return FALSE;
    }

    make_axis(xs, source_width, target_width);
    make_axis(ys, source_height, target_height);
    for (int y = 0; y < target_height; ++y)
    {
        const AxisSample& sy = ys[y];
        const Pixel* row0 =
            source + (size_t)sy.first * source_stride;
        const Pixel* row1 =
            source + (size_t)sy.second * source_stride;
        Pixel* output =
            target + (size_t)y * target_stride;

        for (int x = 0; x < target_width; ++x)
        {
            const AxisSample& sx = xs[x];
            const Pixel top = blend_bgra_sse2(
                row0[sx.first], row0[sx.second], sx.weight);
            const Pixel bottom = blend_bgra_sse2(
                row1[sx.first], row1[sx.second], sx.weight);
            output[x] = blend_bgra_sse2(top, bottom, sy.weight);
        }
    }
    free(xs);
    free(ys);
    return TRUE;
}
