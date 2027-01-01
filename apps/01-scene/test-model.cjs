const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

// An asymmetric geometry fixture checks scaling and contact independent of the
// availability, size or licensing of any particular airframe.
function fixture() {
  const vertices = new Float32Array([
    -1, 1, 0, 1, 1, 0, 0, 2, 0, 0, 1, 4, 1, 1, 0, 0, 2, 0,
  ]);
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );
  const binary = Buffer.concat([Buffer.from(vertices.buffer), png]);
  const gltf = {
    asset: { version: "2.0" },
    buffers: [{ byteLength: binary.length }],
    bufferViews: [
      { buffer: 0, byteLength: vertices.byteLength, target: 34962 },
      { buffer: 0, byteLength: png.length, byteOffset: vertices.byteLength },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: 6,
        type: "VEC3",
        min: [-1, 1, 0],
        max: [1, 2, 4],
      },
    ],
    images: [{ bufferView: 1, mimeType: "image/png" }],
    textures: [{ source: 0 }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    nodes: [{ mesh: 0 }],
    scenes: [{ nodes: [0] }],
    scene: 0,
  };
  let json = JSON.stringify(gltf);
  while (json.length % 4) json += " ";
  const header = new Uint32Array([
    0x46546c67,
    2,
    28 + json.length + binary.length,
    json.length,
    0x4e4f534a,
  ]);
  const chunk = new Uint32Array([binary.length, 0x004e4942]);
  return Buffer.concat([
    Buffer.from(header.buffer),
    Buffer.from(json),
    Buffer.from(chunk.buffer),
    binary,
  ]);
}
(async () => {
  const browser = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const p = await browser.newPage({
      offline: true,
      viewport: { width: 1280, height: 720 },
    });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(
      pathToFileURL(path.resolve(process.argv[2] || __dirname, "index.html"))
        .href + "?bay",
    );
    await p.waitForFunction(
      "document.getElementById('alt').textContent==='138'",
    );
    await p.selectOption("#start", "ground");
    await p.click("#outside");
    await p.waitForFunction("!inside&&aircraft.group.visible&&grounded");
    const eveResult = await p.evaluate(async () => {
      const { exterior } = aircraft;
      await exterior.ready;
      const eve = exterior.eve;
      if (!eve || eve !== exterior.model || !eve.visible)
        throw Error("Eve not active");
      aircraft.group.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(eve, true);
      const part = (name) => eve.getObjectByName(name);
      // Measure the fixed wing without including the translucent rotor discs.
      const wing = new THREE.Box3().setFromObject(part("Object_25"), true);
      const angles = () =>
        Array.from(
          { length: 10 },
          (_, i) => part("Rotor" + i).rotation[i < 8 ? "z" : "x"],
        );
      const stopped = angles();
      exterior.update(0.1, 1, true, true, 0);
      const hover = angles();
      const lit = part("Landing").visible && part("Starboard").visible;
      exterior.update(0.1, 1, false, false, 20);
      const flight = angles();
      exterior.update(0.1, 0, false, false, 0);
      const fixed = angles();
      const center = (name) =>
        new THREE.Box3()
          .setFromObject(part(name), true)
          .getCenter(new THREE.Vector3());
      return {
        ground: bounds.min.y,
        span: wing.max.x - wing.min.x,
        texture: part("Object_10").material.map.image.width,
        aligned:
          center("Object_5").z < pos.z &&
          center("Object_9").z > pos.z &&
          center("Starboard").x > pos.x,
        hover: hover.every((v, i) =>
          i < 8 ? v !== stopped[i] : v === stopped[i],
        ),
        flight: flight.every((v, i) => v !== hover[i] && fixed[i] === v),
        lights: lit && !part("Landing").visible && !part("Starboard").visible,
      };
    });
    console.log("Eve", eveResult);
    assert.ok(
      Math.abs(eveResult.ground - 0.6) < 1e-5 &&
        Math.abs(eveResult.span - 11.4115) < 0.001,
    );
    assert.ok(
      eveResult.aligned &&
        eveResult.texture === 2048 &&
        eveResult.hover &&
        eveResult.flight &&
        eveResult.lights,
    );
    // Enable Edge file chooser interception before preparing the fixture.
    const chooserReady = p.waitForEvent("filechooser");
    const result = await p.evaluate(async (bytes) => {
      const { exterior } = aircraft;
      const model = await exterior.load(Uint8Array.from(bytes).buffer);
      aircraft.group.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(model, true);
      const textured = !!model.getObjectByProperty("isMesh", true)?.material.map
        ?.image?.width;
      const rejected = await exterior.load(new ArrayBuffer(20)).then(
        () => false,
        () => true,
      );
      const retained = model === exterior.model;
      exterior.clear();
      return {
        height: bounds.min.y,
        length: bounds.max.z - bounds.min.z,
        textured,
        rejected,
        retained,
        removed: !model.parent,
      };
    }, Array.from(fixture()));
    assert.ok(
      Math.abs(result.height - 0.6) < 1e-5 &&
        Math.abs(result.length - 12) < 1e-5,
    );
    assert.ok(
      result.textured && result.rejected && result.retained && result.removed,
    );
    await p.keyboard.press("o");
    const chooser = await chooserReady;
    await chooser.setFiles({
      name: "fixture.glb",
      mimeType: "model/gltf-binary",
      buffer: fixture(),
    });
    await p.waitForFunction(
      "aircraft.exterior.model !== aircraft.exterior.eve && !aircraft.exterior.eve.visible && grounded && pos.equals(pads[0]) && !inside",
    );
    await p.keyboard.press("Shift+o");
    await p.waitForFunction(
      "aircraft.exterior.model === aircraft.exterior.eve && aircraft.exterior.eve.visible",
    );
    // Finish parsing an actual GLB after a course has already started.
    await p.evaluate((bytes) => {
      const original = T.GLTFLoader.prototype.parseAsync;
      T.GLTFLoader.prototype.parseAsync = async function (...args) {
        T.GLTFLoader.prototype.parseAsync = original;
        const parsed = await original.apply(this, args);
        parsed.scene.getObjectByProperty("isMesh", true).geometry
          .addEventListener("dispose", () => window.freed = true);
        await new Promise(resolve => window.finishParse = resolve);
        return parsed;
      };
      window.pendingModel = previewModel(new File([Uint8Array.from(bytes)], "late.glb"));
    }, Array.from(fixture()));
    await p.waitForFunction("typeof window.finishParse === 'function'");
    await p.click("#academy");
    await p.click("#begin");
    await p.waitForFunction("!!flightDeck.lesson");
    assert(await p.evaluate(async () => {
      finishParse();
      await pendingModel;
      return window.freed && aircraft.exterior.model === aircraft.exterior.eve &&
        aircraft.exterior.eve.visible && !importing;
    }));
    console.log("PASS delayed GLB released behind course lock");
    assert.deepEqual(errors, []);
    console.log("PASS", result);
  } finally {
    await browser.close();
  }
})();
