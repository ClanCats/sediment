/*
 * The machine's host name, for the resource every batch carries.
 */

#include <stdint.h>
#include <string.h>
#include <unistd.h>

/*
 * Writes the host name into buf (at most len - 1 bytes, NUL-terminated);
 * answers its length, or -1 when there is none.
 */
int64_t sedc_hostname(char *buf, uint64_t len)
{
    if (len == 0) {
        return -1;
    }

    if (gethostname(buf, (size_t)len) != 0) {
        return -1;
    }

    buf[len - 1] = '\0';
    return (int64_t)strlen(buf);
}
