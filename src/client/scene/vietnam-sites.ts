import * as THREE from "three";
import { bake } from "./Landmarks.js";
import { tiledRoof } from "./vietnam-houses.js";

// Toy-scale silhouettes, in hundredths of a board unit. Front is +Z.
export function siteGeometry(place: string, concertColor?: string) {
  const pieces: Parameters<typeof bake>[0][number][] = [];
  const stone = "#b3aca0",
    white = "#fff3d1",
    sun = "#ffbf39",
    red = "#c73621",
    wood = "#733823",
    ink = "#184251",
    water = "#31bcd0",
    green = "#44844a",
    brick = "#b45131";
  function box(
    c: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tilt = 0,
  ) {
    pieces.push({
      geometry: new THREE.BoxGeometry(w, h, d),
      position: [x, y + h / 2, z],
      rotation: [0, 0, tilt],
      color: c,
    });
  }
  function round(
    c: string,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    top = r,
    sides = 12,
  ) {
    pieces.push({
      geometry: new THREE.CylinderGeometry(top, r, h, sides),
      position: [x, y + h / 2, z],
      color: c,
    });
  }
  function roof(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c = red,
  ) {
    const edge =
      c === sun ? "#ffdb72" : c === "#268276" ? "#4eaf93" : "#ffab55";
    curve(
      edge,
      0.85,
      [x - w * 0.33, y + h * 1.23, z],
      [x - w * 0.21, y + h * 1.02, z],
      [x + w * 0.21, y + h * 1.02, z],
      [x + w * 0.33, y + h * 1.23, z],
    );
    for (const sign of [-1, 1]) {
      curve(
        wood,
        0.84,
        [x - w * 0.5, y + h * 0.29, z + sign * d * 0.5],
        [x - w * 0.35, y + h * 0.06, z + sign * d * 0.5],
        [x + w * 0.35, y + h * 0.06, z + sign * d * 0.5],
        [x + w * 0.5, y + h * 0.29, z + sign * d * 0.5],
      );
      for (let j = -3; j <= 3; j++)
        curve(
          c === sun ? "#e59419" : "#923b24",
          0.38,
          [x + w * j * 0.065, y + h, z],
          [x + w * j * 0.093, y + h * 0.35, z + sign * d * 0.27],
          [x + w * j * 0.116, y + h * 0.08, z + sign * d * 0.49],
        );
      for (const dir of [-1, 1])
        curve(
          edge,
          0.68,
          [x + dir * w * 0.25, y + h, z],
          [x + dir * w * 0.37, y + h * 0.38, z + sign * d * 0.28],
          [x + dir * w * 0.5, y + h * 0.32, z + sign * d * 0.5],
        );
    }
    pieces.push({
      geometry: tiledRoof(),
      position: [x, y, z],
      scale: [w, h, d],
      color: c,
    });
  }
  function ball(
    c: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    pieces.push({
      geometry: new THREE.SphereGeometry(1, 10, 7),
      color: c,
      position: [x, y, z],
      scale: [w, h, d],
    });
  }
  function curve(c: string, r: number, ...path: [number, number, number][]) {
    pieces.push({
      geometry: new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p))),
        Math.max(8, path.length * 3),
        r,
        6,
        false,
      ),
      color: c,
    });
  }
  function rock(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: string,
  ) {
    const g = new THREE.DodecahedronGeometry(1, 0);
    const pos = g.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i),
        v = pos.getY(i),
        t = pos.getZ(i),
        k = 1 + 0.15 * Math.sin(8 * u + 3 * v + 5 * t + x);
      pos.setXYZ(i, u * k + v * 0.14, v, t * k);
    }
    g.computeVertexNormals();
    pieces.push({
      geometry: g,
      position: [x, y, z],
      scale: [w, h, d],
      color: c,
    });
  }
  function palm(x: number, z: number) {
    curve("#95602b", 1.2, [x, 1, z], [x - 2, 10, z], [x, 20, z]);
    for (let j = 0; j < 6; j++) {
      const a = (j * Math.PI) / 3;
      curve(
        j % 2 ? green : "#8dbb43",
        1.6,
        [x, 20, z],
        [x + 5 * Math.cos(a), 22, z + 5 * Math.sin(a)],
        [x + 9 * Math.cos(a), 17, z + 9 * Math.sin(a)],
      );
    }
  }
  function arch(
    c: string,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
  ) {
    const outline = new THREE.Shape();
    outline.moveTo(-r, 0);
    outline.lineTo(-r, h);
    outline.absarc(0, h, r, Math.PI, 0, true);
    outline.lineTo(r, 0);
    outline.closePath();
    pieces.push({
      geometry: new THREE.ExtrudeGeometry(outline, {
        depth: 0.7,
        bevelEnabled: false,
        curveSegments: 8,
      }),
      color: c,
      position: [x, y, z],
    });
  }
  function front(
    c: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    n = 3,
  ) {
    box(c, x, y, z, w, h, d);
    const face = z + d / 2;
    box(white, x, y + h * 0.86, z, w + 1, Math.min(h * 0.1, 1.5), d + 2);
    box(wood, x, y, z, w + 1, 1, d + 1);
    for (let i = 0; i < n; i++) {
      const dx = x + w * ((i + 0.5) / n - 0.5),
        r = Math.min((w / n) * 0.31, h * 0.21);
      arch(white, dx, y + 1, face, r + 0.65, h * 0.43);
      arch(ink, dx, y + 1, face + 0.72, r, h * 0.43);
      box("#ae7545", dx, y + 1, face + 1.55, 0.65, h * 0.43 + r, 0.5);
      box(sun, dx, y + h * 0.41, face + 1.55, r * 2, 0.6, 0.5);
    }
    for (const sign of [-1, 1]) {
      round(white, x + sign * (w * 0.5 - 1), y, face, 1.1, h);
      for (const step of [-1, 1])
        box(
          ink,
          x + (sign * w) / 2,
          y + h * 0.25,
          z + step * d * 0.21,
          0.6,
          h * 0.42,
          d * 0.18,
        );
    }
  }
  function flag(x: number, y: number, h: number) {
    round(white, x, y, 0, 1, h);
    box("#e32418", x + 9, y + h - 12, 0, 18, 12, 1);
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5,
        r = i % 2 ? 1.6 : 4;
      star.lineTo(Math.sin(a) * r, Math.cos(a) * r);
    }
    star.closePath();
    pieces.push({
      geometry: new THREE.ExtrudeGeometry(star, {
        depth: 1.6,
        bevelEnabled: false,
      }),
      position: [x + 9, y + h - 6, -0.8],
      color: "#ffdf22",
    });
  }
  function clock(x: number, y: number, z: number) {
    pieces.push({
      geometry: new THREE.CylinderGeometry(5, 5, 1, 16),
      color: white,
      position: [x, y, z],
      rotation: [Math.PI / 2, 0, 0],
    });
    box(ink, x, y, z + 1, 1, 4, 1);
    box(ink, x + 1.5, y, z + 1, 3, 1, 1);
  }
  function lagoon(w: number, d: number) {
    const shape = new THREE.Shape();
    const r = 6;
    shape.moveTo(-w / 2 + r, -d / 2);
    shape.lineTo(w / 2 - r, -d / 2);
    shape.quadraticCurveTo(w / 2, -d / 2, w / 2, -d / 2 + r);
    shape.lineTo(w / 2, d / 2 - r);
    shape.quadraticCurveTo(w / 2, d / 2, w / 2 - r, d / 2);
    shape.lineTo(-w / 2 + r, d / 2);
    shape.quadraticCurveTo(-w / 2, d / 2, -w / 2, d / 2 - r);
    shape.lineTo(-w / 2, -d / 2 + r);
    shape.quadraticCurveTo(-w / 2, -d / 2, -w / 2 + r, -d / 2);
    pieces.push({
      geometry: new THREE.ExtrudeGeometry(shape, {
        depth: 2,
        bevelThickness: 0.5,
        bevelSize: 0.6,
        bevelSegments: 2,
      }),
      rotation: [-Math.PI / 2, 0, 0],
      position: [0, 0.5, 0],
      color: water,
    });
    for (const sign of [-1, 1])
      for (let i = -1; i <= 1; i++) {
        const x = i * w * 0.29,
          z = sign * (d / 2 - 3);
        curve(
          "#abf4f1",
          0.34,
          [x - 5, 3.1, z],
          [x - 2, 3.1, z + 0.55],
          [x + 2, 3.1, z - 0.6],
          [x + 5, 3.1, z],
        );
      }
  }
  function boat(x: number, z: number, c: string) {
    ball(wood, x, 5, z, 16, 3.6, 5);
    curve(
      "#c8843c",
      1,
      [x - 16, 9, z],
      [x - 9, 6, z],
      [x + 10, 6, z],
      [x + 16, 10, z],
    );
    box(c, x - 4, 6, z, 14, 6, 9);
    box(white, x - 4, 12, z, 16, 1, 11);
    for (let i = 0; i < 3; i++)
      round(i === 1 ? green : sun, x + 6 + i * 3, 6, z, 2, 3);
  }
  function gate(x: number, y: number, w: number, h: number, c: string) {
    const facade = new THREE.Shape();
    facade.moveTo(-w / 2, 0);
    const entrances = w > 70 ? [-w * 0.32, 0, w * 0.32] : [0];
    for (const dx of entrances) {
      const r = dx === 0 ? 6.5 : 4.5,
        top = h * 0.44;
      facade.lineTo(dx - r, 0);
      facade.lineTo(dx - r, top);
      facade.absarc(dx, top, r, Math.PI, 0, true);
      facade.lineTo(dx + r, 0);
      for (let i = 0; i <= 8; i++) {
        const angle = (i * Math.PI) / 8;
        box(
          i % 2 ? white : "#e2b980",
          x + dx + (r + 1) * Math.cos(angle),
          y + top - 1 + (r + 1) * Math.sin(angle),
          13,
          2.5,
          2.5,
          1.8,
          angle,
        );
      }
      for (const sign of [-1, 1])
        box(white, x + dx + sign * (r + 1), y, 13, 2, top, 2);
    }
    facade.lineTo(w / 2, 0);
    facade.lineTo(w / 2, h);
    facade.lineTo(-w / 2, h);
    facade.closePath();
    pieces.push({
      geometry: new THREE.ExtrudeGeometry(facade, {
        depth: 24,
        bevelThickness: 0.45,
        bevelSize: 0.45,
        bevelSegments: 1,
        curveSegments: 10,
      }),
      position: [x, y, -12],
      color: c,
    });
    box(white, x, y + h, 0, w + 3, 2, 28);
    box(wood, x, y + h - 2, 0, w + 1, 1, 26);
    for (let i = 0; i < 12; i++)
      box(c, x + ((i - 5.5) * w) / 12, y + h + 2, 12, w / 19, 2, 2);
  }
  // The miniature gardens stay inside the property band.
  function tree(x: number, z: number, h: number, flower = false) {
    if (place === "Hà Nội" || place === "Hội An") {
      rock(x, 2, z, 6.2, 3.5, 5.3, "#83947a");
      ball("#73a747", x, 4.3, z, 4.5, 1.4, 4);
    }
    const foliage = flower
      ? ["#a62c63", "#ea5181", "#ff98af"]
      : ["#17634a", "#398646", "#80bc49"];
    round("#744529", x, 0, z, 1.35, h * 0.72, 0.83, 7);
    for (const side of [-1, 1])
      curve(
        "#744529",
        0.72,
        [x, h * 0.28, z],
        [x + side * 2, h * 0.5, z],
        [x + side * 4, h * 0.6, z],
      );
    for (const [dx, dy, dz, r, i] of [
      [0, 0.62, 0, 6, 0],
      [-3.5, 0.68, 1, 4.6, 1],
      [3, 0.72, 1, 4.4, 1],
      [0, 0.88, 0, 4.8, 2],
      [-1, 0.75, 3, 3, 2],
    ]) {
      pieces.push({
        geometry: new THREE.IcosahedronGeometry(1, 1),
        position: [x + dx, h * dy, z + dz],
        scale: [r, r * 0.95, r * 0.9],
        color: foliage[i],
      });
    }
  }
  function lantern(x: number, y: number, z: number) {
    round(wood, x, y, z, 0.32, 4);
    ball("#eb3928", x, y - 2, z, 1.72, 2.25, 1.72);
    for (const dy of [-4, 0]) round("#ffd161", x, y + dy, z, 1.05, 0.55);
    round("#ffb626", x, y - 6, z, 0.28, 2);
  }
  function terrace(w: number) {
    box("#a99273", 0, 0.06, 0, w, 1.3, 36);
    box("#e5cc99", 0, 1.36, 0, w - 0.7, 0.6, 35.5);
    for (const side of [-1, 1]) {
      const x = side * (w / 2 - 5);
      box("#658c44", x, 2, 0, 9, 1, 33);
      for (let k = -2; k <= 2; k++)
        ball(k % 2 ? "#328053" : "#7ba83d", x, 3.3, k * 6, 3.6, 2.45, 3.45);
      for (let j = 0; j < 5; j++)
        ball(
          j % 2 ? "#fff1aa" : "#f78872",
          x + 1.7 * Math.sin(j * 3),
          5.6,
          8 + j * 1.8,
          1,
          0.94,
          1,
        );
    }
  }
  switch (place) {
    case "Nhà tù Hỏa Lò": {
      const ochre = "#e4ab51",
        iron = "#302f34";
      box("#ad8972", 0, 0, 0, 88, 3, 35);
      box("#e8d3b5", 0, 3, 0, 86, 1, 34);
      for (const side of [-1, 1]) {
        const x = side * 29;
        box(ochre, x, 4, -2, 26, 26, 18);
        box("#a1643a", x, 4, -2, 26, 5, 19);
        box("#824232", x, 30, -2, 27, 2, 20);
        box(iron, x, 15, 7.5, 11, 8, 1);
        for (let j = -2; j <= 2; j++)
          box("#97918a", x + j * 2, 15, 8.2, 0.6, 8, 0.7);
        box(white, x, 23, 8, 13, 1.4, 2);
        for (let j = -2; j <= 2; j++)
          pieces.push({
            geometry: new THREE.TorusGeometry(2.8, 0.32, 4, 12),
            position: [x + j * 5, 34, 4],
            color: iron,
          });
        box(ochre, side * 16, 4, 0, 6, 41, 24);
        box("#bf6a36", side * 16, 43, 0, 8, 3, 26);
        box(white, side * 16, 39, 0, 7, 2, 25);
        ball("#ffe8a3", side * 16, 25, 14, 1.7, 2.6, 1.7);
      }
      box(ochre, 0, 4, 0, 29, 38, 22);
      arch("#f8dc95", 0, 4, 11.2, 12.7, 15);
      arch(iron, 0, 4, 12, 11, 15);
      for (let j = -5; j <= 5; j++)
        box(
          "#54565a",
          j * 2,
          5,
          13,
          0.65,
          14 + Math.sqrt(121 - j * j * 4),
          0.8,
        );
      box(iron, 0, 18, 13.6, 22, 1.4, 1);
      box(iron, 0, 4, 13.6, 1.6, 23, 1);
      box("#a65835", 0, 42, 0, 31, 2, 23);
      box(white, 0, 40, 0, 30, 1, 23);
      box("#642a23", 0, 32, 12, 24, 6, 1);
      for (const side of [-1, 1]) {
        tree(side * 38, -10, 33);
        ball("#548746", side * 37, 6, 12, 5, 4, 4);
      }
      break;
    }
    case "ConcertSinger":
    case "ConcertHost":
    case "Concert": {
      const night = "#271448",
        plum = "#592691",
        cyan = "#44f5ff",
        pink = "#ff439b",
        gold = "#ffca38",
        hair = "#78254f",
        face = "#ffbf86";
      function star(x: number, y: number, z: number, r: number, c: string) {
        const path = new THREE.Shape();
        for (let i = 0; i < 10; i++) {
          const a = (i * Math.PI) / 5,
            k = i % 2 ? r * 0.49 : r;
          path.lineTo(Math.sin(a) * k, Math.cos(a) * k);
        }
        path.closePath();
        pieces.push({
          geometry: new THREE.ExtrudeGeometry(path, {
            depth: 1.5,
            bevelSize: 0.42,
            bevelThickness: 0.38,
            bevelSegments: 2,
          }),
          color: c,
          position: [x, y, z],
        });
      }
      function deck(y: number, r: number, h: number, c: string) {
        pieces.push({
          geometry: new THREE.CylinderGeometry(r, r, h, 48),
          color: c,
          position: [0, y + h / 2, 0],
          scale: [1, 1, 0.54],
        });
      }
      if (place !== "ConcertSinger") {
        if (concertColor) {
          // A tiered podium fills the buildable strip. Bake its steps, footlights and
          // painted fascia into the same draw as the arch, leaving the price strip free.
          box("#201239", 0, -8, 1, 95, 8, 52);
          box(concertColor, 0, -6.8, 1, 95.3, 5.5, 52.5);
          box(gold, 0, -1.4, 1, 95.4, 1.2, 52.8);
          box("#402071", 0, -0.2, 1, 94, 1, 52);
          for (const side of [-1, 1]) {
            box(plum, side * 39, 0, 16, 15, 4, 19);
            box(cyan, side * 39, 4, 16, 15, 1, 19);
            box(night, side * 39, 5, 16, 14, 1, 18);
            for (let j = 0; j < 4; j++)
              box(j % 2 ? pink : cyan, side * 39, 6, 10 + j * 4, 12, 0.5, 2);
            for (let j = 0; j < 5; j++)
              box(
                j % 2 ? "#ffe7a2" : "#ffffff",
                side * (22 + j * 5.2),
                -5.5,
                27.4,
                2.8,
                2.5,
                0.6,
              );
            for (let j = 0; j < 3; j++) {
              const px = side * (40 + j * 2.8);
              box("#35205c", px, 0, -15, 2.6, 37 - j * 5, 6);
              box(j % 2 ? pink : cyan, px, 3, -11.7, 1.5, 34 - j * 5, 0.6);
            }
          }
          for (let j = 0; j < 3; j++) {
            box(
              j === 1 ? plum : night,
              0,
              -6 + j * 3.2,
              28 - j * 1.5,
              39 - j * 3,
              3.2,
              3.6,
            );
            box(
              j === 1 ? pink : gold,
              0,
              -3.3 + j * 3.2,
              29.8 - j * 1.5,
              39 - j * 3,
              0.65,
              0.4,
            );
          }
        }
        deck(0, 46, 5, night);
        deck(4, 46.3, 1.5, cyan);
        deck(5.5, 44, 3.5, plum);
        deck(8, 44.4, 1.4, pink);
        deck(9.4, 42, 1, night);
        // Concentric neon proscenium around a scalloped LED wall.
        for (const [r, c, z] of [
          [34, night, -9],
          [31, plum, -7],
          [25, night, -5],
        ] as const) {
          const shape = new THREE.Shape();
          shape.moveTo(-r, 10);
          shape.lineTo(-r, 23);
          shape.absarc(0, 23, r, Math.PI, 0, true);
          shape.lineTo(r, 10);
          shape.closePath();
          pieces.push({
            geometry: new THREE.ExtrudeGeometry(shape, {
              depth: 2,
              bevelThickness: 0.4,
              bevelSize: 0.5,
              bevelSegments: 2,
            }),
            position: [0, 0, z],
            color: c,
          });
        }
        for (const [r, c, z] of [
          [33, pink, -6],
          [29, cyan, -4],
          [25, "#b77aff", -2],
        ] as const) {
          pieces.push({
            geometry: new THREE.TorusGeometry(r, 1.15, 8, 36, Math.PI),
            position: [0, 23, z],
            color: c,
          });
          for (const s of [-1, 1]) round(c, s * r, 10, z, 1.15, 13);
        }
        for (let i = 0; i <= 14; i++) {
          const a = (i * Math.PI) / 14;
          ball(
            i % 2 ? white : gold,
            36 * Math.cos(a),
            23 + 36 * Math.sin(a),
            -6,
            1.4,
            1.4,
            1.4,
          );
        }
        star(0, 56, -2, 10, gold);
        star(0, 56, 0.1, 5.7, "#fff3a6");
        for (const s of [-1, 1]) {
          star(s * 17, 40, 0, 3.4, white);
          star(s * 24, 53, -3, 4.7, pink);
          if (place === "Concert")
            for (let i = 0; i < 5; i++) {
              const h = [5, 8, 6, 9, 4][i];
              for (let j = 0; j < h; j++)
                box(
                  j < 3 ? cyan : j < 6 ? "#c763ff" : pink,
                  s * (10 + 3.3 * i),
                  11 + j * 2.55,
                  -1,
                  2.45,
                  1.84,
                  1,
                );
            }
          const x = s * 34;
          box(night, x, 8, 4, 14, 26, 12);
          box(plum, x, 32, 4, 15, 2, 13);
          for (const y of [15, 26]) {
            for (const [r, z, c] of [
              [5.6, 10.5, cyan],
              [4.8, 11, night],
              [3.5, 11.4, "#654096"],
              [2, 12, "#160c35"],
            ] as const)
              pieces.push({
                geometry: new THREE.CylinderGeometry(r, r, 1, 24),
                color: c,
                position: [x, y, z],
                rotation: [Math.PI / 2, 0, 0],
              });
          }
          ball(night, x, 37, 4, 5, 5, 4);
          ball(s > 0 ? pink : cyan, x, 38, 7, 3.4, 3.4, 1.8);
          for (let i = 0; i < 4; i++) {
            const a = 0.33 + i * 0.28;
            ball(
              i % 2 ? gold : white,
              42 * Math.sin(a) * s,
              10.5,
              22 * Math.cos(a),
              1.24,
              1.24,
              1.24,
            );
          }
        }
      }
      if (place === "ConcertHost") break;
      // Soloist with twin buns, enamel boots and a handheld microphone.
      if (place === "Concert") {
        round(plum, 0, 10, 10, 12, 2);
        round(gold, 0, 12, 10, 12, 1);
      }
      for (const s of [-1, 1]) {
        round(white, s * 3, 13, 10, 1.65, 7);
        ball(night, s * 3, 14, 11, 2.3, 1.75, 3);
        ball(hair, s * 8, 37, 8, 4.5, 4.5, 4.5);
        ball(pink, s * 7, 39, 10, 2.6, 2.6, 2.6);
      }
      round(pink, 0, 19, 10, 7, 6, 3, 18);
      round(gold, 0, 19, 10, 7.2, 1, 7.1);
      round(white, 0, 24, 10, 3.5, 4, 5);
      ball(hair, 0, 33, 9, 9.3, 9.1, 8.2);
      ball(face, 0, 32, 11.6, 8.3, 7.7, 7.1);
      for (const s of [-1, 1]) {
        ball(hair, s * 4.1, 37.6, 15, 4.54, 2.82, 2.35);
        ball(night, s * 3, 32, 18.2, 0.88, 1.32, 0.56);
        ball(white, s * 3 + 0.22, 32.45, 18.7, 0.32, 0.32, 0.22);
        ball("#ff826d", s * 4.6, 30.5, 17.4, 1.16, 0.61, 0.46);
      }
      star(6, 37, 17.4, 2.4, gold);
      ball("#96224a", 0, 29.7, 18.3, 1.22, 1.06, 0.54);
      curve(face, 1.6, [-4, 26, 10], [-9, 29, 12], [-13, 36, 12]);
      ball(face, -13, 36, 12, 1.95, 1.95, 1.95);
      curve(face, 1.65, [4, 26, 10], [8, 23, 14], [5, 26, 19]);
      curve(night, 1, [6, 24, 19], [4.5, 26.5, 19.5], [2.5, 29, 20]);
      ball("#6474a5", 2.5, 29, 20, 1.95, 1.95, 1.95);
      break;
    }
    case "Hà Nội":
      lagoon(79, 39);
      tree(-31, -8, 26);
      tree(-35, 2, 15, true);
      tree(32, -11, 18);
      for (const x of [-16, 16]) lantern(x, 40, 13);
      for (const x of [-21, 21]) {
        round(wood, x, 26, 0, 1, 7);
        round(sun, x, 33, 0, 1.45, 2, 0);
      }
      for (const z of [6, 14]) {
        curve("#b68b63", 0.7, [33, 10, z], [24, 19, z], [15, 28, z]);
        for (let j = 0; j < 4; j++)
          round("#e6d7b6", 33 - j * 6, 3 + j * 6, z, 0.65, 7);
      }

      round(stone, 0, 3, 0, 5, 21);
      round(white, 0, 20, 0, 8, 3, 12);
      for (const x of [-24, -16, -9, 8, 20]) {
        ball("#408457", x, 3.2, 11, 4, 0.6, 3);
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3;
          ball(
            i % 2 ? "#ff8aad" : "#ffc0ce",
            x + 1.16 * Math.cos(a),
            4.55,
            11 + 1.16 * Math.sin(a),
            0.95,
            1.3,
            0.95,
          );
        }
        ball(sun, x, 5.3, 11, 0.9, 0.8, 0.9);
      }
      for (const z of [-14, 14]) {
        for (let i = -3; i <= 3; i++) round(wood, i * 6, 26, z, 0.7, 6);
        box(wood, 0, 32, z, 40, 1, 1);
      }

      box(wood, 0, 23, 0, 42, 4, 29);
      for (const side of [-1, 1])
        box(wood, side * 8, 10, 0, 3, 17, 5, -side * 0.78);
      front(sun, 0, 27, 0, 33, 16, 21);
      roof(0, 43, 0, 55, 14, 37);
      for (const x of [-14, 14]) round(sun, x, 58, 0, 1.4, 3, 0);
      round(sun, 0, 57, 0, 2, 4, 0);
      for (let i = 0; i < 7; i++)
        box(stone, 30 - i * 3, 3 + i * 3, 10, 5, 4, 8);
      break;
    case "Đà Nẵng": {
      lagoon(87, 38);
      for (const z of [-9, 9]) {
        box("#f6deb3", 0, 15, z, 83, 1.2, 1);
        for (const x of [-36, -18, 0, 18]) {
          round(ink, x, 16, z, 0.36, 5);
          ball(white, x, 21, z, 0.8, 1, 0.8);
        }
      }
      for (const x of [-31, 0, 30]) {
        box("#c7dde2", x, 3, 0, 8, 2, 21);
        box("#b8ced5", x, 10, 0, 9, 2, 21);
      }

      for (const x of [-30, 0, 30]) box(stone, x, 3, 0, 5, 9, 19);
      box(ink, 0, 12, 0, 84, 4, 19);
      for (const z of [-8, 8]) {
        const pts = [];
        for (let i = 0; i <= 24; i++) {
          const x = i * 3 - 37,
            y = 19 + 15 * Math.sin((i * Math.PI) / 12) ** 2;
          pts.push(new THREE.Vector3(x, y, z));
          if (i % 3 === 0) box(sun, x, 16, z, 1.5, y - 16, 1.5);
        }
        pieces.push({
          geometry: new THREE.TubeGeometry(
            new THREE.CatmullRomCurve3(pts),
            36,
            2.7,
            6,
            false,
          ),
          color: "#ffac00",
        });
        curve(sun, 2.5, [32, 20, z], [34, 25, z * 0.6], [33, 30, 0]);
        for (let i = 0; i < 8; i++) {
          const x = i * 8 - 30;
          box(white, x, 16, 0, 4, 0.4, 0.65);
        }
      }
      ball(sun, 34, 30, 0, 7, 5.5, 6);
      ball("#ffa71b", 40, 27, 0, 6, 2.7, 4.6);
      ball(red, 40, 24, 0, 5.4, 1.4, 3.6);
      for (const d of [-1, 1]) {
        ball(white, 36, 32, 4.6 * d, 2.4, 2.3, 1.5);
        ball(ink, 37, 32, 5.7 * d, 1.1, 1.25, 0.9);
        curve(
          "#ed7214",
          1.3,
          [32, 33, 3 * d],
          [27, 38, 5 * d],
          [23, 40, 6 * d],
        );
        curve(
          "#ff8c17",
          0.8,
          [40, 27, 3 * d],
          [44, 22, 6 * d],
          [46, 26, 10 * d],
        );
        curve(sun, 1.2, [29, 34, 5 * d], [34, 35, 6 * d], [38, 34, 6 * d]);
        round(white, 41, 24, 3 * d, 0, 3, 1);
      }
      for (let j = 0; j < 4; j++)
        round("#f57c23", 26 - j * 4, 30 - j, 0, 2, 6, 0, 5);
      break;
    }
    case "TP.HCM":
      for (const x of [-34, 34]) {
        palm(x, 13);
        box("#efe6c1", x, 0, 13, 8, 3, 7);
      }
      for (const side of [-1, 1]) {
        box(white, side * 10, 1, 17, 2, 35, 2);
        box(white, side * 8, 17, 18, 4, 2, 2);
      }
      box(white, 0, 34, 7, 25, 2, 23);
      front(sun, 0, 0, -2, 78, 17, 25, 8);
      roof(0, 17, -2, 83, 11, 32);
      front("#ffda7a", 0, 0, 7, 22, 36, 20, 1);
      box(sun, 0, 18, 17, 21, 18, 2);
      clock(0, 27, 19);
      roof(0, 36, 7, 28, 11, 24);
      break;
    case "Huế":
      gate(0, 0, 78, 17, "#b48b6b");
      for (const x of [-32, -19, 19, 32]) lantern(x, 29, 11);
      for (const x of [-16, -9, 9, 16]) {
        round("#a61e20", x, 19, 12, 0.83, 14);
        round(sun, x, 31, 12, 1.35, 1.5);
      }
      for (const x of [-38, 38]) {
        tree(x, -12, 22);
        ball("#529242", x, 3, 13, 4, 4, 4);
      }
      for (const x of [-29, 0, 29]) {
        box("#1e544d", x, 13.6, 13, 10, 3, 1.1);
        for (let j = -1; j <= 1; j++)
          box(sun, x + j * 2.4, 14.3, 13.65, 1.2, 1.4, 0.3);
      }
      for (let j = 0; j < 3; j++)
        box("#d7c1a3", 0, j * 0.75, 17 - j * 1.6, 19 - j * 2, 0.8, 2.6);

      for (const x of [-29, 29]) {
        front(red, x, 19, 0, 17, 11, 20, 2);
        roof(x, 30, 0, 23, 9, 27, "#268276");
      }
      front(red, 0, 19, 0, 38, 14, 22, 5);
      roof(0, 33, 0, 48, 11, 32, sun);
      front(red, 0, 41, 0, 24, 8, 15);
      roof(0, 49, 0, 34, 10, 21, sun);
      break;
    case "Hội An":
      lagoon(83, 36);
      tree(-35, -10, 23, true);
      tree(35, -10, 25);
      for (const x of [-32, -16, 0, 16, 32]) {
        const y = 34 - 8 * (x / 32) ** 2;
        lantern(x, y, 14);
      }

      for (const x of [-28, 28, -12, 12]) box(stone, x, 3, 0, 6, 12, 20);
      for (let i = -2; i <= 2; i++) {
        const y = 18 - i * i * 1.5;
        box(wood, i * 15, y, 0, 16, 4, 22);
        for (const z of [-9, 9]) box(red, i * 15, y + 4, z, 3, 15, 3);
        roof(i * 15, y + 19, 0, 19, 9, 31, "#855541");
        ball(red, i * 15, y + 14, 12, 2.7, 3.5, 2.7);
        round(sun, i * 15, y + 8, 12, 0.65, 4);
        for (const z of [-10, 10]) {
          box(wood, i * 15, y + 9, z, 16, 1, 1);
          for (const dx of [-6, -3, 3, 6])
            round(wood, i * 15 + dx, y + 3, z, 0.55, 6);
        }
      }
      break;
    case "Hà Giang":
      round(green, 0, 0, 0, 24, 11, 15, 8);
      round(stone, 0, 11, 0, 14, 5, 14, 8);
      round("#cf6741", 0, 16, 0, 10, 26, 8, 8);
      round(white, 0, 42, 0, 12, 4, 12, 8);
      for (let j = 0; j < 8; j++) {
        const a = (j * Math.PI) / 4;
        round(white, 9 * Math.cos(a), 16, 9 * Math.sin(a), 0.75, 26);
        rock(16 * Math.sin(a), 5, 12 * Math.cos(a), 5, 6, 5, green);
      }
      flag(0, 46, 24);
      break;
    case "Sa Pa":
      front(stone, 0, 0, -3, 52, 23, 21, 5);
      roof(0, 23, -3, 59, 16, 28, "#465c72");
      front("#ccc3ad", 0, 0, 7, 17, 42, 15, 1);
      round(ink, 0, 42, 7, 14, 20, 0, 4);
      box(wood, 0, 60, 7, 1.8, 10, 2);
      box(wood, 0, 66, 7, 8, 2, 2);
      break;
    case "Hạ Long":
      lagoon(76, 34);
      for (const side of [-1, 1]) {
        const h = side > 0 ? 30 : 39;
        rock(side * 17, h * 0.53, 0, 12, h * 0.57, 13, "#597d7c");
        rock(side * 12, h * 0.79, 0, 11, h * 0.36, 10, "#879782");
        for (let j = 0; j < 5; j++)
          rock(
            side * (9 + j * 3),
            h * (0.94 + 0.12 * Math.sin(j)),
            j % 2 ? 3 : -2,
            5,
            6,
            6,
            j % 2 ? green : "#739842",
          );
        for (const z of [-10, 11]) rock(side * 19, 5, z, 6, 6, 4, "#657e70");
      }
      break;
    case "Cao Bằng":
      lagoon(80, 37);
      tree(-34, -7, 36);
      tree(33, -6, 32);
      for (let i = -2; i <= 2; i++) {
        const h = 39 - 5 * Math.abs(i);
        const x = i * 15;
        rock(x, h * 0.5, -6, 12, h * 0.59, 11, "#577f58");
        rock(x, h * 0.98, -7, 10, 6, 8, i % 2 ? green : "#7ca644");
        rock(x, h * 0.24, 5, 12, h * 0.31, 9, "#788472");
        for (let j = -2; j <= 2; j++) {
          const u = x + j * 2.45;
          curve(
            j % 2 ? "#a5edff" : "#eafffc",
            1.67,
            [u, h, -4],
            [u, h - 2, 3],
            [u, h * 0.52, 5],
            [u, h * 0.48, 11],
            [u, 4, 14],
          );
          ball(white, u, 3.8, 14, 3, 1.8 + Math.cos(j), 3);
        }
      }
      break;
    case "Ninh Bình":
      for (let i = 0; i < 7; i++) {
        const r = 20 - i * 1.6;
        round(brick, 0, i * 9, 0, r * 0.76, 7, r * 0.72, 8);
        round("#694437", 0, i * 9 + 7, 0, r, 3, r * 0.6, 8);
      }
      for (let i = 0; i < 7; i++) {
        const r = 20 - i * 1.6;
        for (let j = 0; j < 8; j++) {
          const a = (j * Math.PI) / 4;
          round(
            sun,
            r * 0.75 * Math.cos(a),
            i * 9,
            r * 0.75 * Math.sin(a),
            0.6,
            7,
          );
        }
      }
      round(sun, 0, 64, 0, 3, 9, 0);
      break;
    case "Thanh Hóa":
      gate(0, 0, 77, 28, "#8b9389");
      for (const x of [-25, 25]) {
        round(stone, x, 30, 0, 7, 2);
      }
      for (let i = -3; i <= 3; i++) box(stone, i * 11, 30, 0, 9, 3, 22);
      break;
    case "Vinh":
      gate(0, 0, 62, 20, brick);
      front("#ecb072", 0, 22, 0, 26, 14, 20, 1);
      roof(0, 36, 0, 35, 10, 26, "#5f514e");
      for (const x of [-26, 26]) box(white, x, 22, 0, 6, 5, 24);
      break;
    case "Đồng Hới":
      gate(0, 0, 55, 24, "#db9244");
      for (const x of [-17, 17]) box(white, x, 0, 13, 4, 25, 3);
      roof(0, 26, 0, 57, 9, 30);
      front(sun, 0, 33, 0, 25, 11, 15);
      roof(0, 44, 0, 32, 8, 21);
      break;
    case "Hải Phòng":
      front("#efbb56", 0, 0, 0, 70, 30, 24, 7);
      roof(0, 30, 0, 73, 11, 30, brick);
      for (const x of [-18, -6, 6, 18]) round(white, x, 3, 14, 2, 25);
      box(white, 0, 28, 14, 47, 4, 7);
      roof(0, 32, 11, 48, 13, 10, white);
      clock(0, 36, 16);
      break;
    case "Quy Nhơn":
      for (const x of [-17, 17]) {
        const h = x < 0 ? 35 : 29;
        front(brick, x, 0, 0, 26, h, 25, 1);
        for (const side of [-1, 1])
          box("#f68a4a", x + side * 11, 0, 13, 3, h, 3);
        for (let i = 0; i < 4; i++) {
          const r = 14 - i * 2.7;
          box(i % 2 ? brick : "#da7442", x, h + i * 5, 0, 2 * r, 5, 2 * r);
          for (const sign of [-1, 1])
            round("#ed9e59", x + sign * r, h + i * 5, r, 2.5, 7, 0, 4);
        }
      }
      break;
    case "Nha Trang":
      round("#ff9990", 0, 0, 0, 20, 9, 16);
      round(white, 0, 9, 0, 14, 29, 8);
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        round("#ef8e78", Math.cos(a) * 12, 7, Math.sin(a) * 12, 6, 30, 1);
      }
      round("#f89088", 0, 37, 0, 9, 15, 3);
      round(sun, 0, 52, 0, 4, 6, 0);
      break;
    case "Đà Lạt":
      for (const side of [-1, 1]) {
        const x = side * 39;
        round(wood, x, 0, 9, 1, 12);
        for (let i = 0; i < 3; i++)
          round(
            ["#185b4d", "#257957", "#49975f"][i],
            x,
            6 + i * 6,
            9,
            7 - i,
            13,
            0,
            8,
          );
      }
      front("#ffc157", 0, 0, 0, 75, 22, 25, 7);
      for (let i = 0; i < 3; i++)
        box(
          i === 2 ? white : stone,
          0,
          0.9 * i,
          16 - i * 1.2,
          75 - i * 2,
          0.92,
          6 - i,
        );
      for (const x of [-24, 0, 24]) {
        const triangle = new THREE.Shape();
        triangle.moveTo(-12, 0);
        triangle.lineTo(0, 22);
        triangle.lineTo(12, 0);
        triangle.closePath();
        pieces.push({
          geometry: new THREE.ExtrudeGeometry(triangle, {
            depth: 25,
            bevelEnabled: false,
          }),
          position: [x, 21, -12.5],
          color: "#edb545",
        });
        for (const sign of [-1, 1]) {
          box("#bd4224", x + sign * 6.15, 19.5, 0, 1.6, 26.8, 29, sign * 0.502);
          box(white, x + sign * 6.15, 19.5, 14.6, 1.5, 26.8, 1.3, sign * 0.502);
          box(ink, x + sign * 3.3, 22, 12.8, 2, 6, 1);
        }
        box(white, x, 19.5, 13.5, 24, 1.6, 3);
        box(white, x, 42, 0, 1.5, 1.5, 30);
        if (x === 0) clock(0, 28, 14);
        else box(ink, x, 22, 12.8, 2, 12, 1);
      }
      break;
    case "Buôn Ma Thuột":
      for (const x of [-29, -10, 10, 29])
        for (const z of [-8, 8]) box(wood, x, 0, z, 3, 14, 3);
      front("#96552a", 0, 13, 0, 69, 15, 21, 6);
      roof(0, 28, 0, 84, 24, 36, "#bb883f");
      for (let i = 0; i < 5; i++) box(wood, -27, i * 3, 18 - i * 2, 10, 3, 3);
      break;
    case "Cần Thơ":
      lagoon(82, 39);
      boat(-19, 9, red);
      boat(19, 7, green);
      boat(0, -9, sun);
      box(wood, -3, 10, -9, 1, 28, 1);
      round(sun, -3, 35, -9, 4, 6);
      break;
    case "Vũng Tàu":
    case "Hoàng Sa":
      round(stone, 0, 0, 0, 21, 6, 16);
      round(white, 0, 6, 0, 12, 34, 8);
      round(place === "Hoàng Sa" ? red : ink, 0, 40, 0, 12, 4);
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5;
        round(ink, 10 * Math.cos(a), 43, 10 * Math.sin(a), 0.6, 5);
        round(ink, 6.8 * Math.cos(a), 44, 6.8 * Math.sin(a), 0.5, 9);
      }
      for (let i = 0; i < 3; i++) box(ink, 0, 11 + i * 9, 11 - i, 3, 5, 1.1);
      pieces.push({
        geometry: new THREE.TorusGeometry(10, 0.7, 6, 24),
        position: [0, 48, 0],
        rotation: [Math.PI / 2, 0, 0],
        color: ink,
      });
      round(sun, 0, 44, 0, 7, 9);
      palm(18, 4);
      round(red, 0, 53, 0, 10, 7, 0);
      if (place === "Hoàng Sa") flag(-15, 4, 25);
      break;
    case "Trường Sa":
      round("#e6d4a8", 0, 0, 0, 26, 5, 21, 8);
      box(white, 0, 5, 0, 24, 5, 20);
      box(red, 0, 10, 0, 16, 20, 14);
      box(sun, 0, 18, 7, 8, 6, 1);
      flag(0, 30, 26);
      palm(-19, 4);
      palm(21, -2);
      break;
    case "Cát Bà":
      lagoon(75, 38);
      for (const x of [-17, 17]) {
        front(x < 0 ? sun : "#46adce", x, 3, 0, 29, 15, 21);
        roof(x, 18, 0, 34, 11, 26, x < 0 ? red : ink);
      }
      break;
    case "Phú Quốc":
      for (let i = -2; i <= 2; i++) rock(i * 11, 6, 0, 12, 10, 15, "#7a8882");
      palm(-28, -6);
      front(sun, 0, 14, 0, 34, 15, 22);
      roof(0, 29, 0, 47, 12, 28);
      roof(0, 38, 0, 26, 9, 19);
      break;

    case "Lào Cai":
      terrace(80);
      for (const x of [-23, 23]) {
        front("#bc4733", x, 2, 0, 19, 15, 20, 1);
        roof(x, 17, 0, 25, 10, 28);
      }
      front("#ffbc56", 0, 2, 0, 31, 26, 22);
      roof(0, 27, 0, 40, 12, 33, ink);
      roof(0, 35, 0, 28, 11, 24);
      for (const x of [-12, 12]) lantern(x, 25, 15);
      break;
    case "Bắc Kạn":
      lagoon(85, 39);
      for (const [x, h] of [
        [-28, 26],
        [-12, 39],
        [9, 20],
        [27, 33],
      ]) {
        rock(x, h * 0.46, -6, 13, h * 0.54, 10, stone);
        rock(x, h * 0.82, -6, 12, h * 0.23, 10, green);
      }
      boat(-7, 11, red);
      break;
    case "Uông Bí":
      rock(0, 7, 0, 33, 10, 18, stone);
      for (const x of [-23, 22]) rock(x, 9, 0, 12, 10, 14, "#85887a");
      front("#94612d", 0, 15, 0, 32, 19, 18);
      roof(0, 33, 0, 46, 14, 30, "#997335");
      round(sun, 0, 47, 0, 3, 5, 0);
      for (let i = 0; i < 7; i++)
        box("#c2bb9f", 0, 2 + i * 2, 19 - i * 1.6, 13, 2, 3);
      break;
    case "Hải Dương":
      terrace(89);
      for (const x of [-27, 0, 27]) {
        const h = x ? 17 : 26;
        for (const side of [-1, 1]) box(white, x + side * 9, 2, 0, 4, h, 12);
        box("#ffc764", x, h, 0, 23, 6, 15);
        roof(x, h + 6, 0, 27, 9, 22);
      }
      roof(0, 39, 0, 21, 8, 17);
      tree(-37, 7, 21);
      tree(37, 7, 24);
      break;
    case "Hà Tĩnh":
      lagoon(87, 37);
      for (let i = -2; i <= 2; i++) {
        const h = [24, 37, 46, 30, 19][i + 2];
        round(i % 2 ? "#32836f" : "#67a059", i * 14, 2, -4, 16, h, 2, 7);
      }
      boat(12, 12, white);
      break;
    case "Quảng Trị":
      terrace(87);
      gate(0, 2, 61, 23, brick);
      for (const side of [-1, 1]) {
        box(brick, side * 33, 2, 0, 12, 15, 26);
        for (let i = 0; i < 4; i++)
          box("#d18353", side * (12 + 7 * i), 25, 9, 4, 3, 5);
      }
      box(white, 0, 25, 0, 20, 3, 22);
      flag(0, 28, 25);
      break;
    case "Tam Kỳ":
    case "Tuy Hòa": {
      const single = place === "Tuy Hòa";
      terrace(single ? 65 : 90);
      for (const x of single ? [0] : [-26, 0, 26]) {
        const w = single ? 31 : 20,
          h = single ? 35 : x ? 22 : 30;
        box("#8d3523", x, 2, 0, w + 4, 5, w);
        box(brick, x, 7, 0, w, h, w - 3);
        for (const side of [-1, 1])
          for (const dx of [0.31, 0.46])
            box("#df7940", x + side * w * dx, 7, w / 2, 2, h, 5);
        arch(ink, x, 7, w / 2, 4, h * 0.45);
        for (let i = 0; i < 3; i++) {
          const d = w + 3 - i * w * 0.23;
          box("#a83d23", x, 7 + h + i * 6, 0, d, 2, d);
          box("#d16a39", x, 9 + h + i * 6, 0, d - 4, 4, d - 4);
        }
        round(single ? white : brick, x, h + 25, 0, 4, 9, 0, 5);
      }
      if (single) {
        tree(-24, -4, 21);
        tree(23, 4, 25, true);
      }
      break;
    }
    case "Quảng Ngãi":
      rock(0, 4, 0, 38, 12, 18, green);
      box("#78a746", 0, 12, 0, 55, 3, 20);
      front("#ffbc48", 0, 15, 0, 25, 14, 16);
      roof(0, 29, 0, 34, 9, 24);
      tree(-21, 0, 30);
      tree(20, 2, 31);
      break;
    case "Cam Ranh":
      lagoon(88, 38);
      for (const x of [-29, 28]) {
        rock(x, 4, -6, 14, 8, 11, "#ebc17e");
        palm(x, -3);
      }
      boat(-5, 7, white);
      round(wood, 0, 10, 7, 0.8, 32);
      for (let i = 0; i < 12; i++)
        box(white, -8 + i * 0.6, 14 + 2 * i, 7, 15 - i * 1.2, 2, 1);
      break;
    case "Pleiku":
      lagoon(85, 39);
      for (let i = -3; i <= 3; i++) {
        const h = 15 + Math.abs(i) * 6;
        round(wood, i * 11, 2, -10, 1, h);
        round(i % 2 ? green : "#237765", i * 11, 8, -10, 8, h, 0, 6);
      }
      box(wood, 0, 4, 9, 11, 2, 22);
      for (const x of [-5, 5])
        for (const z of [2, 10, 17]) round(wood, x, 1, z, 1, 10);
      break;
    case "Kon Tum":
      terrace(77);
      for (const x of [-21, -7, 7, 21])
        for (const z of [-9, 9]) round(wood, x, 2, z, 1.6, 13);
      front("#ce7f38", 0, 15, 0, 47, 12, 21);
      for (const side of [-1, 1]) {
        pieces.push({
          geometry: new THREE.BoxGeometry(58, 2, 48),
          position: [0, 49, side * 8],
          rotation: [side * 1.23, 0, 0],
          color: "#e7aa40",
        });
        for (let i = -3; i <= 3; i++)
          pieces.push({
            geometry: new THREE.BoxGeometry(1, 2, 50),
            position: [i * 9, 49, side * 9],
            rotation: [side * 1.23, 0, 0],
            color: wood,
          });
      }
      box(wood, 0, 71, 0, 61, 2, 3);
      for (let i = 0; i < 7; i++)
        box(wood, 0, 2 + i * 2, 19 - i * 1.4, 9, 2, 2);
      break;
    case "Sóc Trăng":
      terrace(86);
      front("#e9942b", 0, 2, 0, 49, 22, 21, 5);
      for (let i = 0; i < 3; i++)
        roof(0, 24 + i * 8, 0, 64 - i * 12, 12, 34 - i * 6, i % 2 ? red : sun);
      for (const x of [-33, 33]) {
        round(sun, x, 2, 0, 5, 23, 3, 6);
        round(sun, x, 25, 0, 5, 16, 0, 6);
      }
      break;
    case "Bạc Liêu":
      lagoon(90, 35);
      for (const x of [-28, 0, 28]) {
        const h = x ? 31 : 46,
          r = x ? 13 : 18,
          z = x ? -7 : 6;
        round(white, x, 2, z, 2.1, h, 1);
        round(red, x, 2, z, 2.3, 5);
        ball(ink, x, h, z, 2, 2, 3);
        for (let i = 0; i < 3; i++) {
          const a = (i * Math.PI * 2) / 3 + x * 0.06;
          box(
            white,
            x - (Math.sin(a) * r) / 2,
            h + ((Math.cos(a) - 1) * r) / 2,
            z + 2,
            2.3,
            r,
            1.5,
            a,
          );
        }
      }
      break;
    case "Bến Tre":
      lagoon(86, 37);
      ball("#d9b770", 0, 3, -3, 38, 5, 14);
      for (const x of [-27, -17, 17, 27]) palm(x, -6);
      for (const x of [-9, 9]) round(wood, x, 5, 1, 1, 15);
      round("#d79b41", 0, 19, 1, 17, 12, 1, 8);
      boat(9, 14, green);
      break;
    case "Mỹ Tho":
      terrace(87);
      front("#f3be72", 0, 2, 0, 65, 19, 21, 7);
      front(white, 0, 21, 0, 37, 14, 17);
      roof(0, 35, 0, 44, 11, 24, sun);
      for (const x of [-27, 27]) {
        round(white, x, 21, 0, 7, 12, 6, 8);
        ball(sun, x, 34, 0, 7, 7, 7);
        round(ink, x, 40, 0, 2, 6, 0);
      }
      break;
    default:
      throw new Error(`Unknown Vietnam board location: ${place}`);
  }
  const grounds: Record<string, number> = {
    "Sa Pa": 77,
    "Ninh Bình": 69,
    "Thanh Hóa": 90,
    Vinh: 82,
    "Đồng Hới": 81,
    "Hải Phòng": 88,
    "Quy Nhơn": 85,
    "Nha Trang": 69,
    "Buôn Ma Thuột": 88,
    "Hà Giang": 65,
  };
  const width = grounds[place];
  if (width) {
    terrace(width);
    tree(6 - width / 2, -8, place === "Ninh Bình" ? 28 : 20);
    tree(
      width / 2 - 6,
      4,
      16,
      ["Sa Pa", "Vinh", "Đồng Hới", "Hải Phòng"].includes(place),
    );
  }
  const geometry = bake(pieces);
  // Soft contact shading at ground level, including the unlit sides of walls.
  const pos = geometry.getAttribute("position"),
    rgb = geometry.getAttribute("color"),
    norm = geometry.getAttribute("normal");
  for (let i = 0; i < pos.count; i++) {
    const factor =
      (0.77 + 0.23 * Math.min(1, Math.max(0, pos.getY(i) / 15))) *
      (1 + Math.min(0, norm.getY(i)) * 0.26);
    rgb.setXYZ(
      i,
      rgb.getX(i) * factor,
      rgb.getY(i) * factor,
      rgb.getZ(i) * factor,
    );
  }

  geometry.scale(0.01, 0.01, 0.01);
  return geometry;
}
