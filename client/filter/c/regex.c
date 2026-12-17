/*
 * POSIX extended regular expressions for sediment's filters. regex_t's size
 * differs between libcs, so it stays on this side. Matching uses
 * REG_STARTEND, so a message with NUL bytes in it is matched whole and a
 * search can start in the middle of it.
 */

#include <regex.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define SEDF_GROUPS 10

void *sedf_regex_compile(const char *re, int32_t icase, char *err, uint64_t errlen)
{
    regex_t *r = malloc(sizeof(regex_t));

    if (r == NULL) {
        /* the caller reads err as a C string on every NULL */
        snprintf(err, (size_t)errlen, "out of memory");
        return NULL;
    }

    int flags = REG_EXTENDED;

    if (icase) {
        flags |= REG_ICASE;
    }

    int rc = regcomp(r, re, flags);

    if (rc != 0) {
        regerror(rc, r, err, (size_t)errlen);
        free(r);
        return NULL;
    }

    return r;
}

/*
 * The first match in text[from, n): 1 with its bounds in *start and *end and
 * the bounds of group `group` in *gstart and *gend (both UINT64_MAX when the
 * group took no part in the match), 0 for none.
 */
int32_t sedf_regex_find(void *r, const uint8_t *text, uint64_t n, uint64_t from, uint32_t group,
    uint64_t *start, uint64_t *end, uint64_t *gstart, uint64_t *gend)
{
    regmatch_t m[SEDF_GROUPS];

    if (group >= SEDF_GROUPS) {
        group = 0;
    }

    int flags = 0;

    if (from > 0) {
        flags |= REG_NOTBOL;
    }

#ifdef REG_STARTEND
    m[0].rm_so = (regoff_t)from;
    m[0].rm_eo = (regoff_t)n;

    if (regexec((regex_t *)r, (const char *)text, SEDF_GROUPS, m, flags | REG_STARTEND) != 0) {
        return 0;
    }
#else
    if (from > n) {
        return 0;
    }

    uint64_t len = n - from;
    char small[4096];
    char *copy = len < sizeof(small) ? small : malloc((size_t)len + 1);

    if (copy == NULL) {
        return 0;
    }

    memcpy(copy, text + from, (size_t)len);
    copy[len] = '\0';

    int rc = regexec((regex_t *)r, copy, SEDF_GROUPS, m, flags);

    if (copy != small) {
        free(copy);
    }

    if (rc != 0) {
        return 0;
    }

    for (int i = 0; i < SEDF_GROUPS; i++) {
        if (m[i].rm_so >= 0) {
            m[i].rm_so += (regoff_t)from;
            m[i].rm_eo += (regoff_t)from;
        }
    }
#endif

    *start = (uint64_t)m[0].rm_so;
    *end = (uint64_t)m[0].rm_eo;

    if (m[group].rm_so < 0) {
        *gstart = UINT64_MAX;
        *gend = UINT64_MAX;
    } else {
        *gstart = (uint64_t)m[group].rm_so;
        *gend = (uint64_t)m[group].rm_eo;
    }

    return 1;
}

void sedf_regex_free(void *r)
{
    regfree((regex_t *)r);
    free(r);
}

/*
 * The first position at or after `from` where `needle` (lowercase ASCII)
 * starts in text[0, n), ASCII case ignored; -1 for none.
 */
int64_t sedf_find_ci(const uint8_t *text, uint64_t n, uint64_t from, const uint8_t *needle, uint64_t m)
{
    if (m == 0 || n < m) {
        return -1;
    }

    uint8_t first = needle[0];
    uint8_t upper = (first >= 'a' && first <= 'z') ? (uint8_t)(first - 32) : first;

    for (uint64_t i = from; i + m <= n; i++) {
        if (text[i] != first && text[i] != upper) {
            continue;
        }

        uint64_t j = 1;

        while (j < m) {
            uint8_t c = text[i + j];

            if (c >= 'A' && c <= 'Z') {
                c = (uint8_t)(c + 32);
            }

            if (c != needle[j]) {
                break;
            }

            j++;
        }

        if (j == m) {
            return (int64_t)i;
        }
    }

    return -1;
}
