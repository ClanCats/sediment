/*
 * POSIX extended regular expressions for redaction rules. regex_t's size
 * differs between libcs, so it stays on this side. Matching uses
 * REG_STARTEND, so a message with NUL bytes in it is matched whole and a
 * search can start in the middle of it.
 */

#include <regex.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

void *sed_regex_compile(const char *re, char *err, uint64_t errlen)
{
    regex_t *r = malloc(sizeof(regex_t));

    if (r == NULL) {
        /* the caller reads err as a C string on every NULL */
        snprintf(err, (size_t)errlen, "out of memory");
        return NULL;
    }

    int rc = regcomp(r, re, REG_EXTENDED);

    if (rc != 0) {
        regerror(rc, r, err, (size_t)errlen);
        free(r);
        return NULL;
    }

    return r;
}

/*
 * The first match in text[from, n): 1 with its bounds in *start and *end,
 * 0 for none.
 */
int32_t sed_regex_find(void *r, const uint8_t *text, uint64_t n, uint64_t from, uint64_t *start, uint64_t *end)
{
    regmatch_t m[1];

    m[0].rm_so = (regoff_t)from;
    m[0].rm_eo = (regoff_t)n;

    int flags = REG_STARTEND;

    if (from > 0) {
        flags |= REG_NOTBOL;
    }

    if (regexec((regex_t *)r, (const char *)text, 1, m, flags) != 0) {
        return 0;
    }

    *start = (uint64_t)m[0].rm_so;
    *end = (uint64_t)m[0].rm_eo;
    return 1;
}

void sed_regex_free(void *r)
{
    regfree((regex_t *)r);
    free(r);
}
