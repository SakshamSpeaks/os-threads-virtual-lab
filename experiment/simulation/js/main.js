/* Minimal-Color Simulation UI Controller with Speed Slider, Pause Button & Zero-Clutter SVG */
(function () {
  'use strict';

  var SPEEDS = [
    { label: 'Very Slow', ms: 1100 },
    { label: 'Slow', ms: 650 },
    { label: 'Normal', ms: 340 },
    { label: 'Fast', ms: 140 }
  ];

  var els = {
    workloadSelect: document.getElementById('workloadSelect'),
    workSizeLbl: document.getElementById('workSizeLbl'),
    threadsSlider: document.getElementById('threadsSlider'),
    threadsVal: document.getElementById('threadsVal'),
    coresSlider: document.getElementById('coresSlider'),
    coresVal: document.getElementById('coresVal'),
    arraySlider: document.getElementById('arraySlider'),
    arrayVal: document.getElementById('arrayVal'),
    syncSelect: document.getElementById('syncSelect'),
    joinSelect: document.getElementById('joinSelect'),
    schedSelect: document.getElementById('schedSelect'),
    manualBox: document.getElementById('manualBox'),
    manualBtns: document.getElementById('manualBtns'),
    speedSlider: document.getElementById('speedSlider'),
    speedVal: document.getElementById('speedVal'),
    runBtn: document.getElementById('runBtn'),
    pauseBtn: document.getElementById('pauseBtn'),
    resetBtn: document.getElementById('resetBtn'),
    archSvg: document.getElementById('archSvg'),
    mTime: document.getElementById('mTime'),
    mExpected: document.getElementById('mExpected'),
    mComputed: document.getElementById('mComputed'),
    mComputedBox: document.getElementById('mComputedBox'),
    mRaces: document.getElementById('mRaces'),
    mRaceBox: document.getElementById('mRaceBox'),
    liveExplain: document.getElementById('liveExplain'),
    plotCanvas: document.getElementById('plotCanvas'),
    plotTabs: document.querySelectorAll('.plot-tab'),
    resComputed: document.getElementById('resComputed'),
    resCompCard: document.getElementById('resCompCard'),
    resSpeedup: document.getElementById('resSpeedup'),
    resT1: document.getElementById('resT1'),
    resMultiLbl: document.getElementById('resMultiLbl'),
    resTC: document.getElementById('resTC'),
    calcSteps: document.getElementById('calcSteps')
  };

  var state = {
    activePlot: 'timeline',
    animTimer: null,
    playFrameIdx: 0,
    isPlaying: false,
    isPaused: false,
    hasCompleted: false,
    analysis: null,
    manualSession: null
  };

  function readConfig() {
    return ThreadModel.normalizeConfig({
      workload: els.workloadSelect.value,
      threads: els.threadsSlider.value,
      cores: els.coresSlider.value,
      arraySize: els.arraySlider.value,
      syncMode: els.syncSelect.value,
      joinEnabled: els.joinSelect.value === 'on'
    });
  }

  function isManualMode() {
    return els.schedSelect.value === 'manual';
  }

  function getSpeedObj() {
    var idx = parseInt(els.speedSlider.value, 10) - 1;
    if (isNaN(idx) || idx < 0) idx = 1;
    if (idx >= SPEEDS.length) idx = SPEEDS.length - 1;
    return SPEEDS[idx];
  }

  function stopTimer() {
    if (state.animTimer) {
      clearInterval(state.animTimer);
      state.animTimer = null;
    }
    state.isPlaying = false;
  }

  function updatePauseButton() {
    if (isManualMode() || (!state.isPlaying && !state.isPaused)) {
      els.pauseBtn.disabled = true;
      els.pauseBtn.textContent = 'Pause';
      els.pauseBtn.classList.remove('paused');
    } else if (state.isPaused) {
      els.pauseBtn.disabled = false;
      els.pauseBtn.textContent = 'Resume';
      els.pauseBtn.classList.add('paused');
    } else {
      els.pauseBtn.disabled = false;
      els.pauseBtn.textContent = 'Pause';
      els.pauseBtn.classList.remove('paused');
    }
  }

  function esc(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function syncWorkloadLabels(cfg) {
    els.workSizeLbl.textContent = cfg.workload === 'counter' ? 'Steps:' : 'Items:';
    els.arrayVal.textContent = String(cfg.arraySize);
    els.resMultiLbl.textContent = cfg.cores + '-Core (TC)';
  }

  // Purposeful limited-color diagram: Blue = Shared/Running, Amber = Waiting, Green = Done, Red = Race/Stopped
  function renderArchitectureSvg(cfg, frame) {
    var isCounter = cfg.workload === 'counter';
    var shortGlobal = isCounter ? 'count' : 'sum';

    var gVal = frame ? frame.globalSum : 0;
    var heapList = frame ? frame.heapResults : [];
    var hasRaceNow = false;
    if (frame && frame.coreActivity) {
      frame.coreActivity.forEach(function (ca) { if (ca.isRace) hasRaceNow = true; });
    }

    var stateStyles = {
      NEW: { bg: '#e2e8f0', fg: '#475569', txt: 'NEW' },
      READY: { bg: '#dbeafe', fg: '#1d4ed8', txt: 'READY' },
      RUNNING: { bg: '#2c88c9', fg: '#ffffff', txt: 'RUN' },
      WAITING: { bg: '#fef3c7', fg: '#b45309', txt: 'WAIT' },
      TERMINATED: { bg: '#dcfce7', fg: '#15803d', txt: 'DONE' },
      ABORTED: { bg: '#fee2e2', fg: '#b91c1c', txt: 'STOP' }
    };

    var svg = '';

    // ROW 1: SHARED MEMORY
    svg += '<rect x="10" y="6" width="560" height="68" rx="5" fill="#eef6fc" stroke="#93c5fd" stroke-width="1.2"/>';
    svg += '<text x="20" y="21" font-size="10.8" font-weight="700" fill="#235b8a">SHARED MEMORY</text>';

    svg += '<rect x="20" y="27" width="145" height="39" rx="4" fill="#ffffff" stroke="#bfdbfe" stroke-width="1"/>';
    svg += '<text x="92.5" y="51" text-anchor="middle" font-size="11.5" font-weight="700" fill="#235b8a">Code</text>';

    var gFill = hasRaceNow ? '#fef2f2' : '#ffffff';
    var gStroke = hasRaceNow ? '#dc2626' : '#60a5fa';
    svg += '<rect x="176" y="27" width="222" height="39" rx="4" fill="' + gFill + '" stroke="' + gStroke + '" stroke-width="' + (hasRaceNow ? '1.8' : '1.2') + '"/>';
    svg += '<text x="287" y="43" text-anchor="middle" font-size="10.5" font-weight="700" fill="' + (hasRaceNow ? '#b91c1c' : '#235b8a') + '">Global Data</text>';
    svg += '<text x="287" y="59" text-anchor="middle" font-size="11.5" font-weight="700" fill="' + (hasRaceNow ? '#b91c1c' : '#0f172a') + '">' + shortGlobal + ' = ' + gVal + (hasRaceNow ? ' (RACE)' : '') + '</text>';

    svg += '<rect x="409" y="27" width="151" height="39" rx="4" fill="#ffffff" stroke="#bfdbfe" stroke-width="1"/>';
    svg += '<text x="484.5" y="43" text-anchor="middle" font-size="10.5" font-weight="700" fill="#235b8a">Heap</text>';
    svg += '<text x="484.5" y="58" text-anchor="middle" font-size="10.5" font-weight="600" fill="#334155">[' + esc(heapList.join(', ')) + ']</text>';

    // ROW 2: THREADS (Private Stack & Register)
    svg += '<text x="14" y="94" font-size="10.8" font-weight="700" fill="#334155">THREADS (Private)</text>';

    var tList = frame ? frame.threads : [];
    var count = Math.max(1, tList.length);
    var gap = 10;
    var availW = 560 - gap * (count - 1);
    var cardW = Math.floor(availW / count);

    tList.forEach(function (th, idx) {
      var x = 10 + idx * (cardW + gap);
      var y = 102;
      var h = 94;
      var isRun = th.state === 'RUNNING';
      var stKey = th.aborted ? 'ABORTED' : th.state;
      var st = stateStyles[stKey] || stateStyles.NEW;
      var tCol = Plot.getThreadColor(th.id);

      var borderCol = th.aborted ? '#dc2626' : (isRun ? tCol : '#cbd5e1');
      var cardFill = isRun ? '#f8fbff' : '#ffffff';

      var midX = x + cardW / 2;
      svg += '<line x1="' + midX + '" y1="74" x2="' + midX + '" y2="102" stroke="' + (isRun ? tCol : '#cbd5e1') + '" stroke-width="' + (isRun ? '2' : '1') + '"/>';

      svg += '<rect x="' + x + '" y="' + y + '" width="' + cardW + '" height="' + h + '" rx="5" fill="' + cardFill + '" stroke="' + borderCol + '" stroke-width="' + (isRun ? '2.2' : '1.2') + '"/>';

      svg += '<text x="' + (x + 9) + '" y="' + (y + 20) + '" font-size="12" font-weight="700" fill="' + tCol + '">' + esc(th.id) + '</text>';
      svg += '<rect x="' + (x + cardW - 48) + '" y="' + (y + 7) + '" width="40" height="17" rx="3" fill="' + st.bg + '"/>';
      svg += '<text x="' + (x + cardW - 28) + '" y="' + (y + 19) + '" text-anchor="middle" font-size="9.5" font-weight="700" fill="' + st.fg + '">' + st.txt + '</text>';

      svg += '<line x1="' + (x + 8) + '" y1="' + (y + 29) + '" x2="' + (x + cardW - 8) + '" y2="' + (y + 29) + '" stroke="#e2e8f0" stroke-width="1"/>';

      var stackVal = th.role === 'main'
        ? (th.stack.joinedCount + '/' + (cfg.joinEnabled ? cfg.threads : 0) + ' joined')
        : String(th.stack.mySum);

      svg += '<text x="' + (x + 9) + '" y="' + (y + 52) + '" font-size="11.5" fill="#334155"><tspan font-weight="700">Stack:</tspan> ' + esc(stackVal) + '</text>';
      svg += '<text x="' + (x + 9) + '" y="' + (y + 76) + '" font-size="11.5" fill="#475569"><tspan font-weight="700" fill="#235b8a">Reg:</tspan> ' + esc(th.regs.regVal) + '</text>';
    });

    // ROW 3: CPU CORES
    svg += '<text x="14" y="218" font-size="10.8" font-weight="700" fill="#235b8a">CPU CORES</text>';

    var cGap = 10;
    var cW = Math.floor((560 - cGap * (cfg.cores - 1)) / cfg.cores);

    for (var c = 0; c < cfg.cores; c++) {
      var cx = 10 + c * (cW + cGap);
      var cy = 226;
      var ch = 42;
      var act = (frame && frame.coreActivity && frame.coreActivity[c]) ? frame.coreActivity[c] : { type: 'IDLE' };
      var active = act.type === 'RUN' && act.threadId;
      var runCol = active ? Plot.getThreadColor(act.threadId) : '#cbd5e1';
      var cStroke = act.isRace ? '#dc2626' : runCol;
      var cFill = act.isRace ? '#fef2f2' : (active ? '#f0f7fd' : '#ffffff');
      var txtCol = act.isRace ? '#b91c1c' : (active ? runCol : '#64748b');

      if (active) {
        var tIdx = act.threadId === 'Main' ? 0 : parseInt(act.threadId.slice(1), 10);
        var tx = 10 + tIdx * (cardW + gap) + cardW / 2;
        svg += '<line x1="' + tx + '" y1="196" x2="' + (cx + cW / 2) + '" y2="226" stroke="' + runCol + '" stroke-width="1.7" stroke-dasharray="3,2"/>';
      }

      svg += '<rect x="' + cx + '" y="' + cy + '" width="' + cW + '" height="' + ch + '" rx="5" fill="' + cFill + '" stroke="' + cStroke + '" stroke-width="' + (active ? '2' : '1.1') + '"/>';
      svg += '<text x="' + (cx + cW / 2) + '" y="' + (cy + 26) + '" text-anchor="middle" font-size="12" font-weight="700" fill="' + txtCol + '">Core ' + (c + 1) + ': ' + (active ? esc(act.threadId) : 'Idle') + '</text>';
    }

    els.archSvg.innerHTML = svg;
  }

  function updateMeters(frame, expectedSum, finished) {
    var curTick = frame ? frame.tick : 0;
    var gSum = frame ? frame.globalSum : 0;
    var races = frame ? frame.raceCount : 0;

    els.mTime.textContent = curTick + ' ms';
    els.mExpected.textContent = String(expectedSum);
    els.mComputed.textContent = String(gSum);
    els.mRaces.textContent = String(races);

    els.mComputedBox.classList.remove('ok', 'err');
    els.mRaceBox.classList.remove('err');

    if (races > 0) els.mRaceBox.classList.add('err');
    if (finished) {
      els.mComputedBox.classList.add(gSum === expectedSum ? 'ok' : 'err');
    }
  }

  function renderLiveExplanation(cfg, frame, analysis, finished) {
    var expVal = cfg.arraySize * ThreadModel.getStepDelta(cfg);

    if (!frame || frame.tick === 0) {
      var startMsg = isManualMode()
        ? 'Click a button under Step Thread (start with Main: create(T1)).'
        : 'Click Run to step through execution.';
      els.liveExplain.innerHTML =
        '<div class="exp-step-hdr">Ready (0 ms)</div>' +
        '<ul class="exp-list">' +
        '<li>Main is READY; T1..T' + cfg.threads + ' are NEW.</li>' +
        '<li>' + esc(startMsg) + '</li>' +
        '</ul>';
      return;
    }

    if (finished && analysis) {
      var run = analysis.current;
      var outcome = '';
      var hdrClass = 'exp-step-hdr';
      if (run.prematureExit) {
        hdrClass += ' race';
        outcome = 'Skipped join: Main exited early (' + run.computedSum + ' / ' + expVal + ').';
      } else if (cfg.syncMode === 'race' && run.raceCount > 0) {
        hdrClass += ' race';
        outcome = 'Data race: Lost +' + run.totalLostFromRaces + ' (' + run.computedSum + ' / ' + expVal + ').';
      } else {
        outcome = 'Exact: ' + run.computedSum + ' / ' + expVal + ' via private Stacks + pthread_join.';
      }

      var speedNote = cfg.cores === 1
        ? ('1 Core: ' + analysis.t1 + ' ms (time-sliced).')
        : (cfg.cores + ' Cores: ' + analysis.tc + ' ms vs ' + analysis.t1 + ' ms on 1 Core (' + analysis.speedup.toFixed(2) + 'x).');

      els.liveExplain.innerHTML =
        '<div class="' + hdrClass + '">Done (' + run.totalTicks + ' ms)</div>' +
        '<ul class="exp-list">' +
        '<li>' + esc(outcome) + '</li>' +
        '<li>' + esc(speedNote) + '</li>' +
        '</ul>';
      return;
    }

    var hasRace = false;
    if (frame.coreActivity) {
      frame.coreActivity.forEach(function (ca) { if (ca.isRace) hasRace = true; });
    }
    var notes = (frame.notes && frame.notes.length > 0) ? frame.notes : ['Idle'];
    var itemsHtml = notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('');

    var activeWorkers = frame.threads.filter(function (t) { return t.role === 'worker' && t.state === 'RUNNING'; }).length;
    var mainTh = frame.threads[0];
    var extra = '';
    if (hasRace) {
      extra = '<li>Stale Register value overwrote shared memory.</li>';
    } else if (mainTh && mainTh.state === 'WAITING') {
      extra = '<li>Main is WAITING in pthread_join(' + esc(mainTh.stack.waitingFor) + ').</li>';
    } else if (activeWorkers > 1) {
      extra = '<li>' + activeWorkers + ' threads running in parallel.</li>';
    }

    els.liveExplain.innerHTML =
      '<div class="exp-step-hdr' + (hasRace ? ' race' : '') + '">t = ' + frame.tick + ' ms' + (hasRace ? ' — RACE' : (state.isPaused ? ' (Paused)' : '')) + '</div>' +
      '<ul class="exp-list">' +
      itemsHtml +
      extra +
      '</ul>';
  }

  function clearResultsPreview(cfg) {
    els.resComputed.textContent = '--';
    els.resCompCard.classList.remove('ok', 'err');
    els.resSpeedup.textContent = '--';
    els.resT1.textContent = '--';
    els.resMultiLbl.textContent = cfg.cores + '-Core (TC)';
    els.resTC.textContent = '--';
    els.calcSteps.textContent = 'Click Run to calculate results and speedup.';
  }

  function renderResultsPanel(analysis) {
    var cfg = analysis.config;
    var run = analysis.current;

    var tag = run.isExact
      ? ''
      : (run.prematureExit ? ' (No Join)' : (' (Lost ' + run.totalLostFromRaces + ')'));

    els.resComputed.textContent = run.computedSum + ' / ' + run.expectedSum + tag;
    els.resCompCard.classList.remove('ok', 'err');
    els.resCompCard.classList.add(run.isExact ? 'ok' : 'err');

    els.resSpeedup.textContent = analysis.speedup.toFixed(2) + 'x';
    els.resT1.textContent = analysis.t1 + ' ms';
    els.resMultiLbl.textContent = cfg.cores + '-Core (TC)';
    els.resTC.textContent = analysis.tc + ' ms';

    els.calcSteps.innerHTML =
      '<div class="calc-line"><b>Timing:</b> Create 1 ms | Step 2 ms | Join 1 ms</div>' +
      '<div class="calc-line"><b>Speedup:</b> T1 / TC = ' + analysis.t1 + ' / ' + analysis.tc + ' = <b>' + analysis.speedup.toFixed(2) + 'x</b></div>';
  }

  function renderActivePlot() {
    if (!state.analysis) {
      var preview = ThreadModel.analyzeExperiment(readConfig());
      if (state.activePlot === 'timeline') {
        Plot.renderTimeline(els.plotCanvas, preview, 0);
      } else if (state.activePlot === 'states') {
        Plot.renderStateTrace(els.plotCanvas, preview, 0);
      } else {
        Plot.renderCoreComparison(els.plotCanvas, preview);
      }
      return;
    }

    var playTick = state.hasCompleted ? state.analysis.current.totalTicks : state.playFrameIdx;
    if (state.activePlot === 'timeline') {
      Plot.renderTimeline(els.plotCanvas, state.analysis, playTick);
    } else if (state.activePlot === 'states') {
      Plot.renderStateTrace(els.plotCanvas, state.analysis, playTick);
    } else {
      Plot.renderCoreComparison(els.plotCanvas, state.analysis);
    }
  }

  function refreshManualButtons() {
    if (!isManualMode() || !state.manualSession) return;
    var rt = state.manualSession;
    var opts = ThreadModel.getManualThreadOptions(rt);

    var html = '';
    opts.forEach(function (o) {
      var dis = o.runnable ? '' : ' disabled';
      html += '<button type="button" class="m-step-btn" data-tid="' + o.id + '"' + dis + '>' + esc(o.buttonText) + '</button>';
    });
    els.manualBtns.innerHTML = html;

    els.manualBtns.querySelectorAll('.m-step-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        handleManualStep(btn.getAttribute('data-tid'));
      });
    });
  }

  function handleManualStep(tid) {
    if (!state.manualSession) return;
    var rt = state.manualSession;
    var res = ThreadModel.stepManualThread(rt, tid);
    if (!res.ok) return;

    var partialRun = ThreadModel.finalizeResult(rt);
    state.analysis = ThreadModel.analyzeExperiment(rt.config, partialRun);
    state.playFrameIdx = rt.frames.length - 1;
    state.hasCompleted = rt.finished;

    var curFrame = rt.frames[state.playFrameIdx];
    renderArchitectureSvg(rt.config, curFrame);
    updateMeters(curFrame, partialRun.expectedSum, rt.finished);
    renderLiveExplanation(rt.config, curFrame, state.analysis, rt.finished);
    refreshManualButtons();
    renderActivePlot();

    if (rt.finished) {
      renderResultsPanel(state.analysis);
      els.runBtn.textContent = 'Run';
    }
  }

  function tickPlayback() {
    if (!state.analysis) return;
    var cfg = state.analysis.config;
    var frames = state.analysis.current.frames;

    if (state.playFrameIdx < frames.length - 1) {
      state.playFrameIdx += 1;
      var fr = frames[state.playFrameIdx];
      renderArchitectureSvg(cfg, fr);
      updateMeters(fr, state.analysis.current.expectedSum, false);
      renderLiveExplanation(cfg, fr, state.analysis, false);
      renderActivePlot();
    } else {
      stopTimer();
      state.isPaused = false;
      state.hasCompleted = true;
      updatePauseButton();
      var endFr = frames[frames.length - 1];
      renderArchitectureSvg(cfg, endFr);
      updateMeters(endFr, state.analysis.current.expectedSum, true);
      renderLiveExplanation(cfg, endFr, state.analysis, true);
      renderResultsPanel(state.analysis);
      renderActivePlot();
    }
  }

  function resetAll() {
    stopTimer();
    state.isPaused = false;
    var cfg = readConfig();
    var expVal = cfg.arraySize * ThreadModel.getStepDelta(cfg);

    els.threadsVal.textContent = String(cfg.threads);
    els.coresVal.textContent = String(cfg.cores);
    els.speedVal.textContent = getSpeedObj().label;
    syncWorkloadLabels(cfg);

    state.hasCompleted = false;
    state.analysis = null;
    state.playFrameIdx = 0;
    clearResultsPreview(cfg);
    updatePauseButton();

    if (isManualMode()) {
      els.manualBox.classList.remove('hidden');
      state.manualSession = ThreadModel.createManualSession(cfg);
      els.runBtn.textContent = 'Finish';
      var f0 = state.manualSession.frames[0];
      renderArchitectureSvg(cfg, f0);
      updateMeters(f0, expVal, false);
      renderLiveExplanation(cfg, f0, null, false);
      refreshManualButtons();
    } else {
      els.manualBox.classList.add('hidden');
      state.manualSession = null;
      els.runBtn.textContent = 'Run';
      var initRt = ThreadModel.createManualSession(cfg);
      renderArchitectureSvg(cfg, initRt.frames[0]);
      updateMeters(initRt.frames[0], expVal, false);
      renderLiveExplanation(cfg, initRt.frames[0], null, false);
    }

    renderActivePlot();
  }

  function startRun() {
    if (isManualMode()) {
      if (!state.manualSession || state.manualSession.finished) {
        resetAll();
      }
      var doneManual = ThreadModel.finishManualSession(state.manualSession);
      state.analysis = ThreadModel.analyzeExperiment(readConfig(), doneManual);
      state.playFrameIdx = doneManual.frames.length - 1;
      state.hasCompleted = true;
      var lastF = doneManual.frames[state.playFrameIdx];
      renderArchitectureSvg(state.analysis.config, lastF);
      updateMeters(lastF, doneManual.expectedSum, true);
      renderLiveExplanation(state.analysis.config, lastF, state.analysis, true);
      refreshManualButtons();
      renderResultsPanel(state.analysis);
      renderActivePlot();
      return;
    }

    stopTimer();
    var cfg = readConfig();
    state.analysis = ThreadModel.analyzeExperiment(cfg);
    state.playFrameIdx = 0;
    state.hasCompleted = false;
    state.isPaused = false;
    state.isPlaying = true;
    clearResultsPreview(cfg);
    updatePauseButton();

    var f0 = state.analysis.current.frames[0];
    renderArchitectureSvg(cfg, f0);
    updateMeters(f0, state.analysis.current.expectedSum, false);
    renderLiveExplanation(cfg, f0, state.analysis, false);
    renderActivePlot();

    state.animTimer = setInterval(tickPlayback, getSpeedObj().ms);
  }

  [
    els.workloadSelect,
    els.threadsSlider,
    els.coresSlider,
    els.arraySlider,
    els.syncSelect,
    els.joinSelect,
    els.schedSelect
  ].forEach(function (ctrl) {
    ctrl.addEventListener('input', resetAll);
    ctrl.addEventListener('change', resetAll);
  });

  els.speedSlider.addEventListener('input', function () {
    var sp = getSpeedObj();
    els.speedVal.textContent = sp.label;
    if (state.isPlaying) {
      clearInterval(state.animTimer);
      state.animTimer = setInterval(tickPlayback, sp.ms);
    }
  });

  els.runBtn.addEventListener('click', startRun);

  els.pauseBtn.addEventListener('click', function () {
    if (isManualMode() || !state.analysis || state.hasCompleted) return;
    if (state.isPlaying) {
      stopTimer();
      state.isPaused = true;
      updatePauseButton();
      var fr = state.analysis.current.frames[state.playFrameIdx];
      renderLiveExplanation(state.analysis.config, fr, state.analysis, false);
    } else if (state.isPaused) {
      state.isPaused = false;
      state.isPlaying = true;
      updatePauseButton();
      var frRes = state.analysis.current.frames[state.playFrameIdx];
      renderLiveExplanation(state.analysis.config, frRes, state.analysis, false);
      state.animTimer = setInterval(tickPlayback, getSpeedObj().ms);
    }
  });

  els.resetBtn.addEventListener('click', resetAll);

  els.plotTabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      els.plotTabs.forEach(function (t) { t.classList.remove('active'); });
      tab.classList.add('active');
      state.activePlot = tab.getAttribute('data-plot');
      renderActivePlot();
    });
  });

  window.addEventListener('resize', renderActivePlot);

  resetAll();
})();
