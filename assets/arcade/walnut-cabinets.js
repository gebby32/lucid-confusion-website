import * as THREE from 'three';

// Brightness and grain offset from the approved walnut carousel, keyed by cabinet
// so a different load order cannot change the finish. Contact Us keeps its own shell.
const finishes = {
  'about-us':       [1.17, .19],
  'retro-handheld': [1.12, .29],
  'retro-arcade':   [ .94, .17],
  'demo-arcade':    [ .89, .14],
  'merch-shop':     [1.08, .26],
  'the-links':      [ .93, .16],
  'new-stuff':      [ .80, .11],
  'coming-soon':    [1.04, .25],
};

// The clean models have two different rear service doors. Use the matching
// hardware as a unit: the old speaker cones and screws span several meshes.
const tallDoor = new Set(['about-us', 'retro-handheld', 'merch-shop']);
const parts = model => new Map(model.getObjectByName('Cabinet_Static').children.map(mesh => [mesh.material.name, mesh]));

function veneer(mesh, source, brightness, offset, rear) {
  mesh.geometry = source.geometry.clone();
  const uv = mesh.geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, THREE.MathUtils.lerp(uv.getX(i), rear, offset), .5 + (uv.getY(i) - .5) * .955);
  }
  mesh.material = source.material.clone();
  mesh.material.roughness = .58;
  mesh.material.color.setRGB(2.55, 3.90, 3.55).multiplyScalar(brightness);
  mesh.material.emissive.setRGB(.0135, .0056, .0025).multiplyScalar(brightness);
}

// The original front is a single atlas. Keep the marquee and coin lettering,
// and give just the two plates at joystick height a horizontal grain.
function controlDeck(front, wood, brightness) {
  const geometry = front.geometry.clone();
  const { position, uv } = geometry.attributes;
  const isPlate = i => position.getY(i) > .84 && position.getY(i) < .94;
  for (let i = 0; i < position.count; i++) {
    if (isPlate(i)) uv.setXY(i, .403 + .77 * (position.getZ(i) - .37), .51 + position.getX(i) * 1.02);
  }
  const artwork = [], plates = [];
  for (let i = 0; i < geometry.index.count; i += 3) {
    const triangle = geometry.index.array.subarray(i, i + 3);
    (isPlate(triangle[0]) ? plates : artwork).push(...triangle);
  }
  geometry.setIndex(artwork.concat(plates));
  geometry.clearGroups();
  geometry.addGroup(0, artwork.length, 0);
  geometry.addGroup(artwork.length, plates.length, 1);
  const deck = wood.clone();
  deck.roughness = .83;
  deck.color.setRGB(1.75, 2.98, 2.65).multiplyScalar(brightness);
  front.geometry = geometry;
  front.material = [front.material, deck];
}

function speakerGrille() {
  // Follow the slope of the underside of the marquee, above the CRT.
  const group = new THREE.Group();
  group.name = 'Marquee_Speaker_Grille';
  group.position.set(0, 1.530, .2526);
  group.rotation.x = Math.atan2(.212, .092);
  group.add(new THREE.Mesh(new THREE.BoxGeometry(.673, .214, .0035),
    new THREE.MeshStandardMaterial({ color: 0x343337, roughness: .6, metalness: .25, emissive: 0x201e23 })));

  const cut = new THREE.Shape();
  cut.moveTo(-.0044, -.049);
  cut.lineTo(-.0044, .049);
  cut.absarc(0, .049, .0044, Math.PI, 0, true);
  cut.lineTo(.0044, -.049);
  cut.absarc(0, -.049, .0044, 0, -Math.PI, true);
  cut.closePath();
  const slot = new THREE.ShapeGeometry(cut, 6);
  const paint = color => new THREE.MeshBasicMaterial({ color, toneMapped: false });
  const holes = new THREE.InstancedMesh(slot, paint(0x030305), 20);
  const lips = new THREE.InstancedMesh(slot, paint(0x666269), 20);
  const screws = new THREE.InstancedMesh(new THREE.CircleGeometry(.005, 16), paint(0x4c484f), 4);
  const matrix = new THREE.Matrix4();
  let i = 0, k = 0;
  for (const side of [-1, 1]) {
    for (let j = 0; j < 10; j++) {
      const x = side * .19 + .016 * (j - 4.5);
      holes.setMatrixAt(i, matrix.makeTranslation(x, .001, .00245));
      lips.setMatrixAt(i++, matrix.makeTranslation(x, -.0017, .00215));
    }
    for (const y of [-.083, .083]) screws.setMatrixAt(k++, matrix.makeTranslation(side * .31, y, .00245));
  }
  group.add(holes, lips, screws);
  return group;
}

function finishCabinet(model, walnut, hardware, grille, [brightness, offset]) {
  const shell = parts(model);
  for (const name of ['Charcoal laminate', 'Dark steel', 'Black recesses and rubber', 'Chrome hardware']) {
    shell.get(name).geometry = hardware.get(name).geometry;
  }
  const back = 'Rear original detailing';
  shell.get(back).geometry = hardware.get(back).geometry;
  shell.get(back).material = hardware.get(back).material;
  const left = 'Left original wood grain', right = 'Right original wood grain';
  veneer(shell.get(left), walnut.get(left), brightness, offset, .329);
  veneer(shell.get(right), walnut.get(right), brightness, offset, .672);
  controlDeck(shell.get('Front master artwork'), walnut.get(left).material, brightness);
  const edge = shell.get('Amber lacquer edging');
  edge.material = edge.material.clone();
  edge.material.color.setRGB(.137, .048, .017).multiplyScalar(brightness);
  edge.material.roughness = .40;
  model.add(grille.clone());
}

export function createCabinetLoader(loader) {
  const templates = new Map();
  const grille = speakerGrille();
  function source(id) {
    if (templates.has(id)) return templates.get(id);
    const scene = loader.loadAsync(`./assets/arcade/models/${id}.glb`).then(gltf => gltf.scene);
    if (id === 'new-stuff' || id === 'about-us') templates.set(id, scene);
    return scene;
  }
  return async id => {
    const original = source(id);
    // Fetch each template only once, alongside its first user. An unavailable
    // template must not prevent another working cabinet from opening.
    const donors = finishes[id] && Promise.all([
      source('new-stuff'), source(tallDoor.has(id) ? 'about-us' : 'new-stuff'),
    ]).catch(() => null);
    const scene = await original;
    const model = templates.has(id) ? scene.clone() : scene;
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const bases = await donors;
    if (bases) finishCabinet(model, parts(bases[0]), parts(bases[1]), grille, finishes[id]);
    return { model, box };
  };
}
