#include <math.h>
#include <stddef.h>

#include "ebur128.h"

static ebur128_state* lq_state = NULL;

int lq_init(unsigned int channels, unsigned long sample_rate) {
  if (lq_state != NULL) {
    ebur128_destroy(&lq_state);
  }
  if (channels != 1 && channels != 2) {
    return -1;
  }
  lq_state = ebur128_init(channels, sample_rate, EBUR128_MODE_I);
  if (lq_state == NULL) {
    return -2;
  }
  if (channels == 1) {
    return ebur128_set_channel(lq_state, 0, EBUR128_CENTER) == EBUR128_SUCCESS ? 0 : -3;
  }
  if (ebur128_set_channel(lq_state, 0, EBUR128_LEFT) != EBUR128_SUCCESS) {
    return -3;
  }
  return ebur128_set_channel(lq_state, 1, EBUR128_RIGHT) == EBUR128_SUCCESS ? 0 : -3;
}

int lq_add_frames(float* frames, size_t frame_count) {
  if (lq_state == NULL) {
    return -1;
  }
  return ebur128_add_frames_float(lq_state, frames, frame_count);
}

double lq_loudness_global(void) {
  double loudness = NAN;
  if (lq_state == NULL) {
    return loudness;
  }
  if (ebur128_loudness_global(lq_state, &loudness) != EBUR128_SUCCESS) {
    return NAN;
  }
  return loudness;
}

void lq_destroy(void) {
  if (lq_state != NULL) {
    ebur128_destroy(&lq_state);
  }
}
