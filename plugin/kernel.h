// The innermost loop. Every sine keeps its next eight samples (as points on a circle, x and y); one complex multiplication moves all eight forward by eight.
// Layout of one sine, 24 floats: x[8] y[8] a8 b8 right-c right-s (4 unused)
#pragma once
#if defined(__ARM_NEON) || defined(_M_ARM64)
  #include <arm_neon.h>
#else
  #include <immintrin.h>
  #ifdef _MSC_VER
    #include <intrin.h>
    #define SG_AVX2
  #else
    #define SG_AVX2 __attribute__((target("avx2,fma")))
  #endif
#endif

namespace sinegrand {

constexpr int kStride = 24;
using Kernel = void (*)(float* p, int count, float* left, float* right, const float* gain, int n);   // gain: one per sample, or null. n: a multiple of 8

#if defined(__ARM_NEON) || defined(_M_ARM64)

using V4 = float32x4_t;
inline V4 load(const float* p) { return vld1q_f32(p); }
inline void store(float* p, V4 v) { vst1q_f32(p, v); }
inline V4 all(float x) { return vdupq_n_f32(x); }
inline V4 mul(V4 a, V4 b) { return vmulq_f32(a, b); }
inline V4 plus(V4 a, V4 b, V4 c) { return vfmaq_f32(a, b, c); }    // a + b * c
inline V4 minus(V4 a, V4 b, V4 c) { return vfmsq_f32(a, b, c); }   // a - b * c

#else

using V4 = __m128;
inline V4 load(const float* p) { return _mm_loadu_ps(p); }
inline void store(float* p, V4 v) { _mm_storeu_ps(p, v); }
inline V4 all(float x) { return _mm_set1_ps(x); }
inline V4 mul(V4 a, V4 b) { return _mm_mul_ps(a, b); }
inline V4 plus(V4 a, V4 b, V4 c) { return _mm_add_ps(a, _mm_mul_ps(b, c)); }
inline V4 minus(V4 a, V4 b, V4 c) { return _mm_sub_ps(a, _mm_mul_ps(b, c)); }

template <bool shaped>
SG_AVX2 void add8(float* p, int count, float* left, float* right, const float* gain, int n) {
  for (; count >= 2 && !shaped; count -= 2, p += 2 * kStride) {      // two sines at a time saves half of the loads and stores
    float* q = p + kStride;
    __m256 x = _mm256_loadu_ps(p), y = _mm256_loadu_ps(p + 8), u = _mm256_loadu_ps(q), v = _mm256_loadu_ps(q + 8);
    const __m256 a = _mm256_broadcast_ss(p + 16), b = _mm256_broadcast_ss(p + 17), c = _mm256_broadcast_ss(p + 18), s = _mm256_broadcast_ss(p + 19);
    const __m256 e = _mm256_broadcast_ss(q + 16), f = _mm256_broadcast_ss(q + 17), g = _mm256_broadcast_ss(q + 18), h = _mm256_broadcast_ss(q + 19);
    for (int i = 0; i < n; i += 8) {
      _mm256_storeu_ps(left + i, _mm256_add_ps(_mm256_add_ps(_mm256_loadu_ps(left + i), x), u));
      __m256 r = _mm256_fnmadd_ps(y, s, _mm256_fmadd_ps(x, c, _mm256_loadu_ps(right + i)));
      _mm256_storeu_ps(right + i, _mm256_fnmadd_ps(v, h, _mm256_fmadd_ps(u, g, r)));
      __m256 t = _mm256_fmsub_ps(x, a, _mm256_mul_ps(y, b)); y = _mm256_fmadd_ps(x, b, _mm256_mul_ps(y, a)); x = t;
      t = _mm256_fmsub_ps(u, e, _mm256_mul_ps(v, f)); v = _mm256_fmadd_ps(u, f, _mm256_mul_ps(v, e)); u = t;
    }
    _mm256_storeu_ps(p, x); _mm256_storeu_ps(p + 8, y); _mm256_storeu_ps(q, u); _mm256_storeu_ps(q + 8, v);
  }
  for (; count > 0; count--, p += kStride) {
    __m256 x = _mm256_loadu_ps(p), y = _mm256_loadu_ps(p + 8);
    const __m256 a = _mm256_broadcast_ss(p + 16), b = _mm256_broadcast_ss(p + 17), c = _mm256_broadcast_ss(p + 18), s = _mm256_broadcast_ss(p + 19);
    for (int i = 0; i < n; i += 8) {
      __m256 l = x, r = _mm256_fmsub_ps(x, c, _mm256_mul_ps(y, s));
      if (shaped) { const __m256 g = _mm256_loadu_ps(gain + i); l = _mm256_mul_ps(l, g); r = _mm256_mul_ps(r, g); }
      _mm256_storeu_ps(left + i, _mm256_add_ps(_mm256_loadu_ps(left + i), l));
      _mm256_storeu_ps(right + i, _mm256_add_ps(_mm256_loadu_ps(right + i), r));
      const __m256 t = _mm256_fmsub_ps(x, a, _mm256_mul_ps(y, b)); y = _mm256_fmadd_ps(x, b, _mm256_mul_ps(y, a)); x = t;
    }
    _mm256_storeu_ps(p, x); _mm256_storeu_ps(p + 8, y);
  }
}

inline bool hasAvx2() {
#ifdef _MSC_VER
  int r[4]; __cpuid(r, 0); if (r[0] < 7) return false;
  __cpuid(r, 1); const bool fma = r[2] & (1 << 12), saved = r[2] & (1 << 27);
  __cpuidex(r, 7, 0); return fma && saved && (r[1] & (1 << 5)) && (_xgetbv(0) & 6) == 6;
#else
  return __builtin_cpu_supports("avx2") && __builtin_cpu_supports("fma");
#endif
}

#endif

template <bool shaped>
void add4(float* p, int count, float* left, float* right, const float* gain, int n) {
  for (; count > 0; count--, p += kStride) {
    V4 x[2] = {load(p), load(p + 4)}, y[2] = {load(p + 8), load(p + 12)};
    const V4 a = all(p[16]), b = all(p[17]), c = all(p[18]), s = all(p[19]);
    for (int i = 0; i < n; i += 8)
      for (int h = 0; h < 2; h++) {
        const int j = i + 4 * h;
        V4 l = x[h], r = minus(mul(x[h], c), y[h], s);
        if (shaped) { const V4 g = load(gain + j); l = mul(l, g); r = mul(r, g); }
        store(left + j, plus(load(left + j), l, all(1))); store(right + j, plus(load(right + j), r, all(1)));
        const V4 t = minus(mul(x[h], a), y[h], b); y[h] = plus(mul(x[h], b), y[h], a); x[h] = t;
      }
    store(p, x[0]); store(p + 4, x[1]); store(p + 8, y[0]); store(p + 12, y[1]);
  }
}

struct Kernels { Kernel plain, shaped; const char* name; };
inline Kernels pickKernels(bool simple = false) {
#if !(defined(__ARM_NEON) || defined(_M_ARM64))
  if (!simple && hasAvx2()) return {add8<false>, add8<true>, "AVX2"};
#endif
  (void) simple;
  return {add4<false>, add4<true>, "4-wide"};
}

}  // namespace sinegrand
