// A keyboard-only pilot for route regression. Never moves the aircraft directly.
module.exports = (p, end, stop = false) =>
  p.evaluate(
    ({ end, stop }) => {
      const l = flightDeck.lesson,
        legs = l.legs;
      for (
        let i = 0;
        i < 30000 && l.index < end && !l.crash && flightDeck.lesson;
        i++
      ) {
        if (l.teaching) {
          if (stop) break;
          if (l.teaching === 1) selectGear(1);
          $("continueDrive").click();
        }
        const g = legs[l.index],
          next = legs[l.index + 1];
        const a = Math.atan2(g.forward.x, -g.forward.z) - yaw;
        const angle = Math.atan2(Math.sin(a), Math.cos(a)) - turnRate * 0.135;
        const cross =
          g.side(pos) +
          velocity.x * -g.forward.z * 0.5 +
          velocity.z * g.forward.x * 0.5;
        const dy = g.end.y - pos.y - velocity.y * 0.3;
        const left = -g.along(pos);
        let limit = g.limit;
        if (next && left < 90 && !(!l.taught && l.kind === "teach"))
          limit = Math.min(limit, next.limit);
        const gear = limit === 40 ? 2 : limit === 25 ? 1 : 0;
        if (l.gear !== gear) selectGear(gear);
        keys.clear();
        function press(k) {
          handleKey({ code: "Key" + k });
        }
        if (Math.abs(angle) > 0.009) press(angle > 0 ? "D" : "A");
        if (Math.abs(dy) > 0.15) press(dy > 0 ? "E" : "Q");
        if (Math.abs(angle) < 0.1) {
          if (Math.abs(cross) > 0.3) press(cross > 0 ? "Z" : "X");
          const turn = next && g.forward.dot(next.forward) < 0.993;
          if (
            !turn ||
            left > l.commandSpeed ** 2 / 30 + 1 ||
            velocity.length() < 5
          )
            press("W");
        }
        move(1 / 60);
      }
      keys.clear();
      return {
        id: l.track.id,
        i: l.index,
        t: l.time,
        min: l.minGap,
        score: l.score,
        loss: l.speed.loss,
        rough: l.rough,
        miss: l.misses,
        perfect: l.perfect,
        taught: l.taught,
        position: pos.toArray(),
        outcome: $("summary").textContent,
      };
    },
    { end, stop },
  );
