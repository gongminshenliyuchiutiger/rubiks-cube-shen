/**
 * 3D 魔術方塊核心引擎 (Three.js)
 * 支援滑鼠/觸控拖曳表面轉動、按鈕/公式動畫佇列、2D 展開圖與還原偵測
 */
class RubiksCube3D {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    this.animationDuration = 140; // 毫秒
    this.moveQueue = [];
    this.isAnimating = false;
    this.moveHistory = [];

    this.cubies = [];
    this.cubeGroup = new THREE.Group();

    // 標準六面顏色定義
    this.colors = {
      U: 0xffffff, // 上：白
      D: 0xffd500, // 下：黃
      F: 0x009e60, // 前：綠
      B: 0x0051ba, // 後：藍
      R: 0xc41e3a, // 右：紅
      L: 0xff5800, // 左：橘
      CORE: 0x111827, // 內部塑膠黑
    };

    this.cssColors = {
      U: "#ffffff",
      D: "#ffd500",
      F: "#009e60",
      B: "#0051ba",
      R: "#c41e3a",
      L: "#ff5800",
    };

    // 轉動參數表：axis, layerValue, baseAngle (順時針)
    this.moveSpecs = {
      U: { axis: "y", layer: 1, angle: -Math.PI / 2 },
      D: { axis: "y", layer: -1, angle: Math.PI / 2 },
      R: { axis: "x", layer: 1, angle: -Math.PI / 2 },
      L: { axis: "x", layer: -1, angle: Math.PI / 2 },
      F: { axis: "z", layer: 1, angle: -Math.PI / 2 },
      B: { axis: "z", layer: -1, angle: Math.PI / 2 },
      M: { axis: "x", layer: 0, angle: Math.PI / 2 },
      E: { axis: "y", layer: 0, angle: Math.PI / 2 },
      S: { axis: "z", layer: 0, angle: -Math.PI / 2 },
    };

