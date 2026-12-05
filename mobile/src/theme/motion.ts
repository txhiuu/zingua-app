export const motion = {
  duration: {
    press: 120,
    fast: 150,
    base: 220,
    slow: 320,
  },
  pressFeedback: {
    buttonScale: 0.97,
    pressedOpacity: 0.86,
    rowOpacity: 0.72,
    disabledOpacity: 0.5,
  },
  easing: {
    easeOutBezier: [0.23, 1, 0.32, 1] as const,
    easeInOutBezier: [0.77, 0, 0.175, 1] as const,
  },
} as const;
