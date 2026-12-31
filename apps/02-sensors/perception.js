// Synthetic fixtures in Three's world coordinates, in metres. Independent of head motion.
const Perception = (() => {
  const radians = Math.PI / 180;
  const wrap = (angle) => ((angle % 360) + 360) % 360;
  function layout(siteIndex, fire) {
    // Fixed to each site's reference point, never to the current camera/aircraft.
    return [
      [-18, 330, 58, 46],
      [-4, 435, 32, fire ? 740 : 185],
      [10, 575, 98, fire ? 420 : 620],
      [34, 1620, 94, 77],
    ].map(([az, r, drop, temp], i) => {
      return {
        bearing: az + siteIndex * (i % 2 ? 2 : -1),
        distance: r + siteIndex * (i + 1) * 23,
        up: -drop,
        temp,
      };
    });
  }
  function targets(
    start,
    siteIndex,
    fire,
    locations = layout(siteIndex, fire),
  ) {
    const [x, y, z, heading] = start;
    return locations.map(({ bearing, distance, up, temp }, i) => {
      const a = (heading + bearing) * radians;
      return {
        id: "T" + (i + 1),
        index: i,
        x: x + Math.sin(a) * distance,
        y: y + up,
        z: z - Math.cos(a) * distance,
        temp,
      };
    });
  }
  function relative(target, origin, axis) {
    const dx = target.x - origin.x,
      dy = target.y - origin.y,
      dz = target.z - origin.z;
    const az = (Math.atan2(dx, -dz) - Math.atan2(axis.x, -axis.z)) / radians;
    return {
      ...target,
      bearing: wrap(az + 180) - 180,
      distance: Math.hypot(dx, dy, dz),
    };
  }
  function laser(d, t) {
    const measured = Math.max(
      0,
      t.distance + d.biasM + d.errorM * [0.64, -0.35, 0.72, -0.58][t.index],
    );
    return { ...t, measured };
  }
  function thermal(d, t) {
    const offset = [-0.65, 0.72, 0.48, -0.53][t.index] * d.errorC;
    const limit =
      t.temp < d.targetMin
        ? "低于下限"
        : t.temp > d.targetMax
          ? "超过上限"
          : "";
    const measured = Math.min(
      d.targetMax,
      Math.max(d.targetMin, t.temp + offset + (d.temperatureOffset || 0)),
    );
    return {
      ...t,
      limit,
      measured: limit ? null : measured,
      level: (measured - d.targetMin) / (d.targetMax - d.targetMin),
    };
  }
  function radar(d, points, seconds, lastCue = -1) {
    const cycles = Math.max(0, seconds) * d.scanHz;
    const scan = Math.floor(cycles),
      phase = cycles - scan;
    const hits = points
      .filter((t) => Math.abs(t.bearing) <= d.fov / 2 && t.distance <= d.range)
      .sort((a, b) => a.bearing - b.bearing)
      .map((t) => {
        const measured = Math.max(
          0,
          t.distance +
            (d.rangeOffset || 0) +
            d.errorM * [0.68, -0.54, 0.83, -0.38][t.index],
        );
        const fraction = t.bearing / d.fov + 0.5;
        return {
          ...t,
          measured,
          fraction,
          alert: measured <= d.alertM,
          age: (phase - fraction + 1) % 1,
        };
      });
    const cue = hits.find((t) => t.alert) || hits[0];
    // Work in unwrapped cycles. The right edge belongs to the scan just
    // completed. When frames are skipped, only emit the latest crossing.
    const cueScan = cue ? Math.floor(cycles - cue.fraction + 1e-10) : -1;
    return {
      hits,
      scan,
      phase,
      cueScan,
      cue: cueScan > lastCue ? (cue.alert ? "alert" : "ping") : null,
    };
  }
  function inertial(d, angle, seconds) {
    const reference = wrap(angle);
    const initial = 0.6 * d.headingError + (d.headingOffset || 0),
      bias = seconds * d.bias,
      drift = (seconds * d.drift) / 3600;
    const error = initial + bias + drift;
    return {
      reference,
      initial,
      bias,
      drift,
      error,
      seconds,
      measured: wrap(reference + error),
    };
  }
  function night(d, day, weather) {
    const [width, height] = d.resolution.split("×").map(Number);
    const light =
      (0.07 + 0.93 * Math.max(0, Math.min(1, day))) *
      ({ 晴: 1, 雨: 0.62, 雪: 0.8, 雾: 0.5 }[weather] || 1);
    return {
      width,
      height,
      light,
      amplification: 10 ** (d.gainDb / 20),
      grain: d.noisePct / 100,
    };
  }
  return { laser, layout, targets, relative, thermal, radar, inertial, night };
})();
if (typeof module !== "undefined") module.exports = Perception;