    this.initScene();
    this.buildCube();
    this.initInteraction();
    this.animateLoop();
  }

  initScene() {
    const width = this.container.clientWidth || 600;
    const height = this.container.clientHeight || 500;

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    this.defaultCamPos = new THREE.Vector3(5.2, 4.4, 5.8);
    this.camera.position.copy(this.defaultCamPos);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.container.appendChild(this.renderer.domElement);

    // 柔和環境光 + 多角度補光讓六面顏色均勻清晰
    const ambient = new THREE.AmbientLight(0xffffff, 0.78);
    this.scene.add(ambient);

    const dirLight1 = new THREE.DirectionalLight(0xffffff, 0.55);
    dirLight1.position.set(6, 10, 8);
    this.scene.add(dirLight1);

    const dirLight2 = new THREE.DirectionalLight(0xdbeafe, 0.35);
    dirLight2.position.set(-8, -6, -6);
    this.scene.add(dirLight2);

    this.scene.add(this.cubeGroup);

    // OrbitControls 視角控制器
    this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.minDistance = 5.2;
    this.controls.maxDistance = 12;

    // RWD 視窗尺寸調整
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
  }

  handleResize() {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (!width || !height) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  resetCamera() {
    this.camera.position.copy(this.defaultCamPos);
    this.controls.target.set(0, 0, 0);
    this.controls.update();
  }

  buildCube() {
    // 清除舊方塊
    while (this.cubeGroup.children.length > 0) {
      const child = this.cubeGroup.children[0];
      this.cubeGroup.remove(child);
    }
    this.cubies = [];

    const size = 0.94;
    const spacing = 1.0;
    const boxGeo = new THREE.BoxGeometry(size, size, size);
    const stickerGeo = new THREE.PlaneGeometry(size * 0.84, size * 0.84);
    const coreMat = new THREE.MeshStandardMaterial({
      color: this.colors.CORE,
      roughness: 0.45,
      metalness: 0.1,
    });

    // 貼紙面配置 (+X, -X, +Y, -Y, +Z, -Z)
    const faceConfigs = [
      { key: "R", cond: (x) => x === 1, pos: [size / 2 + 0.004, 0, 0], rot: [0, Math.PI / 2, 0] },
      { key: "L", cond: (x) => x === -1, pos: [-size / 2 - 0.004, 0, 0], rot: [0, -Math.PI / 2, 0] },
      { key: "U", cond: (_, y) => y === 1, pos: [0, size / 2 + 0.004, 0], rot: [-Math.PI / 2, 0, 0] },
      { key: "D", cond: (_, y) => y === -1, pos: [0, -size / 2 - 0.004, 0], rot: [Math.PI / 2, 0, 0] },
      { key: "F", cond: (_, __, z) => z === 1, pos: [0, 0, size / 2 + 0.004], rot: [0, 0, 0] },
      { key: "B", cond: (_, __, z) => z === -1, pos: [0, 0, -size / 2 - 0.004], rot: [0, Math.PI, 0] },
    ];

    for (let x = -1; x <= 1; x++) {
      for (let y = -1; y <= 1; y++) {
        for (let z = -1; z <= 1; z++) {
          const cubie = new THREE.Group();
          cubie.position.set(x * spacing, y * spacing, z * spacing);

          const body = new THREE.Mesh(boxGeo, coreMat);
          cubie.add(body);

          // 儲存初始邏輯座標與朝向顏色表
          cubie.userData = {
            gridPos: new THREE.Vector3(x, y, z),
            homePos: new THREE.Vector3(x, y, z),
            stickers: {},
          };

          for (const fc of faceConfigs) {
            if (fc.cond(x, y, z)) {
              const mat = new THREE.MeshStandardMaterial({
                color: this.colors[fc.key],
                roughness: 0.25,
                metalness: 0.05,
              });
              const sticker = new THREE.Mesh(stickerGeo, mat);
              sticker.position.set(...fc.pos);
              sticker.rotation.set(...fc.rot);
              sticker.userData.faceColor = fc.key;
              cubie.add(sticker);
              cubie.userData.stickers[fc.key] = sticker;
            }
          }

          this.cubeGroup.add(cubie);
          this.cubies.push(cubie);
        }
      }
    }
  }

  /**
   * 實作滑鼠/觸控直接拖曳魔術方塊表面轉動該層
   */
  initInteraction() {
    const dom = this.renderer.domElement;
    this.raycaster = new THREE.Raycaster();
    this.dragState = null;

    const getPointerNDC = (e) => {
      const rect = dom.getBoundingClientRect();
      return new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
    };

    const getHitCubie = (e) => {
      const ndc = getPointerNDC(e);
      this.raycaster.setFromCamera(ndc, this.camera);
      const meshes = [];
      for (const c of this.cubies) {
        meshes.push(c.children[0]);
      }
      const hits = this.raycaster.intersectObjects(meshes, false);
      return hits.length > 0 ? hits[0] : null;
    };

    dom.addEventListener(
      "pointerdown",
      (e) => {
        if (e.button !== 0) return;

        const hit = getHitCubie(e);
        if (hit) {
          // 阻止事件繼續傳給 OrbitControls，避免轉動各軸時整個立方體跟著旋轉
          e.stopPropagation();
          const cubie = hit.object.parent;
          // 取得點擊面的世界法向量（取最接近的主軸方向）
          const worldNormal = hit.face.normal
            .clone()
            .transformDirection(hit.object.matrixWorld)
            .round();

          this.controls.enabled = false;
          dom.style.cursor = "grabbing";
          this.dragState = {
            cubie,
            normal: worldNormal,
            startX: e.clientX,
            startY: e.clientY,
            hitPoint: hit.point.clone(),
          };
        }
      },
      { capture: true }
    );

    dom.addEventListener("pointermove", (e) => {
      if (this.dragState || !this.controls.enabled) return;
      const hit = getHitCubie(e);
      dom.style.cursor = hit ? "grab" : "default";
    });

    window.addEventListener("pointermove", (e) => {
      if (!this.dragState) return;
      const dx = e.clientX - this.dragState.startX;
      const dy = e.clientY - this.dragState.startY;

      if (Math.hypot(dx, dy) < 12) return;

      const { cubie, normal, hitPoint } = this.dragState;
      this.dragState = null;
      // 保持 controls.enabled = false 直到 pointerup，確保單次拖曳轉軸時整個立方體固定不動
      dom.style.cursor = "grab";

      const moveNotation = this.computeDragMove(cubie, normal, hitPoint, dx, dy);
      if (moveNotation) {
        this.enqueueMoves([moveNotation], { recordHistory: true });
      }
    });

    const resetDrag = () => {
      this.dragState = null;
      this.controls.enabled = true;
      dom.style.cursor = "default";
    };

    window.addEventListener("pointerup", resetDrag);
    window.addEventListener("pointercancel", resetDrag);
  }

  /**
   * 根據點擊面法向量與螢幕拖曳向量，計算對應的標準魔術方塊轉動符號
   */
  computeDragMove(cubie, normal, hitPoint, dx, dy) {
    const axes = [
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, 0, 1),
    ];

    // 找出與點擊面法向量垂直的兩個候選移動方向
    const tangents = axes.filter((a) => Math.abs(a.dot(normal)) < 0.1);
    const rect = this.renderer.domElement.getBoundingClientRect();

    const dragVec = new THREE.Vector2(dx, dy).normalize();
    let bestTangent = null;
    let bestSign = 1;
    let bestScore = -1;

    const projectScreen = (worldVec) => {
      const p1 = hitPoint.clone().project(this.camera);
      const p2 = hitPoint.clone().addScaledVector(worldVec, 0.1).project(this.camera);
      return new THREE.Vector2(
        ((p2.x - p1.x) * rect.width) / 2,
        (-(p2.y - p1.y) * rect.height) / 2
      );
    };

    for (const t of tangents) {
      const screenVec = projectScreen(t);
      if (screenVec.lengthSq() < 1e-4) continue;
      screenVec.normalize();
      const dot = screenVec.dot(dragVec);
      if (Math.abs(dot) > bestScore) {
        bestScore = Math.abs(dot);
        bestTangent = t;
        bestSign = dot >= 0 ? 1 : -1;
      }
    }

    if (!bestTangent) return null;

    // 移動方向向量
    const moveDir = bestTangent.clone().multiplyScalar(bestSign);
    // 旋轉軸 = normal × moveDir
    const rotAxisVec = new THREE.Vector3().crossVectors(normal, moveDir).round();

    const grid = cubie.userData.gridPos;
    let axisName = "x";
    let rotAngleSign = 1;

    if (Math.abs(rotAxisVec.x) > 0.5) {
      axisName = "x";
      rotAngleSign = rotAxisVec.x > 0 ? 1 : -1;
    } else if (Math.abs(rotAxisVec.y) > 0.5) {
      axisName = "y";
      rotAngleSign = rotAxisVec.y > 0 ? 1 : -1;
    } else {
      axisName = "z";
      rotAngleSign = rotAxisVec.z > 0 ? 1 : -1;
    }

    const layerVal = Math.round(grid[axisName]);

    for (const [face, spec] of Object.entries(this.moveSpecs)) {
      if (spec.axis === axisName && spec.layer === layerVal) {
        const isClockwise = Math.sign(spec.angle) === rotAngleSign;
        return isClockwise ? face : `${face}'`;
      }
    }
    return null;
  }

  /**
   * 解析公式字串，例如 "R U R' U'" -> ["R", "U", "R'", "U'"]
   */
  parseAlgorithm(algStr) {
    return algStr
      .trim()
      .split(/\s+/)
      .filter((token) => /^[UDLRFBMES](['2])?$/.test(token));
  }

  /**
   * 取得反向步驟（用於 Undo 與自動還原）
   */
  invertMove(move) {
    if (move.endsWith("2")) return move;
    if (move.endsWith("'")) return move[0];
    return `${move}'`;
  }

  invertAlgorithm(moves) {
    return [...moves].reverse().map((m) => this.invertMove(m));
  }

  /**
   * 將一組轉動加入動畫佇列
   */
  enqueueMoves(moves, options = {}) {
    const {
      recordHistory = true,
      instant = false,
      onComplete = null,
      onStepStart = null,
      duration = null,
      stepDelay = 0,
    } = options;

    if (instant) {
      for (const m of moves) {
        this.applyMoveInstant(m, recordHistory);
      }
      this.notifyStateChange();
      if (onComplete) onComplete();
      return;
    }

    for (let i = 0; i < moves.length; i++) {
      this.moveQueue.push({
        move: moves[i],
        index: i,
        recordHistory,
        duration,
        stepDelay,
        onStepStart,
        onComplete: i === moves.length - 1 ? onComplete : null,
      });
    }

    if (!this.isAnimating) {
      this.processQueue();
    }
  }

  clearQueue() {
    this.moveQueue = [];
  }

  applyMoveInstant(move, recordHistory = true) {
    const parsed = this.parseMoveToken(move);
    if (!parsed) return;
    const { axis, layer, angle } = parsed;

    const pivot = new THREE.Group();
    this.cubeGroup.add(pivot);

    const targets = this.cubies.filter((c) => Math.round(c.userData.gridPos[axis]) === layer);
    for (const c of targets) {
      pivot.attach(c);
    }

    pivot.rotation[axis] = angle;
    pivot.updateMatrixWorld(true);

    for (const c of targets) {
      this.cubeGroup.attach(c);
      this.snapCubieTransform(c);
    }
    this.cubeGroup.remove(pivot);

    if (recordHistory) {
      this.moveHistory.push(move);
    }
  }

  parseMoveToken(move) {
    const face = move[0];
    const spec = this.moveSpecs[face];
    if (!spec) return null;

    let multiplier = 1;
    if (move.endsWith("'")) multiplier = -1;
    else if (move.endsWith("2")) multiplier = 2;

    return {
      axis: spec.axis,
      layer: spec.layer,
      angle: spec.angle * multiplier,
    };
  }

  processQueue() {
    if (this.moveQueue.length === 0) {
      this.isAnimating = false;
      return;
    }

    this.isAnimating = true;
    const task = this.moveQueue.shift();
    const parsed = this.parseMoveToken(task.move);

    if (!parsed) {
      this.processQueue();
      return;
    }

    const { axis, layer, angle } = parsed;
    const pivot = new THREE.Group();
    this.cubeGroup.add(pivot);

    const targets = this.cubies.filter((c) => Math.round(c.userData.gridPos[axis]) === layer);
    for (const c of targets) {
      pivot.attach(c);
    }

    const startTime = performance.now();
    const baseDur = task.duration || this.animationDuration;
    const duration = Math.abs(angle) > Math.PI * 0.75 ? baseDur * 1.35 : baseDur;

    if (task.onStepStart) {
      task.onStepStart(task.move, task.index);
    }

    const stepAnim = (now) => {
      const elapsed = now - startTime;
      const t = Math.min(elapsed / duration, 1);
      // Ease out cubic
      const eased = 1 - Math.pow(1 - t, 3);
      pivot.rotation[axis] = angle * eased;

      if (t < 1) {
        requestAnimationFrame(stepAnim);
      } else {
        pivot.updateMatrixWorld(true);
        for (const c of targets) {
          this.cubeGroup.attach(c);
          this.snapCubieTransform(c);
        }
        this.cubeGroup.remove(pivot);

        if (task.recordHistory) {
          this.moveHistory.push(task.move);
        }

        this.notifyStateChange(task.move, task.recordHistory);
        if (task.onComplete) task.onComplete();

        if (task.stepDelay > 0 && this.moveQueue.length > 0) {
          setTimeout(() => this.processQueue(), task.stepDelay);
        } else {
          this.processQueue();
        }
      }
    };

    requestAnimationFrame(stepAnim);
  }

  /**
   * 消除浮點誤差，將座標對齊 {-1, 0, 1} 並對齊旋轉四元數
   */
  snapCubieTransform(cubie) {
    cubie.position.set(
      Math.round(cubie.position.x),
      Math.round(cubie.position.y),
      Math.round(cubie.position.z)
    );
    cubie.userData.gridPos.copy(cubie.position);

    // 將旋轉矩陣元素對齊到 -1, 0, 1
    cubie.updateMatrix();
    const m = cubie.matrix.elements;
    for (let i = 0; i < 12; i++) {
      if (i % 4 !== 3) {
        m[i] = Math.round(m[i]);
      }
    }
    cubie.rotation.setFromRotationMatrix(cubie.matrix);
  }

  notifyStateChange(lastMove = null, wasRecorded = false) {
    if (this.callbacks.onStateChange) {
      this.callbacks.onStateChange({
        lastMove,
        wasRecorded,
        history: [...this.moveHistory],
        isSolved: this.isSolved(),
        net: this.getNetState(),
      });
    }
  }

  /**
   * 檢查 6 個面是否各自顏色完全一致
   */
  isSolved() {
    const net = this.getNetState();
    for (const faceKey of ["U", "D", "F", "B", "L", "R"]) {
      const cells = net[faceKey];
      const first = cells[0];
      if (!first || cells.some((c) => c !== first)) {
        return false;
      }
    }
    return true;
  }

  /**
   * 取得 6 個面的 3x3 顏色陣列，供 2D 展開圖使用
   */
  getNetState() {
    const faces = {
      U: Array(9).fill(null),
      D: Array(9).fill(null),
      F: Array(9).fill(null),
      B: Array(9).fill(null),
      L: Array(9).fill(null),
      R: Array(9).fill(null),
    };

    const tempVec = new THREE.Vector3();

    for (const cubie of this.cubies) {
      const gx = Math.round(cubie.userData.gridPos.x);
      const gy = Math.round(cubie.userData.gridPos.y);
      const gz = Math.round(cubie.userData.gridPos.z);

      for (const sticker of Object.values(cubie.userData.stickers)) {
        // 取得貼紙目前的法向量（其區域 +Z 軸在世界空間的方向）
        tempVec.set(0, 0, 1).applyQuaternion(sticker.getWorldQuaternion(new THREE.Quaternion())).round();
        const colorKey = sticker.userData.faceColor;

        if (tempVec.y === 1 && gy === 1) {
          const row = gz + 1;
          const col = gx + 1;
          faces.U[row * 3 + col] = colorKey;
        } else if (tempVec.y === -1 && gy === -1) {
          const row = 1 - gz;
          const col = gx + 1;
          faces.D[row * 3 + col] = colorKey;
        } else if (tempVec.z === 1 && gz === 1) {
          const row = 1 - gy;
          const col = gx + 1;
          faces.F[row * 3 + col] = colorKey;
        } else if (tempVec.z === -1 && gz === -1) {
          const row = 1 - gy;
          const col = 1 - gx;
          faces.B[row * 3 + col] = colorKey;
        } else if (tempVec.x === -1 && gx === -1) {
          const row = 1 - gy;
          const col = gz + 1;
          faces.L[row * 3 + col] = colorKey;
        } else if (tempVec.x === 1 && gx === 1) {
          const row = 1 - gy;
          const col = 1 - gz;
          faces.R[row * 3 + col] = colorKey;
        }
      }
    }

    return faces;
  }

  /**
   * 產生 20 步標準隨機洗牌序列（避免同面或同軸重複）
   */
  generateScramble(length = 20) {
    const faces = ["U", "D", "L", "R", "F", "B"];
    const axisOf = { U: "y", D: "y", L: "x", R: "x", F: "z", B: "z" };
    const modifiers = ["", "'", "2"];
    const seq = [];
    let lastFace = "";
    let lastAxis = "";

    while (seq.length < length) {
      const f = faces[Math.floor(Math.random() * faces.length)];
      if (f === lastFace) continue;
      if (seq.length >= 2 && axisOf[f] === lastAxis && axisOf[seq[seq.length - 2][0]] === lastAxis) {
        continue;
      }
      const mod = modifiers[Math.floor(Math.random() * modifiers.length)];
      seq.push(`${f}${mod}`);
      lastFace = f;
      lastAxis = axisOf[f];
    }
    return seq;
  }

  reset() {
    this.moveQueue = [];
    this.isAnimating = false;
    this.moveHistory = [];
    this.buildCube();
    this.notifyStateChange();
  }

  undo() {
    if (this.isAnimating || this.moveHistory.length === 0) return false;
    const last = this.moveHistory.pop();
    const inv = this.invertMove(last);
    this.enqueueMoves([inv], { recordHistory: false });
    return true;
  }

  /**
   * 將操作紀錄進行同面等價化簡（抵消如 R + R'，合併如 R + R -> R2）
   */
  simplifyMoves(moves) {
    const toQuarter = (m) => {
      if (m.endsWith("2")) return 2;
      if (m.endsWith("'")) return 3;
      return 1;
    };
    const fromQuarter = (face, q) => {
      const n = ((q % 4) + 4) % 4;
      if (n === 0) return null;
      if (n === 1) return face;
      if (n === 2) return `${face}2`;
      return `${face}'`;
    };

    const stack = [];
    for (const m of moves) {
      const face = m[0];
      const q = toQuarter(m);
      if (stack.length > 0 && stack[stack.length - 1].face === face) {
        stack[stack.length - 1].q = (stack[stack.length - 1].q + q) % 4;
        if (stack[stack.length - 1].q === 0) {
          stack.pop();
        }
      } else {
        stack.push({ face, q });
      }
    }
    return stack.map((item) => fromQuarter(item.face, item.q)).filter(Boolean);
  }

  /**
   * 診斷目前魔術方塊在層先法中的真實進度
   */
  analyzeStage() {
    if (this.isSolved()) {
      return { stageIndex: 6, label: "已完全還原！六面顏色一致" };
    }

    const net = this.getNetState();
    const whiteCrossOk =
      net.U[1] === "U" &&
      net.U[3] === "U" &&
      net.U[5] === "U" &&
      net.U[7] === "U" &&
      net.F[1] === "F" &&
      net.R[1] === "R" &&
      net.B[1] === "B" &&
      net.L[1] === "L";

    if (!whiteCrossOk) {
      return { stageIndex: 0, label: "階段 1：尚未完成白色十字（請對齊白色邊塊與側面中心）" };
    }

    const firstLayerOk =
      net.U.every((c) => c === "U") &&
      net.F[0] === "F" && net.F[2] === "F" &&
      net.R[0] === "R" && net.R[2] === "R" &&
      net.B[0] === "B" && net.B[2] === "B" &&
      net.L[0] === "L" && net.L[2] === "L";

    if (!firstLayerOk) {
      return { stageIndex: 1, label: "階段 2：已完成白色十字，進行第一層四角歸位中" };
    }

    const secondLayerOk =
      net.F[3] === "F" && net.F[5] === "F" &&
      net.R[3] === "R" && net.R[5] === "R" &&
      net.B[3] === "B" && net.B[5] === "B" &&
      net.L[3] === "L" && net.L[5] === "L";

    if (!secondLayerOk) {
      return { stageIndex: 2, label: "階段 3：已完成第一層，進行第二層中間邊塊歸位中" };
    }

    const yellowCrossOk =
      net.D[1] === "D" && net.D[3] === "D" && net.D[5] === "D" && net.D[7] === "D";

    if (!yellowCrossOk) {
      return { stageIndex: 3, label: "階段 4：已完成前兩層，準備拼出對面黃色十字" };
    }

    const yellowFullOk = net.D.every((c) => c === "D");
    if (!yellowFullOk) {
      return { stageIndex: 4, label: "階段 5：已完成黃色十字，準備將黃面全部翻正" };
    }

    return { stageIndex: 5, label: "階段 6：黃面已全滿，僅剩最後一層角塊／邊塊歸位" };
  }

  /**
   * 根據目前狀態與化簡後的路徑，取得精準下一步提示
   */
  getNextHint() {
    const stage = this.analyzeStage();
    if (this.isSolved()) {
      return { solved: true, stage, nextMove: null, remainingMoves: [] };
    }

    const simplified = this.simplifyMoves(this.moveHistory);
    const remainingMoves = this.invertAlgorithm(simplified);
    return {
      solved: false,
      stage,
      nextMove: remainingMoves[0] || null,
      remainingMoves,
    };
  }

  autoSolve() {
    if (this.isAnimating || this.moveHistory.length === 0) return false;
    const simplified = this.simplifyMoves(this.moveHistory);
    const solution = this.invertAlgorithm(simplified);
    this.moveHistory = [];
    if (solution.length > 0) {
      this.enqueueMoves(solution, { recordHistory: false });
    } else {
      this.notifyStateChange();
    }
    return true;
  }

  animateLoop() {
    requestAnimationFrame(() => this.animateLoop());
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
