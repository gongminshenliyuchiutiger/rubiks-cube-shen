/**
 * RubiksCubeShen 主應用程式控制器
 */
document.addEventListener("DOMContentLoaded", () => {
  // === DOM 元件 ===
  const container = document.getElementById("cube-canvas-container");
  const timerDisplay = document.getElementById("timer-display");
  const movesDisplay = document.getElementById("moves-display");
  const bestDisplay = document.getElementById("best-display");
  const historyBox = document.getElementById("move-history-box");
  const historyCount = document.getElementById("history-count");
  const speedSelect = document.getElementById("speed-select");
  const netOverlay = document.getElementById("cube-net-overlay");
  const netGrid = document.getElementById("cube-net-grid");
  const solvedBanner = document.getElementById("solved-banner");
  const solvedSummary = document.getElementById("solved-summary");

  // === 遊戲狀態 ===
  let gameActive = false; // 洗牌後準備計時
  let timerRunning = false;
  let startTime = 0;
  let timerInterval = null;
  let playerMoves = 0;
  const BEST_TIME_KEY = "rubikscubeshen_best_ms";

  const formatTime = (ms) => {
    const totalTenths = Math.floor(ms / 100);
    const tenths = totalTenths % 10;
    const totalSeconds = Math.floor(totalTenths / 10);
    const seconds = totalSeconds % 60;
    const minutes = Math.floor(totalSeconds / 60);
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${tenths}`;
  };

  const loadBestTime = () => {
    const saved = localStorage.getItem(BEST_TIME_KEY);
    if (saved) {
      bestDisplay.textContent = formatTime(Number(saved));
    }
  };

  const startTimer = () => {
    if (timerRunning) return;
    timerRunning = true;
    startTime = performance.now();
    timerInterval = setInterval(() => {
      timerDisplay.textContent = formatTime(performance.now() - startTime);
    }, 50);
  };

  const stopTimer = () => {
    if (!timerRunning) return 0;
    clearInterval(timerInterval);
    timerInterval = null;
    timerRunning = false;
    const elapsed = performance.now() - startTime;
    timerDisplay.textContent = formatTime(elapsed);
    return elapsed;
  };

  const resetStats = () => {
    stopTimer();
    gameActive = false;
    playerMoves = 0;
    timerDisplay.textContent = "00:00.0";
    movesDisplay.textContent = "0";
    solvedBanner.classList.add("hidden");
  };

  // === 繪製 2D 展開圖 ===
  const renderNet = (netState) => {
    if (!netState) return;
    // 4欄 x 3列標準十字展開圖位置
    const layout = [
      null, "U", null, null,
      "L", "F", "R", "B",
      null, "D", null, null,
    ];

    netGrid.innerHTML = "";
    for (const faceKey of layout) {
      if (!faceKey) {
        const spacer = document.createElement("div");
        netGrid.appendChild(spacer);
        continue;
      }

      const faceEl = document.createElement("div");
      faceEl.className = "net-face";
      const cells = netState[faceKey];
      for (const colorKey of cells) {
        const cell = document.createElement("div");
        cell.className = "net-cell";
        cell.style.backgroundColor = cube.cssColors[colorKey] || "#334155";
        faceEl.appendChild(cell);
      }
      netGrid.appendChild(faceEl);
    }
  };

  const renderHistory = (history) => {
    historyCount.textContent = `${history.length} 步`;
    if (history.length === 0) {
      historyBox.innerHTML = `<span class="empty-tip">尚未進行轉動</span>`;
      return;
    }

    historyBox.innerHTML = "";
    // 僅顯示最近 40 步避免過長
    const slice = history.slice(-40);
    for (const m of slice) {
      const chip = document.createElement("span");
      chip.className = "history-chip";
      chip.textContent = m;
      historyBox.appendChild(chip);
    }
    historyBox.scrollTop = historyBox.scrollHeight;
  };

  // === 初始化 3D 魔術方塊 ===
  const cube = new RubiksCube3D(container, {
    onStateChange: ({ wasRecorded, history, isSolved, net }) => {
      renderHistory(history);
      renderNet(net);

      if (wasRecorded && gameActive) {
        if (!timerRunning) startTimer();
        playerMoves += 1;
        movesDisplay.textContent = String(playerMoves);

        if (isSolved && playerMoves > 0) {
          const elapsed = stopTimer();
          gameActive = false;

          const prevBest = localStorage.getItem(BEST_TIME_KEY);
          if (!prevBest || elapsed < Number(prevBest)) {
            localStorage.setItem(BEST_TIME_KEY, String(Math.round(elapsed)));
            bestDisplay.textContent = formatTime(elapsed);
          }

          solvedSummary.textContent = `耗時 ${formatTime(elapsed)}，共 ${playerMoves} 步`;
          solvedBanner.classList.remove("hidden");
        }
      }

      if (typeof refreshHintUI === "function" && !hintBanner.classList.contains("hidden")) {
        refreshHintUI();
      }
    },
  });

  // === 智慧下一步提示 ===
  const hintBanner = document.getElementById("hint-banner");
  const hintStageText = document.getElementById("hint-stage-text");
  const hintMoveBadge = document.getElementById("hint-move-badge");
  const hintMoveDesc = document.getElementById("hint-move-desc");
  const hintRemaining = document.getElementById("hint-remaining");
  const btnHint = document.getElementById("btn-hint");
  const btnApplyHint = document.getElementById("btn-apply-hint");
  const btnCloseHint = document.getElementById("btn-close-hint");
  let currentHintMove = null;

  const clearMoveBtnHighlights = () => {
    document.querySelectorAll(".move-btn.hint-highlight").forEach((el) => {
      el.classList.remove("hint-highlight");
    });
  };

  function refreshHintUI() {
    clearMoveBtnHighlights();
    const info = cube.getNextHint();
    hintStageText.textContent = info.stage.label;

    if (info.solved || !info.nextMove) {
      currentHintMove = null;
      hintMoveBadge.textContent = "完成";
      hintMoveDesc.textContent = "魔術方塊已完全還原！";
      hintRemaining.textContent = "";
      btnApplyHint.disabled = true;
      return;
    }

    currentHintMove = info.nextMove;
    hintMoveBadge.textContent = info.nextMove;
    hintMoveDesc.textContent = MOVE_CN_DESC[info.nextMove] || `執行 ${info.nextMove}`;
    hintRemaining.textContent = `（預計還需 ${info.remainingMoves.length} 步）`;
    btnApplyHint.disabled = false;

    // 高光右側轉動盤對應的按鈕（若為 180° 如 R2 則高光 R）
    const targetBtnMove = info.nextMove.endsWith("2") ? info.nextMove[0] : info.nextMove;
    const matchBtn = document.querySelector(`.move-btn[data-move="${targetBtnMove}"]`);
    if (matchBtn) {
      matchBtn.classList.add("hint-highlight");
    }
  }

  btnHint.addEventListener("click", () => {
    hintBanner.classList.remove("hidden");
    refreshHintUI();
  });

  btnApplyHint.addEventListener("click", () => {
    if (cube.isAnimating || !currentHintMove) return;
    cube.enqueueMoves([currentHintMove], {
      recordHistory: true,
      duration: 360,
    });
  });

  btnCloseHint.addEventListener("click", () => {
    hintBanner.classList.add("hidden");
    clearMoveBtnHighlights();
  });

  loadBestTime();
  renderNet(cube.getNetState());

  // === 頁籤切換 ===
  const tabButtons = document.querySelectorAll(".tab-btn");
  const tabPanels = document.querySelectorAll(".tab-panel");

  tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab;
      tabButtons.forEach((b) => b.classList.toggle("active", b === btn));
      tabPanels.forEach((p) => p.classList.toggle("active", p.id === `panel-${target}`));
    });
  });

  // === 舞台主要按鈕 ===
  const doScramble = () => {
    if (cube.isAnimating) return;
    resetStats();
    cube.reset();
    const scrambleSeq = cube.generateScramble(20);
    // 瞬間或快速洗牌
    cube.enqueueMoves(scrambleSeq, { recordHistory: true, instant: true });
    gameActive = true;
    playerMoves = 0;
    movesDisplay.textContent = "0";
  };

  document.getElementById("btn-scramble").addEventListener("click", doScramble);
  document.getElementById("btn-solved-scramble").addEventListener("click", doScramble);
  document.getElementById("btn-solved-close").addEventListener("click", () => {
    solvedBanner.classList.add("hidden");
  });

  document.getElementById("btn-undo").addEventListener("click", () => {
    cube.undo();
  });

  document.getElementById("btn-auto-solve").addEventListener("click", () => {
    stopTimer();
    gameActive = false;
    cube.autoSolve();
  });

  document.getElementById("btn-reset").addEventListener("click", () => {
    resetStats();
    cube.reset();
    clearMoveBtnHighlights();
  });

  document.getElementById("btn-reset-camera").addEventListener("click", () => {
    cube.resetCamera();
  });

  const btnToggleNet = document.getElementById("btn-toggle-net");
  btnToggleNet.addEventListener("click", () => {
    netOverlay.classList.toggle("hidden");
    btnToggleNet.classList.toggle("active", !netOverlay.classList.contains("hidden"));
  });

  speedSelect.addEventListener("change", () => {
    cube.animationDuration = Number(speedSelect.value);
  });

  // === 右側轉動控制按鈕 ===
  document.querySelectorAll(".move-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const move = btn.dataset.move;
      if (move) cube.enqueueMoves([move], { recordHistory: true });
    });
  });

  // === 鍵盤快捷鍵 ===
  window.addEventListener("keydown", (e) => {
    if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) return;

    const key = e.key.toUpperCase();
    if (["U", "D", "L", "R", "F", "B"].includes(key)) {
      e.preventDefault();
      const move = e.shiftKey ? `${key}'` : key;
      cube.enqueueMoves([move], { recordHistory: true });
    } else if (e.code === "Space") {
      e.preventDefault();
      doScramble();
    } else if (key === "Z") {
      e.preventDefault();
      cube.undo();
    }
  });

  // === 層先法教學模式 ===
  let currentTutIndex = 0;
  let tutActiveAlg = null;
  let tutStepperMoves = [];
  let tutStepperPos = 0;
  let tutCaseLoaded = false;

  const tutNav = document.getElementById("tutorial-steps-nav");
  const tutBadge = document.getElementById("tut-step-badge");
  const tutTitle = document.getElementById("tut-step-title");
  const tutGoal = document.getElementById("tut-step-goal");
  const tutNsTitle = document.getElementById("tut-ns-title");
  const tutNsPattern = document.getElementById("tut-ns-pattern");
  const tutNsText = document.getElementById("tut-ns-text");
  const tutIntuitionTitle = document.getElementById("tut-intuition-title");
  const tutWhyText = document.getElementById("tut-why-text");
  const tutTips = document.getElementById("tut-step-tips");
  const tutAlgList = document.getElementById("tut-alg-list");
  const tutStepTokens = document.getElementById("tut-step-tokens");
  const tutStepperProgress = document.getElementById("tut-stepper-progress");
  const tutStepExplain = document.getElementById("tut-step-explain");
  const tutSpeedSelect = document.getElementById("tut-speed-select");
  const btnTutSetup = document.getElementById("btn-tut-setup");
  const btnTutStepBack = document.getElementById("btn-tut-step-back");
  const btnTutStep = document.getElementById("btn-tut-step");
  const btnTutPlay = document.getElementById("btn-tut-play");
  const btnTutPrev = document.getElementById("btn-tut-prev");
  const btnTutNext = document.getElementById("btn-tut-next");

  const getTutTiming = () => {
    if (tutSpeedSelect.value === "slow") {
      return { duration: 540, stepDelay: 420 };
    }
    return { duration: 240, stepDelay: 140 };
  };

  const getMoveDeltaLabel = (move) => {
    if (move.endsWith("2")) return "+2（180°）";
    if (move.endsWith("'")) return "-1（-90°）";
    return "+1（+90°）";
  };

  const getStepExplainText = (move, stepIdx) => {
    const delta = getMoveDeltaLabel(move);
    if (tutActiveAlg && tutActiveAlg.stepNotes && tutActiveAlg.stepNotes[stepIdx]) {
      return `第 ${stepIdx + 1} 步（${move}｜數感 ${delta}）：${tutActiveAlg.stepNotes[stepIdx]}`;
    }
    const baseDesc = MOVE_CN_DESC[move] || `執行轉動 ${move}`;
    return `第 ${stepIdx + 1} 步（${move}｜數感 ${delta}）：${baseDesc}`;
  };

  const updateStepperButtons = () => {
    tutStepperProgress.textContent = `${tutStepperPos} / ${tutStepperMoves.length} 步`;
    btnTutStepBack.disabled = tutStepperPos <= 0;
    btnTutStep.disabled = tutStepperPos >= tutStepperMoves.length;
  };

  const renderStepperTokens = (activeIdx = -1) => {
    tutStepTokens.innerHTML = "";
    tutStepperMoves.forEach((move, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "step-token";
      if (i < tutStepperPos && i !== activeIdx) btn.classList.add("done");
      if (i === activeIdx) btn.classList.add("active");
      btn.textContent = move;
      btn.title = getStepExplainText(move, i);
      btn.addEventListener("click", () => {
        if (cube.isAnimating) return;
        const timing = getTutTiming();
        renderStepperTokens(i);
        tutStepExplain.textContent = getStepExplainText(move, i);
        cube.enqueueMoves([move], {
          recordHistory: true,
          duration: timing.duration,
        });
      });
      tutStepTokens.appendChild(btn);
    });
    updateStepperButtons();
  };

  const loadTutPracticeCase = () => {
    cube.clearQueue();
    resetStats();
    cube.reset();
    const item = TUTORIAL_STEPS[currentTutIndex];
    const setupSeq = cube.parseAlgorithm(item.setupMoves);
    cube.enqueueMoves(setupSeq, { recordHistory: false, instant: true });
    tutCaseLoaded = true;
    tutStepperPos = 0;
    renderStepperTokens(-1);
    tutStepExplain.textContent = "練習情境已載入！請點擊「單步演示」逐步觀察，或點「慢速播放」。";
  };

  const playAlgorithmSlowly = (algObj, autoSetup = false) => {
    if (cube.isAnimating) return;
    tutActiveAlg = algObj;
    tutStepperMoves = cube.parseAlgorithm(algObj.moves);
    tutStepperPos = 0;

    if (autoSetup) {
      loadTutPracticeCase();
    } else {
      renderStepperTokens(-1);
    }

    const timing = getTutTiming();
    setTimeout(() => {
      cube.enqueueMoves(tutStepperMoves, {
        recordHistory: true,
        duration: timing.duration,
        stepDelay: timing.stepDelay,
        onStepStart: (move, stepIdx) => {
          tutStepperPos = stepIdx + 1;
          renderStepperTokens(stepIdx);
          tutStepExplain.textContent = getStepExplainText(move, stepIdx);
        },
        onComplete: () => {
          renderStepperTokens(-1);
          tutStepExplain.textContent = `演示完成！共 ${tutStepperMoves.length} 步，可點擊「載入練習」重新觀看。`;
        },
      });
    }, autoSetup ? 420 : 60);
  };

  const renderTutorialStep = (idx) => {
    cube.clearQueue();
    currentTutIndex = idx;
    const item = TUTORIAL_STEPS[idx];
    tutActiveAlg = item.algorithms[0];
    tutStepperMoves = cube.parseAlgorithm(tutActiveAlg.moves);
    tutStepperPos = 0;
    tutCaseLoaded = false;

    tutNav.querySelectorAll(".tut-step-pill").forEach((pill, i) => {
      pill.classList.toggle("active", i === idx);
    });

    tutBadge.textContent = `步驟 ${item.step} / ${TUTORIAL_STEPS.length}`;
    tutTitle.textContent = item.title;
    tutGoal.textContent = item.goal;
    tutNsTitle.textContent = item.numberSenseTitle || "";
    tutNsPattern.textContent = item.mathPattern || "";
    tutNsText.textContent = item.numberSenseText || "";
    tutIntuitionTitle.textContent = item.intuition || "";
    tutWhyText.textContent = item.whyItWorks || "";

    tutTips.innerHTML = "";
    for (const tip of item.tips) {
      const li = document.createElement("li");
      li.textContent = tip;
      tutTips.appendChild(li);
    }

    renderStepperTokens(-1);
    tutStepExplain.textContent = "點擊「載入練習」建立標準題型，再用「單步演示」一步一步看清楚。";

    tutAlgList.innerHTML = "";
    for (const alg of item.algorithms) {
      const row = document.createElement("div");
      row.className = "alg-item";
      row.innerHTML = `
        <div class="alg-meta">
          <span class="alg-name">${alg.name}</span>
          <code class="alg-moves">${alg.moves}</code>
        </div>
        <button class="alg-play-btn" type="button">
          <i class="fa-solid fa-play"></i> 慢速演示
        </button>
      `;
      row.querySelector(".alg-play-btn").addEventListener("click", () => {
        playAlgorithmSlowly(alg, false);
      });
      tutAlgList.appendChild(row);
    }

    btnTutPrev.disabled = idx === 0;
    btnTutNext.disabled = idx === TUTORIAL_STEPS.length - 1;
  };

  // 建立 1~7 步驟按鈕
  TUTORIAL_STEPS.forEach((item, idx) => {
    const pill = document.createElement("button");
    pill.type = "button";
    pill.className = "tut-step-pill";
    pill.textContent = `S${item.step}`;
    pill.title = item.title;
    pill.addEventListener("click", () => renderTutorialStep(idx));
    tutNav.appendChild(pill);
  });

  btnTutSetup.addEventListener("click", () => {
    if (cube.isAnimating) return;
    loadTutPracticeCase();
  });

  btnTutStepBack.addEventListener("click", () => {
    if (cube.isAnimating || tutStepperPos <= 0) return;
    if (!tutCaseLoaded) {
      loadTutPracticeCase();
      return;
    }

    const prevIdx = tutStepperPos - 1;
    const origMove = tutStepperMoves[prevIdx];
    const invMove = cube.invertMove(origMove);
    const timing = getTutTiming();

    tutStepperPos = prevIdx;
    renderStepperTokens(prevIdx > 0 ? prevIdx - 1 : -1);
    tutStepExplain.textContent =
      prevIdx > 0
        ? `已退回第 ${prevIdx} 步：${getStepExplainText(tutStepperMoves[prevIdx - 1], prevIdx - 1)}`
        : "已退回第 0 步起點！點擊「演示下一步」再看一次。";

    cube.enqueueMoves([invMove], {
      recordHistory: false,
      duration: timing.duration,
    });
  });

  btnTutStep.addEventListener("click", () => {
    if (cube.isAnimating) return;
    if (!tutCaseLoaded) {
      loadTutPracticeCase();
    }
    if (tutStepperPos >= tutStepperMoves.length) return;

    const stepIdx = tutStepperPos;
    const move = tutStepperMoves[stepIdx];
    if (!move) return;

    const timing = getTutTiming();
    tutStepperPos += 1;
    renderStepperTokens(stepIdx);
    tutStepExplain.textContent = getStepExplainText(move, stepIdx);

    cube.enqueueMoves([move], {
      recordHistory: true,
      duration: timing.duration,
      onComplete: () => {
        if (tutStepperPos >= tutStepperMoves.length) {
          renderStepperTokens(-1);
          tutStepExplain.textContent = "已完成本步驟全部轉法！可按「演示上一步」退回重看，或點「回到第 0 步重來」。";
        }
      },
    });
  });

  btnTutPlay.addEventListener("click", () => {
    const item = TUTORIAL_STEPS[currentTutIndex];
    playAlgorithmSlowly(item.algorithms[0], true);
  });

  btnTutPrev.addEventListener("click", () => {
    if (currentTutIndex > 0) renderTutorialStep(currentTutIndex - 1);
  });
  btnTutNext.addEventListener("click", () => {
    if (currentTutIndex < TUTORIAL_STEPS.length - 1) renderTutorialStep(currentTutIndex + 1);
  });

  renderTutorialStep(0);

  // === 符號與高頻公式庫 ===
  document.querySelectorAll(".notation-card").forEach((card) => {
    card.addEventListener("click", () => {
      const face = card.dataset.demo;
      if (face) cube.enqueueMoves([face], { recordHistory: true });
    });
  });

  const formulaLibEl = document.getElementById("formula-library");
  for (const item of FORMULA_LIBRARY) {
    const row = document.createElement("div");
    row.className = "alg-item";
    row.innerHTML = `
      <div class="alg-meta">
        <span class="alg-name">${item.name} · <strong>${item.tag}</strong></span>
        <code class="alg-moves">${item.moves}</code>
      </div>
      <button class="alg-play-btn" type="button">
        <i class="fa-solid fa-play"></i> 演示
      </button>
    `;
    row.querySelector(".alg-play-btn").addEventListener("click", () => {
      const moves = cube.parseAlgorithm(item.moves);
      cube.enqueueMoves(moves, { recordHistory: true });
    });
    formulaLibEl.appendChild(row);
  }

  // === 左下角可拖曳霓虹吉祥物 ===
  const mascot = document.getElementById("mascot-widget");
  let mascotDrag = null;

  mascot.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    const rect = mascot.getBoundingClientRect();
    mascot.setPointerCapture(e.pointerId);
    mascot.classList.add("dragging");

    // 改用 left / top 絕對定位以便自由拖曳到螢幕任何地方
    mascot.style.left = `${rect.left}px`;
    mascot.style.top = `${rect.top}px`;
    mascot.style.bottom = "auto";
    mascot.style.right = "auto";

    mascotDrag = {
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
    };
  });

  mascot.addEventListener("pointermove", (e) => {
    if (!mascotDrag) return;
    const maxLeft = window.innerWidth - mascot.offsetWidth;
    const maxTop = window.innerHeight - mascot.offsetHeight;

    const nextLeft = Math.max(0, Math.min(maxLeft, e.clientX - mascotDrag.offsetX));
    const nextTop = Math.max(0, Math.min(maxTop, e.clientY - mascotDrag.offsetY));

    mascot.style.left = `${nextLeft}px`;
    mascot.style.top = `${nextTop}px`;
  });

  const endMascotDrag = (e) => {
    if (!mascotDrag) return;
    mascotDrag = null;
    mascot.classList.remove("dragging");
    if (mascot.hasPointerCapture(e.pointerId)) {
      mascot.releasePointerCapture(e.pointerId);
    }
  };

  mascot.addEventListener("pointerup", endMascotDrag);
  mascot.addEventListener("pointercancel", endMascotDrag);

  // 視窗縮放時確保已拖曳的吉祥物不會超出可視範圍
  window.addEventListener("resize", () => {
    if (!mascot.style.left || mascot.style.bottom !== "auto") return;
    const maxLeft = Math.max(0, window.innerWidth - mascot.offsetWidth);
    const maxTop = Math.max(0, window.innerHeight - mascot.offsetHeight);
    const currLeft = parseFloat(mascot.style.left) || 0;
    const currTop = parseFloat(mascot.style.top) || 0;
    mascot.style.left = `${Math.max(0, Math.min(maxLeft, currLeft))}px`;
    mascot.style.top = `${Math.max(0, Math.min(maxTop, currTop))}px`;
  });
});
