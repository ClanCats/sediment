/*
 * The file calls sediment's journal and segments need and std::io does not
 * give: raw descriptors with positioned reads, data-only sync (a full
 * barrier on macOS), syncing a directory so a new file's name survives a
 * crash, truncating a torn tail, free space for the disk guard, and crc32c
 * for every record and block.
 *
 * Every function answers minus errno on failure, so the caller can say why.
 */

#include <errno.h>
#include <fcntl.h>
#include <stdint.h>
#include <sys/file.h>
#include <sys/stat.h>
#include <sys/statvfs.h>
#include <string.h>
#include <unistd.h>

/*
 * Opens `path`: mode 0 reads, 1 appends (made when missing), 2 reads and
 * writes (made when missing). Answers the descriptor.
 */
int32_t sed_open(const char *path, int32_t mode)
{
    int flags = O_RDONLY;

    if (mode == 1) {
        flags = O_WRONLY | O_APPEND | O_CREAT;
    } else if (mode == 2) {
        flags = O_RDWR | O_CREAT;
    }

#ifdef O_CLOEXEC
    flags |= O_CLOEXEC;
#endif

    int fd = open(path, flags, 0640);

    if (fd < 0) {
        return -errno;
    }

    return fd;
}

int32_t sed_close(int32_t fd)
{
    if (close(fd) != 0) {
        return -errno;
    }

    return 0;
}

/*
 * Writes all `n` bytes, retrying short writes and interrupts.
 */
int32_t sed_write_all(int32_t fd, const uint8_t *buf, uint64_t n)
{
    uint64_t done = 0;

    while (done < n) {
        ssize_t w = write(fd, buf + done, (size_t)(n - done));

        if (w < 0) {
            if (errno == EINTR) {
                continue;
            }

            return -errno;
        }

        done += (uint64_t)w;
    }

    return 0;
}

/*
 * Reads up to `n` bytes at `offset`; answers how many came (fewer only at
 * the end of the file).
 */
int64_t sed_pread(int32_t fd, uint8_t *buf, uint64_t n, int64_t offset)
{
    uint64_t done = 0;

    while (done < n) {
        ssize_t r = pread(fd, buf + done, (size_t)(n - done), (off_t)(offset + (int64_t)done));

        if (r < 0) {
            if (errno == EINTR) {
                continue;
            }

            return -errno;
        }

        if (r == 0) {
            break;
        }

        done += (uint64_t)r;
    }

    return (int64_t)done;
}

/*
 * Puts the file's data on the disk. macOS's fsync only reaches the drive's
 * cache; F_FULLFSYNC is the call that means it.
 */
int32_t sed_datasync(int32_t fd)
{
#ifdef __APPLE__
    if (fcntl(fd, F_FULLFSYNC) == 0) {
        return 0;
    }

    // some file systems (network, fuse) refuse F_FULLFSYNC: fsync is the best there is
    if (fsync(fd) != 0) {
        return -errno;
    }

    return 0;
#else
    if (fdatasync(fd) != 0) {
        return -errno;
    }

    return 0;
#endif
}

/*
 * Syncs directory `path`, so names made or removed in it survive a crash.
 */
int32_t sed_dirsync(const char *path)
{
    int fd = open(path, O_RDONLY);

    if (fd < 0) {
        return -errno;
    }

    int r = 0;

#ifdef __APPLE__
    if (fcntl(fd, F_FULLFSYNC) != 0 && fsync(fd) != 0) {
        r = -errno;
    }
#else
    if (fsync(fd) != 0) {
        r = -errno;
    }
#endif

    close(fd);
    return r;
}

int32_t sed_truncate(int32_t fd, int64_t length)
{
    if (ftruncate(fd, (off_t)length) != 0) {
        return -errno;
    }

    return 0;
}

int64_t sed_size(int32_t fd)
{
    struct stat st;

    if (fstat(fd, &st) != 0) {
        return -errno;
    }

    return (int64_t)st.st_size;
}

/*
 * The bytes free to an unprivileged writer on the file system holding
 * `path`, and its total size in *total.
 */
int64_t sed_free_bytes(const char *path, int64_t *total)
{
    struct statvfs vfs;

    if (statvfs(path, &vfs) != 0) {
        return -errno;
    }

    *total = (int64_t)vfs.f_blocks * (int64_t)vfs.f_frsize;
    return (int64_t)vfs.f_bavail * (int64_t)vfs.f_frsize;
}

static uint32_t sed_crc_table[8][256];

// filled before main, so threads only ever read the table
__attribute__((constructor)) static void sed_crc_init(void)
{
    // Castagnoli, reflected
    for (uint32_t i = 0; i < 256; i++) {
        uint32_t c = i;

        for (int k = 0; k < 8; k++) {
            c = (c & 1) ? (c >> 1) ^ 0x82F63B78u : c >> 1;
        }

        sed_crc_table[0][i] = c;
    }

    for (uint32_t i = 0; i < 256; i++) {
        uint32_t c = sed_crc_table[0][i];

        for (int t = 1; t < 8; t++) {
            c = sed_crc_table[0][c & 0xff] ^ (c >> 8);
            sed_crc_table[t][i] = c;
        }
    }

}

/*
 * crc32c of `n` bytes, continuing from `crc` (0 to start), slicing by 8.
 */
uint32_t sed_crc32c(uint32_t crc, const uint8_t *buf, uint64_t n)
{
    uint32_t c = ~crc;

    while (n >= 8) {
        uint32_t lo = c ^ ((uint32_t)buf[0] | (uint32_t)buf[1] << 8 | (uint32_t)buf[2] << 16 | (uint32_t)buf[3] << 24);
        uint32_t hi = (uint32_t)buf[4] | (uint32_t)buf[5] << 8 | (uint32_t)buf[6] << 16 | (uint32_t)buf[7] << 24;

        c = sed_crc_table[7][lo & 0xff] ^ sed_crc_table[6][(lo >> 8) & 0xff] ^
            sed_crc_table[5][(lo >> 16) & 0xff] ^ sed_crc_table[4][lo >> 24] ^
            sed_crc_table[3][hi & 0xff] ^ sed_crc_table[2][(hi >> 8) & 0xff] ^
            sed_crc_table[1][(hi >> 16) & 0xff] ^ sed_crc_table[0][hi >> 24];
        buf += 8;
        n -= 8;
    }

    while (n > 0) {
        c = sed_crc_table[0][(c ^ *buf) & 0xff] ^ (c >> 8);
        buf++;
        n--;
    }

    return ~c;
}

/*
 * The system's text for `e`, written into `buf`; answers its length.
 */
int32_t sed_strerror(int32_t e, uint8_t *buf, uint64_t cap)
{
    const char *s = strerror(e);
    uint64_t n = 0;

    while (s[n] != 0 && n < cap) {
        buf[n] = (uint8_t)s[n];
        n++;
    }

    return (int32_t)n;
}

/*
 * Takes an exclusive lock on `path` (made when missing) for as long as the
 * process holds the answered descriptor; -EWOULDBLOCK when another process
 * holds it already.
 */
int32_t sed_lock(const char *path)
{
    int fd = open(path, O_RDWR | O_CREAT, 0640);

    if (fd < 0) {
        return -errno;
    }

    if (flock(fd, LOCK_EX | LOCK_NB) != 0) {
        int e = errno;
        close(fd);
        return -e;
    }

    return fd;
}
