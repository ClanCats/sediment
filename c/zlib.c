/*
 * gzip for request bodies. Producers may send `Content-Encoding: gzip`; the
 * caller names the most it will take, so a small hostile body can never
 * become a large buffer.
 */

#include <stdint.h>
#include <string.h>
#include <zlib.h>

/*
 * Inflates the gzip (or zlib) stream `in` into `out` (room for `cap` bytes).
 * Returns the size, or:
 *   -1 when `in` is not a whole valid stream,
 *   -2 when it inflates to more than `cap` bytes.
 */
int64_t sed_gzip_inflate(const uint8_t *in, uint64_t n, uint8_t *out, uint64_t cap)
{
    z_stream s;
    int r;

    memset(&s, 0, sizeof s);
    /* 15 + 32: the largest window, gzip or zlib header told apart on its own */
    if (inflateInit2(&s, 15 + 32) != Z_OK) {
        return -1;
    }

    s.next_in = (Bytef *)in;
    s.avail_in = (uInt)n;
    s.next_out = out;
    s.avail_out = (uInt)cap;

    r = inflate(&s, Z_FINISH);
    uint64_t got = (uint64_t)s.total_out;
    inflateEnd(&s);

    if (r == Z_STREAM_END) {
        return (int64_t)got;
    }

    /* out of room with input left, or more output pending */
    if ((r == Z_BUF_ERROR || r == Z_OK) && got == cap) {
        return -2;
    }

    return -1;
}

/*
 * The most bytes gzip-compressing n bytes can produce.
 */
uint64_t sed_gzip_bound(uint64_t n)
{
    /* deflate's bound plus the gzip header and trailer */
    return (uint64_t)compressBound((uLong)n) + 32;
}

/*
 * Compresses `in` as one gzip stream into `out` (room for `cap` bytes) at
 * `level`. Returns the size, or -1 when zlib refuses.
 */
int64_t sed_gzip_deflate(const uint8_t *in, uint64_t n, uint8_t *out, uint64_t cap, int32_t level)
{
    z_stream s;
    int r;

    memset(&s, 0, sizeof s);
    /* 15 + 16: a gzip header and trailer around the deflate stream */
    if (deflateInit2(&s, level, Z_DEFLATED, 15 + 16, 8, Z_DEFAULT_STRATEGY) != Z_OK) {
        return -1;
    }

    s.next_in = (Bytef *)in;
    s.avail_in = (uInt)n;
    s.next_out = out;
    s.avail_out = (uInt)cap;

    r = deflate(&s, Z_FINISH);
    uint64_t got = (uint64_t)s.total_out;
    deflateEnd(&s);

    if (r != Z_STREAM_END) {
        return -1;
    }

    return (int64_t)got;
}
