import * as THREE from "three";

/**
 * Builds the Iraqi historical museum architecture as a THREE.Group.
 *
 * Integration:
 *   const museum = buildIraqiMuseumEnvironment();
 *   scene.add(museum);
 *
 * This module deliberately does NOT create or replace the renderer, camera,
 * animation loop, keyboard controls, pointer-lock controls, or tour logic.
 * Keep your existing navigation system and add this group to its existing scene.
 */
export function buildIraqiMuseumEnvironment(): THREE.Group {
  const root = new THREE.Group();
  root.name = "IraqiMuseumEnvironment";

  const mats = {
    floor: new THREE.MeshStandardMaterial({
      color: 0x211d1a, roughness: 0.22, metalness: 0.22,
    }),
    floorGold: new THREE.MeshStandardMaterial({
      color: 0xb88a48, roughness: 0.3, metalness: 0.55,
    }),
    stone: new THREE.MeshStandardMaterial({
      color: 0x9a7955, roughness: 0.82, metalness: 0.02,
    }),
    stoneLight: new THREE.MeshStandardMaterial({
      color: 0xc0a17a, roughness: 0.78,
    }),
    stoneDark: new THREE.MeshStandardMaterial({
      color: 0x514033, roughness: 0.85,
    }),
    wall: new THREE.MeshStandardMaterial({
      color: 0x332820, roughness: 0.88,
    }),
    black: new THREE.MeshStandardMaterial({
      color: 0x090d12, roughness: 0.48, metalness: 0.25,
    }),
    gold: new THREE.MeshStandardMaterial({
      color: 0xd6a45d, roughness: 0.28, metalness: 0.72,
      emissive: 0x5a2e08, emissiveIntensity: 0.35,
    }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x9edbe0, roughness: 0.08, metalness: 0.05,
      transmission: 0.72, transparent: true, opacity: 0.22,
      thickness: 0.12, ior: 1.25,
    }),
    screen: new THREE.MeshBasicMaterial({ color: 0x00b9d3 }),
    darkScreen: new THREE.MeshStandardMaterial({
      color: 0x071b24, emissive: 0x003b49, emissiveIntensity: 0.8,
    }),
  };

  const addBox = (
    name: string, w: number, h: number, d: number,
    x: number, y: number, z: number, material: THREE.Material,
  ) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  };

  const addGlow = (
    name: string, w: number, h: number, d: number,
    x: number, y: number, z: number, color = 0xffbd68,
  ) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshBasicMaterial({ color }),
    );
    mesh.name = name;
    mesh.position.set(x, y, z);
    root.add(mesh);
    return mesh;
  };

  // Main hall: dimensions 24 x 14 x 32. Visitor enters from z = 13.
  addBox("Polished dark marble floor", 24, 0.35, 32, 0, -0.2, 0, mats.floor);
  addBox("Rear feature wall", 24, 10, 0.7, 0, 5, -15.7, mats.wall);
  addBox("Left wall", 0.7, 10, 32, -12, 5, 0, mats.wall);
  addBox("Right wall", 0.7, 10, 32, 12, 5, 0, mats.wall);
  addBox("Ceiling", 24, 0.5, 32, 0, 10, 0, mats.black);

  // Reflective inlaid floor lines and central Iraq medallion.
  const floorRing = new THREE.Mesh(
    new THREE.TorusGeometry(4.25, 0.075, 12, 128),
    mats.floorGold,
  );
  floorRing.name = "Golden floor medallion ring";
  floorRing.rotation.x = -Math.PI / 2;
  floorRing.position.set(0, 0.015, 3.1);
  root.add(floorRing);

  // Stylized Iraq outline, extruded slightly above the floor.
  const iraqShape = new THREE.Shape();
  iraqShape.moveTo(-0.55, 2.0);
  iraqShape.lineTo(0.35, 2.25);
  iraqShape.lineTo(0.75, 1.65);
  iraqShape.lineTo(1.25, 1.25);
  iraqShape.lineTo(1.05, 0.55);
  iraqShape.lineTo(1.45, -0.15);
  iraqShape.lineTo(0.9, -0.7);
  iraqShape.lineTo(0.75, -1.45);
  iraqShape.lineTo(0.1, -1.8);
  iraqShape.lineTo(-0.55, -1.5);
  iraqShape.lineTo(-0.95, -0.85);
  iraqShape.lineTo(-1.35, -0.4);
  iraqShape.lineTo(-1.05, 0.35);
  iraqShape.lineTo(-1.2, 1.0);
  iraqShape.lineTo(-0.65, 1.35);
  iraqShape.closePath();

  const iraq = new THREE.Mesh(
    new THREE.ExtrudeGeometry(iraqShape, {
      depth: 0.08, bevelEnabled: true, bevelSegments: 2,
      steps: 1, bevelSize: 0.06, bevelThickness: 0.035,
    }),
    new THREE.MeshStandardMaterial({
      color: 0xc4a77d, roughness: 0.48, metalness: 0.12,
      emissive: 0x38200b, emissiveIntensity: 0.18,
    }),
  );
  iraq.name = "Iraq map floor inlay";
  iraq.rotation.x = -Math.PI / 2;
  iraq.position.set(0, 0.035, 3.1);
  root.add(iraq);

  // Massive carved stone columns along both sides.
  function makeColumn(x: number, z: number, height = 8.6, radius = 1.05) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.name = "Assyrian carved sandstone column";

    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.78, radius, height, 32, 1),
      mats.stoneLight,
    );
    shaft.position.y = height / 2;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    group.add(shaft);

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 1.2, radius * 1.28, 0.42, 32),
      mats.stone,
    );
    base.position.y = 0.21;
    group.add(base);

    const capital = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 1.12, radius * 0.84, 0.5, 32),
      mats.stone,
    );
    capital.position.y = height - 0.05;
    group.add(capital);

    // Repeated raised bands suggest carved ornamental registers.
    for (let i = 0; i < 4; i++) {
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(radius * 0.83, 0.055, 8, 48),
        mats.gold,
      );
      band.rotation.x = Math.PI / 2;
      band.position.y = 1.1 + i * 2.25;
      group.add(band);
    }

    // Vertical relief ribs create a carved-stone rhythm without external assets.
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const rib = new THREE.Mesh(
        new THREE.BoxGeometry(0.07, height * 0.62, 0.09),
        mats.stone,
      );
      rib.position.set(
        Math.cos(a) * radius * 0.77,
        height * 0.53,
        Math.sin(a) * radius * 0.77,
      );
      rib.rotation.y = -a;
      group.add(rib);
    }
    root.add(group);
  }

  [-10.5, 10.5].forEach((x) => {
    [-11.5, -4.5, 3.5, 11.2].forEach((z, index) => {
      makeColumn(x, z, index === 0 || index === 3 ? 9.2 : 7.6,
        index === 0 || index === 3 ? 1.12 : 0.82);
    });
  });

  // Back-wall central monumental frame and digital history screen.
  addBox("Central display dark frame", 7.8, 4.65, 0.42, 0, 5.35, -15.18, mats.black);
  addBox("Central digital history screen", 7.15, 3.95, 0.08, 0, 5.4, -14.92, mats.darkScreen);
  addGlow("Screen cyan upper light", 6.95, 0.035, 0.025, 0, 7.32, -14.84, 0x24d6e8);
  addGlow("Screen cyan lower light", 6.95, 0.025, 0.025, 0, 3.46, -14.84, 0x24d6e8);

  // Side niches with framed ancient-city panels.
  [-8.1, 8.1].forEach((x, i) => {
    addBox(`Ancient city mural backing ${i}`, 4.0, 5.4, 0.22, x, 5.1, -15.1, mats.stoneDark);
    addBox(`Ancient city mural inset ${i}`, 3.62, 4.95, 0.05, x, 5.15, -14.94, mats.wall);
    addGlow(`Mural left gold edge ${i}`, 0.045, 5.1, 0.05, x - 1.92, 5.1, -14.85);
    addGlow(`Mural right gold edge ${i}`, 0.045, 5.1, 0.05, x + 1.92, 5.1, -14.85);
    addGlow(`Mural top gold edge ${i}`, 3.9, 0.045, 0.05, x, 7.65, -14.85);
  });

  // Pedestals and glass artifact cases on both sides.
  function displayCase(x: number, z: number, index: number) {
    addBox(`Artifact pedestal ${index}`, 2.15, 0.85, 1.55, x, 0.42, z, mats.stoneDark);
    addBox(`Artifact plinth gold trim ${index}`, 2.2, 0.07, 1.6, x, 0.84, z, mats.gold);

    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(2.05, 1.65, 1.45),
      mats.glass,
    );
    glass.name = `Glass artifact vitrine ${index}`;
    glass.position.set(x, 1.72, z);
    glass.castShadow = true;
    root.add(glass);

    addBox(`Artifact silhouette ${index}`, 0.62, 0.85, 0.42,
      x, 1.38, z, mats.stoneLight);
    addGlow(`Vitrine warm light ${index}`, 1.8, 0.025, 0.025,
      x, 2.52, z - 0.7, 0xffd18a);
  }
  displayCase(-7.8, -8.4, 1);
  displayCase(7.8, -8.4, 2);
  displayCase(-7.8, 0.2, 3);
  displayCase(7.8, 0.2, 4);

  // Interactive-looking touchscreen kiosks at the entrance sides.
  function kiosk(x: number, z: number, index: number) {
    const stand = addBox(`Interactive kiosk stand ${index}`, 1.0, 1.45, 0.8,
      x, 0.72, z, mats.black);
    stand.rotation.x = -0.12;
    const screen = addBox(`Interactive cyan kiosk screen ${index}`, 1.12, 0.82, 0.08,
      x, 1.65, z - 0.06, mats.darkScreen);
    screen.rotation.x = -0.3;
    addGlow(`Kiosk gold rim ${index}`, 1.18, 0.045, 0.06,
      x, 2.08, z - 0.04, 0xffbd68);
  }
  kiosk(-9.7, 10.3, 1);
  kiosk(9.7, 10.3, 2);

  // Palm-tree-inspired metal silhouettes beside the central screen.
  function palm(x: number, z: number) {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.16, 2.6, 10),
      mats.gold,
    );
    trunk.position.set(x, 1.3, z);
    root.add(trunk);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const frond = new THREE.Mesh(
        new THREE.BoxGeometry(0.09, 0.08, 1.25),
        mats.gold,
      );
      frond.position.set(x + Math.cos(a) * 0.58, 2.55, z + Math.sin(a) * 0.58);
      frond.rotation.y = -a;
      frond.rotation.x = -0.22;
      root.add(frond);
    }
  }
  palm(-4.9, -13.8);
  palm(4.9, -13.8);

  // Ceiling beams and continuous warm architectural light strips.
  for (let i = 0; i < 5; i++) {
    const z = -13 + i * 6.2;
    addBox(`Ceiling cross beam ${i}`, 23.5, 0.12, 0.22, 0, 9.65, z, mats.stoneDark);
    addGlow(`Ceiling warm strip ${i}`, 21.5, 0.045, 0.055, 0, 9.56, z, 0xffc477);
  }
  [-11.55, 11.55].forEach((x, i) => {
    addGlow(`Side perimeter light ${i}`, 0.055, 0.055, 29, x, 0.04, 0, 0xffbd68);
  });

  // Soft architectural lighting. Existing app lighting can remain enabled.
  const ambient = new THREE.AmbientLight(0xffd9b2, 1.15);
  ambient.name = "Museum warm ambient light";
  root.add(ambient);

  const central = new THREE.PointLight(0xffc477, 95, 34, 2);
  central.position.set(0, 8.3, -4);
  central.name = "Central golden museum light";
  root.add(central);

  const screenLight = new THREE.PointLight(0x16c9e2, 26, 15, 2);
  screenLight.position.set(0, 5.4, -11.8);
  screenLight.name = "Digital screen cyan spill";
  root.add(screenLight);

  [-9, 9].forEach((x) => {
    const light = new THREE.PointLight(0xffc477, 38, 14, 2);
    light.position.set(x, 6.5, -7);
    root.add(light);
  });

  return root;
}

/** Call this when replacing the environment to release GPU resources. */
export function disposeMuseumEnvironment(group: THREE.Group): void {
  group.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => material.dispose());
    }
  });
  group.parent?.remove(group);
}
