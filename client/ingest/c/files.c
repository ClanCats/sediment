/*
 * What the ingester needs from the system beyond the standard library:
 * a file's identity (device and inode, so a renamed or rotated file is
 * still the same file), reads at an offset, and gzip for request bodies.
 */

#include <stdint.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>
#include <zlib.h>

static void sedi_fill(const struct stat *st, uint64_t *dev, uint64_t *ino, int64_t *size, int64_t *mtime)
{
    *dev = (uint64_t)st->st_dev;
    *ino = (uint64_t)st->st_ino;
    *size = (int64_t)st->st_size;
#ifdef __APPLE__
    *mtime = (int64_t)st->st_mtimespec.tv_sec * 1000000000 + st->st_mtimespec.tv_nsec;
#else
    *mtime = (int64_t)st->st_mtim.tv_sec * 1000000000 + st->st_mtim.tv_nsec;
#endif
}

/* 0, or -1 when the path cannot be read (gone, no permission) */
int32_t sedi_stat(const char *path, uint64_t *dev, uint64_t *ino, int64_t *size, int64_t *mtime)
{
    struct stat st;

    if (stat(path, &st) != 0) {
        return -1;
    }

    sedi_fill(&st, dev, ino, size, mtime);
    return 0;
}

int32_t sedi_fstat(int32_t fd, uint64_t *dev, uint64_t *ino, int64_t *size, int64_t *mtime)
{
    struct stat st;

    if (fstat(fd, &st) != 0) {
        return -1;
    }

    sedi_fill(&st, dev, ino, size, mtime);
    return 0;
}

/* up to n bytes at offset into buf: how many, 0 at the end, -1 on an error */
int64_t sedi_pread(int32_t fd, uint8_t *buf, uint64_t n, int64_t offset)
{
    uint64_t got = 0;

    while (got < n) {
        ssize_t r = pread(fd, buf + got, (size_t)(n - got), (off_t)(offset + (int64_t)got));

        if (r < 0) {
            return -1;
        }

        if (r == 0) {
            break;
        }

        got += (uint64_t)r;
    }

    return (int64_t)got;
}

uint64_t sedi_gzip_bound(uint64_t n)
{
    return (uint64_t)compressBound((uLong)n) + 32;
}

/* one gzip stream of in into out (room for cap): its size, or -1 */
int64_t sedi_gzip(const uint8_t *in, uint64_t n, uint8_t *out, uint64_t cap, int32_t level)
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
