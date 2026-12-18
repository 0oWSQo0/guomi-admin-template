/*
 * Minimal stand-in for a vendor SDF shared library. It only exists to prove
 * the purego/dlopen call chain in the V1.1 pre-research PoC; it implements no
 * cryptography and must never be shipped as a real device adapter.
 *
 * ABI (all symbols are resolved by name, see hsm.json):
 *   int32_t gm_stub_open(const char *config)
 *   int32_t gm_stub_info(uint8_t *buf, int32_t len)
 *   int32_t gm_stub_random(uint8_t *out, int32_t len)
 *   int32_t gm_stub_close(void)
 */
#include <stdint.h>
#include <string.h>

static int32_t opened = 0;

int32_t gm_stub_open(const char *config) {
    if (config == 0 || config[0] == '\0') {
        return -1;
    }
    opened = 1;
    return 0;
}

int32_t gm_stub_info(uint8_t *buf, int32_t len) {
    const char *info = "GM-STUB-SDF/1.0";
    int32_t n = (int32_t)strlen(info);
    if (buf == 0 || len <= 0) {
        return -1;
    }
    if (n > len) {
        n = len;
    }
    memcpy(buf, info, (size_t)n);
    return n;
}

int32_t gm_stub_random(uint8_t *out, int32_t len) {
    int32_t i;
    if (!opened || out == 0 || len < 0) {
        return -1;
    }
    for (i = 0; i < len; i++) {
        out[i] = (uint8_t)(i + 1);
    }
    return len;
}

int32_t gm_stub_close(void) {
    opened = 0;
    return 0;
}
