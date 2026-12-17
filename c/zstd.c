/*
 * zstd for sediment's blocks. The library does the work; this file only adds
 * what a server reading its own (or a damaged) archive needs on top: the
 * caller names the most it will take, and nothing the frame claims about its
 * own size is believed past that.
 */

#include <stdint.h>
#include <zstd.h>
// older zstd.h (1.4, Ubuntu 22.04) leaves ZSTD_getErrorCode and its codes to this header
#include <zstd_errors.h>

/*
 * The most bytes compressing n bytes can produce.
 */
uint64_t sed_zstd_bound(uint64_t n)
{
    return (uint64_t)ZSTD_compressBound((size_t)n);
}

/*
 * Contexts zstd keeps its tables and buffers in, so a thread that compresses
 * or decompresses block after block allocates them once. NULL when there is
 * no memory; every function below then works without one.
 */
ZSTD_CCtx *sed_zstd_cctx_new(void)
{
    return ZSTD_createCCtx();
}

void sed_zstd_cctx_free(ZSTD_CCtx *ctx)
{
    ZSTD_freeCCtx(ctx);
}

ZSTD_DCtx *sed_zstd_dctx_new(void)
{
    return ZSTD_createDCtx();
}

void sed_zstd_dctx_free(ZSTD_DCtx *ctx)
{
    ZSTD_freeDCtx(ctx);
}

/*
 * Compresses `in` into `out` (room for `cap` bytes) at `level`, in `ctx` when
 * there is one. Returns the compressed size, or -1 when zstd refuses (cap too
 * small, bad level). A context gives the same bytes as none.
 */
int64_t sed_zstd_compress(ZSTD_CCtx *ctx, const uint8_t *in, uint64_t n, uint8_t *out, uint64_t cap, int32_t level)
{
    size_t r = ctx != NULL
        ? ZSTD_compressCCtx(ctx, out, (size_t)cap, in, (size_t)n, level)
        : ZSTD_compress(out, (size_t)cap, in, (size_t)n, level);

    if (ZSTD_isError(r)) {
        return -1;
    }

    return (int64_t)r;
}

/*
 * The size a frame says it decompresses to: -1 when the frame does not say,
 * -2 when `in` is not a zstd frame.
 */
int64_t sed_zstd_frame_size(const uint8_t *in, uint64_t n)
{
    unsigned long long s = ZSTD_getFrameContentSize(in, (size_t)n);

    if (s == ZSTD_CONTENTSIZE_UNKNOWN) {
        return -1;
    }

    if (s == ZSTD_CONTENTSIZE_ERROR) {
        return -2;
    }

    return (int64_t)s;
}

/*
 * Decompresses `in` into `out` (room for `cap` bytes), in `ctx` when there is
 * one. Returns the size, or:
 *   -1 when the data is not a valid zstd frame,
 *   -2 when it would decompress to more than `cap` bytes.
 */
int64_t sed_zstd_decompress(ZSTD_DCtx *ctx, const uint8_t *in, uint64_t n, uint8_t *out, uint64_t cap)
{
    size_t r = ctx != NULL
        ? ZSTD_decompressDCtx(ctx, out, (size_t)cap, in, (size_t)n)
        : ZSTD_decompress(out, (size_t)cap, in, (size_t)n);

    if (ZSTD_isError(r)) {
        if (ZSTD_getErrorCode(r) == ZSTD_error_dstSize_tooSmall) {
            return -2;
        }

        return -1;
    }

    return (int64_t)r;
}

int32_t sed_zstd_max_level(void)
{
    return ZSTD_maxCLevel();
}
