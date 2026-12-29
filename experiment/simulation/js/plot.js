/* Minimal-Color HTML5 Canvas Plotter (Neutral Slate + Single Blue Accent + Red Only for Races) */
(function (root) {
  'use strict';

  var THREAD_COLORS = {
    Main: '#475569',
    T1: '#2c88c9',
    T2: '#0d9488',
    T3: '#d97706',
    T4: '#6366f1'
  };

  var STATE_COLORS = {
    NEW: '#e2e8f0',
    READY: '#bae6fd',
    RUNNING: '#2c88c9',
    WAITING: '#fde68a',
    TERMINATED: '#86efac',
    ABORTED: '#fca5a5'
  };

  function getThreadColor(tid) {
    return THREAD_COLORS[tid] || '#2c88c9';
  }

  function prepareCanvas(canvas) {
    var parent = canvas.parentElement;
    var w = Math.max(260, parent ? parent.clientWidth : 480);
    var h = Math.max(140, parent ? parent.clientHeight : 210);
    var dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx: ctx, w: w, h: h };
  }

  function drawLegendRow(ctx, items, startX, y) {
    var x = startX;
    ctx.font = '600 11px "Segoe UI", Arial, sans-serif';
    items.forEach(function (it) {
      ctx.fillStyle = it.color;
      ctx.fillRect(x, y - 8, 10, 10);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(x, y - 8, 10, 10);
      ctx.fillStyle = '#1e293b';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(it.label, x + 14, y - 3);
      x += 22 + ctx.measureText(it.label).width;
    });
  }

  function buildCoreSegments(timeline, coreIdx, uptoTick) {
    var segs = [];
    var limit = Math.min(timeline.length, uptoTick);
    for (var i = 0; i < limit; i++) {
      var entry = timeline[i].cores[coreIdx];
      if (!entry) continue;
      var key = entry.type + ':' + (entry.threadId || '');
      var prev = segs.length > 0 ? segs[segs.length - 1] : null;
      if (prev && prev.key === key) {
        prev.endTick = i + 1;
        if (entry.isRace) prev.races.push(i + 1);
      } else {
        segs.push({
          key: key,
          type: entry.type,
          threadId: entry.threadId,
          startTick: i,
          endTick: i + 1,
          races: entry.isRace ? [i + 1] : []
        });
      }
    }
    return segs;
  }

  // 1. Execution Timeline
  function renderTimeline(canvas, analysis, playTick) {
    var env = prepareCanvas(canvas);
    var ctx = env.ctx, w = env.w, h = env.h;
    if (!analysis || !analysis.current) return;

    var run = analysis.current;
    var numCores = run.config.cores;
    var totalTicks = Math.max(1, run.totalTicks);
    var visibleTick = (typeof playTick === 'number') ? Math.min(playTick, run.timeline.length) : run.timeline.length;

    var legend = [{ label: 'Main', color: THREAD_COLORS.Main }];
    for (var t = 1; t <= run.config.threads; t++) {
      legend.push({ label: 'T' + t, color: getThreadColor('T' + t) });
    }
    if (run.raceCount > 0) {
      legend.push({ label: 'Race', color: '#dc2626' });
    }
    drawLegendRow(ctx, legend, 14, 15);

    var leftPad = 62;
    var rightPad = 20;
    var topPad = 28;
    var botPad = 26;
    var plotW = Math.max(60, w - leftPad - rightPad);
    var plotH = Math.max(50, h - topPad - botPad);
    var rowH = plotH / numCores;

    for (var c = 0; c < numCores; c++) {
      var ry = topPad + c * rowH;
      var barH = Math.min(30, Math.max(14, rowH * 0.64));
      var by = ry + (rowH - barH) / 2;

      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(leftPad, by, plotW, barH);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.strokeRect(leftPad, by, plotW, barH);

      ctx.fillStyle = '#1e293b';
      ctx.font = '700 11.5px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText('Core ' + (c + 1), leftPad - 10, ry + rowH / 2);

      var segs = buildCoreSegments(run.timeline, c, visibleTick);
      segs.forEach(function (sg) {
        if (sg.type !== 'RUN' || !sg.threadId) return;
        var sx = leftPad + (sg.startTick / totalTicks) * plotW;
        var sw = Math.max(2, ((sg.endTick - sg.startTick) / totalTicks) * plotW);

        ctx.fillStyle = getThreadColor(sg.threadId);
        ctx.fillRect(sx, by, sw, barH);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.strokeRect(sx, by, sw, barH);

        if (sw >= 20) {
          ctx.fillStyle = '#ffffff';
          ctx.font = '700 10.5px "Segoe UI", Arial, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(sg.threadId, sx + sw / 2, by + barH / 2);
        }

        sg.races.forEach(function (rtick) {
          var rx = leftPad + ((rtick - 0.5) / totalTicks) * plotW;
          ctx.fillStyle = '#dc2626';
          ctx.beginPath();
          ctx.arc(rx, by + 5, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1;
          ctx.stroke();
        });
      });
    }

    var axisY = topPad + plotH + 2;
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(leftPad, axisY);
    ctx.lineTo(leftPad + plotW, axisY);
    ctx.stroke();

    var step = Math.max(1, Math.ceil(totalTicks / 8));
    ctx.fillStyle = '#475569';
    ctx.font = '10.5px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (var tk = 0; tk <= totalTicks; tk += step) {
      var tx = leftPad + (tk / totalTicks) * plotW;
      ctx.fillText(tk + ' ms', tx, axisY + 4);
    }
    if (totalTicks % step !== 0) {
      ctx.fillText(totalTicks + ' ms', leftPad + plotW, axisY + 4);
    }
  }

  // 2. Thread State Trace (Monochrome Grey + Blue)
  function renderStateTrace(canvas, analysis, playTick) {
    var env = prepareCanvas(canvas);
    var ctx = env.ctx, w = env.w, h = env.h;
    if (!analysis || !analysis.current) return;

    var run = analysis.current;
    var totalTicks = Math.max(1, run.totalTicks);
    var visibleTick = (typeof playTick === 'number') ? Math.min(playTick, run.stateTrace.length) : run.stateTrace.length;

    drawLegendRow(ctx, [
      { label: 'NEW', color: STATE_COLORS.NEW },
      { label: 'READY', color: STATE_COLORS.READY },
      { label: 'RUN', color: STATE_COLORS.RUNNING },
      { label: 'WAIT', color: STATE_COLORS.WAITING },
      { label: 'DONE', color: STATE_COLORS.TERMINATED }
    ], 14, 15);

    var threadIds = ['Main'];
    for (var k = 1; k <= run.config.threads; k++) threadIds.push('T' + k);

    var leftPad = 56;
    var rightPad = 20;
    var topPad = 28;
    var botPad = 26;
    var plotW = Math.max(60, w - leftPad - rightPad);
    var plotH = Math.max(50, h - topPad - botPad);
    var rowH = plotH / threadIds.length;

    threadIds.forEach(function (tid, rIdx) {
      var ry = topPad + rIdx * rowH;
      var bh = Math.min(20, Math.max(10, rowH * 0.66));
      var by = ry + (rowH - bh) / 2;

      ctx.fillStyle = '#1e293b';
      ctx.font = '700 11px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(tid, leftPad - 8, ry + rowH / 2);

      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(leftPad, by, plotW, bh);

      var curState = null;
      var spanStart = 0;
      for (var t = 0; t <= visibleTick; t++) {
        var stObj = (t < visibleTick && run.stateTrace[t]) ? run.stateTrace[t].states[tid] : null;
        var stKey = stObj ? (stObj.aborted ? 'ABORTED' : stObj.state) : null;
        if (stKey !== curState) {
          if (curState !== null) {
            var sx = leftPad + (spanStart / totalTicks) * plotW;
            var sw = Math.max(1.5, ((t - spanStart) / totalTicks) * plotW);
            ctx.fillStyle = STATE_COLORS[curState] || '#cbd5e1';
            ctx.fillRect(sx, by, sw, bh);
          }
          curState = stKey;
          spanStart = t;
        }
      }

      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 0.9;
      ctx.strokeRect(leftPad, by, plotW, bh);
    });

    var axisY = topPad + plotH + 2;
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(leftPad, axisY);
    ctx.lineTo(leftPad + plotW, axisY);
    ctx.stroke();

    var step = Math.max(1, Math.ceil(totalTicks / 8));
    ctx.fillStyle = '#475569';
    ctx.font = '10.5px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (var tk = 0; tk <= totalTicks; tk += step) {
      var tx = leftPad + (tk / totalTicks) * plotW;
      ctx.fillText(tk + ' ms', tx, axisY + 4);
    }
  }

  // 3. Single-Core vs Multicore Time & Speedup (Clean Slate + Selected Blue)
  function renderCoreComparison(canvas, analysis) {
    var env = prepareCanvas(canvas);
    var ctx = env.ctx, w = env.w, h = env.h;
    if (!analysis || !analysis.coreComparison) return;

    var rows = analysis.coreComparison;
    var maxTicks = Math.max(1, analysis.t1);
    rows.forEach(function (r) { if (r.ticks > maxTicks) maxTicks = r.ticks; });

    var leftPad = 76;
    var rightPad = 122;
    var topPad = 14;
    var botPad = 24;
    var plotW = Math.max(80, w - leftPad - rightPad);
    var plotH = Math.max(60, h - topPad - botPad);
    var rowH = plotH / rows.length;

    rows.forEach(function (r, idx) {
      var ry = topPad + idx * rowH;
      var barH = Math.min(24, Math.max(13, rowH * 0.6));
      var by = ry + (rowH - barH) / 2;
      var isSelected = (r.cores === analysis.config.cores);
      var bw = Math.max(8, (r.ticks / maxTicks) * plotW);

      var barFill = r.cores === 1 ? '#64748b' : (isSelected ? '#0d9488' : '#2c88c9');
      var barStroke = r.cores === 1 ? '#475569' : (isSelected ? '#0f766e' : '#235b8a');
      var lblCol = isSelected ? (r.cores === 1 ? '#334155' : '#0f766e') : '#334155';

      ctx.fillStyle = lblCol;
      ctx.font = (isSelected ? '700 ' : '600 ') + '11px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(r.cores === 1 ? '1 Core' : (r.cores + ' Cores'), leftPad - 10, ry + rowH / 2);

      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(leftPad, by, plotW, barH);

      ctx.fillStyle = barFill;
      ctx.fillRect(leftPad, by, bw, barH);

      ctx.strokeStyle = barStroke;
      ctx.lineWidth = isSelected ? 1.5 : 0.9;
      ctx.strokeRect(leftPad, by, bw, barH);

      ctx.fillStyle = lblCol;
      ctx.font = (isSelected ? '700 ' : '600 ') + '11px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(r.ticks + ' ms  (' + r.speedup.toFixed(2) + 'x)', leftPad + bw + 8, ry + rowH / 2);
    });

    var axisY = topPad + plotH + 2;
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(leftPad, axisY);
    ctx.lineTo(leftPad + plotW, axisY);
    ctx.stroke();

    ctx.fillStyle = '#64748b';
    ctx.font = '10.5px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('0 ms', leftPad, axisY + 4);
    ctx.fillText(Math.round(maxTicks / 2) + ' ms', leftPad + plotW / 2, axisY + 4);
    ctx.fillText(maxTicks + ' ms', leftPad + plotW, axisY + 4);
  }

  root.Plot = {
    getThreadColor: getThreadColor,
    renderTimeline: renderTimeline,
    renderStateTrace: renderStateTrace,
    renderCoreComparison: renderCoreComparison
  };
})(typeof self !== 'undefined' ? self : this);
