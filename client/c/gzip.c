/*
 * gzip for request bodies: a batch goes out as one gzip stream
 * (`Content-Encoding: gzip`), so logs cross the network five to ten times
 * smaller. `sedc_gunzip` reads one back, for tests.
 */

#include <stdint.h>
#include <string.h>
#include <zlib.h>

uint64_t sedc_gzip_bound(uint64_t n)
{
    return (uint64_t)compressBound((uLong)n) + 32;
}

/* one gzip stream of in into out (room for cap): its size, or -1 */
int64_t sedc_gzip(const uint8_t *in, uint64_t n, uint8_t *out, uint64_t cap, int32_t level)
{
    z_stream s;

    memset(&s, 0, sizeof s);
    if (deflateInit2(&s, level, Z_DEFLATED, 15 + 16, 8, Z_DEFAULT_STRATEGY) != Z_OK) {
        return -1;
    }

    s.next_in = (Bytef *)in;
    s.avail_in = (uInt)n;
    s.next_out = out;
    s.avail_out = (uInt)cap;

    int r = deflate(&s, Z_FINISH);
    uint64_t got = (uint64_t)s.total_out;
    deflateEnd(&s);

    return r == Z_STREAM_END ? (int64_t)got : -1;
}

/* one gzip stream of in back into out (room for cap): its size, -1 when it is
 * no gzip, -2 when it is more than cap */
int64_t sedc_gunzip(const uint8_t *in, uint64_t n, uint8_t *out, uint64_t cap)
{
    z_stream s;

    memset(&s, 0, sizeof s);
    if (inflateInit2(&s, 15 + 16) != Z_OK) {
        return -1;
    }

    s.next_in = (Bytef *)in;
    s.avail_in = (uInt)n;
    s.next_out = out;
    s.avail_out = (uInt)cap;

    int r = inflate(&s, Z_FINISH);
    uint64_t got = (uint64_t)s.total_out;
    inflateEnd(&s);

    if (r == Z_STREAM_END) {
        return (int64_t)got;
    }

    return (r == Z_BUF_ERROR && s.avail_out == 0) ? -2 : -1;
}
