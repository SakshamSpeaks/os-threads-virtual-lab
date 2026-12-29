/* Simple, Transparent POSIX Thread & Multicore Timing Model (Zero DOM Dependencies)
 *
 * Workloads supported:
 * 1. 'array'   — Array Summation (N items, each = 10, Expected Sum = 10 * N)
 * 2. 'counter' — Parallel Counter Increment (N increments of +1, Expected Count = N)
 *
 * Explicit Timing Model (1 step = 1 ms):
 * - pthread_create: 1 ms per worker thread (executed by Main)
 * - Work unit (array item or counter increment): 2 ms (1 ms Read + 1 ms Add/Write)
 * - pthread_join: 1 ms per worker thread (executed by Main after worker finishes)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ThreadModel = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var ELEMENT_VALUE = 10;
  var QUANTUM = 3; // 3-ms time-slice on shared cores so 2-ms steps interleave naturally on 1 core
  var CS_COST = 0;

  function clampInt(val, min, max, fallback) {
    var n = parseInt(val, 10);
    if (isNaN(n)) return fallback;
    if (n < min) return min;
    if (n > max) return max;
    return n;
  }

  function getStepDelta(cfg) {
    return (cfg && cfg.workload === 'counter') ? 1 : ELEMENT_VALUE;
  }

  function normalizeConfig(raw) {
    var cfg = raw || {};
    var arraySize = clampInt(cfg.arraySize, 4, 16, 8);
    arraySize = Math.round(arraySize / 4) * 4;
    if (arraySize < 4) arraySize = 4;
    if (arraySize > 16) arraySize = 16;

    return {
      workload: cfg.workload === 'counter' ? 'counter' : 'array',
      threads: clampInt(cfg.threads, 1, 4, 2),
      cores: clampInt(cfg.cores, 1, 4, 2),
      arraySize: arraySize,
      syncMode: cfg.syncMode === 'race' ? 'race' : 'safe',
      joinEnabled: cfg.joinEnabled !== false
    };
  }

  function buildInputArray(size, workload) {
    var val = workload === 'counter' ? 1 : ELEMENT_VALUE;
    var arr = [];
    for (var i = 0; i < size; i++) arr.push(val);
    return arr;
  }

  function partitionSlices(arraySize, numWorkers) {
    var base = Math.floor(arraySize / numWorkers);
    var rem = arraySize % numWorkers;
    var slices = [];
    var cursor = 0;
    for (var k = 0; k < numWorkers; k++) {
      var count = base + (k < rem ? 1 : 0);
      slices.push({ tid: k + 1, index: k, start: cursor, end: cursor + count, count: count });
      cursor += count;
    }
    return slices;
  }

  function buildWorkerProgram(slice, cfg) {
    var prog = [];
    var tName = 'T' + slice.tid;
    var isCounter = cfg.workload === 'counter';

    for (var idx = slice.start; idx < slice.end; idx++) {
      if (cfg.syncMode === 'safe') {
        prog.push({
          op: 'READ_ARRAY',
          idx: idx,
          label: 'Read',
          btnLabel: tName + ': Read'
        });
        prog.push({
          op: 'ADD_PRIVATE',
          idx: idx,
          label: 'Add',
          btnLabel: tName + ': Add'
        });
      } else {
        prog.push({
          op: 'READ_GLOBAL',
          idx: idx,
          label: 'Read',
          btnLabel: tName + ': Read'
        });
        prog.push({
          op: 'WRITE_GLOBAL',
          idx: idx,
          label: 'Write',
          btnLabel: tName + ': Write'
        });
      }
    }
    return prog;
  }

  function buildMainProgram(cfg) {
    var prog = [];
    for (var k = 0; k < cfg.threads; k++) {
      var tid = 'T' + (k + 1);
        prog.push({
          op: 'CREATE',
          targetId: tid,
          targetIdx: k,
          label: 'pthread_create(' + tid + ')',
          btnLabel: 'Main: create(' + tid + ')'
        });
      }
      if (cfg.joinEnabled) {
        for (var j = 0; j < cfg.threads; j++) {
          var jid = 'T' + (j + 1);
          prog.push({
            op: 'JOIN',
            targetId: jid,
            targetIdx: j,
            label: 'pthread_join(' + jid + ')',
            btnLabel: 'Main: join(' + jid + ')'
          });
        }
      } else {
        prog.push({
          op: 'EXIT_NO_JOIN',
          label: 'Exit early',
          btnLabel: 'Main: Exit'
        });
      }
    return prog;
  }

  function createRuntime(rawConfig) {
    var cfg = normalizeConfig(rawConfig);
    var delta = getStepDelta(cfg);
    var array = buildInputArray(cfg.arraySize, cfg.workload);
    var expectedSum = cfg.arraySize * delta;
    var slices = partitionSlices(cfg.arraySize, cfg.threads);

    var heapResults = [];
    for (var p = 0; p < cfg.threads; p++) heapResults.push(0);

    var shared = {
      code: cfg.workload === 'counter' ? 'main(), counter_worker()' : 'main(), worker_sum()',
      array: array,
      expectedSum: expectedSum,
      globalSum: 0,
      sumVersion: 0,
      heapResults: heapResults
    };

    var threads = [];
    var threadMap = {};

    var mainProg = buildMainProgram(cfg);
    var mainThread = {
      id: 'Main',
      role: 'main',
      index: -1,
      state: 'READY',
      aborted: false,
      core: null,
      ip: 0,
      quantumUsed: 0,
      program: mainProg,
      stack: {
        createdCount: 0,
        joinedCount: 0,
        waitingFor: null
      },
      regs: {
        stepText: mainProg[0] ? mainProg[0].label : 'Done',
        regVal: '-'
      }
    };
    threads.push(mainThread);
    threadMap.Main = mainThread;

    for (var k = 0; k < cfg.threads; k++) {
      var sl = slices[k];
      var wProg = buildWorkerProgram(sl, cfg);
      var wid = 'T' + sl.tid;
      var wt = {
        id: wid,
        role: 'worker',
        index: k,
        state: 'NEW',
        aborted: false,
        core: null,
        ip: 0,
        quantumUsed: 0,
        program: wProg,
        stack: {
          start: sl.start,
          end: sl.end,
          mySum: 0,
          doneElements: 0,
          totalElements: sl.count
        },
        regs: {
          stepText: 'Not created yet',
          regVal: '-',
          loadedVer: -1,
          loadedVal: 0
        }
      };
      threads.push(wt);
      threadMap[wid] = wt;
    }

    var cores = [];
    for (var c = 0; c < cfg.cores; c++) {
      cores.push({
        id: c,
        threadId: null,
        lastThreadId: null,
        csLeft: 0,
        pendingThreadId: null
      });
    }

    var rt = {
      config: cfg,
      tick: 0,
      finished: false,
      prematureExit: false,
      shared: shared,
      threads: threads,
      threadMap: threadMap,
      readyQueue: ['Main'],
      cores: cores,
      timeline: [],
      stateTrace: [],
      races: [],
      contextSwitches: 0,
      frames: []
    };

    rt.frames.push(snapshotFrame(rt, null, []));
    return rt;
  }

  function refreshStepText(t) {
    if (t.state === 'TERMINATED') {
      t.regs.stepText = t.aborted ? 'Stopped (Main exited)' : 'Finished';
      return;
    }
    if (t.state === 'NEW') {
      t.regs.stepText = 'Not created yet';
      return;
    }
    if (t.state === 'WAITING' && t.stack.waitingFor) {
      t.regs.stepText = 'Waiting for ' + t.stack.waitingFor;
      return;
    }
    var inst = t.program[t.ip];
    t.regs.stepText = inst ? inst.label : 'Finished';
  }

  function snapshotFrame(rt, lastCoreLog, stepNotes) {
    var tSnap = rt.threads.map(function (t) {
      return {
        id: t.id,
        role: t.role,
        index: t.index,
        state: t.state,
        aborted: t.aborted,
        core: t.core,
        stack: {
          start: t.stack.start,
          end: t.stack.end,
          mySum: t.stack.mySum,
          doneElements: t.stack.doneElements,
          totalElements: t.stack.totalElements,
          createdCount: t.stack.createdCount,
          joinedCount: t.stack.joinedCount,
          waitingFor: t.stack.waitingFor
        },
        regs: {
          stepText: t.regs.stepText,
          regVal: t.regs.regVal
        }
      };
    });

    return {
      tick: rt.tick,
      finished: rt.finished,
      prematureExit: rt.prematureExit,
      globalSum: rt.shared.globalSum,
      heapResults: rt.shared.heapResults.slice(),
      raceCount: rt.races.length,
      contextSwitches: rt.contextSwitches,
      threads: tSnap,
      notes: stepNotes ? stepNotes.slice() : [],
      coreActivity: lastCoreLog ? lastCoreLog.slice() : rt.cores.map(function (c) {
        return { core: c.id, type: 'IDLE', threadId: null, label: 'Idle', isRace: false };
      })
    };
  }

  function enqueueReady(rt, tid) {
    if (rt.readyQueue.indexOf(tid) === -1) {
      rt.readyQueue.push(tid);
    }
  }

  function checkMainJoinWait(rt) {
    var mainT = rt.threadMap.Main;
    if (!mainT || mainT.state === 'TERMINATED' || mainT.state === 'WAITING') return false;
    var nextInst = mainT.program[mainT.ip];
    if (nextInst && nextInst.op === 'JOIN') {
      var target = rt.threadMap[nextInst.targetId];
      if (target && target.state !== 'TERMINATED') {
        mainT.state = 'WAITING';
        mainT.stack.waitingFor = target.id;
        var qIdx = rt.readyQueue.indexOf('Main');
        if (qIdx !== -1) rt.readyQueue.splice(qIdx, 1);
        refreshStepText(mainT);
        return true;
      }
    }
    return false;
  }

  function executeOneInstruction(rt, t, inst) {
    var out = { blocked: false, terminated: false, raceHit: false, note: '' };
    var sh = rt.shared;
    var isCounter = rt.config.workload === 'counter';
    var delta = getStepDelta(rt.config);
    var gName = isCounter ? 'count' : 'sum';

    switch (inst.op) {
      case 'CREATE': {
        var worker = rt.threadMap[inst.targetId];
        t.stack.createdCount += 1;
        t.regs.regVal = inst.targetId;
        if (worker.program.length === 0) {
          worker.state = 'TERMINATED';
        } else {
          worker.state = 'READY';
          enqueueReady(rt, worker.id);
        }
        refreshStepText(worker);
        out.note = 'Main: pthread_create(' + worker.id + ') -> READY';
        t.ip += 1;
        if (t.ip >= t.program.length) {
          t.state = 'TERMINATED';
          out.terminated = true;
        }
        break;
      }

      case 'JOIN': {
        var target = rt.threadMap[inst.targetId];
        if (target.state !== 'TERMINATED') {
          t.state = 'WAITING';
          t.stack.waitingFor = target.id;
          out.blocked = true;
          out.note = 'Main: pthread_join(' + target.id + ') -> WAITING';
        } else {
          t.stack.joinedCount += 1;
          t.stack.waitingFor = null;
          if (rt.config.syncMode === 'safe') {
            var part = sh.heapResults[inst.targetIdx];
            sh.globalSum += part;
            t.regs.regVal = sh.globalSum;
          } else {
            t.regs.regVal = sh.globalSum;
          }
          out.note = 'Main: joined ' + target.id + ' -> ' + gName + ' = ' + sh.globalSum;
          t.ip += 1;
          if (t.ip >= t.program.length) {
            t.state = 'TERMINATED';
            out.terminated = true;
            rt.finished = true;
          }
        }
        break;
      }

      case 'EXIT_NO_JOIN': {
        t.regs.regVal = sh.globalSum;
        t.state = 'TERMINATED';
        t.ip += 1;
        out.terminated = true;
        var abortedAny = false;
        for (var i = 1; i < rt.threads.length; i++) {
          var w = rt.threads[i];
          if (w.state !== 'TERMINATED') {
            abortedAny = true;
            w.aborted = true;
            w.state = 'TERMINATED';
            w.core = null;
            refreshStepText(w);
          }
        }
        rt.readyQueue = [];
        rt.prematureExit = abortedAny;
        rt.finished = true;
        out.note = 'Main exited without pthread_join (workers stopped)';
        break;
      }

      case 'READ_ARRAY': {
        if (isCounter) {
          t.regs.regVal = t.stack.mySum;
          out.note = t.id + ': Read Stack (' + t.stack.mySum + ') -> Reg';
        } else {
          var val = sh.array[inst.idx];
          t.regs.regVal = val;
          out.note = t.id + ': Read A[' + inst.idx + '] (' + val + ') -> Reg';
        }
        t.ip += 1;
        break;
      }

      case 'ADD_PRIVATE': {
        t.stack.mySum += delta;
        t.stack.doneElements += 1;
        t.regs.regVal = t.stack.mySum;
        sh.heapResults[t.index] = t.stack.mySum;
        out.note = t.id + ': Stack +' + delta + ' -> ' + t.stack.mySum;
        t.ip += 1;
        break;
      }

      case 'READ_GLOBAL': {
        t.regs.regVal = sh.globalSum;
        t.regs.loadedVal = sh.globalSum;
        t.regs.loadedVer = sh.sumVersion;
        out.note = t.id + ': Read shared ' + gName + ' (' + sh.globalSum + ') -> Reg';
        t.ip += 1;
        break;
      }

      case 'WRITE_GLOBAL': {
        var prev = sh.globalSum;
        var newVal = t.regs.loadedVal + delta;
        var isRace = (t.regs.loadedVer !== sh.sumVersion);
        sh.globalSum = newVal;
        sh.sumVersion += 1;
        t.regs.regVal = newVal;
        t.stack.mySum += delta;
        t.stack.doneElements += 1;

        if (isRace) {
          var lost = (prev + delta) - newVal;
          out.raceHit = true;
          rt.races.push({
            tick: rt.tick,
            threadId: t.id,
            staleRead: t.regs.loadedVal,
            overwrittenVal: prev,
            writtenVal: newVal,
            lostAmount: lost
          });
          out.note = t.id + ': Wrote ' + newVal + ' over ' + prev + ' (lost +' + lost + ')';
        } else {
          out.note = t.id + ': Wrote shared ' + gName + ' = ' + newVal;
        }
        t.ip += 1;
        break;
      }
    }

    if (t.role === 'worker' && t.state !== 'TERMINATED' && t.ip >= t.program.length) {
      t.state = 'TERMINATED';
      out.terminated = true;
      out.note += ' (DONE)';
      var mainT = rt.threadMap.Main;
      if (mainT.state === 'WAITING' && mainT.stack.waitingFor === t.id) {
        mainT.state = 'READY';
        mainT.stack.waitingFor = null;
        refreshStepText(mainT);
        enqueueReady(rt, 'Main');
      }
    }

    if (t.role === 'main' && !rt.finished && t.state !== 'TERMINATED') {
      if (checkMainJoinWait(rt)) {
        out.blocked = true;
        out.note += ' (Main WAITING for ' + t.stack.waitingFor + ')';
      }
    }

    refreshStepText(t);
    return out;
  }

  function stepAutoTick(rt) {
    if (rt.finished) return false;
    rt.tick += 1;

    for (var c = 0; c < rt.cores.length; c++) {
      var core = rt.cores[c];
      if (core.threadId === null && core.csLeft === 0 && rt.readyQueue.length > 0) {
        var nextId = rt.readyQueue.shift();
        var nextT = rt.threadMap[nextId];
        if (!nextT || nextT.state !== 'READY') continue;

        if (CS_COST > 0 && core.lastThreadId !== null && core.lastThreadId !== nextId) {
          core.csLeft = CS_COST;
          core.pendingThreadId = nextId;
          rt.contextSwitches += 1;
        } else {
          if (core.lastThreadId !== null && core.lastThreadId !== nextId) {
            rt.contextSwitches += 1;
          }
          core.threadId = nextId;
          nextT.state = 'RUNNING';
          nextT.core = core.id;
          nextT.quantumUsed = 0;
          refreshStepText(nextT);
        }
      }
    }

    var tickStates = {};
    for (var s = 0; s < rt.threads.length; s++) {
      var th = rt.threads[s];
      tickStates[th.id] = { state: th.state, aborted: th.aborted };
    }

    var coreLog = [];
    var stepNotes = [];
    for (var cIdx = 0; cIdx < rt.cores.length; cIdx++) {
      var cr = rt.cores[cIdx];

      if (cr.csLeft > 0) {
        cr.csLeft -= 1;
        coreLog.push({
          core: cr.id,
          type: 'CS',
          threadId: cr.pendingThreadId,
          label: 'Switch -> ' + (cr.pendingThreadId || ''),
          isRace: false
        });
        if (cr.csLeft === 0 && cr.pendingThreadId) {
          var pt = rt.threadMap[cr.pendingThreadId];
          cr.pendingThreadId = null;
          if (pt && !rt.finished && pt.state === 'READY') {
            cr.threadId = pt.id;
            pt.state = 'RUNNING';
            pt.core = cr.id;
            pt.quantumUsed = 0;
            refreshStepText(pt);
          }
        }
        continue;
      }

      if (cr.threadId !== null && !rt.finished) {
        var runT = rt.threadMap[cr.threadId];
        var inst = runT.program[runT.ip];
        if (!inst) {
          runT.state = 'TERMINATED';
          runT.core = null;
          cr.lastThreadId = runT.id;
          cr.threadId = null;
          coreLog.push({ core: cr.id, type: 'IDLE', threadId: null, label: 'Idle', isRace: false });
          continue;
        }

        var stepLbl = inst.label;
        runT.quantumUsed += 1;
        var eff = executeOneInstruction(rt, runT, inst);
        if (eff.note) stepNotes.push('Core ' + (cr.id + 1) + ': ' + eff.note);

        if (rt.finished || eff.terminated || eff.blocked) {
          cr.lastThreadId = runT.id;
          cr.threadId = null;
          runT.core = null;
        } else if (runT.quantumUsed >= QUANTUM && rt.readyQueue.length > 0) {
          runT.state = 'READY';
          runT.core = null;
          runT.quantumUsed = 0;
          cr.lastThreadId = runT.id;
          cr.threadId = null;
          enqueueReady(rt, runT.id);
        }

        coreLog.push({
          core: cr.id,
          type: 'RUN',
          threadId: runT.id,
          label: stepLbl,
          isRace: eff.raceHit
        });
      } else {
        coreLog.push({
          core: cr.id,
          type: 'IDLE',
          threadId: null,
          label: 'Idle',
          isRace: false
        });
      }
    }

    rt.timeline.push({ tick: rt.tick, cores: coreLog });
    rt.stateTrace.push({ tick: rt.tick, states: tickStates });
    rt.frames.push(snapshotFrame(rt, coreLog, stepNotes));

    var allDone = true;
    for (var d = 0; d < rt.threads.length; d++) {
      if (rt.threads[d].state !== 'TERMINATED') {
        allDone = false;
        break;
      }
    }
    if (allDone) rt.finished = true;

    return !rt.finished;
  }

  function finalizeResult(rt) {
    var totalLost = 0;
    for (var i = 0; i < rt.races.length; i++) {
      totalLost += rt.races[i].lostAmount;
    }
    var completedElements = 0;
    for (var k = 1; k < rt.threads.length; k++) {
      completedElements += rt.threads[k].stack.doneElements;
    }
    return {
      config: rt.config,
      totalTicks: rt.tick,
      expectedSum: rt.shared.expectedSum,
      computedSum: rt.shared.globalSum,
      isExact: rt.shared.globalSum === rt.shared.expectedSum,
      prematureExit: rt.prematureExit,
      completedElements: completedElements,
      missedElements: rt.config.arraySize - completedElements,
      raceCount: rt.races.length,
      totalLostFromRaces: totalLost,
      races: rt.races,
      contextSwitches: rt.contextSwitches,
      array: rt.shared.array,
      heapResults: rt.shared.heapResults.slice(),
      timeline: rt.timeline,
      stateTrace: rt.stateTrace,
      frames: rt.frames
    };
  }

  function simulateAuto(rawConfig) {
    var rt = createRuntime(rawConfig);
    var guard = 0;
    while (!rt.finished && guard < 1000) {
      stepAutoTick(rt);
      guard += 1;
    }
    return finalizeResult(rt);
  }

  function createManualSession(rawConfig) {
    return createRuntime(rawConfig);
  }

  function getManualThreadOptions(rt) {
    return rt.threads.map(function (t) {
      var runnable = !rt.finished && (t.state === 'READY' || t.state === 'RUNNING') && t.ip < t.program.length;
      var inst = t.program[t.ip];
      var text = '';
      if (t.state === 'NEW') {
        text = t.id + ': NEW';
      } else if (t.state === 'WAITING') {
        text = t.id + ': WAIT (' + t.stack.waitingFor + ')';
      } else if (t.state === 'TERMINATED') {
        text = t.id + (t.aborted ? ': STOP' : ': DONE');
      } else {
        text = inst ? inst.btnLabel : (t.id + ': DONE');
      }
      return {
        id: t.id,
        runnable: runnable,
        buttonText: text
      };
    });
  }

  function stepManualThread(rt, threadId) {
    if (rt.finished) return { ok: false, note: 'Simulation has finished.' };
    var t = rt.threadMap[threadId];
    if (!t || (t.state !== 'READY' && t.state !== 'RUNNING')) {
      return { ok: false, note: threadId + ' cannot run right now.' };
    }
    var inst = t.program[t.ip];
    if (!inst) return { ok: false, note: threadId + ' has finished.' };

    rt.tick += 1;
    var assignedCore = t.index < 0 ? 0 : (t.index % rt.config.cores);

    for (var i = 0; i < rt.threads.length; i++) {
      var other = rt.threads[i];
      if (other.id !== t.id && other.state === 'RUNNING') {
        other.state = 'READY';
        other.core = null;
      }
    }

    var coreObj = rt.cores[assignedCore];
    if (coreObj.lastThreadId !== null && coreObj.lastThreadId !== t.id) {
      rt.contextSwitches += 1;
    }
    coreObj.lastThreadId = t.id;

    t.state = 'RUNNING';
    t.core = assignedCore;

    var tickStates = {};
    for (var s = 0; s < rt.threads.length; s++) {
      var st = rt.threads[s];
      tickStates[st.id] = { state: st.state, aborted: st.aborted };
    }

    var eff = executeOneInstruction(rt, t, inst);
    if (!rt.finished && t.state === 'RUNNING') {
      t.state = 'READY';
      t.core = null;
      enqueueReady(rt, t.id);
    }

    var coreLog = [];
    for (var c = 0; c < rt.cores.length; c++) {
      if (c === assignedCore) {
        coreLog.push({
          core: c,
          type: 'RUN',
          threadId: t.id,
          label: inst.label,
          isRace: eff.raceHit
        });
      } else {
        coreLog.push({
          core: c,
          type: 'IDLE',
          threadId: null,
          label: 'Idle',
          isRace: false
        });
      }
    }

    rt.timeline.push({ tick: rt.tick, cores: coreLog });
    rt.stateTrace.push({ tick: rt.tick, states: tickStates });
    var manualNotes = eff.note ? ['Core ' + (assignedCore + 1) + ': ' + eff.note] : [];
    var frame = snapshotFrame(rt, coreLog, manualNotes);
    rt.frames.push(frame);

    var allDone = true;
    for (var d = 0; d < rt.threads.length; d++) {
      if (rt.threads[d].state !== 'TERMINATED') {
        allDone = false;
        break;
      }
    }
    if (allDone) {
      rt.finished = true;
      frame.finished = true;
    }

    return {
      ok: true,
      note: eff.note,
      raceHit: eff.raceHit,
      finished: rt.finished
    };
  }

  function finishManualSession(rt) {
    rt.readyQueue = [];
    for (var i = 0; i < rt.threads.length; i++) {
      var t = rt.threads[i];
      if (t.state === 'RUNNING') {
        t.state = 'READY';
        t.core = null;
      }
      if (t.state === 'READY') {
        rt.readyQueue.push(t.id);
      }
    }
    var guard = 0;
    while (!rt.finished && guard < 1000) {
      stepAutoTick(rt);
      guard += 1;
    }
    return finalizeResult(rt);
  }

  function analyzeExperiment(rawConfig, manualResult) {
    var cfg = normalizeConfig(rawConfig);
    var singleCore = simulateAuto({
      workload: cfg.workload,
      threads: cfg.threads,
      cores: 1,
      arraySize: cfg.arraySize,
      syncMode: cfg.syncMode,
      joinEnabled: cfg.joinEnabled
    });

    var currentRun = manualResult || simulateAuto(cfg);
    var t1 = Math.max(1, singleCore.totalTicks);
    var tc = Math.max(1, currentRun.totalTicks);
    var speedup = t1 / tc;

    var coreComparison = [];
    for (var c = 1; c <= 4; c++) {
      var runC = (c === 1) ? singleCore : simulateAuto({
        workload: cfg.workload,
        threads: cfg.threads,
        cores: c,
        arraySize: cfg.arraySize,
        syncMode: cfg.syncMode,
        joinEnabled: cfg.joinEnabled
      });
      coreComparison.push({
        cores: c,
        ticks: runC.totalTicks,
        speedup: t1 / Math.max(1, runC.totalTicks)
      });
    }

    return {
      config: cfg,
      singleCore: singleCore,
      current: currentRun,
      t1: t1,
      tc: tc,
      speedup: speedup,
      coreComparison: coreComparison
    };
  }

  return {
    ELEMENT_VALUE: ELEMENT_VALUE,
    getStepDelta: getStepDelta,
    normalizeConfig: normalizeConfig,
    buildInputArray: buildInputArray,
    partitionSlices: partitionSlices,
    simulateAuto: simulateAuto,
    createManualSession: createManualSession,
    getManualThreadOptions: getManualThreadOptions,
    stepManualThread: stepManualThread,
    finishManualSession: finishManualSession,
    finalizeResult: finalizeResult,
    analyzeExperiment: analyzeExperiment
  };
});
