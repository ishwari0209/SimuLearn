// Lightweight built-in Lottie animation JSONs so visuals work reliably offline.

export const studyOrbitLottie = {
  v: "5.7.4",
  fr: 30,
  ip: 0,
  op: 90,
  w: 220,
  h: 220,
  nm: "StudyOrbit",
  ddd: 0,
  assets: [],
  layers: [
    {
      ddd: 0,
      ind: 1,
      ty: 4,
      nm: "CenterPulse",
      sr: 1,
      ks: {
        o: { a: 0, k: 100 },
        r: { a: 0, k: 0 },
        p: { a: 0, k: [110, 110, 0] },
        a: { a: 0, k: [0, 0, 0] },
        s: {
          a: 1,
          k: [
            { t: 0, s: [92, 92, 100], e: [108, 108, 100] },
            { t: 45, s: [108, 108, 100], e: [92, 92, 100] },
            { t: 90, s: [92, 92, 100] },
          ],
        },
      },
      shapes: [
        {
          ty: "el",
          p: { a: 0, k: [0, 0] },
          s: { a: 0, k: [64, 64] },
          nm: "CoreCircle",
        },
        {
          ty: "fl",
          c: { a: 0, k: [0.059, 0.463, 0.431, 0.16] },
          o: { a: 0, k: 100 },
          nm: "CoreFill",
        },
      ],
      ip: 0,
      op: 90,
      st: 0,
    },
    {
      ddd: 0,
      ind: 2,
      ty: 4,
      nm: "OrbitRingOuter",
      sr: 1,
      ks: {
        o: { a: 0, k: 85 },
        r: {
          a: 1,
          k: [
            { t: 0, s: [0], e: [360] },
            { t: 90, s: [360] },
          ],
        },
        p: { a: 0, k: [110, 110, 0] },
        a: { a: 0, k: [0, 0, 0] },
        s: { a: 0, k: [100, 100, 100] },
      },
      shapes: [
        {
          ty: "el",
          p: { a: 0, k: [0, 0] },
          s: { a: 0, k: [152, 152] },
          nm: "RingPath",
        },
        {
          ty: "st",
          c: { a: 0, k: [0.059, 0.463, 0.431, 0.45] },
          o: { a: 0, k: 100 },
          w: { a: 0, k: 3 },
          d: [
            { n: "d", nm: "dash", v: { a: 0, k: 12 } },
            { n: "g", nm: "gap", v: { a: 0, k: 10 } },
          ],
          nm: "DashedStroke",
        },
        {
          ty: "el",
          p: { a: 0, k: [76, 0] },
          s: { a: 0, k: [14, 14] },
          nm: "Satellite1",
        },
        {
          ty: "fl",
          c: { a: 0, k: [0.851, 0.467, 0.024, 1] },
          o: { a: 0, k: 100 },
          nm: "Sat1Fill",
        },
      ],
      ip: 0,
      op: 90,
      st: 0,
    },
    {
      ddd: 0,
      ind: 3,
      ty: 4,
      nm: "OrbitRingInner",
      sr: 1,
      ks: {
        o: { a: 0, k: 90 },
        r: {
          a: 1,
          k: [
            { t: 0, s: [360], e: [0] },
            { t: 90, s: [0] },
          ],
        },
        p: { a: 0, k: [110, 110, 0] },
        a: { a: 0, k: [0, 0, 0] },
        s: { a: 0, k: [100, 100, 100] },
      },
      shapes: [
        {
          ty: "el",
          p: { a: 0, k: [0, 0] },
          s: { a: 0, k: [104, 104] },
          nm: "InnerRing",
        },
        {
          ty: "st",
          c: { a: 0, k: [0.851, 0.467, 0.024, 0.4] },
          o: { a: 0, k: 100 },
          w: { a: 0, k: 2 },
          nm: "InnerStroke",
        },
        {
          ty: "el",
          p: { a: 0, k: [-52, 0] },
          s: { a: 0, k: [11, 11] },
          nm: "Satellite2",
        },
        {
          ty: "fl",
          c: { a: 0, k: [0.059, 0.463, 0.431, 1] },
          o: { a: 0, k: 100 },
          nm: "Sat2Fill",
        },
      ],
      ip: 0,
      op: 90,
      st: 0,
    },
  ],
};
